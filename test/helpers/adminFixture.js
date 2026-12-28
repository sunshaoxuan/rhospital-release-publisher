const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {text}=require('../../src/changeValidationGit');
const {hash}=require('../../src/changeValidationReceipts');
const save=(file,value)=>{
 fs.mkdirSync(path.dirname(file),{recursive:true});
 fs.writeFileSync(file,typeof value==='string'?value:JSON.stringify(value));
};
const read=file=>JSON.parse(fs.readFileSync(file));
function fixture({change='applications/hospital-admin/src/admin.txt',established=false,fail=false,edit=()=>{},locked=false}={}){
 const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'publisher-admin-')));
 const root=path.join(dir,'app');
 fs.mkdirSync(root);
 const git=(...args)=>text(root,...args);
 const write=(name,value)=>save(path.join(root,name),value);
 const commit=()=>{git('add','-A');git('commit','-qm','fixture');return git('rev-parse','HEAD');};
 git('init','-q','-b','master');
 git('config','user.email','test@example.invalid');git('config','user.name','Fixture');
 git('config','core.autocrlf','false');
 git('remote','add','origin',root);
 const example=suffix=>read(path.resolve(__dirname,'../../docs/design/admin'+suffix+'.example.json'));
 const plugin=example(''),spec=example('-execution'),impact=example('-impact');
 const [manifest,execution,leaf]=plugin.units[0].inputs;
 for(const file of plugin.units[0].inputs.slice(3))write(file,'fixture');
 write('game/start','game');
 write(leaf,`import test from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
test('admin inputs',()=>{for(const file of ['../../../applications/hospital-admin/src/admin.txt','../../../common/catalog.txt'])
 assert(readFileSync(new URL(file,import.meta.url)).length>0);});`);
 if(established)Object.assign(spec,{firstInstall:false,baseline:'last-admin-success',rollback:'previous-admin-on-health-failure'});
 write(manifest,plugin);write(execution,spec);
 const base=commit(),tree=git('rev-parse','HEAD^{tree}');
 const previous=established?{target:'admin',commit:base,image:'hospital-admin:older',imageId:'sha256:'+'b'.repeat(64)}:null;
 const history=path.join(dir,'history.json'),file=path.join(dir,'auth.json'),driver=path.join(dir,'driver.cjs'),state=path.join(dir,'state.json');
 if(established){
  impact.targets.admin.coveredRuntimePaths=[change];
 }
 edit({spec,plugin,impact,write});
 write(manifest,plugin);write(execution,spec);write(change,'updated');
 write('release/release-impact.json',impact);
 const candidate=commit();
 const game={releaseTarget:'game',status:'EXECUTED',releaseCommit:candidate,dryRun:false,includeStackDeploy:true,appTag:'game1'};
 const records=[game];
 if(previous)records.push({releaseTarget:'admin',dryRun:false,status:'EXECUTED',includeStackDeploy:true,releaseCommit:base,
  appTag:'older',imageTag:previous.image,completedStepKeys:['admin-health'],adminReceipt:{...previous,protocol:'admin-release/v1',
   mode:'production',tree,jarSha256:'a'.repeat(64),healthy:true}});
 save(history,records);
 fs.copyFileSync(path.join(__dirname,'../fixtures/admin/driver.cjs'),driver);
 save(state,{admin:previous,calls:[],fail,locked,game:{id:'sentinel',image:'game1',staticHash:hash('asset'),gateways:[0,0]}});
 const auth={protocol:'admin-environment/v1',mode:'fixture',target:'admin',candidate,comparison:base,tag:'20261216',
  runtime:spec.runtime,previous,noHistory:!established,migrationOwner:plugin.migrations.length?'admin':null,driver,driverSha256:hash(fs.readFileSync(driver))};
 save(file,auth);
 const env={RELEASE_PUBLISHER_HISTORY_FILE:history,RELEASE_PUBLISHER_ADMIN_AUTHORIZATION:file};
 const request={releaseTarget:'admin',dryRun:true,adminRehearsal:true,includeStackDeploy:true,gitCommit:candidate,appTag:auth.tag};
 return {root,dir,git,base,env,request,candidate,history,auth,file,state,previous,game,cleanup:()=>fs.rmSync(dir,{recursive:true,force:true})};
}
module.exports={fixture,save,read};

// A standalone publisher copy keeps the installation lock and worktrees in the fixture.
async function managed(f) {
 const {spawn}=require('node:child_process');
 const home=path.join(f.dir,'console'),source=path.resolve(__dirname,'../..');
 fs.mkdirSync(path.join(home,'src'),{recursive:true});
 for(const name of ['releaseConsoleView','releaseOutcomeStatus','releaseJobStore','releaseWorktree',
  'publisherVersion','publisherOperationLock','releaseDiagnostics','releasePluginCandidate','releasePublisherCore'])
  require(path.join(source,'src',name));
 for(const file of Object.keys(require.cache).filter(file=>path.dirname(file)===path.join(source,'src')))
  fs.copyFileSync(file,path.join(home,'src',path.basename(file)));
 for(const name of ['server.js','package.json'])fs.copyFileSync(path.join(source,name),path.join(home,name));
 const git=(...args)=>text(home,...args);
 if(!fs.existsSync(path.join(home,'.git'))){
  git('init','-q','-b','master');
  git('add','server.js','package.json','src');
  git('-c','user.email=test@example.invalid','-c','user.name=Fixture','commit','-qm','synthetic publisher');
 }
 const env=Object.fromEntries(['PATH','Path','SystemRoot','TEMP','TMP','LANG','HOME'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]));
 let runtime=home;
 const settings={...f.env};
 if(f.installation){
  const head=git('rev-parse','HEAD');
  runtime=path.join(home,'.service','releases',head.slice(0,12));
  if(!fs.existsSync(runtime)){
   git('worktree','add','-q','--detach',runtime,head);
   const canonical=path.join(home,'.release-history.json');
   if(f.history!==canonical)fs.copyFileSync(f.history,canonical);
   f.history=canonical;
   f.link=path.join(runtime,'.release-history.json');
   fs.symlinkSync(canonical,f.link,'file');
  }
  delete settings.RELEASE_PUBLISHER_HISTORY_FILE;
  if(f.site && !f.skipBinding){
   fs.writeFileSync(path.join(home,'.service','admin-v2-8787.json'),JSON.stringify({
    authorizationFile:settings.RELEASE_PUBLISHER_ADMIN_V2_FILE,
    authorizationSha256:settings.RELEASE_PUBLISHER_ADMIN_V2_SHA256,
    trustFile:settings.RELEASE_PUBLISHER_ADMIN_TRUST_FILE,
    trustSha256:settings.RELEASE_PUBLISHER_ADMIN_TRUST_SHA256
   }),{mode:0o600});
  }
 }
 // Keep the real launch checks, redirect only the test listener to an ephemeral loopback port.
 const args=f.bound?['-e',`
  const proto=require('node:http').Server.prototype,listen=proto.listen;
  proto.listen=function(port,host,cb){
   if(Object.keys(process.env).some(k=>/^RELEASE_PUBLISHER_ADMIN_(V2|TRUST)_/.test(k)))throw Error('leaked binding');
   if(port!==8787 || host!=='127.0.0.1' || process.env.RELEASE_PUBLISHER_ADMIN_INSTALL_PIN ||
      process.env.RELEASE_PUBLISHER_ADMIN_AUTHORIZATION)throw Error('unexpected service environment');
   return listen.call(this,0,host,cb);
  };
  require('./server.js');`]:['server.js'];
 const child=spawn(process.execPath,args,{cwd:runtime,windowsHide:true,env:{
  ...env,...settings,RHOSPITAL_PROJECT_ROOT:f.root,RELEASE_PUBLISHER_PORT:f.bound?'8787':'0',RELEASE_PUBLISHER_HOST:'127.0.0.1',
  RELEASE_PUBLISHER_JEV_FIXTURE:'1',RELEASE_PUBLISHER_JOBS_FILE:path.join(f.dir,'jobs.json'),
  RELEASE_PUBLISHER_DISABLE_SSH_RESOLVE:'true',RELEASE_PUBLISHER_DISABLE_DOCKER_CONTEXT_RESOLVE:'true'
 }});
 let output='';
 child.stderr.on('data',b=>{output+=b;});
 const url=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{child.kill();reject(Error(output||'server timeout'));},10000);
  child.once('error',reject);
  child.once('exit',()=>{clearTimeout(timer);reject(Error(output));});
  child.stdout.on('data',b=>{
   output+=b;
   const match=output.match(/http:\/\/127\.0\.0\.1:\d+/);
   if(match){clearTimeout(timer);resolve(match[0]);}
  });
 });
 return {
  async close(){
   if(child.exitCode!==null||child.signalCode)return;
   await new Promise(resolve=>{child.once('exit',resolve);child.kill();});
  },
  async call(route,body,method='GET',headers={}){
   if((f.bound || f.site) && route==='execute'){
    return new Promise((resolve,reject)=>{
     const request=require('node:http').request(url+'/api/execute',{method:'POST',
      headers:{'content-type':'application/json',...headers}},res=>{
       let data='';
       res.on('data',chunk=>{data+=chunk;});
       res.on('end',()=>resolve({status:res.statusCode,data:JSON.parse(data)}));
      });
     request.on('error',reject);
     request.end(JSON.stringify(body));
    });
   }
   const response=await fetch(url+'/api/'+route,{method,signal:AbortSignal.timeout(15000),
    ...(body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{})});
   return {status:response.status,data:await response.json()};
  }
 };
}
module.exports.managed=managed;
