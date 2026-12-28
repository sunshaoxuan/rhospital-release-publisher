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
  const headers={};
  if(f.bound){
   const proof=installProof(f,adminPreviewDigest);
   headers['x-rhospital-admin-install']=proof;
   for(const bad of [{},{...headers,origin:'http://localhost'},{...headers,'sec-fetch-site':'cross-site'},
     {...headers,forwarded:'for=127.0.0.1'},{...headers,'x-forwarded-for':'127.0.0.1'},
     {...headers,host:'external.invalid'},{...headers,'content-type':'text/plain'},
     {'x-rhospital-admin-install':adminPreviewDigest}]){
    assert.equal((await call('execute',request,'POST',bad)).status,403);
   }
   assert(!fs.existsSync(f.history+'.admin-first-install'));
   assert.deepEqual(read(f.state).calls,[]);
  }
  const job=await call('execute',request,'POST',headers);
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
 f.installation=true;
 const game=read(f.state).game;
 const job=await launchFirst(f,true);
 assert.equal(fs.realpathSync(f.link),f.history);
 assert(fs.lstatSync(f.link).isSymbolicLink());
 assert(fs.existsSync(f.history+'.admin-first-install'));
 assert(!fs.existsSync(f.link+'.admin-first-install'));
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

const path=require('node:path');
const {hash}=require('../src/changeValidationReceipts');
function legacyUpdate(branch){
 return branch==='origin/master'?'git checkout origin/master':
  'git checkout '+branch+'; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; git pull --ff-only';
}
function legacy(count,index){
 const createdAt=new Date(Date.UTC(2025,1,1,1,index)).toISOString();
 const appTag=index%2?'20250201':'2025020101';
 const imageTag='hospital-backend:'+appTag;
 const paths=['src/example.txt','说明/文档.md','build/file.xml','a b.txt'];
 const record={id:createdAt+'-'+appTag,createdAt,status:'EXECUTED',dryRun:false,appTag,imageTag,
  gitBranch:'master',gitCommit:'latest',includeStackDeploy:count===14,projectRoot:'C:\\workspace\\hospital-backend',
  dockerTarget:'fixture',sshTarget:'fixture',remoteComposeDir:'/fixture',stepCount:count,completedStepCount:count,
  totalDurationMs:count+19,slowestStep:{key:'compile-artifact',title:'编译应用产物',durationMs:20},
  logs:['[START] 检查本地代码状态','[RUN] git status --short --branch; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; git rev-parse --short HEAD',
   ['## master...origin/master',...paths.map(p=>' M '+p),'?? 未跟踪.txt'].join('\n'),'aabbccdd','[DONE] 检查本地代码状态，用时 1ms','[START] 获取远端代码',
   '[RUN] git fetch --prune origin','[DONE] 获取远端代码，用时 1ms','[START] 更新到分支最新提交',
   '[RUN] git checkout master; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; git pull --ff-only',
   [...paths.map(p=>'M\t'+p),"Your branch is up to date with 'origin/master'."].join('\n'),"Already on 'master'"]};
 if(count===8)return record;
 const keys='git-status-before-update git-fetch git-update capture-release-commit validate-release-input save-run-config compile-artifact build-image publish-image resolve-ssh-target read-remote-compose update-remote-compose deploy-stack final-runtime-check'.split(' ');
 const actions='local-check local-code local-code local-check local-check local-config build build production local-check remote-check production production remote-check'.split(' ');
 const stepSummary=keys.slice(0,count).map((key,i)=>({key,title:i===6?'编译应用产物':key,status:'done',durationMs:i===6?20:1,
  actionType:actions[i],productionAction:[8,11,12].includes(i),validation:'fixture',logs:[],
  command:i===2?legacyUpdate(record.gitBranch):i===7?'docker build -f Dockerfile --build-arg APP_TAG='+appTag+' -t '+imageTag+' .':'fixture',
  ...(count===14?{validationCommand:''}:{})}));
 return {...record,stepSummary,releaseCommit:'a'.repeat(40),releaseCommitShort:'aaaaaaaa',
  releaseCommitDate:'2025-02-01 01:00:00 +0800',releaseCommitSubject:'fixture',imageUploadTarget:'fixture'};
}
function previewFixture(t){
 const f=formal(t);
 const previewFile=path.join(f.dir,'preview.json');
 f.material={...sample.readOnlyMaterial,candidate:f.candidate,comparison:f.base,tree:f.auth.tree,
  driver:f.auth.driver,driverSha256:f.auth.driverSha256};
 save(previewFile,f.material);
 fs.chmodSync(previewFile,0o600);
 f.env.RELEASE_PUBLISHER_ADMIN_PREVIEW=previewFile;
 delete f.env.RELEASE_PUBLISHER_ADMIN_AUTHORIZATION;
 f.previewFile=previewFile;
 f.preview={...sample.readOnlyPlan,gitCommit:f.candidate};
 return f;
}
function unchanged(f){
 const stamp=file=>{
  const stat=fs.lstatSync(file,{throwIfNoEntry:false});
  return stat?[stat.ino,stat.mtimeMs,hash(fs.readFileSync(file))]:null;
 };
 return [f.history,f.history+'.admin-first-install',f.state,path.join(f.dir,'jobs.json'),
  path.join(f.dir,'console','.service','publisher-operation.lock','owner.json')].map(stamp);
}
test('read-only HTTP proves legacy shapes, blocks replay and preserves managed history bytes and links',async t=>{
 const f=previewFixture(t);
 f.installation=true;
 const old=[14,14,14,14,14,9,8].map(legacy);
 for(const [index,branch] of [[0,'codex/example-fix'],[1,'origin/master'],[5,'codex/test/item-2']]){
  old[index].gitBranch=branch;
  old[index].stepSummary[2].command=legacyUpdate(branch);
 }
 const rows=[...Array.from({length:75},(_,i)=>({...f.game,id:'fixture-'+i})),...old];
 save(f.history,JSON.stringify(rows,null,2)+'\n');
 const server=await managed(f);
 try{
  const {call}=server;
  const before=unchanged(f);
  const {status,data}=await call('plan',f.preview);
  assert.equal(status,200,JSON.stringify(data));
  assert.equal(data.protocol,'admin-readonly-plan/v1');
  assert(data.adminReadOnlyPreview && data.executionAllowed===false && data.siteVerified===false);
  assert.equal(data.baseline,null);
  assert.equal(data.tree,f.auth.tree);
  assert.equal(data.changedPaths.length,8);
  assert.equal(data.driverSha256,f.auth.driverSha256);
  assert.match(data.adminReadOnlyDigest,/^readonly-v1:[a-f0-9]{64}$/);
  assert(!('adminPreviewDigest' in data || 'config' in data || 'authorizationDigest' in data));
  assert(!JSON.stringify(data).includes(f.dir));
  assert.equal((await call('plan',f.preview)).data.adminReadOnlyDigest,data.adminReadOnlyDigest);
  const {adminFirstInstall,...upgrade}=f.request;
  for(const body of [data,f.preview,f.request,upgrade,{...f.preview,adminReadOnlyPreview:false},
    {...f.request,adminReadOnlyDigest:data.adminReadOnlyDigest},{...f.request,adminPreviewDigest:data.adminReadOnlyDigest},
    {...f.request,adminPreviewDigest:data.adminReadOnlyDigest.split(':')[1]},
    {...upgrade,adminReadOnlyDigest:data.adminReadOnlyDigest},{...f.preview,releaseTarget:'game'}])
   assert((await call('execute',body)).status>=400);
  for(const bad of [{dryRun:true},{adminFirstInstall:false},{releaseTarget:'forum'},{driver:f.auth.driver},
    {file:f.previewFile},{adminPreviewDigest:'a'.repeat(64)},{gitCommit:f.base},{adminRehearsal:true}])
   assert((await call('plan',{...f.preview,...bad})).status>=400);
  assert((await call('plan?view=summary',f.preview)).status>=400);
  assert((await call('changes',f.preview)).status>=400);
  assert((await call('plan',f.request)).status>=400);
  assert.deepEqual(unchanged(f),before);
  assert.deepEqual(read(f.history),rows);
  assert.equal(fs.readlinkSync(f.link),f.history);
  assert(!fs.existsSync(f.link+'.admin-first-install'));
  assert(!fs.existsSync(path.join(path.dirname(f.link),'.release-worktrees')));
  for(const name of [f.history+'.admin-first-install',f.link+'.admin-first-install']){
   save(name,'reserved');
   assert((await call('plan',f.preview)).status>=400);
   assert.equal(fs.readFileSync(name,'utf8'),'reserved');
   fs.unlinkSync(name);
  }
  const lock=path.join(f.dir,'console','.service','publisher-operation.lock');
  save(path.join(lock,'owner.json'),{kind:'job',token:'existing'});
  assert((await call('plan',f.preview)).status>=400);
  assert.equal(read(path.join(lock,'owner.json')).token,'existing');
  fs.rmSync(lock,{recursive:true});
  const other=path.join(f.dir,'unmanaged.json');
  save(other,[]);
  fs.unlinkSync(f.link);
  fs.symlinkSync(other,f.link,'file');
  assert((await call('plan',f.preview)).status>=400);
  assert.equal(fs.readlinkSync(f.link),other);
  fs.unlinkSync(f.link);
  save(f.link,[]);
  assert((await call('plan',f.preview)).status>=400);
  assert.deepEqual(unchanged(f),before);
 }finally{await server.close();}
});

test('legacy inference fails closed on conflicting, incomplete or synthetic admin evidence',async t=>{
 const f=previewFixture(t);
 const server=await managed(f);
 try{
  const eight=legacy(8,1),nine=legacy(9,2),full=legacy(14,3);
  for(const [item,patch] of [[eight,{status:'ERROR'}],[eight,{releaseTarget:null}],[eight,{releaseTarget:'unknown'}],
   [eight,{imageUploadTarget:null}],[eight,{releaseCommit:'a'.repeat(40)}],[eight,{stepSummary:[]}],
   [eight,{logs:eight.logs.slice(0,10)}],[eight,{gitBranch:'origin/master'}],[eight,{id:'fake'}],
   [eight,{slowestStep:{...eight.slowestStep,key:'admin-source'}}],[eight,{adminReceipt:null}],
   [nine,{imageTag:'hospital-admin:'+nine.appTag}],[nine,{projectRoot:'C:\\workspace\\other'}],
   [nine,{completedStepCount:8}],[nine,{dryRun:true}],[nine,{includeStackDeploy:true}],
   [nine,{stepSummary:nine.stepSummary.toReversed()}],[nine,{releaseCommitShort:'b'.repeat(8)}],
   [eight,{gitBranch:'codex/example'}],[full,{gitBranch:'codex/impostor'}],
   [nine,{stepSummary:nine.stepSummary.with(2,{...nine.stepSummary[2],command:legacyUpdate('master')+' '})}],
   ...['codex/','codex//fake','codex/../fake','codex/name;echo','codex/f\n','codex/-option',
    'codex/f$env','origin/codex/name','codex-fake/name','codex/'+'a'.repeat(123)].map(gitBranch=>
    [full,{gitBranch,stepSummary:full.stepSummary.with(2,{...full.stepSummary[2],command:legacyUpdate(gitBranch)})}]),
   [full,{adminFirstInstall:true}],[full,{releaseCommit:'z'.repeat(40)}],[full,{stepCount:9}],
   [full,{stepSummary:full.stepSummary.slice(0,13)}],[full,{gitCommit:'a'.repeat(40)}],
   ...[2,10].map(i=>[eight,{logs:eight.logs.with(i,eight.logs[i]+'\n[RUN] admin-deploy')}]),
   ...[0,1,2,3,4,6,7,9,10,11].map(i=>[eight,{logs:eight.logs.with(i,'[RUN] admin-deploy')}]),
   ...[{key:'admin-deploy'},{command:nine.stepSummary[7].command+' extra'},{status:'pending'}]
     .map(patch=>[nine,{stepSummary:nine.stepSummary.with(7,{...nine.stepSummary[7],...patch})}])]){
   save(f.history,[{...item,...patch}]);
   const before=unchanged(f);
   assert((await server.call('plan',f.preview)).status>=400,JSON.stringify(patch));
   assert.deepEqual(unchanged(f),before);
  }
  save(f.history,[eight,eight]);
  assert((await server.call('plan',f.preview)).status>=400);
  const target=path.join(f.dir,'other-history.json');
  save(target,[]);
  fs.unlinkSync(f.history);
  fs.symlinkSync(target,f.history,'file');
  assert((await server.call('plan',f.preview)).status>=400);
  assert.deepEqual(read(f.state).calls,[]);
 }finally{await server.close();}
});

test('separate read-only material cannot cross authorization, candidate or digest domains',async t=>{
 const f=previewFixture(t);
 const server=await managed(f);
 try{
  const before=unchanged(f);
  for(const patch of [f.auth,{mode:'production'},{protocol:'admin-environment/v1'},{candidate:f.base},
    {tree:f.candidate},{image:'hospital-admin:other'},{comparison:f.candidate},{topology:{}},
    {driverSha256:'d'.repeat(64)},{previous:{}},{firstInstall:false},{noHistory:false},{executionAllowed:true}]){
   save(f.previewFile,{...f.material,...patch});
   assert((await server.call('plan',f.preview)).status>=400,JSON.stringify(patch));
  }
  fs.unlinkSync(f.previewFile);
  assert((await server.call('plan',f.preview)).status>=400);
  assert.deepEqual(unchanged(f),before);
 }finally{await server.close();}
 save(f.previewFile,f.material);
 fs.chmodSync(f.previewFile,0o600);
 const preview=createPlan(f.root,f.preview,f.env);
 await assert.rejects(executePlan(f.root,f.preview,f.env),/只读/);
 f.env.RELEASE_PUBLISHER_ADMIN_AUTHORIZATION=f.file;
 assert.throws(()=>createPlan(f.root,f.preview,f.env),/同时配置/);
 delete f.env.RELEASE_PUBLISHER_ADMIN_PREVIEW;
 const authorized=await managed(f);
 try{
  const before=unchanged(f);
  assert((await authorized.call('plan',f.preview)).status>=400);
  const normal=await authorized.call('plan',f.request);
  assert.equal(normal.status,200);
  const stripped=preview.adminReadOnlyDigest.split(':')[1];
  assert.notEqual(stripped,normal.data.adminPreviewDigest);
  for(const body of [f.preview,preview,{...f.request,adminPreviewDigest:stripped},
   {...f.request,adminPreviewDigest:preview.adminReadOnlyDigest},
   {...f.preview,adminPreviewDigest:normal.data.adminPreviewDigest}]){
   assert((await authorized.call('execute',body)).status>=400);
  }
  assert.deepEqual(unchanged(f),before);
 }finally{await authorized.close();}
 delete f.env.RELEASE_PUBLISHER_ADMIN_AUTHORIZATION;
 const empty=await managed(f);
 try{
  const before=unchanged(f);
  assert((await empty.call('plan',f.preview)).status>=400);
  assert((await empty.call('execute',{...f.request,adminPreviewDigest:preview.adminReadOnlyDigest.slice(12)})).status>=400);
  assert.deepEqual(unchanged(f),before);
 }finally{await empty.close();}
});

function installProof(f,preview){
 const crypto=require('node:crypto');
 const key=crypto.createHash('sha256').update('admin-install-key/v1\n').update(fs.readFileSync(f.file)).digest();
 return crypto.createHmac('sha256',key).update('POST /api/execute\n'+preview).digest('hex');
}
function bindInstall(f,topology,expiresAt=new Date(Date.now()+3600000).toISOString()){
 f.installation=f.bound=true;
 f.auth={...f.auth,topology,expiresAt};
 save(f.file,f.auth);
 save(f.state,{...read(f.state),topology});
 f.serviceDir=path.join(f.dir,'console','.service');
 f.binding=path.join(f.serviceDir,'admin-first-install-8787.json');
 save(f.binding,{authorizationFile:f.file,authorizationSha256:hash(fs.readFileSync(f.file))});
 delete f.env.RELEASE_PUBLISHER_ADMIN_AUTHORIZATION;
 f.env.RELEASE_PUBLISHER_ADMIN_INSTALL_PIN=hash(fs.readFileSync(f.binding));
}
test('bound v2 installation requires direct local proof and two matching independent snapshots',async t=>{
 const f=formal(t);
 const facts={database:'fixture-db',authenticated:true,route:'private',ports:'unchanged',network:'fixture',acl:'fixture'};
 const fingerprint=hash(JSON.stringify(facts));
 const topology={...sample.installTopologyV2,beforeSha256:fingerprint,afterSha256:fingerprint};
 bindInstall(f,topology);
 const state=read(f.state);
 state.game.database=facts.database;
 state.snapshots={'admin-preflight':[facts,facts],'admin-deploy':[facts,facts]};
 save(f.state,state);
 const job=await launchFirst(f);
 assert.equal(job.status,'EXECUTED',JSON.stringify(job.logs));
 const history=read(f.history);
 const receipt=admin.latest(history).adminReceipt;
 assert.equal(receipt.installationDigest,hash(fs.readFileSync(f.file)));
 assert(!Object.hasOwn(receipt.deployTopology,'databasePortsPrivate'));
 for(const key of ['authorizedTopology','preflightTopology','deployTopology']){
  assert.deepEqual(receipt[key],topology);
  receipt[key].afterSha256='9'.repeat(64);
  assert.throws(()=>admin.latest(history));
  receipt[key].afterSha256=fingerprint;
 }
});
test('managed pin never grants an upgrade, rehearsal or fallback and detects replacement',t=>{
 const f=formal(t);
 const pin=()=>f.env.RELEASE_PUBLISHER_ADMIN_INSTALL_PIN;
 const environment=()=>admin.installEnvironment(f.env,f.serviceDir,pin());
 const v2=sample.installTopologyV2;
 for(const expiration of [null,'invalid','2000-01-01T00:00:00.000Z','2099-02-30T00:00:00.000Z']){
  bindInstall(f,v2,expiration);
  assert.throws(environment,/绑定/);
 }
 bindInstall(f,sample.authorization.topology);
 const env=environment();
 assert(!JSON.stringify(env).includes(f.file));
 const normal=createPlan(f.root,f.request,env);
 assert.equal(normal.adminFirstInstall,true);
 const {adminFirstInstall,...upgrade}=f.request;
 assert.throws(()=>createPlan(f.root,upgrade,env));
 assert.throws(()=>createPlan(f.root,{...upgrade,dryRun:true,adminRehearsal:true},env));
 const now=t.mock.method(Date,'now',()=>Date.parse(f.auth.expiresAt));
 assert.throws(()=>createPlan(f.root,f.request,env),/绑定/);
 now.mock.restore();
 const preview=normal.adminPreviewDigest;
 assert.throws(()=>admin.assertInstallCaller({socket:{remoteAddress:'192.0.2.1',localAddress:'127.0.0.1',localPort:8787},
  headers:{host:'127.0.0.1:8787','content-type':'application/json','x-rhospital-admin-install':installProof(f,preview)}},
  {adminPreviewDigest:preview},env),/本机/);
 fs.renameSync(f.file,f.file+'.old');
 save(f.file,f.auth);
 assert.throws(()=>createPlan(f.root,f.request,env),/绑定/);
 for(const patch of [{databasePortsPrivate:true},{scope:'other'},{beforeSha256:'invalid'},
   {afterSha256:'2'.repeat(64)},{databasePortsUnchangedAndPrivatePath:false},{hostNetworkUnchanged:false},
   {authenticatedSameDatabase:false},{accessControlsUnchanged:undefined}]){
  bindInstall(f,{...v2,...patch});
  assert.throws(environment);
 }
 bindInstall(f,v2);
 assert.throws(()=>createPlan(f.root,f.request,{...f.env,RELEASE_PUBLISHER_ADMIN_AUTHORIZATION:f.file}));
 const pinned=environment();
 save(f.file,{...f.auth,mode:'fixture',firstInstall:false});
 assert.throws(()=>createPlan(f.root,f.request,pinned),/绑定/);
 assert.deepEqual(read(f.state).calls,[]);
});

function successfulAdmin(id,jar){
 const image='hospital-admin:prior',commit='1'.repeat(40);
 return {releaseTarget:'admin',dryRun:false,status:'EXECUTED',includeStackDeploy:true,
  releaseCommit:commit,appTag:'prior',imageTag:image,completedStepKeys:['admin-health'],
  adminReceipt:{protocol:'admin-release/v1',target:'admin',mode:'production',commit,tree:'2'.repeat(40),
   image,imageId:'sha256:'+id,jarSha256:jar,healthy:true}};
}
test('admin image consistency scans beyond the baseline and before history retention',t=>{
 const {appendReleaseHistory}=require('../src/releasePublisherCore');
 const a='a'.repeat(64),b='b'.repeat(64),c='c'.repeat(64);
 const head=successfulAdmin(c,c),old=successfulAdmin(a,a),conflict=successfulAdmin(a,b);
 const history=[head,old,structuredClone(old),successfulAdmin(b,a)];
 assert.equal(admin.latest(history),head);
 assert.throws(()=>admin.latest([...history,conflict]),/jarSha256/);
 for(const change of [{dryRun:true},{status:'ERROR'},{status:'ROLLED_BACK'},{releaseTarget:'game'},
    {releaseTarget:'forum'},{adminReceipt:{...conflict.adminReceipt,mode:'fixture'}}]){
  assert.equal(admin.latest([...history,{...conflict,...change}]),head);
 }
 for(const status of ['RECOVERY_REQUIRED','INTERRUPTED']){
  assert.throws(()=>admin.latest([{...head,status},...history]),/待复核/);
 }
 const f=setup(t,{established:true});
 save(f.history,[...history,conflict]);
 const original=fs.readFileSync(f.history);
 assert.throws(()=>f.plan(),/jarSha256/);
 assert.deepEqual(fs.readFileSync(f.history),original);
 save(f.history,history);
 assert.throws(()=>appendReleaseHistory(f.root,conflict,f.env,1),/jarSha256/);
 assert.deepEqual(read(f.history),history);
 appendReleaseHistory(f.root,structuredClone(old),f.env);
 assert.equal(read(f.history).length,history.length+1);
});

for(const point of ['image','deploy','success'])test('admin candidate image conflict at '+point,async t=>{
 const f=formal(t);
 const plan=f.plan(),jar=hash('fixture:'+f.candidate);
 const prior=successfulAdmin(jar,jar),head=successfulAdmin('b'.repeat(64),'c'.repeat(64));
 const conflicting=successfulAdmin(jar,'a'.repeat(64));
 let snapshot=[head,point==='image'?conflicting:prior];
 const result=await admin.execute(f.root,plan,f.env,{onProgress(event){
  if((point==='deploy' && event.currentStepKey==='admin-deploy') ||
     (point==='success' && event.completedStepKeys.includes('admin-health')))snapshot=[head,conflicting];
 }},()=>{},()=>snapshot);
 assert.match(result.logs.join(' '),/jarSha256/);
 assert.equal(result.status,point==='success'?'RECOVERY_REQUIRED':'ERROR');
 assert.deepEqual(read(f.state).calls,admin.fixed.slice(1,point==='image'?3:point==='deploy'?4:6));
 assert.deepEqual(read(f.history),[]);
});
