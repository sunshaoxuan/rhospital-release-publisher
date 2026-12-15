const {hash,stable}=require('./changeValidationReceipts');
const {git,manifest}=require('./changeValidationGit');
const path=require('node:path');
const sha=/^[a-f0-9]{64}$/, commit=/^[a-f0-9]{40}$/, id=/^[\w.-]{1,128}$/;
const step='verify-game-static-delivery',check='application.static-delivery';
const marker='game_static_delivery_validation=PASS';
const declarationPath='release/publisher/game-recovery.json';
const hostFiles=['scripts/release-browser-host.mjs','scripts/run-application-check.mjs','src/applicationNodeCheck.js',
 'src/applicationReleasePolicy.js','src/changeValidationReceipts.js','src/changeValidationGit.js','src/releasePlanSources.js'];
class Block extends Error {}
function requireProof(ok,reason='证据不完整'){if(!ok)throw new Block(reason);}
function same(a,b,label){requireProof(stable(a)===stable(b),label);}
function fields(o,names){requireProof(o&&typeof o==='object'&&!Array.isArray(o),'缺少对象');
 same(Object.keys(o).sort(),names.split(' ').sort(),'未知或缺少协议字段');}
function valid(pattern,...values){requireProof(values.every(v=>typeof v==='string'&&pattern.test(v)&&!/^0+$/.test(v)),'无效身份');}
function unique(a){requireProof(Array.isArray(a)&&a.length&&new Set(a).size===a.length,'重复或缺少身份');}
function pending(history){
 const head=history.find(h=>h.releaseTarget==='game'&&h.dryRun!==true&&
  (h.status==='RECOVERY_REQUIRED'||h.includeStackDeploy&&h.status==='EXECUTED'));
 return head?.status==='RECOVERY_REQUIRED'?head:null;
}
function historyProof(h){
 requireProof(h?.status==='RECOVERY_REQUIRED'&&h.releaseTarget==='game'&&h.dryRun===false&&h.includeStackDeploy===true
  &&h.diagnostics?.cutoverCommitted===true&&h.diagnostics.firstFailure?.stepKey===step,'事故或切换不匹配');
 valid(commit,h.releaseCommit);valid(id,h.appTag);
 const jobId=String(h.projectRoot||h.jobId).split(/[\\/]/).at(-1);
 valid(/^\d+-[a-f0-9]+$/,jobId);
 requireProof((!h.jobId||h.jobId===jobId)&&(!h.gameExecution||h.gameExecution.commit===h.releaseCommit)
  &&(!h.gitCommit||h.gitCommit===h.releaseCommit)&&h.stepCount===h.stepSummary.length,'任务身份冲突');
 unique(h.completedStepKeys);
 same(h.stepSummary.map(s=>[s.key,s.status]),[...h.completedStepKeys.map(k=>[k,'done']),[step,'failed']],'末步边界不符');
 requireProof(h.stepSummary.at(-1).logs?.join('\n').includes('Application check failed or completion protocol missing: '+check),'原始失败与授权范围不一致');
 requireProof(!h.completedStepKeys.includes(step)&&['commit-game-cutover','final-runtime-check','game-prd2-runtime-contract',
  'apply-database-migrations','verify-game-static-assets-predeploy'].every(k=>h.completedStepKeys.includes(k)),'缺少前置证据');
 const logs=h.stepSummary.find(s=>s.key==='apply-database-migrations').logs.join('\n');
 const counts=[...logs.matchAll(/^database_migrations_applied=(\d+)\r?$/gm)];
 requireProof(counts.length===1,'迁移数量未知');
 return {historyId:h.id,jobId,historySha256:hash(JSON.stringify(h,null,2)+'\n'),commit:h.releaseCommit,displayTag:h.imageTag,
  completedStepKeys:h.completedStepKeys,failedStep:step,appliedCount:Number(counts[0][1])};
}
function reader(root,ref){
 valid(commit,ref);
 const files=manifest(root,ref);
 return name=>{
  const file=files.get(name);
  requireProof(file&&['100644','100755'].includes(file.mode)&&file.kind==='blob','缺少固定 Git 输入');
  return git(root,['cat-file','blob',file.oid]);
 };
}
function expected(root,publisher,h,publisherCommit){
 const base=historyProof(h),c=base.commit;
 valid(commit,publisherCommit);
 const historyText=JSON.stringify(h);
 requireProof(historyText.includes(publisherCommit.slice(0,12))&&(!h.publisherCommit||h.publisherCommit===publisherCommit),'原发布器历史冲突');
 git(publisher,['merge-base','--is-ancestor',publisherCommit,'HEAD']);
 const read=reader(root,c),pub=reader(publisher,publisherCommit);
 const incident={...base,publisherCommit,tree:git(root,['rev-parse',c+'^{tree}']).toString().trim()};
 const policy='release/publisher/game-policy.json',plugin='release/publisher/game.json',execution='release/publisher/game-execution.json';
 const data=JSON.parse(read(policy)),node=data.nodeChecks.find(n=>n.id===check);
 requireProof(data.browser.delivery===check&&node.completion.kind==='marker'&&node.completion.value===marker
  &&data.inputs.includes(node.entrypoint)&&JSON.parse(read(execution)).deploy.at(-1)===step,'旧检查协议不兼容');
 const raw=(files,load)=>Object.fromEntries(files.map(f=>[f,hash(load(f))]));
 const lf=f=>hash(read(f).toString().replace(/\r\n/g,'\n'));
 const ownedInputHash=hash({data,owned:Object.fromEntries(data.inputs.map(f=>[f,lf(f)]))});
 const inputs={gameGitSha256:raw([policy,plugin,execution,...data.inputs],read),publisherGitSha256:raw(hostFiles,pub),ownedInputHash};
 const migrations=JSON.parse(read(plugin)).migrations;
 unique(migrations);requireProof(migrations.length===base.appliedCount,'原迁移数冲突');
 const applied=migrations.map(path=>({path,sha256:lf(path)}));
 return {protocol:'game-recovery-declaration/v1',mode:'AUTHORIZED_REVIEW_ONLY',target:'game',productionWrites:false,
  incident,inputs,applied,review:{onlyStep:step,check,entrypoint:node.entrypoint,runner:hostFiles[1],timeoutSeconds:2100,
   diagnostics:'publisher-phase-observer/v1',marker,outer:'application-runtime-result/v1',phases:['cold','warm','steam']},
  baseline:c,forbidReapply:migrations,reuse:base.completedStepKeys};
}
function validateSite(d){
 const s=d.site;
 fields(s,'runtimeImage staticImage rolloutId databaseId composeSha256 instances manifestSha256 gateways gatewayConfigSha256 migrationReceipts businessStateSha256 originalReceiptSha256');
 valid(sha,s.composeSha256,s.manifestSha256,s.gatewayConfigSha256,s.businessStateSha256,s.originalReceiptSha256);
 valid(id,s.rolloutId,s.databaseId);
 requireProof(![s.rolloutId,s.databaseId,...s.gateways].some(v=>/^(synthetic|fake-db|fixture-)/i.test(v)),'拒绝样例站点');
 unique(s.instances);unique(s.gateways);valid(id,...s.instances,...s.gateways);
 requireProof(s.gateways.length===2,'需要两个网关');
 for(const img of [s.runtimeImage,s.staticImage]){
  fields(img,'indexOrManifestDigest platform configId orderedLayers provenanceCommit archiveSha256');
  unique(img.orderedLayers);valid(/^sha256:[a-f0-9]{64}$/,img.indexOrManifestDigest,img.configId,...img.orderedLayers);
  valid(sha,img.archiveSha256);valid(/^[\w.-]+\/[\w.-]+(?:\/[\w.-]+)?$/,img.platform);
  same(img.provenanceCommit,d.baseline,'构建来源冲突');
 }
 unique(s.migrationReceipts.map(r=>r.receiptId));
 same(s.migrationReceipts,d.applied.map((m,i)=>{
  const receiptId=s.migrationReceipts[i]?.receiptId;valid(id,receiptId);
  return {...m,receiptId,committed:true};
 }),'迁移回执冲突');
 unique(d.nextSql);
 for(const file of d.nextSql){
  valid(/^scripts\/migration\/[\w-]+\.sql$/,file);
  requireProof(!d.applied.some(m=>path.basename(m.path).toLowerCase()===path.basename(file).toLowerCase()),'禁止重放迁移');
 }
}
function load(root,publisher,h,candidate){
 git(root,['merge-base','--is-ancestor',h.releaseCommit,candidate]);
 const bytes=reader(root,candidate)(declarationPath),d=JSON.parse(bytes);
 requireProof(bytes.equals(Buffer.from(JSON.stringify(d,null,2)+'\n')),'声明必须为规范 UTF8 LF');
 const {site,nextSql,...rest}=d;
 same(rest,expected(root,publisher,h,d.incident?.publisherCommit),'声明与历史、旧输入或协议不一致');
 validateSite(d);
 return {d,declarationSha256:hash(bytes)};
}
function validateObservation(d,o){
 same(o.site,d.site,'现场镜像、编排、实例、数据库或网关漂移');
 same(o.original,{...d.incident,cutoverCommitted:true,reusable:d.reuse,receiptSha256:d.site.originalReceiptSha256},'原始签章不符');
 same(o.database,{databaseId:d.site.databaseId,imageConfig:d.site.runtimeImage.configId,imageSql:d.applied,
  ledger:d.site.migrationReceipts,unapplied:d.nextSql,businessStateSha256:d.site.businessStateSha256},'数据库现场不符');
 requireProof(o.gateways?.length===2,'缺少双网关证明');
 return d.site.gateways.map((gateway,i)=>{
  const g=o.gateways[i];
  requireProof(g.gateway===gateway&&typeof g.manifest==='string'&&hash(g.manifest)===d.site.manifestSha256,gateway+' 清单漂移');
  const lines=g.manifest.replace(/\r?\n$/,'').split(/\r?\n/),paths=new Set();
  requireProof(lines.length===g.objects?.length,gateway+' 对象数冲突');
  lines.forEach((line,n)=>{
   const [prefix,digest,size,file,...extra]=line.split('\t');
   requireProof(sha.test(digest)&&prefix===digest.slice(0,20)&&!extra.length&&/^(0|[1-9]\d*)$/.test(size)
    &&Number.isSafeInteger(Number(size))&&/^\/[^?#%:\\\x00-\x1f]+$/.test(file)&&!file.includes('..')&&!paths.has(file),'清单格式错误');
   paths.add(file);
   const obj=g.objects[n],label=gateway+' manifest.tsv#'+(n+1)+' '+(file.match(/[\w.-]{1,96}\.\w+$/)?.[0]||'asset');
   requireProof(obj.path===file&&obj.objectSha256===digest&&obj.httpsSha256===digest&&obj.size===Number(size),label+' SHA256/大小');
   requireProof(obj.status===200&&obj.cache==='LOCAL'&&obj.source==='gate-object',label+' HTTPS/缓存来源');
   if(/\.m?js$/i.test(file))requireProof(/^(text|application)\/javascript(?:;|$)/i.test(obj.type),label+' 模块类型');
  });
  return {gateway,manifestSha256:d.site.manifestSha256,objects:lines.length,proofSha256:hash(g)};
 });
}
function validateReview(d,r){
 same(r.child,{exitCode:0,signal:null,error:null,lastLine:marker+' probes=6'},'子进程或完成行异常');
 same(r.outer,{exitCode:0,protocol:d.review.outer,state:'PASS',id:check,candidateCommit:d.baseline,
  policyHash:d.inputs.ownedInputHash,marker},'外层完成协议异常');
 const phases=d.site.gateways.flatMap(gateway=>d.review.phases.map(pass=>({gateway,pass,
  route:pass==='steam'?'/run/newGameSteam':'/run/newGame',attempts:1,ready:true,runtimeErrors:0,failures:0,badResponses:0})));
 same(r.phases,phases,'双网关六阶段证据不完整');
}
module.exports={reader,Block,requireProof,same,fields,valid,sha,id,pending,historyProof,expected,validateSite,load,validateObservation,validateReview,hostFiles};
