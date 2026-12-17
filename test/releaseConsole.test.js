const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {test,temporaryDirectory}=require('./helpers/ownedFixtures').fixtureLifecycle(require('node:test'));
const {createPlan}=require('../src/releasePublisherCore');
const {summaryPlan,projectJob,createPreviewStore}=require('../src/releaseConsoleView');
process.env.RELEASE_PUBLISHER_TEST_MODE='true';
const sampleXml='';
function tempProject(){
 const root=temporaryDirectory('release-publisher-console-');
 require('./helpers/applicationPolicyFixture').seedApplicationPolicy(root);
 fs.writeFileSync(path.join(root,'mvnw.cmd'),'@echo off\n');
 fs.writeFileSync(path.join(root,'docker-compose.yml'),'services:\n  hospital-backend:\n    image: hospital-backend:fixture\n');
 const catalog=path.join(root,'src/main/java/com/zly/hospital/service/catalog');
 fs.mkdirSync(catalog,{recursive:true});fs.writeFileSync(path.join(catalog,'CatalogDatabaseUpgradeService.java'),'class Catalog { private static final int MARKER_VERSION = 20; }');
 return root;
}
const appSource=()=>fs.readFileSync(path.join(__dirname,'../public/app.js'),'utf8');

test('runtime source exposes master-controlled observation and visible active job heartbeat states', () => {
  const core = fs.readFileSync(path.join(__dirname, '..', 'src', 'releasePublisherCore.js'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

  assert.doesNotMatch(core, /status: 'ROLLED_BACK'/);
  assert.match(core, /status: 'RECOVERY_REQUIRED'/);
  assert.match(core, /writeStarted \? results.afterWrite/);
  assert.match(core, /game_cutover_observation=PASS/);
  assert.match(core, /cutoverCommittedAt/);
  assert.match(core, /gameExecution\.bind/);
  assert.match(core, /gameExecution\.evidence/);
  assert.match(core, /stepRemainingSeconds/);
  assert.match(app, /value === 'RECOVERING'/);
  assert.match(app, /新版本已生效，安全观察中/);
  assert.match(app, /refreshProductionImageOnly/);
  assert.match(app, /buildPipelinePhases/);
  assert.match(app, /准备发布源/);
  assert.match(app, /批量测试与构建/);
  assert.match(app, /全链路观察/);
  assert.match(app, /'verify-game-static-delivery',\s*'verify-relations-release', 'verify-tradepool-release'/);
  assert.match(app, /致命故障恢复/);
  assert.match(app, /step\.recoveryOnly/);
  assert.match(app, /距超时约/);
  assert.match(server, /'ROLLED_BACK', 'RECOVERY_REQUIRED'/);
  assert.match(server, /job\.cutoverCommitted === true/);
  assert.match(server, /job\.recoveryBoundaryEntered === true/);
  assert.match(server, /论坛生产 Compose 修改已经开始/);
  assert.match(server, /按资材停止并保留现场/);
});

test('pipeline phases follow execution order when game build starts', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const sourceMembers = app.match(/key: 'source'[\s\S]*?members: \[([\s\S]*?)\]\s*},\s*\{ key: 'build'/);
  const buildMembers = app.match(/key: 'build'[\s\S]*?members: \[([\s\S]*?)\]\s*},\s*\{ key: 'delivery'/);
  const deliveryMembers = app.match(/key: 'delivery'[\s\S]*?members: \[([\s\S]*?)\]\s*},\s*\{ key: 'static'/);
  const dataMembers = app.match(/key: 'data'[\s\S]*?members: \[([\s\S]*?)\]\s*},\s*\{ key: 'switch'/);
  const observeMembers = app.match(/key: 'observe'[\s\S]*?members: \[([\s\S]*?)\]\s*},\s*\{ key: 'cleanup'/);

  assert.ok(sourceMembers);
  assert.ok(buildMembers);
  assert.ok(deliveryMembers);
  assert.ok(dataMembers);
  assert.ok(observeMembers);
  assert.match(sourceMembers[1], /game-meelok-readiness/);
  assert.match(buildMembers[1], /test-game-backend[\s\S]*build-image/);
  assert.match(deliveryMembers[1], /resolve-ssh-target[\s\S]*game-prd2-migration-readiness[\s\S]*read-remote-compose[\s\S]*game-database-preflight[\s\S]*validate-game-database-migration-compatibility[\s\S]*publish-image/);
  assert.doesNotMatch(dataMembers[1], /game-database-preflight|forum-preflight/);
  assert.match(observeMembers[1], /final-runtime-check[\s\S]*game-prd2-runtime-contract[\s\S]*verify-game-static-delivery/);
  assert.match(app, /key: 'cleanup'[\s\S]*cleanup-game-release-containers[\s\S]*key: 'recovery'/);
  assert.match(app, /key: 'standby'[\s\S]*key: 'disaster-recovery'[\s\S]*sync-game-disaster-recovery-image[\s\S]*key: 'recovery'/);

  const phaseBlock = app.match(/const phaseDefinitions = \[([\s\S]*?)\n    \];/);
  assert.ok(phaseBlock);
  const assignedKeys = new Set([...phaseBlock[1].matchAll(/members:\s*\[([\s\S]*?)\]/g)]
    .flatMap(match => [...match[1].matchAll(/'([^']+)'/g)].map(item => item[1])));
  const root = tempProject(sampleXml);
  const env = {
    RELEASE_PUBLISHER_DISABLE_SSH_RESOLVE: 'true',
    RELEASE_PUBLISHER_DISABLE_DOCKER_CONTEXT_RESOLVE: 'true',
    RELEASE_PUBLISHER_DISABLE_IDEA_DOCKER_RESOLVE: 'true'
  };
  fs.writeFileSync(path.join(root,'release/publisher/game.json'), JSON.stringify({
    apiVersion:'release-plugin/v1',pluginId:'fixture.game',target:'game',migrations:[],
    coverage:[{paths:[],prefixes:['src/main/'],units:['fixture-source']}],
    units:[{id:'fixture-source',phase:'source',requires:['engine-context@1','node-test@1'],inputs:['fixture.test.mjs'],
      run:{kind:'node-test',entrypoints:['fixture.test.mjs'],protocol:'tap-v1',timeoutSeconds:15}}]
  }));
  const origin = require('./helpers/applicationPolicyFixture').fixtureOrigin(root,env);
  const gamePlan = createPlan(root, {appTag: '2026070702', includeStackDeploy: true}, env);
  assert.throws(()=>createPlan(root,{appTag:'2026070702',includeStackDeploy:true,requireStandbyCandidate:true},env),/待命策略冲突/);
  origin.update({standby:true});
  const dualNodePlan = createPlan(root, {appTag: '2026070702', includeStackDeploy: true,
    requireStandbyCandidate: true}, env);
  const forumPlan = createPlan(root, {
    releaseTarget: 'forum', forumImageMode: 'build', appTag: '2026071501', includeStackDeploy: true
  }, env);
  assert.deepEqual(gamePlan.steps.filter(step => !assignedKeys.has(step.key)).map(step => step.key), []);
  assert.deepEqual(dualNodePlan.steps.filter(step => !assignedKeys.has(step.key)).map(step => step.key), []);
  assert.deepEqual(forumPlan.steps.filter(step => !assignedKeys.has(step.key)).map(step => step.key), []);

  const phaseContext = vm.createContext({});
  vm.runInContext(app.slice(app.indexOf('  function buildPipelinePhases('),
    app.indexOf('  function renderChangeAnalysis(')), phaseContext);
  const productionShapedSteps = [
    {key: 'git-fetch', status: 'done'},
    {key: 'validate-game-sso-source', status: 'done'},
    {key: 'validate-game-source-impact', status: 'running'},
    {key: 'test-game-backend', status: 'pending'},
    {key: 'build-game-static-assets', status: 'pending'},
    {key: 'validate-game-image', status: 'pending'},
    {key: 'build-image', status: 'pending'},
    {key: 'resolve-ssh-target', status: 'pending'}
  ];
  const phases = JSON.parse(JSON.stringify(phaseContext.buildPipelinePhases(productionShapedSteps)));
  assert.deepEqual(phases.map(phase => phase.title), [
    '准备发布源', '批量测试与构建', '交付镜像与连接校验'
  ]);
  assert.equal(phases[0].validation, '3 项检查，点击查看本阶段的检查与日志');
  assert.equal(phases[1].validation, '4 项检查，点击查看本阶段的检查与日志');
  assert.equal(phases[0].status, 'running');assert.equal(phases[1].status, 'pending');
  for (const status of ['pending', 'running', 'done', 'failed']) {
    const readinessPhases = phaseContext.buildPipelinePhases([
      {key: 'game-meelok-readiness', status}, {key: 'git-fetch', status: 'pending'},
      {key: 'build-image', status: 'pending'}
    ]);
    assert.equal(readinessPhases[0].key, 'phase-source');
    assert.equal(readinessPhases[0].validation, '2 项检查，点击查看本阶段的检查与日志');
    assert.equal(readinessPhases[0].status, status === 'done' ? 'pending' : status);
    assert.equal(readinessPhases[1].status, 'pending');
  }
  assert.equal(gamePlan.steps.some(step => step.key.includes('standby-candidate')), false);
  const candidatePhases = phaseContext.buildPipelinePhases(dualNodePlan.steps.filter(step =>
    ['verify-game-standby-candidate', 'accept-game-standby-candidate'].includes(step.key)));
  assert.deepEqual(Array.from(candidatePhases, phase => phase.title),
    ['数据安全与迁移', '备用接管版本验收']);
});

test('page defaults every target load to master and only preserves a branch during commit refresh', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');

  assert.match(app, /async function loadBranches\(preserveSelection = false\)/);
  assert.match(app, /preserveSelection\s*&&\s*gitBranch\.dataset\.loaded === 'true'/);
  assert.match(app, /await loadBranches\(true\);/);
  assert.match(html, /<option value="master">读取中<\/option>/);
});

test('step backgrounds communicate execution status instead of final-check type', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');

  assert.doesNotMatch(css, /\.flow-node\.final-node\s*\{[^}]*background\s*:/s);
  assert.doesNotMatch(css, /\.step\.final-step\s*\{[^}]*background\s*:/s);
  assert.match(css, /\.flow-node\s*\{[^}]*background:\s*#fffdf6;/s);
  assert.match(css, /\.step\s*\{[^}]*background:\s*#fffdf6;/s);
  assert.match(css, /\.flow-node\.running\s*\{\s*background:\s*var\(--lavender\);/);
  assert.match(css, /\.step\.running\s*\{\s*background:\s*var\(--lavender\);/);
  assert.match(css, /\.flow-node\.checked\.final-node\s*\{\s*background:\s*var\(--mint\);/);
  assert.match(css, /\.step\.checked\s*\{\s*background:\s*var\(--mint\);/);
  assert.match(css, /\.flow-node\.failed\s*\{\s*background:\s*#ffd8cf;/);
  assert.match(css, /\.step\.failed\s*\{\s*background:\s*#ffd8cf;/);
  const context=vm.createContext({});vm.runInContext(app.slice(app.indexOf('  function executionClasses('),app.indexOf('  function statusWithDuration(')),context);
  for(const base of ['step','flow-node']){
    assert(!context.executionClasses({status:'pending',finalCheck:true},base).includes('checked'));
    assert(context.executionClasses({status:'done',finalCheck:true},base).includes('checked'));
    assert(context.executionClasses({status:'failed',finalCheck:false},base).includes('failed'));
  }
});

test('forum pipeline groups backup before cutover and labels its normal recovery evidence accurately', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

  assert.match(app, /key: 'delivery'[\s\S]*'forum-preflight'[\s\S]*'publish-image'/);
  assert.match(app, /key: 'data'[\s\S]*'backup-forum-release'[\s\S]*key: 'switch'/);
  assert.match(app, /members\.every\(step => step\.key === 'forum-rollback-command'\)/);
  assert.match(app, /'记录论坛恢复入口'/);
});

test('page keeps a visible vertical scrollbar for content below the viewport', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');

  assert.match(css, /html\s*\{[^}]*overflow-y:\s*scroll;[^}]*scrollbar-gutter:\s*stable;/s);
  assert.match(css, /html::\-webkit-scrollbar\s*\{[^}]*width:\s*14px;/s);
  assert.match(css, /html::\-webkit-scrollbar-thumb\s*\{[^}]*background:\s*var\(--line\);/s);
  assert.doesNotMatch(css, /body\s*\{[^}]*(?:overflow-y:\s*(?:hidden|clip)|overflow:\s*(?:hidden|clip))/s);
});

test('preview stage follows actual requests and counts elapsed time without polling or stale updates',async()=>{
 const source=appSource(),calls=[],timers=new Map(),classes=new Set();
 const panel={hidden:true,classList:{add:x=>classes.add(x),remove:x=>classes.delete(x)}};
 const label={},elapsed={},nodes={'preview-progress':panel,'preview-stage':label,'preview-elapsed':elapsed};
 let now=0,seq=0;
 const context=vm.createContext({document:{getElementById:id=>nodes[id]},performance:{now:()=>now},
   setInterval(fn,ms){assert.equal(ms,1000);timers.set(++seq,fn);return seq;},clearInterval:id=>timers.delete(id),
   fetchJson(url){const call=Promise.withResolvers();calls.push(call);return call.promise;}});
 vm.runInContext(source.slice(source.indexOf('  const previewStages'),source.indexOf('  async function fetchJson(')),context);
 const remote=context.requestJson('/api/remote-tag?releaseTarget=game');
 assert.equal(label.textContent,'查询生产环境的镜像版本');
 const plan=context.requestJson('/api/plan?view=summary');
 assert.equal(label.textContent,'核对发布资材并生成计划');
 calls[0].resolve({});await remote;
 assert.equal(panel.hidden,false);assert.equal(timers.size,1);
 now=4300;for(const tick of timers.values())tick();
 assert.equal(elapsed.textContent,'已用 4 秒');assert.equal(calls.length,2);
 const unrelated=context.requestJson('/api/version');calls[2].resolve({});await unrelated;
 assert.equal(elapsed.textContent,'已用 4 秒');assert.equal(timers.size,1);
 calls[1].resolve({});await plan;assert.equal(panel.hidden,true);assert.equal(timers.size,0);
 const failure=context.requestJson('/api/changes');
 assert.equal(elapsed.textContent,'已用 0 秒');
 calls[3].reject(Error('offline'));await assert.rejects(failure,/offline/);
 assert.equal(label.textContent,'分析版本变更失败');assert(classes.has('error'));assert.equal(timers.size,0);
 const abort=context.requestJson('/api/plan',{signal:{aborted:true}});
 calls[4].reject(Error('cancelled'));await assert.rejects(abort,/cancelled/);
 assert.equal(panel.hidden,true);assert.equal(classes.size,0);assert.equal(timers.size,0);
});

test('plan loading and image labels distinguish target from production compose', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');

  assert.doesNotMatch(html, />未生成</);
  assert.match(html, /目标镜像/);
  assert.match(html, /生产镜像/);
  assert.match(html, /id="flow-title">发布预览/);
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /pipeline-loading/);
  assert.match(html, /本地发布配置镜像/);
  assert.match(html, /本地发布配置 APP_TAG/);
  assert.match(html, /Catalog 预期版本/);
  assert.match(html, /id="publisher-version-panel"/);
  assert.match(html, /id="publisher-runtime-version"/);
  assert.match(html, /id="publisher-repository-version"/);
  assert.match(app, /catalogSchemaVersion\.textContent/);
  assert.match(app, /requestJson\('\/api\/version'\)/);
  assert.match(app, /version\.status/);
  assert.match(css, /\.publisher-version\.version-up_to_date/);
  assert.match(app, /productionImageFlow/);
  assert.match(app, /remoteOnlineResolved: remote.resolved/);
  assert.match(app, /remoteOnlineResolved: false/);
  assert.match(app, /renderProductionImage/);
  assert.match(app, /async function refreshProductionImageOnly/);
  assert.match(app, /setStaticValue/);
  assert.match(css, /loading-spinner/);
  assert.match(css, /animation: refresh-spin 0.8s linear infinite/);
});

test('commit selector includes a refresh control wired to the git refresh endpoint', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');

  assert.match(html, /id="git-refresh"/);
  assert.match(html, /aria-label="刷新提交列表"/);
  assert.match(app, /requestJson\('\/api\/git\/refresh', \{method: 'POST'\}\)/);
  assert.match(app, /gitRefresh\.addEventListener\('click'/);
  assert.match(css, /\.select-action-row\s*\{/);
  assert.match(css, /grid-template-columns:\s*minmax\(0, 1fr\) 44px;/);
});

test('release console exposes game and forum targets with target-aware API payloads', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

  assert.match(html, /id="release-target"/);
  assert.match(html, /id="change-analysis"/);
  assert.match(html, /option value="game">游戏后端<\/option>/);
  assert.match(html, /option value="forum">论坛<\/option>/);
  assert.match(html, /id="forum-image-mode"/);
  assert.match(html, /option value="build">构建并上传新镜像<\/option>/);
  assert.match(html, /option value="reuse">复用生产已有镜像<\/option>/);
  assert.match(html, /id="remote-rehearsal"/);
  assert.match(html, /未配置隔离前置演练清单/);
  assert.match(html, /id="deploy-toggle-label"/);
  assert.match(app, /releaseTarget:\s*releaseTarget\.value/);
  assert.match(app, /forumImageMode:\s*forumImageMode\.value/);
  assert.match(app, /releaseChangedOnly:\s*true/);
  assert.match(app, /remoteRehearsal:\s*remoteRehearsal\.checked/);
  assert.match(app, /remoteRehearsalAvailable/);
  assert.match(app, /remoteRehearsalAvailable:\s*latestConfig\?\.remoteRehearsalAvailable/);
  assert.match(app, /临时根目录创建、删除、恢复对象，并只读检查 Web 路由/);
  assert.match(app, /--远程前置演练|远程前置演练/);
  assert.match(app, /api\/changes/);
  assert.match(app, /recommendedTarget === 'game'/);
  assert.match(app, /function renderChangeAnalysis/);
  assert.match(app, /gitBranch\.disabled = reuseForumImage/);
  assert.match(app, /gitBranchField\.hidden = reuseForumImage/);
  assert.match(app, /将复用生产已有镜像/);
  assert.match(css, /\[hidden\]\s*\{\s*display:\s*none\s*!important;/);
  assert.match(css, /overflow-x:\s*clip/);
  assert.match(css, /\.step-title\s*>\s*div,[\s\S]*?min-width:\s*0/);
  assert.match(css, /word-break:\s*break-all/);
  assert.match(css, /grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.match(app, /api\/config\?releaseTarget=/);
  assert.doesNotMatch(html, /id="docker-context"|id="remote-ssh-target"|id="remote-compose-dir"/);
  assert.doesNotMatch(app, /getElementById\('docker-context'\)|getElementById\('remote-ssh-target'\)|getElementById\('remote-compose-dir'\)/);
  assert.doesNotMatch(app, /dockerContext:\s*dockerContext|remoteSshTarget:\s*remoteSshTarget|remoteComposeDir:\s*remoteComposeDir/);
  assert.match(app, /config\.dockerServerName/);
  assert.match(app, /const requestId = \+\+configLoadRequestId/);
  assert.match(app, /requestId !== configLoadRequestId/);
  assert.match(app, /fields\.serverName\.textContent = config\.dockerServerName \|\| config\.dockerContext/);
  assert.match(server, /resolveReleaseTargetDockerServerName\(releaseTarget/);
  assert.match(server, /resolveReleaseTargetSshTarget\(releaseTarget/);
  assert.match(app, /执行论坛 Compose 发布/);
  assert.match(app, /function compactBranchLabel/);
  assert.match(app, /option\.title = branch\.name/);
  assert.doesNotMatch(app, /previousTarget !== config\.releaseTarget/);
  assert.doesNotMatch(server, /RELEASE_PUBLISHER_FORUM_REMOTE_COMPOSE_DIR/);
  assert.match(server, /远端镜像查询目标由发布器配置固定管理/);
  assert.match(server, /pathname === '\/api\/version'/);
  assert.match(server, /capturePublisherRuntimeVersion/);
  assert.match(server, /RELEASE_PUBLISHER_REHEARSAL_GATEWAY_STATIC_CONFIG/);
  assert.match(server, /assertReleaseTargetChanged/);
  assert.match(server, /gitCommit:\s*analysis\.targetCommit/);
  assert.match(server, /createReleaseWorktree\([\s\S]*?body\.gitCommit/);
  assert.match(server, /executePlan\(executionRoot/);
  assert.match(server, /logs:\s*\[sourceSetupLog\]\.concat\(progress\.logs \|\| \[\]\)/);
  assert.match(server, /removeReleaseWorktree\(projectRoot, publisherRepositoryRoot, job\.id\)/);
});


test('summary and selected-step projections omit unrelated raw output and preserve actual job state',()=>{
 const steps=[{key:'one',title:'First',status:'running',command:'private-command-one',validation:'check one',logs:Array.from({length:700},(_,i)=>'line '+i)},
  {key:'two',title:'Second',status:'pending',command:'unrelated-command',validation:'unrelated-check',logs:['unrelated-log']}];
 const plan={releaseTarget:'game',steps,config:{imageTag:'fixture'}},job={id:'job1',status:'RUNNING',currentStepKey:'one',plan,logs:['aggregate-only']};
 const summary=projectJob(job,{revision:1});
 assert.equal(summary.status,'RUNNING');assert.equal(summary.currentStepKey,'one');assert.equal(summary.plan.steps.length,2);
 for(const value of ['private-command-one','check one','unrelated-command','unrelated-check','unrelated-log','aggregate-only'])assert(!JSON.stringify(summary).includes(value),value);
 const detail=projectJob(job,{view:'step',stepKey:'one',revision:2});
 assert.equal(detail.stepDetail.command,'private-command-one');assert.equal(detail.stepDetail.logs.length,500);
 assert.equal(detail.stepDetail.logCount,700);assert.equal(detail.stepDetail.logsTruncated,true);
 assert(!JSON.stringify(detail).includes('unrelated-command'));assert(!Object.hasOwn(detail,'logs'));
 assert.deepEqual(projectJob(job,{view:'step',stepKey:'one',includeLogs:true}).logs,['aggregate-only']);
 assert.throws(()=>projectJob(job,{view:'unknown'}));assert.throws(()=>projectJob(job,{stepKey:'one'}));
 assert.throws(()=>projectJob(job,{includeLogs:true}));assert.throws(()=>projectJob(job,{view:'step',stepKey:'missing'}),/不可用/);
 assert.equal(plan.steps[0].logs.length,700);assert.equal(job.logs.length,1);
 assert(summaryPlan(plan).steps.every(step=>!Object.hasOwn(step,'command')));
});
test('preview details are immutable bounded expiring read-only snapshots',()=>{
 let clock=0;const store=createPreviewStore({now:()=>clock});
 const original={steps:[{key:'one',command:'owned',logs:[]}]},preview=store.put(original);
 original.steps[0].command='mutated';assert.equal(store.step(preview.previewId,'one').stepDetail.command,'owned');
 assert.throws(()=>store.step(preview.previewId,'missing'),/不可用/);
 for(let index=0;index<4;index++)store.put({steps:[{key:'one',command:'other'}]});
 assert.throws(()=>store.step(preview.previewId,'one'),/过期/);
 const current=store.put(original);clock=300000;assert.throws(()=>store.step(current.previewId,'one'),/过期/);
 const server=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8'),execute=server.slice(server.indexOf("pathname === '/api/execute'"),server.indexOf("pathname === '/api/jobs/active'"));
 assert(execute.includes('prepareReleaseRequest(body, true)'));assert(!execute.includes('previewStore'));
});
test('worktree preparation yields the job and cancellation holds its lease until cleanup', async () => {
  const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
  const setup=Promise.withResolvers(), cleanup=Promise.withResolvers(), started=Promise.withResolvers();
  const jobs=new Map(), jobControllers=new Map();
  let released=false, executed=false;
  const context=vm.createContext({
    jobs,jobControllers,AbortController,console,process:{env:{}},
    projectRoot:'source',publisherRepositoryRoot:'publisher',publisherOperationLock:'lock',
    hasActivePublisherJobs:()=>false, acquireOperationLock:()=>({release(){released=true;}}),
    persistJobs(){},pruneJobs(){},createReleaseWorktree:()=>setup.promise,
    removeReleaseWorktree(){started.resolve();return cleanup.promise;},
    executePlan(){executed=true;},buildReleaseDiagnostics:()=>({})
  });
  vm.runInContext(source.slice(source.indexOf('function createExecutionJob('),source.indexOf('function pruneJobs(')),context);
  const job=context.createExecutionJob({gitCommit:'a'.repeat(40)});
  assert.equal(job.status,'RUNNING');
  assert.equal(job.plan,null);
  assert.equal(executed,false);
  context.cancelExecutionJob(job.id);
  setup.resolve('isolated');
  await started.promise;
  assert.equal(released,false);
  assert.throws(()=>context.createExecutionJob({}),/已有发布任务/);
  cleanup.resolve();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(executed,false);
  assert.equal(job.status,'CANCELLED');
  assert.equal(job.executionProjectRoot,'');
  assert.equal(jobControllers.size,0);
  assert.equal(released,true);
});

test('image refresh shows an unverified candidate and requests only the final plan', async () => {
  const source=appSource();
  for (const [target,mode,edited,suggestion,expected] of [
    ['game','build',false,'v1','v1'], ['game','build',false,'v2','v2'],
    ['game','build',true,'v2','manual'], ['forum','reuse',false,'v2','live']
  ]) {
    const fields={targetImageFlow:{},targetImage:{}}, plans=[];
    const config={imageName:'sample',releaseTarget:target,suggestedTag:'v1'};
    const context=vm.createContext({
      configLoadRequestId:0,latestConfig:null,currentPlan:null,URLSearchParams,
      reviewRevision:0,recoveryBlocked:false,recoveryPanel:{},discardPreview(){},document:{getElementById:()=>({})},
      releaseTarget:{value:target},forumImageMode:{value:mode},activeView:'overview',
      appTag:{value:edited?'manual':'v1'},appTagEdited:edited,fields,
      loadReleaseStatus(){},invalidatePlanRequest(){},setStatus(){},renderProductionImage(){},
      renderConfig(value){context.latestConfig=value;},setStaticValue(field,value){field.textContent=value;},
      pipeline:{replaceChildren(){},setAttribute(){}},loadBranches(){},
      loadChangeAnalysis:async()=>false,plan:async()=>plans.push(context.appTag.value),
      requestJson:async url=>{
        if(url.startsWith('/api/config?'))return config;
        assert.match(url,/^\/api\/remote-tag\?/);
        assert.equal(fields.targetImageFlow.textContent,'sample:'+(edited?'manual':'v1'));
        assert.equal(plans.length,0);
        return {resolved:true,appTag:'live',suggestedTag:suggestion};
      }
    });
    vm.runInContext(source.slice(source.indexOf('  function renderPendingImage('),source.indexOf('  function renderPlanError('))+
      source.slice(source.indexOf('  async function loadConfig('),source.indexOf('  async function loadChangeAnalysis('))+
      source.slice(source.indexOf('  async function loadRemoteTag('),source.indexOf('  async function loadBranches(')),context);
    await context.loadConfig();
    assert.deepEqual(plans,[expected]);
    assert.equal(fields.targetImage.textContent,'sample:'+expected);
    context.requestJson=async()=>({suggestedTag:'obsolete',appTag:'obsolete'});
    await context.loadRemoteTag(config,0);
    assert.equal(context.appTag.value,expected);
    assert.equal(context.renderPendingImage({...config,releaseTarget:'other'}),false);
    context.appTag.value='invalid tag';
    assert.equal(context.renderPendingImage(config),false);
  }
});

test('formal latest pins the exact preview SHA without reselecting, falling forward or replaying',async()=>{
 const source=appSource(),sha='a'.repeat(40),calls=[],button={},feedback={classList:{toggle(){}}};
 const request={releaseTarget:'game',dryRun:false,gitCommit:'latest',appTag:'v1'};
 const context=vm.createContext({feedback,executionSubmitting:false,recoveryBlocked:false,recoveryError:()=>false,
   currentPlan:{previewId:'id',gitCommit:sha,changeAnalysis:{targetCommit:sha},config:{execution:{commit:sha}},releaseTarget:'game',dryRun:false},
   previewInputs:JSON.stringify(request),payload:()=>({...request}),activeJobId:'',planRequestId:0,planFlight:null,
   document:{getElementById:()=>button},setStatus(){},renderLogs(){},lockExecutionInputs(){},renderJob(){},pollJob:async()=>{},
   requestJson:(url,options)=>new Promise((resolve,reject)=>calls.push({url,body:JSON.parse(options.body),resolve,reject}))});
 vm.runInContext(source.slice(source.indexOf('  function showExecutionFeedback('),source.indexOf('  async function resumeActiveJob(')),context);
 assert.equal(context.checkExecutionPreview(request),true);
 assert.equal(button.disabled,false);assert.match(feedback.textContent,/已锁定 master · a{12}/);
 request.gitCommit='b'.repeat(40);
 await context.execute();assert.equal(calls.length,0);
 context.previewInputs=JSON.stringify(request);
 await context.execute();assert.equal(calls.length,0);
 request.gitCommit='latest';
 context.previewInputs=JSON.stringify(request);
 context.currentPlan.config.execution.commit='b'.repeat(40);
 await context.execute();assert.equal(calls.length,0);
 context.currentPlan.config.execution.commit=sha;
 context.currentPlan.changeAnalysis.targetCommit='b'.repeat(40);
 await context.execute();assert.equal(calls.length,0);
 context.currentPlan.changeAnalysis.targetCommit=sha;
 const pending=context.execute();await context.execute();
 assert.equal(calls.length,1);assert.deepEqual(calls[0].body,{...request,gitCommit:sha});
 assert.equal(request.gitCommit,'latest');
 assert.match(feedback.textContent,/正在提交/);
 calls[0].reject(Error('master 已变化'));await assert.rejects(pending,/master 已变化/);
 assert.match(feedback.textContent,/master 已变化/);
 await context.execute();assert.equal(calls.length,1);
 request.gitCommit=sha;
 context.previewInputs=JSON.stringify(request);
 const accepted=context.execute();calls[1].resolve({id:'job-1'});await accepted;
 assert.deepEqual(calls[1].body,request);
 assert.equal(context.activeJobId,'job-1');await context.execute();assert.equal(calls.length,2);
 assert.equal(context.checkExecutionPreview({...request,dryRun:true,gitCommit:'latest'}),true);
 assert.equal(context.checkExecutionPreview({...request,releaseTarget:'forum'}),true);
});

function previewHarness(){
 const source=appSource(),calls=[],rendered=[],statuses=[],errors=[];
 const field=()=>({classList:{contains:()=>false}});
 const context=vm.createContext({AbortController,recoveryBlocked:false,recoveryPanel:{},reviewRevision:0,discardPreview(){},activeJobId:'',planFlight:null,planRequestId:0,activeView:'overview',displayedJobId:'',currentPlan:null,selectedDetail:null,
  preparingConfig:false,executionSubmitting:false,dryRun:{checked:true},showExecutionFeedback(){},formalGame:()=>false,checkExecutionPreview(){},
  document:{getElementById:()=>({replaceChildren(){}})},
  payload:()=>context.inputs,inputs:{appTag:'one'},fields:{targetImageFlow:field(),targetImage:field(),productionImageFlow:field()},
  pipeline:{setAttribute(){}},setStatus:(...args)=>statuses.push(args),renderPlanLoading(){},renderStepOptions(){},renderSelectedStep(){},invalidateDetail(){},
  setStaticValue(){},renderPlanError:message=>errors.push(message),renderPlan:plan=>rendered.push(plan),loadSelectedDetail(){},
  requestJson:(url,options)=>new Promise((resolve,reject)=>calls.push({url,options,resolve,reject}))});
 vm.runInContext(source.slice(source.indexOf('  function recoveryError('),source.indexOf('  function discardPreview('))+
   source.slice(source.indexOf('  function invalidatePlanRequest()'),source.indexOf('  async function execute()')),context);
 return {context,calls,rendered,statuses,errors};
}
test('a mode change during config waits for the resolved tag and sends only the final request',async()=>{
 const h=previewHarness(),c=h.context,source=appSource();
 const remote=Promise.withResolvers(),started=Promise.withResolvers();
 Object.assign(c,{configLoadRequestId:0,latestConfig:null,releaseTarget:{value:'game'},forumImageMode:{},
   loadReleaseStatus(){},renderProductionImage(){},renderConfig(){},renderPendingImage(){},loadBranches(){},
   loadChangeAnalysis:async()=>false,loadRemoteTag:async()=>{started.resolve();await remote.promise;c.inputs.appTag='final';}});
 const send=c.requestJson;
 c.requestJson=(url,opts)=>url.startsWith('/api/config?')?Promise.resolve({}):send(url,opts);
 vm.runInContext(source.slice(source.indexOf('  async function loadConfig('),source.indexOf('  async function loadChangeAnalysis(')),c);
 const loading=c.loadConfig();await started.promise;
 c.inputs.dryRun=false;
 assert.equal(await c.plan(),null);assert.equal(h.calls.length,0);
 remote.resolve();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(h.calls.length,1);
 assert.deepEqual(JSON.parse(h.calls[0].options.body),{appTag:'final',dryRun:false});
 h.calls[0].resolve({previewId:'final'});await loading;
});
test('mode-only refresh keeps the flow visible but invalidates execution until a fresh preview',async()=>{
 const h=previewHarness(),c=h.context;
 c.inputs={appTag:'one',dryRun:false,remoteRehearsal:false};
 c.currentPlan={previewId:'old'};c.previewInputs=JSON.stringify({...c.inputs,dryRun:true});
 let clears=0;c.renderPlanLoading=()=>clears++;
 const pending=c.plan();
 assert.equal(clears,0);assert.equal(c.pipeline.inert,true);assert.equal(c.previewInputs,'');
 assert.equal(c.currentPlan,null);assert.equal(h.calls.length,1);
 h.calls[0].resolve({previewId:'new'});await pending;
 assert.equal(c.previewInputs,JSON.stringify(c.inputs));
 c.currentPlan={previewId:'new'};c.inputs={...c.inputs,dryRun:true,appTag:'two'};
 const changed=c.plan();assert.equal(clears,1);
 h.calls[1].resolve({previewId:'changed'});await changed;
});
test('actual preview request code coalesces requests and rejects stale or aborted completion',async()=>{
 const h=previewHarness(),first=h.context.plan(),duplicate=h.context.plan();
 assert.equal(h.calls.length,1);assert.equal(h.calls[0].url,'/api/plan?view=summary');
 h.calls[0].resolve({id:'one'});await Promise.all([first,duplicate]);assert.equal(h.rendered.length,1);
 const obsolete=h.context.plan();h.context.inputs={appTag:'two'};const current=h.context.plan();
 assert.equal(h.calls.length,3);assert(h.calls[1].options.signal.aborted);
 h.calls[2].resolve({id:'two'});await current;h.calls[1].resolve({id:'stale'});assert.equal(await obsolete,null);
 assert.deepEqual(h.rendered.map(plan=>plan.id),['one','two']);assert.equal(h.errors.length,0);
 h.context.activeJobId='active';await h.context.plan();assert.equal(h.calls.length,3);
});
test('successful preview retry clears error status and empty TAG sends no plan request',async()=>{
 const h=previewHarness(),failed=h.context.plan();h.calls[0].reject(Error('controlled failure'));await assert.rejects(failed,/controlled failure/);
 assert.equal(h.errors.length,1);const retry=h.context.plan();h.calls[1].resolve({id:'fixed'});await retry;
 assert.deepEqual(h.statuses.at(-1),['发布流程已生成','success']);
 h.context.inputs={appTag:''};assert.equal(await h.context.plan(),null);assert.equal(h.calls.length,2);
});
test('selected-step responses require current tab selection epoch source and server revision',()=>{
 const source=appSource(),rendered=[];
 const context=vm.createContext({activeView:'details',detailEpoch:2,detailSource:()=> 'job:current',selectedStepKey:'one',detailRevision:0,selectedDetail:null,
  detailError:'',aggregateLogs:{open:false},renderSelectedStep:()=>rendered.push(true),renderLogs(){},document:{getElementById:()=>({textContent:''})}});
 vm.runInContext(source.slice(source.indexOf('  function acceptStepDetail('),source.indexOf('  async function loadSelectedDetail(')),context);
 const apply=(revision,epoch=2,identity='job:current',key='one')=>context.acceptStepDetail({viewRevision:revision,stepDetail:{key,text:'r'+revision}},epoch,identity,key);
 apply(3);assert.equal(context.selectedDetail.text,'r3');apply(2);apply(4,1);apply(5,2,'job:old');apply(6,2,'job:current','other');
 context.activeView='overview';apply(7);assert.equal(rendered.length,1);assert.equal(context.selectedDetail.text,'r3');
});

test('unavailable plan errors end loading while active job details remain visible',()=>{
 const source=appSource(),messages=[],fields={targetImageFlow:{},targetImage:{}};
 const context=vm.createContext({recoveryPanel:{hidden:true},status:{textContent:'',className:''},fields,currentPlan:null,activeJobId:'',showExecutionFeedback(){},
  pipeline:{getAttribute:()=> 'true'},setStaticValue:(field,value)=>{field.value=value;},renderPlanError:message=>messages.push(message)});
 vm.runInContext(source.slice(source.indexOf('  function setStatus('),source.indexOf('  function ',source.indexOf('  function setStatus(')+5)),context);
 context.setStatus('version locked','error');assert.equal(fields.targetImage.value,'计划未就绪');assert.deepEqual(messages,['version locked']);
 context.currentPlan={};context.setStatus('job failure','error');assert.equal(messages.length,1);
 context.currentPlan=null;context.activeJobId='active';context.setStatus('network unavailable','error');assert.equal(messages.length,1);
});

test('stage receipt survives formal step logs and retained history with independent gateway bytes',()=>{
 const {buildHistoryEntry}=require('../src/releasePublisherCore');
 const format=vm.runInNewContext('('+appSource().match(/function deltaText[\s\S]*?\n  }/)[0]+')');
 const logs=['A','B'].map((gateway,i)=>'gateway_static_delta='+JSON.stringify({
   gateway,verification:'PASS',candidates:1,candidateBytes:10,reused:1-i,reusedBytes:i?0:10,
   added:0,changed:0,lost:i,corrupt:0,conflicts:0,uploadFiles:i,rawBytes:i*10,compressedBytes:i*20,
   uploadedBytes:i*20,manifestBytes:100,inventoryBytes:30,savedBytes:i?0:10,savedPercent:i?0:100,durationMs:8
 }));
 const step={key:'stage-game-static-assets',title:'stage',logs,status:'done'};
 const plan={config:{},appTag:'fixture',steps:[step]};
 const history=buildHistoryEntry('PASS',plan,logs,[step.key]);
 assert.deepEqual(history.stepSummary[0].logs,plan.steps[0].logs);
 assert.match(format(logs.join('\n')), /网关 A.*实传正文 0 B.*100%\）\n网关 B.*实传正文 20 B/);
 assert.equal(format('gateway_static_delta=broken'),'gateway_static_delta=broken');
});

const recoveryMessage='release/publisher/game-execution.json \u2014 现场恢复未完成，禁止自动重试';
test('recovery facts use explicit completion and anchored migration output for the same history identity',()=>{
 const {recoveryFacts,recoveryError}=previewHarness().context;
 assert(recoveryError(Error(recoveryMessage),'game'));
 assert(!recoveryError(Error(recoveryMessage),'forum'));
 assert(!recoveryError(Error('现场恢复未完成，禁止自动重试'),'game'));
 const entry={id:'game',appTag:'v2',status:'RECOVERY_REQUIRED',releaseCommit:'b'.repeat(40),
   stepSummary:[{key:'commit-game-cutover',status:'done'},
     {key:'apply-database-migrations',status:'done',logs:['echo "database_migrations_applied=7"','database_migrations_applied=2']},
     {key:'verify-game-static-delivery',title:'浏览器验收',status:'failed'}]};
 const facts=Object.fromEntries(recoveryFacts(entry,null));
 assert.equal(facts['发布提交'],entry.releaseCommit);
 assert.match(facts['失败步骤'],/verify-game-static-delivery/);
 assert.match(facts['切换证据'],/已完成/);
 assert.match(facts['数据库迁移'],/2 个脚本/);
 assert.match(facts['尚待复核'],/双网关/);
 entry.stepSummary[1].logs.pop();
 assert.match(Object.fromEntries(recoveryFacts(entry,null))['数据库迁移'],/数量未确认/);
 entry.stepSummary=[{key:'commit-game-cutover',status:'pending'}];
 entry.completedStepKeys=['commit-game-cutover'];
 const unrelated={latestHistory:{...entry,id:'other',firstFailure:{stepKey:'wrong'}}};
 const missing=Object.fromEntries(recoveryFacts(entry,unrelated));
 assert.equal(missing['切换证据'],undefined);
 assert.equal(missing['数据库迁移'],undefined);
 assert.equal(missing['失败步骤'],'');
});

test('analysis, plan and commit errors stay distinct and obsolete analysis cannot replace recovery',async()=>{
 const h=previewHarness(),c=h.context,source=appSource(),blocks=[];
 Object.assign(c,{configLoadRequestId:1,releaseTarget:{value:'game'},inputs:{releaseTarget:'game',appTag:'v1'},
   renderChangeAnalysis(){throw Error('stale analysis rendered');},loadBranches:async()=>{},
   blockRecovery(message){blocks.push(message);c.recoveryBlocked=true;c.invalidatePlanRequest();}});
 vm.runInContext(source.slice(source.indexOf('  async function loadChangeAnalysis('),source.indexOf('  async function loadRemoteTag(')),c);
 const old=c.loadChangeAnalysis(true);
 const refresh=c.refreshPlanForGitSelection('refresh');
 h.calls[1].resolve({});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(h.calls[2].url,'/api/changes');
 h.calls[2].reject(Error(recoveryMessage));
 await refresh;
 assert.match(blocks[0],/提交列表已刷新，变化分析受阻/);
 h.calls[0].resolve({targets:{}});assert.equal(await old,true);
 assert.equal(await c.plan(),null);assert.equal(h.calls.length,3);
 c.recoveryBlocked=false;
 const plan=c.plan();h.calls[3].reject(Error(recoveryMessage));await plan;
 assert.match(blocks[1],/计划生成受阻/);
 c.recoveryBlocked=false;
 const failed=c.refreshPlanForGitSelection('refresh');
 h.calls[4].reject(Error('git offline'));await failed;
 assert.match(h.statuses.at(-1)[0],/^提交刷新失败/);
 const analysis=c.loadChangeAnalysis(true);
 h.calls[5].reject(Error('bad diff'));await analysis;
 assert.match(h.statuses.at(-1)[0],/^变化分析失败/);
 assert.equal(blocks.length,2);
});

test('read-only recovery discards plans and details, ignores stale history and blocks every game mode',async()=>{
 const h=previewHarness(),c=h.context,source=appSource(),nodes={},rows=[];
 const node=id=>nodes[id]??={replaceChildren(){},append(dt,dd){rows.push([dt.textContent,dd.textContent]);}};
 Object.assign(c,{releaseTarget:{value:'game'},inputs:{releaseTarget:'game',dryRun:true,appTag:'v1'},
   configLoadRequestId:1,feedback:{classList:{toggle(){}}},outcomeData:null,renderLogs(){},renderExecutionState(){},
   renderChangeAnalysis(){},document:{getElementById:node,createElement:()=>({})}});
 c.pipeline.replaceChildren=()=>{};
 c.fields.changeAnalysis={};
 vm.runInContext(source.slice(source.indexOf('  function discardPreview('),source.indexOf('  async function loadConfig('))+
   source.slice(source.indexOf('  function showExecutionFeedback('),source.indexOf('  function invalidatePlanRequest()'))+
   source.slice(source.indexOf('  async function execute()'),source.indexOf('  async function resumeActiveJob(')),c);
 const pending=c.plan();
 c.currentPlan={previewId:'old'};c.selectedDetail={key:'old'};c.previewInputs=JSON.stringify(c.inputs);
 c.blockRecovery('blocked');
 assert.equal(c.currentPlan,null);assert.equal(c.selectedDetail,null);assert.equal(c.previewInputs,'');
 assert.equal(node('execute-btn').disabled,true);assert.equal(h.calls[0].options.signal.aborted,true);
 h.calls[0].resolve({previewId:'obsolete'});await pending;assert.deepEqual(h.rendered,[]);
 const read=c.readRecovery();
 const item={releaseTarget:'game',dryRun:false,id:'wanted',status:'RECOVERY_REQUIRED'};
 h.calls[2].resolve({items:[{...item,releaseTarget:'forum',id:'forum'},{...item,dryRun:true,id:'dry'},item]});
 await read;
 h.calls[1].resolve({items:[{...item,id:'stale'}]});await new Promise(resolve=>setImmediate(resolve));
 assert.equal(c.recoveryRecord.id,'wanted');assert.equal(rows[0][1],'wanted');
 for(const dryRun of [true,false]){
   c.inputs.dryRun=dryRun;c.currentPlan={previewId:'old'};c.previewInputs=JSON.stringify(c.inputs);
   await c.execute();assert.equal(c.checkExecutionPreview(c.inputs),false);
 }
 assert.equal(c.checkExecutionPreview({releaseTarget:'forum'}),true);
 const unavailable=c.readRecovery();h.calls[3].reject(Error('offline'));await unavailable;
 assert.equal(c.recoveryRecord,null);assert.match(node('recovery-note').textContent,/历史读取失败/);
 assert.deepEqual(h.calls.slice(1).map(x=>[x.url,x.options]),Array(3).fill(['/api/history?page=1&limit=10',undefined]));
});

test('failure facts and recovery stay visible ahead of optional semantic scores',()=>{
 const app=fs.readFileSync(path.join(__dirname,'../public/app.js'),'utf8');
 const context={escapeHtml:value=>String(value).replaceAll('<','&lt;')};
 vm.runInNewContext(app.slice(app.indexOf('  function failureMarkup('),app.indexOf('  function renderHistory(')),context);
 const html=context.diagnosticMarkup({title:'发布失败',firstFailure:{title:'验证源码 <测试>'},
  failureHint:{text:'连接引擎失败',action:'检查引擎'},rollback:{text:'尚未部署'},
  semantic:{status:'AVAILABLE',category:'模型类别',scores:[{label:'辅助',score:0.99}]}});
 const visible=html.split('<details')[0];
 assert.match(visible,/连接引擎失败.*失败步骤：验证源码 &lt;测试>.*检查引擎.*尚未部署/s);
 assert.doesNotMatch(visible,/模型类别|99.0%|<测试>/);
 assert.match(html,/语义辅助判断.*模型类别.*99.0%/s);
});
