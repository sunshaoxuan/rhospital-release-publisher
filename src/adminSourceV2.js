'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {git,text,manifest}=require('./changeValidationGit');
const {hash}=require('./changeValidationReceipts');
const {validatePlugin,regular,pluginPath}=require('./releasePlugin');
const admin=require('./adminRelease');
const crossing=require('./adminHandover');
const {fields,same,requireAdmin:check}=admin;
const protocol='admin-execution/v2';
const pin=Symbol('protected admin source');
const sha=x=>typeof x==='string' && /^[a-f0-9]{40}$/.test(x);
const digest=x=>typeof x==='string' && /^[a-f0-9]{64}$/.test(x);
const imageId=x=>typeof x==='string' && x.startsWith('sha256:') && digest(x.slice(7));
const specPath='release/publisher/admin-execution.json',pluginFile='release/publisher/admin.json';
const impact='release/release-impact.json';
function external(file) {
  check(typeof file==='string' && path.isAbsolute(file) && fs.realpathSync(file)===file,'授权路径不规范');
  const s=fs.lstatSync(file);
  check(s.isFile() && s.nlink===1 && (process.platform==='win32' || !(s.mode&0o022)),'外部文件不受保护');
  return fs.readFileSync(file);
}
function outside(root,file) {
  const relative=path.relative(root,file);
  return relative.startsWith('..'+path.sep) || path.isAbsolute(relative);
}
// The service removes these values before starting Git or any child.
function managedBinding(serviceDir,round,values) {
  const home=path.dirname(serviceDir);
  for(const name of ['admin-preview-8787.json','admin-first-install-8787.json'])
    check(!fs.lstatSync(path.join(serviceDir,name),{throwIfNoEntry:false}),'后台绑定冲突');
  const file=path.join(serviceDir,'admin-v2-8787.json');
  const bytes=round.read(file,true);
  check(bytes.length<=16384,'后台绑定过大');
  const raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  const config=JSON.parse(raw);
  fields(config,'authorizationFile authorizationSha256 trustFile trustSha256');
  // Reject duplicate or escaped property names even when JSON.parse collapsed them.
  const tokens=[...raw.matchAll(/"(?:[^"\\]|\\.)*"\s*:/g)];
  check(tokens.length===4 && tokens.every(m=>/^"(authorizationFile|authorizationSha256|trustFile|trustSha256)"/.test(m[0])) &&
    same(config,values) && digest(values.trustSha256) && values.authorizationFile!==values.trustFile &&
    [values.authorizationFile,values.trustFile].every(f=>typeof f==='string' && path.isAbsolute(f) && outside(home,f)),
    '后台绑定与进程不符');
  return hash(bytes);
}
function bind(env,file,expected,trustFile,trustPin,serviceDir) {
  check(env.RELEASE_PUBLISHER_ADMIN_AUTHORIZATION===undefined && env.RELEASE_PUBLISHER_ADMIN_PREVIEW===undefined &&
    !env.RELEASE_PUBLISHER_ADMIN_INSTALL_PIN && digest(expected),'独立源授权冲突或未固定');
  const identities=new Map();
  let originalBinding;
  const read=()=>{
    const round=crossing.protection(identities);
    if(serviceDir){
      const current=managedBinding(serviceDir,round,{authorizationFile:file,authorizationSha256:expected,
        trustFile,trustSha256:trustPin});
      originalBinding??=current;
      check(current===originalBinding,'受管绑定漂移');
    }
    const bytes=serviceDir?round.read(file,true):external(file);
    check(process.platform==='win32' || !(fs.statSync(file).mode&0o077),'授权只可由受信账户读取');
    check(hash(bytes)===expected,'独立源授权漂移');
    const a=JSON.parse(bytes.toString('utf8'));
    fields(a,'protocol target mode root origin candidate tree tag previous firstInstall driver driverSha256 expiresAt topology nonce'+(Object.hasOwn(a,'handoverId')?' handoverId':''));
    check(a.protocol==='admin-environment/v2' && a.target==='admin' && a.mode==='production' &&
      sha(a.candidate) && sha(a.tree) && typeof a.tag==='string' && /^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,63}$/.test(a.tag) &&
      digest(a.nonce) && typeof a.expiresAt==='string' && Date.parse(a.expiresAt)>Date.now() &&
      new Date(a.expiresAt).toISOString()===a.expiresAt && admin.validV2Topology(a.topology) &&
      a.firstInstall===(a.previous===null),'独立源授权、期限或拓扑无效');
    const root=a.root;
    check(!env.RHOSPITAL_PROJECT_ROOT || (outside(root,path.resolve(env.RHOSPITAL_PROJECT_ROOT)) &&
      outside(path.resolve(env.RHOSPITAL_PROJECT_ROOT),root) && outside(path.resolve(env.RHOSPITAL_PROJECT_ROOT),file) &&
      outside(path.resolve(env.RHOSPITAL_PROJECT_ROOT),a.driver)),'独立后台不能使用其他目标目录');
    check(typeof root==='string' && path.isAbsolute(root) && fs.realpathSync(root)===root &&
      fs.lstatSync(path.join(root,'.git')).isDirectory() && outside(root,file) && outside(root,a.driver) &&
      outside(path.resolve(__dirname,'..'),file) && outside(path.resolve(__dirname,'..'),a.driver) &&
      a.driver.endsWith('.cjs') && hash(external(a.driver))===a.driverSha256,'独立源或驱动不安全');
    check(typeof a.origin==='string' && (/^https:\/\/[A-Za-z0-9.-]+\/[A-Za-z0-9_.-]+\/rhospital-admin(?:\.git)?$/.test(a.origin) ||
      (path.isAbsolute(a.origin) && fs.realpathSync(a.origin)===a.origin && /^rhospital-admin(?:\.git)?$/.test(path.basename(a.origin)))) &&
      text(root,'remote','get-url','--all','origin')===a.origin &&
      text(root,'config','--get-all','remote.origin.url')===a.origin,'独立 Git 来源不匹配');
    const trust=crossing.load(trustFile,trustPin,a,file,[path.resolve(__dirname,'..'),env.RHOSPITAL_PROJECT_ROOT,
      serviceDir && path.dirname(serviceDir)],round);
    return {a,bytes,sourceId:hash(a.origin),authorizationDigest:expected,trust};
  };
  read();
  return Object.defineProperty({...env},pin,{value:read});
}
function selected(request,env) {
  if(!env[pin] && !Object.hasOwn(request,'adminProtocol'))return false;
  if(env[pin] && String(request.releaseTarget).trim().toLowerCase()==='admin')
    check(request.releaseTarget==='admin','独立后台目标拼写不符');
  if(request.releaseTarget!=='admin' && !Object.hasOwn(request,'adminProtocol'))return false;
  check(env[pin] && request.releaseTarget==='admin' && request.adminProtocol===protocol,'独立后台必须显式绑定 v2');
  return true;
}
function caller(req,body,env) {
  admin.assertInstallCaller(req,{adminPreviewDigest:body.planDigest},null,env[pin]().bytes);
}
function source(env) {return env[pin]().a.root;}
function safe(file) {
  pluginPath(file);
  check(!file.split('/').some(p=>/^(?:\.git|\.gitmodules|\.gitattributes|con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p) ||
    p.endsWith('.') || p.startsWith('-')),'不安全的制品或源码路径');
  return file;
}
function validateSpec(spec,plugin,files) {
  fields(spec,'protocol target baseline steps build runtime rollback database');
  fields(spec.build,'kind artifact dockerfile context');
  fields(spec.runtime,'service port health status');
  const {build:b,runtime:r}=spec;
  check(spec.protocol===protocol && spec.target==='admin' && same(spec.steps,admin.fixed) &&
    spec.database==='none' && spec.rollback==='stop' && b.kind==='site-archive' &&
    safe(b.artifact).endsWith('.tar.gz') && !files.has(b.artifact) &&
    files.has(safe(b.dockerfile)) && b.dockerfile.startsWith(safe(b.context)+'/') &&
    b.artifact.startsWith(b.context+'/') && r.service===admin.service &&
    Number.isInteger(r.port) && r.port>0 && r.port<=65535 && typeof r.health==='string' &&
    /^\/[a-zA-Z0-9_/-]*$/.test(r.health) && !r.health.includes('//') &&
    Number.isInteger(r.status) && r.status>=200 && r.status<300,'独立后台执行声明不匹配');
  validatePlugin(plugin);
  check(plugin.target==='admin' && !plugin.migrations.length,'独立插件目标或迁移不符');
  for(const unit of plugin.units){
    fields(unit,'id phase inputs requires run');
    check(unit.phase==='source' && unit.run.kind==='node-test' &&
      same([...unit.requires].sort(),['engine-context@1','node-test@1']) &&
      !admin.fixed.includes(unit.id) && unit.inputs.every(p=>files.has(safe(p))),'独立插件仅允许受限 Source 声明');
  }
  for(const file of files.keys()){
    const rules=plugin.coverage.filter(rule=>rule.paths.includes(file)||rule.prefixes.some(p=>file.startsWith(p)));
    check(rules.length===1 && rules[0].units.every(id=>plugin.units.find(u=>u.id===id).inputs.includes(file)),
      '独立源覆盖缺失或冲突 '+file);
  }
  check(plugin.coverage.every(rule=>rule.paths.every(p=>files.has(p)) &&
    rule.prefixes.every(p=>[...files.keys()].some(f=>f.startsWith(p)))),'独立源覆盖包含未知路径');
}
function trustFor(env){return env?.[pin]?.().trust;}
function prior(history,sourceId,trust) {
  if(trust?.active){
    crossing.review(history,trust.p);
    return null;
  }
  const last=admin.latest(history,null,trust);
  history=crossing.partition(history,trust);
  const official=history.filter(h=>h.releaseTarget==='admin' && h.dryRun!==true);
  check(official.every(h=>h.adminReceipt?.sourceId===sourceId &&
    h.adminReceipt.protocol==='admin-release/v2' && h.adminReceipt.mode==='production'),
    '已有旧源或未知后台记录，禁止跨源恢复或首装，请人工复核');
  for(const entry of official){
    check(['EXECUTED','ERROR','CANCELLED','RECOVERY_REQUIRED','INTERRUPTED'].includes(entry.status) &&
      entry.dryRun===false,'未知后台历史状态');
    if(entry.status==='EXECUTED' && entry.adminReceipt.baseline!==crossing.baseline)admin.latest([entry]);
  }
  check(last || !official.length,'存在后台历史，禁止重新首装');
  return last;
}
function plan(env,request,history,assess,execute=false) {
  fields(request,'releaseTarget adminProtocol gitCommit appTag dryRun includeStackDeploy'+(execute?' planDigest':''));
  const {a,sourceId,authorizationDigest,trust}=env[pin]();
  const {root,candidate:commit,tree}=a;
  check(selected(request,env) && request.gitCommit===commit && request.appTag===a.tag &&
    request.dryRun===false && request.includeStackDeploy===true,'请求与独立候选不符');
  const last=prior(history,sourceId,trust),baseline=last?.releaseCommit||null;
  check(same(a.previous,trust?.active?trust.p.previous:last?{sourceId,commit:baseline,image:last.imageTag,imageId:last.adminReceipt.imageId,
    artifactSha256:last.adminReceipt.artifactSha256}:null) &&
    !history.some(h=>h.releaseTarget==='admin' && h.dryRun===false && h.appTag===a.tag),'独立基线、版本或授权不符');
  check(text(root,'ls-remote','--exit-code','origin','refs/heads/master')===commit+'\trefs/heads/master' &&
    text(root,'rev-parse',commit+'^{tree}')===tree &&
    (!baseline || (baseline!==commit && text(root,'merge-base',baseline,commit)===baseline &&
      text(root,'rev-parse',baseline+'^{tree}')===last.adminReceipt.tree)),'独立源候选或祖先不符');
  const files=manifest(root,commit),names=new Set();
  for(const file of [specPath,pluginFile,impact])check(files.has(file),'缺少后台声明 '+file);
  for(const [name,e] of files){
    const key=safe(name).toLowerCase();
    check(!names.has(key) && e.kind==='blob' && ['100644','100755'].includes(e.mode),'源码含链接、重名或子模块');
    names.add(key);
  }
  const read=file=>JSON.parse(git(root,['cat-file','blob',commit+':'+file]).toString('utf8'));
  const spec=read(specPath),plugin=read(pluginFile);
  validateSpec(spec,plugin,files);
  check(!names.has(spec.build.artifact.toLowerCase()) && spec.baseline===(trust?.active?crossing.baseline:baseline),'产物已存在或声明基线不符');
  const diff=baseline?git(root,['diff','--no-renames','--name-only','-z',baseline,commit]).toString().split('\0').filter(Boolean):[...files.keys()];
  const changedPaths=diff.filter(p=>p!==impact).map(safe);
  const analysis={targetCommit:commit,gitBranch:'origin/master',changedTargets:['admin'],targets:{admin:{
    changed:true,baselineCommit:baseline,changedPaths,ignoredPaths:diff.filter(p=>p===impact)}}};
  const ids=plugin.units.map(u=>u.id);
  const assessment=assess(root,commit,analysis,'admin',[],ids);
  check(assessment.databaseImpact==='none' && same(assessment.requiredChecks.map(c=>c.stepKey).sort(),
    [...spec.steps,...ids].sort()),'独立影响声明或检查不完整');
  const planDigest=hash({approvalDigest:trust?.approvalDigest,authorizationDigest,history,sourceId,commit,tree,spec,plugin,assessment});
  if(execute)check(request.planDigest===planDigest,'独立后台预览已漂移');
  const result={releaseTarget:'admin',releaseTargetLabel:'管理后台',adminProtocol:protocol,planDigest,
    appTag:a.tag,gitCommit:commit,gitBranch:'origin/master',imageTag:admin.service+':'+a.tag,
    dryRun:false,includeStackDeploy:true,changeAnalysis:analysis,config:{sourceId,tree,releaseImpactAssessment:assessment,
      build:spec.build,runtime:spec.runtime},steps:spec.steps.map(key=>({key,title:key,status:'pending',logs:[]}))};
  return {result,a,files,spec,plugin,sourceId,authorizationDigest,trust};
}

function inspect(root,binding,artifactExpected) {
  const {a,files,spec}=binding;
  const common=dir=>fs.realpathSync(text(dir,'rev-parse','--path-format=absolute','--git-common-dir'));
  check(fs.realpathSync(root)===root && common(root)===path.join(a.root,'.git') &&
    !path.relative(root,text(root,'rev-parse','--show-toplevel')) &&
    text(root,'rev-parse','--abbrev-ref','HEAD')==='HEAD' && text(root,'rev-parse','HEAD')===a.candidate,
    '独立工作树来源或提交不匹配');
  const expected=new Set(files.keys());
  if(artifactExpected)expected.add(spec.build.artifact);
  let artifactSha256;
  function visit(dir){
    for(const name of fs.readdirSync(path.join(root,dir))){
      if(!dir && name==='.git')continue;
      const file=safe(dir+name),absolute=path.join(root,file),stat=fs.lstatSync(absolute);
      if(stat.isDirectory()){visit(file+'/');continue;}
      check(expected.delete(file) && stat.isFile() && stat.nlink===1 && regular(root,file)===absolute,
        '意外工作树文件或链接');
      const bytes=fs.readFileSync(absolute);
      if(file===spec.build.artifact){
        check(bytes.length>0,'站点归档为空');
        artifactSha256=hash(bytes);
      }else{
        const oid=crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
        check(oid===files.get(file).oid,'工作树源码漂移');
      }
    }
  }
  visit('');
  check(!expected.size,'工作树缺少源码或制品');
  return artifactSha256;
}
async function execute(root,env,request,readHistory,assess,options) {
  const initial=readHistory();
  const binding=plan(env,request,initial,assess,true);
  const {a,spec,plugin,sourceId,authorizationDigest,result:p,trust}=binding;
  const active=trust?.active;
  const denied=active?crossing.review(initial,trust.p):null;
  const {jobId,publisherRoot}=options;
  check(typeof jobId==='string' && /^[0-9]+-[a-f0-9]+$/.test(jobId) &&
    root===path.join(require('./protectedRuntime').worktrees(publisherRoot),jobId),'必须使用受管任务工作树');
  const receipt=p.adminReceipt={protocol:'admin-release/v2',target:'admin',mode:'production',sourceId,
    authorizationDigest,planDigest:p.planDigest,commit:a.candidate,tree:a.tree,image:p.imageTag,
    baseline:spec.baseline,firstInstall:a.firstInstall,topology:a.topology,database:spec.database,actions:[],runtime:spec.runtime,
    build:spec.build,manifestDigest:hash(plugin),executionDigest:hash(spec)};
  if(active)receipt.handover={approvalDigest:trust.approvalDigest,observations:[]};
  const logs=[],completedStepKeys=[];
  let writing=false,current;
  const result=status=>({status,plan:p,logs,completedStepKeys,adminReceipt:receipt,recoveryBoundaryEntered:writing});
  function verify(){
    options.signal?.throwIfAborted();
    // The locked history reader already reopens and checks the entire trust set.
    const h=readHistory();
    if(active){
      check(!denied.has(receipt.imageId),'旧镜像身份禁止复用');
      crossing.live(trust.p);
    }else admin.latest(h,receipt.imageId?receipt:null,trust);
    check(same(h,initial),'独立后台历史漂移');
  }
  try{
    if(active){
      verify();
      options.consume(trust);
      receipt.handover.observations.push(await crossing.observe(trust,'before',receipt,options.signal));
    }
    for(const step of p.steps){
      current=step;
      const action=step.key,requestId=crypto.randomUUID();
      const start=Date.now();
      step.status='running';
      if(action==='admin-deploy'){
        plan(env,request,readHistory(),assess,true);
        if(!active){
          options.reserve();
          writing=true;
        }
      }
      options.onProgress?.({...result('RUNNING'),currentStepKey:action,currentStepTitle:step.title});
      verify();
      check(inspect(root,binding,!!receipt.artifactSha256)===receipt.artifactSha256,'制品摘要漂移');
      const input={protocol:'admin-action/v2',requestId,action,target:'admin',mode:a.mode,commit:a.candidate,
        tree:a.tree,sourceId,image:p.imageTag,previous:a.previous,firstInstall:a.firstInstall,topology:a.topology,
        build:spec.build,runtime:spec.runtime,planDigest:p.planDigest,
        ...(action==='admin-source'?{plugin}:{}),artifactSha256:receipt.artifactSha256,
        imageId:receipt.imageId,deploymentId:receipt.deploymentId};
      verify();
      if(active && action==='admin-deploy'){
        const obs=await crossing.observe(trust,'deploy',receipt,options.signal);
        receipt.handover.observations.push(obs);
        input.guard={approvalDigest:trust.approvalDigest,observationDigest:hash(obs),expected:a.previous};
        verify();
        check(Date.now()-Date.parse(obs.body.observedAt)<=15000,'交接实证过期');
        options.reserve();
        writing=true;
        options.onProgress?.({...result('RUNNING'),currentStepKey:action,currentStepTitle:step.title});
        crossing.live(trust.p);
        check(Date.now()-Date.parse(obs.body.observedAt)<=15000,'交接实证过期');
      }
      const e=await admin.invoke(a,root,input,options.signal);
      const artifact=inspect(root,binding,!!receipt.artifactSha256 || action==='admin-package');
      if(action!=='admin-package')check(artifact===receipt.artifactSha256,'驱动修改了制品');
      const exact=expected=>check(same(e,expected),'独立后台步骤证据不匹配 '+action);
      switch(action){
        case 'admin-source':
          receipt.source={sourceId,tree:a.tree,manifestDigest:receipt.manifestDigest,
            checks:plugin.units.map(u=>({id:u.id,state:'PASS'}))};
          exact(receipt.source);
          break;
        case 'admin-package':
          exact({artifact:spec.build.artifact,artifactSha256:artifact});
          if(active)check(artifact===trust.p.artifactSha256,'站点归档与预核定摘要不符');
          receipt.artifactSha256=artifact;
          break;
        case 'admin-image':
          check(imageId(e.imageId),'镜像 ID 无效');
          exact({image:p.imageTag,imageId:e.imageId,artifactSha256:artifact});
          receipt.imageId=e.imageId;
          break;
        case 'admin-preflight':
          exact({previous:a.previous,topology:a.topology,backupReady:true,ledgerClean:true,
            ...(a.firstInstall?{instanceAbsent:true,residueAbsent:true}:{})});
          receipt.preflight=e;
          break;
        case 'admin-deploy':
          exact({deploymentId:requestId,topology:a.topology,exclusiveCreated:a.firstInstall,
            ...(active?{guard:input.guard}:{}),
            imageId:receipt.imageId,artifactSha256:artifact});
          receipt.deploymentId=requestId;
          receipt.deploy=e;
          break;
        case 'admin-health':
          exact({deploymentId:receipt.deploymentId,imageId:receipt.imageId,artifactSha256:artifact,...spec.runtime});
          receipt.health=e;
          if(active)receipt.handover.observations.push(await crossing.observe(trust,'after',receipt,options.signal));
          receipt.healthy=true;
          break;
        default: throw Error('未授权步骤');
      }
      verify();
      receipt.actions.push({action,requestId});
      step.status='done';
      step.durationMs=Date.now()-start;
      completedStepKeys.push(action);
      logs.push(action+' 完成');
    }
    return result('EXECUTED');
  }catch(error){
    if(current)current.status='failed';
    logs.push(error.message);
    return result(writing?'RECOVERY_REQUIRED':options.signal?.aborted?'CANCELLED':'ERROR');
  }
}
module.exports={trustFor,bind,selected,source,caller,plan,prior,execute,protocol};
