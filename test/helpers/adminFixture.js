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
