const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs');
const {fixture,save,read}=require('./helpers/adminFixture');
const admin=require('../src/adminRelease');
const {createPlan,executePlan,analyzeReleaseChanges}=require('../src/releasePublisherCore');
function setup(t,options){
 const f=fixture(options);
 t.after(f.cleanup);
 f.plan=(overrides={})=>createPlan(f.root,{...f.request,...overrides},f.env);
 f.run=(overrides={})=>executePlan(f.root,{...f.request,...overrides},f.env);
 return f;
}
test('first explicit installation checks complete inputs with no game inheritance',async t=>{
 const f=setup(t);
 const plan=f.plan();
 assert.equal(plan.changeAnalysis.targets.admin.changedPaths.length,8);
 assert.equal(plan.changeAnalysis.targets.admin.baselineCommit,null);
 assert.deepEqual(plan.steps.map(s=>s.key),[...admin.fixed,'admin-rollback']);
 assert.throws(()=>f.plan({dryRun:false,adminRehearsal:false}),/首发/);
 assert.throws(()=>f.plan({gitCommit:f.base}),/远端/);
 assert.throws(()=>f.plan({remoteSshTarget:'other'}),/固定/);
 await f.run({adminRehearsal:false});
 assert.deepEqual(read(f.state).calls,[]);
 const initial=read(f.state).game;
 const result=await f.run();
 assert.equal(result.status,'DRY_RUN',result.logs.join('\n'));
 const [record,game]=read(f.history);
 assert.deepEqual(game,f.game);
 assert.equal(admin.latest([record,game]),null);
 assert.equal(record.adminReceipt.source.candidateCommit,f.candidate);
 assert.equal(record.adminReceipt.healthy,true);
 assert.equal(record.adminReceipt.tree,f.git('rev-parse','HEAD^{tree}'));
 assert.equal(record.adminReceipt.imageId,read(f.state).admin.imageId);
 assert.deepEqual(read(f.state).calls,admin.fixed.slice(1));
 assert.deepEqual(read(f.state).game,initial);
});
test('game-only change ignored, shared evaluated independently and unknown rejected',t=>{
 const game=setup(t,{established:true,change:'game/start'});
 assert.deepEqual(analyzeReleaseChanges(game.root,game.request,game.env).changedTargets,[]);
 assert.throws(()=>game.plan(),/没有后台/);
 const shared=setup(t,{established:true,change:'common/catalog.txt'});
 const analysis=shared.plan().changeAnalysis;
 assert.deepEqual(analysis.changedTargets,['admin']);
 assert.deepEqual(analysis.targets.admin.changedPaths,['common/catalog.txt']);
 assert.equal(analysis.targets.admin.baselineCommit,shared.base);
 assert.equal(read(shared.history)[0].releaseCommit,shared.candidate);
 assert.throws(()=>setup(t,{established:true,change:'unknown.txt'}).plan(),/UNMAPPED_ADMIN_CHANGE/);
});
for(const established of [false,true])test('health failure only restores admin, prior service '+established,async t=>{
 const f=setup(t,{established,fail:true});
 const before=read(f.state).game;
 const result=await f.run();
 assert.equal(result.status,'ROLLED_BACK',result.logs.join('\n'));
 assert.deepEqual(read(f.state).admin,f.previous);
 assert.deepEqual(read(f.state).game,before);
 assert.equal(read(f.state).calls.at(-1),'admin-rollback');
 assert.equal(admin.latest(read(f.history))?.releaseCommit,established?f.base:undefined);
 assert.equal(result.adminReceipt.removedNew,!established||undefined);
});
test('missing or conflicting app declarations and incomplete check lists fail closed',t=>{
 for(const edit of [
  ({spec})=>delete spec.firstInstall,
  ({plugin})=>plugin.units[0].inputs.pop(),
  ({write})=>write('applications/hospital-admin/src/unowned','new'),
  ({spec})=>spec.steps.push('admin-deploy'),
  ({spec})=>spec.runtime.service='game',
  ({impact})=>delete impact.targets.admin,
  ({impact})=>impact.targets.admin.requiredChecks.pop(),
  ({impact})=>impact.targets.admin.requiredChecks.push(impact.targets.admin.requiredChecks[0]),
  ({impact})=>impact.targets.admin.requiredChecks.push({stepKey:'admin-migrate',reason:'不应该执行本次未声明的迁移'}),
  ({impact})=>impact.targets.admin.coveredRuntimePaths.pop()
 ])assert.throws(()=>setup(t,{edit}).plan());
 const f=setup(t);
 for(const change of [{noHistory:false},{driverSha256:'0'.repeat(64)},{runtime:{}},{mode:'production'},
  {previous:{target:'game',commit:f.base,image:'game:1',imageId:'sha256:'+'c'.repeat(64)}}]){
  save(f.file,{...f.auth,...change});assert.throws(()=>f.plan());
 }
 fs.unlinkSync(f.file);
 assert.throws(()=>f.plan(),/独立环境授权/);
 assert.deepEqual(read(f.state).calls,[]);
});
function migration({plugin,spec,impact,write}){
 const file='applications/hospital-admin/migrations/test.sql';
 write(file,'select 1;');
 plugin.migrations.push(file);plugin.units[0].inputs.push(file);plugin.coverage[0].paths.push(file);
 spec.database='exclusive-ledger-forward-only';spec.steps.splice(4,0,'admin-migrate');
 const target=impact.targets.admin;
 target.databaseImpact='schema-change';
 target.requiredChecks.push({stepKey:'admin-migrate',reason:'仅此后台负责执行本次示例迁移'});
 target.coveredRuntimePaths.push(file,'release/publisher/admin.json','release/publisher/admin-execution.json');
}
test('unique migration owner, exclusive ledger and duplicate digest guard',async t=>{
 const f=setup(t,{established:true,edit:migration});
 save(f.file,{...f.auth,migrationOwner:'game'});
 assert.throws(()=>f.plan(),/唯一执行方/);
 save(f.file,f.auth);
 const result=await f.run();
 assert.equal(result.status,'DRY_RUN',result.logs.join('\n'));
 assert.throws(()=>f.plan(),/已有回执/);
 const item=read(f.state).applied[0];
 assert.throws(()=>admin.checkMigrations([item],[{dryRun:false,stepSummary:[{key:'apply-database-migrations',
  logs:['database_migration_applied=other.sql sha256='+item.sha256]}]}],'production'),/已有回执/);
 const locked=setup(t,{established:true,edit:migration,locked:true});
 assert.equal((await locked.run()).status,'ERROR');
 assert.equal(read(locked.state).calls.at(-1),'admin-preflight');
});

const sample=require('../docs/design/admin-first-install.example.json');
const {managed}=require('./helpers/adminFixture');
function formal(t,state={}) {
 const f=setup(t,{edit:({spec})=>{spec.fixture=false;}});
 f.request={...sample.plan,gitCommit:f.candidate};
 f.auth={...sample.authorization,candidate:f.candidate,comparison:f.base,tree:f.git('rev-parse','HEAD^{tree}'),
  driver:f.auth.driver,driverSha256:f.auth.driverSha256};
 save(f.file,f.auth);
 save(f.history,[]);
 save(f.state,{...read(f.state),synthetic:true,commit:f.candidate,tree:f.auth.tree,image:f.auth.image,
  topology:f.auth.topology,...state});
 return f;
}
test('production first install rejects ambiguous requests, authorization, history and direct execution',async t=>{
 const f=formal(t);
 const plan=f.plan();
 assert.deepEqual(plan.config.admin.spec,sample.execution);
 assert.equal(plan.changeAnalysis.targets.admin.baselineCommit,null);
 assert.equal(plan.changeAnalysis.targets.admin.changedPaths.length,8);
 assert.equal(analyzeReleaseChanges(f.root,f.request,f.env).targets.admin.comparison,f.base);
 await assert.rejects(f.run({adminPreviewDigest:plan.adminPreviewDigest}),/受管/);
 for(const bad of [{dryRun:true},{adminFirstInstall:false},{adminFirstInstall:undefined},{releaseTarget:'game'},
   {adminRehearsal:true},{fixtureComparison:f.base},{includeStackDeploy:false},{gitCommit:f.base}])
  assert.throws(()=>f.plan(bad));
 for(const change of [{firstInstall:false},{mode:'fixture'},{noHistory:false},{migrationOwner:'admin'},
   {candidate:f.base},{tree:f.candidate},{image:'hospital-admin:other'},{comparison:f.candidate},
   {driverSha256:'0'.repeat(64)},{previous:{}},...Object.keys(f.auth.topology).map(k=>({topology:{...f.auth.topology,[k]:false}}))]){
  save(f.file,{...f.auth,...change});
  assert.throws(()=>f.plan());
 }
 save(f.file,f.auth);
 const dry={releaseTarget:'admin',status:'DRY_RUN',dryRun:true,adminReceipt:{mode:'fixture',target:'admin'}};
 save(f.history,[dry,f.game]);
 assert.equal(f.plan().changeAnalysis.targets.admin.baselineCommit,null);
 for(const corrupt of ['{',{},[null],[{}],[{...dry,adminReceipt:{mode:'production'}}],
   ...['ERROR','EXECUTED','RECOVERY_REQUIRED','INTERRUPTED','ROLLED_BACK'].map(status=>[{...dry,dryRun:false,status}])]){
  save(f.history,corrupt);assert.throws(()=>f.plan());
 }
 fs.unlinkSync(f.history);assert.throws(()=>f.plan());
 assert.deepEqual(read(f.state).calls,[]);
});

async function launchFirst(f,inspect=false){
 const server=await managed(f);
 const {call}=server;
 try{
  const preview=await call('plan',f.request);
  assert.equal(preview.status,200,JSON.stringify(preview.data));
  const {adminPreviewDigest}=preview.data;
  assert.match(adminPreviewDigest,/^[0-9a-f]{64}$/);
  const request={...f.request,adminPreviewDigest};
  if(inspect){
   assert.deepEqual(read(f.state).calls,[]);
   assert.deepEqual(read(f.history),[]);
   assert(!fs.existsSync(f.history+'.admin-first-install'));
   assert((await call('execute',f.request)).status>=400);
   save(f.history,[f.game]);
   assert((await call('execute',request)).status>=400);
   save(f.history,[]);
  }
  const job=await call('execute',request);
  assert.equal(job.status,202,JSON.stringify(job.data));
  if(inspect)assert((await call('execute',request)).status>=400);
  let cancelled=false;
  for(let i=0;i<400;i++){
   await new Promise(resolve=>setTimeout(resolve,50));
   if(!cancelled && fs.existsSync(require('node:path').join(f.dir,'waiting'))){
    const cancellation=await call('jobs/'+job.data.id,null,'DELETE');
    assert.equal(cancellation.status,200);
    cancelled=true;
   }
   const result=await call('jobs/'+job.data.id);
   assert.equal(result.status,200);
   if(!['RUNNING','CANCELLING'].includes(result.data.status)){
    assert((await call('execute',request)).status>=400);
    return result.data;
   }
  }
  assert.fail('受管任务超时');
 }finally{await server.close();}
}

test('managed HTTP first install binds preview, exclusive deployment and durable admin baseline',async t=>{
 const f=formal(t);
 const game=read(f.state).game;
 const job=await launchFirst(f,true);
 assert.equal(job.status,'EXECUTED',JSON.stringify(job.logs));
 const record=admin.latest(read(f.history));
 assert.equal(record.releaseCommit,f.candidate);
 assert.equal(record.adminReceipt.healthDeploymentId,read(f.state).deploymentId);
 assert.equal(record.adminReceipt.tree,f.auth.tree);
 assert.deepEqual(record.adminReceipt.preflightTopology,f.auth.topology);
 assert.deepEqual(record.adminReceipt.deployTopology,f.auth.topology);
 assert.deepEqual(read(f.state).calls,admin.fixed.slice(1));
 assert.deepEqual(read(f.state).game,game);
 record.adminReceipt.healthDeploymentId='wrong';
 assert.throws(()=>admin.latest([record]));
 save(f.history,[]);
 const restarted=await managed(f);
 try{assert((await restarted.call('plan',f.request)).status>=400);}finally{await restarted.close();}
});
for(const [reason,state,status,last] of [
 ['existing service',{admin:{image:'old'}},'ERROR','admin-preflight'],
 ['residue',{residue:true},'ERROR','admin-preflight'],
 ['missing topology',{omit:'sameDatabase'},'ERROR','admin-preflight'],
 ['deployment topology',{deployOverride:{databasePortsPrivate:false}},'RECOVERY_REQUIRED','admin-deploy'],
 ['driver drift',{drift:true},'RECOVERY_REQUIRED','admin-preflight'],
 ['unproven ownership',{unowned:true},'RECOVERY_REQUIRED','admin-deploy'],
 ['cancelled health',{waitForCancel:true},'RECOVERY_REQUIRED','admin-deploy'],
 ['unknown health',{unknown:true},'RECOVERY_REQUIRED','admin-deploy'],
 ['wrong deployment',{mismatch:true,fail:true},'RECOVERY_REQUIRED','admin-health'],
 ['history failure',{historyFailure:true},'RECOVERY_REQUIRED','admin-health'],
 ['confirmed health failure',{fail:true},'ROLLED_BACK','admin-rollback']
])test('managed first install blocks '+reason,async t=>{
 const f=formal(t,state);
 const job=await launchFirst(f);
 assert.equal(job.status,status,JSON.stringify(job.logs));
 assert.equal(read(f.state).calls.at(-1),last);
 assert.equal(read(f.state).calls.includes('admin-rollback'),status==='ROLLED_BACK');
 if(status==='ROLLED_BACK')assert.equal(read(f.state).admin,null);
 if(Array.isArray(read(f.history)))assert(!read(f.history).some(row=>row.status==='EXECUTED'));
 assert.throws(()=>f.plan(),/占用/);
});

test('managed preview rejects unresolved persisted admin job',async t=>{
 const f=formal(t);
 save(require('node:path').join(f.dir,'jobs.json'),[{id:'1-abc',releaseTarget:'admin',status:'RUNNING',plan:null}]);
 const server=await managed(f);
 try{
  const result=await server.call('plan',f.request);
  assert.equal(result.status,400);
  assert.match(result.data.message,/未决/);
  assert.deepEqual(read(f.state).calls,[]);
 }finally{await server.close();}
});
