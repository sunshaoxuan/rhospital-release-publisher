const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('static asset manifest parser and artifact validator verify full hashes and object paths', async () => {
  const module = await import('../scripts/game-static-assets.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'static-asset-artifact-'));
  try {
    const body = Buffer.from('immutable asset');
    const sha256 = crypto.createHash('sha256').update(body).digest('hex');
    const entry = {
      publicHash: sha256.slice(0, 20),
      sha256,
      size: body.length,
      publicPath: '/js/example.js'
    };
    const objectPath = path.join(root, module.objectRelativePath(entry));
    fs.mkdirSync(path.dirname(objectPath), { recursive: true });
    fs.writeFileSync(objectPath, body);
    fs.writeFileSync(path.join(root, 'manifest.tsv'),
      `${entry.publicHash}\t${entry.sha256}\t${entry.size}\t${entry.publicPath}\n`);

    assert.deepEqual(module.validateArtifact(root), [entry]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('static asset manifest parser rejects traversal and truncated hashes', async () => {
  const { parseManifest } = await import('../scripts/game-static-assets.mjs');
  assert.throws(() => parseManifest(`abc\tabc\t1\t/../escape.js\n`), /invalid hash/);
  const hash = 'a'.repeat(20);
  const sha = `${hash}${'b'.repeat(44)}`;
  assert.throws(() => parseManifest(`${hash}\t${sha}\t1\t/../escape.js\n`), /unsafe public path/);
});

test('gateway verifier enforces the root scope header for the content addressed service worker', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'game-static-assets.mjs'), 'utf8');
  assert.match(source, /entry\.publicPath === '\/sw\.js'/);
  assert.match(source, /service-worker-allowed/);
  assert.match(source, /does not allow the root service worker scope/);
});

const gateway = {id: 'gate', host: 'example.test', domain: 'assets.example.test', username: 'root', remoteAssetRoot: '/objects'};
const pair = [gateway, {...gateway, id: 'other', host: 'second.test'}];

function row(name, body) {
  const sha = crypto.createHash('sha256').update(body).digest('hex');
  return [sha.slice(0,20), sha, body.length, name].join('\t');
}

test('route-check requires one safe explicit path and other modes cannot consume it', async () => {
  const { parseArgs, latestGatewayManifestEntry } = await import('../scripts/game-static-assets.mjs');
  const args = ['--mode', 'route-check', '--config', 'fixture.json'];
  assert.throws(() => parseArgs(args), /--probe-path/);
  assert.throws(() => parseArgs([...args, '--probe-path', '/sw.js', '--probe-path', '/other.js']), /duplicate/);
  assert.equal(parseArgs([...args, '--probe-path', '/js/app.js'])['probe-path'], '/js/app.js');
  const verify = ['--mode', 'verify', '--image', 'fixture', '--app-tag', 'v1'];
  assert.equal(parseArgs(verify).mode, 'verify');
  assert.throws(() => parseArgs([...verify, '--probe-path', '/sw.js']), /only valid/);
  let calls = 0;
  for (const name of ['sw.js', '/../sw.js', '/sw.js?x', '/$(id)', '/a\nb.js']) {
    assert.throws(() => parseArgs([...args, '--probe-path', name]));
    assert.throws(() => latestGatewayManifestEntry(gateway, name, () => { calls++; }));
  }
  assert.equal(calls, 0);
});

test('route preflight uses the exact non-first row and each latest manifest’s own full hash', async () => {
  const { latestGatewayManifestEntry, verifyGatewayRoutes } = await import('../scripts/game-static-assets.mjs');
  const probed = [];
  const read = (target, name) => latestGatewayManifestEntry(target, name, (tool, args, options) => {
    assert.equal(tool, 'ssh');
    assert.deepEqual(args.slice(-2), ['bash', '-s']);
    assert.match(options.input, /find "\$root\/manifests"/);
    assert.match(options.input, /sort -nr/);
    assert.match(options.input, /\$4 == probe/);
    assert.match(options.input, /probe='\/sw\.js'/);
    assert.match(options.input, /matches == 2/);
    assert.equal(options.rawOutput, true);
    return [row('/CHANGELOG.md','old'), row('/swXjs','near'), row('/sw.js',target.id)].join('\r\n');
  });
  await verifyGatewayRoutes(pair, '/sw.js', read, async (target, entry) => {
    probed.push([target.id, entry.publicPath, entry.publicHash, entry.sha256]);
  });
  assert.deepEqual(probed, pair.map(({id}) => [id, '/sw.js', ...row('/sw.js', id).split('\t').slice(0,2)]));
});

test('route preflight rejects absent, duplicate and invalid rows without replacing the probe', async () => {
  const { latestGatewayManifestEntry } = await import('../scripts/game-static-assets.mjs');
  const select = rows => latestGatewayManifestEntry(gateway, '/sw.js', () => rows);
  const match = row('/sw.js', 'body');
  assert.throws(() => select(''), /found 0/);
  assert.throws(() => select(row('/sw.js.map','body')), /found 0/);
  for (const duplicate of [match, row('/sw.js','changed')]) {
    assert.throws(() => select(match + '\n' + duplicate), /found 2/);
  }
  assert.throws(() => select(match.replace(/^[a-f0-9]+/, '0'.repeat(20))), /does not match SHA-256/);
  assert.throws(() => select(match.replace(/\t[a-f0-9]{64}/, '\tbad')), /invalid hash/);
  assert.throws(() => select(match + '\t'), /four tab-separated/);
  assert.equal(latestGatewayManifestEntry(gateway, '/CHANGELOG.md', () => row('/CHANGELOG.md','body')).publicPath, '/CHANGELOG.md');
});

test('route preflight validates TLS options, HTTP status, LOCAL, gate-object, MIME and service worker scope without retry', async t => {
  const { verifyGatewayRoutes, parseManifest } = await import('../scripts/game-static-assets.mjs');
  const { EventEmitter } = require('node:events');
  const entry = parseManifest(row('/sw.js','body'))[0];
  const headers = {'x-cache':'LOCAL', 'x-asset-source':'gate-object', 'content-type':'application/javascript', 'service-worker-allowed':'/'};
  const calls = [];
  let reply;
  t.mock.method(require('node:https'), 'request', (options, receive) => {
    calls.push(options);
    const request = new EventEmitter();
    request.end = () => receive({...reply, resume() {}});
    return request;
  });
  for (const [statusCode, override, expected] of [
    [410, {}, /HTTP 410/],
    [200, {'x-cache':'MISS'}, /local immutable store/],
    [200, {'x-asset-source':'origin'}, /local immutable store/],
    [200, {'content-type':'text/html'}, /invalid Content-Type/],
    [200, {'service-worker-allowed':'/assets/'}, /root service worker scope/]
  ]) {
    reply = {statusCode, headers:{...headers,...override}};
    await assert.rejects(() => verifyGatewayRoutes(pair, '/sw.js', () => entry), expected);
    assert.equal(calls.length, 1);
    const options = calls.pop();
    assert.equal(options.host, gateway.host);
    assert.equal(options.servername, gateway.domain);
    assert.equal(options.headers.Host, gateway.domain);
    assert.equal(options.rejectUnauthorized, true);
    assert.equal(options.method, 'HEAD');
    assert.equal(options.path, '/assets/sw.js?h=' + entry.publicHash);
  }
  reply = {statusCode: 200, headers};
  await verifyGatewayRoutes(pair, '/sw.js', () => entry);
  assert.deepEqual(calls.map(call => call.host), pair.map(target => target.host));
});
