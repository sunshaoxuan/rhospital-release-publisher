const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');

test('PowerShell migration uses only synthetic files and simulated service transitions',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'publisher-protected-'));
 try{
  const tool=path.resolve(__dirname,'../scripts/protected-migration.ps1');
  const fixture=path.resolve(__dirname,'fixtures/protectedMigration.ps1');
  const run=spawnSync(process.platform==='win32'?'pwsh.exe':'pwsh',
   ['-NoProfile','-NonInteractive','-File',fixture,tool,dir],
   {cwd:dir,encoding:'utf8',timeout:60000,env:{...process.env,POWERSHELL_TELEMETRY_OPTOUT:'1'}});
  assert.equal(run.status,0,run.error?.message||run.stderr+run.stdout);
  assert.match(run.stdout,/^migration_fixture=PASS negatives=\d+ links=4 junctions=84 gitPair=2 orderedCopy=1 quarantine=1 native=(True|False) switch=1 rollback=1 sealed=1\s*$/);
  assert(run.stdout.includes('native='+(process.platform==='win32'?'True':'False')));
  assert(Number(run.stdout.match(/negatives=(\d+)/)[1])>=104);
  console.log(run.stdout.trim());
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
