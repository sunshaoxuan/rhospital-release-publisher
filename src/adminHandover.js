'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {execFile,execFileSync}=require('node:child_process');
const {hash}=require('./changeValidationReceipts');
const baseline='reviewed-handover/v1';
const phases=['before','deploy','after'];
const valid=x=>typeof x==='string' && /^[a-f0-9]{64}$/.test(x);
const id=x=>typeof x==='string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(x);
const utc=x=>typeof x==='string' && Number.isFinite(Date.parse(x)) && new Date(x).toISOString()===x;
const same=(a,b)=>hash(a)===hash(b);
function check(value,reason='交接证据缺失或不匹配'){
  if(!value)throw Error('admin 交接：'+reason);
}
function fields(value,names){
  check(value && typeof value==='object' && !Array.isArray(value) &&
    same(Object.keys(value).sort(),names.split(' ').sort()),'结构不匹配');
}
function verify(key,body,signature){
  check(typeof signature==='string' && /^[a-f0-9]{128}$/.test(signature) &&
    crypto.verify(null,Buffer.from(hash(body)),key,Buffer.from(signature,'hex')),'独立签名无效');
}
function key(encoded){
  const publicKey=crypto.createPublicKey({key:Buffer.from(encoded,'base64'),format:'der',type:'spki'});
  check(publicKey.asymmetricKeyType==='ed25519' && publicKey.export({format:'der',type:'spki'}).toString('base64')===encoded);
  return publicKey;
}
function identity(file,directory=false){
  check(typeof file==='string' && path.isAbsolute(file) && path.normalize(file)===file &&
    fs.realpathSync(file)===file && !/[\x00-\x1f]/.test(file),'受保护路径异常');
  const s=fs.lstatSync(file,{bigint:true});
  check(directory?s.isDirectory():s.isFile() && s.nlink===1n && s.size<=8388608n,'受保护文件身份异常');
  return [s.dev,s.ino,s.birthtimeNs,...(directory?[]:[s.size,s.mtimeNs,s.ctimeNs])].join('/');
}
function windowsAcl(paths){
  const system=process.env.SystemRoot;
  // Paths are data on stdin. Only an exact completion count can grant access.
  const output=execFileSync(path.join(system,'System32','WindowsPowerShell','v1.0','powershell.exe'),
    ['-NoProfile','-NonInteractive','-Command',`
    $ErrorActionPreference='Stop'
    $trusted=@('S-1-5-18','S-1-5-32-544',[Security.Principal.WindowsIdentity]::GetCurrent().User.Value)
    $paths=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd())) | ConvertFrom-Json
    $count=0
    foreach($p in $paths){
      if([IO.File]::GetAttributes($p) -band [IO.FileAttributes]::ReparsePoint){exit 3}
      $acl=Get-Acl -LiteralPath $p
      if($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -notin $trusted){exit 1}
      foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
        if($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Value -notin $trusted){
          if($p -ceq 'C:\\Program Files\\RHospitalPublisher\\.service' -and $rule.IdentityReference.Value -eq 'S-1-3-0' -and
            [int]$rule.PropagationFlags -eq 2 -and [int]$rule.InheritanceFlags -eq 3 -and
            [int]$rule.FileSystemRights -in 0x301bf,0x1301bf){continue}
          exit 2
        }
      }
      $count++
    }
    [Console]::Write("ACL:"+$count)`],{timeout:10000,windowsHide:true,encoding:'utf8',
      stdio:['pipe','pipe','pipe'],input:Buffer.from(JSON.stringify(paths)).toString('base64'),env:{SystemRoot:system}});
  check(output==='ACL:'+paths.length,'批量 ACL 回执不完整');
}
function protection(identities=new Map()){
  const paths=new Map();
  function record(file,directory){
    const value=identity(file,directory);
    check(!identities.has(file) || identities.get(file)===value,'受保护文件被替换');
    identities.set(file,value);
    paths.set(file,directory);
  }
  return {
    read(file,secret=false){
      record(file,false);
      record(path.dirname(file),true);
      if(process.platform!=='win32'){
        const stat=fs.statSync(file),parent=fs.statSync(path.dirname(file));
        check([parent,stat].every(s=>[0,process.getuid()].includes(s.uid) && !(s.mode&0o022)) &&
          (!secret || !(stat.mode&0o077)),'受保护文件权限异常');
      }
      const bytes=fs.readFileSync(file);
      check(identity(file)===identities.get(file),'读取期间文件变化');
      return bytes;
    },
    finish(){
      if(process.platform==='win32')windowsAcl([...paths.keys()]);
      for(const [file,directory] of paths)check(identity(file,directory)===identities.get(file),'权限核验期间文件变化');
    }
  };
}
function load(file,pin,a,authFile,excluded,round=protection()){
  if(file===undefined && pin===undefined && !Object.hasOwn(a,'handoverId'))return null;
  try{
    const protectedFile=round.read;
    const bytes=protectedFile(file,true);
    check(valid(pin) && hash(bytes)===pin);
    const t=JSON.parse(bytes.toString('utf8'));
    fields(t,'approverKey observerKey collector collectorSha256 approval signature');
    const {approval:p,collector}=t;
    fields(p,'protocol id reviewer issuedAt expiresAt authorizationDigest sourceId candidate tree image artifactSha256 historyDigest historyBytesSha256 markerDigest previous decisions conflicts retiredDriverSha256 collectorSha256 observerKey');
    fields(p.previous,'service environment instanceId imageId artifactSha256');
    check(p.protocol===baseline && valid(p.id) && id(p.reviewer) && utc(p.issuedAt) && utc(p.expiresAt) &&
      Date.parse(p.issuedAt)<Date.parse(p.expiresAt) && p.previous.service==='hospital-admin' &&
      id(p.previous.environment) && id(p.previous.instanceId) && /^sha256:[a-f0-9]{64}$/.test(p.previous.imageId) &&
      [p.previous.artifactSha256,p.historyDigest,p.historyBytesSha256,p.sourceId,p.authorizationDigest,p.artifactSha256,p.collectorSha256].every(valid) &&
      valid(p.retiredDriverSha256) && p.retiredDriverSha256!==p.collectorSha256 &&
      p.retiredDriverSha256!==a.driverSha256 && p.observerKey===t.observerKey && t.observerKey!==t.approverKey && p.collectorSha256===t.collectorSha256);
    const observer=key(t.observerKey);
    verify(key(t.approverKey),p,t.signature);
    const forbidden=[a.root,...excluded].filter(Boolean);
    for(const f of [file,collector,authFile,a.driver]){
      check(forbidden.every(dir=>{
        const rel=path.relative(dir,f);
        return path.isAbsolute(rel)||rel.startsWith('..'+path.sep);
      }));
    }
    check(collector.endsWith('.cjs') && path.dirname(collector)!==path.dirname(a.driver) &&
      hash(protectedFile(collector))===t.collectorSha256 && a.driverSha256!==t.collectorSha256 &&
      hash(protectedFile(a.driver))===a.driverSha256);
    check(Array.isArray(p.decisions) && p.decisions.length>0);
    for(const d of p.decisions){
      check(valid(d.evidenceSha256));
      const proof=protectedFile(path.join(path.dirname(file),d.evidenceSha256+'.review'),true);
      check(proof.length && hash(proof)===d.evidenceSha256);
    }
    const authorization=protectedFile(authFile,true);
    round.finish();
    const active=Object.hasOwn(a,'handoverId');
    if(active){
      check(a.handoverId===p.id && hash(authorization)===p.authorizationDigest &&
        p.sourceId===hash(a.origin) && p.candidate===a.candidate && p.tree===a.tree &&
        p.image==='hospital-admin:'+a.tag && !a.firstInstall && same(a.previous,p.previous));
      live(p);
    }
    return {p,active,observer,collector,approvalDigest:hash(p)};
  }catch{throw Error('admin 交接授权、独立签名、时限或文件保护无效');}
}
function live(p){
  check(Date.parse(p.issuedAt)<=Date.now() && Date.now()<Date.parse(p.expiresAt),'审批未生效或过期');
}
function review(history,p){
  check(hash(history)===p.historyDigest,'旧完整历史漂移');
  check(history.every(h=>h && typeof h.status==='string' &&
    !['RUNNING','QUEUED','CANCELLING','RECOVERING','INTERRUPTED'].includes(h.status) &&
    h.id!=='history-read-error'),'历史仍有在途或不可读记录');
  const records=history.filter(h=>h.releaseTarget==='admin' && h.dryRun===false);
  check(records.length && records.some(h=>h.status==='EXECUTED') && Array.isArray(p.decisions) &&
    records.length===p.decisions.length && new Set(records.map(h=>h.id)).size===records.length,'逐条人工复核不完整');
  const images=new Map();
  for(const [index,h] of records.entries()){
    const d=p.decisions[index],r=h.adminReceipt;
    fields(d,'id status recordDigest disposition evidenceSha256');
    check(typeof h.id==='string' && h.id && h.id===d.id && d.status===h.status && d.recordDigest===hash(h) &&
      valid(d.evidenceSha256) && d.disposition===({EXECUTED:'retired',ERROR:'verified-no-pending',
        CANCELLED:'verified-no-pending',RECOVERY_REQUIRED:'resolved',ROLLED_BACK:'verified-restored'})[h.status] &&
      typeof d.disposition==='string' && r?.target==='admin' && r.mode==='production' && r.protocol==='admin-release/v1',
      '未知、在途或未明确处置的旧回执');
    if(h.status==='EXECUTED')check(h.includeStackDeploy===true && r.healthy===true && h.completedStepKeys?.includes('admin-health') &&
      r.commit===h.releaseCommit && /^[a-f0-9]{40}$/.test(r.commit) && /^[a-f0-9]{40}$/.test(r.tree) &&
      r.image===h.imageTag && r.image==='hospital-admin:'+h.appTag && r.imageId && valid(r.jarSha256));
    if(r.imageId!==undefined){
      check(typeof r.imageId==='string' && /^sha256:[a-f0-9]{64}$/.test(r.imageId) && valid(r.jarSha256));
      if(!images.has(r.imageId))images.set(r.imageId,new Set());
      images.get(r.imageId).add(r.jarSha256);
    }
  }
  if(!images.has(p.previous.imageId))images.set(p.previous.imageId,new Set());
  images.get(p.previous.imageId).add(p.previous.artifactSha256);
  const conflicts=[...images].filter(([,set])=>set.size>1).map(([imageId,set])=>({imageId,digests:[...set].sort()}));
  check(same(p.conflicts,conflicts),'旧镜像矛盾未完整枚举');
  return new Set([...images.keys(),p.previous.imageId]);
}
function verifyObservation(trust,observation,phase,receipt){
  const {p,observer,approvalDigest}=trust;
  fields(observation,'body signature');
  const b=observation.body;
  fields(b,'protocol approvalDigest phase challenge observedAt runtime deploymentId');
  verify(observer,b,observation.signature);
  check(b.protocol==='admin-observation/v1' && b.approvalDigest===approvalDigest &&
    b.phase===phase && valid(b.challenge) && utc(b.observedAt) && b.observedAt>=p.issuedAt && b.observedAt<p.expiresAt);
  fields(b.runtime,'service environment instanceId imageId artifactSha256');
  if(phase==='after'){
    check(id(b.runtime.instanceId) && b.runtime.instanceId!==p.previous.instanceId &&
      b.deploymentId===receipt.deploymentId && same(b.runtime,{...p.previous,instanceId:b.runtime.instanceId,
        imageId:receipt.imageId,artifactSha256:p.artifactSha256}),'新运行实证不符');
  }else check(b.deploymentId===null && same(b.runtime,p.previous),'旧运行基线不符');
}
async function observe(trust,phase,receipt,signal){
  live(trust.p);
  const challenge=crypto.randomBytes(32).toString('hex');
  const request={protocol:'admin-observation/v1',approvalDigest:trust.approvalDigest,phase,challenge,
    environment:trust.p.previous.environment,service:trust.p.previous.service};
  const started=Date.now();
  try{
    const round=protection();
    check(hash(round.read(trust.collector))===trust.p.collectorSha256);
    round.finish();
    const raw=await new Promise((resolve,reject)=>{
      const child=execFile(process.execPath,[trust.collector],{cwd:path.dirname(trust.collector),signal,
        timeout:15000,maxBuffer:16384,windowsHide:true,env:process.platform==='win32'?{SystemRoot:process.env.SystemRoot}:{}},
        (error,stdout)=>error?reject(error):resolve(stdout));
      child.stdin.on('error',()=>{});
      child.stdin.end(JSON.stringify(request));
    });
    const result=JSON.parse(raw);
    verifyObservation(trust,result,phase,receipt);
    const time=Date.parse(result.body.observedAt);
    check(result.body.challenge===challenge && time>=started && time<=Date.now() && Date.now()-started<=15000);
    live(trust.p);
    return result;
  }catch{throw Error('admin 交接独立运行实证缺失、过期或不一致');}
}
function partition(history,trust,candidate){
  const boundaries=history.filter(h=>h.releaseTarget==='admin' && h.dryRun===false &&
    h.status==='EXECUTED' && h.adminReceipt?.baseline===baseline);
  if(!boundaries.length)return history;
  check(boundaries.length===1 && trust,'交接边界需独立信任锚');
  const entry=boundaries[0],r=entry.adminReceipt,{p}=trust;
  const i=history.indexOf(entry),current=history.slice(0,i+1);
  const denied=review(history.slice(i+1),p);
  check(r.protocol==='admin-release/v2' && r.firstInstall===false && r.healthy===true &&
    r.target==='admin' && r.mode==='production' && entry.includeStackDeploy===true &&
    entry.releaseCommit===r.commit && entry.imageTag===r.image && valid(r.artifactSha256) &&
    r.handover?.approvalDigest===trust.approvalDigest &&
    r.authorizationDigest===p.authorizationDigest && r.sourceId===p.sourceId && r.commit===p.candidate &&
    r.tree===p.tree && r.image===p.image && r.artifactSha256===p.artifactSha256 &&
    same(r.preflight.previous,p.previous) && r.handover.observations.length===3);
  const seen=new Set();
  for(const [n,phase] of phases.entries()){
    const obs=r.handover.observations[n];
    verifyObservation(trust,obs,phase,r);
    check(!seen.has(obs.body.challenge) && (!n || obs.body.observedAt>=r.handover.observations[n-1].body.observedAt));
    seen.add(obs.body.challenge);
  }
  check(same(r.deploy.guard,{approvalDigest:trust.approvalDigest,observationDigest:hash(r.handover.observations[1]),
    expected:p.previous}) && r.deploy.deploymentId===r.deploymentId && r.health.deploymentId===r.deploymentId &&
    r.health.imageId===r.imageId && r.health.artifactSha256===r.artifactSha256);
  let predecessor=null;
  for(const h of [...current].reverse()){
    if(h.releaseTarget!=='admin'||h.dryRun!==false)continue;
    check(h.adminReceipt?.sourceId===p.sourceId && h.adminReceipt.protocol==='admin-release/v2' &&
      !denied.has(h.adminReceipt.imageId),'旧镜像身份禁止复用');
    check(['EXECUTED','ERROR','CANCELLED'].includes(h.status),'交接后存在未决或未知状态');
    if(h.status!=='EXECUTED')continue;
    if(predecessor){
      check(h.adminReceipt.baseline===predecessor.commit &&
        same(h.adminReceipt.preflight.previous,{sourceId:p.sourceId,commit:predecessor.commit,
          image:predecessor.image,imageId:predecessor.imageId,artifactSha256:predecessor.artifactSha256}),
        '交接后的同源历史链断裂');
    }
    predecessor=h.adminReceipt;
  }
  check(!candidate || !denied.has(candidate.imageId),'旧镜像身份禁止复用');
  return current;
}
function archivePath(file){return file+'.admin-reviewed-v1';}
function preserved(history){
  return history.some(h=>h?.releaseTarget==='admin' && h.adminReceipt?.baseline===baseline);
}
function prepend(raw,entry){
  const i=raw.indexOf('[');
  check(i>=0 && Array.isArray(JSON.parse(raw)));
  return raw.slice(0,i+1)+JSON.stringify(entry)+(JSON.parse(raw).length?',':'')+raw.slice(i+1);
}
function verifyFiles(file,history,trust,consumed){
  const old=require('./protectedRuntime').marker(file),archive=archivePath(file);
  const marker=fs.lstatSync(old,{throwIfNoEntry:false});
  const saved=fs.lstatSync(archive,{throwIfNoEntry:false});
  if(!trust){
    check(!marker && !saved && !preserved(history),'历史占用或交接信任锚缺失');
    return;
  }
  const {p}=trust;
  if(marker){
    check(marker.isFile() && marker.nlink===1 && valid(p.markerDigest));
    const bytes=fs.readFileSync(old);
    const m=JSON.parse(bytes);
    check(hash(bytes)===p.markerDigest && valid(m.preview) && history.some(h=>h.releaseTarget==='admin' &&
      h.status==='EXECUTED' && h.dryRun===false && h.adminReceipt?.firstInstall===true &&
      h.adminReceipt.previewDigest===m.preview),'旧首装占用无完成凭据');
  }else check(p.markerDigest===null,'旧占用漂移');
  if(trust.active){
    check(hash(fs.readFileSync(file))===p.historyBytesSha256,'旧历史原始字节漂移');
    check(consumed?!!saved:!saved,'交接已消费或占用漂移');
  }else check(saved && preserved(history),'交接档案或成功边界缺失');
  if(saved){
    const bytes=saved.isFile() && saved.nlink===1 && fs.readFileSync(archive);
    check(bytes && hash(bytes)===p.historyBytesSha256 &&
      fs.readFileSync(file,'utf8').endsWith(bytes.toString('utf8').slice(bytes.indexOf(91)+1)),
      '交接原始档案漂移');
  }
}
module.exports={protection,archivePath,preserved,prepend,verifyFiles,baseline,load,review,partition,observe,live};
