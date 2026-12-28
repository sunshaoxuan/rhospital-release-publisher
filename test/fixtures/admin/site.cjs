// Synthetic transcript only. Never load a candidate module, unpack, build or deploy.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const q=JSON.parse(fs.readFileSync(0,'utf8'));
const {requestId,protocol,action,target,mode,commit,tree,sourceId,image,previous,topology,firstInstall,artifactSha256,imageId,deploymentId}=q;
const relative=path.relative(path.join(__dirname,'console'),process.cwd()).split(path.sep).join('/');
if(!path.basename(__dirname).startsWith('publisher-site-') ||
 !/^(?:\.service\/releases\/[0-9a-f]{12}\/)?\.release-worktrees\/[0-9]+-[0-9a-f]+$/.test(relative)
 || protocol!=='admin-action/v2' || target!=='admin' || q.packageArgs || q.jarSha256 || Object.keys(process.env).some(k=>/^RELEASE_PUBLISHER_ADMIN_(V2|TRUST)_/.test(k)))process.exit(2);
const hash=value=>crypto.createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value,
 (_,v)=>v && typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)).digest('hex');
const log=path.join(__dirname,'calls');
fs.appendFileSync(log,action+'\n');
const fault=fs.readFileSync(path.join(__dirname,'fault'),'utf8');
let evidence;
switch(action){
 case 'admin-source':
  evidence={sourceId,tree,manifestDigest:hash(q.plugin),checks:q.plugin.units.map(u=>({id:u.id,state:'PASS'}))};break;
 case 'admin-package':
  fs.writeFileSync(q.build.artifact,'synthetic site '+commit,{flag:'wx'});
  if(fault==='link')fs.linkSync(q.build.artifact,path.join(__dirname,'link'));
  evidence={artifact:q.build.artifact,artifactSha256:hash('synthetic site '+commit)};break;
 case 'admin-image':
  evidence={image,imageId:'sha256:'+hash('image '+commit),artifactSha256};
  if(fault==='reuse')evidence.imageId='sha256:'+'b'.repeat(64);
  if(fault==='digest')evidence.artifactSha256='0'.repeat(64);
  if(fault==='drift')fs.appendFileSync(q.build.artifact,'changed');
  break;
 case 'admin-preflight':
  evidence={topology,previous,backupReady:true,ledgerClean:true,...(firstInstall?{instanceAbsent:true,residueAbsent:true}:{})};break;
 case 'admin-deploy':
  if(q.guard){
   const file=path.join(__dirname,'runtime.json'),runtime=JSON.parse(fs.readFileSync(file));
   if(hash(q.guard.expected)!==hash(runtime))process.exit(4);
   fs.writeFileSync(file,JSON.stringify({...runtime,instanceId:'site-new',imageId,artifactSha256,deploymentId:requestId}));
  }
  evidence={deploymentId:requestId,topology,exclusiveCreated:firstInstall,imageId,artifactSha256,
    ...(q.guard && fault!=='guard'?{guard:q.guard}:{})};break;
 case 'admin-health':
  evidence={deploymentId,imageId,artifactSha256,...q.runtime};
  if(fault==='health')evidence.status=500;
  break;
 default:process.exit(3);
}
process.stdout.write(JSON.stringify({protocol,requestId,action,target,mode,commit,state:'PASS',evidence}));
