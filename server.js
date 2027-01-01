const trustFile=process.env.RELEASE_PUBLISHER_ADMIN_TRUST_FILE;
const trustPin=process.env.RELEASE_PUBLISHER_ADMIN_TRUST_SHA256;
delete process.env.RELEASE_PUBLISHER_ADMIN_TRUST_FILE;
delete process.env.RELEASE_PUBLISHER_ADMIN_TRUST_SHA256;
const independentFile=process.env.RELEASE_PUBLISHER_ADMIN_V2_FILE;
const independentPin=process.env.RELEASE_PUBLISHER_ADMIN_V2_SHA256;
delete process.env.RELEASE_PUBLISHER_ADMIN_V2_FILE;
delete process.env.RELEASE_PUBLISHER_ADMIN_V2_SHA256;
// Consume the runner pin before Git, diagnostics or any target can inherit it.
const installPin = process.env.RELEASE_PUBLISHER_ADMIN_INSTALL_PIN;
delete process.env.RELEASE_PUBLISHER_ADMIN_INSTALL_PIN;
const http = require('http');
const fs = require('fs');
const path = require('path');
const {VERSION:pluginApiVersion,CONTEXT_VERSION:pluginContextVersion,CAPABILITIES:pluginCapabilities} = require('./src/releasePlugin');
const {createOutcomeReader}=require('./src/releaseOutcomeStatus');
const {
  DEFAULT_REMOTE_COMPOSE_DIR,
  DEFAULT_FORUM_REMOTE_COMPOSE_DIR,
  defaultProjectRoot,
  readConfig,
  readReleaseConfig,
  createPlan,
  executePlan,
  reserveAdminFirst,
  diagnoseHistoryEntry,
  updateHistoryDiagnostics,
  appendReleaseHistory,
  buildHistoryEntry,
  readReleaseHistory,
  readReleaseHistoryPage,
  deleteReleaseHistoryEntry,
  clearReleaseHistory,
  listGitBranches,
  listGitCommits,
  refreshGitRefs,
  proposeNextTag,
  validateReleaseTarget,
  resolveSshTargetDetails,
  resolveDockerContextDetails,
  resolveReleaseDockerServerDetails,
  resolveReleaseTargetDockerServerName,
  resolveReleaseTargetSshTarget,
  resolveDockerCommandTarget,
  readRemoteComposeImageTag,
  analyzeReleaseChanges,
  assertReleaseTargetChanged
} = require('./src/releasePublisherCore');
const {
  isActiveJobStatus,
  publisherActivity,
  selectPersistedJobs
} = require('./src/releaseJobStore');
const {
  capturePublisherRuntimeVersion,
  getPublisherVersionStatus,
  assertPublisherActionVersion,
  shouldAutoRestartPublisher
} = require('./src/publisherVersion');
const {
  createReleaseWorktree,
  removeReleaseWorktree
} = require('./src/releaseWorktree');

const recovery=require('./src/gameRecovery');
const {recoveryContext,recoveryDiff}=require('./src/releasePublisherCore');
let recoveryProgress='';
const projectRoot = defaultProjectRoot();
const publisherRepositoryRoot = __dirname;
const runtime=require('./src/protectedRuntime');
const protectedMode=runtime.protectedRoot(__dirname);
const readOutcomeStatus=createOutcomeReader(publisherRepositoryRoot);
const publisherRuntimeVersion = capturePublisherRuntimeVersion(publisherRepositoryRoot);
const publicRoot = path.join(__dirname, 'public');
const port = Number(process.env.RELEASE_PUBLISHER_PORT || 8787);
const bindAddress = process.env.RELEASE_PUBLISHER_HOST || '127.0.0.1';
const jobs = new Map();
const {projectJob,stepByKey,createPreviewStore}=require('./src/releaseConsoleView');
const previewStore=createPreviewStore();
let consoleViewRevision=0;
const jobControllers = new Map();
const pendingDiagnoses = new Set();
const {buildReleaseDiagnostics, displayDiagnostics, loadProtectedDiagnosticConfig} = require('./src/releaseDiagnostics');
if (!Object.keys(process.env).some(key => key.startsWith('RELEASE_PUBLISHER_JEV_'))) {
  Object.assign(process.env, loadProtectedDiagnosticConfig(__dirname));
}
const jobStorePath = path.resolve(process.env.RELEASE_PUBLISHER_JOBS_FILE || path.join(__dirname, '.release-jobs.json'));
const {installationOperationLock, acquireOperationLock, assertNoPublisherUpdate} = require('./src/publisherOperationLock');
const publisherOperationLock = installationOperationLock(publisherRepositoryRoot);
const adminRelease = require('./src/adminRelease');
function boundInstallEnvironment() {
  if (installPin===undefined) return null;
  const serviceDir = path.dirname(publisherOperationLock);
  const expected = path.join(serviceDir,'releases',publisherRuntimeVersion.commit.slice(0,12));
  if (port!==8787 || path.relative(expected,__dirname) || path.relative(expected,fs.realpathSync(__dirname)) ||
      require('./src/changeValidationGit').text(__dirname,'rev-parse','--abbrev-ref','HEAD')!=='HEAD')
    throw Error('正式首装绑定仅限受管 8787 分离版本');
  return adminRelease.installEnvironment(process.env,serviceDir,installPin);
}
if(protectedMode){
  const service=path.dirname(publisherOperationLock);
  if(port!==8787 || bindAddress!=='192.168.20.218' || projectRoot!==String.raw`C:\workspace\hospital-backend` ||
    __dirname!==path.join(service,'releases',publisherRuntimeVersion.commit.slice(0,12)) ||
    installPin!==undefined || ['ADMIN_PREVIEW','ADMIN_AUTHORIZATION','HISTORY_FILE','JOBS_FILE'].some(k=>process.env['RELEASE_PUBLISHER_'+k]!==undefined) ||
    Boolean(fs.lstatSync(path.join(service,'admin-v2-8787.json'),{throwIfNoEntry:false}))!==(independentFile!==undefined))
    throw Error('受保护运行身份或旧授权环境冲突，请核查 RELEASE_PUBLISHER_ADMIN_AUTHORIZATION');
}
const installEnv = boundInstallEnvironment();
const independentAdmin=require('./src/adminSourceV2');
function boundIndependentEnvironment(){
  const values=[independentFile,independentPin,trustFile,trustPin];
  if(values.every(value=>value===undefined))return null;
  const serviceDir=path.dirname(publisherOperationLock);
  const expected=path.join(serviceDir,'releases',publisherRuntimeVersion.commit.slice(0,12));
  if(installEnv || !values.every(Boolean) || port!==8787 || path.relative(expected,__dirname) ||
     path.relative(expected,fs.realpathSync(__dirname)) || process.env.RELEASE_PUBLISHER_HISTORY_FILE!==undefined ||
     process.env.RELEASE_PUBLISHER_ADMIN_PREVIEW!==undefined || process.env.RELEASE_PUBLISHER_ADMIN_AUTHORIZATION!==undefined ||
     require('./src/changeValidationGit').text(__dirname,'rev-parse','--abbrev-ref','HEAD')!=='HEAD')
    throw Error('独立后台仅允许受管 8787 分离版本与独占绑定');
  try{return independentAdmin.bind(process.env,...values,serviceDir);}
  catch{throw Error('独立后台绑定、授权或信任文件无效');}
}
const independentEnv=boundIndependentEnvironment();
const executionApproval=protectedMode?runtime.approval(path.dirname(publisherOperationLock),publisherRuntimeVersion.commit):null;
if(protectedMode && independentEnv)runtime.current(__dirname);
function requireExecution(body){
  if(!protectedMode)return;
  if(!executionApproval)throw Object.assign(Error('仅允许计划，缺少独立执行审批'),{statusCode:403});
  executionApproval(body.planDigest);
}
function independentRequest(body){
  return independentAdmin.selected(body,independentEnv || process.env);
}
function requestEnvironment(body) {
  if(independentRequest(body))return independentEnv;
  return installEnv && body.releaseTarget==='admin' && body.adminFirstInstall===true ? installEnv : process.env;
}
let adminJobStoreUncertain = false;
let persistJobsTimer = null;
let publisherRestartTimer = null;
let publisherRestartPending = false;
const publisherVersionCheckIntervalMs = positiveInteger(
  process.env.RELEASE_PUBLISHER_VERSION_CHECK_INTERVAL_MS,
  10000
);

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

const server = http.createServer(async (req, res) => {
  try {
    const requestUrl = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
    const pathname = requestUrl.pathname;
    if (pathname === '/' && req.method === 'GET') {
      return sendFile(res, path.join(publicRoot, 'index.html'));
    }
    if (pathname.startsWith('/static/') && req.method === 'GET') {
      const filePath = path.resolve(publicRoot, pathname.replace('/static/', ''));
      if (!filePath.startsWith(publicRoot + path.sep)) {
        return sendJson(res, 403, {message: '路径越界'});
      }
      return sendFile(res, filePath);
    }
    if (pathname === '/api/version' && req.method === 'GET') {
      return sendJson(res, 200, {...getPublisherVersionStatus(
        publisherRepositoryRoot,
        publisherRuntimeVersion
      ), ...(protectedMode?{protectedRuntime:1,adminBinding:executionApproval?'execute':independentEnv?'plan':'none'}:{}), releasePlugin:{apiVersion:pluginApiVersion,contextVersion:pluginContextVersion,capabilities:pluginCapabilities},publisherUpdateProtocol: 1});
    }
    if (pathname === '/api/config' && req.method === 'GET') {
      const releaseTarget = validateReleaseTarget(requestUrl.searchParams.get('releaseTarget') || 'game');
      const config = readReleaseConfig(projectRoot, releaseTarget);
      if (releaseTarget === 'admin') return sendJson(res,200,adminConfig(config));
      const dockerServerName = resolveReleaseTargetDockerServerName(releaseTarget, config.serverName, process.env);
      const remoteSshTarget = resolveReleaseTargetSshTarget(releaseTarget, dockerServerName, process.env);
      const dockerContextResolution = resolveDockerContextDetails(dockerServerName, process.env);
      const ideaDockerServerResolution = resolveReleaseDockerServerDetails(dockerServerName, process.env);
      return sendJson(res, 200, {
        ...config,
        dockerServerName,
        suggestedTag: proposeNextTag(config.appTag),
        remoteSshTarget,
        remoteComposeDir: releaseTarget === 'forum'
          ? DEFAULT_FORUM_REMOTE_COMPOSE_DIR
          : DEFAULT_REMOTE_COMPOSE_DIR,
        sshResolution: resolveSshTargetDetails(remoteSshTarget, process.env),
        dockerContextResolution,
        ideaDockerServerResolution,
        dockerCommandTarget: resolveDockerCommandTarget(dockerServerName, dockerContextResolution, ideaDockerServerResolution),
        executionEnabled: true,
        remoteRehearsalAvailable: Boolean(
          process.env.RELEASE_PUBLISHER_REHEARSAL_GATEWAY_STATIC_CONFIG
          && fs.existsSync(path.resolve(process.env.RELEASE_PUBLISHER_REHEARSAL_GATEWAY_STATIC_CONFIG))
        )
      });
    }
    if (pathname === '/api/remote-tag' && req.method === 'GET') {
      const releaseTarget = validateReleaseTarget(requestUrl.searchParams.get('releaseTarget') || 'game');
      if (requestUrl.searchParams.has('remoteSshTarget') || requestUrl.searchParams.has('remoteComposeDir')) {
        throw new Error('远端镜像查询目标由发布器配置固定管理');
      }
      const config = readReleaseConfig(projectRoot, releaseTarget);
      if (releaseTarget === 'admin') {
        const last = adminConfig(config);
        return sendJson(res,200,{releaseTarget,resolved:false,appTag:last.appTag,suggestedTag:last.suggestedTag,
          note:'后台不读取游戏编排，部署身份以后台回执为准'});
      }
      const dockerServerName = resolveReleaseTargetDockerServerName(releaseTarget, config.serverName, process.env);
      const remoteSshTarget = resolveReleaseTargetSshTarget(releaseTarget, dockerServerName, process.env);
      const remoteComposeDir = releaseTarget === 'forum'
        ? DEFAULT_FORUM_REMOTE_COMPOSE_DIR
        : DEFAULT_REMOTE_COMPOSE_DIR;
      const serverResolution = resolveReleaseDockerServerDetails(dockerServerName, process.env);
      const target = serverResolution && serverResolution.resolved
        ? {
            name: serverResolution.name || remoteSshTarget,
            host: serverResolution.host,
            user: serverResolution.username,
            port: serverResolution.port,
            keyPath: serverResolution.keyPath
          }
        : remoteSshTarget;
      const remote = readRemoteComposeImageTag(target, remoteComposeDir, config.imageName, process.env);
      return sendJson(res, 200, {
        ...remote,
        suggestedTag: remote.resolved ? proposeNextTag(remote.appTag) : proposeNextTag(config.appTag),
        localAppTag: config.appTag,
        releaseTarget,
        remoteComposeDir,
        remoteSshTarget
      });
    }
    if (pathname === '/api/history' && req.method === 'GET') {
      const history = readReleaseHistoryPage(projectRoot, {
        page: requestUrl.searchParams.get('page') || 1,
        limit: requestUrl.searchParams.get('limit') || 10
      });
      return sendJson(res, 200, {...history, items:history.items.map(item =>
        ({...item, diagnostics:displayDiagnostics(item)}))});
    }
    if (pathname === '/api/release-status' && req.method === 'GET') {
      const result=await readOutcomeStatus(readReleaseHistory(projectRoot,100),publisherActivity(jobs.values(),jobControllers.size+Number(Boolean(recoveryProgress))));
      const activity=publisherActivity(jobs.values(),jobControllers.size+Number(Boolean(recoveryProgress)));
      try {
        result.recovery=recovery.standaloneStatus(readReleaseHistory(projectRoot,Number.MAX_SAFE_INTEGER));
      } catch { result.recovery=null; }
      result.activity={busy:Boolean(activity.busy),jobId:activity.job?.id||null};
      return sendJson(res,200,result);
    }
    if (pathname.startsWith('/api/history/') && pathname.endsWith('/diagnose') && req.method === 'POST') {
      if (hasActivePublisherJobs() || jobControllers.size || pendingDiagnoses.size) {
        return sendJson(res, 409, {message: '请等待当前执行或诊断结束。'});
      }
      const id = decodeURIComponent(pathname.slice('/api/history/'.length, -'/diagnose'.length));
      pendingDiagnoses.add(id);
      try {
        return sendJson(res, 200, await diagnoseHistoryEntry(projectRoot, id));
      } finally {
        pendingDiagnoses.delete(id);
      }
    }
    if (pathname === '/api/history' && req.method === 'DELETE') {
      return sendJson(res, 200, clearReleaseHistory(projectRoot));
    }
    if (pathname.startsWith('/api/history/') && req.method === 'DELETE') {
      const id = decodeURIComponent(pathname.slice('/api/history/'.length));
      return sendJson(res, 200, deleteReleaseHistoryEntry(projectRoot, id));
    }
    if (pathname === '/api/git/branches' && req.method === 'GET') {
      return sendJson(res, 200, listGitBranches(projectRoot, process.env));
    }
    if (pathname === '/api/git/commits' && req.method === 'GET') {
      return sendJson(res, 200, listGitCommits(
        projectRoot,
        requestUrl.searchParams.get('branch') || 'origin/master',
        requestUrl.searchParams.get('limit') || 60
      ));
    }
    if (pathname === '/api/git/refresh' && req.method === 'POST') {
      return sendJson(res, 200, refreshGitRefs(projectRoot, process.env));
    }
    if(pathname==='/api/recovery'&&req.method==='POST'){
      const {op,subject}=await readBody(req);
      if(!['diff','status','inspect','preview','review','decide'].includes(op)||req.headers['x-recovery']!=='v1'
         ||req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)return sendJson(res,403,{message:'恢复请求无效'});
      assertPublisherActionReady();
      try{
        if(op==='diff')return sendJson(res,200,recoveryDiff(projectRoot));
        if(op==='status'){
          const h=recovery.standalone.uniquePending(readReleaseHistory(projectRoot,Number.MAX_SAFE_INTEGER));
          return sendJson(res,200,{...recovery.state(h),progress:recoveryProgress});
        }
        const lease=acquireOperationLock(publisherOperationLock,'job');
        try{
          recoveryProgress='核对现场与签章';
          const refresh=()=>recoveryContext(projectRoot);
          const {h,candidate}=refresh();
          const result=await recovery.action(projectRoot,h,candidate,op,subject,value=>{recoveryProgress=value;},refresh);
          return sendJson(res,200,result);
        }finally{recoveryProgress='';lease.release();}
      }catch(error){return sendJson(res,409,{message:recovery.safe(error)});}
    }
    if (pathname === '/api/changes' && req.method === 'POST') {
      const body = await readBody(req);
      assertPublisherActionReady();
      if(protectedMode && independentRequest(body))throw Error('独立后台仅接受本机计划入口');
      return sendJson(res, 200, analyzeReleaseChanges(projectRoot, body, requestEnvironment(body)));
    }
    if (pathname === '/api/plan' && req.method === 'POST') {
      const body = await readBody(req);
      if(independentRequest(body) && protectedMode){runtime.localPlan(req);assertReadOnlyIdle();}
      if (Object.hasOwn(body,'adminReadOnlyPreview')) {
        assertPublisherActionReady({readOnly:true});
        if (requestUrl.search) throw Error('后台只读预览只提供完整响应');
        assertReadOnlyIdle();
        const preview = createPlan(projectRoot,body,process.env);
        assertReadOnlyIdle();
        return sendJson(res,200,preview);
      }
      assertPublisherActionReady();
      const plan=createPlan(projectRoot,prepareReleaseRequest(body,false),requestEnvironment(body));
      if(requestUrl.searchParams.get('view')==='summary')return sendJson(res,200,previewStore.put(plan));
      if(requestUrl.searchParams.has('view'))throw new Error('无效的计划查看范围');
      return sendJson(res,200,plan);
    }
    if(pathname.startsWith('/api/previews/')&&req.method==='GET'){
      const match=pathname.match(/^\/api\/previews\/([^/]+)\/steps\/([^/]+)$/);
      if(!match)return sendJson(res,404,{message:'预览步骤不存在'});
      return sendJson(res,200,previewStore.step(decodeURIComponent(match[1]),decodeURIComponent(match[2])));
    }
    if (pathname === '/api/execute' && req.method === 'POST') {
      const body = await readBody(req);
      assertPublisherActionReady();
      if(independentRequest(body)){
        if(req.url!=='/api/execute')throw Error('独立后台仅接受完整执行入口');
        requireExecution(body);
        independentAdmin.caller(req,body,independentEnv);
      }
      if (installEnv && body.adminFirstInstall===true) {
        if (req.url!=='/api/execute') throw Error('受管首装必须使用完整执行入口');
        adminRelease.assertInstallCaller(req,body,installEnv);
      }
      const view=requestUrl.searchParams.get('view');if(view&&view!=='summary')throw new Error('无效的执行查看范围');
      const job = createExecutionJob(prepareReleaseRequest(body, true));
      return sendJson(res, 202,view==='summary'?projectJob(job,{revision:++consoleViewRevision}):job);
    }
    if (pathname === '/api/jobs/active' && req.method === 'GET') {
      const activity=publisherActivity(jobs.values(),jobControllers.size+Number(Boolean(recoveryProgress)));
      if(requestUrl.searchParams.get('view')==='summary'&&activity.job)activity.job=projectJob(activity.job,{revision:++consoleViewRevision});
      return sendJson(res,200,activity);
    }
    if (pathname.startsWith('/api/jobs/') && req.method === 'GET') {
      const id = decodeURIComponent(pathname.slice('/api/jobs/'.length));
      const job = jobs.get(id);
      if (!job) {
        return sendJson(res, 404, {message: '执行任务不存在或已过期'});
      }
      const view=requestUrl.searchParams.get('view');
      if(view==='step-log'||view==='job-log'){
        const lines=view==='step-log'?stepByKey(job.plan,requestUrl.searchParams.get('step')).logs:job.logs;
        res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Content-Disposition':'attachment; filename="release.log"','Cache-Control':'no-store'});
        return res.end((lines||[]).join('\n'));
      }
      if(view)return sendJson(res,200,projectJob(job,{view,stepKey:requestUrl.searchParams.get('step')||'',
        includeLogs:requestUrl.searchParams.get('includeLogs')==='1',revision:++consoleViewRevision}));
      return sendJson(res, 200, job);
    }
    if (pathname.startsWith('/api/jobs/') && req.method === 'DELETE') {
      const id = decodeURIComponent(pathname.slice('/api/jobs/'.length));
      const job = cancelExecutionJob(id);
      if (!job) {
        return sendJson(res, 404, {message: '执行任务不存在或已结束'});
      }
      return sendJson(res, 200, job);
    }
    return sendJson(res, 404, {message: 'Not found'});
  } catch (error) {
    return sendJson(res, error.statusCode || 400, {
      message: error.message,
      code: error.code || undefined
    });
  }
});

loadStoredJobs();
const publisherVersionTimer = setInterval(
  checkPublisherRepositoryVersion,
  publisherVersionCheckIntervalMs
);
publisherVersionTimer.unref();

server.on('error', error => {
  if (error.code === 'EADDRINUSE') {
    console.error(`RHospital Release Console cannot start: ${bindAddress}:${port} is already in use.`);
    console.error(`Run scripts\\status-windows-service.ps1 to find the active service or process.`);
    process.exit(1);
  }
  throw error;
});

server.listen(port, bindAddress, () => {
  const address = server.address();
  const listeningPort = address && typeof address === 'object' ? address.port : port;
  console.log(`RHospital Release Console is running at http://${bindAddress}:${listeningPort}`);
  console.log(`Publisher version: ${publisherRuntimeVersion.version}`);
  console.log(`Hospital project root: ${projectRoot}`);
  console.log('Dry run default: true');
});

function sendFile(res, filePath) {
  if (!fs.existsSync(filePath)) {
    return sendJson(res, 404, {message: 'File not found'});
  }
  const ext = path.extname(filePath);
  res.writeHead(200, {'Content-Type': contentTypes[ext] || 'application/octet-stream'});
  fs.createReadStream(filePath).pipe(res);
}

function currentPublisherVersionStatus() {
  return getPublisherVersionStatus(publisherRepositoryRoot, publisherRuntimeVersion);
}

function hasActivePublisherJobs() {
  return Boolean(recoveryProgress) || jobControllers.size > 0 || [...jobs.values()].some(job => isActiveJobStatus(job.status));
}

function assertPublisherActionReady({readOnly=false}={}) {
  assertNoPublisherUpdate(publisherOperationLock);
  if(protectedMode)runtime.assertIdle(runtime.current(__dirname).file);
  if (publisherRestartPending) {
    const error = new Error('发布器正在等待受控重启，发布计划和执行已锁定，请稍后重试。');
    error.code = 'PUBLISHER_RESTART_PENDING';
    error.statusCode = 409;
    throw error;
  }
  const versionStatus = currentPublisherVersionStatus();
  if (!readOnly) schedulePublisherRestart(versionStatus);
  return assertPublisherActionVersion(versionStatus);
}

function checkPublisherRepositoryVersion() {
  try {
    assertNoPublisherUpdate(publisherOperationLock);
    schedulePublisherRestart(currentPublisherVersionStatus());
  } catch (error) {
    if (error.code === 'PUBLISHER_UPDATE_PENDING') return;
    console.error(`Publisher version monitor failed: ${error.message}`);
  }
}

function schedulePublisherRestart(versionStatus) {
  if (publisherRestartPending
      || publisherRestartTimer
      || !shouldAutoRestartPublisher(versionStatus, hasActivePublisherJobs())) {
    return false;
  }
  publisherRestartPending = true;
  publisherRestartTimer = setTimeout(() => {
    publisherRestartTimer = null;
    let latestVersionStatus;
    try {
      latestVersionStatus = currentPublisherVersionStatus();
    } catch (error) {
      publisherRestartPending = false;
      console.error(`Publisher restart check failed: ${error.message}`);
      return;
    }
    if (!shouldAutoRestartPublisher(latestVersionStatus, hasActivePublisherJobs())) {
      publisherRestartPending = false;
      return;
    }
    console.log(`Publisher repository changed from ${publisherRuntimeVersion.shortCommit} to ${latestVersionStatus.repository.shortCommit}; restarting idle process.`);
    server.close(() => process.exit(75));
    const forceExitTimer = setTimeout(() => process.exit(75), 5000);
    forceExitTimer.unref();
  }, 250);
  publisherRestartTimer.unref();
  return true;
}

function positiveInteger(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function sendJson(res, status, payload) {
  res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8'});
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => {
      data += chunk;
      if (data.length > 1024 * 1024) {
        reject(new Error('请求体过大'));
      }
    });
    req.on('end', () => {
      if (!data) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(data));
      } catch (error) {
        reject(new Error('JSON 格式无效'));
      }
    });
    req.on('error', reject);
  });
}

function adminConfig(config) {
  const history = readReleaseHistory(projectRoot,Number.MAX_SAFE_INTEGER);
  const trust=independentAdmin.trustFor(independentEnv);
  const last = trust?.active && !require('./src/adminHandover').preserved(history) ? independentAdmin.prior(history,trust.p.sourceId,trust) : adminRelease.latest(history,null,trust);
  if(independentEnv)return {releaseTarget:'admin',adminProtocol:independentAdmin.protocol,
    appTag:last?.appTag||'',lastAdminCommit:last?.releaseCommit||'',adminAuthorizationConfigured:!protectedMode || Boolean(executionApproval)};
  const appTag = last?.appTag || '';
  return {...config,appTag,imageTag:last?.imageTag || '',suggestedTag:proposeNextTag(appTag),
    lastAdminCommit:last?.releaseCommit || '',adminAuthorizationConfigured:Boolean(process.env.RELEASE_PUBLISHER_ADMIN_AUTHORIZATION)};
}

function assertFirstJobsClear() {
  const stored = fs.existsSync(jobStorePath) ? JSON.parse(fs.readFileSync(jobStorePath,'utf8')) : [];
  if (adminJobStoreUncertain || !Array.isArray(stored) || stored.length ||
      [...jobs.values()].some(j=>j.releaseTarget==='admin' &&
        ['RUNNING','CANCELLING','RECOVERING','INTERRUPTED','RECOVERY_REQUIRED'].includes(j.status)))
    throw Error('存在未决任务或任务记录不完整，禁止首装');
}

function assertReadOnlyIdle() {
  if (hasActivePublisherJobs() || fs.lstatSync(publisherOperationLock,{throwIfNoEntry:false}))
    throw Error('发布器任务或更新锁占用，禁止只读预览');
  assertFirstJobsClear();
}

function prepareReleaseRequest(body, enforceChangedTarget) {
  if(independentRequest(body)){
    assertFirstJobsClear();
    if(enforceChangedTarget)createPlan(projectRoot,body,independentEnv,'request');
    return body;
  }
  require('./src/adminRelease').validateFirstRequest(body);
  if (body.releaseTarget==='admin' && body.dryRun!==true && process.env.RELEASE_PUBLISHER_ADMIN_PREVIEW)
    throw Error('当前后台仅允许独立只读预览');
  if (body.adminFirstInstall) {
    assertFirstJobsClear();
    if (enforceChangedTarget && !installEnv && !process.env.RELEASE_PUBLISHER_ADMIN_AUTHORIZATION)
      throw Error('缺少独立的后台正式执行授权');
    if (enforceChangedTarget && (typeof body.adminPreviewDigest!=='string' ||
        !/^[a-f0-9]{64}$/.test(body.adminPreviewDigest))) throw Error('需要正式首装预览摘要');
    if (!enforceChangedTarget && Object.hasOwn(body,'adminPreviewDigest')) throw Error('请重新请求首装预览');
    return body;
  }
  if (body.releaseTarget === 'admin' && enforceChangedTarget) {
    if (!/^[0-9a-f]{40}$/.test(body.gitCommit)) throw Error('后台执行必须锁定预览的完整提交');
    createPlan(projectRoot,body,process.env);
    return body;
  }
  if (enforceChangedTarget && body.releaseTarget !== 'forum' && body.dryRun === false
      && !/^[0-9a-f]{40}$/.test(body.gitCommit)) throw Error('正式执行请在提交列表选择预览中的完整 master 提交');
  const analysis = analyzeReleaseChanges(projectRoot, body, requestEnvironment(body));
  if(enforceChangedTarget && analysis.gameSource && body.gameSourceDigest!==analysis.gameSourceDigest)
    throw Error('请提交游戏分支计划中的 gameSourceDigest');
  if (enforceChangedTarget && body.releaseTarget === 'forum' && body.releaseChangedOnly !== false) {
    assertReleaseTargetChanged(analysis, body.releaseTarget || 'game', body.forumImageMode || 'build');
  }
  return {
    ...body,
    gitBranch: analysis.gitBranch,
    gitCommit: analysis.targetCommit,
    changeAnalysis: analysis
  };
}

function createExecutionJob(body) {
  if (hasActivePublisherJobs() || jobControllers.size > 0) {
    const error = new Error('已有发布任务正在执行或清理，请等待任务结束后再执行。');
    error.code = 'PUBLISHER_JOB_ACTIVE';
    error.statusCode = 409;
    throw error;
  }
  const lease = acquireOperationLock(publisherOperationLock, 'job');
  let id;
  try {
  id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  let reservation;
  if (body.adminFirstInstall) {
    assertFirstJobsClear();
    reservation = reserveAdminFirst(projectRoot,body,requestEnvironment(body),id,()=>{
      const owner = JSON.parse(fs.readFileSync(path.join(publisherOperationLock,'owner.json'),'utf8'));
      if (owner.token!==lease.owner.token || owner.kind!=='job' || owner.pid!==process.pid)
        throw Error('后台任务锁归属漂移');
    });
  }
  const createdAt = new Date().toISOString();
  const controller = new AbortController();
  const job = {
    id,
    createdAt,
    updatedAt: createdAt,
    status: 'RUNNING',
    plan: null,
    releaseTarget:body.releaseTarget || 'game',
    ...(body.changeAnalysis?.gameSource?{gameSource:body.changeAnalysis.gameSource,gameSourceDigest:body.gameSourceDigest}:{}),
    ...(reservation?{adminFirstInstall:true}:{}),
    logs: ['任务已创建，等待执行输出'],
    completedStepKeys: []
  };
  jobs.set(id, job);
  jobControllers.set(id, controller);
  persistJobs();
  pruneJobs();
  void runExecutionJobInIsolatedWorktree(job, body, controller, createdAt, lease, reservation).catch(error => {
    console.error(`Publisher job finalization failed; inspect operation ownership: ${error.message}`);
  });
  return job;
  } catch (error) {
    if (id) { jobs.delete(id); jobControllers.delete(id); }
    lease.release();
    throw error;
  }
}

async function runExecutionJobInIsolatedWorktree(job, body, controller, createdAt, lease, reservation) {
  let checkout;
  let sourceRoot=projectRoot;
  let executionRoot = '';
  let sourceSetupLog = '';
  try {
    if(Object.hasOwn(body,'adminProtocol')){
      independentRequest(body);
      requireExecution(body);
      checkout=require('./src/releaseWorktree').isolatedGit;
      sourceRoot=independentAdmin.source(independentEnv);
      createPlan(sourceRoot,body,independentEnv,'request');
    }
    executionRoot = await createReleaseWorktree(
      sourceRoot,
      publisherRepositoryRoot,
      job.id,
      body.gitCommit,checkout
    );
    sourceSetupLog = `隔离发布工作树已创建: ${executionRoot}`;
    Object.assign(job, {
      sourceProjectRoot: sourceRoot,
      executionProjectRoot: executionRoot,
      logs: (job.logs || []).concat(sourceSetupLog),
      updatedAt: new Date().toISOString()
    });
    persistJobs();

    if (controller.signal?.aborted) {
      job.status = 'CANCELLED';
      job.logs.push('隔离工作树准备期间已取消，未启动计划');
      job.updatedAt = new Date().toISOString();
      return;
    }
    const result = await executePlan(executionRoot, body, checkout || body.adminFirstInstall ? requestEnvironment(body) : process.env, {
      jobId:job.id,publisherRoot:publisherRepositoryRoot,sourceProjectRoot:sourceRoot,
      checkOwner(){
        if(checkout)requireExecution(body);
        const owner=JSON.parse(fs.readFileSync(path.join(publisherOperationLock,'owner.json'),'utf8'));
        if(owner.token!==lease.owner.token || owner.kind!=='job' || owner.pid!==process.pid)throw Error('后台任务锁漂移');
      },
      adminReservation:reservation,
      signal: controller.signal,
      onProgress(progress) {
        if (isTerminalJobStatus(job.status)) {
          return;
        }
        Object.assign(job, {
          ...progress,
          id: job.id,
          createdAt,
          sourceProjectRoot: sourceRoot,
          executionProjectRoot: executionRoot,
          logs: [sourceSetupLog].concat(progress.logs || []),
          updatedAt: new Date().toISOString()
        });
        schedulePersistJobs();
      }
    });
    Object.assign(job, {
      ...result,
      id: job.id,
      createdAt,
      sourceProjectRoot: sourceRoot,
      executionProjectRoot: executionRoot,
      logs: [sourceSetupLog].concat(result.logs || []),
      updatedAt: new Date().toISOString()
    });
  } catch (error) {
    Object.assign(job, {
      id: job.id,
      createdAt,
      updatedAt: new Date().toISOString(),
      status: reservation ? 'RECOVERY_REQUIRED' : 'ERROR',
      logs: (job.logs || []).concat(`ERROR: ${error.message}`)
    });
  } finally {
    try {
    if (executionRoot) {
      try {
        if(checkout)await removeReleaseWorktree(sourceRoot, publisherRepositoryRoot, job.id,checkout);
        else await removeReleaseWorktree(projectRoot, publisherRepositoryRoot, job.id);
        job.logs = (job.logs || []).concat('隔离发布工作树已清理');
        job.executionProjectRoot = '';
      } catch (cleanupError) {
        job.logs = (job.logs || []).concat(`WARNING: ${cleanupError.message}`);
        const semantic = job.diagnostics?.semantic;
        job.diagnostics = buildReleaseDiagnostics(job);
        if (semantic) job.diagnostics.semantic = semantic;
        if (job.historyEntryId) {
          try { updateHistoryDiagnostics(projectRoot, job.historyEntryId, job.diagnostics); }
          catch { job.diagnostics.persistenceWarning = '清理警告的诊断保存失败，请保留当前任务日志。'; }
        }
      }
    }
    if (!job.diagnostics) job.diagnostics = buildReleaseDiagnostics(job);
    } finally {
      jobControllers.delete(job.id);
      try { persistJobs(); } finally { lease.release(); }
    }
  }
}

function cancelExecutionJob(id) {
  const job = jobs.get(id);
  const controller = jobControllers.get(id);
  if (!job || job.status !== 'RUNNING' || !controller) {
    return null;
  }
  controller.abort();
  Object.assign(job, {
    status: 'CANCELLING',
    updatedAt: new Date().toISOString(),
    logs: (job.logs || []).concat('取消请求已发送，等待当前命令停止')
  });
  persistJobs();
  return job;
}

function pruneJobs() {
  const entries = Array.from(jobs.entries());
  if (entries.length <= 20) {
    return;
  }
  for (const [id] of entries.slice(0, entries.length - 20)) {
    jobs.delete(id);
  }
  persistJobs();
}

function isTerminalJobStatus(status) {
  return ['DRY_RUN', 'EXECUTED', 'ERROR', 'CANCELLED', 'INTERRUPTED', 'ROLLED_BACK', 'RECOVERY_REQUIRED'].includes(status);
}

function persistJobs() {
  if (persistJobsTimer) {
    clearTimeout(persistJobsTimer);
    persistJobsTimer = null;
  }
  const entries = selectPersistedJobs(jobs.values(), 50);
  fs.writeFileSync(jobStorePath, `${JSON.stringify(entries, null, 2)}\n`, 'utf8');
}

function schedulePersistJobs() {
  if (persistJobsTimer) {
    return;
  }
  persistJobsTimer = setTimeout(() => {
    persistJobsTimer = null;
    persistJobs();
  }, 250);
}

function loadStoredJobs() {
  if (!fs.existsSync(jobStorePath)) {
    return;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(jobStorePath, 'utf8'));
    if (!Array.isArray(parsed)) throw Error('任务记录格式异常');
    for (const item of parsed) {
      if ((item.releaseTarget==='admin' || item.plan?.releaseTarget==='admin') &&
          (!item.plan || isActiveJobStatus(item.status) || ['RECOVERY_REQUIRED','INTERRUPTED'].includes(item.status)))
        adminJobStoreUncertain = true;
      if (!isActiveJobStatus(item.status)) {
        continue;
      }
      const job = markInterruptedJob(item, '服务重启时发现任务未结束');
      jobs.set(job.id, job);
      appendInterruptedJobHistory(job);
    }
    persistJobs();
  } catch (error) {
    adminJobStoreUncertain = true;
    console.error(`Job store load failed: ${error.message}`);
  }
}

function interruptRunningJobs(reason) {
  for (const [id, job] of jobs.entries()) {
    if (job.status === 'RUNNING' || job.status === 'CANCELLING') {
      const controller = jobControllers.get(id);
      if (controller) {
        controller.abort();
      }
      const interrupted = markInterruptedJob(job, reason);
      jobs.set(id, interrupted);
      appendInterruptedJobHistory(interrupted);
    }
  }
  persistJobs();
}

function appendInterruptedJobHistory(job) {
  if (!job || !job.plan) {
    return;
  }
  const entry = buildHistoryEntry(
    job.status === 'RECOVERY_REQUIRED' ? 'RECOVERY_REQUIRED' : 'INTERRUPTED',
    job.plan,
    job.logs || [],
    job.completedStepKeys || []
  );
  appendReleaseHistory(projectRoot, entry, process.env);
}

function markInterruptedJob(job, reason) {
  const recoveryRequired = job.cutoverCommitted === true || job.recoveryBoundaryEntered === true;
  const forumRecovery = job.plan && job.plan.releaseTarget === 'forum' && job.recoveryBoundaryEntered === true;
  const declared = job.plan?.releaseTarget === 'game' && job.plan.config?.execution?.results;
  const terminalStatus = declared ? (recoveryRequired ? declared.afterWrite : declared.interrupt)
    : recoveryRequired ? 'RECOVERY_REQUIRED' : 'INTERRUPTED';
  const message = recoveryRequired
    ? forumRecovery
      ? `RECOVERY_REQUIRED: ${reason}；论坛生产 Compose 修改已经开始，保留现场并按备份与回滚入口复核`
      : `RECOVERY_REQUIRED: ${reason}；已进入生产写入边界，按资材停止并保留现场`
    : `INTERRUPTED: ${reason}`;
  const logs = (job.logs || []).concat(message);
  const plan = job.plan && job.currentStepKey
      ? markJobPlanStep(job.plan, job.currentStepKey, recoveryRequired ? 'failed' : 'interrupted', message)
    : job.plan;
  return {
    ...job,
    status: terminalStatus,
    updatedAt: new Date().toISOString(),
    logs,
    plan
  };
}

function markJobPlanStep(plan, stepKey, status, line) {
  return {
    ...plan,
    steps: (plan.steps || []).map(step => step.key === stepKey
      ? {...step, status, logs: (step.logs || []).concat(line)}
      : step)
  };
}

process.on('SIGINT', () => {
  interruptRunningJobs('服务被手动停止');
  process.exit(130);
});

process.on('SIGTERM', () => {
  interruptRunningJobs('服务进程收到停止信号');
  process.exit(143);
});
