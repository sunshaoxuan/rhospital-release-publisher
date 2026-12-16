// File-backed simulator. No Docker, database, remote hosts or credentials.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const state=path.join(__dirname,'state.json');
const s=JSON.parse(fs.readFileSync(state)), q=JSON.parse(fs.readFileSync(0));
const {protocol,requestId,action,target,mode,commit,image,imageId,jarSha256,runtime,previous}=q;
if(mode!=='fixture'||target!=='admin'||runtime.service!=='hospital-admin')process.exit(2);
s.calls.push(action);
const service=runtime.service;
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
  evidence={service,previous:s.admin,backupReady:true,ledgerClean:!s.locked};break;
 case 'admin-migrate':
  if(s.locked||s.applied)process.exit(4);
  s.applied=q.migrations;
  evidence={exclusive:true,applied:q.migrations};break;
 case 'admin-deploy':
  s.admin={target,image,imageId,commit};
  s.deploymentId=requestId;
  evidence={service,imageId,deploymentId:requestId};break;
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
  evidence={service,imageId:s.admin.imageId,port:runtime.port,path:runtime.health,
   status:action==='admin-health'&&s.fail?503:runtime.status};break;
 default:process.exit(7);
}
fs.writeFileSync(state,JSON.stringify(s));
process.stdout.write(JSON.stringify({protocol,requestId,action,target,mode,commit,state:'PASS',evidence}));
