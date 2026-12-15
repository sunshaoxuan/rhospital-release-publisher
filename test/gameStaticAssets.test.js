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

test('delta rejects bad rows, forged bytes and linked candidate paths before SSH', async t => {
  const {parseManifest,validateArtifact,stageGateways}=await import('../scripts/game-static-assets.mjs');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'invalid-delta-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const good=row('/x','a');
  for(const name of ['//x','/./x','/x/../y','/%2e%2e/x','/x?y','/x\\z','/x\0'])
    assert.throws(()=>parseManifest(row(name,'a')),/unsafe/);
  for(const invalid of [good+'\n'+good,good+'\n'+row('/x','b'),good.replace('\t1\t','\t1e0\t'),good+'\textra'])
    assert.throws(()=>parseManifest(invalid));
  fs.writeFileSync(path.join(root,'manifest.tsv'),good);
  const folder=path.join(root,'objects',good.slice(0,20),'assets');
  fs.mkdirSync(folder,{recursive:true});
  fs.writeFileSync(path.join(folder,'x'),'b');
  let calls=0;
  await assert.rejects(stageGateways(pair,root,'v1',()=>calls++),/hash mismatch/);
  assert.equal(calls,0);
  fs.renameSync(folder,folder+'-original');
  fs.symlinkSync(folder+'-original',folder,'junction');
  assert.throws(()=>validateArtifact(root),/unsafe/);
});

test('independent gateway transfers verify received gzip bytes, immutable history and manual resubmission',async t=>{
  const {stageGateways}=await import('../scripts/game-static-assets.mjs');
  const {spawnSync}=require('node:child_process');
  const {gunzipSync}=require('node:zlib');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'delta-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const gateways=pair.map((g,i)=>({...g,remoteAssetRoot:'/isolated/'+i}));
  const folder=i=>path.join(root,'isolated',String(i));
  const obj=(i,name,body)=>path.join(folder(i),'objects',row(name,body).slice(0,20),'assets',name);
  const artifact=path.join(root,'artifact');
  const manifest=path.join(artifact,'manifest.tsv');
  let fault='',received,logs;
  function transport(tool,args,options){
    if(tool==='ssh'){
      const input=options.input;
      const request=JSON.parse(Buffer.from(input.match(/main\(json.loads\(base64.b64decode\('([^']+)'/)[1],'base64'));
      if(fault==='read'&&request.action==='inventory'&&request.root.endsWith('/1'))return 'broken';
      // Translate only the virtual remote root. Execute the actual worker in a temporary directory.
      const prefix=request.root;
      request.root=path.join(root,prefix);
      if(request.work)request.work=path.join(root,request.work);
      // Model POSIX UID and no-follow timestamp operations only in this private Windows fixture.
      const caller=process.platform==='win32'?`
os.geteuid = lambda: Path(tempfile.gettempdir()).stat().st_uid
if os.utime not in os.supports_follow_symlinks:
    native_utime = os.utime
    def fixture_utime(file, *, follow_symlinks):
        require(follow_symlinks is False, 'must refuse links')
        regular(file)
        native_utime(file)
    os.utime = fixture_utime
`:'';
      const result=spawnSync(process.platform==='win32'?'python':'python3',['-I','-'],{
        input:input.slice(0,input.lastIndexOf('\nmain('))+'\n'+caller+'main(json.loads('+JSON.stringify(JSON.stringify(request))+'))\n',
        encoding:'utf8'
      });
      if(result.status!==0)throw Error(result.error?.message||result.stderr);
      if(request.action==='prepare')return prefix+'/'+path.basename(result.stdout.trim());
      if(fault==='receipt'&&request.action==='install')return 'verified';
      return result.stdout.trim();
    }
    assert.equal(tool,'scp');
    const file=args.at(-2),remote=args.at(-1).split(':').at(-1);
    const dest=path.join(root,remote,path.basename(file));
    fs.copyFileSync(file,dest);
    const bytes=fs.readFileSync(dest), i=Number(remote.split('/')[2]);
    if(file.endsWith('manifest.tsv'))assert.deepEqual(bytes,fs.readFileSync(manifest));
    else {
      received[i].push(gunzipSync(bytes).toString());
      if(fault==='package')fs.appendFileSync(dest,'tamper');
      if(fault==='interrupt')throw Error('connection interrupted');
    }
  }
  const files={'/x.js':'aaa','/a.png':'b','/b.png':'cc','/c.png':'ddd','/copy':'b'};
  async function stage(tag,a,b){
    received=[[],[]];logs=[];
    const rows=[];
    for(const [name,body] of Object.entries(files)){
      const line=row(name,body),file=path.join(artifact,'objects',line.slice(0,20),'assets',name);
      fs.mkdirSync(path.dirname(file),{recursive:true});
      fs.writeFileSync(file,body);
      rows.push(line);
    }
    fs.writeFileSync(manifest,rows.join('\n')+'\n');
    await stageGateways(gateways,artifact,tag,transport,line=>logs.push(line));
    assert.deepEqual(received,[a,b].map(x=>x?[x]:[]));
    for(const i of [0,1]){
      assert.deepEqual(fs.readFileSync(path.join(folder(i),'manifests',tag+'.tsv')),fs.readFileSync(manifest));
      for(const [name,body] of Object.entries(files))assert.equal(fs.readFileSync(obj(i,name,body),'utf8'),body);
    }
    return logs.filter(l=>l.startsWith('gateway_static_delta=')).map(l=>JSON.parse(l.split('=')[1]));
  }
  fault='read';
  await assert.rejects(stage('bad'),/invalid inventory/);
  assert(!fs.existsSync(folder(0)));
  fault='';
  await stage('v1','aaabccddd','aaabccddd');
  await stage('same','','');
  files['/x.js']='zzz';
  assert.equal((await stage('v2','zzz','zzz'))[0].changed,1);
  files['/new.png']='image';
  await stage('v3','image','image');
  for(const key of ['/x.js','/b.png','/c.png'])fs.unlinkSync(obj(1,key,files[key]));
  assert.equal((await stage('repair','','zzzccddd'))[1].lost,3);
  fs.unlinkSync(obj(0,'/new.png','image'));
  fs.unlinkSync(obj(1,'/b.png','cc'));
  await stage('split','image','cc');
  delete files['/new.png'];
  files['/renamed']='image';
  await stage('rename','','');
  assert(fs.existsSync(obj(1,'/new.png','image')));
  delete files['/renamed'];
  files['/x.js']='aaa';
  await stage('v1','','');
  files['/extra']='later';
  fault='package';
  await assert.rejects(stage('v4'),/package SHA256/);
  assert(!fs.existsSync(path.join(folder(0),'manifests/v4.tsv')));
  fault='interrupt';
  await assert.rejects(stage('v4'),/interrupted/);
  fault='receipt';
  await assert.rejects(stage('v4'),/missing verification receipt/);
  fault='';
  await stage('v4','','later');
  const broken=obj(1,'/x.js','aaa');
  fs.writeFileSync(broken,'bad');
  await assert.rejects(stage('v5'),/immutable conflict/);
  assert.deepEqual(received,[[],[]]);
  assert.equal(fs.readFileSync(broken,'utf8'),'bad');
  assert(!fs.existsSync(path.join(folder(0),'manifests/v5.tsv')));
  fs.unlinkSync(broken);
  fs.linkSync(obj(1,'/a.png','b'),broken);
  await assert.rejects(stage('v5'),/unsafe file/);
});
