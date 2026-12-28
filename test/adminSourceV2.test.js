const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {text}=require('../src/changeValidationGit');
const {hash}=require('../src/changeValidationReceipts');
const {managed,save,read}=require('./helpers/adminFixture');
const {createPlan,analyzeReleaseChanges}=require('../src/releasePublisherCore');
const site=require('../src/adminSourceV2');
const admin=require('../src/adminRelease');
const example=require('../docs/design/admin-source-v2.example.json');
function setup(t,edit=()=>{}){
 const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'publisher-site-')));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const root=path.join(dir,'repo'),origin=path.join(dir,'rhospital-admin.git');
 fs.mkdirSync(root);
 const git=(...args)=>text(root,...args);
 git('init','-q','-b','master');
 git('init','-q','--bare',origin);
 git('remote','add','origin',origin);
 const {plugin,execution,impact,authorization,request}=structuredClone(example);
 edit({plugin,execution,impact});
 const put=(p,data)=>save(path.join(root,p),data);
 put('release/publisher/admin.json',plugin);
 put('release/publisher/admin-execution.json',execution);
 put('release/release-impact.json',impact);
 put('checks/site.test.js','throw Error("publisher must not run this")');
 put('package.json',{});
 put('context/Dockerfile','synthetic');
 const commit=()=>{
  git('add','-A');
  git('-c','user.name=test','-c','user.email=test@example.invalid','commit','-qm','synthetic');
  git('push','-q','origin','HEAD:master');
  return git('rev-parse','HEAD');
 };
 const history=path.join(dir,'console','.release-history.json'),file=path.join(dir,'private.json'),driver=path.join(dir,'site.cjs');
 save(history,[]);
 save(path.join(dir,'fault'),'');
 fs.copyFileSync(path.join(__dirname,'fixtures/admin/site.cjs'),driver);
 const auth={...authorization,root,origin,candidate:commit(),tree:git('rev-parse','HEAD^{tree}'),
  driver,driverSha256:hash(fs.readFileSync(driver)),nonce:crypto.randomBytes(32).toString('hex'),
  expiresAt:new Date(Date.now()+3600000).toISOString()};
 const f={site:true,dir,root:path.join(dir,'absent-game'),history,request,file,auth,git};
 f.pin=()=>{
  fs.writeFileSync(file,JSON.stringify(auth),{mode:0o600});
  request.gitCommit=auth.candidate;
  request.appTag=auth.tag;
  f.env={RELEASE_PUBLISHER_HISTORY_FILE:history,RELEASE_PUBLISHER_ADMIN_V2_FILE:file,
   RELEASE_PUBLISHER_ADMIN_V2_SHA256:hash(fs.readFileSync(file))};
  if(f.trustFile){
   f.env.RELEASE_PUBLISHER_ADMIN_TRUST_FILE=f.trustFile;
   f.env.RELEASE_PUBLISHER_ADMIN_TRUST_SHA256=hash(fs.readFileSync(f.trustFile));
  }
  f.boundEnv=site.bind({RELEASE_PUBLISHER_HISTORY_FILE:history},file,f.env.RELEASE_PUBLISHER_ADMIN_V2_SHA256,
   f.trustFile,f.env.RELEASE_PUBLISHER_ADMIN_TRUST_SHA256);
 };
 f.upgrade=r=>{
  auth.previous={sourceId:r.sourceId,commit:r.commit,image:r.image,imageId:r.imageId,artifactSha256:r.artifactSha256};
  auth.firstInstall=false;
  auth.tag='site-002';
  execution.baseline=r.commit;
  impact.assessmentId='admin-site-002';
  impact.targets.admin.coveredRuntimePaths=['release/publisher/admin-execution.json'];
  put('release/publisher/admin-execution.json',execution);
  put('release/release-impact.json',impact);
  auth.candidate=commit();
  auth.tree=git('rev-parse','HEAD^{tree}');
  f.pin();
 };
 f.pin();
 f.plan=(patch={})=>createPlan(f.root,{...request,...patch},f.boundEnv);
 return f;
}
async function run(f,fault=''){
 save(path.join(f.dir,'fault'),fault);
 if(!f.trustFile){
  // Unbound first installs remain a library-only fixture. Never grant these through HTTP.
  const {createReleaseWorktree,removeReleaseWorktree,isolatedGit}=require('../src/releaseWorktree');
  const publisherRoot=path.join(f.dir,'console'),jobId='1-abc';
  const root=await createReleaseWorktree(f.auth.root,publisherRoot,jobId,f.auth.candidate,isolatedGit);
  const lease=require('../src/publisherOperationLock').acquireOperationLock(path.join(publisherRoot,'.service','publisher-operation.lock'),'job');
  try{
   const {planDigest}=f.plan();
   const job=await core.executePlan(root,{...f.request,planDigest},f.boundEnv,
     {publisherRoot,jobId,checkOwner(){assert(lease.owner.token);}});
   return job;
  }finally{
   await removeReleaseWorktree(f.auth.root,publisherRoot,jobId,isolatedGit);
   lease.release();
  }
 }
 f.installation=f.bound=true;
 const server=await managed(f);
 try{
  const call=server.call;
  const analysis=await call('changes',f.request);
  assert.equal(analysis.data.targetCommit,f.auth.candidate,JSON.stringify(analysis.data));
  const preview=await call('plan',f.request);
  assert.equal(preview.status,200,JSON.stringify(preview.data));
  const {planDigest}=preview.data;
  assert(!JSON.stringify(preview.data).includes(f.file));
  const body={...f.request,planDigest};
  const key=crypto.createHash('sha256').update('admin-install-key/v1\n').update(fs.readFileSync(f.file)).digest();
  const headers={'x-rhospital-admin-install':crypto.createHmac('sha256',key).update('POST /api/execute\n'+planDigest).digest('hex')};
  assert.equal((await call('execute',body)).status,403);
  const start=await call('execute',body,'POST',headers);
  assert.equal(start.status,202,JSON.stringify(start.data));
  for(let i=0;i<300;i++){
   const job=(await call('jobs/'+start.data.id)).data;
   if(job.status!=='RUNNING' && (await call('jobs/active')).data.busy===false){
    const finished=(await call('jobs/'+start.data.id)).data;
    assert.equal(finished.executionProjectRoot,'',JSON.stringify(finished.logs));
    assert(!fs.existsSync(path.join(f.dir,'console','.service','publisher-operation.lock')));
    return finished;
   }
   await new Promise(resolve=>setTimeout(resolve,50));
  }
  assert.fail('isolated job timeout');
 }finally{await server.close();}
}
test('independent library plan, worker and history use the pinned site source only',async t=>{
 const f=setup(t);
 assert.equal(analyzeReleaseChanges(f.root,f.request,f.boundEnv).targetCommit,f.auth.candidate);
 const job=await run(f);
 assert.equal(job.status,'EXECUTED',JSON.stringify(job.logs));

 const records=read(f.history),r=admin.latest(records).adminReceipt;
 assert(!Object.hasOwn(r,'jarSha256'));
 assert.equal(r.artifactSha256,hash('synthetic site '+r.commit));
 assert.throws(()=>f.plan());
 const bad=structuredClone(records);
 bad[0].adminReceipt.health.status=500;
 assert.throws(()=>admin.latest(bad));
 assert.throws(()=>admin.latest(records,{...r,artifactSha256:'a'.repeat(64)}),/artifactSha256/);
 f.upgrade(r);
 const second=await run(f);
 assert.equal(second.status,'EXECUTED',JSON.stringify(second.logs));
 assert.equal(admin.latest(read(f.history)).adminReceipt.baseline,r.commit);
 assert.deepEqual(read(f.history)[1],records[0]);
});
test('independent requests cannot override source, elevate, change pin or infer a first install',t=>{
 const f=setup(t);
 for(const patch of [{root:f.dir},{command:'x'},{adminProtocol:'v1'},{adminFirstInstall:true},
   {gitCommit:'0'.repeat(40)},{dryRun:true},{driver:f.file},{appTag:'other'}])assert.throws(()=>f.plan(patch));
 assert.throws(()=>createPlan(f.root,f.request,{}));
 const old={releaseTarget:'admin',status:'EXECUTED',includeStackDeploy:true,dryRun:false,appTag:'old',
  imageTag:'hospital-admin:old',releaseCommit:'a'.repeat(40),completedStepKeys:['admin-health'],
  adminReceipt:{protocol:'admin-release/v1',target:'admin',mode:'production',commit:'a'.repeat(40),tree:'b'.repeat(40),
   image:'hospital-admin:old',imageId:'sha256:'+'a'.repeat(64),jarSha256:'b'.repeat(64),healthy:true}};
 save(f.history,[old]);
 assert.throws(()=>f.plan(),/旧源/);
 save(f.history,[old,{...old,adminReceipt:{...old.adminReceipt,jarSha256:'c'.repeat(64)}}]);
 assert.throws(()=>f.plan(),/jarSha256/);
 save(f.history,[{...old,status:'INTERRUPTED'}]);
 assert.throws(()=>f.plan(),/待复核/);
 save(f.history,[]);
 save(f.file,{...f.auth,firstInstall:false});
 assert.throws(()=>f.plan(),/漂移/);
 f.pin();
 f.git('remote','set-url','origin',f.dir);
 assert.throws(()=>f.plan(),/来源/);
});
test('reject unsafe paths, shell declarations, missing coverage, wrong steps and health',t=>{
 for(const edit of [x=>x.execution.build.artifact='context/../bad.tar.gz',x=>x.execution.build.dockerfile='package.json',
  x=>x.execution.steps.reverse(),x=>x.execution.runtime.health='//external',x=>x.plugin.units[0].run.kind='shell',
  x=>x.plugin.coverage[0].paths.pop(),x=>x.execution.build.command='npm run build']){
  const f=setup(t,edit);
  assert.throws(()=>f.plan());
 }
});
for(const fault of ['digest','link','drift','health'])test('site rejects '+fault+' without recording success',async t=>{
 const f=setup(t);
 const job=await run(f,fault);
 assert.equal(job.status,fault==='health'?'RECOVERY_REQUIRED':'ERROR',JSON.stringify(job.logs));
 assert(!read(f.history).some(h=>h.status==='EXECUTED'));
 assert.equal(fs.existsSync(f.history+'.admin-v2-pending'),fault==='health');
 if(fault==='health')assert.throws(()=>f.plan(),/未决/);
 assert.equal(fs.readFileSync(path.join(f.dir,'calls'),'utf8').trim().split('\n').at(-1),
  fault==='health'?'admin-health':fault==='link'?'admin-package':'admin-image');
});

const crossing=require('../src/adminHandover');
const core=require('../src/releasePublisherCore');
function reviewed(t,count=5){
 const f=setup(t,x=>{x.execution.baseline=crossing.baseline;});
 f.auth.topology=structuredClone(require('../docs/design/admin-handover.example.json').authorization.topology);
 const old=['EXECUTED','ERROR','CANCELLED','RECOVERY_REQUIRED','EXECUTED'].map((status,i)=>({
  id:'old-'+i,releaseTarget:'admin',dryRun:false,status,releaseCommit:'a'.repeat(40),includeStackDeploy:true,
  imageTag:'hospital-admin:legacy',appTag:'legacy',completedStepKeys:status==='EXECUTED'?admin.fixed:[],
  adminReceipt:{protocol:'admin-release/v1',target:'admin',mode:'production',commit:'a'.repeat(40),tree:'c'.repeat(40),
    image:'hospital-admin:legacy',imageId:'sha256:'+'b'.repeat(64),jarSha256:(i===4?'2':'1').repeat(64),
    healthy:status==='EXECUTED'}}));
 while(old.length<count)old.push({...old[1],id:'old-'+old.length});
 old.push({id:'other',releaseTarget:'forum',status:'EXECUTED',dryRun:false});
 const previous={environment:'test-env',service:'hospital-admin',instanceId:'site-old',
  imageId:'sha256:'+'d'.repeat(64),artifactSha256:'e'.repeat(64)};
 save(f.history,JSON.stringify(old,null,3)+'\n');
 save(path.join(f.dir,'runtime.json'),previous);
 const privateDir=path.join(f.dir,'protected');
 fs.mkdirSync(privateDir,{mode:0o700});
 const collector=path.join(privateDir,'observer.cjs');
 fs.copyFileSync(path.join(__dirname,'fixtures/admin/observer.cjs'),collector);
 const approver=crypto.generateKeyPairSync('ed25519'),observer=crypto.generateKeyPairSync('ed25519');
 const pub=k=>k.publicKey.export({format:'der',type:'spki'}).toString('base64');
 fs.writeFileSync(path.join(privateDir,'key'),observer.privateKey.export({format:'pem',type:'pkcs8'}),{mode:0o600});
 Object.assign(f.auth,{previous,firstInstall:false,handoverId:hash('synthetic approval')});
 save(f.file,f.auth);
 const decisions=old.slice(0,-1).map(h=>{
  const evidence='offline disposition '+h.id, evidenceSha256=hash(evidence);
  fs.writeFileSync(path.join(privateDir,evidenceSha256+'.review'),evidence,{mode:0o600});
  return {id:h.id,status:h.status,recordDigest:hash(h),evidenceSha256,
    disposition:h.status==='EXECUTED'?'retired':h.status==='RECOVERY_REQUIRED'?'resolved':'verified-no-pending'};
 });
 const p={protocol:crossing.baseline,id:f.auth.handoverId,reviewer:'offline-reviewer',
  issuedAt:new Date(Date.now()-60000).toISOString(),expiresAt:f.auth.expiresAt,
  authorizationDigest:hash(fs.readFileSync(f.file)),sourceId:hash(f.auth.origin),candidate:f.auth.candidate,tree:f.auth.tree,
  image:'hospital-admin:'+f.auth.tag,artifactSha256:hash('synthetic site '+f.auth.candidate),
  historyDigest:hash(old),historyBytesSha256:hash(fs.readFileSync(f.history)),markerDigest:null,previous,decisions,
  conflicts:[{imageId:old[0].adminReceipt.imageId,digests:['1'.repeat(64),'2'.repeat(64)]}],
  retiredDriverSha256:hash('retired'),collectorSha256:hash(fs.readFileSync(collector)),observerKey:pub(observer)};
 f.trustFile=path.join(privateDir,'trust.json');
 f.sign=()=>{
  const signature=crypto.sign(null,Buffer.from(hash(p)),approver.privateKey).toString('hex');
  fs.writeFileSync(f.trustFile,JSON.stringify({approverKey:pub(approver),observerKey:pub(observer),
   collector,collectorSha256:p.collectorSha256,approval:p,signature}),{mode:0o600});
  f.pin();
 };
 f.sign();
 return Object.assign(f,{p,old,collector});
}
test('reviewed transfer preserves all evidence and allows only a later same-source upgrade',async t=>{
 const f=reviewed(t),raw=fs.readFileSync(f.history);
 assert.throws(()=>admin.latest(f.old),/jarSha256/);
 assert.deepEqual(f.plan().changeAnalysis.targets.admin.changedPaths.sort(),
   [...example.impact.targets.admin.coveredRuntimePaths].sort());
 const job=await run(f);
 assert.equal(job.status,'EXECUTED',JSON.stringify(job.logs));
 assert.equal(job.sourceProjectRoot,f.auth.root);
 assert.deepEqual(fs.readFileSync(crossing.archivePath(f.history)),raw);
 assert(fs.readFileSync(f.history,'utf8').endsWith(raw.toString().slice(1)));
 assert(!JSON.stringify(job).includes(f.trustFile));
 const entries=read(f.history),trust=site.trustFor(f.boundEnv);
 assert.throws(()=>admin.latest(entries));
 const r=admin.latest(entries,null,trust).adminReceipt;
 assert.equal(r.firstInstall,false);
 assert.deepEqual(r.topology,f.auth.topology);
 assert.deepEqual(r.deploy.topology,f.auth.topology);
 assert.deepEqual(r.preflight.topology,f.auth.topology);
 assert.equal(r.database,'none');
 assert.equal(r.baseline,crossing.baseline);
 assert.deepEqual(r.handover.observations.map(v=>v.body.phase),['before','deploy','after']);
 assert.throws(()=>f.plan(),/消费|漂移/);
 for(const corrupt of [h=>h[1].status='ERROR',h=>h[0].adminReceipt.handover.observations[1].body.challenge=hash('bad'),
  h=>h[0].adminReceipt.deploy.guard.expected.instanceId='bad',h=>h[0].adminReceipt.artifactSha256='2'.repeat(64)]){
  const copy=structuredClone(entries);
  corrupt(copy);
  assert.throws(()=>admin.latest(copy,null,trust));
 }
 const env={RELEASE_PUBLISHER_HISTORY_FILE:f.history};
 assert.throws(()=>core.deleteReleaseHistoryEntry(f.root,'other',env));
 assert.equal(core.updateHistoryDiagnostics(f.root,'other',{},env),false);
 core.appendReleaseHistory(f.root,{id:'other2',releaseTarget:'game',dryRun:true,status:'DRY_RUN'},env,1);
 assert.deepEqual(read(f.history).slice(1),entries);
 delete f.auth.handoverId;
 f.upgrade(r);
 const second=await run(f);
 assert.equal(second.status,'EXECUTED',JSON.stringify(second.logs));
 const final=read(f.history);
 assert.equal(admin.latest(final,null,site.trustFor(f.boundEnv)).adminReceipt.baseline,r.commit);
 assert.deepEqual(final.slice(-f.old.length),f.old);
 for(const alter of [r=>r.database='shared',r=>r.topology.databaseAccess=true,
    r=>r.preflight.topology.sameDatabase=true,r=>r.deploy.topology.apiAvailabilityRequired=true]){
  const changed=structuredClone(final);
  alter(changed.find(h=>h.adminReceipt?.baseline===crossing.baseline).adminReceipt);
  assert.throws(()=>admin.latest(changed,null,trust));
 }
 assert.throws(()=>admin.latest(final,{imageId:f.old[0].adminReceipt.imageId},trust),/禁止复用/);
});
test('reviewed transfer rejects incomplete review, ambiguous jobs, substituted trust, stale or missing material',t=>{
 const f=reviewed(t),initial=structuredClone(f.p);
 for(const mutate of [p=>p.decisions.pop(),p=>p.decisions[3].disposition='retired',p=>p.conflicts=[],
   p=>p.historyDigest=hash('changed'),p=>p.decisions[2].recordDigest=hash('other')]){
  Object.assign(f.p,structuredClone(initial));mutate(f.p);f.sign();assert.throws(()=>f.plan());
 }
 for(const status of ['RUNNING','INTERRUPTED','NEW_STATUS']){
  const h=structuredClone(f.old);h[3].status=status;
  assert.throws(()=>crossing.review(h,{...initial,historyDigest:hash(h)}));
 }
 Object.assign(f.p,structuredClone(initial));f.sign();
 fs.appendFileSync(f.history,' ');
 assert.throws(()=>f.plan(),/漂移/);
 save(f.history,JSON.stringify(f.old,null,3)+'\n');
 const trust=read(f.trustFile);
 save(f.trustFile,{...trust,signature:'0'.repeat(128)});
 assert.throws(()=>f.pin());
 f.p.expiresAt=new Date(Date.now()-1000).toISOString();
 assert.throws(()=>f.sign());
 Object.assign(f.p,structuredClone(initial));f.sign();
 fs.appendFileSync(path.join(path.dirname(f.trustFile),f.p.decisions[3].evidenceSha256+'.review'),'x');
 assert.throws(()=>f.plan());
});
for(const fault of ['signature','challenge','stale','change','reuse','artifact','guard','after']){
 test('reviewed transfer blocks '+fault+' and does not consume a second attempt',async t=>{
  const f=reviewed(t);
  if(fault==='artifact'){f.p.artifactSha256=hash('unapproved');f.sign();}
  const job=await run(f,fault);
  const written=['guard','after'].includes(fault);
  assert.equal(job.status,written?'RECOVERY_REQUIRED':'ERROR',JSON.stringify(job.logs));
  const log=path.join(f.dir,'calls');
  assert.equal(fs.existsSync(log) && fs.readFileSync(log,'utf8').includes('admin-deploy'),written);
  assert.equal(fs.existsSync(f.history+'.admin-v2-pending'),written);
  assert(!read(f.history).some(h=>h.adminReceipt?.protocol==='admin-release/v2' && h.status==='EXECUTED'));
  assert.throws(()=>f.plan());
  fs.copyFileSync(crossing.archivePath(f.history),f.history);
  assert.throws(()=>f.plan(),/消费|未决/);
 });
}

test('API-only topology is closed, v2-only and incompatible with database work',t=>{
 const api=require('../docs/design/admin-handover.example.json').authorization.topology;
 assert.equal(admin.validTopology(api,true),false);
 assert(admin.validV2Topology(example.authorization.topology));
 assert(admin.validV2Topology(require('../docs/design/admin-first-install.example.json').installTopologyV2));
 const f=setup(t);
 for(const k of Object.keys(api)){
  const missing={...api};delete missing[k];
  assert(!admin.validV2Topology(missing));
  f.auth.topology={...api,[k]:!api[k]};
  assert.throws(f.pin);
 }
 for(const key of ['sameDatabase','requiredResourcesReachable','databasePortsPrivate','beforeSha256']){
  f.auth.topology={...api,[key]:true};
  assert.throws(f.pin);
 }
 const db=setup(t,x=>{x.execution.database='shared';});
 db.auth.topology=api;db.pin();
 assert.throws(()=>db.plan());
});
test('inherited v2 values alone cannot start an authorized console',async t=>{
 const f=reviewed(t);
 await assert.rejects(managed(f),/8787/);
 f.bound=f.installation=f.skipBinding=true;
 await assert.rejects(managed(f),/绑定/);
});
test('managed binding checks every field, exclusive identity and replacements on each read',t=>{
 const f=reviewed(t),dir=path.join(f.dir,'console','.service');
 fs.mkdirSync(dir,{recursive:true});
 const file=path.join(dir,'admin-v2-8787.json');
 const data={authorizationFile:f.file,authorizationSha256:hash(fs.readFileSync(f.file)),
  trustFile:f.trustFile,trustSha256:hash(fs.readFileSync(f.trustFile))};
 const bind=()=>site.bind({},f.file,data.authorizationSha256,f.trustFile,data.trustSha256,dir);
 const write=value=>fs.writeFileSync(file,typeof value==='string'?value:JSON.stringify(value),{mode:0o600});
 for(const value of [{...data,extra:true},{...data,trustFile:undefined},{...data,authorizationSha256:'a'.repeat(64)},
   JSON.stringify(data).replace('{','{"trustFile":"other",')]){
  write(value);assert.throws(bind);
 }
 write(data);
 const env=bind();
 const old=path.join(dir,'admin-preview-8787.json');
 save(old,'{}');assert.throws(()=>site.trustFor(env));fs.unlinkSync(old);
 fs.renameSync(file,file+'.old');write(data);
 assert.throws(()=>site.trustFor(env),/替换/);
 const second=bind();
 fs.linkSync(f.trustFile,f.trustFile+'.alias');
 assert.throws(()=>site.trustFor(second));
 fs.unlinkSync(f.trustFile+'.alias');
 const third=bind(),bytes=fs.readFileSync(f.file);
 fs.renameSync(f.file,f.file+'.old');fs.writeFileSync(f.file,bytes,{mode:0o600});
 assert.throws(()=>site.trustFor(third));
});

test('41 signed reviews use one fresh PowerShell process per ACL round including parent directories',t=>{
 const f=reviewed(t,41);
 f.plan();
 const service=path.join(f.dir,'console','.service');
 fs.mkdirSync(service,{recursive:true});
 const binding=path.join(service,'admin-v2-8787.json');
 fs.writeFileSync(binding,'{}',{mode:0o600});
 const child=require('node:child_process');
 const filename=require.resolve('../src/adminHandover');
 const original=require('node:module').createRequire(filename);
 const captured=[];
 let deny='';
 // Exercise the actual batch and transport with synthetic Windows principals on the offline host.
 function execFileSync(binary,args,options){
  assert.match(binary,/powershell\.exe$/i);
  const paths=JSON.parse(Buffer.from(options.input,'base64'));
  captured.push(paths);
  const mock=`
   function Get-Acl([string]$LiteralPath) {
     $obj=[PSCustomObject]@{File=$LiteralPath}
     $obj | Add-Member ScriptMethod GetOwner { $sid=if($this.File -eq $env:DENY){'unknown'}else{'S-1-5-18'}
       return [PSCustomObject]@{Value=$sid} }
     $obj | Add-Member ScriptMethod GetAccessRules { return @() }
     return $obj
   }
  `;
  const cmd=args.at(-1).replace('[Security.Principal.WindowsIdentity]::GetCurrent().User.Value',"'fixture'");
  return child.execFileSync('powershell',[...args.slice(0,-1),mock+cmd],
    {...options,env:{...process.env,DENY:deny},stdio:['pipe','pipe','pipe']});
 }
 const mod={exports:{}};
 require('node:vm').runInNewContext(fs.readFileSync(filename,'utf8'),{
  process:{platform:'win32',env:{SystemRoot:f.dir}},module:mod,Buffer,
  require:name=>name==='node:child_process'?{...child,execFileSync}:original(name)
 },{filename});
 const identities=new Map();
 const load=()=>{
  const round=mod.exports.protection(identities);
  round.read(binding,true);
  return mod.exports.load(f.trustFile,f.env.RELEASE_PUBLISHER_ADMIN_TRUST_SHA256,f.auth,f.file,[],round);
 };
 for(let i=1;i<=2;i++){
  assert.equal(load().active,true);
  assert.equal(captured.length,i);
  const paths=captured.at(-1);
  const files=[binding,f.trustFile,f.file,f.auth.driver,f.collector,
    ...f.p.decisions.map(d=>path.join(path.dirname(f.trustFile),d.evidenceSha256+'.review'))];
  assert.equal(paths.filter(p=>p.endsWith('.review')).length,41);
  assert.deepEqual(paths.sort(),[...new Set([...files,...files.map(p=>path.dirname(p))])].sort());
 }
 t.diagnostic('ACL reviews=41 successfulRounds=2 PowerShellProcesses='+captured.length+' pathsPerRound='+captured[0].length);
 deny=path.dirname(f.trustFile);
 assert.throws(load,/交接授权/);
 assert.equal(captured.length,3);
 deny=captured[0].find(p=>p.endsWith('.review'));
 assert.throws(load,/交接授权/);
 assert.equal(captured.length,4);
});
