const test = require('node:test');
const assert = require('node:assert/strict');
const {buildReleaseDiagnostics, addSemanticDiagnosis, modelEvidence, parseScores} = require('../src/releaseDiagnostics');

const env = {RELEASE_PUBLISHER_JEV_BASE_URL: 'http://127.0.0.1:1234/v1',
  RELEASE_PUBLISHER_JEV_MODEL: 'fixture-model', RELEASE_PUBLISHER_JEV_API_KEY: 'fixture-key'};
const step = (key, status, logs = []) => ({key, title: key, status, logs});
const result = (status, steps, extra = {}) => ({status, plan: {releaseTarget: 'game', steps}, logs: [], ...extra});
const response = (values = [-3, -0.1, -5, -6], winner = 'B') => ({choices: [{message: {content: winner},
  logprobs: {content: [{token: winner, top_logprobs: values.map((logprob, i) => ({token: 'ABCD'[i], logprob}))}]}}]});
const failed = () => buildReleaseDiagnostics(result('ERROR', [step('apply-database-migrations', 'failed', ['ERROR: migration failed'])]));

test('successful warning is visible; command templates and zero warning counts are not findings', () => {
  const clean = buildReleaseDiagnostics(result('EXECUTED', [step('cleanup', 'done', [
    '[RUN] echo WARNING: test\necho ERROR: test', 'post_release_container_cleanup=PASS warnings=0'
  ])]));
  assert.equal(clean.outcome, 'SUCCESS');
  const warned = buildReleaseDiagnostics(result('EXECUTED', [step('cleanup', 'done', ['post_release_container_cleanup=WARNING'])]));
  assert.equal(warned.outcome, 'SUCCESS_WITH_WARNINGS');
  assert.equal(warned.observations[0].warning, true);
  const suspicious = buildReleaseDiagnostics(result('EXECUTED', [step('check', 'done', ['ERROR: diagnostic output'])]));
  assert.equal(suspicious.outcome, 'SUCCESS_WITH_WARNINGS');
  assert.match(suspicious.summary, /复核/);
});

test('database failure before deployment never claims all production state was untouched', () => {
  const diagnosis = failed();
  assert.equal(diagnosis.outcome, 'FAILED');
  assert.equal(diagnosis.rollback.code, 'BEFORE_DEPLOY');
  assert.equal(diagnosis.firstFailure.stepKey, 'apply-database-migrations');
  assert.match(diagnosis.rollback.text, /前置动作/);
});

test('first failure survives rollback failure and retained-history truncation', () => {
  const diagnosis = buildReleaseDiagnostics(result('RECOVERY_REQUIRED', [
    step('commit-game-cutover', 'failed', ['ERROR: unhealthy']),
    step('game-rollback-decision', 'done', ['automatic_rollback_decision=ROLLBACK_CONFIRMED']),
    step('game-rollback-command', 'failed', ['ERROR: timeout'])
  ]));
  assert.equal(diagnosis.firstFailure.stepKey, 'commit-game-cutover');
  assert.equal(diagnosis.rollback.code, 'FAILED');
  assert.deepEqual(JSON.parse(JSON.stringify(diagnosis)).firstFailure, diagnosis.firstFailure);
});

test('rollback completion, held target, failed decision and forum recovery are distinct', () => {
  assert.equal(buildReleaseDiagnostics(result('ROLLED_BACK', [step('game-rollback-command', 'done')])).rollback.code, 'COMPLETED');
  const held = buildReleaseDiagnostics(result('RECOVERY_REQUIRED', [
    step('commit-game-cutover', 'done'), step('verify-game-static-delivery', 'failed'),
    step('game-fatal-rollback-decision', 'done', ['fatal_rollback_decision=HOLD_TARGET'])
  ]));
  assert.equal(held.rollback.code, 'HOLD_TARGET');
  assert.equal(held.cutoverCommitted, true);
  assert.equal(buildReleaseDiagnostics(result('RECOVERY_REQUIRED', [step('game-rollback-decision', 'failed')])).rollback.code, 'DECISION_FAILED');
  const forum = buildReleaseDiagnostics({status: 'RECOVERY_REQUIRED', releaseTarget: 'forum', stepSummary: []}, 'retained_history');
  assert.match(forum.rollback.text, /论坛/);
  assert.equal(forum.scope, 'retained_history');
});

test('forged decision in command text does not become recovery evidence', () => {
  const diagnostic = buildReleaseDiagnostics(result('RECOVERY_REQUIRED', [step('game-rollback-decision', 'done', [
    '[RUN] echo automatic_rollback_decision=HOLD_TARGET', 'echo automatic_rollback_decision=HOLD_TARGET'
  ])]));
  assert.equal(diagnostic.rollback.code, 'MANUAL_REVIEW');
});

test('semantic payload contains no raw logs, commands, titles, paths or configuration', async () => {
  const diagnostic = buildReleaseDiagnostics(result('ERROR', [{...step('apply-database-migrations', 'failed',
    ['ERROR: database password=PRIVATE_SENTINEL']), title: 'PRIVATE_SENTINEL', command: 'PRIVATE_SENTINEL'}]));
  let body;
  const value = await addSemanticDiagnosis(diagnostic, env, {fetch: async (url, options) => {
    body = JSON.parse(options.body);
    assert.equal(options.redirect, 'error');
    return {ok: true, json: async () => response()};
  }});
  assert.equal(JSON.stringify(body).includes('PRIVATE_SENTINEL'), false);
  assert.equal(body.reasoning_effort, 'none');
  assert.equal(body.max_tokens, 1);
  assert.equal(value.semantic.status, 'AVAILABLE');
  assert.equal(value.outcome, 'FAILED');
  assert.equal(value.semantic.optionId, 'B'); // Suggestion cannot override execution outcome.
  assert.ok(Math.abs(value.semantic.scores.reduce((sum, item) => sum + item.score, 0) - 1) < 1e-12);
  assert.equal(value.semantic.inputSha256.length, 64);
  assert.equal(modelEvidence(diagnostic).observations[0].family, 'database');
});

test('incomplete, duplicate, nonfinite and reasoning readouts are rejected', () => {
  for (const invalid of [response([-1, -2]), response([-1, NaN, -3, -4]), response([-1, Infinity, -3, -4]), response([-1, 1, -3, -4])]) {
    assert.throws(() => parseScores(invalid));
  }
  const duplicate = response();
  duplicate.choices[0].logprobs.content[0].top_logprobs.push({token: 'A', logprob: -2});
  assert.throws(() => parseScores(duplicate));
  const reasoning = response(); reasoning.choices[0].message.reasoning = 'thinking';
  assert.throws(() => parseScores(reasoning));
  const multi = response(); multi.choices[0].logprobs.content.push(multi.choices[0].logprobs.content[0]);
  assert.throws(() => parseScores(multi));
});

test('missing candidates remain unavailable instead of inventing zero scores', async () => {
  const value = await addSemanticDiagnosis(failed(), env, {fetch: async () => ({ok: true, json: async () => response([-1, -2])})});
  assert.equal(value.semantic.code, 'INCOMPLETE_SCORES');
  assert.equal(value.outcome, 'FAILED');
});

test('timeout covers stalled fetch and stalled response body', async () => {
  for (const fetch of [async () => new Promise(() => {}), async () => ({ok: true, json: () => new Promise(() => {})})]) {
    const value = await addSemanticDiagnosis(failed(), {...env, RELEASE_PUBLISHER_JEV_TIMEOUT_MS: '100'}, {fetch});
    assert.equal(value.semantic.code, 'TIMEOUT');
    assert.equal(value.rollback.code, 'BEFORE_DEPLOY');
  }
});

test('network errors and API error bodies never expose credentials or modify outcome', async () => {
  for (const fetch of [async () => { throw new Error('PRIVATE_SENTINEL'); }, async () => ({ok: false, json: async () => {throw new Error('must not read error body');}})]) {
    const value = await addSemanticDiagnosis(failed(), env, {fetch});
    assert.equal(value.semantic.code, 'REQUEST_FAILED');
    assert.equal(JSON.stringify(value).includes('PRIVATE_SENTINEL'), false);
    assert.equal(value.outcome, 'FAILED');
  }
});

test('clean success, dry run and missing configuration make no remote call', async () => {
  const options = {fetch: async () => { throw new Error('unexpected request'); }};
  for (const status of ['EXECUTED', 'DRY_RUN']) {
    assert.equal((await addSemanticDiagnosis(buildReleaseDiagnostics(result(status, [])), env, options)).semantic.status, 'NOT_NEEDED');
  }
  assert.equal((await addSemanticDiagnosis(failed(), {}, options)).semantic.status, 'NOT_CONFIGURED');
});

test('closed vocabulary prevents arbitrary persisted metadata from becoming model input', () => {
  const diagnostic = failed();
  diagnostic.outcome = 'PRIVATE_SENTINEL';
  diagnostic.rollback.code = 'PRIVATE_SENTINEL';
  diagnostic.scope = 'PRIVATE_SENTINEL';
  Object.assign(diagnostic.observations[0], {id: 'PRIVATE_SENTINEL', family: 'PRIVATE_SENTINEL',
    status: 'PRIVATE_SENTINEL', signals: ['PRIVATE_SENTINEL', 'database']});
  const evidence = modelEvidence(diagnostic);
  assert.equal(JSON.stringify(evidence).includes('PRIVATE_SENTINEL'), false);
  assert.deepEqual(evidence.observations[0].signals, ['database']);
});

test('protected credential load failure is explicit and does not trigger inference', async () => {
  const diagnostic = await addSemanticDiagnosis(failed(), {RELEASE_PUBLISHER_JEV_CONFIG_ERROR: 'true'});
  assert.equal(diagnostic.semantic.code, 'INVALID_CONFIG');
  assert.equal(diagnostic.outcome, 'FAILED');
});

const {displayDiagnostics} = require('../src/releaseDiagnostics');
const sourceKey = 'validate-game-source-impact';
const probe = String.raw`PLUGIN_CANDIDATE_BLOCKED: Command failed: C:\Program Files\Docker\Docker\resources\bin\docker.exe info --format {{.ID}}|{{.OSType}}`;
const pipe = 'failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine; check if the path is correct and if the daemon is running: open //./pipe/dockerDesktopLinuxEngine: ';
const missing = pipe + 'The system cannot find the file specified.';
const sourceFailure = (...logs) => buildReleaseDiagnostics(result('ERROR',[step(sourceKey,'failed',logs)]));

test('first local Docker probe supplies safe facts independently of the model', async () => {
  const diagnostic = sourceFailure('ERROR: '+probe+'\r\n'+missing,'password=PRIVATE_VALUE');
  assert.equal(diagnostic.summary,'无法连接本机 Docker Desktop 的 Linux 引擎');
  assert.match(diagnostic.nextAction,/启动 Docker Desktop.*Linux 引擎.*docker info/);
  assert.equal(diagnostic.firstFailure.stepKey,sourceKey);
  assert.equal(diagnostic.rollback.code,'BEFORE_DEPLOY');
  const scored = await addSemanticDiagnosis(diagnostic,env,{fetch:async()=>({ok:true,json:async()=>response()})});
  assert.equal(scored.semantic.status,'AVAILABLE');
  assert.deepEqual(scored.failureHint,diagnostic.failureHint);
  assert.deepEqual(modelEvidence(diagnostic),modelEvidence(sourceFailure('ERROR: unknown')));
  assert.doesNotMatch(JSON.stringify(scored),/PRIVATE_VALUE|Command failed|\.exe|npipe|OSType|Program Files/);
});

test('only matching endpoint, operation and permission evidence yields local guidance',()=>{
  for(const [lines,code] of [
    [[probe,pipe+'Access is denied.'],'DESKTOP_ACCESS'],
    [[probe,'failed to connect to the docker API at tcp://PRIVATE_VALUE:2376; connection refused'],'DOCKER_ENDPOINT'],
    [[probe.replace('info','--context remote info'),missing],'DOCKER_ENDPOINT'],
    [[probe.replace('info','info --host ssh://PRIVATE_VALUE'),missing],'DOCKER_ENDPOINT'],
    [['Cannot connect to the Docker daemon at unix:///var/run/docker.sock.'],'DOCKER_ENDPOINT'],
    [['permission denied while trying to connect to the Docker daemon socket'],'DOCKER_ACCESS'],
    [['PLUGIN_CANDIDATE_BLOCKED: spawn docker ENOENT'],'DOCKER_MISSING'],
    [['login@PRIVATE_VALUE: Permission denied (publickey).'],'SSH_AUTH'],
    [['ssh: connect to host PRIVATE_VALUE port 22: Connection refused'],'SSH_REFUSED'],
    [['write /PRIVATE_VALUE: no space left on device'],'NO_SPACE'],
    [[probe],'UNKNOWN'],[['[RUN] '+probe+'\n'+missing],'UNKNOWN'],
    [['[VALIDATE] '+probe+'\n'+missing],'UNKNOWN'],[['echo '+missing],'UNKNOWN'],
    [['ERROR: PRIVATE_VALUE dockerDesktopLinuxEngine'],'UNKNOWN']
  ]){
    const hint=sourceFailure(...lines).failureHint;
    assert.equal(hint.code,code);
    assert.doesNotMatch(JSON.stringify(hint),/PRIVATE_VALUE|启动 Docker Desktop|npipe|Command failed/);
  }
  const remote=buildReleaseDiagnostics(result('ERROR',[step('read-remote-compose','failed',[probe,missing])]));
  assert.equal(remote.failureHint.code,'DOCKER_ENDPOINT');
});

test('success, other steps, rollback output and aggregate logs cannot supply the cause',()=>{
  const logs=[probe,missing];
  const entries=[step(sourceKey,'done',logs),step('build-image','failed',['ERROR: unknown']),
    step('game-rollback-command','failed',logs)];
  const diagnostic=buildReleaseDiagnostics(result('RECOVERY_REQUIRED',entries,{logs}));
  assert.equal(diagnostic.firstFailure.stepKey,'build-image');
  assert.equal(diagnostic.failureHint.code,'UNKNOWN');
  assert.equal(diagnostic.rollback.code,'FAILED');
  assert.equal(diagnostic.outcome,'RECOVERY_REQUIRED');
  assert.equal(buildReleaseDiagnostics(result('EXECUTED',entries.slice(0,1))).failureHint,undefined);
});

test('legacy read supplements only the matching first failure without changing history or recovery',()=>{
  const stored=sourceFailure('ERROR: unknown');
  delete stored.failureHint;
  stored.summary='旧说明';
  const record={status:'ROLLED_BACK',diagnostics:{...stored,outcome:'ROLLED_BACK',rollback:{code:'COMPLETED',text:'回滚已确认'}},
    stepSummary:[step(sourceKey,'failed',[probe,missing])]};
  const before=JSON.stringify(record);
  const shown=displayDiagnostics(record);
  assert.equal(shown.scope,'retained_history');
  assert.equal(shown.failureHint.code,'DESKTOP_LINUX');
  assert.deepEqual(shown.rollback,record.diagnostics.rollback);
  assert.equal(shown.outcome,'ROLLED_BACK');
  assert.deepEqual(modelEvidence(JSON.parse(before).diagnostics),modelEvidence(record.diagnostics));
  assert.equal(JSON.stringify(record),before);
  assert.equal(displayDiagnostics({...record,diagnostics:null}).failureHint.code,'DESKTOP_LINUX');
  assert.equal(displayDiagnostics({...record,stepSummary:[step('other','failed',[probe,missing])]}).failureHint,undefined);
  assert.equal(displayDiagnostics({...record,stepSummary:[step(sourceKey,'failed',[])]}).failureHint.code,'UNKNOWN');
  const saved=sourceFailure(probe,missing);
  assert.equal(displayDiagnostics({...record,diagnostics:saved,stepSummary:[step(sourceKey,'failed',[])]}).failureHint.code,'DESKTOP_LINUX');
});

test('known startup causes and independent recovery instructions keep their own evidence',()=>{
  const login=step('validate-game-startup-contract','failed',['game_startup_contract=FAIL reason=missing_or_duplicate']);
  assert.equal(buildReleaseDiagnostics(result('ERROR',[login])).rootCause.code,'LOGIN_CONFIGURATION');
  const diagnostic=buildReleaseDiagnostics(result('RECOVERY_REQUIRED',[
    {...login,status:'done'},step(sourceKey,'failed',[probe,missing]),
    step('game-rollback-command','failed',['ERROR: rollback requires an immutable compatible image'])
  ]));
  assert.equal(diagnostic.failureHint.code,'DESKTOP_LINUX');
  assert.equal(diagnostic.rollback.code,'FAILED');
  assert.match(diagnostic.recoveryAction,/不要重放数据库恢复/);
});

test('raw stderr preceding identical plugin output refines live and saved generic Docker hints',()=>{
  const logs=['[START] source','[RUN] command','[RUNNING] waiting',missing,'[RUNNING] waiting',
    probe+'\n'+missing+'\n','ERROR: '+missing+'\n'+probe+'\n'+missing+'\n'];
  const live=sourceFailure(...logs);
  assert.equal(live.failureHint.code,'DESKTOP_LINUX');
  assert.equal(live.summary,'无法连接本机 Docker Desktop 的 Linux 引擎');
  assert.match(live.nextAction,/启动 Docker Desktop.*docker info/);
  const stored=sourceFailure(missing);
  assert.equal(stored.failureHint.code,'DOCKER_ENDPOINT');
  for(const diagnostics of [stored,{...stored,failureHint:undefined}]) {
    const record={status:'ERROR',diagnostics,stepSummary:[step(sourceKey,'failed',logs)]};
    const before=JSON.stringify(record);
    const shown=displayDiagnostics(record);
    assert.deepEqual(shown.failureHint,live.failureHint);
    assert.deepEqual(shown.rollback,stored.rollback);
    assert.equal(JSON.stringify(record),before);
  }
});

test('duplicate refinement requires the same pipe error and a local probe without intervening failures',()=>{
  const denied=pipe+'Access is denied.';
  const remote='failed to connect to the docker API at tcp://example.invalid:2376; connection refused';
  const remoteProbe=probe.replace('info','--context remote info');
  for(const [logs,expected] of [
    [[missing,probe,remote],'DOCKER_ENDPOINT'],
    [[missing,probe.replace('info','info -c other'),missing],'DOCKER_ENDPOINT'],
    [[remote,probe,missing],'DOCKER_ENDPOINT'],
    [[missing,remoteProbe,missing,probe,missing],'DOCKER_ENDPOINT'],
    [[remoteProbe,missing,probe,missing],'DOCKER_ENDPOINT'],
    [[missing,remote,probe,missing],'DOCKER_ENDPOINT'],
    [[missing,probe,denied],'DOCKER_ENDPOINT'],
    [[denied,probe,missing],'DOCKER_ACCESS'],
    [[denied,probe,denied],'DESKTOP_ACCESS'],
    [[missing,missing,probe,missing],'DESKTOP_LINUX'],
    [[missing,probe],'DOCKER_ENDPOINT'],
    [[missing,'[RUN] '+probe,missing],'DOCKER_ENDPOINT']
  ])assert.equal(sourceFailure(...logs).failureHint.code,expected);
  const saved=sourceFailure(missing);
  for(const logs of [[],[remote,probe,missing],[missing,remoteProbe,missing]]) {
    const record={status:'ERROR',diagnostics:saved,stepSummary:[step(sourceKey,'failed',logs)]};
    assert.equal(displayDiagnostics(record).failureHint.code,'DOCKER_ENDPOINT');
  }
  const record={status:'ERROR',diagnostics:sourceFailure(denied),stepSummary:[step(sourceKey,'failed',[missing,probe,missing])]};
  assert.equal(displayDiagnostics(record).failureHint.code,'DOCKER_ACCESS');
});
