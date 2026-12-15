const crypto = require('node:crypto');
const {createPlanSourceReader} = require('./releasePlanSources');
const file = 'release/publisher/game-execution.json';

function check(ok, detail) {
  if (!ok) throw new Error(file + ' — ' + detail);
}

function fields(value, names) {
  check(value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === names.length && names.every(k => Object.hasOwn(value,k)),
    '需要且只接受字段 ' + names.join(', '));
}

function list(value, pattern, label) {
  check(Array.isArray(value) && value.length > 0 && new Set(value).size === value.length
    && value.every(s => typeof s === 'string' && pattern.test(s) && !s.split('/').includes('..')), label);
}

function validateGatewayProbePath(value) {
  check(typeof value === 'string' && value.length <= 512
    && /^(?:\/[A-Za-z0-9_-][A-Za-z0-9_.-]*)+$/.test(value)
    && !value.includes('..'), 'gatewayProbePath 必须是规范的公开资源路径');
  return value;
}

function validate(data) {
  fields(data, ['version','target','gateway','gatewayProbePath','scope','baseline','cutover','standby','rehearsal','admission',
    'prepare','image','deploy','results']);
  check(data.version === 2 && data.target === 'game' && data.gateway === 'game-static', '不支持的版本、目标或网关');
  validateGatewayProbePath(data.gatewayProbePath);
  fields(data.scope, ['paths','prefixes']);
  list(data.scope.paths, /^[\w][\w./-]*$/, 'scope.paths');
  list(data.scope.prefixes, /^[\w][\w./-]*\/$/, 'scope.prefixes');
  fields(data.baseline, ['commit','status','completed','evidence']);
  check(typeof data.baseline.commit === 'string' && /^[a-f0-9]{40}$/.test(data.baseline.commit)
    && !/^0+$/.test(data.baseline.commit), '缺少明确的生产基线 SHA');
  fields(data.admission, ['direction','modes','checks','guards']);
  check(data.admission.direction === 'forward', '不支持的发布方向');
  list(data.admission.modes, /^(image|deploy)$/, '未授权发布模式');
  list(data.admission.guards, /^(database-impact|jpa-schema|cutover-contract)$/, '未知或重复的准入门禁');
  check(data.admission.guards.length === 3, '缺少数据库或切换安全门禁');
  list(data.admission.checks, /^[a-z][a-z0-9.-]*$/, '缺少或重复的检查声明');
  check(['keys','keys-or-summary'].includes(data.baseline.evidence) && data.baseline.status === 'EXECUTED', '未知基线状态');
  const key = /^[a-z][a-z0-9.-]*$/;
  list(data.baseline.completed, key, 'baseline.completed');
  check(data.baseline.completed.includes('final-runtime-check'), '基线必须包含最终运行验收');
  check(data.scope.prefixes.some(p => 'scripts/migration/'.startsWith(p)), '迁移目录必须纳入范围');
  check(['online','technology','codegraph'].includes(data.cutover) && typeof data.standby === 'boolean'
    && [null,'rehearse-game-static-assets'].includes(data.rehearsal), '不支持的切换或演练指令');
  for (const mode of ['prepare','image','deploy']) list(data[mode], key, mode);
  for (const mode of ['image','deploy']) list([...data.prepare,...data[mode]], key, '重复步骤 ' + mode);
  check(![...data.prepare,...data.image,...data.deploy].includes('rehearse-game-static-assets'),
    '演练不能混入正式动作');
  const r = data.results;
  fields(r, ['command','plugin','markers','complete','failure','cancel','afterWrite','rollback','retry','interrupt']);
  check(r.command === 'exit-zero' && r.plugin === 'release-candidate-validation/v1'
    && r.complete === 'EXECUTED' && r.failure === 'ERROR' && r.cancel === 'CANCELLED'
    && r.interrupt === 'INTERRUPTED' && r.afterWrite === 'RECOVERY_REQUIRED' && r.rollback === 'stop' && r.retry === 'stop', '不支持的结果或恢复协议');
  check(r.markers && !Array.isArray(r.markers) && typeof r.markers === 'object'
    && Object.keys(r.markers).length > 0, '缺少成功证据');
  for (const key of ['commit-game-cutover','final-runtime-check'])
    check(Object.hasOwn(r.markers, key), '缺少切换或运行证据 ' + key);
  check(data.baseline.completed.every(key => data.prepare.includes(key) || data.deploy.includes(key)), '基线步骤未声明');
  for (const [id, marker] of Object.entries(r.markers)) {
    check([...data.prepare,...data.image,...data.deploy].includes(id)
      && typeof marker === 'string' && /^[a-z][a-z0-9_]*=PASS$/.test(marker), '未知证据 ' + id);
  }
  return data;
}

function load(root, commit) {
  check(/^[a-f0-9]{40}$/.test(commit), '需要完整 master 提交');
  const raw = createPlanSourceReader(root, commit)(file, true);
  check(Buffer.byteLength(raw) <= 65536, '清单过大');
  const data = validate(JSON.parse(raw));
  return {...data, commit, sha256: crypto.createHash('sha256').update(raw).digest('hex')};
}

function matches(scope, filePath) {
  const name = filePath.replace(/\\/g, '/');
  return scope.paths.includes(name) || scope.prefixes.some(p => name.startsWith(p));
}

function instructions(policy, deploy, rehearsal) {
  const mode = deploy ? 'deploy' : 'image';
  check(policy.admission.modes.includes(mode), '资材未授权模式 ' + mode);
  check(!rehearsal || policy.rehearsal, '资材未授权演练');
  return [...policy.prepare, ...policy[mode], ...(rehearsal ? [policy.rehearsal] : [])];
}

function bind(policy, steps, deploy, rehearsal) {
  const ids = instructions(policy, deploy, rehearsal);
  const adapters = new Map(steps.map(s => [s.key,s]));
  check(adapters.size === steps.length, '重复能力');
  check(new Set(ids).size === ids.length, '重复步骤');
  // A capability is not an instruction. Only declared IDs enter the plan.
  const required = steps.filter(step => step.productionAction || step.safetyRequired);
  check(required.every(step => ids.includes(step.key)), '缺少必要安全步骤 ' +
    required.filter(step => !ids.includes(step.key)).map(step => step.key).join(', '));
  const ordered = ids.map(id => {
    const step = adapters.get(id);
    check(step && !step.recoveryOnly, '能力未知或与本次资材冲突 ' + id);
    if (Object.hasOwn(policy.results.markers,id)) check(step.executable, '步骤不能提供证据 ' + id);
    return step;
  });
  // Preserve write ordering and isolation. Read-only checks may move within a phase.
  const writes = seq => seq.filter(s => s.productionAction).map(s => s.key);
  check(JSON.stringify(writes(ordered)) === JSON.stringify(writes(steps)), '生产动作缺失或顺序冲突');
  const barriers = ['git-status-before-update','validate-release-input','git-fetch','git-update',
    'capture-release-commit','validate-release-impact-checklist','validate-game-sso-source','validate-game-source-impact',
    'test-game-backend','build-image','build-game-static-assets','validate-game-image','publish-image'];
  let previous = -1;
  for (const id of barriers) {
    check(ids.indexOf(id) > previous, '候选身份或构建依赖冲突 ' + id);
    previous = ids.indexOf(id);
  }
  for (const step of ordered) {
    if (step.rehearsal) continue;
    const phase = seq => writes(seq.slice(0,seq.indexOf(step))).length;
    check(phase(ordered) === phase(steps), '步骤跨越写入边界 ' + step.key);
  }
  if (deploy) {
    check(ids.indexOf('pre-deploy-checklist') > ids.indexOf('backup-game-release')
      && ids.indexOf('update-remote-compose') > ids.indexOf('pre-deploy-checklist'), '备份或切换顺序冲突');
    for (const id of ['game-database-preflight','verify-game-static-assets-predeploy','pre-deploy-checklist'])
      check(ids.includes(id), '缺少部署安全步骤 ' + id);
  }
  check(!deploy || (ids.indexOf('commit-game-cutover') > ids.indexOf('deploy-stack')
    && ids.indexOf('final-runtime-check') > ids.indexOf('commit-game-cutover')), '缺少切换或验收证据');
  check(!deploy || ids.indexOf('verify-game-static-delivery') > ids.indexOf('final-runtime-check'), '交付验收顺序冲突');
  return ordered;
}

function evidence(marker, output) {
  const prefix = marker.split('=')[0] + '=';
  const values = output.split(/\r?\n/).map(line => line.trim().split(/\s+/)[0]).filter(v => v.startsWith(prefix));
  check(values.length === 1 && values[0] === marker, '缺失或冲突的证据 ' + marker);
}

function baseline(history, policy) {
  // The material names the commit. Do not search backwards for a passing alternative.
  let entry;
  for (const item of history) {
    if (item?.releaseTarget !== 'game' || item.dryRun === true) continue;
    check(item.status !== policy.results.afterWrite, '现场恢复未完成，禁止自动重试');
    if (item.includeStackDeploy === true && item.status === policy.baseline.status) {
      entry = item;
      break;
    }
  }
  if (!entry) return null;
  check(entry.releaseCommit === policy.baseline.commit, '资材指定的生产基线与现场记录不一致');
  check(entry.dryRun === false && /^[a-f0-9]{40}$/.test(entry.releaseCommit)
    && (!entry.gameExecution || entry.gameExecution.commit === entry.releaseCommit), '基线身份不完整');
  let keys = entry.completedStepKeys;
  if (keys === undefined && policy.baseline.evidence === 'keys-or-summary' && Array.isArray(entry.stepSummary)) {
    keys = entry.stepSummary.filter(step => step.status === 'done').map(step => step.key);
  }
  check(Array.isArray(keys) && new Set(keys).size === keys.length
    && policy.baseline.completed.every(key => keys.includes(key)), '最近成功记录缺少必要的完成证据');
  return entry;
}

function assertAdmission(policy, analysis) {
  const target = analysis.targets.game;
  check(target.baselineCommit === policy.baseline.commit, '基线身份不匹配');
  check(target.direction === policy.admission.direction && target.changedPaths.length > 0,
    '目标不符合资材的前向发布条件 ' + target.direction);
}

function checkSelection(policy, assessment) {
  const keys = new Set(assessment.requiredChecks.map(check => check.stepKey));
  check(keys.size === assessment.requiredChecks.length && keys.size === policy.admission.checks.length && policy.admission.checks.every(id => keys.has(id)),
    '资材与影响评估检查集合不一致');
}

module.exports = {validateGatewayProbePath, instructions, assertAdmission, checkSelection, baseline, load, validate, matches, bind, evidence};
