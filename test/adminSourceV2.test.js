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
 const history=path.join(dir,'history.json'),file=path.join(dir,'private.json'),driver=path.join(dir,'site.cjs');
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
  f.boundEnv=site.bind({RELEASE_PUBLISHER_HISTORY_FILE:history},file,f.env.RELEASE_PUBLISHER_ADMIN_V2_SHA256);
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
test('independent server, plan, worker and history use the pinned site source only',async t=>{
 const f=setup(t);
 assert.equal(analyzeReleaseChanges(f.root,f.request,f.boundEnv).targetCommit,f.auth.candidate);
 const job=await run(f);
 assert.equal(job.status,'EXECUTED',JSON.stringify(job.logs));
 assert.equal(job.sourceProjectRoot,f.auth.root);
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
