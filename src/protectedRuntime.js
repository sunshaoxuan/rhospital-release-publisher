'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const home='C:\\Program Files\\RHospitalPublisher';
const name='.release-history.json';
const stat=file=>fs.lstatSync(file,{throwIfNoEntry:false});
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function requireState(ok){
  if(!ok)throw Error('受保护安装路径、历史或审批身份异常');
}
function plain(file,dir=false){
  const s=stat(file);
  requireState((dir?s?.isDirectory():s?.isFile() && s.nlink===1) && fs.realpathSync.native(file)===file);
}
function layout(root,runtime=root){
  const service=path.join(root,'.service');
  const state=path.join(service,'history');
  const work=path.join(service,'worktrees');
  const canonical=path.join(root,name);
  const file=path.join(state,name);
  for(const dir of [root,service,state,work])plain(dir,true);
  plain(file);
  const archive=file+'.admin-reviewed-v1';
  if(stat(archive))plain(archive);
  requireState(stat(canonical)?.isSymbolicLink() && fs.readlinkSync(canonical)===file);
  const aliases=[canonical];
  if(runtime!==root){
    const releases=path.join(service,'releases');
    plain(releases,true);
    plain(runtime,true);
    const link=path.join(runtime,name);
    requireState(path.dirname(runtime)===releases && /^[0-9a-f]{12}$/.test(path.basename(runtime)) &&
      stat(link)?.isSymbolicLink() && fs.readlinkSync(link)===canonical);
    aliases.push(link);
  }
  for(const alias of aliases){
    requireState(fs.realpathSync.native(alias)===file);
    for(const suffix of ['.admin-reviewed-v1','.admin-v2-pending',...(alias===canonical?[]:['.admin-first-install'])])
      requireState(!stat(alias+suffix));
  }
  requireState(!stat(file+'.admin-first-install'));
  const marker=canonical+'.admin-first-install';
  if(stat(marker))plain(marker);
  return {service,file,work,marker};
}
function protectedRoot(runtime){
  if(process.platform!=='win32')return false;
  const rel=path.relative(home,runtime);
  if(rel.startsWith('..'+path.sep)||path.isAbsolute(rel))return false;
  requireState(runtime===home || path.dirname(runtime)===path.join(home,'.service','releases'));
  return true;
}
function current(runtime,env=process.env){
  if(!protectedRoot(runtime))return null;
  requireState(env.RELEASE_PUBLISHER_HISTORY_FILE===undefined && env.RELEASE_PUBLISHER_JOBS_FILE===undefined);
  return layout(home,runtime);
}
function history(runtime,env=process.env){
  return current(runtime,env)?.file || path.resolve(env.RELEASE_PUBLISHER_HISTORY_FILE || path.join(runtime,name));
}
function worktrees(runtime){
  return current(runtime)?.work || path.resolve(runtime,'.release-worktrees');
}
function protectedFile(file){
  return process.platform==='win32' && file===path.join(home,'.service','history',name);
}
function marker(file){
  return (protectedFile(file)?path.join(home,name):file)+'.admin-first-install';
}
function assertIdle(file){
  requireState(!stat(file+'.admin-v2-pending'));
  requireState(!fs.readdirSync(path.dirname(file)).some(n=>n.startsWith(name+'.') && n.endsWith('.tmp')));
}
function approval(service,commit){
  const file=path.join(service,'admin-execute-8787.json');
  const binding=path.join(service,'admin-v2-8787.json');
  if(!stat(file))return null;
  const read=()=>{
    const round=require('./adminHandover').protection();
    const raw=round.read(file,true);
    const hash=sha(round.read(binding,true));
    round.finish();
    const grant=JSON.parse(raw);
    const {planDigest,expiresAt}=grant;
    requireState(raw.equals(Buffer.from(JSON.stringify({protocol:'admin-execute/v1',commit,bindingSha256:hash,planDigest,expiresAt}))) &&
      typeof planDigest==='string' && /^[0-9a-f]{64}$/.test(planDigest) && Date.parse(expiresAt)>Date.now() &&
      new Date(expiresAt).toISOString()===expiresAt);
    return {digest:sha(raw),planDigest};
  };
  const initial=read();
  return plan=>requireState(initial.digest===read().digest && plan===initial.planDigest);
}
function localPlan(req){
  const {remoteAddress,localAddress,localPort}=req.socket;
  requireState(req.url==='/api/plan' && localPort===8787 && localAddress==='192.168.20.218' &&
    remoteAddress===localAddress && req.headers.host===localAddress+':8787' &&
    /^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']||'') &&
    !Object.keys(req.headers).some(k=>/^(?:origin$|referer$|sec-fetch-|forwarded|x-forwarded|x-real-ip|via$|proxy-)/i.test(k)));
}
module.exports={layout,protectedRoot,current,worktrees,history,marker,protectedFile,approval,localPlan,assertIdle};
