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
