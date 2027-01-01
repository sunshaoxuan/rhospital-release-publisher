'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {execFileSync}=require('node:child_process');
const runtime=require('../src/protectedRuntime');
const crossing=require('../src/adminHandover');
const {hash}=require('../src/changeValidationReceipts');

function fixture(t){
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'protected-')));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const service=path.join(root,'.service'),work=path.join(service,'worktrees');
 const rt=path.join(service,'releases','896575e3cd72');
 const name='.release-history.json',file=path.join(service,'history',name);
 for(const dir of [rt,work,path.dirname(file)])fs.mkdirSync(dir,{recursive:true});
 const raw='[\r\n  {"id": "old", "文字":"原始字节"}\r\n]\r\n';
 fs.writeFileSync(file,raw);
 const canonical=path.join(root,name),link=path.join(rt,name);
 fs.symlinkSync(file,canonical,'file');
 fs.symlinkSync(canonical,link,'file');
 return {root,rt,file,work,canonical,link,service,raw};
}

test('fixed aliases survive atomic prepend, preserve archive bytes and block duplicate state',t=>{
 const {root,rt,file,canonical,link,work,raw}=fixture(t);
 const layout=()=>runtime.layout(root,rt);
 assert.equal(layout().work,work);
 assert.equal(layout().marker,canonical+'.admin-first-install');
 const archive=crossing.archivePath(file);
 const p={historyBytesSha256:hash(Buffer.from(raw)),markerDigest:null};
 const check=consumed=>crossing.verifyFiles(file,JSON.parse(raw),{active:true,p},consumed);
 check(false);
 fs.writeFileSync(archive,fs.readFileSync(file),{flag:'wx'});
 assert.throws(()=>check(false));
 check(true);
 const tmp=file+'.new.tmp';
 fs.writeFileSync(tmp,crossing.prepend(raw,{id:'new'}),{flag:'wx'});
 assert.throws(()=>runtime.assertIdle(file));
 fs.renameSync(tmp,file);
 assert.equal(layout().file,file);
 assert.equal(fs.readFileSync(archive,'utf8'),raw);
 assert.deepEqual(JSON.parse(fs.readFileSync(link)).map(h=>h.id),['new','old']);
 assert.throws(()=>check(true));
 const pending=file+'.admin-v2-pending';
 fs.writeFileSync(pending,'owner',{flag:'wx'});
 assert.throws(()=>runtime.assertIdle(file));
 assert.equal(fs.readFileSync(pending,'utf8'),'owner');
 fs.writeFileSync(canonical+'.admin-v2-pending','duplicate');
 assert.throws(layout);
});

test('reject redirected links, hard links and worktree junctions, preserve old layout',t=>{
 const {root,rt,file,link,work}=fixture(t);
 const layout=()=>runtime.layout(root,rt);
 assert.equal(runtime.worktrees(root),path.join(root,'.release-worktrees'));
 assert.equal(runtime.history(root,{RELEASE_PUBLISHER_HISTORY_FILE:file}),file);
 const collision=path.join(root,'second');
 fs.linkSync(file,collision);
 assert.throws(layout);
 fs.unlinkSync(collision);
 fs.rmdirSync(work);
 fs.symlinkSync(root,work,'junction');
 assert.throws(layout);
 fs.unlinkSync(work);
 fs.mkdirSync(work);
 fs.unlinkSync(link);
 fs.symlinkSync(file,link,'file');
 assert.throws(layout);
});

test('local planning rejects forwarded, remote and summary requests',()=>{
 const address='192.168.20.218';
 const req={url:'/api/plan',socket:{localAddress:address,remoteAddress:address,localPort:8787},
   headers:{host:address+':8787','content-type':'application/json'}};
 runtime.localPlan(req);
 for(const patch of [{headers:{...req.headers,origin:'null'}},{socket:{...req.socket,remoteAddress:'127.0.0.1'}},
  {url:'/api/plan?view=summary'},{headers:{...req.headers,'x-forwarded-for':address}}])
  assert.throws(()=>runtime.localPlan({...req,...patch}));
});

test('execution needs an independent, live, exact plan and immutable binding',t=>{
 const {service}=fixture(t);
 const binding=path.join(service,'admin-v2-8787.json'),file=path.join(service,'admin-execute-8787.json');
 fs.writeFileSync(binding,'{}',{mode:0o600});
 const commit='a'.repeat(40),planDigest='b'.repeat(64);
 const load=()=>runtime.approval(service,commit);
 assert.equal(load(),null);
 const grant={protocol:'admin-execute/v1',commit,bindingSha256:hash(fs.readFileSync(binding)),planDigest,
   expiresAt:new Date(Date.now()+60000).toISOString()};
 for(const patch of [{commit:'f'.repeat(40)},{expiresAt:new Date(0).toISOString()},{extra:1},{bindingSha256:'0'.repeat(64)}]){
  fs.writeFileSync(file,JSON.stringify({...grant,...patch}),{mode:0o600});
  assert.throws(load);
 }
 fs.writeFileSync(file,JSON.stringify(grant));
 const verify=load();
 verify(planDigest);
 assert.throws(()=>verify('c'.repeat(64)));
 fs.appendFileSync(binding,' ');
 assert.throws(()=>verify(planDigest));
 fs.unlinkSync(file);
 assert.throws(()=>verify(planDigest));
});

test('maintenance defaults to inspection, exact ACL model accepts inherit-only and rejects effective write',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../scripts/protected-runtime.ps1'),'utf8');
 assert.match(source,/\$Action='Check'/);
 assert.doesNotMatch(source,/api\/(?:plan|execute|changes)|Start-Process|SetEnvironmentVariable|Invoke-Expression/);
 assert.ok(source.indexOf("if($Action -eq 'Check')")<source.indexOf(' $token=[guid]'));
 const ps=`
  $ErrorActionPreference='Stop'
  $text=[IO.File]::ReadAllText('scripts/protected-runtime.ps1')
  $tree=[Management.Automation.Language.Parser]::ParseInput($text,[ref]$null,[ref]$null)
  $tree.FindAll({param($a) $a -is [Management.Automation.Language.FunctionDefinitionAst] -and $a.Name -in 'Need','Rules','EnvironmentCheck'},$true) |
    ForEach-Object { . ([scriptblock]::Create($_.Extent.Text)) }
  $admins=@('system','admins')
  $UserSid='user'
  function Row($id,$mask,$i=0,$p=0){
   @{IdentityReference=@{Value=$id};FileSystemRights=$mask;AccessControlType='Allow';PropagationFlags=$p;InheritanceFlags=$i;IsInherited=$false}
  }
  function Reject($action){try{& $action}catch{return};throw 'unexpected acceptance'}
  $rx=Row user 0x1200a9 3
  $child=Row S-1-3-0 0x1301bf 3 2
  Rules service admins @($rx,(Row user 4),$child)
  Rules history admins @($rx,(Row user 2),(Row user 0x1301bf 1 2))
  Rules work admins @($rx,(Row user 4),(Row user 0x1301bf 3 2))
  Rules read admins @($rx)
  Reject { Rules service admins @($rx,(Row user 4),(Row S-1-3-0 0x1301bf 3)) }
  Reject { Rules service admins @($rx,(Row user 4 3),$child) }
  Reject { Rules service admins @($rx,(Row user 6),$child) }
  Reject { Rules history admins @($rx,(Row user 2)) }
  Reject { Rules work user @($rx,(Row user 4),(Row user 0x1301bf 3 2)) }
  Reject { Rules read admins @($rx,(Row user 0x1301bf)) }
  $env:RELEASE_PUBLISHER_ADMIN_AUTHORIZATION='synthetic'
  try{EnvironmentCheck;throw 'missing legacy block'}catch{if($_.Exception.Message -notmatch 'Process/RELEASE_PUBLISHER_ADMIN_AUTHORIZATION'){throw}}
  'ACL_PASS'`;
 assert.equal(execFileSync('powershell',['-NoProfile','-NonInteractive','-Command',ps],{encoding:'utf8'}).trim(),'ACL_PASS');
});

test('core on relocated storage keeps all prior bytes, forbids rewrites and preserves pending failures',t=>{
 const core=require('../src/releasePublisherCore');
 const {root,rt,file,link,raw}=fixture(t);
 t.mock.method(runtime,'current',()=>runtime.layout(root,rt));
 t.mock.method(runtime,'history',()=>runtime.current().file);
 t.mock.method(runtime,'protectedFile',p=>p===file);
 core.appendReleaseHistory(root,{id:'one',releaseTarget:'game'},process.env,1);
 assert.equal(core.readReleaseHistory(root).length,2);
 assert.ok(fs.readFileSync(link,'utf8').endsWith(raw.slice(1)));
 assert.throws(()=>core.clearReleaseHistory(root));
 assert.throws(()=>core.deleteReleaseHistoryEntry(root,'old'));
 assert.equal(core.updateHistoryDiagnostics(root,'old',{}),false);
 const before=fs.readFileSync(link);
 fs.writeFileSync(file+'.admin-v2-pending','unresolved',{flag:'wx'});
 assert.throws(()=>core.appendReleaseHistory(root,{id:'two'}));
 assert.deepEqual(fs.readFileSync(file),before);
});

test('checkout and cleanup share one precreated workspace, reject existing or redirected job',async t=>{
 const {root,rt,work}=fixture(t);
 t.mock.method(runtime,'worktrees',()=>runtime.layout(root,rt).work);
 const {createReleaseWorktree,removeReleaseWorktree}=require('../src/releaseWorktree');
 const calls=[],job='123-abc',dest=path.join(work,job);
 const fake=async(cmd,args)=>{calls.push(args);return {status:0};};
 const create=()=>createReleaseWorktree(root,rt,job,'a'.repeat(40),fake);
 assert.equal(await create(),dest);
 fs.mkdirSync(dest);
 await assert.rejects(create);
 await removeReleaseWorktree(root,rt,job,fake);
 assert.equal(calls.length,2);
 assert.ok(calls.every(args=>args.includes(dest)));
 fs.rmdirSync(dest);
 fs.symlinkSync(root,dest,'junction');
 await assert.rejects(removeReleaseWorktree(root,rt,job,fake));
 assert.equal(calls.length,2);
 assert.ok(!fs.existsSync(path.join(rt,'.release-worktrees')));
});
