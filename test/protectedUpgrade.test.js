'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const file='scripts/protected-upgrade.ps1';
const source=fs.readFileSync(file,'utf8');
const runtime='scripts/protected-runtime.ps1';
const read=p=>fs.readFileSync(p,'utf8').replaceAll('\r\n','\n');
const sha=createHash('sha256').update(read(runtime)).digest('hex');
test('only immutable, independently reviewed helper functions are loaded',()=>{
 assert.ok(source.includes("$pin='"+sha+"'"));
 assert.match(source,/\$Action='Check'/);
 assert.doesNotMatch(source,/Start-Process|Invoke-Expression|SetEnvironmentVariable|\/api\/(?:plan|execute)|--no-verify|Set-ExecutionPolicy|git pull/i);
 for(const p of [runtime,'src/protectedRuntime.js','server.js','scripts/run-release-console.ps1']){
  const bytes=Buffer.from(read(p));
  const oid=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  assert.ok(source.includes("'"+p+"'='"+oid+"'"),p);
 }
});
test('upgrade requires strict evidence, local trust, exact version, idle barrier and reversible original layout',()=>{
 const script=String.raw`
 $ErrorActionPreference='Stop'
 Set-StrictMode -Version Latest
 foreach($path in 'scripts/protected-runtime.ps1','scripts/protected-upgrade.ps1'){
  $err=$null
  $ast=[Management.Automation.Language.Parser]::ParseFile((Resolve-Path $path),[ref]$null,[ref]$err)
  if($err){throw $err}
  foreach($fn in $ast.EndBlock.Statements){
   if($fn -is [Management.Automation.Language.FunctionDefinitionAst] -and $fn.Name -in
     'Need','ExactKeys','HostSpec','BuildProof','BytesHash','ReadBoundJson','ImageRole','ImageBytes','HostProcess','SameChain','TreeFacts','Scope','SourceProof','TrustPaths','LiveResult','AllowRollback','HostLine','StateName','StateCheck','Rules','ChildFlags','CandidateIdentity'){
    . ([scriptblock]::Create($fn.Extent.Text))
   }
  }
 }
 function Reject($fn){try{& $fn}catch{if($_.Exception.Message -notlike 'BLOCKED *'){throw};return};throw "accepted $fn"}
 $root='C:\protected'
 $old="$root\old"
 $new="$root\new"
 $base='a'*40
 $origin='fixture'
 $now=[long]100
 $doc=@{protocol='publisher-upgrade/v2';repository=$origin;baseline=$base;master=('b'*40);tree=('c'*40);
  sid='S-1-5-21-1-2-3-4';expires=[long]200;formal='PASS';rollback=$true}
 $doc.oldSource='a801d7c71fccf50677d53b6e511e0a63bca414f0acd9e0519bb8df54809df60d'
 $doc.newSource='053f902b70827d824a8eeeef1512e2594f1d65ce965062c30e7b101a539b8a02'
 $doc.oldHost='1'*64;$doc.newHost='2'*64;$doc.oldBuild='3'*64;$doc.newBuild='4'*64;$doc.oldContent='5'*64
 foreach($k in 'newContent','history','snapshot','bundle','source','git','gitConfig','tool'){$doc[$k]='d'*64}
 Scope $doc $now
 $bad=$doc.Clone();$bad.protocol='publisher-upgrade/v1';Reject {Scope $bad $now}
 foreach($k in $doc.psbase.Keys){$bad=$doc.Clone();$bad.Remove($k);Reject {Scope $bad $now}}
 foreach($kind in 'Host','Source','Build','Content'){
  $bad=$doc.Clone();$bad["new$kind"]=$doc["old$kind"];Reject {Scope $bad $now}
 }
 $a=HostSpec $old;$b=HostSpec $new
 Reject {HostSpec "$new-x"}
 foreach($spec in $a,$b){
  $build=@{protocol='publisher-host-build/v1';repository=$origin;review='APPROVED';buildId='f-1';reviewer='two';builder='one'
   compiler='C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe';compilerSha256='f'*64
   recipe='d6f07cf728a428c632f1aaaefb07284eedb234f1927a6623f58b975aa27d2816'}
  foreach($k in 'role','commit','tree','content','blob','source','image'){$build[$k]=$spec[$k]}
  BuildProof $build $spec
  foreach($k in $build.psbase.Keys){$bad=$build.Clone();$bad.Remove($k);Reject {BuildProof $bad $spec}}
  foreach($k in 'role','commit','tree','content','blob','source','image','recipe','compiler','review','compilerSha256'){
   $bad=$build.Clone();$bad[$k]='wrong';Reject {BuildProof $bad $spec}
  }
  $bad=$build.Clone();$bad.reviewer=$bad.builder;Reject {BuildProof $bad $spec}
 }
 Reject {BuildProof $build $a}
 function Facts {Need ($HostSha256 -ceq $expected.image -and $Commit -ceq $expected.commit -and $exe -ceq "$rt\$binary") 'wrong scoped facts'}
 function VerifyTree($path,$id){Need ($id -ceq $expected.commit -and $HostSha256 -ceq $expected.image) 'wrong scoped links'}
 $binary='test.exe'
 $expected=$a;TreeFacts $old
 $expected=$b;TreeFacts $new
 $expected=$a;TreeFacts $old
 Reject {TreeFacts $new}
 foreach($k in 'protocol','repository','baseline','master','tree','sid','formal','source','bundle','gitConfig'){
  $bad=$doc.Clone();$bad[$k]='wrong';Reject {Scope $bad $now}
 }
 Reject {Scope ($doc+@{extra=1}) $now}
 Reject {Scope $doc 201}
 $keys=@('documents','publisher-policy','publisher-runner','publisher-admin','publisher-plan','publisher-plugin','publisher-console','publisher-source','publisher-recovery','publisher-upgrade')
 $r=@{state='PASS';baseline=$base;candidateTree=$doc.tree;policyIdentity=$doc.tree;changedPaths=@('server.js');selectedKeys=$keys;
  checks=@($keys|ForEach-Object {@{key=$_;reused=$true}})}
 SourceProof $r
 $bad=$r.Clone();$bad.selectedKeys=$keys[0..8];$bad.checks=$r.checks[0..8];Reject {SourceProof $bad}
 $bad=$r.Clone();$bad.policyIdentity=$doc.master;Reject {SourceProof $bad}
 $bad=$r.Clone();$bad.selectedKeys=$keys+$keys;Reject {SourceProof $bad}
 $bad=$r.Clone();$bad.checks=@();Reject {SourceProof $bad}
 $bad=$r.Clone();$bad.state='FAIL';Reject {SourceProof $bad}
 $lf=[char]10
 TrustPaths (@($root,$old,$new) -join $lf)
 Reject {TrustPaths (@($root,$old) -join $lf)}
 Reject {TrustPaths (@($root,$old,$new,'*') -join $lf)}
 $proof='fixture'
 function PinnedJson($p,$hash){$r}
 $members=@(
  'febfe3634029bc35677087f000d071041da83358 scripts/protected-runtime.ps1',
  '92ece684144758f4aa5e9428a680709f188b2ee8 scripts/run-release-console.ps1',
  '493809b792b24d48f78ab91c406e92f6c4c10ffa server.js',
  'ddc52beaad5b22318ecda93affae37b0cd8b3eb8 src/protectedRuntime.js',
  '86522ee6224f1649cb6e9619f1959840650d17a1 service/RHospitalReleaseConsoleService.cs',
  '5c44861e9b05950071662129990fbe1e735fc1bb scripts/build-windows-service.ps1',
  '1111111111111111111111111111111111111111 scripts/protected-upgrade.ps1'
 )
 $listing=($members | ForEach-Object {'100644 blob '+$_.Replace(' ',[string][char]9)}) -join $lf
 function GitAt($dir,$argv){
  switch($argv[0]){
   'rev-parse' {$doc.tree}
   'merge-base' {$argv[1]}
   'hash-object' {'1'*40}
   'diff' {'server.js'}
   'ls-tree' {$listing}
   default {throw 'unexpected invocation'}
  }
 }
 CandidateIdentity
 $good=$listing
 $listing=$good.Replace($b.blob,$a.blob);Reject {CandidateIdentity}
 $listing=$good.Replace(('1'*40),('2'*40));Reject {CandidateIdentity}
 $listing=$good.Replace('493809b792b24d48f78ab91c406e92f6c4c10ffa','bc5c1d6f6f0c450e364aec2b76e4ce9821cd61b0')
 Reject {CandidateIdentity}
 $listing=$good.Replace('100644','120000')
 Reject {CandidateIdentity}
 $listing=$good.Replace('server.js','server2.js')
 Reject {CandidateIdentity}
 $listing=$good
 $r.changedPaths=@('extra')
 Reject {CandidateIdentity}
 $jobs=@{busy=$false;job=$null}
 $run=@{commit=$base;processId=42;contentHash=$doc.oldContent;dirty=$false}
 $v=@{runtime=$run;repository=$run.Clone();status='UP_TO_DATE';publisherUpdateProtocol=1}
 LiveResult $v $jobs 42 $base $doc.oldContent $false
 Reject {LiveResult $v $jobs 43 $base $doc.oldContent $false}
 Reject {LiveResult $v $jobs 42 $base $doc.oldContent $true}
 $v.status='UNCOMMITTED_CHANGES'; $v.repository.dirty=$true
 LiveResult $v $jobs 42 $base $doc.oldContent $true
 $jobs.busy=$true; Reject {LiveResult $v $jobs 42 $base $doc.oldContent $true}
 $jobs.busy=$false
 $run.commit=$doc.master;$run.contentHash=$doc.newContent;$v.repository=$run.Clone();$v.status='UP_TO_DATE'
 $v.protectedRuntime=1;$v.adminBinding='none'
 LiveResult $v $jobs 42 $doc.master $doc.newContent $false
 $v.adminBinding='plan';Reject {LiveResult $v $jobs 42 $doc.master $doc.newContent $false}
 $v.adminBinding='none';$v.protectedRuntime=0;Reject {LiveResult $v $jobs 42 $doc.master $doc.newContent $false}
 $identity=@{Name='domain\operator'}
 $binary='host.exe'
 $Token='fixture'
 $ApprovalSha256='approved'
 $s=@{PathName=(HostLine $new);ProcessId=77}
 $proc=@{ProcessId=77;Name='RHospitalReleaseConsoleService.build.exe';SessionId=0;ExecutablePath="$new\$binary";CommandLine=$s.PathName}
 HostProcess $s $proc $new $true
 Reject {HostProcess $s $proc $old $true}
 foreach($k in $proc.psbase.Keys){$bad=$proc.Clone();$bad[$k]='9';Reject {HostProcess $s $bad $new $true}}
 $chain=@{ProcessId=77;runnerPid=78;nodePid=79;started=1;PathName=$s.PathName}
 SameChain $chain $chain
 foreach($k in $chain.psbase.Keys){$bad=$chain.Clone();$bad[$k]=3;Reject {SameChain $chain $bad}}
 $record=@{owner='fixture';hostPid=[long]43;protocol=$doc.protocol;oldHost=$doc.oldHost;newHost=$doc.newHost;approval=$ApprovalSha256;prior=(HostLine $old);candidate=(HostLine $new)}
 $lease=@{pid=[long]100;kind='update';schema=[long]1;token=$Token}
 AllowRollback $record $lease $record.candidate
 AllowRollback $record $lease $record.prior
 foreach($k in 'oldHost','newHost','protocol','approval','candidate','prior'){
  $bad=$record.Clone();$bad[$k]='wrong';Reject {AllowRollback $bad $lease $record.candidate}
 }
 Reject {AllowRollback $record $lease 'other'}
 $lease.kind='job';Reject {AllowRollback $record $lease $record.prior}
 $lease.kind='update';$doc.rollback=$false;Reject {AllowRollback $record $lease $record.prior}
 StateName '.release-history.json.admin-first-install' $true
 foreach($leaf in 'admin-v2-8787.json','admin-preview-8787.json','.release-history.json.admin-reviewed-v1','.release-history.json.admin-v2-pending','.release-history.json.admin-first-install'){
  Reject {StateName $leaf $false}
 }
 $state='history';$work='work';$binding='v2';$execute='execute';$svc='service'
 function Exists($p){$p -eq $occupied}
 foreach($occupied in $state,$work,$binding,$execute){Reject {StateCheck}}
 $admins=@('system','admins')
 $UserSid='operator'
 $log=@{IdentityReference=@{Value=$UserSid};AccessControlType='Allow';PropagationFlags=0;InheritanceFlags=0;FileSystemRights=0x1201bf}
 Rules original admins @($log)
 Reject {Rules read admins @($log)}
 $log.FileSystemRights=0x1301bf;Reject {Rules original admins @($log)}
 # Synthetic in-memory compilation only. No image is loaded or launched.
 $temp=[IO.Path]::GetTempFileName()
 try{
  function Material($path,$hash){Need ((BytesHash ([IO.File]::ReadAllBytes($path))) -ceq $hash) 'fixture digest'}
  [IO.File]::WriteAllText($temp,'{"v":1}')
  $hash=BytesHash ([IO.File]::ReadAllBytes($temp))
  Need ((ReadBoundJson $temp $hash).v -eq 1) 'material parser'
  [IO.File]::WriteAllText($temp,'{"v":1,"V":2}')
  Reject {ReadBoundJson $temp $hash}
  $dup=BytesHash ([IO.File]::ReadAllBytes($temp));Reject {ReadBoundJson $temp $dup}
  foreach($role in 'old','new'){
   $svcMethod=if($role -eq 'old'){'StopChildProcessTree'}else{'RetireRunner'}
   $extra=if($role -eq 'old'){''}else{'class Runner {void Drain(){} void Close(){}} partial class NativeMethods {void QueryInformationJobObject(){}}'}
   $cs='class ReleaseConsoleService {static void Main(){} void OnStart(){} void '+$svcMethod+'(){}} class InteractiveProcessLauncher {void TryStart(){}} partial class NativeMethods {void CreateKillOnCloseJob(){}} '+$extra
   $syntax=[Microsoft.CodeAnalysis.CSharp.CSharpSyntaxTree]::ParseText($cs)
   $reference=[Microsoft.CodeAnalysis.MetadataReference]::CreateFromFile([object].Assembly.Location)
   $comp=[Microsoft.CodeAnalysis.CSharp.CSharpCompilation]::Create('Fixture').AddSyntaxTrees($syntax).AddReferences($reference)
   $comp=$comp.WithOptions($comp.Options.WithOutputKind([Microsoft.CodeAnalysis.OutputKind]::WindowsApplication))
   $mem=[IO.MemoryStream]::new()
   try{
    $res=$comp.Emit($mem)
    if(!$res.Success){throw ($res.Diagnostics -join ' ')}
    $bytes=$mem.ToArray()
   }finally{$mem.Dispose()}
   [IO.File]::WriteAllBytes($temp,$bytes)
   $spec=@{role=$role;image=BytesHash $bytes}
   $copy=ImageBytes $temp $spec
   Need ((BytesHash $copy) -ceq $spec.image) 'image changed'
   $spec.role=if($role -eq 'old'){'new'}else{'old'}
   Reject {ImageBytes $temp $spec}
   [IO.File]::WriteAllText($temp,'replacement')
   Reject {ImageBytes $temp $spec}
  }
 }finally{[IO.File]::Delete($temp)}
 'SCOPE_PASS'
 `;
 assert.equal(execFileSync('pwsh',['-NoProfile','-NonInteractive','-Command',"& ([scriptblock]::Create([Console]::In.ReadToEnd()))"],{input:script,encoding:'utf8',timeout:30000}).trim(),'SCOPE_PASS');
});
test('service switch preserves native lock through the version handshake, boot reads no history before Prepare',()=>{
 const server=read('server.js');
 assert.match(server,/if\(protectedMode && independentEnv\)runtime.current\(__dirname\)/);
 const probe=server.slice(server.indexOf("pathname === '/api/version'"),server.indexOf("pathname === '/api/config'"));
 assert.match(probe,/protectedRuntime:1/);
 assert.doesNotMatch(probe,/runtime.current|assertPublisherActionReady|readReleaseHistory/);
 const activity=server.slice(server.indexOf("pathname === '/api/jobs/active'"),server.indexOf("pathname.startsWith('\/api\/jobs\/')"));
 assert.match(activity,/publisherActivity/);
 assert.doesNotMatch(activity,/runtime.current|assertPublisherActionReady|readReleaseHistory/);
 assert.match(source,/SameChain \$initial \$live/);
 assert.match(source,/TreeFacts \$old\s+TreeFacts \$new\s+Fence\s+SameChain \$running/);
 assert.match(source,/HostMaterials\s+Material \$bundle/);
 const section=(a,b)=>source.slice(source.indexOf('function '+a),source.indexOf('function '+b));
 const ordered=(block,...steps)=>{
  let at=-1;
  for(const step of steps){at=block.indexOf(step,at+1);assert.ok(at>=0,step);}
 };
 ordered(section('SwitchTree','AllowRollback'),'Move("$stage\\lock",$lock)','WriteNew $guard','Live $old $true','Fence','Stop-Service','Stopped','Move($guard','Activate');
 ordered(section('Activate','SwitchTree'),'Fence','TreeFacts','Stopped','sc.exe','Stopped','Fence','Start-Service','Live $dir','TreeFacts','Fence','Own','Move($lock');
 ordered(section('RecoverTree','Upgrade'),'AllowRollback','Fence','TreeFacts $old','Live $new','Stop-Service','Stopped','Activate');
 assert.doesNotMatch(source,/ReadAllBytes\("\$old\\\$binary"\)/);
 ordered(section('PrepareTree','TreeFacts'),'CandidateIdentity','worktree','ImageBytes $artifact (HostSpec $new)','WriteNew "$new\\$binary" $bytes','Material "$new\\$binary" $doc.newHost','WriteNew $log',"'Write','Allow'",'Set-Acl -LiteralPath $log');
 assert.match(read('src/publisherOperationLock.js'),/kind !== 'job'/);
 assert.match(read('src/publisherVersion.js'),/publisher-update-\*\.guard/);
});
