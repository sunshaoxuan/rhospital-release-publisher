const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const {loadApplicationPolicy,PROFILE}=require('./applicationReleasePolicy');
const {hash}=require('./changeValidationReceipts');
function validateCompletion(completion,output){
 const lines=String(output).split(/\r?\n/).filter(Boolean),line=lines.at(-1)||'';
 if(completion.kind==='marker')return line===completion.value||line.startsWith(completion.value+' ');
 if(completion.kind==='json'){try{const value=JSON.parse(line);return value.status==='PASS'&&value.protocol===completion.protocol;}catch{return false;}}
 return false;
}
// Project only diagnostic fields. Raw browser state, headers, argv and stack traces
// can contain credentials and must never enter the persisted release history.
function diagnosticEvidence(output){
 const evidence={};
 const lines=String(output||'').slice(-65536).split(/\r?\n/);
 for(const line of lines){
  const match=/^[a-z0-9_]+_evidence=(\{.*\})$/i.exec(line);
  if(!match)continue;
  let raw;
  try{raw=JSON.parse(match[1]);}catch{continue;}
  for(const key of ['gateway','host']){
   if(typeof raw[key]==='string'&&/^[a-z0-9][a-z0-9.-]{0,95}$/i.test(raw[key]))evidence[key]=raw[key];
  }
  if(typeof raw.route==='string'&&/^\/[a-z0-9_./-]{0,120}$/i.test(raw.route))evidence.route=raw.route;
  for(const key of ['failures','runtimeErrors','failedResponses']){
   if(Array.isArray(raw[key]))evidence[key]=raw[key].length;
  }
  if(Array.isArray(raw.failedResponses)){
   evidence.http=raw.failedResponses.slice(0,4).map(item=>{
    const response={};
    if(Number.isInteger(item?.status)&&item.status>=400&&item.status<=599)response.status=item.status;
    try{
     const file=new URL(item.url).pathname.split('/').pop();
     if(/^[\w.-]{1,96}\.[a-z0-9]{1,8}$/i.test(file))response.file=file;
    }catch{}
    return response;
   });
  }
 }
 // Retain bounded error signatures even when the check produced no JSON.
 const signals=lines.join('\n').match(/\b(?:(?:Type|Reference|Syntax|Range|Assertion|BrowserInfrastructure)Error|E(?:ACCES|NOENT|NOBUFS|TIMEDOUT|CONNRESET|CONNREFUSED)|ERR_[A-Z_]{2,48}|HTTP [45]\d\d|CDP [\w.]{1,64} timed out|\d+ asset responses missed X-Cache|\d+ cache MISS responses|\d+ network requests failed|\d+ browser runtime errors|origin MISS bytes \d+ exceeded budget \d+|no \/assets\/ requests|no ES module responses|did not reach FirstFloor|token expires in less than two hours|token format is invalid|WebGL|framebuffer)\b/g);
 if(signals)evidence.signals=[...new Set(signals)].slice(0,8);
 return Object.keys(evidence).length?evidence:undefined;
}
function checkFailure(check,result,timeoutSeconds){
 const code=result.error?.code;
 const reason=code==='ETIMEDOUT'?'timeout':code==='ENOBUFS'?'output-limit':
  result.error?'process-error':result.signal?'signal':result.status!==0?'exit':'completion protocol missing or invalid';
 const detail={reason,exit:result.status??null};
 if(/^E[A-Z0-9_]{1,40}$/.test(code))detail.code=code;
 if(/^SIG[A-Z0-9]{1,16}$/.test(result.signal))detail.signal=result.signal;
 if(reason==='timeout')detail.timeoutSeconds=timeoutSeconds;
 if(!result.error&&!result.signal&&result.status===0){
  detail.expected=check.completion.value||check.completion.protocol;
  detail.stdoutEmpty=!String(result.stdout||'').trim();
 }
 detail.stderr=diagnosticEvidence(result.stderr);
 detail.stdout=diagnosticEvidence(result.stdout);
 return Error(('Application check failed: '+check.id+' '+JSON.stringify(detail)).slice(0,3000));
}
function runApplicationNodeCheck({root,candidate,id,expectedPolicy,args=[],timeoutSeconds=900,entryHint},{launch=spawnSync}={}){
 if(!/^[a-f0-9]{40}$/.test(candidate||'')||!Number.isInteger(timeoutSeconds)||timeoutSeconds<1||timeoutSeconds>3600||!Array.isArray(args)||args.some(arg=>typeof arg!=='string'||arg.includes('\0')))throw Error('Exact application check candidate and bounded argv required');
 const policy=loadApplicationPolicy(root,candidate),check=policy.data.nodeChecks.find(check=>check.id===id);
 if(!check||policy.identity.ownedInputHash!==expectedPolicy||entryHint&&entryHint!==check.entrypoint)throw Error('Application check policy identity mismatch');
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'release-application-check-'));
 try {
  const before={};for(const file of [PROFILE,...policy.data.inputs]){const destination=path.join(directory,file),source=file===PROFILE?policy.profileText:policy.read(file);fs.mkdirSync(path.dirname(destination),{recursive:true});fs.writeFileSync(destination,source);before[file]=hash(fs.readFileSync(destination));}
  const env=Object.fromEntries(['SystemRoot','TEMP','TMP','PATH','Path','ComSpec','LANG','TZ'].filter(key=>process.env[key]!==undefined).map(key=>[key,process.env[key]]));
  let result;
  try{result=launch(process.execPath,[path.join(directory,check.entrypoint),...args],{cwd:directory,env,encoding:'utf8',shell:false,windowsHide:true,timeout:timeoutSeconds*1000,maxBuffer:4*1024*1024});}
  catch(error){throw checkFailure(check,{error},timeoutSeconds);}
  if(result.status!==0||result.error||result.signal||!validateCompletion(check.completion,result.stdout||''))throw checkFailure(check,result,timeoutSeconds);
  for(const [file,digest] of Object.entries(before))if(hash(fs.readFileSync(path.join(directory,file)))!==digest)throw Error('Application check input changed');
  return {protocol:'application-runtime-result/v1',state:'PASS',id,candidateCommit:candidate,policyHash:expectedPolicy,...(check.completion.kind==='marker'?{marker:check.completion.value}:{})};
 } finally {if(fs.lstatSync(directory).isSymbolicLink())throw Error('Application check directory changed; retained');fs.rmSync(directory,{recursive:true,force:true});}
}
module.exports={runApplicationNodeCheck,validateCompletion};
