const fs=require('node:fs'),path=require('node:path');
const {execFile,spawnSync}=require('node:child_process');
const {hash}=require('./changeValidationReceipts');
const {snapshot}=require('./changeValidationGit');
const {hostFiles,requireProof,same,Block,validateReview}=require('./recoveryProtocol');
const publisher=path.resolve(__dirname,'..');
function cleanEnv(){
 return Object.fromEntries(['SystemRoot','TEMP','TMP','PATH','Path','ComSpec','LANG','TZ'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]));
}
// Fixed local interface to the independent operations attestor. The parent verifies
// Ed25519 on the entire response including the unpredictable request challenge.
function observe(request){
 const result=spawnSync(process.execPath,[__filename],{input:JSON.stringify(request),env:cleanEnv(),windowsHide:true,
  timeout:120000,maxBuffer:32*1024*1024});
 requireProof(result.status===0&&!result.error&&!result.signal,'现场签章接口不可用');
 return JSON.parse(result.stdout);
}
if(require.main===module){
 const request=require('node:http').request({hostname:'127.0.0.1',port:18789,path:'/v1/observe',method:'POST',
  headers:{'content-type':'application/json'}},res=>{
  if(res.statusCode!==200)process.exit(1);
  res.pipe(process.stdout);
 });
 request.on('error',()=>process.exit(1));
 process.stdin.pipe(request);
}
function trace(file){
 if(!fs.existsSync(file))return [];
 return fs.readFileSync(file,'utf8').trim().split('\n').map(line=>JSON.parse(line));
}
function reviewResult(d,events,output,error){
 const phases=[],starts=events.filter(e=>e.start);
 const stage=Math.max(0,starts.length-1);
 const last=events.at(-1),observed=events.findLast(e=>e.gateway);
 const where=starts.length?(d.site.gateways[Math.floor(stage/3)]+' '+d.review.phases[stage%3]):'浏览器初始化';
 const detail=events.at(-2)===observed&&observed?.file&&observed.gateway===starts.at(-1)?.start?' '+observed.file+' '+(observed.status||''):'';
 if(error||!last?.child?.lastLine||last.child.exitCode!==0){
  const reason=last?.reason||last?.child?.error||last?.child?.signal||(error?.killed?'超时':'退出或完成协议异常');
  throw new Block(where+detail+' '+reason+' exit='+String(last?.child?.exitCode??'未观测'));
 }
 requireProof(starts.length===6&&events.length===13,'观察次数不符');
 for(let i=0;i<6;i++){
  const {gateway,route,ready,runtimeErrors,failures,badResponses}=events[2*i+1];
  same(events[2*i],{start:gateway,route},'阶段顺序异常');
  phases.push({gateway,route,pass:d.review.phases[i%3],attempts:1,ready,runtimeErrors,failures,badResponses});
 }
 const lines=output.split(/\r?\n/).filter(Boolean);
 requireProof(lines.length===2&&lines[0]===d.review.marker,'外层标记异常');
 const outer=JSON.parse(lines[1]);
 requireProof(!Object.hasOwn(outer,'exitCode'),'外层退出码异常');
 const result={phases,child:last.child,outer:{...outer,exitCode:0}};
 validateReview(d,result);
 return result;
}
async function run(root,h,d,dir,progress){
 const old=snapshot(publisher,d.incident.publisherCommit,hostFiles);
 try{
  const host=path.join(old.root,hostFiles[0]),file=path.join(old.root,'observations.jsonl');
  for(const f of hostFiles)same(hash(fs.readFileSync(path.join(old.root,f))),d.inputs.publisherGitSha256[f],'旧执行器漂移');
  const config=path.join(dir,'gateways.json'),auth=path.join(dir,'browser-token');
  requireProof([config,auth].every(f=>fs.lstatSync(f).isFile()),'缺少受保护的网关或认证引用');
  const bytes=fs.readFileSync(config);
  same(hash(bytes),d.site.gatewayConfigSha256,'网关配置漂移');
  same(JSON.parse(bytes).gateways.map(g=>g.id),d.site.gateways,'网关顺序冲突');
  const pinned=path.join(old.root,'gateways.json');
  fs.writeFileSync(pinned,bytes,{flag:'wx'});
  const args=['--require',path.join(publisher,'scripts/recovery-observer.cjs'),path.join(old.root,d.review.runner),
   '--root',root,'--candidate',d.baseline,'--check',d.review.check,'--policy-hash',d.inputs.ownedInputHash,
   '--timeout','2100','--','--app-tag',h.appTag,'--host-browser-helper',host,'--gateway-config',pinned,'--auth-token-file',auth];
  const timer=setInterval(()=>{
   try{const n=trace(file).filter(e=>e.start).length;
    if(n)progress(d.site.gateways[Math.floor((n-1)/3)]+' '+d.review.phases[(n-1)%3]);
   }catch{} // A partial line is never used as completion evidence.
  },1000);
  try{
   const {error,output}=await new Promise(resolve=>execFile(process.execPath,args,{cwd:old.root,windowsHide:true,
    env:{...cleanEnv(),REVIEW_GATEWAYS:JSON.stringify(d.site.gateways),REVIEW_TRACE:file,REVIEW_HOST:host},timeout:2160000,maxBuffer:4194304},
    (error,output)=>resolve({error,output})));
   return reviewResult(d,trace(file),output,error);
  }finally{clearInterval(timer);}
 }finally{old.close();}
}
module.exports={run,observe,reviewResult};
