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
test('isolated signed recovery, real Git inputs, observed subprocess, restart and one-use deployment',async t=>{
 const dir=temp(t),pub=path.join(dir,'publisher'),root=path.join(dir,'game');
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
