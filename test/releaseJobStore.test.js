const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const {
  compactPersistedJob,
  isActiveJobStatus,
  publisherActivity,
  selectPersistedJobs
} = require('../src/releaseJobStore');

test('candidate activity includes game/forum active states and terminal-job cleanup', () => {
  assert.deepEqual(publisherActivity([], 0), {job: null, busy: false});
  for (const status of ['RUNNING', 'CANCELLING', 'RECOVERING']) {
    for (const releaseTarget of ['game', 'forum']) {
      const job = {status, releaseTarget};
      assert.deepEqual(publisherActivity([job], 0), {job, busy: true});
    }
  }
  const terminal = {status: 'EXECUTED'};
  assert.deepEqual(publisherActivity([terminal], 1), {job: null, busy: true});
  assert.deepEqual(publisherActivity([terminal], 0), {job: null, busy: false});
});

test('active endpoint reports cleanup occupancy and preserves the existing job field', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const start = server.indexOf("    if (pathname === '/api/jobs/active'");
  const end = server.indexOf("    if (pathname.startsWith('/api/jobs/')", start);
  const context = {recoveryProgress:'', pathname: '/api/jobs/active', req: {method: 'GET'}, res: {}, requestUrl: new URL('http://localhost/api/jobs/active'),
    publisherActivity, jobs: new Map(), jobControllers: new Map([['cleanup', {}]]), sendJson: (_response, status, body) => ({status, body})};
  const result = vm.runInNewContext(`(() => {${server.slice(start, end)}})()`, context);
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, {busy: true, job: null});
  context.jobControllers.clear();context.recoveryProgress='gate-A cold';
  assert.equal(vm.runInNewContext('(() => {'+server.slice(start,end)+'})()',context).body.busy,true);
});

test('persists only running and cancelling jobs', () => {
  const jobs = [
    {id: 'dry-run', status: 'DRY_RUN'},
    {id: 'executed', status: 'EXECUTED'},
    {id: 'error', status: 'ERROR'},
    {id: 'interrupted', status: 'INTERRUPTED'},
    {id: 'running', status: 'RUNNING'},
    {id: 'cancelling', status: 'CANCELLING'},
    {id: 'recovering', status: 'RECOVERING'}
  ];

  assert.deepEqual(selectPersistedJobs(jobs).map(job => job.id), ['running', 'cancelling', 'recovering']);
});

test('limits persisted active jobs after filtering terminal jobs', () => {
  const jobs = [
    {id: 'old-running', status: 'RUNNING'},
    {id: 'terminal', status: 'EXECUTED'},
    {id: 'new-running', status: 'RUNNING'}
  ];

  assert.deepEqual(selectPersistedJobs(jobs, 1).map(job => job.id), ['new-running']);
  assert.equal(isActiveJobStatus('RUNNING'), true);
  assert.equal(isActiveJobStatus('CANCELLING'), true);
  assert.equal(isActiveJobStatus('RECOVERING'), true);
  assert.equal(isActiveJobStatus('INTERRUPTED'), false);
});

test('bounds persisted active job logs without changing the in-memory job', () => {
  const hugeLine = 'x'.repeat(12000);
  const job = {
    id: 'running',
    status: 'RUNNING',
    logs: Array.from({length: 260}, (_, index) => index === 259 ? hugeLine : `job-${index}`),
    plan: {
      steps: [{
        key: 'verify',
        logs: Array.from({length: 100}, (_, index) => index === 99 ? hugeLine : `step-${index}`)
      }]
    }
  };

  const compacted = compactPersistedJob(job);

  assert.equal(compacted.logs.length, 200);
  assert.equal(compacted.plan.steps[0].logs.length, 80);
  assert.match(compacted.logs.at(-1), /TRUNCATED persisted log line/);
  assert.match(compacted.plan.steps[0].logs.at(-1), /TRUNCATED persisted log line/);
  assert.equal(job.logs.length, 260);
  assert.equal(job.logs.at(-1).length, 12000);
});

test('server recovers only active stored jobs and records an interruption once', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

  assert.match(server, /selectPersistedJobs\(jobs\.values\(\), 50\)/);
  assert.match(server, /schedulePersistJobs\(\)/);
  assert.match(server, /if \(!isActiveJobStatus\(item\.status\)\) \{\s*continue;\s*\}/);
  assert.match(server, /const job = markInterruptedJob\(item, '服务重启时发现任务未结束'\);/);
  assert.match(server, /appendInterruptedJobHistory\(job\);/);
});

test('publisher startup records an interrupted historical job without replaying its saved commands', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const source = server.slice(server.indexOf('function loadStoredJobs('), server.indexOf('function interruptRunningJobs('));
  const historicalJob = {id: 'fixture', status: 'RUNNING', plan: {releaseTarget: 'game', steps: [
    {key: 'pause-meelok-services', status: 'done'},
    {key: 'restore-meelok-services', status: 'pending', command: 'saved operation'}
  ]}};
  const jobs = new Map();
  const history = [];
  const context = {JSON, jobs, jobStorePath: 'fixture', fs: {existsSync: () => true, readFileSync: () => JSON.stringify([historicalJob])},
    isActiveJobStatus, markInterruptedJob: job => ({...job, status: 'INTERRUPTED'}),
    appendInterruptedJobHistory: job => history.push(job), persistJobs() {}};
  vm.runInNewContext(`${source}\nloadStoredJobs();`, context);
  const expected = {...historicalJob, status: 'INTERRUPTED'};
  assert.deepEqual(jobs.get(historicalJob.id), expected);
  assert.deepEqual(history, [expected]);
});
