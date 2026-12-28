// Offline synthetic observer. Its signing key exists only in a temporary test directory.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const dir=path.dirname(__dirname);
if(!path.basename(dir).startsWith('publisher-site-') || process.cwd()!==__dirname ||
 process.env.RELEASE_PUBLISHER_ADMIN_TRUST_FILE || process.env.RELEASE_PUBLISHER_ADMIN_V2_FILE)process.exit(2);
const q=JSON.parse(fs.readFileSync(0));
if(q.runtime || q.previous || q.imageId || q.artifactSha256)process.exit(3);
const {protocol,phase,challenge,approvalDigest}=q;
const {deploymentId=null,...runtime}=JSON.parse(fs.readFileSync(path.join(dir,'runtime.json')));
const fault=fs.readFileSync(path.join(dir,'fault'),'utf8');
if(fault==='change' && phase==='deploy')runtime.instanceId='replaced';
if(fault==='after' && phase==='after')runtime.artifactSha256='0'.repeat(64);
const body={protocol,phase,challenge,approvalDigest,observedAt:new Date().toISOString(),runtime,deploymentId};
if(fault==='stale')body.observedAt='2000-01-01T00:00:00.000Z';
if(fault==='challenge')body.challenge='0'.repeat(64);
const canonical=JSON.stringify(body,(_,v)=>v && typeof v==='object'&&!Array.isArray(v)?
 Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const message=crypto.createHash('sha256').update(canonical).digest('hex');
const signature=crypto.sign(null,Buffer.from(message),fs.readFileSync(path.join(__dirname,'key'))).toString('hex');
process.stdout.write(JSON.stringify({body,signature:fault==='signature'?'0'.repeat(128):signature}));
