const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {hash,stable}=require('./changeValidationReceipts');
const {installationOperationLock}=require('./publisherOperationLock');
const {readPublisherRepositoryVersion}=require('./publisherVersion');
const {Block,requireProof,same,fields,valid,id,sha,pending,load,validateReview,validateObservation}=require('./recoveryProtocol');
const standalone=require('./standaloneReview');
const runner=require('./recoveryRunner');
const publisher=path.resolve(__dirname,'..');
const encode=value=>Buffer.from(stable(value));
const now=()=>Math.floor(Date.now()/1000);
function regular(file){
 requireProof(fs.lstatSync(file).isFile()&&fs.realpathSync(file)===path.resolve(file),'恢复库路径不可信');
 return fs.readFileSync(file);
}
function sign(payload,key){
 return {payload,signature:crypto.sign(null,encode(payload),key).toString('base64')};
}
function verify(envelope,key){
 fields(envelope,'payload signature');
 requireProof(key.asymmetricKeyType==='ed25519'&&typeof envelope.signature==='string'
  &&crypto.verify(null,encode(envelope.payload),key,Buffer.from(envelope.signature,'base64')),'签名无效');
 return envelope.payload;
}
function fresh(a,issued,time){
 requireProof([a.notBefore,a.expiresAt,a.maxAgeSeconds,issued,time].every(Number.isSafeInteger)&&a.maxAgeSeconds>0
  &&a.notBefore<=issued&&issued<=time&&time<a.expiresAt&&time-issued<=a.maxAgeSeconds,'授权或证据超时');
}
function journal(dir,historyId,key){
 const prefix=hash(historyId)+'-',pub=crypto.createPublicKey(key);
 const events=[];
 const name=n=>prefix+String(n).padStart(10,'0')+'.json';
 for(const file of fs.readdirSync(dir).filter(f=>f.startsWith(prefix)).sort()){
  requireProof(file===name(events.length),'恢复链断裂');
  const envelope=JSON.parse(regular(path.join(dir,file))),p=verify(envelope,pub);
  same(p.previous,hash(events.at(-1)||null),'恢复链签章冲突');
  requireProof(p.historyId===historyId&&p.sequence===events.length,'恢复链错位');
  events.push(envelope);
 }
 function append(state,data){
  const envelope=sign({protocol:'game-recovery-record/v1',historyId,sequence:events.length,previous:hash(events.at(-1)||null),
   state,at:now(),...data},key);
  // Exclusive creation is also a compare-and-swap across concurrent readers.
  fs.writeFileSync(path.join(dir,name(events.length)),encode(envelope),{flag:'wx',mode:0o600,flush:true});
  events.push(envelope);
  return envelope;
 }
 return {events,append};
}
function seal(t,kind,digest){
 fs.writeFileSync(path.join(t.dir,kind+'-'+digest),String(now()),{flag:'wx',mode:0o600,flush:true});
}
function trust(h){
 const dir=path.join(path.dirname(installationOperationLock(publisher)),'recovery-v1');
 requireProof(fs.existsSync(dir)&&fs.realpathSync(dir)===dir,'未安装持久恢复信任库');
 const key=name=>crypto.createPublicKey(regular(path.join(dir,name+'.pem')));
 const signer=crypto.createPrivateKey(regular(path.join(dir,'publisher.key')));
 const approval=key('approval'),observer=key('observer');
 const keys=[approval,observer,crypto.createPublicKey(signer)];
 requireProof(keys.every(k=>k.asymmetricKeyType==='ed25519')&&new Set(keys.map(k=>k.export({format:'pem',type:'spki'}))).size===3,'签署角色冲突');
 const store=journal(dir,h.id,signer);
 if(fs.existsSync(path.join(dir,'spent-'+hash(h.id))))requireProof(store.events.at(-1)?.payload.state==='RECOVERY_CONSUMED','已消费或写入中断');
 return {dir,signer,approval,observer,...store};
}
function approval(t,purpose,event){
 const envelope=JSON.parse(regular(path.join(t.dir,purpose+'.json'))),a=verify(envelope,t.approval);
 fields(a,'protocol purpose subject approvalId issuer nonce notBefore expiresAt maxAgeSeconds');
 valid(id,a.approvalId,a.issuer);valid(sha,a.nonce);
 requireProof(a.protocol==='game-recovery-approval/v1'&&a.purpose===purpose&&a.subject===hash(event),'审批对象不符');
 requireProof(!t.events.some(e=>e.payload.authorization?.payload.nonce===a.nonce),'审批已使用');
 fresh(a,now(),now());
 return envelope;
}
function observe(t,d,binding){
 same(hash(regular(path.join(t.dir,'gateways.json'))),d.site.gatewayConfigSha256,'网关配置不符');
 const request={protocol:'game-recovery-observation/v1',challenge:crypto.randomBytes(32).toString('hex'),
  binding,historyId:d.incident.historyId,nextSql:d.nextSql};
 const envelope=runner.observe(request),o=verify(envelope,t.observer);
 fields(o,'request observedAt site original database gateways');
 same(o.request,request,'现场签章重放');
 requireProof(Number.isSafeInteger(o.observedAt)&&o.observedAt<=now()&&now()-o.observedAt<=120,'现场签章过期');
 const gateways=validateObservation(d,o);
 const digest=hash(envelope),file=path.join(t.dir,'proof-'+digest+'.json');
 // Project only declaration-bound fields and validated object facts into durable evidence.
 for(const g of o.gateways){
  fields(g,'gateway manifest objects');
  for(const obj of g.objects){
   fields(obj,'path objectSha256 httpsSha256 size status cache source type');
   valid(/^[\w.+-]+\/[\w.+-]+(?:;\s*charset=[\w-]+)?$/i,obj.type);
  }
 }
 fs.writeFileSync(file,encode(envelope),{flag:'wx',mode:0o600,flush:true});
 return {digest,gateways,observedAt:o.observedAt};
}
function material(root,h,candidate){
 const {d,declarationSha256}=load(root,publisher,h,candidate);
 const version=readPublisherRepositoryVersion(publisher);
 requireProof(version.gitVerified&&!version.dirty&&version.commit&&version.contentHash,'复核发布器版本不可信');
 const binding={declarationSha256,reviewerBuild:version.contentHash,reviewerCommit:version.commit,
  nodeSha256:hash(fs.readFileSync(process.execPath)),historySha256:d.incident.historySha256};
 return {d,binding};
}
function safe(error){return error instanceof Block?error.message:'恢复材料、执行器或可信存储不可用';}
function view(event){
 return event?{state:event.payload.state,subject:hash(event),record:event}:{state:'RECOVERY_REQUIRED'};
}
function inspect(root,h,candidate){
 const {d,binding}=material(root,h,candidate);
 return {state:'RECOVERY_REQUIRED',candidate,declaration:d,binding};
}
function standaloneStatus(history){
 const review=standalone.read(standalone.uniquePending(history));
 if(!review)return null;
 const {state,baseline,historyId,subject}=review;
 return {state,baseline,historyId,subject};
}
function state(h){
 const review=standalone.read(h);
 if(review)return {state:review.state,baseline:review.baseline,historyId:h.id,subject:review.subject};
 const t=trust(h),last=t.events.at(-1);
 return view(last);
}
async function action(root,h,candidate,op,subject,progress,refresh){
 requireProof(!standalone.read(h),'已有独立裁决，请读取状态');
 if(op==='inspect')return inspect(root,h,candidate);
 const t=trust(h),last=t.events.at(-1),p=last?.payload;
 if(op==='status')return view(last);
 if(op==='preview'){
  requireProof(p?.state!=='RECOVERY_CONSUMED','已消费，需另行调查');
  if(['RECOVERED','RECOVERY_VERIFIED'].includes(p?.state)){
   const v=p.verification?.payload||p;
   requireProof(now()>=v.authorization.payload.expiresAt||now()-v.proof.observedAt>v.authorization.payload.maxAgeSeconds
    ||now()>=p.authorization.payload.expiresAt||now()-v.proof.observedAt>p.authorization.payload.maxAgeSeconds,'已有有效复核，请先核对签署记录');
  }
  if(p?.state==='RECOVERY_RUNNING')t.append('RECOVERY_FAILED',{reason:'复核中断，原授权作废'});
  const {d,binding}=material(root,h,candidate);
  const proof=observe(t,d,binding);
  return view(t.append('RECOVERY_READY',{candidate,binding,declaration:d,proof}));
 }
 requireProof(last&&hash(last)===subject&&p.candidate===candidate,'请重新核对复核对象');
 const review=op==='review';
 requireProof((review&&p.state==='RECOVERY_READY')||(op==='decide'&&p.state==='RECOVERY_VERIFIED'),'状态不允许该操作');
 const authorization=approval(t,op,last);
 const {binding,d}=material(root,h,candidate);
 same(binding,p.binding,'复核输入漂移');
 const data={candidate,binding,authorization};
 seal(t,'nonce',authorization.payload.nonce);
 if(review)t.append('RECOVERY_RUNNING',data);
 try{
  const proof=observe(t,d,binding);
  fresh(authorization.payload,now(),now());
  requireProof(p.at<=now()&&now()-p.at<=authorization.payload.maxAgeSeconds,'预览已过期');
  if(review){
   const result=await runner.run(root,h,d,t.dir,progress);
   validateReview(d,result);
   const current=refresh();
   same(current.candidate,candidate,'复核中 master 漂移');
   same(material(root,current.h,candidate).binding,binding,'复核中身份漂移');
   const after=observe(t,d,binding);
   fresh(authorization.payload,proof.observedAt,now());
   return view(t.append('RECOVERY_VERIFIED',{...data,proof,after,result}));
  }
  validateReview(d,p.result);
  fresh(p.authorization.payload,p.proof.observedAt,now());
  const receipt={...data,proof,baseline:d.baseline,original:d.incident,site:d.site,inputs:d.inputs,nextSql:d.nextSql,
   verification:last};
  return view(t.append('RECOVERED',receipt));
 }catch(error){
  t.append('RECOVERY_FAILED',{...data,reason:safe(error)});
  throw error;
 }
}
function eligible(h,policy){
 const t=trust(h),receipt=t.events.at(-1),p=receipt?.payload;
 requireProof(p?.state==='RECOVERED'&&policy.baseline.commit===h.releaseCommit&&p.baseline===h.releaseCommit
  &&p.binding.historySha256===hash(JSON.stringify(h,null,2)+'\n'),'尚无有效裁决');
 const keys=new Set([...h.completedStepKeys,p.original.failedStep]);
 requireProof(policy.baseline.completed.every(k=>keys.has(k)),'基线证据不足');
 return {t,receipt,p};
}
function planIdentity(plan){
 const {gitCommit,appTag,includeStackDeploy,dryRun,remoteRehearsal,config,steps}=plan;
 return hash({gitCommit,appTag,includeStackDeploy,dryRun,remoteRehearsal,execution:config.execution.sha256,
  assessment:config.releaseImpactAssessment,migrations:config.databaseMigrations,ssh:config.remoteSshTarget,
  docker:config.dockerContext,steps:steps.map(s=>[s.key,s.productionAction,s.timeoutSeconds])});
}
function admit(root,h,plan,ticket,phase){
 const review=standalone.read(h);
 if(review)return standalone.admit(review,root,h,plan,ticket,phase,planIdentity(plan));
 const {t,p,receipt}=eligible(h,plan.config.execution);
 const {d,binding}=material(root,h,plan.gitCommit);
 for(const m of d.applied){
  const bytes=require('./recoveryProtocol').reader(root,plan.gitCommit)(m.path);
  same(hash(bytes.toString().replace(/\r\n/g,'\n')),m.sha256,'候选已执行迁移被改写');
 }
 requireProof(!plan.config.databaseMigrations.some(m=>d.applied.some(a=>a.sha256===m.sha256)),'拒绝更名重放');
 const reference=require('./recoveryProtocol').reader(root,plan.gitCommit)('release/publisher/game-recovery-receipt.json');
 same(JSON.parse(reference),{protocol:'game-recovery-reference/v1',receipt:hash(receipt),baseline:d.baseline},'缺少游戏侧裁决引用');
 same(binding,p.binding,'恢复输入已变化');
 same(plan.config.databaseMigrations.map(m=>m.filePath),d.nextSql,'迁移与恢复裁决不符');
 requireProof(plan.includeStackDeploy&&plan.config.releaseImpactAssessment.assessmentId!==h.releaseImpactAssessmentId,'需要新的部署评估');
 const payload={protocol:'game-recovery-plan/v1',receipt:hash(receipt),candidate:plan.gitCommit,planDigest:planIdentity(plan)};
 if(phase!=='preview')same(verify(ticket,crypto.createPublicKey(t.signer)),payload,'预览与正式请求不符');
 const v=p.verification.payload;
 const check=()=>{fresh(p.authorization.payload,p.at,now());fresh(v.authorization.payload,v.proof.observedAt,now());
  requireProof(now()-v.proof.observedAt<=p.authorization.payload.maxAgeSeconds,'复核已过期');};
 check();
 try{
  for(const proof of [v.proof,v.after,p.proof]){
   const env=JSON.parse(regular(path.join(t.dir,'proof-'+proof.digest+'.json')));
   same(hash(env),proof.digest,'归档被修改');validateObservation(d,verify(env,t.observer));
  }
  const proof=observe(t,d,binding);
  check();
  if(phase==='write'){
   seal(t,'spent',hash(h.id));
   t.append('RECOVERY_CONSUMED',{ticket,proof});
  }
  return sign(payload,t.signer);
 }catch(error){
  t.append('RECOVERY_FAILED',{reason:safe(error)});
  throw error;
 }
}
module.exports={pending,standalone,standaloneStatus,inspect,state,action,eligible,admit,safe,journal,sign,verify,fresh,planIdentity};
