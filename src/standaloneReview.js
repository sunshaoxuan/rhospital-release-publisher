const fs = require('node:fs');
const path = require('node:path');
const {parseArgs} = require('node:util');
const {hash} = require('./changeValidationReceipts');
const {git} = require('./changeValidationGit');
const {installationOperationLock, acquireOperationLock} = require('./publisherOperationLock');
const {pending, historyProof, expected, reader, valid, sha, same, requireProof} = require('./recoveryProtocol');

const publisher = path.resolve(__dirname, '..');
const decision = 'accepted-standalone-20261215.json';
const approval = 'ACCEPT-20261215-BASELINE';
const commit = /^[a-f0-9]{40}$/;
const host = 'scripts/release-browser-host.mjs';
const writeOnce = (file, data) => fs.writeFileSync(file, JSON.stringify(data,null,2)+'\n',
  {flag:'wx', mode:0o600, flush:true});

function regular(file) {
  const stat = fs.lstatSync(file);
  requireProof(stat.isFile() && stat.nlink === 1 && fs.realpathSync(file) === file, '拒绝非固定普通文件');
  return fs.readFileSync(file);
}

function uniquePending(history) {
  const h = pending(history);
  if (!h) return null;
  const end = history.findIndex(e => e.releaseTarget==='game' && e.dryRun!==true && e.includeStackDeploy && e.status==='EXECUTED');
  requireProof(history.filter(e => e.id===h.id).length===1 &&
    history.slice(0,end<0 ? history.length : end).filter(e => pending([e])).length===1, '待恢复事故不唯一');
  return h;
}

function validateReport(report, h) {
  valid(commit, report.originalPublisher, report.browserHostCommit);
  valid(sha, report.browserHostSha256);
  const start = Date.parse(report.started), end = Date.parse(report.ended);
  requireProof(report.game===h.releaseCommit && report.ok===true && report.webgl===true &&
    report.marker==='game_static_delivery_validation=PASS probes=6' &&
    Array.isArray(report.stages) && report.stages.length===6 &&
    start>Date.parse(h.id.split('Z-')[0]+'Z') && end>start, '独立报告身份或成功标志不符');
  let previous = start;
  for (const [i,s] of report.stages.entries()) {
    const time = Date.parse(s.start);
    requireProof(s.gateway===['vps-220','vmiss-64'][Math.floor(i/3)] && s.pass===['cold','warm','steam'][i%3] &&
      time>previous && time<end && Number.isSafeInteger(s.durationMs) && s.durationMs>0 &&
      s.launched===true && (s.phase==='launched' || s.firstFloor===true) &&
      Number.isSafeInteger(s.assetCount) && s.assetCount>0 && s.assetCount===s.localAssets &&
      Number.isSafeInteger(s.jsModuleCount) && s.jsModuleCount>0 && s.jsModuleCount<=s.assetCount &&
      [s.badResponseCount,s.missingCacheHeader,s.missBytes,s.networkFailureCount,s.runtimeErrorCount].every(n=>n===0) &&
      Array.isArray(s.errors) && !s.errors.length && Array.isArray(s.issues) && !s.issues.length,
      '双网关阶段证据不完整或顺序不符');
    previous = time;
  }
}

function evidence(root,h,report) {
  validateReport(report,h);
  const d = expected(root,publisher,h,report.originalPublisher);
  git(publisher,['merge-base','--is-ancestor',report.originalPublisher,report.browserHostCommit]);
  git(publisher,['merge-base','--is-ancestor',report.browserHostCommit,'HEAD']);
  const script = reader(publisher,report.browserHostCommit)(host);
  same(hash(script),report.browserHostSha256,'修复宿主摘要冲突');
  requireProof(hash(script)!==d.inputs.publisherGitSha256[host], '宿主未修复');
  const logs = key => h.stepSummary.find(s=>s.key===key).logs.join('\n').split(/\r?\n/);
  for (const [key,marker,count] of [
    ['verify-game-static-assets-predeploy','gateway_static_http',2],
    ['commit-game-cutover','game_cutover_observation',1],
    ['final-runtime-check','rollout_validation',1],
    ['game-prd2-runtime-contract','game_prd2_runtime_contract',1]
  ]) {
    const lines = logs(key).filter(l=>l.startsWith(marker+'='));
    requireProof(lines.length===count && lines.every(l=>/^PASS(?:\s|$)/.test(l.slice(marker.length+1))), '原步骤缺少成功证据 '+key);
  }
  same(logs('apply-database-migrations').filter(l=>l.startsWith('database_migration_applied=')),
    d.applied.map(m=>'database_migration_applied='+m.path+' sha256='+m.sha256),'已执行迁移与事故 Git 冲突');
  return d.applied;
}

function bind(h,values) {
  const proof = historyProof(h);
  valid(sha,values.historySha256,values.reportSha256);
  valid(/^standalone-20261215-\d{13}\.json$/,values.report);
  requireProof(values.approval===approval && h.appTag==='20261215' && h.stepCount===32 && proof.appliedCount===2 &&
    /^2026-12-15T\d\d:\d\d:\d\d\.\d{3}Z-20261215$/.test(h.id) && h.id===values.historyId &&
    proof.jobId===values.jobId && proof.historySha256===values.historySha256 && proof.commit===values.baseline,
    '授权或事故身份不匹配');
}

function accept(args) {
  const names = ['historyId','historySha256','jobId','baseline','report','reportSha256','approval'];
  const {values,tokens} = parseArgs({args,tokens:true,options:Object.fromEntries(names.map(n=>[n,{type:'string'}]))});
  requireProof(tokens.length===names.length && Object.keys(values).length===names.length, '请完整且唯一指定裁决参数');
  const lock = installationOperationLock(publisher), dir = path.dirname(lock);
  requireProof(fs.realpathSync(dir)===dir,'安装路径不可信');
  const lease = acquireOperationLock(lock,'update');
  try {
    const installation = path.dirname(dir);
    const history = () => uniquePending(JSON.parse(regular(require('./protectedRuntime').history(installation,{}))));
    const h = history();
    bind(h,values);
    const legacy = path.join(dir,'recovery-v1');
    requireProof(!fs.existsSync(legacy) || !fs.readdirSync(legacy).some(n=>n.startsWith(hash(h.id)+'-') || n==='spent-'+hash(h.id)),
      '已有其他流程的恢复记录，禁止重复登记');
    const file = path.join(dir,values.report), bytes = regular(file);
    same(hash(bytes),values.reportSha256,'独立报告原字节摘要冲突');
    const report = JSON.parse(bytes);
    const applied = evidence(path.resolve(installation,'../hospital-backend'),h,report);
    const head = git(publisher,['rev-parse','HEAD']).toString().trim();
    same(hash(reader(publisher,head)(host)), report.browserHostSha256,'当前修复脚本不匹配');
    bind(history(),values);
    same(hash(regular(file)),values.reportSha256,'报告已变化');
    const record = {...values,applied,acceptedAt:new Date().toISOString(),operator:require('node:os').userInfo().username};
    writeOnce(path.join(dir,decision),{record,digest:hash(record)});
    return {state:'RECOVERED',baseline:values.baseline,historyId:h.id};
  } finally { lease.release(); }
}

function read(h) {
  if (!h || h.appTag!=='20261215') return null;
  const dir = path.dirname(installationOperationLock(publisher)), file = path.join(dir,decision);
  if (!fs.existsSync(file)) return null;
  const {record,digest} = JSON.parse(regular(file));
  same(hash(record),digest,'恢复记录损坏');
  bind(h,record);
  const bytes = regular(path.join(dir,record.report));
  same(hash(bytes),record.reportSha256,'原报告已变化');
  const report = JSON.parse(bytes);
  validateReport(report,h);
  const spent = file+'.consumed';
  return {record,report,spent,subject:digest,baseline:record.baseline,historyId:h.id,
    state:fs.existsSync(spent)?'RECOVERY_CONSUMED':'RECOVERED'};
}

function eligible(review,h,policy) {
  requireProof(review.state==='RECOVERED','独立裁决已消费，禁止重复发布');
  requireProof(policy.version===2 && policy.baseline.status==='EXECUTED' && policy.baseline.commit===review.baseline,
    '独立裁决已恢复，游戏 master 须更新基线至 '+review.baseline);
  const completed = new Set([...h.completedStepKeys,historyProof(h).failedStep]);
  requireProof(policy.baseline.completed.every(k=>completed.has(k)), '基线完成证据不足');
}

function admit(review,root,h,plan,ticket,phase,planDigest) {
  const {gitCommit:c,config} = plan;
  eligible(review,h,config.execution);
  same(require('./gameExecution').load(root,c),config.execution,'执行清单已变化');
  requireProof(plan.includeStackDeploy && config.releaseImpactAssessment?.assessmentId &&
    config.releaseImpactAssessment.assessmentId!==h.releaseImpactAssessmentId,'需要独立部署评估');
  git(root,['merge-base','--is-ancestor',review.baseline,c]);
  const applied = evidence(root,h,review.report);
  same(applied,review.record.applied,'原迁移证据漂移');
  const source = reader(root,c);
  const digest = file => hash(source(file).toString().replace(/\r\n/g,'\n'));
  for (const m of applied) same(digest(m.path),m.sha256,'已执行迁移被改写');
  const changed = git(root,['diff','--name-only','--no-renames','-z',review.baseline,c,'--','scripts/migration/'])
    .toString().split('\0').filter(file=>/\.sql$/i.test(file));
  const declared = JSON.parse(source('release/publisher/game.json')).migrations;
  same([...declared].sort(),changed.sort(),'新增迁移声明不完整');
  same(config.databaseMigrations,declared.map(filePath=>({filePath,sha256:digest(filePath)})),'迁移计划不符');
  for (const m of config.databaseMigrations) {
    requireProof(!applied.some(a=>a.path.toLowerCase()===m.filePath.toLowerCase() || a.sha256===m.sha256),'禁止重放迁移');
  }
  const payload = {subject:review.subject,candidate:c,planDigest};
  if (phase!=='preview') same(ticket,payload,'预览与正式请求不符');
  if (phase==='write') writeOnce(review.spent,{...payload,at:new Date().toISOString()});
  return payload;
}

if (require.main===module) {
  try { console.log(JSON.stringify(accept(process.argv.slice(2)))); }
  catch (error) { console.error(error.message); process.exitCode=1; }
}
module.exports = {uniquePending,read,eligible,admit,validateReport};
