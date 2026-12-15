// Loaded only by the approved historical runner. Never forward child output.
const fs=require('node:fs'),cp=require('node:child_process'),mod=require('node:module');
const {pathToFileURL}=require('node:url');
const record=data=>fs.appendFileSync(process.env.REVIEW_TRACE,JSON.stringify(data)+'\n');
if(process.env.REVIEW_CHILD){
 const host=pathToFileURL(process.env.REVIEW_HOST).href;
 let count=0;
 globalThis.observeRecoveryProbe=async function(probe,options,summarize){
  const gateway=options.gateway.name,route=options.route;
  const expected=JSON.parse(process.env.REVIEW_GATEWAYS);
  if(gateway!==expected[Math.floor(count/3)]||route!==(count%3===2?'/run/newGameSteam':'/run/newGame'))throw Error('Unexpected probe');
  count++;
  record({start:gateway,route});
  const result=await probe(options);
  const summary=summarize(result);
  const bad=result.responses.find(r=>r.status>=400||!r.headers?.['x-cache']&&r.url.includes('/assets/'));
  let file;
  try{file=new URL(bad.url).pathname.match(/[\w.-]{1,96}\.\w+$/)?.[0];}catch{}
  record({gateway,route,ready:summary.launched,runtimeErrors:summary.runtimeErrorCount,failures:summary.networkFailureCount,
   badResponses:summary.badResponseCount,file,status:bad?.status});
  return result;
 };
 mod.registerHooks({load(url,context,next){
  const result=next(url,context);
  if(url!==host)return result;
  return {...result,source:Buffer.from(result.source).toString()+'\nconst originalProbe=runChromeProbe;\nrunChromeProbe=options=>globalThis.observeRecoveryProbe(originalProbe,options,summarizeProbe);\n'};
 }});
}else{
 const launch=cp.spawnSync;
 cp.spawnSync=function(command,args,options){
  if(command!==process.execPath)return launch(command,args,options);
  const result=launch(command,['--require',__filename,...args],{...options,env:{...options.env,
   REVIEW_CHILD:'1',REVIEW_GATEWAYS:process.env.REVIEW_GATEWAYS,REVIEW_TRACE:process.env.REVIEW_TRACE,REVIEW_HOST:process.env.REVIEW_HOST}});
  const line=result.stdout?.split(/\r?\n/).filter(Boolean).at(-1);
  const reason=String(result.stderr).match(/WebGL|CDP|FirstFloor|cache MISS|no ES module|4xx\/5xx|origin MISS|framebuffer|timed out|X-Cache|browser runtime errors|network requests failed/)?.[0];
  record({child:{exitCode:result.status,signal:result.signal||null,error:result.error?.code||null,
   lastLine:line==='game_static_delivery_validation=PASS probes=6'?line:null},reason});
  return result;
 };
 mod.syncBuiltinESMExports();
}
