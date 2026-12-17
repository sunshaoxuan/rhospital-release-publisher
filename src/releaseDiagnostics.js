const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

function loadProtectedDiagnosticConfig(repositoryRoot) {
  const file = path.join(repositoryRoot, '.service', 'semantic-diagnostics.clixml');
  if (!fs.existsSync(file)) return {};
  if (process.platform !== 'win32') return {RELEASE_PUBLISHER_JEV_CONFIG_ERROR: 'true'};
  const command = "$ErrorActionPreference='Stop'; $c=Import-Clixml -LiteralPath $env:RELEASE_DIAGNOSTICS_SECRET_PATH; @{ BaseUrl=[string]$c.BaseUrl; Model=[string]$c.Model; ApiKey=[Net.NetworkCredential]::new('', $c.ApiKey).Password } | ConvertTo-Json -Compress";
  const child = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
    windowsHide: true, encoding: 'utf8', timeout: 10000,
    env: {...process.env, RELEASE_DIAGNOSTICS_SECRET_PATH: file}
  });
  try {
    if (child.status !== 0) throw new Error('decrypt failed');
    const value = JSON.parse(child.stdout);
    if (!value.ApiKey || !value.BaseUrl || !value.Model) throw new Error('invalid config');
    return {RELEASE_PUBLISHER_JEV_BASE_URL: value.BaseUrl, RELEASE_PUBLISHER_JEV_MODEL: value.Model,
      RELEASE_PUBLISHER_JEV_API_KEY: value.ApiKey};
  } catch { return {RELEASE_PUBLISHER_JEV_CONFIG_ERROR: 'true'}; }
}

const OPTIONS = [
  {id: 'A', label: '发布流程或环境', description: 'Build, tests, migrations, configuration, transport or deployment pipeline needs investigation.'},
  {id: 'B', label: '上线版本运行异常', description: 'Post-deployment application, health, static assets or functional checks need investigation.'},
  {id: 'C', label: '维护警告', description: 'Release checks completed; only maintenance or cleanup warnings remain.'},
  {id: 'D', label: '证据不足', description: 'Available evidence is insufficient or conflicting; human verification is needed.'}
];
const SIGNALS = [
  ['database', /database|migration|flyway|数据库|迁移/i, '数据库或迁移相关输出'],
  ['transport', /connection refused|timed out|timeout|ssh:|scp:|connection reset|连接失败|超时/i, '连接或超时相关输出'],
  ['static_assets', /mime|javascript module|static.delivery|静态资源/i, '静态资源或 MIME 校验输出'],
  ['test_failure', /tests? failed|test failures|BUILD FAILURE|测试失败/i, '构建或测试失败输出'],
  ['runtime_health', /unhealthy|health.*fail|健康.*失败|rollout.*paused/i, '运行健康异常输出']
];
const OUTCOMES = {
  SUCCESS: ['发布检查完成', '本次计划中的步骤已经完成。'],
  SUCCESS_WITH_WARNINGS: ['发布检查完成，有待处理提示', '执行状态为成功；以下步骤仍有警告或异常文本，需要逐项复核。'],
  FAILED: ['发布失败', '执行在失败步骤停止；请先处理该步骤的证据。'],
  ROLLED_BACK: ['发布失败，回滚完成', '目标版本未通过检查，发布器已完成回滚命令及其校验。'],
  RECOVERY_REQUIRED: ['需要恢复复核', '执行未通过全部检查，当前现场需要人工复核。'],
  CANCELLED: ['执行已取消', '执行已停止，请结合切换与恢复记录确认现场。'],
  INTERRUPTED: ['执行已中断', '执行结果尚未确认，请先核对当前运行版本。'],
  DRY_RUN: ['计划演练完成', '这是 dry run 结果，不代表生产发布完成。'],
  UNKNOWN: ['结果待确认', '缺少受支持的终态证据。']
};

// Command text is not evidence that its embedded warning/error was emitted.
function outputLines(logs) {
  return (logs || []).filter(value => !/^\[(RUN|VALIDATE|CHECK)\]/.test(String(value)))
    .flatMap(value => String(value).split(/\r?\n/))
    .map(line => line.trim()).filter(line => line && !/^\[(START|DONE|RUNNING)\]/.test(line));
}

function stepFamily(key) {
  if (/rollback/.test(key)) return 'recovery';
  if (/cleanup/.test(key)) return 'cleanup';
  if (/migration|database/.test(key)) return 'database';
  if (/static|asset/.test(key)) return 'static_assets';
  if (/test|build|maven/.test(key)) return 'build_test';
  if (/upload|publish|transfer|load-image/.test(key)) return 'delivery';
  if (/runtime|verify|cutover|deploy/.test(key)) return 'runtime_check';
  return 'preparation';
}

// Local display vocabulary only. Keep these facts out of SIGNALS and modelEvidence.
const FAILURE_HINTS = {
  DESKTOP_LINUX: ['无法连接本机 Docker Desktop 的 Linux 引擎',
    '启动 Docker Desktop，检查 Linux 引擎是否已运行，再在发布器所在电脑运行 docker info，确认能看到 Server 信息。'],
  DESKTOP_ACCESS: ['当前账号无权访问本机 Docker Desktop 的 Linux 引擎',
    '检查发布器运行账号的 Docker Desktop 访问权限，用同一账号运行 docker info 验证。'],
  DOCKER_ENDPOINT: ['无法连接指定的 Docker 引擎',
    '检查发布器使用的 Docker 上下文、目标地址和引擎状态，再用相同配置运行 docker info。'],
  DOCKER_ACCESS: ['访问 Docker 引擎时权限被拒绝',
    '核对发布器运行账号和目标引擎的访问权限，再用相同配置运行 docker info。'],
  DOCKER_MISSING: ['发布器找不到 Docker 客户端',
    '检查 Docker 客户端安装位置和发布器运行账号的 PATH。'],
  SSH_AUTH: ['SSH 身份验证失败', '核对目标主机、登录账号和已授权的密钥。'],
  SSH_REFUSED: ['目标主机拒绝了 SSH 连接', '检查目标地址、SSH 端口和服务监听状态。'],
  NO_SPACE: ['写入失败，存储空间不足', '检查该步骤写入位置的可用空间和文件系统配额。'],
  UNMAPPED_PLUGIN_CHANGE: ['变更文件没有对应的插件检查', '请应用维护者核对插件覆盖范围和检查输入。'],
  UNKNOWN: ['现有证据不足，无法确定具体原因', '核对失败步骤的首条错误及其前后输出，分享前请先脱敏。']
};

function primaryFailure(step) {
  return step?.status === 'failed' && stepFamily(step.key || '') !== 'recovery';
}

function localInfoProbe(command) {
  return /^PLUGIN_CANDIDATE_BLOCKED:\s*Command failed:\s*(?:[A-Z]:\\[^\r\n]*\\)?docker(?:\.exe)?\s+info(?:\s|$)/i.test(command)
    && !/(?:--host|--context|\s-[Hc]|\b(?:tcp|ssh|https?):\/\/)/i.test(command);
}

function failureCode(step) {
  const lines = outputLines(Array.isArray(step.logs) ? step.logs : [])
    .map(line => line.replace(/^(?:ERROR:|\[ERROR\])\s*/i, ''));
  const source = ['validate-game-source-impact', 'validate-forum-source'].includes(step.key);
  for (const [index, line] of lines.entries()) {
    const docker = line.match(/^(?:failed to connect to the docker API at|cannot connect to the docker daemon at)\s+(\S+)/i);
    if (docker) {
      const denied = /access is denied|permission denied|访问被拒绝|拒绝访问/i.test(line);
      const localPipe = /^npipe:\/{4}\.\/pipe\/dockerDesktopLinuxEngine[;,.]?$/i.test(docker[1]);
      if (source && localPipe) {
        const previous = lines[index - 1] || '';
        if (localInfoProbe(previous)) return denied ? 'DESKTOP_ACCESS' : 'DESKTOP_LINUX';
        // stderr may arrive before the plugin repeats the same error with its command.
        // Never borrow a probe across a different message or a conflicting command.
        if (!/^PLUGIN_CANDIDATE_BLOCKED:/i.test(previous)) {
          let next = index + 1;
          while (lines[next] === line) next++;
          if (lines[next + 1] === line && localInfoProbe(lines[next])) {
            return denied ? 'DESKTOP_ACCESS' : 'DESKTOP_LINUX';
          }
        }
      }
      return denied ? 'DOCKER_ACCESS' : 'DOCKER_ENDPOINT';
    }
    if (/^permission denied while trying to connect to the docker (?:daemon|API)\b/i.test(line)) return 'DOCKER_ACCESS';
    if (source && /^PLUGIN_CANDIDATE_BLOCKED:\s*spawn(?:Sync)? (?:docker(?:\.exe)?|[A-Z]:\\.*\\docker\.exe) ENOENT$/i.test(line)) return 'DOCKER_MISSING';
    if (source && /^PLUGIN_CANDIDATE_BLOCKED:\s*UNMAPPED_PLUGIN_CHANGE: /i.test(line)) return 'UNMAPPED_PLUGIN_CHANGE';
    if (/^(?:\S+@\S+: )?Permission denied \((?:publickey|password|keyboard-interactive)[^)]*\)\.?$/i.test(line)) return 'SSH_AUTH';
    if (/^ssh: connect to host \S+ port \d+: Connection refused$/i.test(line)) return 'SSH_REFUSED';
    if (/^(?:write |failed to write |ENOSPC: ).*\bno space left on device\b/i.test(line)) return 'NO_SPACE';
  }
  return 'UNKNOWN';
}

function explainFailure(code) {
  const [text, action] = FAILURE_HINTS[code];
  return {code, text, action};
}

// History is also used for recovery. Never edit the stored object or replace its decision.
function displayDiagnostics(record) {
  const stored = record.diagnostics;
  if (!['ERROR', 'ROLLED_BACK', 'RECOVERY_REQUIRED'].includes(record.status)) return stored;
  const steps = Array.isArray(record.stepSummary) ? record.stepSummary : [];
  const failed = steps.find(primaryFailure);
  if (!failed) return stored;
  if (!stored) return buildReleaseDiagnostics(record, 'retained_history');
  const key = stored.firstFailure?.stepKey || stored.firstFailure?.key;
  if (key && key !== failed.key) return stored;
  const saved = stored.failureHint?.code;
  let code = saved;
  if (!Object.hasOwn(FAILURE_HINTS, saved) || saved === 'UNKNOWN') code = failureCode(failed);
  else if (saved === 'DOCKER_ENDPOINT') {
    const observed = failureCode(failed);
    if (observed === 'DESKTOP_LINUX' || observed === 'DESKTOP_ACCESS') code = observed;
  }
  if (code === 'UNKNOWN' && stored.rootCause) return stored;
  const hint = explainFailure(code);
  const firstFailure = {...stored.firstFailure, stepKey:failed.key, status:'failed',
    title:stored.firstFailure?.title || failed.title || failed.key};
  return {...stored, firstFailure,
    failureHint:hint, summary:hint.text, nextAction:hint.action, scope:stored.failureHint ? stored.scope : 'retained_history'};
}

function buildReleaseDiagnostics(result, scope = 'execution') {
  const steps = result.plan?.steps || result.stepSummary || [];
  const observations = [];
  for (const step of steps) {
    const lines = outputLines(step.logs);
    const signals = SIGNALS.filter(([, regex]) => lines.some(line => regex.test(line))).map(([id]) => id);
    const warning = lines.some(line => /(^|\s)(WARNING:|WARN:|\[WARN(?:ING)?\])|post_release_container_cleanup=WARNING/i.test(line));
    const errorText = lines.some(line => /(^|\s)(ERROR:|\[ERROR\])/.test(line));
    if (['failed', 'cancelled', 'interrupted'].includes(step.status) || warning || errorText) {
      observations.push({id: `E${observations.length + 1}`, stepKey: step.key,
        title: step.title || step.key, status: step.status, family: stepFamily(step.key || ''),
        warning, errorText, signals});
    }
  }
  const globalWarnings = outputLines(result.logs).some(line => /^(WARNING:|WARN:|\[WARN(?:ING)?\])/.test(line));
  const firstFailure = observations.find(item => item.status === 'failed' && item.family !== 'recovery') || null;
  const recoveryStep = steps.find(step => /rollback-command$/.test(step.key));
  const decisions = steps.filter(step => /rollback-decision$/.test(step.key));
  const decisionLines = decisions.flatMap(step => outputLines(step.logs));
  const confirmed = decisionLines.some(line => /^(?:fatal|automatic)_rollback_decision=ROLLBACK_CONFIRMED\s*$/.test(line));
  const held = decisionLines.some(line => /^(?:fatal|automatic)_rollback_decision=HOLD_TARGET\s*$/.test(line));
  const cutover = steps.find(step => step.key === 'commit-game-cutover');
  const cutoverCommitted = result.cutoverCommitted === true || cutover?.status === 'done';
  const deployAttempted = steps.some(step => ['deploy-stack', 'update-remote-compose', 'deploy-forum-compose'].includes(step.key)
    && ['done', 'failed', 'running', 'cancelled', 'interrupted'].includes(step.status));
  let rollback = {code: 'NOT_REQUIRED', text: '本次结果未要求执行回滚。'};
  if (recoveryStep?.status === 'failed') rollback = {code: 'FAILED', text: '回滚执行或校验失败，必须复核运行版本与服务健康。'};
  else if (result.status === 'ROLLED_BACK') rollback = {code: 'COMPLETED', text: '回滚步骤及其校验已完成。'};
  else if (held && confirmed) rollback = {code: 'CONFLICTING', text: '回滚决策记录相互冲突，必须人工复核。'};
  else if (held) rollback = {code: 'HOLD_TARGET', text: cutoverCommitted
    ? '已健康切换；致命故障复核未满足自动回滚条件，保留目标版本待复核。'
    : '复核记录要求保留目标版本，尚有失败检查待处理。'};
  else if (decisions.some(step => step.status === 'failed')) rollback = {code: 'DECISION_FAILED', text: '回滚复核本身失败，自动回滚未获确认，现场待复核。'};
  else if (result.status === 'RECOVERY_REQUIRED') rollback = {code: 'MANUAL_REVIEW', text: (result.releaseTarget || result.plan?.releaseTarget) === 'forum'
    ? '论坛已进入生产修改边界，现有规则要求人工复核备份与恢复操作。'
    : '恢复状态尚未闭合，请核对目标版本、检查结果和备份。'};
  else if (result.status === 'ERROR' && !deployAttempted) rollback = {code: 'BEFORE_DEPLOY', text: '尚未进入版本部署步骤；已执行的前置动作仍需结合失败步骤复核。'};
  const hasWarnings = globalWarnings || observations.some(item => item.warning || (item.errorText && item.status === 'done'));
  const outcome = result.status === 'EXECUTED' ? (hasWarnings ? 'SUCCESS_WITH_WARNINGS' : 'SUCCESS')
    : result.status === 'ERROR' ? 'FAILED' : Object.hasOwn(OUTCOMES, result.status) ? result.status : 'UNKNOWN';
  let [title, summary] = OUTCOMES[outcome];
  if (outcome === 'RECOVERY_REQUIRED' && rollback.code === 'FAILED') title = '回滚失败，需要恢复复核';
  if (outcome === 'RECOVERY_REQUIRED' && rollback.code === 'HOLD_TARGET') title = '目标版本保留，验收未通过';
  const actions = {
    database: '核对迁移失败语句、目标数据库归属、账号权限和已应用版本，再按迁移门禁处理。',
    static_assets: '核对失败资源的 HTTP 状态、Content-Type、入口引用和实际文件版本，确认浏览器能够加载。',
    build_test: '定位第一个构建或测试失败，修复后通过相同检查，再重新发布。',
    delivery: '核对镜像 TAG、传输结果、目标磁盘空间和镜像加载结果。',
    runtime_check: '核对目标镜像、运行副本、健康检查和失败功能的实际响应。',
    cleanup: '核对残留容器与清理日志，确认当前服务健康后单独处理维护问题。'
  };
  const nextAction = firstFailure ? `先查看「${firstFailure.title}」的原始日志。${actions[firstFailure.family] || '根据失败校验补充证据，再决定修复与重试。'}`
    : hasWarnings ? '逐项复核提示步骤；异常文本是否影响业务需要原始证据确认。'
      : outcome === 'SUCCESS' ? '本次计划检查已完成，按业务验收范围继续确认。' : summary;
  const failedStep = steps.find(primaryFailure);
  const evidenceLines = outputLines(failedStep?.logs);
  const startupFailure = failedStep?.key === 'validate-game-startup-contract' && evidenceLines.some(line => /^game_startup_contract=FAIL\b/.test(line));
  const startupRejected = startupFailure && evidenceLines.some(line => /^game_startup_contract=FAIL\b.*reason=(candidate_signing_checker_failed|missing_or_duplicate|below_minimum)\b/.test(line));
  const immutableFailure = steps.some(step => outputLines(step.logs).some(line =>
    /ERROR: rollback requires an immutable compatible image/.test(line)));
  const rootCause = startupRejected ? {code:'LOGIN_CONFIGURATION', text:'候选拒绝了实际登录签名配置：请核对既有配置来源、长度和冲突。'}
    : startupFailure ? {code:'LOGIN_PREFLIGHT_EVIDENCE',text:'候选登录签名预检未完成，或配置、镜像及策略身份发生变化。'} : null;
  const recoveryAction = immutableFailure
    ? '旧镜像引用未通过不可变身份检查。先运行 scripts/game-service-recovery.mjs 生成只读恢复计划，核对备份、digest、兼容性和服务版本后单独批准服务恢复；不要重放数据库恢复。'
    : null;
  const hint = failedStep && !rootCause && ['FAILED','ROLLED_BACK','RECOVERY_REQUIRED'].includes(outcome)
    ? explainFailure(failureCode(failedStep)) : null;
  return {version: 1, scope, outcome, title, summary: rootCause?.text || hint?.text || summary,
    ...(hint ? {failureHint:hint} : {}),
    nextAction: startupRejected ? '核验并接入既有有效登录签名配置，再重新校验；不要临时生成新密钥或跳过校验。'
      : startupFailure ? '核对候选配置绑定、验证任务调度与清理结果，重新取得同一候选的完整PASS证据；不要直接切换。' : hint?.action || recoveryAction || nextAction,
    rootCause, recoveryAction, firstFailure, observations,
    rollback, cutoverCommitted, hasWarnings,
    semantic: {status: 'NOT_CONFIGURED', reason: '语义辅助诊断尚未配置。'}};
}

// A closed vocabulary is the external-data boundary. No raw logs, commands,
// paths, hostnames, titles, configuration or user text are sent to the model.
function modelEvidence(diagnostic) {
  const rollbackCodes = ['NOT_REQUIRED', 'FAILED', 'COMPLETED', 'CONFLICTING', 'HOLD_TARGET', 'DECISION_FAILED', 'MANUAL_REVIEW', 'BEFORE_DEPLOY'];
  const families = ['recovery', 'cleanup', 'database', 'static_assets', 'build_test', 'delivery', 'runtime_check', 'preparation'];
  const ordered = [...diagnostic.observations].sort((left, right) =>
    Number(right.id === diagnostic.firstFailure?.id) - Number(left.id === diagnostic.firstFailure?.id));
  return {outcome: Object.hasOwn(OUTCOMES, diagnostic.outcome) ? diagnostic.outcome : 'UNKNOWN',
    rollback: rollbackCodes.includes(diagnostic.rollback.code) ? diagnostic.rollback.code : 'MANUAL_REVIEW',
    cutoverCommitted: diagnostic.cutoverCommitted === true,
    scope: diagnostic.scope === 'execution' ? 'execution' : 'retained_history',
    observations: ordered.slice(0, 32).map((item, index) => ({id: `E${index + 1}`,
      family: families.includes(item.family) ? item.family : 'preparation',
      status: ['failed', 'done', 'cancelled', 'interrupted'].includes(item.status) ? item.status : 'unknown',
      warning: item.warning === true, errorText: item.errorText === true,
      signals: SIGNALS.map(([id]) => id).filter(id => item.signals.includes(id))}))};
}

function parseScores(response) {
  const choice = response?.choices?.[0];
  const content = choice?.logprobs?.content;
  if (!Array.isArray(content) || content.length !== 1 || choice.message?.reasoning || choice.message?.reasoning_content
      || !OPTIONS.some(option => option.id === choice.message?.content)
      || content[0].token !== choice.message.content) throw new Error('INVALID_READOUT');
  const candidates = content[0].top_logprobs;
  const logits = OPTIONS.map(option => {
    const matches = Array.isArray(candidates) ? candidates.filter(item => item.token === option.id) : [];
    if (matches.length !== 1 || !Number.isFinite(matches[0].logprob) || matches[0].logprob > 0) throw new Error('INCOMPLETE_SCORES');
    return matches[0].logprob;
  });
  const maximum = Math.max(...logits);
  const weights = logits.map(value => Math.exp(value - maximum));
  const total = weights.reduce((sum, value) => sum + value, 0);
  return OPTIONS.map((option, index) => ({id: option.id, label: option.label, score: weights[index] / total}));
}

async function addSemanticDiagnosis(diagnostic, env = process.env, options = {}) {
  if (diagnostic.outcome === 'DRY_RUN' || diagnostic.outcome === 'SUCCESS') {
    return {...diagnostic, semantic: {status: 'NOT_NEEDED', reason: '当前结果无需调用语义辅助分类。'}};
  }
  if (env.RELEASE_PUBLISHER_JEV_CONFIG_ERROR) return {...diagnostic,
    semantic: {status: 'UNAVAILABLE', code: 'INVALID_CONFIG', reason: '无法读取加密诊断配置，请核对运行账户。'}};
  if (!env.RELEASE_PUBLISHER_JEV_BASE_URL || !env.RELEASE_PUBLISHER_JEV_MODEL) return diagnostic;
  const reasons = {NOT_CONFIGURED: '缺少诊断凭据。', INVALID_CONFIG: '诊断服务配置无效。',
    INVALID_READOUT: '模型未返回单个候选标签，未采用结果。', INCOMPLETE_SCORES: '候选标签分数不完整，未采用结果。',
    TIMEOUT: '诊断请求超时。', REQUEST_FAILED: '诊断服务请求失败。'};
  let timer;
  try {
    const url = new URL(env.RELEASE_PUBLISHER_JEV_BASE_URL);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('INVALID_CONFIG');
    const apiKey = env.RELEASE_PUBLISHER_JEV_API_KEY || (env.RELEASE_PUBLISHER_JEV_API_KEY_FILE
      ? fs.readFileSync(env.RELEASE_PUBLISHER_JEV_API_KEY_FILE, 'utf8').trim() : '');
    if (!apiKey) throw new Error('NOT_CONFIGURED');
    const evidence = modelEvidence(diagnostic);
    const prompt = JSON.stringify({evidence, question: 'Which area should a human investigate first? Classify evidence only. Do not decide success or rollback.', options: OPTIONS});
    const controller = new AbortController();
    const configuredTimeout = Number(env.RELEASE_PUBLISHER_JEV_TIMEOUT_MS || 10000);
    const timeoutMs = Math.min(30000, Math.max(100, Number.isFinite(configuredTimeout) ? configuredTimeout : 10000));
    const timeout = new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new Error('TIMEOUT')); }, timeoutMs); });
    const operation = async () => {
      const response = await (options.fetch || fetch)(`${url.href.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST', redirect: 'error', signal: controller.signal,
        headers: {'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}`},
        body: JSON.stringify({model: env.RELEASE_PUBLISHER_JEV_MODEL,
          messages: [{role: 'system', content: 'Classify the supplied evidence. Reply with exactly one uppercase letter A, B, C or D. No explanation or reasoning.'},
            {role: 'user', content: prompt}], reasoning_effort: 'none', temperature: 1,
          max_tokens: 1, logprobs: true, top_logprobs: 20, stream: false})
      });
      if (!response.ok) throw new Error('REQUEST_FAILED');
      return parseScores(await response.json());
    };
    const scores = await Promise.race([operation(), timeout]);
    const winner = scores.reduce((best, item) => item.score > best.score ? item : best);
    return {...diagnostic, semantic: {status: 'AVAILABLE', model: env.RELEASE_PUBLISHER_JEV_MODEL,
      promptVersion: 'publisher-diagnosis-v1', inputSha256: crypto.createHash('sha256').update(prompt).digest('hex'),
      category: winner.label, optionId: winner.id, scores,
      reason: '候选条件分数仅供排查参考；发布状态和回滚依据以上方执行证据为准。'}};
  } catch (error) {
    const code = Object.hasOwn(reasons, error.message) ? error.message : 'REQUEST_FAILED';
    return {...diagnostic, semantic: {status: 'UNAVAILABLE', code, reason: reasons[code]}};
  } finally { clearTimeout(timer); }
}

module.exports = {displayDiagnostics, buildReleaseDiagnostics, addSemanticDiagnosis, modelEvidence, parseScores, loadProtectedDiagnosticConfig};
