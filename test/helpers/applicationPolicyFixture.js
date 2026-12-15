const fs=require('node:fs'),path=require('node:path');
const {loadApplicationPolicy,runWithApplicationPolicy}=require('../../src/applicationReleasePolicy');
const base=path.resolve(__dirname,'../fixtures/application-policy');
function fixturePolicy(){process.env.RELEASE_PUBLISHER_TEST_MODE='true';return loadApplicationPolicy(base,'latest');}
function enterFixturePolicy(){
  // Test-process scope only. The production loader always requires the candidate's own file.
  require('../../src/applicationReleasePolicy').enterTestPolicy(fixturePolicy());
}
function seedApplicationPolicy(root){
  const policy=JSON.parse(fs.readFileSync(path.join(base,'release/publisher/game-policy.json'),'utf8'));
  for(const file of ['release/publisher/game-policy.json',...policy.inputs]){const target=path.join(root,file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(base,file),target);}
}
module.exports={fixturePolicy,enterFixturePolicy,seedApplicationPolicy};

// Isolated local Git origin. Only committed material is visible to the real planner.
function gameMaterial({standby=false,extra=[],baseline,checks}={}) {
 const deploy=['resolve-ssh-target','game-prd2-migration-readiness','validate-game-release-resources',
  'read-remote-compose','game-database-preflight','publish-image','stage-game-static-assets',
  'verify-game-static-assets-predeploy','backup-game-release','pre-deploy-checklist',
  ...(standby?['verify-game-standby-candidate']:[]),'update-remote-compose','deploy-stack',
  'commit-game-cutover','final-runtime-check','game-prd2-runtime-contract','verify-game-static-delivery',
  ...extra,...(standby?['accept-game-standby-candidate']:[])];
 return {version:2,admission:{direction:'forward',modes:['image','deploy'],
   guards:['cutover-contract','jpa-schema','database-impact'],
   checks:checks||['test-game-backend','verify-game-static-assets-predeploy','pre-deploy-checklist','final-runtime-check','verify-game-static-delivery']},
   target:'game',gateway:'game-static',gatewayProbePath:'/sw.js',cutover:'online',standby,rehearsal:'rehearse-game-static-assets',
  scope:{paths:['Dockerfile','docker-compose.yml','entrypoint.sh','pom.xml'],prefixes:['src/main/','newrelic/','scripts/migration/']},
  baseline:{commit:baseline,status:'EXECUTED',evidence:'keys',completed:['final-runtime-check']},
  prepare:['git-status-before-update','validate-release-input','validate-game-static-delivery-prerequisites',
   'git-fetch','git-update','capture-release-commit','validate-release-impact-checklist','validate-game-sso-source',
   'validate-game-source-impact','test-game-backend','build-image','build-game-static-assets','validate-game-image'],
  image:['publish-image'],deploy,results:{command:'exit-zero',plugin:'release-candidate-validation/v1',
   markers:{'commit-game-cutover':'game_cutover_observation=PASS','final-runtime-check':'rollout_validation=PASS'},
   complete:'EXECUTED',failure:'ERROR',cancel:'CANCELLED',interrupt:'INTERRUPTED',afterWrite:'RECOVERY_REQUIRED',rollback:'stop',retry:'stop'}};
}
function fixtureOrigin(root,env,options={}) {
 const git=(...args)=>require('node:child_process').execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:'pipe',windowsHide:true}).trim();
 const put=(file,data)=>{const name=path.join(root,file);fs.mkdirSync(path.dirname(name),{recursive:true});fs.writeFileSync(name,typeof data==='string'?data:JSON.stringify(data));};
 const commit=()=>{git('add','.');git('-c','user.name=Fixture','-c','user.email=test@example.invalid','commit','-m','fixture');return git('rev-parse','HEAD');};
 git('init','-b','master');git('remote','add','origin',root);
 const impact='release/release-impact.json', existing=fs.existsSync(path.join(root,impact))?JSON.parse(fs.readFileSync(path.join(root,impact))):null;
 if(existing)fs.unlinkSync(path.join(root,impact));
 const baseline=commit();
 env.RELEASE_PUBLISHER_HISTORY_FILE=path.join(root,'.git','history.json');
 env.RELEASE_PUBLISHER_GATEWAY_STATIC_CONFIG=path.join(root,'.git','gateway.json');
 put('.git/gateway.json',{});
 put('.git/history.json',[{status:'EXECUTED',releaseTarget:'game',dryRun:false,includeStackDeploy:true,releaseCommit:baseline,completedStepKeys:['final-runtime-check']}]);
 const paths=existing?.targets.game.coveredRuntimePaths||['src/main/resources/demo.txt'];
 for(const file of paths)put(file,'fixture candidate');
 put(impact,existing||{schemaVersion:1,assessmentId:'fixture-execution',summary:'Fixture release for console validation',
  targets:{game:{riskLevel:'low',codeImpact:'Verify the isolated runtime candidate',databaseImpact:'none',checklistDecision:'existing-checks-sufficient',
   coveredRuntimePaths:paths,requiredChecks:['test-game-backend','verify-game-static-assets-predeploy','pre-deploy-checklist','final-runtime-check','verify-game-static-delivery'].map(stepKey=>({stepKey,reason:'Validate the candidate release contract'}))}}});
 const update=opts=>{put('release/publisher/game-execution.json',gameMaterial({...opts,baseline,checks:JSON.parse(fs.readFileSync(path.join(root,impact))).targets.game.requiredChecks.map(c=>c.stepKey)}));return commit();};
 return {update,commit,baseline,gitCommit:update(options)};
}
Object.assign(module.exports,{fixtureOrigin,gameMaterial});
