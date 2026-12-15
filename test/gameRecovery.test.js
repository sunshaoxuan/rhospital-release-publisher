const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const example=structuredClone(require('./fixtures/recovery.json'));
Object.assign(example.site,{rolloutId:'rollout',databaseId:'database',gateways:['gate-A','gate-B']});
const protocol=require('../src/recoveryProtocol'),recovery=require('../src/gameRecovery');
const {hash}=require('../src/changeValidationReceipts');
const core=require('../src/releasePublisherCore');
const {acquireOperationLock}=require('../src/publisherOperationLock');
const temp=t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'review-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;};
function history(i){
 return {id:i.historyId,releaseTarget:'game',imageTag:i.displayTag,appTag:'20261215',projectRoot:'work/'+i.jobId,
  status:'RECOVERY_REQUIRED',releaseCommit:i.commit,gitCommit:i.commit,dryRun:false,includeStackDeploy:true,
  logs:[i.publisherCommit.slice(0,12)],completedStepKeys:i.completedStepKeys,stepCount:32,
  diagnostics:{cutoverCommitted:true,firstFailure:{stepKey:i.failedStep}},
  stepSummary:[...i.completedStepKeys.map(key=>({key,status:'done',logs:key==='apply-database-migrations'?['database_migrations_applied=2']:[]})),
   {key:i.failedStep,status:'failed',logs:['Application check failed or completion protocol missing: application.static-delivery']}]};
}
test('original 31/32 survives retention, diagnosis, restart and forum history',t=>{
 const root=temp(t),file=path.join(root,'history'),env={RELEASE_PUBLISHER_HISTORY_FILE:file},h=history(example.incident);
 core.appendReleaseHistory(root,h,env);
 core.appendReleaseHistory(root,{releaseTarget:'forum',status:'EXECUTED'},env,1);
 assert.equal(core.updateHistoryDiagnostics(root,h.id,{},env),false);
 assert.throws(()=>core.clearReleaseHistory(root,env));assert.throws(()=>core.deleteReleaseHistoryEntry(root,h.id,env));
 assert.deepEqual(recovery.pending(core.readReleaseHistory(root,10,env)),h);
 assert.throws(()=>require('../src/gameExecution').baseline([h],{results:{afterWrite:h.status}}),/恢复/);
 assert.equal(recovery.pending([{...h,releaseTarget:'forum'}]),null);
 const lock=path.join(root,'lock'),lease=acquireOperationLock(lock,'job');
 assert.throws(()=>acquireOperationLock(lock,'job'));lease.release();
});
const digest=hash('js'),manifest=digest.slice(0,20)+'\t'+digest+'\t2\t/main.js\n';
function observation(d){
 const {site}=d;
 return {site,original:{...d.incident,cutoverCommitted:true,reusable:d.reuse,receiptSha256:site.originalReceiptSha256},
  database:{databaseId:site.databaseId,imageConfig:site.runtimeImage.configId,imageSql:d.applied,ledger:site.migrationReceipts,
   unapplied:d.nextSql,businessStateSha256:site.businessStateSha256},
  gateways:site.gateways.map(gateway=>({gateway,manifest,objects:[{path:'/main.js',objectSha256:digest,httpsSha256:digest,
   size:2,status:200,cache:'LOCAL',source:'gate-object',type:'text/javascript'}]}))};
}
function result(d){
 return {child:{exitCode:0,signal:null,error:null,lastLine:d.review.marker+' probes=6'},
  outer:{exitCode:0,protocol:d.review.outer,state:'PASS',id:d.review.check,candidateCommit:d.baseline,
   policyHash:d.inputs.ownedInputHash,marker:d.review.marker},
  phases:d.site.gateways.flatMap(gateway=>d.review.phases.map(pass=>({gateway,pass,route:pass==='steam'?'/run/newGameSteam':'/run/newGame',
   attempts:1,ready:true,runtimeErrors:0,failures:0,badResponses:0})))};
}
// Joint draft fixture mutations projected onto v1 observation, authorization and receipt fields.
const cases={
 'no-declaration':['d',null],'history-conflict':['o.original.historyId','other'],'wrong-job':['o.original.jobId','other'],
 'forum':['o.original.target','forum'],'wrong-commit':['o.original.commit','0'.repeat(40)],'tag-reuse':['o.site.runtimeImage.configId','sha256:'+hash('other')],
 'static-drift':['o.site.staticImage.orderedLayers',[]],'untrusted':['forged',true],'expired':['time',201],'too-old':['time',150],
 'future':['issued',130],'replay':['consumed',true],'health-only':['o.gateways',[]],'one-gateway':['o.gateways.length',1],
 'same-gateway':['o.gateways.1.gateway','gate-A'],'steam-failed':['r.phases.5.ready',false],'old-check-failed':['r.child.exitCode',1],
 'marker-missing':['r.child.lastLine','done'],'outer-mismatch':['r.outer.policyHash',hash('other')],
 'migration-drift':['o.database.ledger.0.sha256',hash('other')],'receipt-missing':['o.database.ledger',[]],
 'repeated-migration':['d.nextSql',[example.applied[0].path,...example.nextSql]],'no-new-sql':['d.nextSql',[]],
 'changed-declaration':['d.review.runner','outside.mjs'],'input-drift':['d.inputs.ownedInputHash',hash('other')],
 'write-drift':['o.site.rolloutId','changed'],'plan-replay':['plan.appTag','different'],'preview-drift':['o.site.gatewayConfigSha256',hash('other')],
 'unresolved':['approved',false],'cold':['r.phases.0.ready',false],'warm':['r.phases.1.failures',1],
 'browser':['r.phases.3.runtimeErrors',1],'js':['o.gateways.0.objects.0.type','text/html'],'http':['o.gateways.1.objects.0.status',503],
 'missing-source':['o.gateways.1.objects.0.source','origin'],'wrong-object':['o.gateways.1.objects.0.httpsSha256',hash('other')],
 'signal':['r.child.signal','SIGTERM'],'timeout':['r.child.error','ETIMEDOUT'],'fixture':['d.fixtureOnly',true]
};
const pair=crypto.generateKeyPairSync('ed25519');
for(const [name,change] of Object.entries(cases))test('v1 blocks '+name,()=>{
 const d=structuredClone(example);d.site.manifestSha256=hash(manifest);
 const plan={gitCommit:d.baseline,appTag:'preview',steps:[],config:{execution:{sha256:hash('exec')}}};
 const s={d:structuredClone(d),o:structuredClone(observation(d)),r:result(d),time:120,issued:110,approved:true,plan:structuredClone(plan)};
 const parts=change[0].split('.'),key=parts.pop();
 parts.reduce((obj,k)=>obj[k],s)[key]=change[1];
 const env=recovery.sign(s.o,pair.privateKey);
 if(s.forged)env.signature='AA==';
 assert.throws(()=>{
  protocol.requireProof(s.approved&&!s.consumed);
  recovery.fresh({notBefore:100,expiresAt:200,maxAgeSeconds:30},s.issued,s.time);
  protocol.validateSite(s.d);protocol.same(s.d,d,'声明变化');
  protocol.validateObservation(d,recovery.verify(env,pair.publicKey));
  protocol.validateReview(d,s.r);
  protocol.same(recovery.planIdentity(s.plan),recovery.planIdentity(plan),'计划不符');
 });
});
function fixture(t){
 const dir=temp(t),pub=path.join(dir,'publisher'),root=path.join(dir,'hospital-backend');
 const put=(file,content)=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,typeof content==='string'?content:JSON.stringify(content,null,2)+'\n');};
 const git=(cwd,...args)=>execFileSync('git',['-c','user.name=Fixture','-c','user.email=test@example.invalid','-c','core.autocrlf=false',...args],{cwd,encoding:'utf8',stdio:'pipe'}).trim();
 for(const cwd of [pub,root]){fs.mkdirSync(cwd);git(cwd,'init','-b','master');}
 function commit(cwd){git(cwd,'add','.');git(cwd,'commit','-m','fixture');return git(cwd,'rev-parse','HEAD');}
 for(const folder of ['src','scripts'])fs.cpSync(path.resolve(__dirname,'..',folder),path.join(pub,folder),{recursive:true});
 put(path.join(pub,'package.json'),{version:'0.0.1'});
 put(path.join(pub,protocol.hostFiles[0]),"export async function runChromeProbe(){return {responses:[]}};function summarizeProbe(){return {launched:true,runtimeErrorCount:0,networkFailureCount:0,badResponseCount:0}}");
 const publisherCommit=commit(pub);
 require('./helpers/applicationPolicyFixture').seedApplicationPolicy(root);
 put(path.join(root,example.review.entrypoint),[
  "import {pathToFileURL} from 'node:url';",
  "const host=await import(pathToFileURL(process.argv[process.argv.indexOf('--host-browser-helper')+1]));",
  "for(const name of ['gate-A','gate-B'])for(const route of ['/run/newGame','/run/newGame','/run/newGameSteam'])await host.runChromeProbe({gateway:{name},route});",
  "console.log('game_static_delivery_validation=PASS probes=6');"].join('\n'));
 put(path.join(root,'release/publisher/game.json'),{migrations:example.forbidReapply});
 put(path.join(root,'release/publisher/game-execution.json'),{deploy:[example.review.onlyStep]});
 for(const file of example.forbidReapply)put(path.join(root,file),'-- '+file);
 const original=commit(root),h=history({...example.incident,commit:original,publisherCommit});
 const d={...protocol.expected(root,pub,h,publisherCommit),site:structuredClone(example.site),nextSql:example.nextSql};
 return {put,commit,root,pub,h,d,original,publisherCommit,git};
}
test('isolated signed recovery, real Git inputs, observed subprocess, restart and one-use deployment',async t=>{
 const {put,commit,root,pub,h,d,original}=fixture(t);
 const home=path.join(pub,'.service/recovery-v1'),config={gateways:d.site.gateways.map(id=>({id}))};
 put(path.join(home,'gateways.json'),config);put(path.join(home,'browser-token'),'synthetic');
 Object.assign(d.site,{gatewayConfigSha256:hash(fs.readFileSync(path.join(home,'gateways.json'))),manifestSha256:hash(manifest),
  migrationReceipts:d.applied.map((m,i)=>({...m,receiptId:'r'+i,committed:true}))});
 for(const img of [d.site.runtimeImage,d.site.staticImage])img.provenanceCommit=original;
 const file=path.join(root,'release/publisher/game-recovery.json');
 put(file,{...d,mode:'EXAMPLE_ONLY'});const invalid=commit(root);
 assert.throws(()=>protocol.load(root,pub,h,invalid));
 put(file,d);const candidate=commit(root);
 const keys={};
 for(const role of ['publisher','approval','observer']){
  const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519');keys[role]=privateKey;
  put(path.join(home,role+'.pem'),publicKey.export({format:'pem',type:'spki'}));
  if(role==='publisher')put(path.join(home,'publisher.key'),privateKey.export({format:'pem',type:'pkcs8'}));
 }
 const api=require(path.join(pub,'src/gameRecovery')),runner=require(path.join(pub,'src/recoveryRunner'));
 const now=()=>Math.floor(Date.now()/1000);
 let drift=false;
 runner.observe=request=>{
  const o=structuredClone(observation(d));if(drift)o.site.rolloutId='changed';
  return api.sign({...o,request,observedAt:now()},keys.observer);
 };
 const authorize=(purpose,event)=>put(path.join(home,purpose+'.json'),api.sign({protocol:'game-recovery-approval/v1',purpose,
  subject:event.subject,approvalId:purpose,issuer:'ops',nonce:crypto.randomBytes(32).toString('hex'),
  notBefore:now()-5,expiresAt:now()+600,maxAgeSeconds:600},keys.approval));
 const action=(op,event)=>api.action(root,h,candidate,op,event?.subject,()=>{},()=>({h,candidate}));
 const ready=await action('preview');
 await assert.rejects(action('review',ready));
 authorize('review',ready);drift=true;await assert.rejects(action('review',ready),/漂移/);
 assert.equal(api.state(h).state,'RECOVERY_FAILED');drift=false;
 const second=await action('preview');authorize('review',second);
 const verified=await action('review',second);
 assert.equal(verified.state,'RECOVERY_VERIFIED');
 await assert.rejects(action('review',second));
 authorize('decide',verified);
 const receipt=await action('decide',verified);
 assert.equal(receipt.state,'RECOVERED');
 assert.deepEqual(api.state(h),receipt);
 put(path.join(root,'release/publisher/game-recovery-receipt.json'),{protocol:'game-recovery-reference/v1',receipt:receipt.subject,baseline:original});
 put(path.join(root,d.nextSql[0]),'-- next');
 const plan={gitCommit:commit(root),appTag:'next',includeStackDeploy:true,dryRun:false,steps:[],config:{
  execution:{baseline:{commit:original,completed:[...d.reuse,d.review.onlyStep]},sha256:hash('execution')},
  databaseMigrations:d.nextSql.map(filePath=>({filePath,sha256:hash('-- next')})),releaseImpactAssessment:{assessmentId:'new'}}};
 const admit=(phase,ticket)=>api.admit(root,h,plan,ticket,phase);
 const ticket=admit('preview');
 assert.throws(()=>admit('request',api.sign(ticket.payload,keys.approval)));
 admit('request',ticket);
 plan.appTag='drift';assert.throws(()=>admit('write',ticket));plan.appTag='next';
 admit('write',ticket);assert.throws(()=>admit('write',ticket));
 assert.equal(api.state(h).state,'RECOVERY_CONSUMED');
 assert.equal(h.status,'RECOVERY_REQUIRED');
 const event=fs.readdirSync(home).find(n=>n.endsWith('0000000000.json'));
 put(path.join(home,event),{});assert.throws(()=>api.state(h));
});

test('standalone CLI binds immutable history and raw bytes across worktrees; only declared forward SQL can be consumed',t=>{
 const {put,commit,root,pub,h,d,original,publisherCommit,git}=fixture(t);
 const script='// revised host';
 put(path.join(pub,protocol.hostFiles[0]),script);
 const browserHostCommit=commit(pub);
 const dir=path.join(pub,'.service'),file=path.join(pub,'.release-history.json');
 const runtime=path.join(dir,'releases',browserHostCommit.slice(0,12));
 git(pub,'worktree','add','--detach',runtime,browserHostCommit);
 const api=require(path.join(runtime,'src/gameRecovery'));
 const logs=key=>h.stepSummary.find(s=>s.key===key).logs;
 logs('apply-database-migrations').unshift(...d.applied.map(m=>'database_migration_applied='+m.path+' sha256='+m.sha256));
 logs('verify-game-static-assets-predeploy').push('gateway_static_http=PASS gateway=a','gateway_static_http=PASS gateway=b');
 logs('commit-game-cutover').push('game_cutover_observation=PASS');
 logs('final-runtime-check').push('rollout_validation=PASS');
 logs('game-prd2-runtime-contract').push('game_prd2_runtime_contract=PASS stripe_unsigned=400');
 const reportName='standalone-20261215-1111111111111.json',reportPath=path.join(dir,reportName);
 const time=n=>new Date(Date.parse('2026-12-15T23:00:00Z')+n*1000).toISOString();
 const report={game:original,originalPublisher:publisherCommit,browserHostCommit,browserHostSha256:hash(script),
  started:time(0),ended:time(7),webgl:true,ok:true,marker:'game_static_delivery_validation=PASS probes=6',
  stages:['vps-220','vmiss-64'].flatMap((gateway,g)=>['cold','warm','steam'].map((pass,i)=>({
   gateway,pass,start:time(3*g+i+1),durationMs:900,launched:true,firstFloor:false,phase:'launched',
   assetCount:2,localAssets:2,jsModuleCount:1,badResponseCount:0,missingCacheHeader:0,missBytes:0,
   networkFailureCount:0,runtimeErrorCount:0,issues:[],errors:[]})))};
 for(const change of [{pass:'warm'},{gateway:'vmiss-64'},{launched:false},{phase:'loading'},{localAssets:0},
  {runtimeErrorCount:1},{errors:['error']},{issues:['issue']},{missBytes:1},{missingCacheHeader:1}]){
  const bad=structuredClone(report);Object.assign(bad.stages[0],change);
  assert.throws(()=>api.standalone.validateReport(bad,h));
 }
 put(reportPath,report);
 const forum={...h,releaseTarget:'forum',id:'forum'};
 put(file,[forum,h]);
 const initial=fs.readFileSync(file);
 const options={historyId:h.id,historySha256:protocol.historyProof(h).historySha256,jobId:d.incident.jobId,
  baseline:original,report:reportName,reportSha256:hash(fs.readFileSync(reportPath)),approval:'ACCEPT-20261215-BASELINE'};
 const run=(changes={})=>JSON.parse(execFileSync(process.execPath,[path.join(runtime,'src/standaloneReview.js'),
  ...Object.entries({...options,...changes}).flatMap(([key,value])=>['--'+key,value])],{cwd:runtime,stdio:'pipe'}));
 for(const key of Object.keys(options))assert.throws(()=>run({[key]:key==='report'?'../'+reportName:'wrong'}));
 assert.throws(()=>run({reportSha256:hash(JSON.stringify(report))}));
 const lease=acquireOperationLock(path.join(dir,'publisher-operation.lock'),'job');
 assert.throws(()=>run());lease.release();
 put(file,[h,{...h,id:'other'}]);assert.throws(()=>run());
 put(file,[{...h,status:'EXECUTED',id:'new'},h]);assert.throws(()=>run());
 for(const key of ['final-runtime-check','apply-database-migrations']){
  const bad=structuredClone(h);bad.stepSummary.find(s=>s.key===key).logs.shift();put(file,[bad]);
  assert.throws(()=>run({historySha256:protocol.historyProof(bad).historySha256}));
 }
 put(file,[forum,h]);
 put(reportPath,{...report,browserHostSha256:hash('wrong')});
 assert.throws(()=>run({reportSha256:hash(fs.readFileSync(reportPath))}));
 put(reportPath,report);
 assert.equal(run().state,'RECOVERED');
 assert.throws(()=>run());
 assert.deepEqual(fs.readFileSync(file),initial);
 assert.equal(api.state(h).baseline,original);
 assert.equal(api.standaloneStatus([forum,h]).state,'RECOVERED');
 assert.equal(api.standaloneStatus([forum]),null);
 assert.throws(()=>api.standaloneStatus([{...h,id:'later'},h]));
 fs.appendFileSync(reportPath,' ');assert.throws(()=>api.state(h));put(reportPath,report);
 const policy=structuredClone(require('../docs/design/game-execution.example.json'));
 const review=api.standalone.read(h);
 assert.throws(()=>api.standalone.eligible(review,h,policy));
 git(root,'remote','add','origin',root);
 const analyze=()=>require(path.join(runtime,'src/releasePublisherCore')).analyzeReleaseChanges(root,{},{
  ...process.env,RELEASE_PUBLISHER_HISTORY_FILE:file}).targets.game;
 put(path.join(root,'release/publisher/game-execution.json'),policy);commit(root);
 assert.throws(analyze,/已恢复/);
 policy.baseline.commit=original;
 assert.throws(()=>api.standalone.eligible(review,h,{...policy,baseline:{...policy.baseline,completed:['unknown']}}));
 const next='scripts/migration/next.sql';
 put(path.join(root,'release/publisher/game-execution.json'),policy);
 function planFor(sql,files){
  put(path.join(root,next),sql);
  put(path.join(root,'release/publisher/game.json'),{migrations:files});
  const c=commit(root);
  return {gitCommit:c,appTag:'next',includeStackDeploy:true,dryRun:false,steps:[],config:{
   execution:require('../src/gameExecution').load(root,c),databaseMigrations:files.map(filePath=>({filePath,sha256:hash(sql)})),
   releaseImpactAssessment:{assessmentId:'fresh'}}};
 }
 const admit=(plan,phase='preview',ticket)=>api.admit(root,h,plan,ticket,phase);
 const old=d.applied[0].path;
 put(path.join(root,old),'changed');
 const drift=planFor('new',[next]);assert.throws(()=>admit(drift),/改写/);
 put(path.join(root,old),'-- '+old);
 const replay=planFor('-- '+old,[next]);assert.throws(()=>admit(replay),/重放/);
 const missing=planFor('new',[]);assert.throws(()=>admit(missing),/不完整/);
 const plan=planFor('new',[next]),ticket=admit(plan);
 assert.equal(analyze().baselineCommit,original);
 assert.deepEqual(analyze().changedPaths,[next]);
 admit(plan,'request',ticket);
 assert.throws(()=>admit({...plan,appTag:'drift'},'write',ticket));
 admit(plan,'write',ticket);
 assert.throws(()=>admit(plan,'write',ticket));
 assert.equal(api.state(h).state,'RECOVERY_CONSUMED');
 assert.deepEqual(fs.readFileSync(file),initial);
});
