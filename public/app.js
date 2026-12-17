(function () {
  const bootStartedAt = performance.now();
  const status = document.getElementById('status');
  const releaseTarget = document.getElementById('release-target');
  const forumImageModeField = document.getElementById('forum-image-mode-field');
  const forumImageMode = document.getElementById('forum-image-mode');
  const appTag = document.getElementById('app-tag');
  const gitBranchField = document.getElementById('git-branch-field');
  const gitCommitField = document.getElementById('git-commit-field');
  const gitBranch = document.getElementById('git-branch');
  const gitCommit = document.getElementById('git-commit');
  const gitRefresh = document.getElementById('git-refresh');
  const adminRehearsal = document.getElementById('admin-rehearsal');
  const dryRun = document.getElementById('dry-run');
  const remoteRehearsal = document.getElementById('remote-rehearsal');
  const remoteRehearsalNote = document.getElementById('remote-rehearsal-note');
  const includeStack = document.getElementById('include-stack');
  const deployToggleLabel = document.getElementById('deploy-toggle-label');
  const cancelBtn = document.getElementById('cancel-btn');
  const pipeline = document.getElementById('pipeline');
  const steps = document.getElementById('steps');
  const logs = document.getElementById('logs');
  const history = document.getElementById('history');
  const outcomePanel=document.getElementById('release-outcome');
  let outcomeData=null;
  let outcomeRequestId=0;
  setInterval(()=>{if(outcomeData){window.ReleaseStatusView.render(outcomePanel,outcomeData);linkSupplementalHistory();}},30000);

  async function loadReleaseStatus() {
    const requestId=++outcomeRequestId;
    document.getElementById('latest-failure')?.remove();
    if(releaseTarget.value!=='game') {
      outcomeData=null;
      if (releaseTarget.value==='admin') {
        outcomePanel.textContent='后台独立交付，未读取游戏部署状态。';
        return;
      }
      outcomePanel.textContent='当前为论坛计划；此处游戏部署与补验收状态未加载。';return;
    }
    try {
      const data=await requestJson('/api/release-status');
      if(requestId!==outcomeRequestId)return;
      if(activeJobId)data.activity={busy:true,jobId:activeJobId};
      if(data.recovery?.state==='RECOVERED' && recoveryBlocked && !activeJobId){
        recoveryBlocked=false;
        ++reviewRevision;
        recoveryPanel.hidden=true;
        document.getElementById('flow-title').textContent='发布预览';
        fields.changeAnalysis.textContent='待核对游戏资材';
        showExecutionFeedback('已恢复，请刷新页面核对游戏资材');
        setStatus('独立补验已恢复，等待新计划','success');
      }
      outcomeData=data;window.ReleaseStatusView.render(outcomePanel,data);linkSupplementalHistory();
      const latest=data.latestHistory, failure=latest?.firstFailure;
      if (!displayedJobId && !data.activity?.busy && failure?.hint && data.recovery?.state!=='RECOVERED') {
        document.getElementById('view-overview').insertAdjacentHTML('afterbegin',
          `<section class="release-diagnostic" id="latest-failure" aria-label="最近游戏执行失败">
            <h3>最近游戏执行 · ${escapeHtml(latest.appTag)} · ${escapeHtml(latest.status)}</h3>
            ${failureMarkup(failure, failure.hint)}
          </section>`);
      }
    } catch {
      if(requestId!==outcomeRequestId)return;
      outcomeData=null;outcomePanel.textContent='状态读取失败；当前部署健康和补验收关联未确认。请刷新后复核。';linkSupplementalHistory();
    }
  }

  function linkSupplementalHistory() {
    for(const card of history.querySelectorAll('[data-history-id]')) {
      const open=window.ReleaseStatusView.rememberDetails(card);
      card.querySelector('.supplemental-result')?.remove();
      const receipt=outcomeData?.supplemental?.records?.find(r=>r.historyId===card.dataset.historyId);
      if(receipt){
        const deployment=outcomeData.deployment;
        const unconfirmed=deployment.freshness!=='CURRENT'||Date.now()-Date.parse(deployment.sampledAt)>120000;
        card.insertAdjacentHTML('beforeend',window.ReleaseStatusView.supplemental(unconfirmed&&receipt.applicability==='MATCHED'?{...receipt,applicability:'UNKNOWN'}:receipt));
        window.ReleaseStatusView.restoreDetails(card,open);
      }
    }
  }
  const historyCount = document.getElementById('history-count');
  const historyPrev = document.getElementById('history-prev');
  const historyNext = document.getElementById('history-next');
  const historyClear = document.getElementById('history-clear');
  const executionState = document.getElementById('execution-state');
  const publisherVersionPanel = document.getElementById('publisher-version-panel');
  const publisherRuntimeVersion = document.getElementById('publisher-runtime-version');
  const publisherRepositoryVersion = document.getElementById('publisher-repository-version');
  const publisherVersionStatus = document.getElementById('publisher-version-status');

  const fields = {
    releaseTargetCurrent: document.getElementById('release-target-current'),
    changeAnalysis: document.getElementById('change-analysis'),
    deploymentMode: document.getElementById('deployment-mode'),
    imageHandling: document.getElementById('image-handling'),
    projectRoot: document.getElementById('project-root'),
    runConfig: document.getElementById('run-config'),
    currentImage: document.getElementById('current-image'),
    currentTag: document.getElementById('current-tag'),
    gitBranchCurrent: document.getElementById('git-branch-current'),
    gitCommitCurrent: document.getElementById('git-commit-current'),
    catalogSchemaVersion: document.getElementById('catalog-schema-version'),
    serverName: document.getElementById('server-name'),
    dockerContextSource: document.getElementById('docker-context-source'),
    dockerEndpoint: document.getElementById('docker-endpoint'),
    dockerContextNote: document.getElementById('docker-context-note'),
    ideaDockerServer: document.getElementById('idea-docker-server'),
    ideaDockerSsh: document.getElementById('idea-docker-ssh'),
    ideaDockerKey: document.getElementById('idea-docker-key'),
    dockerCommandTarget: document.getElementById('docker-command-target'),
    sshTarget: document.getElementById('ssh-target'),
    sshTargetSource: document.getElementById('ssh-target-source'),
    sshHostName: document.getElementById('ssh-hostname'),
    sshUser: document.getElementById('ssh-user'),
    sshPort: document.getElementById('ssh-port'),
    sshIdentity: document.getElementById('ssh-identity'),
    sshConfigPath: document.getElementById('ssh-config-path'),
    sshNote: document.getElementById('ssh-note'),
    dockerfile: document.getElementById('dockerfile'),
    volumePath: document.getElementById('volume-path'),
    remoteComposePath: document.getElementById('remote-compose-path'),
    targetImage: document.getElementById('target-image'),
    targetImageFlow: document.getElementById('target-image-flow'),
    productionImageFlow: document.getElementById('production-image-flow')
  };

  let latestConfig = null;
  let configLoadRequestId = 0;
  let preparingConfig = false;
  let planRequestId = 0;
  const recoveryPanel = document.getElementById('recovery-review');
  let recoveryBlocked = false, recoveryRecord = null, reviewRevision = 0, historyRevision = 0;
  let gitBranches = [];
  let gitCommits = [];
  let historyPage = 1;
  let historyPageCount = 1;
  let activeJobTimer = null;
  let activeJobId = '';
  let executionSubmitting = false;
  let previewInputs = '';
  const feedback = document.getElementById('execution-feedback');
  let activeJobCutoverRefreshed = false;
  let appTagEdited = false;
  let activeView='overview', currentPlan=null, displayedJobId='', selectedStepKey='', selectedDetail=null;
  let detailEpoch=0, detailController=null, detailError='', detailRevision=0, jobRevision=0;
  let lastDetailMarkup='', lastStepOptions='', planFlight=null, historyLoaded=false, historyDirty=true;
  const stepSelect=document.getElementById('step-select'), stepPrev=document.getElementById('step-prev'), stepNext=document.getElementById('step-next');
  const aggregateLogs=document.getElementById('aggregate-logs');


  const previewStages = new Map([
    ['/api/config', '读取发布配置'],
    ['/api/git/refresh', '同步远端提交'],
    ['/api/git/branches', '读取分支列表'],
    ['/api/git/commits', '读取提交记录'],
    ['/api/changes', '分析版本变更'],
    ['/api/remote-tag', '查询生产环境的镜像版本'],
    ['/api/plan', '核对发布资材并生成计划']
  ]);
  let previewTimer = null;
  function trackPreview(url) {
    const stage = previewStages.get(url.split('?')[0]);
    if (!stage) return null;
    const panel = document.getElementById('preview-progress');
    const label = document.getElementById('preview-stage');
    const elapsed = document.getElementById('preview-elapsed');
    const start = performance.now();
    const tick = () => {
      elapsed.textContent = '已用 ' + Math.floor((performance.now() - start) / 1000) + ' 秒';
    };
    clearInterval(previewTimer);
    panel.classList.remove('error');
    panel.hidden = false;
    label.textContent = stage;
    tick();
    const timer = previewTimer = setInterval(tick, 1000);
    return failed => {
      // An obsolete response must not stop a newer request's clock.
      if (previewTimer !== timer) return;
      clearInterval(timer);
      previewTimer = null;
      panel.hidden = !failed;
      if (failed) {
        panel.classList.add('error');
        label.textContent = stage + '失败';
        tick();
      }
    };
  }

  async function requestJson(url, options) {
    const finish = trackPreview(url);
    try {
      const result = await fetchJson(url, options);
      finish?.(false);
      return result;
    } catch (error) {
      finish?.(!options?.signal?.aborted);
      throw error;
    }
  }

  async function fetchJson(url, options) {
    const response = await fetch(url, {
      headers: {'Content-Type': 'application/json'},
      ...options
    });
    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.message || `HTTP ${response.status}`);
    }
    return payload;
  }

  function setStatus(message, kind) {
    status.textContent = message || '';
    status.className = `status ${kind || ''}`.trim();
    if(kind==='error'&&!currentPlan&&!activeJobId&&recoveryPanel.hidden){
      showExecutionFeedback(message, true);
      setStaticValue(fields.targetImageFlow,'计划未就绪',true);setStaticValue(fields.targetImage,'计划未就绪',true);
      renderPlanError(message);
    }
  }

  async function loadPublisherVersion() {
    const version = await requestJson('/api/version');
    publisherVersionPanel.className = `publisher-version version-${String(version.status || 'UNKNOWN').toLowerCase()}`;
    publisherRuntimeVersion.textContent = version.runtimeVersion || version.packageVersion || '未知';
    const repository = version.repository || {};
    publisherRepositoryVersion.textContent = `仓库 ${repository.shortCommit || 'unknown'}${repository.dirty ? ' dirty' : ''}`;
    publisherVersionStatus.textContent = version.statusLabel || '版本状态无法确认';
    const runtime = version.runtime || {};
    publisherVersionPanel.title = `运行提交 ${runtime.commit || 'unknown'}\n仓库提交 ${repository.commit || 'unknown'}\n启动时间 ${formatDateTime(runtime.capturedAt)}`;
  }

  function renderPublisherVersionError(error) {
    publisherVersionPanel.className = 'publisher-version version-unknown';
    publisherRuntimeVersion.textContent = '读取失败';
    publisherRepositoryVersion.textContent = '仓库版本未知';
    publisherVersionStatus.textContent = error.message;
  }

  function setStaticValue(field, value, isError = false) {
    field.classList.remove('is-loading', 'is-error');
    if (isError) {
      field.classList.add('is-error');
    }
    if (field.textContent !== value) field.textContent = value;
  }

  function renderPendingImage(config) {
    const tag = appTag.value.trim();
    if (!config?.imageName || config.releaseTarget !== releaseTarget.value ||
        !/^[0-9A-Za-z][0-9A-Za-z._-]{0,63}$/.test(tag)) return false;
    const value = `${config.imageName}:${tag}`;
    setStaticValue(fields.targetImageFlow, value);
    setStaticValue(fields.targetImage, value);
    return true;
  }

  function renderPlanLoading(config = latestConfig) {
    pipeline.inert = false;
    pipeline.replaceChildren();
    if (!renderPendingImage(config)) {
      setStaticValue(fields.targetImageFlow, '—');
      setStaticValue(fields.targetImage, '—');
    }
    pipeline.setAttribute('aria-busy', 'true');
  }

  function renderPlanError(message) {
    pipeline.inert = false;
    pipeline.replaceChildren();
    pipeline.setAttribute('aria-busy', 'false');
    const node = document.createElement('article');
    node.className = 'flow-node failed pipeline-error';
    const mark = document.createElement('div');
    mark.className = 'flow-mark';
    mark.textContent = '!';
    const copy = document.createElement('div');
    copy.className = 'flow-copy';
    const title = document.createElement('h3');
    title.textContent = '发布流程生成失败';
    const detail = document.createElement('p');
    detail.textContent = message || '没有返回具体失败原因';
    const state = document.createElement('span');
    state.textContent = '已停止，尚未执行发布动作';
    copy.append(title, detail, state);
    node.append(mark, copy);
    pipeline.appendChild(node);
  }

  function renderProductionImage(config) {
    if (config.remoteOnlineResolved === true && config.remoteOnlineImage) {
      setStaticValue(fields.productionImageFlow, config.remoteOnlineImage);
      return;
    }
    if (config.remoteOnlineResolved === false) {
      const reason = config.remoteOnlineNote || '生产编排未返回镜像 TAG';
      setStaticValue(fields.productionImageFlow, '读取失败：' + reason, true);
      return;
    }
    setStaticValue(fields.productionImageFlow, '—');
  }

  function payload() {
    return {
      releaseTarget: releaseTarget.value,
      forumImageMode: forumImageMode.value,
      appTag: appTag.value.trim(),
      gitBranch: gitBranch.value,
      gitCommit: gitCommit.value,
      releaseChangedOnly: true,
      dryRun: dryRun.checked,
      remoteRehearsal: remoteRehearsal.checked,
      ...(releaseTarget.value==='admin'?{adminRehearsal:adminRehearsal.checked}:{}),
      includeStackDeploy: includeStack.checked
    };
  }

  function renderExecutionState(config) {
    if (releaseTarget.value === 'admin') {
      executionState.textContent = dryRun.checked ? adminRehearsal.checked ? '后台隔离演练' : '后台只读预览' : '后台正式执行';
      executionState.className = dryRun.checked ? 'state dry-run-state' : 'state execute-state';
      return;
    }
    if (recoveryBlocked && releaseTarget.value === 'game') {
      executionState.textContent = '恢复阻断 · 只读';
      executionState.className = 'state dry-run-state';
      return;
    }
    if (dryRun.checked) {
      executionState.textContent = remoteRehearsal.checked ? 'dry run · 远程前置演练' : 'dry run 模式';
      executionState.className = 'state dry-run-state';
      return;
    }
    executionState.textContent = '正式执行模式';
    executionState.className = 'state execute-state';
  }

  function renderConfig(config) {
    latestConfig = config;
    releaseTarget.value = config.releaseTarget || releaseTarget.value || 'game';
    const isForum = releaseTarget.value === 'forum';
    const isAdmin = releaseTarget.value === 'admin';
    forumImageMode.value = config.forumImageMode || forumImageMode.value || 'build';
    forumImageModeField.hidden = !isForum;
    const reuseForumImage = isForum && forumImageMode.value === 'reuse';
    gitBranch.disabled = reuseForumImage;
    gitCommit.disabled = reuseForumImage;
    gitRefresh.disabled = reuseForumImage;
    gitBranchField.hidden = reuseForumImage;
    gitCommitField.hidden = reuseForumImage;
    fields.releaseTargetCurrent.textContent = config.releaseTargetLabel || (isForum ? '论坛' : '游戏');
    fields.deploymentMode.textContent = config.deploymentMode === 'compose' ? 'Docker Compose 容器替换' : 'Docker Swarm start-first';
    fields.imageHandling.textContent = isForum
      ? config.forumImageModeLabel || (reuseForumImage ? '复用生产已有镜像' : '构建并上传新镜像')
      : '构建并上传新镜像';
    fields.projectRoot.textContent = config.projectRoot || '';
    fields.runConfig.textContent = config.runConfigPath || '不修改 IDEA 发布配置';
    fields.currentImage.textContent = config.imageTag || '';
    fields.currentTag.textContent = config.appTag || '按远程镜像计算';
    renderProductionImage(config);
    fields.gitBranchCurrent.textContent = reuseForumImage ? '复用镜像，无需选择' : gitBranch.value || '未选择';
    fields.gitCommitCurrent.textContent = reuseForumImage ? '复用镜像，无需选择' : commitLabel(gitCommit.value);
    fields.catalogSchemaVersion.textContent = isForum
      ? '论坛发布不适用'
      : config.catalogSchemaVersion ? `v${config.catalogSchemaVersion}，来自目标提交` : '等待计划解析';
    fields.serverName.textContent = config.dockerServerName || config.dockerContext || config.serverName || '';
    fields.sshTarget.textContent = config.remoteSshTarget || config.serverName || '';
    renderDockerContextResolution(config.dockerContextResolution);
    renderIdeaDockerServer(config.ideaDockerServerResolution, config.dockerCommandTarget);
    renderSshResolution(config.sshResolution);
    fields.dockerfile.textContent = config.dockerfile || '';
    fields.volumePath.textContent = config.volumeHostPath || '';
    fields.remoteComposePath.textContent = config.remoteComposeDir || '';
    appTag.value = appTag.value || config.suggestedTag || config.appTag || '';
    deployToggleLabel.textContent = isForum
      ? '执行论坛 Compose 发布'
      : '执行游戏 Swarm 热滚';
    if (isAdmin) {
      fields.currentTag.textContent = config.lastAdminCommit ? config.imageTag : '尚无后台正式记录';
      fields.deploymentMode.textContent = '独立服务 hospital-admin';
      fields.catalogSchemaVersion.textContent = '后台独立声明';
      fields.imageHandling.textContent = '后台镜像内含管理静态资源';
      deployToggleLabel.textContent = '完整后台流程';
      outcomePanel.textContent = config.lastAdminCommit
        ? '最近正式后台部署 · ' + config.imageTag + ' · ' + config.lastAdminCommit
        : '尚无后台正式成功基线，禁止正式首发。演练需要应用声明与独立环境授权。';
      setStaticValue(fields.productionImageFlow,config.imageTag ? '后台历史 · ' + config.imageTag : '无后台成功记录');
    }
    renderRemoteRehearsal(config, isForum);
    renderExecutionState(config);
  }

  function renderRemoteRehearsal(config, isForum = releaseTarget.value === 'forum') {
    const admin = releaseTarget.value === 'admin';
    document.getElementById('admin-rehearsal-row').hidden = !admin;
    document.getElementById('remote-rehearsal-row').hidden = admin;
    adminRehearsal.disabled = !admin || !dryRun.checked;
    if (adminRehearsal.disabled) adminRehearsal.checked = false;
    const available = Boolean(config.remoteRehearsalAvailable) && !isForum && !admin;
    if (!available) {
      remoteRehearsal.checked = false;
    }
    remoteRehearsal.disabled = !available || !dryRun.checked;
    remoteRehearsalNote.textContent = admin ? '仅替换后台，不操作游戏和双网关。' : available
      ? '临时根目录创建、删除、恢复对象，并只读检查 Web 路由'
      : isForum
        ? '论坛目标不支持游戏前置演练'
        : '未配置隔离前置演练清单';
  }

  function renderSshResolution(sshResolution) {
    const info = sshResolution || {};
    fields.sshTargetSource.textContent = info.targetSource || '未解析';
    fields.sshHostName.textContent = info.hostName || '未解析';
    fields.sshUser.textContent = info.user || '未解析';
    fields.sshPort.textContent = info.port || '未解析';
    fields.sshIdentity.textContent = Array.isArray(info.identityFiles) && info.identityFiles.length
      ? info.identityFiles.join('\n')
      : '未指定';
    fields.sshConfigPath.textContent = info.sshConfigPath
      ? `${info.sshConfigPath}${info.sshConfigExists ? '' : ' 不存在'}`
      : '未解析';
    fields.sshNote.textContent = info.note || (info.resolved ? '已解析' : '未解析');
  }

  function renderDockerContextResolution(contextResolution) {
    const info = contextResolution || {};
    fields.dockerContextSource.textContent = info.source || '未解析';
    fields.dockerEndpoint.textContent = info.dockerEndpoint || '未解析';
    fields.dockerContextNote.textContent = info.error
      ? `${info.note || '解析失败'}: ${info.error}`
      : info.note || (info.resolved ? '已解析' : '未解析');
  }

  function renderIdeaDockerServer(serverResolution, commandTarget) {
    const info = serverResolution || {};
    fields.ideaDockerServer.textContent = info.resolved ? `${info.name} (${info.note})` : info.note || '未解析';
    fields.ideaDockerSsh.textContent = info.host
      ? `${info.username || '未指定'}@${info.host}:${info.port || '22'}`
      : '未解析';
    fields.ideaDockerKey.textContent = info.keyPath || '未指定';
    fields.dockerCommandTarget.textContent = commandTarget && commandTarget.mode === 'host'
      ? `${commandTarget.source}: ${commandTarget.host}`
      : commandTarget && commandTarget.mode === 'context'
        ? `${commandTarget.source}: ${commandTarget.context || 'default'}`
        : '未解析';
  }

  function renderPlan(plan) {
    const previousSource=displayedJobId||currentPlan?.previewId;
    const nextSource=displayedJobId||plan.previewId;
    currentPlan=plan;
    if(previousSource!==nextSource){invalidateDetail();selectedDetail=null;detailRevision=0;}
    document.getElementById('flow-title').textContent=displayedJobId?'本次执行流程':'发布预览';
    const remoteImageState = latestConfig ? {
      remoteOnlineResolved: latestConfig.remoteOnlineResolved,
      remoteOnlineImage: latestConfig.remoteOnlineImage,
      remoteOnlineNote: latestConfig.remoteOnlineNote
    } : {};
    renderConfig({
      ...plan.config,
      ...(plan.releaseTarget === 'admin' ? {lastAdminCommit:latestConfig?.lastAdminCommit,imageTag:latestConfig?.imageTag} : {}),
      ...remoteImageState,
      remoteRehearsalAvailable: latestConfig?.remoteRehearsalAvailable,
      suggestedTag: latestConfig ? latestConfig.suggestedTag : plan.appTag
    });
    renderChangeAnalysis(plan.changeAnalysis);
    setStaticValue(fields.targetImage, plan.imageTag);
    setStaticValue(fields.targetImageFlow, plan.imageTag);
    const visible=visiblePlanSteps();
    if(!visible.some(step=>step.key===selectedStepKey))selectedStepKey=(visible.find(step=>step.status==='failed'||step.status==='running')||visible[0])?.key||'';
    if(activeView==='overview')renderPipeline(buildPipelinePhases(visible));
    if(activeView==='details'){renderStepOptions();renderSelectedStep();}
  }
  function visiblePlanSteps(){return (currentPlan?.steps||[]).filter(step=>!step.recoveryOnly||step.status!=='pending');}
  function invalidateDetail(){detailEpoch++;detailController?.abort();detailController=null;detailError='';lastDetailMarkup='';}
  function renderStepOptions(){
    const list=visiblePlanSteps(),fingerprint=JSON.stringify(list.map(step=>[step.key,step.title,step.status]));
    if(fingerprint!==lastStepOptions){
      stepSelect.replaceChildren();
      for(const [index,step] of list.entries()){
        const option=document.createElement('option');option.value=step.key;option.textContent=String(index+1).padStart(2,'0')+' · '+step.title+' · '+statusLabel(step.status);stepSelect.appendChild(option);
      }
      if(!list.length){const option=document.createElement('option');option.value='';option.textContent='等待生成发布流程';stepSelect.appendChild(option);}
      lastStepOptions=fingerprint;
    }
    stepSelect.disabled=!list.length;stepSelect.value=selectedStepKey;
    const index=list.findIndex(step=>step.key===selectedStepKey);stepPrev.disabled=index<=0;stepNext.disabled=index<0||index>=list.length-1;
    document.getElementById('detail-context').textContent=displayedJobId?'本次执行 · '+displayedJobId:'预览尚未执行';
  }
  function renderSelectedStep(){
    if(activeView!=='details')return;
    const list=visiblePlanSteps(),index=list.findIndex(step=>step.key===selectedStepKey),step=list[index];
    if(!step){steps.innerHTML='<p class="empty-detail">生成计划后，在这里查看具体步骤。</p>';return;}
    const detail=selectedDetail?.key===step.key?selectedDetail:null;
    const fingerprint=JSON.stringify({key:step.key,title:step.title,summary:step.summary,status:step.status,detail,error:detailError});
    if(fingerprint===lastDetailMarkup){const timer=steps.querySelector('.step-timer');if(timer)timer.textContent=statusWithDuration(step,step.status||'pending');return;}
    const oldLog=steps.querySelector('.step-logs'),oldScroll=oldLog?{top:oldLog.scrollTop,nearBottom:oldLog.scrollTop+oldLog.clientHeight>=oldLog.scrollHeight-8}:null;
    const commandOpen=steps.querySelector('.detail-command')?.open===true;
    const item=document.createElement('article'),state=step.status||'pending';
    item.className=executionClasses(step,'step');
    item.dataset.stepKey=step.key;
    item.innerHTML='<div class="step-title"><div class="step-index">'+String(index+1).padStart(2,'0')+'</div><div><h3>'+escapeHtml(step.title)+'</h3><p>'+escapeHtml(step.summary||'')+'</p></div><div class="step-meta"><span class="step-timer">'+escapeHtml(statusWithDuration(step,state))+'</span><span class="badge '+badgeClass(step)+'">'+actionTypeLabel(step)+'</span></div></div>';
    if(!detail){
      const message=document.createElement('p');message.className='empty-detail';message.textContent=detailError||'正在读取本步骤的检查与日志…';
      if(detailError)message.setAttribute('role','alert');item.appendChild(message);
    }else{
      const validation=document.createElement('div');validation.className='command-block validation-block';
      validation.innerHTML='<span>检查要求</span><pre class="command validation-command"></pre>';validation.querySelector('pre').textContent=detail.validation||'此步骤没有独立校验命令。';item.appendChild(validation);
      const command=document.createElement('details');command.className='detail-command';command.open=commandOpen;
      command.innerHTML='<summary>查看执行命令</summary><pre class="command action-command"></pre>';command.querySelector('pre').textContent=detail.command||'元数据检查，无系统命令。';
      if(detail.validationCommand){const pre=document.createElement('pre');pre.className='command';pre.textContent=detail.validationCommand;command.appendChild(pre);}
      item.appendChild(command);
      const block=document.createElement('div');block.className='command-block step-log-block';
      block.innerHTML='<span>本步日志</span><div class="log-actions"><span></span><a hidden>下载完整本步日志</a></div><ul class="step-logs"></ul>';
      block.querySelector('.log-actions span').textContent=detail.logsTruncated?'显示最近 500 行，共 '+detail.logCount+' 行':(detail.logCount||0)+' 行日志';
      const download=block.querySelector('a');
      if(displayedJobId){download.hidden=false;download.href='/api/jobs/'+encodeURIComponent(displayedJobId)+'?view=step-log&step='+encodeURIComponent(step.key);download.download='release-step.log';}
      const lines=detail.logs?.length?detail.logs:[displayedJobId?'等待执行到此步骤。':'预览尚未执行，没有执行日志。'];
      for(const line of lines){const li=document.createElement('li');li.textContent=deltaText(line);block.querySelector('ul').appendChild(li);}item.appendChild(block);
    }
    steps.replaceChildren(item);lastDetailMarkup=fingerprint;restoreLogScroll(steps.querySelector('.step-logs'),oldScroll);
  }
  function detailSource(){return displayedJobId?'job:'+displayedJobId:currentPlan?.previewId?'preview:'+currentPlan.previewId:'';}
  function detailJobUrl(id){
    return '/api/jobs/'+encodeURIComponent(id)+'?view=step&step='+encodeURIComponent(selectedStepKey)+(aggregateLogs.open?'&includeLogs=1':'');
  }
  function acceptStepDetail(result,epoch,source,key){
    if(activeView!=='details'||epoch!==detailEpoch||source!==detailSource()||key!==selectedStepKey||result.stepDetail?.key!==key)return;
    if(result.viewRevision&&result.viewRevision<detailRevision)return;
    detailRevision=result.viewRevision||detailRevision;selectedDetail=result.stepDetail;detailError='';renderSelectedStep();
    if(aggregateLogs.open&&Array.isArray(result.logs))renderLogs(result.logs);
    document.getElementById('aggregate-log-count').textContent=result.logCount?'('+result.logCount+' 行)':'';
  }
  async function loadSelectedDetail(){
    if(activeView!=='details'||!selectedStepKey||!detailSource())return;
    detailController?.abort();const controller=new AbortController();detailController=controller;
    const epoch=++detailEpoch,source=detailSource(),key=selectedStepKey;
    detailError='';renderSelectedStep();
    const url=displayedJobId?detailJobUrl(displayedJobId):'/api/previews/'+encodeURIComponent(currentPlan.previewId)+'/steps/'+encodeURIComponent(key);
    try{const result=await requestJson(url,{signal:controller.signal});acceptStepDetail(result,epoch,source,key);}
    catch(error){if(controller.signal.aborted||epoch!==detailEpoch||activeView!=='details'||source!==detailSource()||key!==selectedStepKey)return;
      detailError=error.message;selectedDetail=null;renderSelectedStep();}
    finally{if(detailController===controller)detailController=null;}
  }
  function selectStep(key){
    if(!visiblePlanSteps().some(step=>step.key===key))return;
    invalidateDetail();selectedStepKey=key;selectedDetail=null;detailRevision=0;
    renderStepOptions();renderSelectedStep();void loadSelectedDetail();
  }
  function setView(view, focusId){
    if(!['overview','details','history'].includes(view))return;
    activeView=view;
    for(const name of ['overview','details','history']){
      const button=document.getElementById('tab-'+name),active=name===view;
      button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;button.classList.toggle('active',active);
      document.getElementById('view-'+name).hidden=!active;
    }
    if(view!=='details')invalidateDetail();
    if(view==='overview'&&currentPlan)renderPipeline(buildPipelinePhases(visiblePlanSteps()));
    if(view==='details'){renderStepOptions();renderSelectedStep();void loadSelectedDetail();}
    if(view==='history'&&(focusId||!historyLoaded||historyDirty))loadHistory(focusId).catch(error=>setStatus(error.message,'error'));
  }
  function lockExecutionInputs(locked){
    for(const control of document.querySelectorAll('#release-form input,#release-form select,#release-form button')){
      if(control.id==='cancel-btn')continue;
      if(locked){if(control.dataset.executionDisabled===undefined)control.dataset.executionDisabled=control.disabled?'1':'0';control.disabled=true;}
      else if(control.dataset.executionDisabled!==undefined){control.disabled=control.dataset.executionDisabled==='1';delete control.dataset.executionDisabled;}
    }
  }

  function buildPipelinePhases(planSteps) {
    const phaseDefinitions = [
      { key: 'source', title: '准备发布源', members: [
        'git-status-before-update', 'validate-release-input', 'validate-game-static-delivery-prerequisites',
        'game-meelok-readiness', 'validate-game-release-resources',
        'git-fetch', 'git-update', 'capture-release-commit', 'validate-release-impact-checklist',
        'validate-game-sso-source', 'validate-game-source-impact', 'validate-forum-source'
      ] },
      { key: 'build', title: '批量测试与构建', members: [
        'test-game-backend', 'build-image', 'build-game-static-assets', 'validate-game-image',
        'validate-forum-image'
      ] },
      { key: 'delivery', title: '交付镜像与连接校验', members: [
        'resolve-ssh-target', 'game-prd2-migration-readiness', 'read-remote-compose',
        'game-database-preflight', 'validate-game-database-migration-compatibility', 'forum-preflight',
        'validate-existing-forum-image', 'publish-image'
      ] },
      { key: 'static', title: '批量预置前置资源', members: [
        'rehearse-game-static-assets', 'stage-game-static-assets', 'verify-game-static-assets-predeploy'
      ] },
      { key: 'data', title: '数据安全与迁移', members: [
        'backup-game-release', 'apply-database-migrations', 'pre-deploy-checklist',
        'verify-game-standby-candidate', 'backup-forum-release'
      ] },
      { key: 'switch', title: '切换生产版本', members: [
        'update-remote-compose', 'pause-meelok-services', 'deploy-stack', 'deploy-forum-compose'
      ] },
      { key: 'observe', title: '全链路观察', members: [
        'commit-game-cutover', 'final-runtime-check', 'game-prd2-runtime-contract', 'verify-game-static-delivery',
        'verify-relations-release', 'verify-tradepool-release'
      ] },
      { key: 'cleanup', title: '清理游戏发布历史容器', members: [
        'cleanup-game-release-containers'
      ] },
      { key: 'restore', title: '恢复同机服务', members: [
        'restore-meelok-services'
      ] },
      { key: 'standby', title: '备用接管版本验收', members: [
        'accept-game-standby-candidate'
      ] },
      { key: 'disaster-recovery', title: '灾备镜像', members: [
        'sync-game-disaster-recovery-image'
      ] },
      { key: 'recovery', title: '致命故障恢复', members: [
        'game-config-compensation', 'game-rollback-decision', 'game-fatal-rollback-decision', 'game-rollback-command',
        'forum-rollback-command'
      ] }
    ];
    if (planSteps.length && planSteps.every(step=>step.key.startsWith('admin-'))) {
      phaseDefinitions.splice(0,phaseDefinitions.length,
        {key:'source',title:'后台源码',members:['admin-source']},
        {key:'build',title:'后台构建',members:['admin-package','admin-image']},
        {key:'data',title:'后台部署前核对',members:['admin-preflight','admin-migrate']},
        {key:'switch',title:'后台部署与健康',members:['admin-deploy','admin-health']},
        {key:'recovery',title:'后台恢复',members:['admin-rollback']});
    }
    const definitionByStepKey = new Map();
    phaseDefinitions.forEach((definition, definitionIndex) => {
      definition.members.forEach(stepKey => definitionByStepKey.set(stepKey, definitionIndex));
    });
    const definitionIndexes = planSteps.map(step => definitionByStepKey.get(step.key));
    let nextDefinitionIndex;
    for (let index = definitionIndexes.length - 1; index >= 0; index -= 1) {
      if (definitionIndexes[index] !== undefined) {
        nextDefinitionIndex = definitionIndexes[index];
      } else if (nextDefinitionIndex !== undefined) {
        definitionIndexes[index] = nextDefinitionIndex;
      }
    }
    let previousDefinitionIndex;
    for (let index = 0; index < definitionIndexes.length; index += 1) {
      if (definitionIndexes[index] !== undefined) {
        previousDefinitionIndex = definitionIndexes[index];
      } else if (previousDefinitionIndex !== undefined) {
        definitionIndexes[index] = previousDefinitionIndex;
      }
    }
    const segments = [];
    planSteps.forEach((step, index) => {
      const definitionIndex = definitionIndexes[index];
      if (definitionIndex === undefined) {
        segments.push({definition: null, members: [step]});
        return;
      }
      const definition = phaseDefinitions[definitionIndex];
      const current = segments[segments.length - 1];
      if (current && current.definition === definition) {
        current.members.push(step);
      } else {
        segments.push({definition, members: [step]});
      }
    });
    const definitionCounts = new Map();
    return segments.map(segment => {
      if (!segment.definition) {
        return segment.members[0];
      }
      const {definition, members} = segment;
      const occurrence = (definitionCounts.get(definition.key) || 0) + 1;
      definitionCounts.set(definition.key, occurrence);
      const statuses = members.map(step => step.status || 'pending');
      const failed = statuses.find(status => ['failed', 'cancelled', 'interrupted'].includes(status));
      const status = failed || (statuses.includes('running') ? 'running'
        : statuses.every(value => value === 'done' || value === 'dry-run-checked')
          ? (statuses.includes('dry-run-checked') ? 'dry-run-checked' : 'done')
          : 'pending');
      const durationValues = members.map(step => Number(step.durationMs)).filter(Number.isFinite);
      const elapsedValues = members.map(step => Number(step.elapsedMs)).filter(Number.isFinite);
      return {
        key: `phase-${definition.key}${occurrence > 1 ? `-${occurrence}` : ''}`,
        title: definition.key === 'recovery'
          && members.every(step => step.key === 'forum-rollback-command')
          ? '记录论坛恢复入口'
          : definition.title,
        validation: `${members.length} 项检查，点击查看本阶段的检查与日志`,
        status,
        durationMs: durationValues.length === members.length
          ? durationValues.reduce((sum, value) => sum + value, 0)
          : undefined,
        elapsedMs: elapsedValues.reduce((sum, value) => sum + value, 0),
        stepKeys:members.map(step=>step.key),
        finalCheck: definition.key === 'observe'
      };
    });
  }

  function renderChangeAnalysis(analysis) {
    if (!analysis || !analysis.targets) {
      fields.changeAnalysis.textContent = '等待 Git 基线';
      fields.changeAnalysis.title = '';
      return;
    }
    const admin = analysis.targets.admin;
    if (admin) {
      fields.changeAnalysis.textContent = '后台 ' + admin.changedPaths.length + ' 项 · ' + admin.note;
      fields.changeAnalysis.title = admin.changedPaths.join('\n');
      return;
    }
    const game = analysis.targets.game || {};
    const forum = analysis.targets.forum || {};
    const labels = [];
    if (game.changed) {
      labels.push(`游戏 ${game.changedPaths.length}`);
    }
    if (forum.changed) {
      labels.push(`论坛 ${forum.changedPaths.length}`);
    }
    fields.changeAnalysis.textContent = labels.length
      ? labels.join('，')
      : '无运行变更';
    fields.changeAnalysis.title = [
      `目标提交 ${analysis.targetCommitShort || ''}`,
      `游戏: ${game.note || '未判断'}`,
      `论坛: ${forum.note || '未判断'}`
    ].join('\n');
  }

  function restoreLogScroll(list, previousScroll) {
    if (!list || !previousScroll) {
      return;
    }
    const targetTop = previousScroll.nearBottom ? list.scrollHeight : previousScroll.top;
    list.scrollTop = targetTop;
    window.requestAnimationFrame(() => {
      list.scrollTop = previousScroll.nearBottom ? list.scrollHeight : targetTop;
    });
  }

  function renderPipeline(planSteps) {
    pipeline.inert = false;
    if (!window.__releaseConsoleFirstFlowRenderedAt) {
      window.__releaseConsoleFirstFlowRenderedAt = performance.now() - bootStartedAt;
    }
    window.__releaseConsoleLastFlowRenderedAt = performance.now() - bootStartedAt;
    pipeline.innerHTML = '';
    pipeline.setAttribute('aria-busy', 'false');
    const visibleSteps = planSteps.filter(step => !step.recoveryOnly || step.status !== 'pending');
    for (const [index, step] of visibleSteps.entries()) {
      const status = step.status || 'pending';
      const done = status === 'done' || status === 'dry-run-checked';
      const node = document.createElement('article');
      node.className=executionClasses(step,'flow-node');
      node.innerHTML = `
        <div class="flow-mark">${done ? '✓' : String(index + 1).padStart(2, '0')}</div>
        <div class="flow-copy">
          <h3>${escapeHtml(step.title)}</h3>
          <p>${escapeHtml(step.validation || '')}</p>
          <span>${escapeHtml(statusWithDuration(step, status))}</span>
        </div>
      `;
      const open=document.createElement('button');open.type='button';open.className='flow-open';open.textContent='查看检查与日志';
      open.addEventListener('click',()=>{
        const keys=step.stepKeys||[step.key],target=visiblePlanSteps().find(item=>keys.includes(item.key)&&['running','failed'].includes(item.status))||visiblePlanSteps().find(item=>keys.includes(item.key));
        setView('details');if(target)selectStep(target.key);window.scrollTo({top:0,behavior:'auto'});stepSelect.focus();
      });
      node.querySelector('.flow-copy').appendChild(open);
      pipeline.appendChild(node);
    }
  }

  function executionClasses(step,base) {
    const status=step.status||'pending';
    return [base,['done','dry-run-checked'].includes(status)?'checked':'',status==='running'?'running':'',
      ['failed','cancelled','interrupted'].includes(status)?'failed':'',step.finalCheck?(base==='step'?'final-step':'final-node'):''].filter(Boolean).join(' ');
  }

  function statusWithDuration(step, status) {
    const timer = stepTimerLabel(step);
    return `${statusLabel(status)} · ${timer}`;
  }

  function statusLabel(status) {
    if (status === 'done') {
      return '已完成';
    }
    if (status === 'dry-run-checked') {
      return 'dry run 已校验';
    }
    if (status === 'running') {
      return '执行中';
    }
    if (status === 'failed') {
      return '失败';
    }
    if (status === 'cancelled') {
      return '已取消';
    }
    if (status === 'interrupted') {
      return '已中断';
    }
    return '待执行';
  }

  function stepTimerLabel(step) {
    if (Number.isFinite(step.durationMs)) {
      return `用时 ${formatDuration(step.durationMs)}`;
    }
    if (Number.isFinite(step.elapsedMs) && step.elapsedMs > 0) {
      return `已运行 ${formatDuration(step.elapsedMs)}`;
    }
    if (step.startedAt && step.status === 'running') {
      const elapsed = Date.now() - Date.parse(step.startedAt);
      return `已运行 ${formatDuration(elapsed)}`;
    }
    return '计时待开始';
  }

  function formatDuration(value) {
    const ms = Math.max(0, Number(value) || 0);
    if (ms < 1000) {
      return `${ms}ms`;
    }
    const totalSeconds = Math.round(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    if (!minutes) {
      return `${seconds}s`;
    }
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    if (!hours) {
      return `${minutes}m ${seconds}s`;
    }
    return `${hours}h ${remainingMinutes}m ${seconds}s`;
  }

  function actionTypeLabel(step) {
    if (step.finalCheck) {
      return '最终校验';
    }
    const labels = {
      'local-check': '本地校验',
      'local-code': '本地代码',
      build: '构建动作',
      production: '生产动作',
      rehearsal: '远程演练',
      'remote-check': '远端只读校验'
    };
    return labels[step.actionType] || '本地动作';
  }

  function badgeClass(step) {
    if (step.finalCheck || step.actionType === 'remote-check') {
      return 'readonly';
    }
    if (step.productionAction || step.actionType === 'production') {
      return 'warn';
    }
    if (step.actionType === 'rehearsal') {
      return 'warn';
    }
    if (step.actionType === 'build') {
      return 'build';
    }
    return '';
  }

  function deltaText(line) {
    return String(line).replace(/^gateway_static_delta=(.+)$/gm, (raw, json) => {
      try {
        const d = JSON.parse(json);
        const bytes = n => n == null ? '未知' : n.toLocaleString('zh-CN') + ' B';
        return [
          `网关 ${d.gateway} · 校验 ${d.verification} · ${d.durationMs} ms`,
          `候选 ${d.candidates} 项 ${bytes(d.candidateBytes)}，复用 ${d.reused} 项 ${bytes(d.reusedBytes)}`,
          `新增 ${d.added}，内容变化 ${d.changed}，缺失 ${d.lost}，损坏 ${d.corrupt}，冲突 ${d.conflicts}`,
          `需上传 ${d.uploadFiles} 项，压缩前 ${bytes(d.rawBytes)}，压缩后 ${bytes(d.compressedBytes)}`,
          `实传正文 ${bytes(d.uploadedBytes)}，清单 ${bytes(d.manifestBytes)}，查询返回 ${bytes(d.inventoryBytes)}`,
          `节省原文 ${bytes(d.savedBytes)}（${d.savedPercent == null ? '无比例' : d.savedPercent + '%'}）`
        ].join(' ｜ ');
      } catch { return raw; }
    });
  }

  function renderLogs(result) {
    if(activeView!=='details'||!aggregateLogs.open)return;
    logs.innerHTML = '';
    const lines = Array.isArray(result) ? result : result.logs || [];
    for (const line of lines) {
      const item = document.createElement('li');
      item.textContent = deltaText(line);
      logs.appendChild(item);
    }
    logs.scrollTop = logs.scrollHeight;
  }

  function failureMarkup(failure, hint) {
    return `<p><strong>${escapeHtml(hint.text)}</strong></p>
      <p>失败步骤：${escapeHtml(failure.title || failure.stepKey)}</p>
      <p><strong>下一步：</strong>${escapeHtml(hint.action)}</p>`;
  }

  function diagnosticMarkup(diagnostic) {
    if (!diagnostic) return '';
    const semantic = diagnostic.semantic || {};
    const observations = diagnostic.observations || [];
    return `<section class="release-diagnostic">
      <h3>${escapeHtml(diagnostic.title)}</h3>
      ${diagnostic.firstFailure && diagnostic.failureHint
        ? failureMarkup(diagnostic.firstFailure, diagnostic.failureHint)
        : `<p>${escapeHtml(diagnostic.summary)}</p>
          ${diagnostic.firstFailure ? `<p><strong>首次失败：</strong>${escapeHtml(diagnostic.firstFailure.title)}</p>` : ''}
          <p><strong>下一步：</strong>${escapeHtml(diagnostic.nextAction)}</p>`}
      ${diagnostic.rollback?.text ? `<p><strong>回滚依据：</strong>${escapeHtml(diagnostic.rollback.text)}</p>` : ''}
      ${diagnostic.recoveryAction && diagnostic.recoveryAction!==diagnostic.nextAction
        ? `<p><strong>恢复提示：</strong>${escapeHtml(diagnostic.recoveryAction)}</p>` : ''}
      ${diagnostic.scope === 'retained_history' ? '<p class="diagnostic-note">本次依据历史保留片段复核，早期日志可能已截断。</p>' : ''}
      ${diagnostic.hasWarnings && !observations.length ? '<p>汇总日志中存在警告，请展开执行日志查看。</p>' : ''}
      ${observations.length ? `<details><summary>查看 ${observations.length} 项步骤证据</summary><ul>${observations.map(item =>
        `<li>${escapeHtml(item.id)} · ${escapeHtml(item.title)} · ${escapeHtml(statusLabel(item.status))}${item.warning ? ' · 有警告' : ''}${item.errorText ? ' · 有异常文本' : ''}</li>`).join('')}</ul></details>` : ''}
      <details class="semantic-diagnostic"><summary>语义辅助判断（仅供参考）</summary>
        ${semantic.status === 'AVAILABLE' && Array.isArray(semantic.scores) ? `<p>${escapeHtml(semantic.category)}</p><p class="diagnostic-scores">${semantic.scores.map(item => `${escapeHtml(item.label)} ${(item.score * 100).toFixed(1)}%`).join(' · ')}</p>` : ''}
        <p class="diagnostic-note">${escapeHtml(semantic.reason || '辅助诊断状态待确认。')}</p>
      </details>
      ${diagnostic.persistenceWarning ? `<p>${escapeHtml(diagnostic.persistenceWarning)}</p>` : ''}
    </section>`;
  }

  function renderHistory(pageResult) {
    const entries = Array.isArray(pageResult)
      ? pageResult
      : pageResult.items || [];
    const total = Array.isArray(pageResult) ? entries.length : pageResult.total || 0;
    historyPage = Array.isArray(pageResult) ? 1 : pageResult.page || 1;
    historyPageCount = Array.isArray(pageResult) ? 1 : pageResult.pageCount || 1;
    historyCount.textContent = `${total} 条 · ${historyPage}/${historyPageCount}`;
    historyPrev.disabled = historyPage <= 1;
    historyNext.disabled = historyPage >= historyPageCount;
    historyClear.disabled = total === 0;
    history.innerHTML = '';
    if (!entries.length) {
      const empty = document.createElement('div');
      empty.className = 'history-empty';
      empty.textContent = '暂无构造历史。正式执行后会在这里出现记录。';
      history.appendChild(empty);
      return;
    }
    for (const item of entries) {
      const card = document.createElement('article');
      card.className = `history-card ${String(item.status || '').toLowerCase()}`;
      card.dataset.historyId=item.id;
      const codeSource = item.forumImageMode === 'reuse'
        ? '复用已有镜像，不读取源码'
        : item.gitCommit && item.gitCommit !== 'latest'
          ? `${item.gitBranch || '未选择'} @ ${item.gitCommit}`
          : `${item.gitBranch || '未选择'} 最新提交`;
      const actualCommit = item.releaseCommitShort
        ? `${item.releaseCommitShort}${item.releaseCommitSubject ? ` ${item.releaseCommitSubject}` : ''}`
        : '未记录';
      card.innerHTML = `
        <div class="history-top">
          <strong>${escapeHtml(item.imageTag || item.appTag || '未知镜像')}</strong>
          <div>
            <span>${escapeHtml(item.status || 'UNKNOWN')}</span>
            <button type="button" class="history-delete" data-id="${escapeHtml(item.id || '')}">删除</button>
          </div>
        </div>
        <div class="history-grid">
          <div><span>时间</span><b>${escapeHtml(formatDateTime(item.createdAt))}</b></div>
          <div><span>发布目标</span><b>${escapeHtml(item.releaseTargetLabel || (item.releaseTarget === 'forum' ? '论坛' : '游戏'))}</b></div>
          <div><span>镜像处理</span><b>${escapeHtml(item.forumImageModeLabel || '构建并上传新镜像')}</b></div>
          <div><span>选择代码</span><b>${escapeHtml(codeSource)}</b></div>
          <div><span>实际提交</span><b>${escapeHtml(actualCommit)}</b></div>
          <div><span>提交时间</span><b>${escapeHtml(item.releaseCommitDate || '未记录')}</b></div>
          <div><span>Catalog 版本</span><b>${escapeHtml(item.catalogSchemaVersion ? `v${item.catalogSchemaVersion}` : '未记录')}</b></div>
          <div><span>Docker 目标</span><b>${escapeHtml(item.dockerTarget || '未解析')}</b></div>
          <div><span>上传目标</span><b>${escapeHtml(item.imageUploadTarget || item.sshTarget || '未设置')}</b></div>
          <div><span>SSH 目标</span><b>${escapeHtml(item.sshTarget || '未设置')}</b></div>
          <div><span>编排目录</span><b>${escapeHtml(item.remoteComposeDir || '未设置')}</b></div>
          <div><span>节点</span><b>${escapeHtml(`${item.completedStepCount || 0}/${item.stepCount || 0}`)}</b></div>
          <div><span>总耗时</span><b>${escapeHtml(formatDuration(item.totalDurationMs || 0))}</b></div>
          <div><span>最慢步骤</span><b>${escapeHtml(slowestStepLabel(item.slowestStep))}</b></div>
        </div>
      `;
      if (item.releaseTarget === 'admin' && item.adminReceipt) {
        const r = item.adminReceipt, row = document.createElement('p');
        row.style.overflowWrap = 'anywhere';
        row.textContent = [r.mode === 'fixture' ? '隔离演练' : '后台正式记录', '源码树 ' + r.tree,
          '镜像 ID ' + (r.imageId || '未确认'), 'JAR SHA256 ' + (r.jarSha256 || '未确认'),
          r.removedNew ? '已撤销新增后台服务' : r.restored ? '已复核恢复镜像 ' + r.restored.image : '候选健康 ' + (r.healthy ? '已确认' : '未确认')].join(' · ');
        card.appendChild(row);
      }
      for (const step of item.stepSummary || []) {
        if (!['stage-game-static-assets', 'rehearse-game-static-assets'].includes(step.key)) continue;
        for (const match of (step.logs || []).join('\n').matchAll(/^gateway_static_delta=.+$/gm)) {
          const row = document.createElement('p');
          row.textContent = deltaText(match[0]);
          card.appendChild(row);
        }
      }
      card.querySelector('.history-top').insertAdjacentHTML('afterend', diagnosticMarkup(item.diagnostics));
      const diagnoseButton = document.createElement('button');
      diagnoseButton.type = 'button';
      diagnoseButton.className = 'secondary slim';
      diagnoseButton.textContent = '复核发布结果';
      diagnoseButton.addEventListener('click', async () => {
        diagnoseButton.disabled = true;
        diagnoseButton.textContent = '正在复核';
        try {
          await requestJson(`/api/history/${encodeURIComponent(item.id)}/diagnose`, {method: 'POST'});
          await loadHistory();
        } catch (error) {
          setStatus(error.message, 'error');
          diagnoseButton.disabled = false;
          diagnoseButton.textContent = '复核发布结果';
        }
      });
      card.appendChild(diagnoseButton);
      history.appendChild(card);
    }
    for (const button of history.querySelectorAll('.history-delete')) {
      button.addEventListener('click', () => deleteHistory(button.dataset.id));
    }
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function slowestStepLabel(step) {
    if (!step || !step.title) {
      return '暂无';
    }
    return `${step.title} · ${formatDuration(step.durationMs || 0)}`;
  }

  // Only the server can report this block. History is evidence, never a plan input.
  function recoveryError(error, target) {
    return target === 'game' && /^release\/publisher\/game-execution\.json \u2014 现场恢复未完成，禁止自动重试$/.test(error.message);
  }

  function recoveryFacts(record, outcome) {
    const steps = Array.isArray(record.stepSummary) ? record.stepSummary : [];
    const latest = outcome?.latestHistory;
    const failure = steps.find(s => ['failed','cancelled','interrupted'].includes(s.status))
      || record.diagnostics?.firstFailure || (latest?.id === record.id && latest.status === record.status && latest.firstFailure);
    const rows = [
      ['历史 ID', record.id], ['上次状态', record.status], ['镜像 TAG', record.appTag],
      ['发布提交', record.releaseCommit || record.gameExecution?.commit],
      ['失败步骤', [failure?.title, failure?.key || failure?.stepKey].filter(Boolean).join(' · ')]
    ];
    const pending = ['由负责人核对当前部署身份、失败步骤的验收结果和现场恢复结论'];
    function done(key) {
      const step = steps.find(s => s.key === key);
      return step ? step.status === 'done' : Array.isArray(record.completedStepKeys) && record.completedStepKeys.includes(key);
    }
    if (done('commit-game-cutover') || (record.diagnostics?.cutoverCommitted === true &&
        !steps.some(s => s.key === 'commit-game-cutover'))) rows.push(['切换证据', 'commit-game-cutover 已完成']);
    else pending.push('切换完成证据');
    if (done('apply-database-migrations')) {
      const logs = steps.find(s => s.key === 'apply-database-migrations')?.logs;
      const counts = Array.isArray(logs)
        ? [...logs.join('\n').matchAll(/^database_migrations_applied=([1-9]\d*)\r?$/gm)] : [];
      rows.push(['数据库迁移', counts.length === 1 ? '已完成，回执记录 ' + counts[0][1] + ' 个脚本' : '迁移步骤已完成，数量未确认']);
    } else pending.push('迁移适用范围及完成证据');
    if (!failure) pending.push('失败步骤记录');
    if (failure?.key === 'verify-game-static-delivery' || failure?.stepKey === 'verify-game-static-delivery')
      pending.push('双网关静态资源与浏览器验收证据');
    return [...rows, ['尚待复核', pending.join('。') + '。']];
  }

  function discardPreview() {
    invalidatePlanRequest();
    currentPlan = null;
    displayedJobId = '';
    selectedStepKey = '';
    selectedDetail = null;
    invalidateDetail();
    renderStepOptions();
    renderSelectedStep();
    renderChangeAnalysis(null);
    document.getElementById('download-job-log').hidden = true;
    renderLogs(['暂无执行日志。']);
  }

  async function readRecovery() {
    const revision = ++reviewRevision;
    const list = document.getElementById('recovery-facts');
    const note = document.getElementById('recovery-note');
    list.replaceChildren();
    note.textContent = '正在读取最近的正式游戏记录…';
    recoveryRecord = null;
    const current = () => revision === reviewRevision && recoveryBlocked && releaseTarget.value === 'game';
    try {
      // Use the same page size as the history tab, so the link opens the original record.
      for (let page = 1; page <= 10; page++) {
        const data = await requestJson('/api/history?page=' + page + '&limit=10');
        if (!current()) return;
        const item = data.items.find(h => h.releaseTarget === 'game' && h.dryRun !== true);
        if (item) {
          if (item.dryRun !== false || item.status !== 'RECOVERY_REQUIRED' || !item.id) break;
          recoveryRecord = {page, id:item.id};
          for (const [label, value] of recoveryFacts(item, outcomeData)) {
            const dt = document.createElement('dt'), dd = document.createElement('dd');
            dt.textContent = label;
            dd.textContent = value || '未确认';
            list.append(dt, dd);
          }
          note.textContent = '仅展示历史证据。当前部署与补验收状态见下方，需单独核对。';
          return;
        }
        if (!(page < data.pageCount)) break;
      }
      note.textContent = '最近 100 条内未确认对应的正式游戏记录。请在历史中核对，执行仍被阻断。';
    } catch {
      if (current()) note.textContent = '历史读取失败，恢复证据未确认。可只读刷新，执行仍被阻断。';
    }
  }

  function blockRecovery(message) {
    recoveryBlocked = true;
    ++configLoadRequestId;
    preparingConfig = false;
    discardPreview();
    pipeline.replaceChildren();
    pipeline.inert = false;
    pipeline.setAttribute('aria-busy','false');
    document.getElementById('preview-progress').hidden = true;
    document.getElementById('flow-title').textContent = '恢复复核';
    recoveryPanel.hidden = false;
    renderExecutionState();
    fields.changeAnalysis.textContent = '恢复阻断';
    for (const field of [fields.targetImage, fields.targetImageFlow]) setStaticValue(field,'无可执行计划',true);
    showExecutionFeedback('现场恢复未完成，禁止自动重试', true);
    setStatus(message, 'error');
    void readRecovery();
  }

  async function loadConfig(resetTargetValues = false, allowAutomaticTarget = true) {
    ++reviewRevision;
    recoveryPanel.hidden = true;
    document.getElementById('flow-title').textContent = '发布预览';
    void loadReleaseStatus();
    const requestId = ++configLoadRequestId;
    preparingConfig = true;
    discardPreview();
    setStatus('读取配置中', '');
    renderPlanLoading(resetTargetValues ? null : latestConfig);
    renderProductionImage({});
    forumImageMode.disabled = true;
    try {
      if (resetTargetValues) {
        appTag.value = '';
        appTagEdited = false;
      }
      const config = await requestJson(`/api/config?releaseTarget=${encodeURIComponent(releaseTarget.value)}`);
      if (requestId !== configLoadRequestId) return;
      renderConfig(config);
      renderPendingImage(config);
      setStatus('正在读取分支和历史', '');
      const results = await Promise.allSettled([
        loadBranches(),
        activeView==='history'?loadHistory():Promise.resolve()
      ]);
      if (requestId !== configLoadRequestId) return;
      if (results[0].status === 'rejected') throw new Error('提交列表读取失败：' + results[0].reason.message);
      if (results[1].status === 'rejected') setStatus('历史读取失败，请在历史页刷新','error');
      if (recoveryBlocked && releaseTarget.value === 'game') {
        blockRecovery('现场恢复未完成，禁止自动重试');
        return;
      }
      const targetSwitched = await loadChangeAnalysis(allowAutomaticTarget);
      if (requestId !== configLoadRequestId) return;
      if (targetSwitched) {
        return;
      }
      if (releaseTarget.value !== 'admin') await loadRemoteTag(config, requestId);
      if (requestId !== configLoadRequestId) return;
      preparingConfig = false;
      const preview = await plan();
      if (requestId !== configLoadRequestId) return;
      if (preview && currentPlan === preview) setStatus('配置已读取', 'success');
    } catch (error) {
      if (requestId === configLoadRequestId) throw error;
    } finally {
      if (requestId === configLoadRequestId) {
        preparingConfig = false;
        forumImageMode.disabled = releaseTarget.value !== 'forum';
      }
    }
  }

  async function loadChangeAnalysis(allowAutomaticTarget, prefix = '') {
    const requestId = configLoadRequestId, request = payload();
    let analysis;
    try {
      analysis = await requestJson('/api/changes', {method:'POST', body:JSON.stringify(request)});
    } catch (error) {
      if (requestId !== configLoadRequestId) return true;
      if (recoveryError(error, request.releaseTarget)) blockRecovery(prefix + '变化分析受阻，现场恢复未完成');
      else setStatus(prefix + '变化分析失败：' + error.message, 'error');
      return true;
    }
    if (requestId !== configLoadRequestId) return true;
    renderChangeAnalysis(analysis);
    const recommendedTarget = analysis.recommendedTarget;
    if (allowAutomaticTarget && releaseTarget.value !== 'admin'
        && (recommendedTarget === 'game' || recommendedTarget === 'forum')
        && releaseTarget.value !== recommendedTarget) {
      releaseTarget.value = recommendedTarget;
      await loadConfig(true, false);
      return true;
    }
    return false;
  }

  async function refreshPlanForGitSelection(action) {
    const requestId = ++configLoadRequestId;
    preparingConfig = true;
    discardPreview();
    if (recoveryPanel.hidden) renderPlanLoading();
    else showExecutionFeedback('现场恢复未完成，禁止自动重试', true);
    try {
      if (action === 'refresh') {
        await requestJson('/api/git/refresh', {method: 'POST'});
        if (requestId !== configLoadRequestId) return;
        await loadBranches(true);
      } else if (action === 'branch') await loadCommits();
    } catch (error) {
      if (requestId === configLoadRequestId) {
        preparingConfig = false;
        setStatus('提交刷新失败：' + error.message, 'error');
      }
      return;
    }
    if (requestId !== configLoadRequestId) return;
    const prefix = action === 'refresh' ? '提交列表已刷新，' : '';
    if (recoveryBlocked && releaseTarget.value === 'game') {
      blockRecovery(prefix + '现场恢复未完成，禁止自动重试');
      return;
    }
    setStatus(prefix + '正在分析版本变更', '');
    try {
      if (await loadChangeAnalysis(true, prefix) || requestId !== configLoadRequestId) return;
      preparingConfig = false;
      await plan();
    } finally {
      if (requestId === configLoadRequestId) preparingConfig = false;
    }
  }

  async function loadRemoteTag(config, requestId) {
    try {
      return await loadRemoteTagValue(config, requestId);
    } catch (error) {
      if (requestId !== configLoadRequestId) return;
      latestConfig = {
        ...(latestConfig || config),
        remoteOnlineResolved: false,
        remoteOnlineImage: '',
        remoteOnlineNote: error.message
      };
      renderProductionImage(latestConfig);
      throw error;
    }
  }

  async function refreshProductionImageOnly() {
    if (releaseTarget.value === 'admin') return;
    const config = latestConfig || {};
    const params = new URLSearchParams({
      releaseTarget: releaseTarget.value
    });
    const remote = await requestJson(`/api/remote-tag?${params.toString()}`);
    latestConfig = {
      ...config,
      remoteOnlineResolved: remote.resolved,
      remoteOnlineImage: remote.imageTag,
      remoteOnlineNote: remote.note || remote.error || ''
    };
    renderProductionImage(latestConfig);
  }

  async function loadRemoteTagValue(config, requestId) {
    const params = new URLSearchParams({
      releaseTarget: releaseTarget.value
    });
    const remote = await requestJson(`/api/remote-tag?${params.toString()}`);
    if (requestId !== configLoadRequestId) return;
    latestConfig = {
      ...(latestConfig || config),
      remoteOnlineResolved: remote.resolved,
      remoteOnlineImage: remote.imageTag,
      remoteOnlineNote: remote.note || remote.error || ''
    };
    renderProductionImage(latestConfig);
    const reuseForumImage = releaseTarget.value === 'forum' && forumImageMode.value === 'reuse';
    const targetTag = reuseForumImage ? remote.appTag : remote.suggestedTag;
    const canApplySuggestion = targetTag
      && !appTagEdited
      && (!appTag.value
        || appTag.value === config.suggestedTag
        || appTag.value === config.appTag);
    if (canApplySuggestion) {
      appTag.value = targetTag;
      latestConfig = {
        ...latestConfig,
        forumImageMode: forumImageMode.value,
        forumImageModeLabel: reuseForumImage ? '复用生产已有镜像' : '构建并上传新镜像',
        suggestedTag: targetTag,
        remoteOnlineTag: remote.appTag,
        remoteOnlineImage: remote.imageTag
      };
      renderPendingImage(latestConfig);
      setStatus(reuseForumImage
        ? `将复用生产已有镜像 ${remote.imageTag}`
        : `已按远程上线 TAG 建议 ${targetTag}`, 'success');
    }
  }

  async function loadBranches(preserveSelection = false) {
    const requestId = configLoadRequestId;
    const result = await requestJson('/api/git/branches');
    if (requestId !== configLoadRequestId) return;
    gitBranches = result.branches || [];
    const currentValue = preserveSelection && gitBranch.dataset.loaded === 'true' && gitBranch.value
      ? gitBranch.value
      : result.defaultBranch || 'master';
    gitBranch.innerHTML = '';
    for (const branch of gitBranches) {
      const option = document.createElement('option');
      option.value = branch.name;
      option.textContent = `${compactBranchLabel(branch.name)}${branch.current ? ' 当前' : ''}`;
      option.title = branch.name;
      gitBranch.appendChild(option);
    }
    if (!gitBranches.length) {
      const option = document.createElement('option');
      option.value = currentValue;
      option.textContent = currentValue;
      gitBranch.appendChild(option);
    }
    gitBranch.value = gitBranches.some(branch => branch.name === currentValue)
      ? currentValue
      : result.defaultBranch || gitBranch.options[0].value;
    gitBranch.dataset.loaded = 'true';
    await loadCommits();
  }

  async function loadCommits() {
    const requestId = configLoadRequestId;
    const result = await requestJson(`/api/git/commits?branch=${encodeURIComponent(gitBranch.value)}&limit=80`);
    if (requestId !== configLoadRequestId) return;
    gitCommits = result.commits || [];
    const previousValue = gitCommit.value || 'latest';
    gitCommit.innerHTML = '';
    const latestOption = document.createElement('option');
    latestOption.value = 'latest';
    latestOption.textContent = '最新提交';
    gitCommit.appendChild(latestOption);
    for (const commit of gitCommits) {
      const option = document.createElement('option');
      option.value = commit.hash;
      option.textContent = `${commit.shortHash} ${commit.subject}`;
      gitCommit.appendChild(option);
    }
    gitCommit.value = gitCommits.some(commit => commit.hash === previousValue) ? previousValue : 'latest';
    if (latestConfig?.releaseTarget === releaseTarget.value) renderConfig(latestConfig);
  }

  async function refreshCommits() {
    gitRefresh.disabled = true;
    gitRefresh.classList.add('is-loading');
    gitRefresh.setAttribute('aria-busy', 'true');
    setStatus('正在刷新远端提交', '');
    try {
      await refreshPlanForGitSelection('refresh');
    } finally {
      gitRefresh.disabled = Boolean(activeJobId) || (releaseTarget.value === 'forum' && forumImageMode.value === 'reuse');
      gitRefresh.classList.remove('is-loading');
      gitRefresh.removeAttribute('aria-busy');
    }
  }

  async function loadHistory(focusId) {
    const revision = ++historyRevision;
    const result = await requestJson(`/api/history?page=${historyPage}&limit=10`);
    if (revision !== historyRevision) return;
    renderHistory(result);
    if (focusId) {
      const card = Array.from(history.querySelectorAll('[data-history-id]')).find(c => c.dataset.historyId === focusId);
      if (card) { card.tabIndex = -1; card.focus(); card.scrollIntoView({block:'center'}); }
      else setStatus('历史页已变化，请按历史 ID 核对。','error');
    }
    historyLoaded=true;historyDirty=false;
    linkSupplementalHistory();
  }

  function showExecutionFeedback(message, error = false) {
    feedback.textContent = message;
    feedback.classList.toggle('error', error);
  }

  function formalGame(request) {
    return request.releaseTarget === 'game' && request.dryRun === false;
  }

  function checkExecutionPreview(request) {
    if (request.releaseTarget === 'admin') {
      const sha = currentPlan?.gitCommit;
      const valid = currentPlan?.releaseTarget === 'admin' && Boolean(currentPlan.previewId) &&
        previewInputs === JSON.stringify(request) && /^[a-f0-9]{40}$/.test(sha) &&
        currentPlan.changeAnalysis?.targetCommit === sha && currentPlan.dryRun === request.dryRun &&
        currentPlan.adminRehearsal === request.adminRehearsal &&
        (request.gitCommit === 'latest' || request.gitCommit === sha);
      showExecutionFeedback(valid ? '锁定后台提交 ' + sha.slice(0,12) + ' · ' + currentPlan.imageTag : '等待后台预览',!valid);
      return valid;
    }
    if (request.releaseTarget === 'game' && recoveryBlocked) return false;
    if (!formalGame(request)) return true;
    const button = document.getElementById('execute-btn');
    button.disabled = true;
    const sha = currentPlan?.gitCommit;
    if (previewInputs !== JSON.stringify(request) || !currentPlan?.previewId ||
        currentPlan.dryRun !== false || currentPlan.releaseTarget !== 'game' ||
        !/^[a-f0-9]{40}$/.test(sha) || currentPlan.changeAnalysis?.targetCommit !== sha ||
        currentPlan.config?.execution?.commit !== sha) {
      showExecutionFeedback('尚未提交。请等待正式计划生成，或刷新后核对提交。', true);
      return false;
    }
    if (request.gitCommit !== 'latest' && request.gitCommit !== sha) {
      showExecutionFeedback('尚未执行。所选提交与预览不一致，请刷新计划。', true);
      return false;
    }
    showExecutionFeedback('已锁定 master · ' + sha.slice(0, 12) + ' · ' + currentPlan.imageTag);
    button.disabled = false;
    return true;
  }

  function invalidatePlanRequest(){
    ++planRequestId;planFlight?.controller.abort();planFlight=null;
    previewInputs = '';
    if (!activeJobId && !executionSubmitting) {
      document.getElementById('release-diagnostics').replaceChildren();
      document.getElementById('execute-btn').disabled = true;
      showExecutionFeedback(dryRun.checked ? '' : '核对中…');
    }
  }
  async function plan() {
    if(activeJobId || (recoveryBlocked && releaseTarget.value === 'game'))return null;
    // loadConfig will submit the latest form once the target and tag are final.
    if(preparingConfig){invalidatePlanRequest();return null;}
    const request=payload(),key=JSON.stringify(request);
    if(planFlight?.key===key)return planFlight.promise;
    const modeOnly = currentPlan?.previewId && !displayedJobId && !request.remoteRehearsal &&
      previewInputs === JSON.stringify({...request,dryRun:!request.dryRun});
    invalidatePlanRequest();const requestId=planRequestId,controller=new AbortController();
    const promise=(async()=>{
      setStatus('正在生成发布流程','');
      if(modeOnly){
        pipeline.inert=true;
        pipeline.setAttribute('aria-busy','true');
      }else renderPlanLoading();
      displayedJobId='';currentPlan=null;selectedDetail=null;invalidateDetail();renderStepOptions();renderSelectedStep();
      if(!request.appTag){pipeline.setAttribute('aria-busy','false');setStaticValue(fields.targetImageFlow,'等待镜像 TAG');setStaticValue(fields.targetImage,'等待镜像 TAG');setStatus('等待镜像 TAG','');showExecutionFeedback('请填写镜像 TAG');return null;}
      try{
        const result=await requestJson('/api/plan?view=summary',{method:'POST',body:JSON.stringify(request),signal:controller.signal});
        if(requestId!==planRequestId||controller.signal.aborted)return null;
        renderPlan(result);setStatus('发布流程已生成','success');
        previewInputs = key;
        document.getElementById('execute-btn').disabled = !checkExecutionPreview(payload());
        if(activeView==='details')void loadSelectedDetail();return result;
      }catch(error){
        if(requestId!==planRequestId||controller.signal.aborted)return null;
        if (recoveryError(error, request.releaseTarget)) {
          blockRecovery('计划生成受阻，现场恢复未完成');
          return null;
        }
        setStaticValue(fields.targetImageFlow,'发布流程生成失败',true);setStaticValue(fields.targetImage,'发布流程生成失败',true);
        renderPlanError(error.message);detailError=error.message;renderSelectedStep();throw new Error('发布流程生成失败：'+error.message);
      }
    })();
    planFlight={key,requestId,controller,promise};
    try{return await promise;}finally{if(planFlight?.requestId===requestId)planFlight=null;}
  }

  async function execute() {
    if (executionSubmitting || activeJobId) {
      return;
    }
    const request = payload();
    if (!checkExecutionPreview(request) || !currentPlan?.previewId || previewInputs !== JSON.stringify(request)) return;
    // Freeze the preview identity before invalidating it. Never resolve latest at submission.
    if (currentPlan.recoveryTicket) request.recoveryTicket = currentPlan.recoveryTicket;
    if (formalGame(request)) request.gitCommit = currentPlan.gitCommit;
    if (request.releaseTarget === 'admin') request.gitCommit = currentPlan.gitCommit;
    executionSubmitting = true;
    const executeBtn = document.getElementById('execute-btn');
    executeBtn.disabled = true;
    executeBtn.textContent = '提交中…';
    showExecutionFeedback('正在提交，请勿重复点击。');
    lockExecutionInputs(true);
    try {
      setStatus('执行请求处理中', '');
      renderLogs(['任务提交中']);
      invalidatePlanRequest();
      const job = await requestJson('/api/execute?view=summary', {
        method: 'POST',
        body: JSON.stringify(request)
      });
      activeJobId = job.id;
      activeJobCutoverRefreshed = false;
      setStatus(`执行任务已创建: ${job.id}`, '');
      renderJob(job);
      pollJob(job.id).catch(error => setStatus(error.message, 'error'));
    } catch (error) {
      if (recoveryError(error, request.releaseTarget)) {
        blockRecovery('执行请求受阻，现场恢复未完成');
        return;
      }
      showExecutionFeedback('提交未确认，请先检查活动任务，再刷新计划。' + error.message, true);
      renderLogs([feedback.textContent]);
      throw error;
    } finally {
      executionSubmitting = false;
      if (!activeJobId) lockExecutionInputs(false);
      executeBtn.textContent = '执行流程';
      executeBtn.disabled = true;
    }
  }

  async function resumeActiveJob() {
    if (activeJobId) return;
    const result = await requestJson('/api/jobs/active?view=summary');
    const job = result && result.job;
    if (!job || !isActiveJobStatus(job.status) || activeJobId) return;
    ++configLoadRequestId;
    preparingConfig = false;
    invalidatePlanRequest();
    ++reviewRevision;
    recoveryPanel.hidden = true;
    activeJobId = job.id;
    activeJobCutoverRefreshed = false;
    document.getElementById('execute-btn').disabled = true;
    renderJob(job);
    activeJobTimer = setTimeout(() => {
      pollJob(job.id).catch(error => setStatus(error.message, 'error'));
    }, 1000);
  }

  async function pollJob(jobId) {
    if (jobId !== activeJobId) return;
    let job;
    const selection=detailEpoch,source=detailSource(),key=selectedStepKey;
    try {
      job = await requestJson(activeView==='details'&&selectedStepKey?detailJobUrl(jobId):`/api/jobs/${encodeURIComponent(jobId)}?view=summary`);
    } catch (error) {
      if (jobId !== activeJobId) return;
      setStatus(`任务状态读取失败，将自动重试：${error.message}`, 'error');
      activeJobTimer = setTimeout(() =>
        pollJob(jobId).catch(error => setStatus(error.message, 'error')), 1000);
      return;
    }
    if (jobId !== activeJobId) return;
    if(job.viewRevision&&job.viewRevision<jobRevision)return;
    renderJob(job);
    if(job.stepDetail)acceptStepDetail(job,selection,source,key);
    if (job.cutoverCommitted === true && !activeJobCutoverRefreshed) {
      activeJobCutoverRefreshed = true;
      refreshProductionImageOnly().catch(error => {
        if (jobId !== activeJobId) return;
        activeJobCutoverRefreshed = false;
        setStatus(`新版本已生效，生产镜像读取失败：${error.message}`, 'error');
      });
    }
    if (isActiveJobStatus(job.status)) {
      activeJobTimer = setTimeout(() => {
        pollJob(jobId).catch(error => setStatus(error.message, 'error'));
      }, 1000);
      return;
    }
    activeJobTimer = null;
    cancelBtn.disabled = true;
    try {
      historyDirty=true;if(activeView==='history')await loadHistory();
      await refreshProductionImageOnly().catch(() => null);
      setStatus(`执行状态: ${job.status}`, terminalStatusKind(job.status));
    } finally {
      activeJobId = '';lockExecutionInputs(false);
      document.getElementById('flow-title').textContent='本次执行流程（已结束）';
      void loadReleaseStatus();
      document.getElementById('execute-btn').disabled = true;
      if ((job.status === 'RECOVERY_REQUIRED' || recoveryBlocked) && job.plan?.releaseTarget === 'game') {
        blockRecovery('执行结束，现场恢复未完成');
      }
    }
  }

  function renderJob(job) {
    document.getElementById('latest-failure')?.remove();
    if(displayedJobId!==job.id){invalidateDetail();selectedDetail=null;jobRevision=0;detailRevision=0;}
    displayedJobId=job.id;jobRevision=job.viewRevision||jobRevision;
    showExecutionFeedback('任务 ' + job.id + ' · ' + (job.currentStepTitle || job.diagnostics?.title || job.status), job.status === 'ERROR');
    if(outcomeData){
      outcomeData={...outcomeData,activity:{busy:isActiveJobStatus(job.status),jobId:isActiveJobStatus(job.status)?job.id:null}};
      outcomePanel.innerHTML=window.ReleaseStatusView.markup(outcomeData);
    }
    const pageScroll = capturePageScroll();
    if (job.plan) {
      renderPlan(job.plan);
    }
    if(activeView==='details'&&aggregateLogs.open&&Array.isArray(job.logs))renderLogs(job.logs);
    const download=document.getElementById('download-job-log');download.hidden=false;download.href='/api/jobs/'+encodeURIComponent(job.id)+'?view=job-log';download.download='release-job.log';
    document.getElementById('release-diagnostics').innerHTML = diagnosticMarkup(job.diagnostics);
    cancelBtn.disabled = !(job.status === 'RUNNING' || job.status === 'CANCELLING');
    if (isActiveJobStatus(job.status)) {
      const elapsed = Number(job.stepElapsedSeconds || 0);
      const timeout = Number(job.stepTimeoutSeconds || 0);
      const remaining = Number(job.stepRemainingSeconds);
      const timeoutText = timeout > 0 && Number.isFinite(remaining)
        ? `，距超时约 ${formatDuration(remaining * 1000)}`
        : '，本步未设置固定超时';
      const heartbeatText = job.heartbeatAt ? `，心跳 ${formatDateTime(job.heartbeatAt)}` : '';
      const phase = job.cutoverCommitted === true
        ? '新版本已生效，安全观察中'
        : job.status;
      setStatus(`${phase}: ${job.currentStepTitle || job.currentStepKey || '等待执行'}，已运行 ${formatDuration(elapsed * 1000)}${timeoutText}${heartbeatText}`,
        job.cutoverCommitted === true ? 'success' : '');
    } else {
      setStatus(job.diagnostics?.title || `执行状态: ${job.status}`,
        job.diagnostics?.hasWarnings && job.status === 'EXECUTED' ? '' : terminalStatusKind(job.status));
    }
    restorePageScroll(pageScroll);
    lockExecutionInputs(isActiveJobStatus(job.status));
  }

  function isActiveJobStatus(value) {
    return value === 'RUNNING' || value === 'CANCELLING' || value === 'RECOVERING';
  }

  function capturePageScroll() {
    const scrollingElement = document.scrollingElement || document.documentElement;
    return {
      top: scrollingElement.scrollTop,
      left: scrollingElement.scrollLeft
    };
  }

  function restorePageScroll(position) {
    if (!position) {
      return;
    }
    window.scrollTo(position.left, position.top);
    window.requestAnimationFrame(() => {
      window.scrollTo(position.left, position.top);
    });
  }

  function terminalStatusKind(status) {
    if (status === 'DRY_RUN' || status === 'EXECUTED') {
      return 'success';
    }
    if (isActiveJobStatus(status)) {
      return '';
    }
    if (status === 'CANCELLED' || status === 'INTERRUPTED') {
      return 'error';
    }
    return 'error';
  }

  async function cancelActiveJob() {
    if (!activeJobId) {
      return;
    }
    cancelBtn.disabled = true;
    const jobId = activeJobId;
    const job = await requestJson(`/api/jobs/${encodeURIComponent(jobId)}`, {method: 'DELETE'});
    if (jobId !== activeJobId) return;
    renderJob(job);
  }

  async function deleteHistory(id) {
    if (!id) {
      return;
    }
    await requestJson(`/api/history/${encodeURIComponent(id)}`, {method: 'DELETE'});
    await loadHistory();
  }

  async function clearHistory() {
    await requestJson('/api/history', {method: 'DELETE'});
    historyPage = 1;
    await loadHistory();
  }

  document.getElementById('release-form').addEventListener('submit', event => event.preventDefault());
  document.getElementById('reload-btn').addEventListener('click', () => {
    loadConfig().catch(error => setStatus(error.message, 'error'));
  });
  document.getElementById('execute-btn').addEventListener('click', () => {
    execute().catch(error => setStatus(error.message, 'error'));
  });
  cancelBtn.addEventListener('click', () => {
    cancelActiveJob().catch(error => setStatus(error.message, 'error'));
  });
  for(const view of ['overview','details','history']){
    const button=document.getElementById('tab-'+view);
    button.addEventListener('click',()=>setView(view));
    button.addEventListener('keydown',event=>{
      const views=['overview','details','history'],index=views.indexOf(view);
      const next=event.key==='ArrowRight'?(index+1)%3:event.key==='ArrowLeft'?(index+2)%3:event.key==='Home'?0:event.key==='End'?2:-1;
      if(next<0)return;event.preventDefault();document.getElementById('tab-'+views[next]).focus();setView(views[next]);
    });
  }
  stepSelect.addEventListener('change',()=>selectStep(stepSelect.value));
  stepPrev.addEventListener('click',()=>{const list=visiblePlanSteps(),index=list.findIndex(step=>step.key===selectedStepKey);if(index>0)selectStep(list[index-1].key);});
  stepNext.addEventListener('click',()=>{const list=visiblePlanSteps(),index=list.findIndex(step=>step.key===selectedStepKey);if(index>=0&&index<list.length-1)selectStep(list[index+1].key);});
  aggregateLogs.addEventListener('toggle',()=>{if(aggregateLogs.open&&activeView==='details'){if(displayedJobId)void loadSelectedDetail();else renderLogs(['预览尚无执行日志。']);}});
  const operations=document.getElementById('review-operations');
  let reviewSubject='',reviewBusy=false;
  const recoveryRequest=(op,subject)=>requestJson('/api/recovery',{method:'POST',
    headers:{'Content-Type':'application/json','X-Recovery':'v1'},body:JSON.stringify({op,subject})});
  operations.addEventListener('click',async event=>{
    const op=event.target.dataset.review;
    if(!op||reviewBusy||releaseTarget.value!=='game')return;
    const note=document.getElementById('review-progress'),output=document.getElementById('review-output');
    const subject=reviewSubject;
    if(['review','decide'].includes(op)&&!confirm(event.target.textContent+'？请核对签署对象 '+subject))return;
    reviewBusy=true;
    operations.inert=true;
    note.textContent='正在核对…';
    let poll;
    if(op==='review')poll=setInterval(async()=>{
      try{const result=await recoveryRequest('status');
        if(reviewBusy&&result.progress)note.textContent=result.progress;}catch{}
    },2000);
    try{
      const result=await recoveryRequest(op,subject);
      output.textContent=JSON.stringify(result,null,2);
      output.parentElement.open=true;
      reviewSubject=result.subject||'';
      operations.querySelector('[data-review=review]').disabled=result.state!=='RECOVERY_READY';
      operations.querySelector('[data-review=decide]').disabled=result.state!=='RECOVERY_VERIFIED';
      note.textContent=op==='diff'?'事故提交至当前 master · 不可执行':
        [result.state,result.progress,result.record?.payload.reason,reviewSubject].filter(Boolean).join(' · ');
      if(result.state==='RECOVERED'){
        note.textContent+=' · 待游戏提交匹配回执后刷新页面生成新计划';
        recoveryBlocked=false;
      }
    }catch(error){note.textContent=error.message;}
    finally{clearInterval(poll);reviewBusy=false;operations.inert=false;}
  });
  document.getElementById('review-refresh').addEventListener('click', () => {
    if (recoveryPanel.hidden) return;
    void loadReleaseStatus();
    void readRecovery();
  });
  document.getElementById('review-history').addEventListener('click', () => {
    historyPage = recoveryRecord?.page || 1;
    historyDirty = true;
    setView('history', recoveryRecord?.id);
  });
  document.getElementById('history-refresh').addEventListener('click',()=>loadHistory().catch(error=>setStatus(error.message,'error')));
  historyPrev.addEventListener('click', () => {
    if (historyPage > 1) {
      historyPage -= 1;
      loadHistory().catch(error => setStatus(error.message, 'error'));
    }
  });
  historyNext.addEventListener('click', () => {
    if (historyPage < historyPageCount) {
      historyPage += 1;
      loadHistory().catch(error => setStatus(error.message, 'error'));
    }
  });
  historyClear.addEventListener('click', () => {
    clearHistory().catch(error => setStatus(error.message, 'error'));
  });
  appTag.addEventListener('input', () => {
    appTagEdited = true;
  });
  adminRehearsal.addEventListener('change', () => {
    renderExecutionState(latestConfig);
    plan().catch(error => setStatus(error.message,'error'));
  });
  releaseTarget.addEventListener('change', () => {
    adminRehearsal.checked = false;
    if (releaseTarget.value === 'admin') {
      dryRun.checked = true;
      includeStack.checked = true;
      remoteRehearsal.checked = false;
      forumImageMode.value = 'build';
    }
    loadConfig(true, false).catch(error => setStatus(error.message, 'error'));
  });
  forumImageMode.addEventListener('change', () => {
    appTag.value = '';
    appTagEdited = false;
    renderConfig({
      ...(latestConfig || {}),
      forumImageMode: forumImageMode.value,
      forumImageModeLabel: forumImageMode.value === 'reuse' ? '复用生产已有镜像' : '构建并上传新镜像'
    });
    const requestId = ++configLoadRequestId;
    preparingConfig = false;
    discardPreview();
    renderPlanLoading(latestConfig);
    loadRemoteTag(latestConfig || {}, requestId)
      .then(() => requestId === configLoadRequestId && plan())
      .catch(error => setStatus(`论坛镜像处理切换失败: ${error.message}`, 'error'));
  });
  appTag.addEventListener('change', () => {
    appTagEdited = true;
    plan().catch(error => setStatus(error.message, 'error'));
  });
  gitBranch.addEventListener('change', () => {
    refreshPlanForGitSelection('branch').catch(error => setStatus(error.message, 'error'));
  });
  gitRefresh.addEventListener('click', () => {
    refreshCommits().catch(error => setStatus(error.message, 'error'));
  });
  gitCommit.addEventListener('change', () => {
    if (latestConfig?.releaseTarget === releaseTarget.value) renderConfig(latestConfig);
    refreshPlanForGitSelection().catch(error => setStatus(error.message, 'error'));
  });
  dryRun.addEventListener('change', () => {
    if (!dryRun.checked) {
      remoteRehearsal.checked = false;
    }
    renderRemoteRehearsal(latestConfig || {});
    renderExecutionState(latestConfig || {});
    plan().catch(error => setStatus(error.message, 'error'));
  });
  remoteRehearsal.addEventListener('change', () => {
    renderRemoteRehearsal(latestConfig || {});
    renderExecutionState(latestConfig || {});
    plan().catch(error => setStatus(error.message, 'error'));
  });
  includeStack.addEventListener('change', () => {
    plan().catch(error => setStatus(error.message, 'error'));
  });

  loadPublisherVersion().catch(renderPublisherVersionError);
  window.setInterval(() => loadPublisherVersion().catch(renderPublisherVersionError), 10000);
  async function initializePage() {
    try {
      await loadConfig();
    } catch (error) {
      setStatus(error.message, 'error');
    }
    await resumeActiveJob();
  }

  initializePage().catch(error => setStatus(`恢复运行任务失败：${error.message}`, 'error'));

  function formatDateTime(value) {
    if (!value) {
      return '未知';
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return value;
    }
    return date.toLocaleString('zh-CN', {hour12: false});
  }

  function commitLabel(value) {
    if (!value || value === 'latest') {
      return '最新提交';
    }
    const commit = gitCommits.find(item => item.hash === value);
    return commit ? `${commit.shortHash} ${commit.subject}` : value;
  }

  function compactBranchLabel(value, maxLength = window.innerWidth <= 640 ? 20 : 36) {
    const text = String(value || '');
    if (text.length <= maxLength) {
      return text;
    }
    const headLength = Math.ceil((maxLength - 1) / 2);
    const tailLength = Math.floor((maxLength - 1) / 2);
    return `${text.slice(0, headLength)}…${text.slice(-tailLength)}`;
  }
})();
