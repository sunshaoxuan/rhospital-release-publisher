const test=require('node:test'),assert=require('node:assert/strict');
const {planChanges,safePath}=require('../src/changeValidationPolicy');
const keys=paths=>planChanges('publisher',paths).checks.map(c=>c.key);
test('plugin modules select their isolated consumer once without application registries',()=>{
 const paths=['src/releasePlugin.js','src/releasePluginRunner.js','test/releaseWorktree.test.js'];
 const plan=planChanges('publisher',[...paths,...paths]);
 assert.deepEqual(plan.checks.map(c=>c.key),['publisher-plugin','publisher-source']);
 assert.deepEqual(plan.checks[0].tests,['test/releaseWorktree.test.js']);
 for(const file of paths)assert(plan.checks[0].inputs.includes(file));
 for(const repository of ['game','forum'])assert.throws(()=>planChanges(repository,paths),/committed release plugin/);
});
test('publisher controller owns its public contract and production safety consumers',()=>{
 const check=planChanges('publisher',['src/releasePublisherCore.js','server.js','public/app.js']).checks.find(check=>check.key==='publisher-plan');
 assert.equal(check.key,'publisher-plan');
 assert.equal(check.timeoutSeconds,process.platform==='win32'?900:420);
 assert.deepEqual(check.tests,['test/releasePublisherCore.test.js','test/releasePlanSources.test.js','test/applicationReleasePolicy.test.js','test/chromeTargetLifecycle.test.js','test/gameStaticAssets.test.js','test/gameStaticAssetsRehearsal.test.js']);
 for(const file of ['src/releasePluginCandidate.js','src/releasePlugin.js','src/gameProductionDatabase.js','test/helpers/ownedFixtures.js'])assert(check.inputs.includes(file),file);
 assert(!check.inputs.some(file=>/localCheckPolicy|currentBehavior|CheckInputs/.test(file)));
});
test('gateway route implementation and tests share one plan check',()=>{
 const paths=['scripts/game-static-assets.mjs','scripts/gateway-delta.py','test/gameStaticAssets.test.js','test/gameStaticAssetsRehearsal.test.js'];
 for(const file of paths)assert.deepEqual(keys([file]),['publisher-plan']);
 const [check]=planChanges('publisher',paths).checks;
 for(const file of [...paths,'src/gameExecution.js'])assert(check.inputs.includes(file));
 for(const file of paths.filter(p=>p.startsWith('test/')))assert.equal(check.tests.filter(t=>t===file).length,1);
 assert(!check.tests.includes('scripts/gateway-delta.py'));
 assert.deepEqual(keys([...paths,...paths]),['publisher-plan']);
});

test('changed shared gate infrastructure selects only explicit direct consumers',()=>{
 assert.deepEqual(keys(['src/changeValidationGit.js']),['publisher-policy','publisher-runner','publisher-plugin','publisher-source']);
 assert.deepEqual(keys(['src/changeValidationPolicy.js']),['publisher-policy','publisher-runner']);
 assert.deepEqual(keys(['src/changeValidationRunner.js']),['publisher-policy','publisher-runner','publisher-admin','publisher-console','publisher-diagnostics','publisher-outcome','publisher-recovery','publisher-version','publisher-plugin','publisher-plan','publisher-source','publisher-guest','publisher-upgrade']);
 assert.deepEqual(keys(['scripts/game-service-recovery.py']),['publisher-recovery']);
});

test('deployment status owns its Python sampler and dedicated business-free regression',()=>{
 assert.deepEqual(keys(['src/releaseOutcomeStatus.js','public/release-status.js']),['publisher-console','publisher-outcome']);
 assert.deepEqual(keys(['scripts/read-game-runtime-status.py']),['publisher-outcome']);
 const check=planChanges('publisher',['test/releaseOutcomeStatus.test.js']).checks[0];assert.equal(check.key,'publisher-outcome');
 assert(check.inputs.includes('scripts/read-game-runtime-status.py'));assert(!check.inputs.includes('src/releasePublisherCore.js'));
});
test('documents and image evidence remain static while archive metadata is excluded from runtime checks',()=>{
 const files=['CHANGELOG.md','docs/tasks/change.md','docs/evidence/run/scene.jpg','docs/evidence/run/crop.jpeg'];
 const plan=planChanges('publisher',[...files,...files]);
 assert.deepEqual(plan.checks.map(c=>c.key),['documents']);assert.deepEqual(plan.checks[0].inputs,files.sort());
 for(const file of ['src/manualArchiveChecks.json','src/designValidationLeaves.json','src/designEvidenceInputs.json']){
  assert.deepEqual(keys([file]),['documents']);
  assert(!planChanges('publisher',['src/releasePublisherCore.js']).checks.some(c=>c.inputs.includes(file)));
 }
});
test('migration retirement is audit-only and preserves exact publisher consumer checks',()=>{
 const retired=require('../docs/design/release-plugin-publisher-retirement.json');
 const selected=planChanges('publisher',retired.files);
 assert.deepEqual(new Set(selected.checks.map(c=>c.key)),new Set(retired.checks));
 assert(selected.checks.every(check=>check.kind==='node-tests'&&!check.inputs.some(file=>retired.files.includes(file))));
});
test('empty selection is valid, all unknown or unsafe scope fails closed with no full fallback',()=>{
 assert.deepEqual(keys([]),[]);
 for(const file of ['src/unmapped.js','docs/evidence/scene.webp','../outside','C:/outside','src\\other.js'])assert.throws(()=>planChanges('publisher',[file]));
 for(const file of ['','/root','a/../b','a//b'])assert.throws(()=>safePath(file));
 assert.throws(()=>planChanges('other',[]));
});
test('selection unions are deduplicated and every executable test is owned',()=>{
 const plan=planChanges('publisher',['src/changeValidationGit.js','src/changeValidationPolicy.js','src/releasePublisherCore.js','src/releasePlugin.js']);
 assert.equal(new Set(plan.checks.map(c=>c.key)).size,plan.checks.length);
 for(const check of plan.checks){
  assert.equal(new Set(check.inputs).size,check.inputs.length);
  for(const file of check.tests)assert(check.inputs.includes(file),file);
  assert(!check.tests.some(file=>/npm|mvn|gameReleasePreflight/.test(file)));
 }
});

test('public-only changes select console consumers without rerunning backend safety or business suites',()=>{
 for(const file of ['public/app.js','public/index.html','public/styles.css','src/releaseConsoleView.js']){
  const plan=planChanges('publisher',[file,file]);assert.deepEqual(plan.checks.map(check=>check.key),['publisher-console']);
  assert(plan.checks[0].tests.includes('test/releaseConsole.test.js'));
 }
 const backend=planChanges('publisher',['test/releasePublisherCore.test.js']).checks[0];
 assert.equal(backend.key,'publisher-plan');assert(!backend.inputs.includes('public/app.js'));
 assert.deepEqual(keys(['server.js']),['publisher-admin','publisher-console','publisher-plan']);
});

test('formal Source integration has its own unchanged consumer scope',()=>{
 assert.deepEqual(keys(['test/fullGateScope.test.js']),['publisher-source']);
 assert.deepEqual(keys(['test/releaseWorktree.test.js']),['publisher-plugin']);
 assert.deepEqual(keys(['test/releasePublisherCore.test.js']),['publisher-plan']);
 assert.deepEqual(keys(['server.js']),['publisher-admin','publisher-console','publisher-plan']);
 const checks=planChanges('publisher',['src/releasePublisherCore.js']).checks;
 assert.deepEqual(checks.map(check=>check.key),['publisher-admin','publisher-console','publisher-recovery','publisher-plan','publisher-source']);
 assert(checks.find(check=>check.key==='publisher-source').tests.includes('test/fullGateScope.test.js'));
 assert.deepEqual(keys(['src/releasePlanSources.js']),checks.map(check=>check.key));
 assert.deepEqual(keys(['test/releasePlanSources.test.js']),['publisher-plan']);
 for(const check of checks)assert(check.inputs.includes('src/releasePlanSources.js'));
});

test('retirement preserves the game transaction and publisher interruption checks',()=>{
 assert.deepEqual(keys(['test/gameDeploymentTransaction.test.js']),['publisher-recovery']);
 assert.deepEqual(keys(['test/releaseJobStore.test.js']),['publisher-console']);
 assert.deepEqual(keys(['scripts/game-deployment-transaction.py']),['publisher-console','publisher-recovery','publisher-plan','publisher-source']);
});

test('recovery verifier owns signed ingress, runner, observer and joint inputs exactly once',()=>{
 const files=['src/standaloneReview.js','src/gameRecovery.js','src/recoveryProtocol.js','src/recoveryRunner.js','scripts/recovery-observer.cjs','test/gameRecovery.test.js','test/fixtures/recovery.json'];
 const checks=planChanges('publisher',[...files,...files]).checks;
 assert.deepEqual(checks.map(c=>c.key),['publisher-recovery']);
 for(const file of files)assert.equal(checks[0].inputs.filter(f=>f===file).length,1);
 assert.equal(checks[0].tests.filter(f=>f==='test/gameRecovery.test.js').length,1);
 assert.throws(()=>keys(['scripts/unknown-review.cjs']),/UNMAPPED/);
});

test('admin owns its fixtures once and does not consume game evidence',()=>{
 const files=['test/adminRelease.test.js','docs/design/admin.example.json','test/fixtures/admin/driver.cjs'];
 const checks=planChanges('publisher',[...files,...files]).checks;
 assert.deepEqual(checks.map(c=>c.key),['publisher-admin']);
 assert.deepEqual(checks[0].tests,[files[0],'test/adminSourceV2.test.js','test/protectedRuntime.test.js','test/releaseHistoryMigration.test.js']);
 for(const file of ['test/adminSourceV2.test.js','test/fixtures/admin/observer.cjs','docs/design/admin-handover.example.json','test/fixtures/admin/site.cjs','docs/design/admin-source-v2.example.json']){
  assert.deepEqual(keys([file,file]),['publisher-admin']);
  assert(checks[0].inputs.includes(file));
 }
 assert.deepEqual(keys(['src/adminHandover.js']),keys(['src/adminSourceV2.js']));
 assert.deepEqual(keys(['src/adminSourceV2.js']),['publisher-admin','publisher-console','publisher-recovery','publisher-plugin','publisher-plan','publisher-source']);
 for(const file of [...files,'server.js','src/releaseJobStore.js','src/releaseConsoleView.js','src/releaseOutcomeStatus.js','docs/design/admin-first-install.example.json','src/adminRelease.js','src/releasePluginCandidate.js'])assert(checks[0].inputs.includes(file));
 assert(!checks[0].inputs.some(f=>f.startsWith('docs/evidence/')));
 assert.deepEqual(keys(['src/adminRelease.js']),['publisher-admin','publisher-plugin','publisher-source']);
});

test('diagnostic display selects direct consumers once without importing unrelated evidence',()=>{
 const source='src/releaseDiagnostics.js',leaf='test/releaseDiagnostics.test.js';
 assert.deepEqual(keys([source,source,leaf]),['publisher-console','publisher-diagnostics','publisher-outcome','publisher-plan']);
 assert.deepEqual(keys([leaf]),['publisher-diagnostics']);
 const checks=planChanges('publisher',[source]).checks;
 for(const check of checks)assert.equal(check.inputs.filter(f=>f===source).length,1);
 const diagnostic=checks.find(c=>c.key==='publisher-diagnostics');
 assert.deepEqual(diagnostic.tests,[leaf]);
 assert.deepEqual(diagnostic.inputs,[source,leaf]);
 assert(!keys(['public/app.js','scripts/read-game-runtime-status.py']).includes('publisher-diagnostics'));
});

test('image archive verifier follows policy consumers and fixtures only select plan',()=>{
 const verifier='src/GameImageArchive.java',example='docs/design/game-image-paths.example.json',fixture='test/helpers/gameImageFixture.py';
 assert.deepEqual(keys([verifier]),['publisher-console','publisher-recovery','publisher-plan','publisher-source']);
 assert.deepEqual(keys([example,fixture,example]),['publisher-plan']);
 const checks=planChanges('publisher',[verifier,fixture,example]).checks;
 for(const check of checks){
  assert.equal(check.inputs.filter(f=>f===verifier).length,1);
  for(const file of [example,fixture])assert.equal(check.inputs.includes(file),check.key==='publisher-plan');
 }
});

test('protected maintenance belongs to admin and runtime is tracked by all shared consumers',()=>{
 const tools=['scripts/protected-runtime.ps1','test/protectedRuntime.test.js'];
 const [check]=planChanges('publisher',tools.concat(tools)).checks;
 assert.deepEqual(keys(tools),['publisher-admin']);
 for(const file of tools)assert(check.inputs.includes(file));
 const shared=planChanges('publisher',['src/protectedRuntime.js']).checks;
 assert.deepEqual(shared.map(c=>c.key),keys(['src/adminSourceV2.js']));
 for(const c of shared)assert(c.inputs.includes('src/protectedRuntime.js'));
 assert.throws(()=>keys([...tools,'scripts/unregistered.ps1']));
});

test('offline protected upgrade has one bounded leaf and no application execution',()=>{
 const files=['scripts/protected-upgrade.ps1','test/protectedUpgrade.test.js'];
 const plan=planChanges('publisher',[...files,...files]);
 assert.deepEqual(plan.checks.map(c=>c.key),['publisher-guest','publisher-upgrade']);
 assert.deepEqual(plan.checks[1].tests,[files[1]]);
 for(const p of [...files,'scripts/protected-runtime.ps1','server.js'])assert(plan.checks[1].inputs.includes(p));
 assert.equal(plan.productionActions,false);
 assert.throws(()=>keys([...files,'scripts/other-upgrade.ps1']));
});

test('offline guest leaf owns only the harness, synthetic tests and pinned interruption contract',()=>{
 const pair=['scripts/offline-guest-acceptance.ps1','test/offlineGuestAcceptance.test.js'];
 for(const paths of [[pair[0]],[pair[1]],[...pair,...pair]]){
  const plan=planChanges('publisher',paths);
  assert.deepEqual(keys(paths),['publisher-guest']);
  assert.deepEqual(plan.checks[0].inputs,[...pair,'scripts/protected-upgrade.ps1']);
  assert.deepEqual(plan.checks[0].tests,[pair[1]]);
  assert.equal(plan.productionActions,false);
 }
 assert.deepEqual(keys(['test/protectedUpgrade.test.js']),['publisher-upgrade']);
 assert.throws(()=>keys(['scripts/offline-guest-acceptance-copy.ps1']),/UNMAPPED/);
});
