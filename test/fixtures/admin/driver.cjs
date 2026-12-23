// File-backed simulator. No Docker, database, remote hosts or credentials.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const state=path.join(__dirname,'state.json');
const s=JSON.parse(fs.readFileSync(state)), q=JSON.parse(fs.readFileSync(0));
const {protocol,requestId,action,target,mode,commit,image,imageId,jarSha256,runtime,previous}=q;
const first=mode==='production' && q.firstInstall===true && s.synthetic===true &&
 path.basename(__dirname).startsWith('publisher-admin-') && q.previous===null && q.database==='none' &&
 q.migrations.length===0 && q.tree===s.tree && q.commit===s.commit && q.image===s.image;
if((mode!=='fixture'&&!first)||target!=='admin'||runtime.service!=='hospital-admin')process.exit(2);
if(process.env.RELEASE_PUBLISHER_ADMIN_INSTALL_PIN || process.env.RELEASE_PUBLISHER_ADMIN_AUTHORIZATION)process.exit(11);
s.calls.push(action);
const service=runtime.service;
function observedTopology(){
 if(!s.snapshots)return s.topology;
 const [before,after]=s.snapshots[action];
 const snapshot=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
 return {...s.topology,beforeSha256:snapshot(before),afterSha256:snapshot(after),
  authenticatedSameDatabase:after.authenticated && after.database===s.game.database,
  databasePortsUnchangedAndPrivatePath:after.route==='private' && after.ports===before.ports,
  hostNetworkUnchanged:after.network===before.network,accessControlsUnchanged:after.acl===before.acl};
}
let evidence;
switch(action){
 case 'admin-package':
  if(q.packageArgs.join(' ')!=='./mvnw -f applications/pom.xml -pl hospital-admin -am package -DskipTests')process.exit(3);
  fs.mkdirSync(path.dirname(q.build.jar),{recursive:true});
  fs.writeFileSync(q.build.jar,'fixture:'+commit);
  evidence={jarSha256:crypto.createHash('sha256').update(fs.readFileSync(q.build.jar)).digest('hex')};
  break;
 case 'admin-image':
  evidence={image,jarSha256,imageId:'sha256:'+jarSha256};break;
 case 'admin-preflight':
  evidence={service,previous:s.admin,backupReady:true,ledgerClean:!s.locked};
  if(first){
   Object.assign(evidence,{instanceAbsent:!s.admin,residueAbsent:!s.residue,topology:observedTopology()});
   if(s.omit)delete evidence.topology[s.omit];
   if(s.drift)fs.appendFileSync(__filename,'\n');
  }
  break;
 case 'admin-migrate':
  if(s.locked||s.applied)process.exit(4);
  s.applied=q.migrations;
  evidence={exclusive:true,applied:q.migrations};break;
 case 'admin-deploy':
  if(first){
   if(s.admin || s.residue || JSON.stringify(q.topology)!==JSON.stringify(observedTopology()))process.exit(8);
   fs.writeFileSync(path.join(__dirname,'exclusive'),requestId,{flag:'wx'});
  }
  s.admin={target,image,imageId,commit};
  s.deploymentId=requestId;
  evidence={service,imageId,deploymentId:requestId};
  if(first)Object.assign(evidence,{exclusiveCreated:!s.unowned,topology:{...observedTopology(),...s.deployOverride}});
  break;
 case 'admin-rollback':
  if(s.deploymentId!==q.deploymentId)process.exit(5);
  if(q.removeNew){
   if(previous||s.admin.imageId!==imageId)process.exit(6);
   s.admin=null;
   evidence={service,imageId,deploymentId:q.deploymentId,absent:true};break;
  }
  s.admin=previous;
  // fall through to probe the restored service
 case 'admin-health':
  if(first && q.deploymentId!==s.deploymentId)process.exit(9);
  if(first && s.waitForCancel){
   fs.writeFileSync(path.join(__dirname,'waiting'),'health');
   Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10000);
  }
  if(first && s.unknown)process.exit(10);
  if(first && s.historyFailure)fs.writeFileSync(path.join(__dirname,'history.json'),'{}');
  evidence={service,imageId:s.admin.imageId,port:runtime.port,path:runtime.health,
   status:action==='admin-health'&&s.fail?503:runtime.status};
  if(first)evidence.deploymentId=s.mismatch?'other':s.deploymentId;
  break;
 default:process.exit(7);
}
fs.writeFileSync(state,JSON.stringify(s));
process.stdout.write(JSON.stringify({protocol,requestId,action,target,mode,commit,state:'PASS',evidence}));
