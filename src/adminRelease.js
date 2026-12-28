'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const {execFile} = require('node:child_process');
const {git, text, manifest} = require('./changeValidationGit');
const {hash} = require('./changeValidationReceipts');
const {validatePlugin, loadReleasePlugin, pluginPath, regular} = require('./releasePlugin');

const pluginFile = 'release/publisher/admin.json';
const executionFile = 'release/publisher/admin-execution.json';
const impactFile = 'release/release-impact.json';
const service = 'hospital-admin';
const sha = /^[a-f0-9]{40}$/;
const digest = /^[a-f0-9]{64}$/;
const imageId = /^sha256:[a-f0-9]{64}$/;
const fixed = ['admin-source','admin-package','admin-image','admin-preflight','admin-deploy','admin-health'];
const titles = {
  'admin-source':'校验后台 Source', 'admin-package':'打包后台 JAR', 'admin-image':'构建并核对后台镜像',
  'admin-preflight':'核对目标、备份与迁移账本', 'admin-migrate':'执行声明的迁移',
  'admin-deploy':'替换后台服务', 'admin-health':'核对后台健康与部署身份', 'admin-rollback':'恢复后台原镜像并复核'
};

function requireAdmin(condition, detail) {
  if (!condition) throw Error('admin：' + detail);
}
function fields(value, names) {
  requireAdmin(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).sort().join('|') === names.split(' ').sort().join('|') &&
    names.split(' ').every(k => Object.hasOwn(value,k)), '声明缺失或包含未知字段，要求 ' + names);
}
function same(a,b) { return hash(a) === hash(b); }
function validateScope(scope) {
  fields(scope,'owned shared other');
  const seen = new Set();
  for (const key of ['owned','shared','other']) {
    const group = scope[key];
    fields(group,'paths prefixes');
    for (const name of ['paths','prefixes']) {
      requireAdmin(Array.isArray(group[name]),'路径声明必须为数组');
      for (const file of group[name]) {
        pluginPath(file,name === 'prefixes');
        requireAdmin(!seen.has(file),'重复归属 ' + file);
        seen.add(file);
      }
    }
  }
}
function classify(scope, paths) {
  validateScope(scope);
  const changedPaths = [], ignoredPaths = [];
  for (const file of [...new Set(paths)].sort()) {
    pluginPath(file);
    if (file === impactFile) { ignoredPaths.push(file); continue; }
    const groups = Object.keys(scope).filter(key => scope[key].paths.includes(file) ||
      scope[key].prefixes.some(prefix => file.startsWith(prefix)));
    requireAdmin(groups.length === 1, 'UNMAPPED_ADMIN_CHANGE 归属缺失或冲突，请复核 ' + file);
    (groups[0] === 'other' ? ignoredPaths : changedPaths).push(file);
  }
  return {changedPaths,ignoredPaths};
}
function readCandidate(root,commit) {
  const entries = manifest(root,commit);
  function blob(file) {
    const e = entries.get(file);
    requireAdmin(e && ['100644','100755'].includes(e.mode) && e.kind === 'blob', '缺少或不安全的候选文件 ' + file);
    requireAdmin(Number(text(root,'cat-file','-s',e.oid)) <= 8*1024*1024,'候选声明过大 ' + file);
    return git(root,['cat-file','blob',e.oid]);
  }
  function json(file) {
    const data = blob(file);
    try { return JSON.parse(data); } catch { throw Error('admin JSON 无效 ' + file); }
  }
  const plugin = validatePlugin(json(pluginFile)), spec = json(executionFile);
  requireAdmin(plugin.target === 'admin' && plugin.pluginId === 'hospital.admin','目标或插件身份不匹配');
  fields(spec,'version target baseline fixture firstInstall scope build runtime steps rollback database');
  requireAdmin(spec.version === 1 && spec.target === 'admin' && typeof spec.fixture === 'boolean','执行声明版本或目标错误');
  requireAdmin(spec.baseline === null || spec.baseline==='last-admin-success' || sha.test(spec.baseline),'基线必须为完整提交、last-admin-success 或 null');
  requireAdmin(spec.firstInstall === (spec.baseline === null),'首次接入必须显式声明 firstInstall 与空基线');
  blob(impactFile);
  fields(spec.build,'maven dockerfile context jar');
  const build = spec.build;
  requireAdmin(same(build.maven,['./mvnw','-f','applications/pom.xml','-pl','hospital-admin','-am','package']) &&
    build.context === '.' && build.dockerfile === 'applications/hospital-admin/Dockerfile' &&
    build.jar === 'applications/hospital-admin/target/hospital-admin.jar','独立 Maven、Dockerfile 或产物入口不匹配');
  fields(spec.runtime,'image service port health status assets');
  const rt = spec.runtime;
  requireAdmin(rt.image === service && rt.service === service && rt.assets === '/admin-assets/' &&
    Number.isInteger(rt.port) && rt.port > 0 && rt.port <= 65535 &&
    typeof rt.health === 'string' && /^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(rt.health) &&
    Number.isInteger(rt.status) && rt.status >= 200 && rt.status < 300,'后台运行参数或健康声明无效');
  const migrating = plugin.migrations.length > 0;
  requireAdmin(spec.database === (migrating ? 'exclusive-ledger-forward-only' : 'none'),'迁移策略必须匹配，禁止回滚共享数据库');
  requireAdmin((spec.firstInstall ? spec.rollback === 'remove-new-admin-on-health-failure' :
    ['stop','previous-admin-on-health-failure'].includes(spec.rollback)),'必须显式声明停止或仅恢复后台');
  const expected = fixed.slice();
  if (migrating) expected.splice(4,0,'admin-migrate');
  requireAdmin(same(spec.steps,expected),'固定安全步骤缺失、重复或顺序错误');
  requireAdmin(plugin.units.every(u => u.phase === 'source' && !Object.hasOwn(titles,u.id)),
    'admin v1 仅接受 Source 叶子，现场验证由 runtime 声明');
  requireAdmin(plugin.units.some(unit=>unit.inputs.includes(executionFile) && unit.inputs.includes(pluginFile)),
    '插件必须显式拥有 admin 执行声明与演练范围');
  const inputs = [pluginFile,executionFile,'mvnw',build.maven[2],build.dockerfile,
    ...plugin.units.flatMap(u=>u.inputs),...plugin.migrations].filter(f=>f!==impactFile);
  validateScope(spec.scope);
  const declared = new Set(plugin.units.flatMap(u=>u.inputs));
  for (const name of entries.keys()) {
    if (name === impactFile) continue;
    if (['owned','shared'].some(k=>spec.scope[k].paths.includes(name) ||
      spec.scope[k].prefixes.some(prefix=>name.startsWith(prefix)))) {
      requireAdmin(declared.has(name),'目标输入闭包缺失 ' + name);
    }
  }
  for (const name of inputs) requireAdmin(declared.has(name),'缺少插件输入 ' + name);
  for (const file of declared) requireAdmin(['100644','100755'].includes(entries.get(file)?.mode),'缺少或不安全的插件输入 '+file);
  const {ignoredPaths} = classify(spec.scope,inputs);
  requireAdmin(!ignoredPaths.length,'必要输入不能归为其他目标 ' + ignoredPaths.join(', '));
  for (const file of ['mvnw',build.maven[2],build.dockerfile]) blob(file);
  requireAdmin(!plugin.migrations.length || (!spec.firstInstall && plugin.migrations.every(file=>
    spec.scope.owned.paths.includes(file) || spec.scope.owned.prefixes.some(p=>file.startsWith(p)))),
    '首装不执行共享迁移，后续迁移脚本必须由后台唯一拥有');
  const migrations = plugin.migrations.map(file => ({file,sha256:hash(blob(file))}));
  requireAdmin(new Set(migrations.map(m=>m.sha256)).size === migrations.length,'重复迁移内容');
  return {spec, plugin, migrations, executionDigest:hash(blob(executionFile)), manifestDigest:hash(blob(pluginFile))};
}

// Candidate validation and the plan use the same classification, including both ends of renames.
function candidatePaths(root, commit, baseline, file, candidate = readCandidate(root,commit)) {
  requireAdmin(file === pluginFile, '必须使用 ' + pluginFile);
  const all = git(root,['diff','--name-only','--no-renames','-z',baseline,commit]).toString().split('\0').filter(Boolean);
  const scope = classify(candidate.spec.scope,all);
  if (candidate.spec.firstInstall) {
    const full = candidate.plugin.units.flatMap(unit=>unit.inputs).filter(p=>p!==impactFile);
    scope.changedPaths = [...new Set([...scope.changedPaths,...full])].sort();
  }
  const selected = scope.changedPaths.slice();
  if (selected.length && all.includes(impactFile)) selected.push(impactFile);
  return {...candidate,...scope,selected};
}

const topology = Object.freeze({
  sameExistingEnvironment:true, separateContainers:true, internalNetwork:true, sameDatabase:true,
  requiredResourcesReachable:true, noNewEnvironment:true, databasePortsPrivate:true, resourcePortsPrivate:true
});

const apiOnly=Object.freeze({scope:'admin-api-only/v1',sameExistingEnvironment:true,
  separateContainers:true,internalNetwork:true,noNewEnvironment:true,resourcePortsPrivate:true,
  databaseAccess:false,apiAvailabilityRequired:false});
function validV2Topology(value){
  return value?.scope===apiOnly.scope ? same(value,apiOnly) : validTopology(value,true);
}
function validTopology(value,allowScoped) {
  if (same(value,topology)) return true;
  if (!allowScoped || value?.scope!=='admin-install/v2' || typeof value.beforeSha256!=='string' ||
      !digest.test(value.beforeSha256) || value.afterSha256!==value.beforeSha256) return false;
  const {databasePortsPrivate,...shared} = topology;
  return same(value,{...shared,scope:'admin-install/v2',databasePortsUnchangedAndPrivatePath:true,
    authenticatedSameDatabase:true,hostNetworkUnchanged:true,accessControlsUnchanged:true,
    beforeSha256:value.beforeSha256,afterSha256:value.beforeSha256});
}

// Kept outside enumerable child environments. Never export a generic authorization path.
const installation = Symbol('admin first install');
function installEnvironment(env,serviceDir,pin) {
  requireAdmin(digest.test(pin) && !env.RELEASE_PUBLISHER_ADMIN_PREVIEW &&
    !env.RELEASE_PUBLISHER_ADMIN_AUTHORIZATION,'首装绑定冲突');
  const identities = new Map();
  function checked(file,expected) {
    const stat = fs.lstatSync(file,{bigint:true});
    const id = [stat.dev,stat.ino,stat.birthtimeNs].join('/');
    requireAdmin(path.isAbsolute(file) && fs.realpathSync(file)===file && stat.isFile() && stat.nlink===1n &&
      (process.platform==='win32' || !(stat.mode & 0o022n)) &&
      (!identities.has(file) || identities.get(file)===id),'首装文件路径、权限或身份变化');
    identities.set(file,id);
    const bytes = fs.readFileSync(file);
    requireAdmin(typeof expected==='string' && digest.test(expected) && hash(bytes)===expected,'首装文件摘要漂移');
    return bytes;
  }
  function read() {
    try {
      requireAdmin(!fs.lstatSync(path.join(serviceDir,'admin-preview-8787.json'),{throwIfNoEntry:false}),'绑定冲突');
      const config = JSON.parse(checked(path.join(serviceDir,'admin-first-install-8787.json'),pin)
        .toString('utf8').replace(/^\uFEFF/,''));
      fields(config,'authorizationFile authorizationSha256');
      const bytes = checked(config.authorizationFile,config.authorizationSha256);
      const auth = JSON.parse(bytes.toString('utf8'));
      requireAdmin(auth.protocol==='admin-environment/v1' && auth.mode==='production' && auth.target==='admin' &&
        auth.firstInstall===true && auth.noHistory===true && auth.previous===null && auth.migrationOwner===null &&
        typeof auth.expiresAt==='string' && Date.parse(auth.expiresAt)>Date.now() &&
        new Date(auth.expiresAt).toISOString()===auth.expiresAt && validTopology(auth.topology,true),'首装授权不匹配');
      checked(auth.driver,auth.driverSha256);
      return {file:config.authorizationFile,bytes,auth};
    } catch { throw Error('受管首装绑定、授权或驱动无效，请人工复核'); }
  }
  read();
  return Object.defineProperty({...env},installation,{value:read});
}

function assertInstallCaller(req,body,env,protectedBytes) {
  const {remoteAddress,localAddress,localPort} = req.socket;
  const host = localAddress?.includes(':') ? '['+localAddress+']' : localAddress;
  const proof = req.headers['x-rhospital-admin-install'];
  const deny = ()=>{throw Object.assign(Error('受管首装仅接受本机直接调用和独立证明'),{statusCode:403});};
  if (!localAddress || remoteAddress!==localAddress || req.headers.host!==host+':'+localPort ||
      !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']||'') ||
      Object.keys(req.headers).some(k=>/^(?:origin$|referer$|sec-fetch-|forwarded|x-forwarded|x-real-ip|via$|proxy-)/i.test(k)) ||
      !digest.test(body.adminPreviewDigest||'') || typeof proof!=='string' || !digest.test(proof)) deny();
  const bytes = protectedBytes || env[installation]().bytes;
  const key = crypto.createHash('sha256').update('admin-install-key/v1\n').update(bytes).digest();
  const expected = crypto.createHmac('sha256',key).update('POST /api/execute\n'+body.adminPreviewDigest).digest();
  if (!crypto.timingSafeEqual(expected,Buffer.from(proof,'hex'))) deny();
}

function validateFirstRequest(request,allowReadOnly=false) {
  if (Object.hasOwn(request,'adminReadOnlyPreview') || Object.hasOwn(request,'adminReadOnlyDigest')) {
    requireAdmin(allowReadOnly && request.adminReadOnlyPreview===true,'只读预览仅限完整 /api/plan，不能执行');
    fields(request,'releaseTarget adminFirstInstall adminReadOnlyPreview dryRun includeStackDeploy gitCommit appTag');
    requireAdmin(request.adminFirstInstall===true && request.releaseTarget==='admin' &&
      request.dryRun===false && request.includeStackDeploy===true && typeof request.appTag==='string' &&
      typeof request.gitCommit==='string' && sha.test(request.gitCommit),'只读预览必须锁定正式首装目标和完整提交');
    return;
  }
  if (!Object.hasOwn(request,'adminFirstInstall') && !Object.hasOwn(request,'adminPreviewDigest')) return;
  requireAdmin(request.adminFirstInstall === true && request.releaseTarget === 'admin' &&
    request.dryRun === false && request.includeStackDeploy === true && !request.adminRehearsal &&
    typeof request.gitCommit === 'string' && sha.test(request.gitCommit) &&
    Object.keys(request).every(key=>['adminFirstInstall','adminPreviewDigest','releaseTarget','dryRun',
      'includeStackDeploy','gitCommit','appTag','gitBranch','adminRehearsal'].includes(key)),
    '正式首装请求不完整或包含其他模式');
}

function checkImageHistory(history,candidate) {
  const jars = new Map();
  function remember(r) {
    const {imageId}=r;
    const jarSha256=r.protocol==='admin-release/v2'?r.artifactSha256:r.jarSha256;
    requireAdmin(!jars.has(imageId) || jars.get(imageId)===jarSha256,
      '同一后台镜像 imageId 对应不同 jarSha256 或 artifactSha256，请人工复核');
    jars.set(imageId,jarSha256);
  }
  for (const h of history) {
    const r = h.adminReceipt;
    if (h.releaseTarget==='admin' && h.dryRun===false && h.status==='EXECUTED' &&
        h.includeStackDeploy===true && ['admin-release/v1','admin-release/v2'].includes(r?.protocol) && r.target==='admin' &&
        r.mode==='production' && r.healthy===true && Array.isArray(h.completedStepKeys) &&
        h.completedStepKeys.includes('admin-health') &&
        typeof r.imageId==='string' && imageId.test(r.imageId) &&
        validArtifact(r)) remember(r);
  }
  if (candidate) remember(candidate);
}

function validArtifact(r) {
  const key=r.protocol==='admin-release/v2'?'artifactSha256':'jarSha256';
  return typeof r[key]==='string' && digest.test(r[key]) && !Object.hasOwn(r,key==='jarSha256'?'artifactSha256':'jarSha256');
}
function latest(history,candidate,trust) {
  const crossing=require('./adminHandover');
  const all=history;
  history=crossing.partition(all,trust,candidate);
  for(const item of history){
    const r=item.adminReceipt;
    if(item.releaseTarget!=='admin' || item.dryRun!==false || item.status!=='EXECUTED' ||
       r?.protocol!=='admin-release/v2')continue;
    requireAdmin(validV2Topology(r.topology) && same(r.topology,r.preflight?.topology) &&
      same(r.topology,r.deploy?.topology) && (r.topology.scope!==apiOnly.scope || r.database==='none'),
      '独立后台拓扑或数据库回执不一致');
  }
  requireAdmin(!history.some(h=>h.id==='history-read-error'),'历史不可读');
  const entry = history.find(h => h.releaseTarget === 'admin' && h.dryRun === false &&
    ['EXECUTED','RECOVERY_REQUIRED','INTERRUPTED'].includes(h.status));
  if (!entry) return null;
  const r = entry.adminReceipt;
  requireAdmin(entry.status === 'EXECUTED' && entry.includeStackDeploy === true &&
    ['admin-release/v1','admin-release/v2'].includes(r?.protocol) && r.target === 'admin' && r.mode === 'production' &&
    r.commit === entry.releaseCommit && sha.test(r.commit) && sha.test(r.tree) &&
    r.image === service + ':' + entry.appTag && entry.imageTag === r.image && typeof r.imageId==='string' && imageId.test(r.imageId) &&
    validArtifact(r) && r.healthy === true &&
    Array.isArray(entry.completedStepKeys) && entry.completedStepKeys.includes('admin-health'),
    '上次后台发布待复核或缺少完整成功身份');
  if (r.protocol==='admin-release/v2') {
    const reviewed=r.baseline===crossing.baseline;
    requireAdmin([r.sourceId,r.planDigest,r.authorizationDigest,r.executionDigest,r.manifestDigest].every(x=>typeof x==='string' && digest.test(x)) &&
      same(entry.completedStepKeys,fixed) && same(r.actions?.map(a=>a.action),fixed) &&
      r.source?.sourceId===r.sourceId && r.source.tree===r.tree && r.source.manifestDigest===r.manifestDigest &&
      r.source.checks?.length && r.source.checks.every(c=>c.state==='PASS') &&
      r.firstInstall===(r.baseline===null) && (r.firstInstall || reviewed || sha.test(r.baseline)) &&
      validV2Topology(r.topology) && same(r.topology,r.preflight?.topology) &&
      r.preflight.backupReady===true && r.preflight.ledgerClean===true &&
      (r.firstInstall?r.preflight.instanceAbsent===true && r.preflight.residueAbsent===true && r.preflight.previous===null:
        reviewed?same(r.preflight.previous,trust.p.previous):
        r.preflight.previous?.sourceId===r.sourceId && r.preflight.previous.commit===r.baseline) &&
      r.deploymentId && r.deploymentId===r.actions.find(x=>x.action==='admin-deploy').requestId &&
      same(r.deploy,{deploymentId:r.deploymentId,topology:r.topology,exclusiveCreated:r.firstInstall,
        ...(reviewed?{guard:{approvalDigest:trust.approvalDigest,observationDigest:hash(r.handover.observations[1]),
          expected:trust.p.previous}}:{}),
        imageId:r.imageId,artifactSha256:r.artifactSha256}) &&
      r.runtime?.service===service && Number.isInteger(r.runtime.status) && r.runtime.status>=200 && r.runtime.status<300 &&
      same(r.health,{...r.runtime,deploymentId:r.deploymentId,imageId:r.imageId,artifactSha256:r.artifactSha256}),
      '独立源成功回执不完整');
  } else if (r.firstInstall === true) {
    requireAdmin(r.baseline === null && r.instanceAbsent === true && r.residueAbsent === true &&
      r.exclusiveCreated === true && typeof r.deploymentId==='string' && r.deploymentId &&
      Number.isInteger(r.healthStatus) && r.healthStatus>=200 && r.healthStatus<300 &&
      same(r.actions?.map(a=>a.action),fixed) && digest.test(r.previewDigest) &&
      r.healthDeploymentId === r.deploymentId && r.actions?.find(a=>a.action==='admin-deploy')?.requestId === r.deploymentId &&
      validTopology(r.preflightTopology,Boolean(r.installationDigest)) && same(r.deployTopology,r.preflightTopology) &&
      (!r.installationDigest || (digest.test(r.installationDigest) && same(r.authorizedTopology,r.preflightTopology))) &&
      same(entry.completedStepKeys,fixed) && r.source?.state==='PASS' &&
      r.source.candidateTree===r.tree && r.source.candidateCommit===r.commit &&
      digest.test(r.authorizationDigest),'正式首装缺少排他创建或健康回执');
  }
  checkImageHistory(history,candidate);
  return entry;
}

function analyze(root,request,history,commit,candidate) {
  requireAdmin(!request.gitBranch || ['origin/master','master'].includes(request.gitBranch),'仅接受 origin/master');
  requireAdmin(!request.gitCommit || request.gitCommit === 'latest' || request.gitCommit === commit,'提交与远端 master 不一致');
  const last = latest(history);
  const baseline = last?.releaseCommit || null;
  const initial = !baseline;
  requireAdmin(candidate.spec.baseline === baseline || (last && candidate.spec.baseline==='last-admin-success'),'声明基线与后台最近成功记录不一致');
  if (initial) requireAdmin(request.adminFirstInstall === true
    ? request.dryRun === false && !candidate.spec.fixture && candidate.spec.firstInstall
    : request.dryRun === true && candidate.spec.fixture,'没有 admin 正式基线，禁止隐式首发');
  else requireAdmin(text(root,'merge-base',baseline,commit) === baseline &&
    text(root,'rev-parse',baseline+'^{tree}') === last.adminReceipt.tree,'后台基线分叉或源码身份不一致');
  // The authorized ancestor classifies ownership only. Initial coverage uses all inputs.
  const comparison = initial ? request.fixtureComparison : baseline;
  requireAdmin(sha.test(comparison) && comparison !== commit && text(root,'merge-base',comparison,commit) === comparison,
    '缺少独立授权的比较提交或候选没有前进');
  const {changedPaths,ignoredPaths} = candidatePaths(root,commit,comparison,pluginFile,candidate);
  return {changedTargets:changedPaths.length ? ['admin'] : [],gitBranch:'origin/master',targetCommit:commit,targetCommitShort:commit.slice(0,12),recommendedTarget:'admin',
    targets:{admin:{target:'admin',baselineCommit:baseline,baselineTag:last?.appTag || '',comparison,
      changed:changedPaths.length>0,changedPaths,ignoredPaths,direction:'forward',
      note:initial?'首次全量核对，无正式基线':'按后台独立基线比较'}}};
}

function admit(root,analysis) {
  const commit = analysis.targetCommit, detail = analysis.targets.admin;
  const data = candidatePaths(root,commit,detail.comparison,pluginFile);
  requireAdmin(data.changedPaths.length,'没有后台运行变更');
  for (const item of data.migrations) requireAdmin(data.changedPaths.includes(item.file),
    '迁移必须属于本次后台变更 ' + item.file);
  const preview = loadReleasePlugin({repositoryRoot:root,candidateCommit:commit,baselineCommit:detail.comparison,
    target:'admin',manifestPath:pluginFile,changedPaths:data.selected,workspaceRoot:os.tmpdir()});
  try {
    const unitIds = preview.units.map(unit=>unit.id);
    if (data.spec.firstInstall && !data.spec.fixture)
      requireAdmin(same([...unitIds].sort(),data.plugin.units.map(u=>u.id).sort()),'正式首装必须覆盖全部 Source 单元');
    requireAdmin(unitIds.length && !preview.documents.some(f=>f!==impactFile),'缺少后台 Source 映射');
    return {spec:data.spec,unitIds,migrations:data.migrations,manifestDigest:data.manifestDigest,
      executionDigest:data.executionDigest,tree:text(root,'rev-parse',commit+'^{tree}')};
  } finally { preview.close(); }
}

function steps(spec,fixture) {
  const keys = [...spec.steps];
  if (spec.rollback !== 'stop') keys.push('admin-rollback');
  return keys.map(key=>({
    key,title:spec.firstInstall && key==='admin-deploy' ? '排他创建后台服务' :
      key==='admin-rollback' && spec.firstInstall ? '仅撤销本次新增后台服务' : titles[key],
    summary:spec.firstInstall && key==='admin-deploy' ? '复核拓扑并排他创建，禁止覆盖' :
      spec.firstInstall && key==='admin-rollback' ? '仅按部署身份撤销本次新增后台' :
      key==='admin-package'?spec.build.maven.join(' ')+' -DskipTests':
      key==='admin-image'?spec.build.dockerfile+' · '+spec.build.context:titles[key],
    validation:key==='admin-health'?spec.runtime.health+' HTTP '+spec.runtime.status:'核对独立后台身份与步骤回执',
    actionType:fixture?'local-check':'admin',executable:true,productionAction:!fixture &&
      ['admin-migrate','admin-deploy','admin-rollback'].includes(key),recoveryOnly:key==='admin-rollback',
    finalCheck:key==='admin-health',status:'pending',logs:[],timeoutSeconds:300
  }));
}

// Only installation-owned files may grant a capability. No host path comes from HTTP or Git.
function authorization(root,env,request,commit) {
  const readOnly = request.adminReadOnlyPreview===true;
  const first = request.adminFirstInstall === true;
  if (env[installation]) requireAdmin(first && !readOnly && request.releaseTarget==='admin' &&
    request.dryRun===false,'受管绑定仅用于正式首装');
  const bound = env[installation]?.();
  const file = bound ? bound.file : readOnly ? env.RELEASE_PUBLISHER_ADMIN_PREVIEW : env.RELEASE_PUBLISHER_ADMIN_AUTHORIZATION;
  if (readOnly) requireAdmin(!env.RELEASE_PUBLISHER_ADMIN_AUTHORIZATION,
    '只读预览禁止同时配置正式执行授权');
  else if (!request.dryRun) requireAdmin(!env.RELEASE_PUBLISHER_ADMIN_PREVIEW,
    '配置只读预览材料时禁止后台正式执行');
  const fixture = request.dryRun === true;
  function external(filename) {
    requireAdmin(typeof filename === 'string' && path.isAbsolute(filename) &&
      fs.existsSync(filename) && fs.lstatSync(filename).isFile(),'缺少独立环境授权或适配器');
    const real = fs.realpathSync(filename);
    for (const base of [root,text(root,'rev-parse','--path-format=absolute','--git-common-dir')]) {
      const relative = path.relative(fs.realpathSync(base),real);
      requireAdmin(relative.startsWith('..'+path.sep) || path.isAbsolute(relative),'禁止应用提供环境授权或适配器');
    }
    return real;
  }
  const material = external(file);
  if (readOnly) {
    const stat = fs.statSync(material);
    requireAdmin(file===material && stat.nlink===1 && (process.platform==='win32' || !(stat.mode & 0o022)),
      '只读材料必须使用独立受保护的规范文件');
  }
  const auth = bound ? bound.auth : JSON.parse(fs.readFileSync(material,'utf8'));
  fields(auth,'protocol mode target candidate comparison tag runtime previous noHistory migrationOwner driver driverSha256' +
    (first?' firstInstall tree image topology':'') + (bound?' expiresAt':''));
  if (first) requireAdmin(auth.firstInstall === true && auth.tree === text(root,'rev-parse',commit+'^{tree}') &&
    auth.image === service+':'+auth.tag && validTopology(auth.topology,Boolean(bound)),'首装授权树、镜像或拓扑不匹配');
  requireAdmin(auth.protocol === (readOnly?'admin-preview/v1':'admin-environment/v1') && auth.target === 'admin' &&
    auth.mode === (readOnly?'read-only':fixture?'fixture':'production') && auth.candidate === commit &&
    sha.test(auth.comparison) && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(auth.tag) &&
    auth.tag !== 'latest' && (!request.appTag || request.appTag === auth.tag),'环境授权的模式、版本或候选不匹配');
  requireAdmin(auth.driver === external(auth.driver) && hash(fs.readFileSync(auth.driver)) === auth.driverSha256,
    '环境适配器摘要不匹配');
  if (auth.previous !== null) {
    fields(auth.previous,'target commit image imageId');
    requireAdmin(auth.previous.target === 'admin' && sha.test(auth.previous.commit) &&
      /^hospital-admin:[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(auth.previous.image) &&
      auth.previous.image !== service+':'+auth.tag && imageId.test(auth.previous.imageId),'禁止跨目标或未知回滚版本');
  }
  return auth;
}

function bind(root,env,request,history,commit,allowReadOnly=false) {
  validateFirstRequest(request,allowReadOnly);
  requireAdmin(request.releaseTarget === 'admin' && typeof request.dryRun === 'boolean' &&
    !request.remoteRehearsal && !request.recoveryTicket && !request.boundary &&
    !Object.hasOwn(request,'fixtureComparison'),'后台请求模式无效');
  const last = latest(history);
  requireAdmin(!history.some(h=>h.releaseTarget==='admin' && h.dryRun!==true &&
    h.adminReceipt?.protocol==='admin-release/v2'),'独立源历史禁止回退旧源');
  const candidate = readCandidate(root,commit), {spec} = candidate;
  if (!last) requireAdmin(!history.some(h=>h.releaseTarget==='admin' && h.dryRun!==true),'已有后台历史，禁止按首次接入处理');
  if (request.adminFirstInstall) requireAdmin(!last && !spec.fixture && spec.firstInstall &&
    spec.baseline === null && spec.database === 'none' && candidate.migrations.length === 0,
    '正式首装必须无历史、无迁移且声明独立首装');
  else if (!last) requireAdmin(request.dryRun && spec.fixture,'无后台成功基线，禁止隐式正式首发');
  if (request.dryRun) requireAdmin(spec.fixture,'应用未声明隔离夹具演练');
  else requireAdmin(!spec.fixture && request.gitCommit === commit,'正式候选必须锁定提交且不得使用夹具声明');
  const auth = authorization(root,env,request,commit);
  requireAdmin(request.appTag===auth.tag,'请使用环境授权的后台版本');
  requireAdmin(same(auth.runtime,spec.runtime),'应用与环境的运行参数不一致');
  if (last) {
    requireAdmin(auth.comparison === last.releaseCommit && same(auth.previous,{
      target:'admin',commit:last.releaseCommit,image:last.imageTag,imageId:last.adminReceipt.imageId
    }),'环境与后台成功基线或回滚身份不一致');
  } else requireAdmin(auth.previous===null,'首次接入不得提供历史镜像');
  requireAdmin(auth.noHistory === !last,'环境必须独立确认后台历史状态');
  requireAdmin(auth.migrationOwner === (candidate.migrations.length?'admin':null),'共享迁移必须指定唯一执行方 admin');
  requireAdmin(!history.some(h=>h.releaseTarget==='admin' && h.dryRun===false && h.appTag===auth.tag),
    '后台版本不可重复使用');
  const analysis = analyze(root,{...request,fixtureComparison:auth.comparison},history,commit,candidate);
  return {analysis,auth};
}

async function invoke(auth,root,input,signal) {
  requireAdmin(hash(fs.readFileSync(auth.driver)) === auth.driverSha256,'环境适配器已变化');
  const environment = Object.fromEntries(['SystemRoot','TEMP','TMP','LANG','TZ']
    .filter(k=>process.env[k]).map(k=>[k,process.env[k]]));
  if (auth.expiresAt && input.action==='admin-deploy')
    requireAdmin(Date.parse(auth.expiresAt)>Date.now(),'首装授权已到期');
  const output = await new Promise((resolve,reject)=>{
    const child = execFile(process.execPath,[auth.driver],{cwd:root,env:environment,signal,
      timeout:300000,maxBuffer:65536,windowsHide:true,encoding:'utf8'},(error,stdout)=>{
      if (error) reject(Error('admin 适配器失败或中断 ' + input.action));
      else resolve(stdout);
    });
    child.stdin.on('error',()=>{});
    child.stdin.end(JSON.stringify(input));
  });
  let response;
  try { response = JSON.parse(output); } catch { throw Error('admin 适配器回执不是有效 JSON'); }
  fields(response,'protocol requestId action target mode commit state evidence');
  for (const name of ['protocol','requestId','action','target','mode','commit'])
    requireAdmin(response[name] === input[name],'步骤回执身份不一致 ' + name);
  requireAdmin(response.state === 'PASS','步骤失败 ' + input.action);
  return response.evidence;
}

async function execute(root,plan,env,options,recheck,readHistory) {
  requireAdmin(!Object.hasOwn(plan,'adminReadOnlyPreview') && !Object.hasOwn(plan,'adminReadOnlyDigest') &&
    plan.executionAllowed!==false,'只读预览禁止执行');
  const data = plan.config.admin, spec = data.spec;
  const logs = [], completedStepKeys = [], fixture = plan.dryRun;
  const auth = authorization(root,env,plan,plan.gitCommit);
  requireAdmin(hash(auth) === data.authorizationDigest,'授权文件已变化');
  const first = plan.adminFirstInstall === true;
  let healthFailed = false;
  const receipt = plan.adminReceipt = {protocol:'admin-release/v1',target:'admin',mode:auth.mode,
    ...(env[installation]?{installationDigest:hash(env[installation]().bytes),authorizedTopology:auth.topology}:{}),
    ...(first?{firstInstall:true,authorizationDigest:data.authorizationDigest,previewDigest:plan.adminPreviewDigest}:{}),
    commit:plan.gitCommit,tree:data.tree,image:plan.imageTag,manifestDigest:data.manifestDigest,
    executionDigest:data.executionDigest,assessmentId:plan.config.releaseImpactAssessment.assessmentId,
    baseline:plan.changeAnalysis.targets.admin.baselineCommit,comparison:auth.comparison,actions:[]};
  function verifyImage() {
    if (!fixture) latest(readHistory(),receipt);
  }
  let writing = false, deployed = false, current;
  const signal = options.signal;
  const result = status => ({status,plan,completedStepKeys,logs,adminReceipt:receipt,recoveryBoundaryEntered:writing && !fixture});
  function progress(step) {
    options.onProgress?.({...result('RUNNING'),currentStepKey:step.key,currentStepTitle:step.title});
  }
  async function run(step) {
    signal?.throwIfAborted();
    current = step;
    step.status = 'running';
    const start = Date.now();
    progress(step);
    const action = step.key;
    const input = {protocol:'admin-action/v1',requestId:crypto.randomUUID(),action,target:'admin',mode:auth.mode,
      commit:plan.gitCommit,tree:data.tree,image:plan.imageTag,runtime:spec.runtime,previous:auth.previous,
      build:spec.build,packageArgs:[...spec.build.maven,'-DskipTests'],jarSha256:receipt.jarSha256,
      imageId:receipt.imageId,migrations:data.migrations,database:spec.database};
    if (first) {
      input.firstInstall = true;
      input.topology = auth.topology;
      if (action === 'admin-health') input.deploymentId = receipt.deploymentId;
    }
    if (action === 'admin-source') {
      const {executePluginCandidate}=require('./releasePluginCandidate');
      const output = await executePluginCandidate(root,{phase:'release-source',commit:plan.gitCommit,
        target:'admin',manifestPath:pluginFile,baseline:auth.comparison,environment:env,signal});
      requireAdmin(output.protocol === 'release-candidate-validation/v1' && output.prefixState === 'PREFIX_PASS' &&
        output.state === 'PASS' && output.target === 'admin' && output.candidateCommit === plan.gitCommit &&
        output.candidateTree === data.tree && output.manifestDigest === data.manifestDigest &&
        !output.pending.length && same(output.checks.map(c=>c.id),data.unitIds),'Source 回执缺失或漂移');
      receipt.source = output;
    } else {
      if (first) {
        recheck();
        requireAdmin(!text(root,'diff','--name-only','HEAD') &&
          (!receipt.jarSha256 || hash(fs.readFileSync(regular(root,spec.build.jar))) === receipt.jarSha256),
          '首装源码或制品漂移');
      }
      if (action === 'admin-migrate' || action === 'admin-deploy') {
        if (!first) recheck();
        verifyImage();
        writing = true;
        progress(step);
      }
      if (action === 'admin-rollback') {
        requireAdmin(deployed && spec.rollback !== 'stop','回滚未获授权');
        input.image = auth.previous?.image || plan.imageTag;
        input.imageId = auth.previous?.imageId || receipt.imageId;
        input.removeNew = spec.firstInstall;
        input.deploymentId = receipt.deploymentId;
        input.migrations = [];
      }
      const evidence = await invoke(auth,root,input,signal);
      if (first) signal?.throwIfAborted();
      switch (action) {
        case 'admin-package': {
          fields(evidence,'jarSha256');
          const jar = fs.readFileSync(regular(root,spec.build.jar));
          requireAdmin(jar.length > 0 && evidence.jarSha256 === hash(jar),'JAR 摘要不匹配');
          receipt.jarSha256 = evidence.jarSha256;
          break;
        }
        case 'admin-image':
          fields(evidence,'image imageId jarSha256');
          requireAdmin(evidence.image === plan.imageTag && typeof evidence.imageId==='string' && imageId.test(evidence.imageId) &&
            evidence.jarSha256 === receipt.jarSha256 && hash(fs.readFileSync(regular(root,spec.build.jar))) === receipt.jarSha256,
            '后台镜像或产物身份不匹配');
          receipt.imageId = evidence.imageId;
          verifyImage();
          break;
        case 'admin-preflight':
          fields(evidence,'service previous backupReady ledgerClean'+(first?' instanceAbsent residueAbsent topology':''));
          if (first) {
            requireAdmin(evidence.instanceAbsent === true && evidence.residueAbsent === true &&
              same(evidence.topology,auth.topology),'首装存在实例、残留或拓扑不符');
            receipt.preflightTopology = evidence.topology;
            receipt.instanceAbsent = receipt.residueAbsent = true;
          }
          requireAdmin(evidence.service === service && same(evidence.previous,auth.previous) &&
            evidence.backupReady === true && evidence.ledgerClean === true,'预部署、备份或迁移账本核对失败');
          break;
        case 'admin-migrate':
          fields(evidence,'exclusive applied');
          requireAdmin(evidence.exclusive === true && same(evidence.applied,data.migrations),'迁移互斥或逐项回执不完整');
          receipt.applied = data.migrations;
          break;
        case 'admin-deploy':
          fields(evidence,'service imageId deploymentId'+(first?' exclusiveCreated topology':''));
          if (first) {
            requireAdmin(evidence.exclusiveCreated === true && same(evidence.topology,auth.topology),
              '首装未证明排他创建或部署拓扑不符');
            receipt.deployTopology = evidence.topology;
            receipt.exclusiveCreated = true;
          }
          requireAdmin(evidence.deploymentId===input.requestId,'缺少本次部署身份');
          receipt.deploymentId = input.requestId;
          requireAdmin(evidence.service === service && evidence.imageId === receipt.imageId,'部署身份不匹配');
          deployed = true;
          break;
        case 'admin-health':
        case 'admin-rollback':
          if (action==='admin-rollback' && spec.firstInstall) {
            requireAdmin(same(evidence,{service,imageId:receipt.imageId,deploymentId:receipt.deploymentId,absent:true}),
              '新增后台未确认撤销');
            receipt.removedNew = true;
            break;
          }
          if (first) {
            const {status} = evidence;
            requireAdmin(Number.isInteger(status) && same(evidence,{service,imageId:input.imageId,
              deploymentId:receipt.deploymentId,port:spec.runtime.port,path:spec.runtime.health,status}),
              '首装健康回执身份不符，人工复核');
            receipt.healthDeploymentId = evidence.deploymentId;
            receipt.healthStatus = status;
            healthFailed = status >= 400 && status <= 599;
            requireAdmin(status === spec.runtime.status,'首装健康验证未通过');
            receipt.healthy = true;
            break;
          }
          fields(evidence,'service imageId port path status');
          requireAdmin(same(evidence,{service,imageId:input.imageId,port:spec.runtime.port,
            path:spec.runtime.health,status:spec.runtime.status}),'服务身份或健康验证失败');
          if (action === 'admin-health') receipt.healthy = true;
          else receipt.restored = auth.previous;
          break;
        default: throw Error('未知后台动作');
      }
    }
    step.durationMs = Date.now()-start;
    step.status = 'done';
    step.logs.push(action + ' 完成 · ' + auth.mode);
    logs.push(...step.logs);
    completedStepKeys.push(action);
    receipt.actions.push({action,requestId:input.requestId});
    progress(step);
  }
  try {
    requireAdmin(text(root,'rev-parse','HEAD') === plan.gitCommit &&
      !text(root,'status','--porcelain','--untracked-files=all') && !fs.existsSync(path.join(root,spec.build.jar)),
      '后台执行必须使用干净候选工作树');
    for (const step of plan.steps.filter(s=>!s.recoveryOnly)) await run(step);
    verifyImage();
    return result(fixture?'DRY_RUN':'EXECUTED');
  } catch (error) {
    function recordFailure(reason) {
      if (current) {
        current.status = 'failed';
        current.logs.push(reason.message);
        receipt.failure = current.key;
      }
      logs.push(reason.message);
    }
    recordFailure(error);
    if ((!first || healthFailed) && !signal?.aborted && deployed && current?.key === 'admin-health' && spec.rollback !== 'stop') {
      try {
        await run(plan.steps.find(step=>step.key==='admin-rollback'));
        return result('ROLLED_BACK');
      } catch (failure) { recordFailure(failure); }
    }
    return result(writing && !fixture ? 'RECOVERY_REQUIRED' : signal?.aborted ? 'CANCELLED' : 'ERROR');
  }
}

function checkMigrations(migrations,history,mode) {
  if (!migrations.length) return;
  const seen = new Set();
  for (const entry of history) {
    if ((mode === 'fixture') !== (entry.dryRun === true)) continue;
    for (const item of entry.adminReceipt?.applied || []) {
      seen.add(item.file);
      seen.add(item.sha256);
    }
    for (const step of entry.stepSummary || []) {
      if (step.key !== 'apply-database-migrations') continue;
      for (const match of (step.logs || []).join('\n').matchAll(/^database_migration_applied=(\S+) sha256=([a-f0-9]{64})\r?$/gm)) {
        seen.add(match[1]);
        seen.add(match[2]);
      }
    }
  }
  for (const item of migrations) requireAdmin(!seen.has(item.file) && !seen.has(item.sha256),'共享迁移已有回执 ' + item.file);
}

module.exports = {fields,same,requireAdmin,validTopology,validV2Topology,invoke,installEnvironment,assertInstallCaller,validateFirstRequest,checkMigrations,fixed,service,latest,bind,admit,steps,execute,candidatePaths,classify};
