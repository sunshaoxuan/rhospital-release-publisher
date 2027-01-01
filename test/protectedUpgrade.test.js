'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const file='scripts/protected-upgrade.ps1';
const source=fs.readFileSync(file,'utf8');
const runtime='scripts/protected-runtime.ps1';
const read=p=>fs.readFileSync(p,'utf8').replaceAll('\r\n','\n');
const sha=createHash('sha256').update(read(runtime)).digest('hex');
test('only immutable, independently reviewed helper functions are loaded',()=>{
 assert.ok(source.includes("$pin='"+sha+"'"));
 assert.match(source,/\$Action='Check'/);
 assert.doesNotMatch(source,/Start-Process|Invoke-Expression|SetEnvironmentVariable|\/api\/(?:plan|execute)|--no-verify|Set-ExecutionPolicy|git pull/i);
 for(const p of [runtime,'src/protectedRuntime.js','server.js','scripts/run-release-console.ps1']){
  const bytes=Buffer.from(read(p));
  const oid=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  assert.ok(source.includes("'"+p+"'='"+oid+"'"),p);
 }
});
test('upgrade requires strict evidence, local trust, exact version, idle barrier and reversible original layout',()=>{
 const script=String.raw`
 $ErrorActionPreference='Stop'
 Set-StrictMode -Version Latest
 foreach($path in 'scripts/protected-runtime.ps1','scripts/protected-upgrade.ps1'){
  $err=$null
  $ast=[Management.Automation.Language.Parser]::ParseFile((Resolve-Path $path),[ref]$null,[ref]$err)
  if($err){throw $err}
  foreach($fn in $ast.EndBlock.Statements){
   if($fn -is [Management.Automation.Language.FunctionDefinitionAst] -and $fn.Name -in
     'Need','ExactKeys','Scope','SourceProof','TrustPaths','LiveResult','AllowRollback','HostLine','StateName','StateCheck','Rules','ChildFlags','CandidateIdentity'){
    . ([scriptblock]::Create($fn.Extent.Text))
   }
  }
 }
 function Reject($fn){try{& $fn}catch{if($_.Exception.Message -notlike 'BLOCKED *'){throw};return};throw "accepted $fn"}
 $root='C:\protected'
 $old="$root\old"
 $new="$root\new"
 $base='a'*40
 $origin='fixture'
 $now=[long]100
 $doc=@{protocol='publisher-upgrade/v1';repository=$origin;baseline=$base;master=('b'*40);tree=('c'*40);
  sid='S-1-5-21-1-2-3-4';expires=[long]200;formal='PASS';rollback=$true}
 foreach($k in 'host','oldContent','newContent','history','snapshot','bundle','source','git','gitConfig','tool'){$doc[$k]='d'*64}
 Scope $doc $now
 foreach($k in 'protocol','repository','baseline','master','tree','sid','formal','source','bundle','gitConfig'){
  $bad=$doc.Clone();$bad[$k]='wrong';Reject {Scope $bad $now}
 }
 Reject {Scope ($doc+@{extra=1}) $now}
 Reject {Scope $doc 201}
 $keys=@('documents','publisher-policy','publisher-runner','publisher-admin','publisher-plan','publisher-plugin','publisher-console','publisher-source','publisher-recovery')
 $r=@{state='PASS';baseline=$base;candidateTree=$doc.tree;policyIdentity=$doc.tree;changedPaths=@('server.js');selectedKeys=$keys;
  checks=@($keys|ForEach-Object {@{key=$_;reused=$true}})}
 SourceProof $r
 $bad=$r.Clone();$bad.policyIdentity=$doc.master;Reject {SourceProof $bad}
 $bad=$r.Clone();$bad.selectedKeys=$keys+$keys;Reject {SourceProof $bad}
 $bad=$r.Clone();$bad.checks=@();Reject {SourceProof $bad}
 $bad=$r.Clone();$bad.state='FAIL';Reject {SourceProof $bad}
 $lf=[char]10
 TrustPaths (@($root,$old,$new) -join $lf)
 Reject {TrustPaths (@($root,$old) -join $lf)}
 Reject {TrustPaths (@($root,$old,$new,'*') -join $lf)}
 $proof='fixture'
 function Json($p){$r}
 $members=@(
  'febfe3634029bc35677087f000d071041da83358 scripts/protected-runtime.ps1',
  '92ece684144758f4aa5e9428a680709f188b2ee8 scripts/run-release-console.ps1',
  '493809b792b24d48f78ab91c406e92f6c4c10ffa server.js',
  'ddc52beaad5b22318ecda93affae37b0cd8b3eb8 src/protectedRuntime.js',
  '8bed48b037a16fe2d86944a23c98363b75951e8a service/RHospitalReleaseConsoleService.cs'
 )
 $listing=($members | ForEach-Object {'100644 blob '+$_.Replace(' ',[string][char]9)}) -join $lf
 function GitAt($dir,$argv){
  switch($argv[0]){
   'rev-parse' {$doc.tree}
   'merge-base' {$base}
   'diff' {'server.js'}
   'ls-tree' {$listing}
   default {throw 'unexpected invocation'}
  }
 }
 CandidateIdentity
 $good=$listing
 $listing=$good.Replace('493809b792b24d48f78ab91c406e92f6c4c10ffa','bc5c1d6f6f0c450e364aec2b76e4ce9821cd61b0')
 Reject {CandidateIdentity}
 $listing=$good.Replace('100644','120000')
 Reject {CandidateIdentity}
 $listing=$good.Replace('server.js','server2.js')
 Reject {CandidateIdentity}
 $listing=$good
 $r.changedPaths=@('extra')
 Reject {CandidateIdentity}
 $jobs=@{busy=$false;job=$null}
 $run=@{commit=$base;processId=42;contentHash=$doc.oldContent;dirty=$false}
 $v=@{runtime=$run;repository=$run.Clone();status='UP_TO_DATE';publisherUpdateProtocol=1}
 LiveResult $v $jobs 42 $base $doc.oldContent $false
 Reject {LiveResult $v $jobs 43 $base $doc.oldContent $false}
 Reject {LiveResult $v $jobs 42 $base $doc.oldContent $true}
 $v.status='UNCOMMITTED_CHANGES'; $v.repository.dirty=$true
 LiveResult $v $jobs 42 $base $doc.oldContent $true
 $jobs.busy=$true; Reject {LiveResult $v $jobs 42 $base $doc.oldContent $true}
 $jobs.busy=$false
 $run.commit=$doc.master;$v.repository=$run.Clone();$v.status='UP_TO_DATE'
 $v.protectedRuntime=1;$v.adminBinding='none'
 LiveResult $v $jobs 42 $doc.master $doc.newContent $false
 $v.adminBinding='plan';Reject {LiveResult $v $jobs 42 $doc.master $doc.newContent $false}
 $v.adminBinding='none';$v.protectedRuntime=0;Reject {LiveResult $v $jobs 42 $doc.master $doc.newContent $false}
 $identity=@{Name='domain\operator'}
 $binary='host.exe'
 $Token='fixture'
 $ApprovalSha256='approved'
 $record=@{approval=$ApprovalSha256;prior=(HostLine $old);candidate=(HostLine $new)}
 $lease=@{kind='update';schema=1;token=$Token}
 AllowRollback $record $lease $record.candidate
 Reject {AllowRollback $record $lease 'other'}
 $lease.kind='job';Reject {AllowRollback $record $lease $record.prior}
 $lease.kind='update';$doc.rollback=$false;Reject {AllowRollback $record $lease $record.prior}
 StateName '.release-history.json.admin-first-install' $true
 foreach($leaf in 'admin-v2-8787.json','admin-preview-8787.json','.release-history.json.admin-reviewed-v1','.release-history.json.admin-v2-pending','.release-history.json.admin-first-install'){
  Reject {StateName $leaf $false}
 }
 $state='history';$work='work';$binding='v2';$execute='execute';$svc='service'
 function Exists($p){$p -eq $occupied}
 foreach($occupied in $state,$work,$binding,$execute){Reject {StateCheck}}
 $admins=@('system','admins')
 $UserSid='operator'
 $log=@{IdentityReference=@{Value=$UserSid};AccessControlType='Allow';PropagationFlags=0;InheritanceFlags=0;FileSystemRights=0x1201bf}
 Rules original admins @($log)
 Reject {Rules read admins @($log)}
 $log.FileSystemRights=0x1301bf;Reject {Rules original admins @($log)}
 'SCOPE_PASS'
 `;
 assert.equal(execFileSync('powershell',['-NoProfile','-NonInteractive','-Command',script],{encoding:'utf8'}).trim(),'SCOPE_PASS');
});
test('service switch preserves native lock through the version handshake, boot reads no history before Prepare',()=>{
 const server=read('server.js');
 assert.match(server,/if\(protectedMode && independentEnv\)runtime.current\(__dirname\)/);
 const probe=server.slice(server.indexOf("pathname === '/api/version'"),server.indexOf("pathname === '/api/config'"));
 assert.match(probe,/protectedRuntime:1/);
 assert.doesNotMatch(probe,/runtime.current|assertPublisherActionReady|readReleaseHistory/);
 const activity=server.slice(server.indexOf("pathname === '/api/jobs/active'"),server.indexOf("pathname.startsWith('\/api\/jobs\/')"));
 assert.match(activity,/publisherActivity/);
 assert.doesNotMatch(activity,/runtime.current|assertPublisherActionReady|readReleaseHistory/);
 const section=(a,b)=>source.slice(source.indexOf('function '+a),source.indexOf('function '+b));
 const ordered=(block,...steps)=>{
  let at=-1;
  for(const step of steps){at=block.indexOf(step,at+1);assert.ok(at>=0,step);}
 };
 ordered(section('SwitchTree','AllowRollback'),'Move("$stage\\lock",$lock)','WriteNew $guard','Live $old $true','Fence','Stop-Service','Stopped','Move($guard','Activate');
 ordered(section('Activate','SwitchTree'),'Fence','TreeFacts','Stopped','sc.exe','Stopped','Fence','Start-Service','Live $dir','TreeFacts','Fence','Own','Move($lock');
 ordered(section('RecoverTree','Upgrade'),'AllowRollback','Fence','TreeFacts $old','Live $new','Stop-Service','Stopped','Activate');
 ordered(section('PrepareTree','TreeFacts'),'CandidateIdentity','worktree','WriteNew $log',"'Write','Allow'",'Set-Acl -LiteralPath $log');
 assert.match(read('src/publisherOperationLock.js'),/kind !== 'job'/);
 assert.match(read('src/publisherVersion.js'),/publisher-update-\*\.guard/);
});
