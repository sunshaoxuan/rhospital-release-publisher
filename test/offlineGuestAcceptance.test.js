'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const file='scripts/offline-guest-acceptance.ps1';
const text=fs.readFileSync(file,'utf8');
const original=fs.readFileSync('scripts/protected-upgrade.ps1','utf8').replaceAll('\r\n','\n');
const stop='UNBARRIER serviceStopped=true updateLockHeld=true';
test('guest pins the exact synchronous point and never changes the retained lock',()=>{
 assert.ok(text.includes(createHash('sha256').update(original).digest('hex')));
 assert.equal(original.split(stop).length,2);
 assert.ok(original.includes(`[IO.File]::Move($guard,"$stage\\retired.guard")
 '${stop}'
 TreeFacts $old
 Activate $initial.PathName $line $new`));
 assert.ok(text.includes('& $upgrade -Action Switch -ApprovalSha256 $permit.approval | ForEach-Object {CutConsumer $_ $events $fault}'));
 assert.doesNotMatch(text,/Stop-Process|\.Kill\(|Stop-Service|Remove-Item|Move-Item|Set-Content|Invoke-Expression|Set-ExecutionPolicy|--no-verify|git pull|\/api\/(?:plan|execute)/i);
 assert.equal((text.match(/Invoke-RestMethod/g)||[]).length,2);
 assert.match(text,/function RunGuest \{\s+Isolation\s+if/);
 assert.match(text,/\$event=ChildSwitch[\s\S]+Retained \$event[\s\S]+NewRecord 'interrupted'/);
 assert.match(text,/\$permit.incident[\s\S]+\$facts=Retained \$event[\s\S]+& \$upgrade -Action Rollback/);
 assert.match(text,/\$child.WaitForExit\(900000\) -and \$child.HasExited -and \$child.ExitCode -eq 0/);
});
test('only pure predicates and a synthetic synchronous PowerShell producer run in cloud',()=>{
 const command=String.raw`
 $ErrorActionPreference='Stop'
 Set-StrictMode -Version Latest
 $errors=$null
 $tree=[Management.Automation.Language.Parser]::ParseFile((Resolve-Path '${file}'),[ref]$null,[ref]$errors)
 if($errors.Count){throw $errors[0]}
 foreach($item in $tree.EndBlock.Statements){
  if($item -is [Management.Automation.Language.FunctionDefinitionAst] -and
    $item.Name -cin 'Require','RequirePair','RoleFacts','BundleFacts','PermitFacts','NetworkFacts','TransitionToken','CutConsumer','InterruptWorker','IncidentFacts'){
   . ([scriptblock]::Create($item.Extent.Text))
  }
 }
 function Reject([scriptblock]$operation){
  try{& $operation}catch{if($_.Exception.Message -notlike 'GUEST BLOCKED *'){throw};return}
  throw 'accepted negative fixture'
 }
 $uuid='11111111-2222-3333-4444-555555555555'
 $sid='S-1-5-21-7-8-9-1001'
 $token='aaaa1111-bbbb-4321-aaaa-000000000000'
 $digest='a'*64
 $permit=@{protocol='publisher-offline-guest/v2';run=$token;vm=$uuid;sid=$sid;scenario='recovery';step='Interrupt'
  expires=[long]101;harness=$digest;oldHost=('1'*64);newHost=('2'*64);oldBuild=('3'*64);newBuild=('4'*64);bundle=$digest;node=$digest;git=$digest;approval=$digest;token='';incident=''}
 PermitFacts $permit $uuid $sid Interrupt 100
 $bad=$permit.Clone();$bad.protocol='publisher-offline-guest/v1';Reject {PermitFacts $bad $uuid $sid Interrupt 100}
 $bad=$permit.Clone();$bad.newHost=$bad.oldHost;Reject {PermitFacts $bad $uuid $sid Interrupt 100}
 $bad=$permit.Clone();$bad.newBuild=$bad.oldBuild;Reject {PermitFacts $bad $uuid $sid Interrupt 100}
 $old='old';$new='new';$base='a'*40;$target='b'*40;$treeId='c'*40
 $fix='bd77d2ee5c1fb6a6bc32dd49006afd5317d51e42'
 $paths=@(1..31|ForEach-Object {"item$_"});$receipt=@{changedPaths=$paths};$head="$target refs/heads/master"
 BundleFacts $head $base $fix $treeId 'false' $paths $receipt
 Reject {BundleFacts @($head,$head) $base $fix $treeId 'false' $paths $receipt}
 Reject {BundleFacts "$base refs/heads/master" $base $fix $treeId 'false' $paths $receipt}
 Reject {BundleFacts $head $base $base $treeId 'false' $paths $receipt}
 Reject {BundleFacts $head $base $fix $treeId 'true' $paths $receipt}
 Reject {BundleFacts $head $base $fix $treeId 'false' $paths[30..0] $receipt}
 Reject {RoleFacts $new $base}
 Reject {RoleFacts $old $target}
 $origin='fixture'
 function Need($ok,$why){Require $ok $why}
 $formal=[Management.Automation.Language.Parser]::ParseFile((Resolve-Path 'scripts/protected-upgrade.ps1'),[ref]$null,[ref]$errors)
 foreach($fn in $formal.EndBlock.Statements){
  if($fn -is [Management.Automation.Language.FunctionDefinitionAst] -and $fn.Name -cin 'ExactKeys','BuildProof'){
   . ([scriptblock]::Create($fn.Extent.Text))
  }
 }
 foreach($spec in (RoleFacts $old $base),(RoleFacts $new $target)){
  $spec.content=$digest
  $proof=$spec+@{protocol='publisher-host-build/v1';repository=$origin;review='APPROVED';buildId='f-1';reviewer='two';builder='one'
   compiler='C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe';compilerSha256='f'*64;recipe='d6f07cf728a428c632f1aaaefb07284eedb234f1927a6623f58b975aa27d2816'}
  BuildProof $proof $spec
  $proof.image=if($spec.role -eq 'old'){$permit.newHost}else{$permit.oldHost}
  Reject {BuildProof $proof $spec}
  $proof.image=$spec.image;$proof.reviewer=$proof.builder;Reject {BuildProof $proof $spec}
 }
 Reject {RequirePair @{protocol='publisher-upgrade/v2';oldHost=$permit.newHost;newHost=$permit.oldHost}}
 Reject {PermitFacts $permit $uuid $sid Interrupt 101}
 Reject {PermitFacts $permit $token $sid Interrupt 100}
 Reject {PermitFacts $permit $uuid ($sid+'9') Interrupt 100}
 foreach($key in @($permit.Keys)){$bad=$permit.Clone();$bad.Remove($key);Reject {PermitFacts $bad $uuid $sid Interrupt 100}}
 $bad=$permit.Clone();$bad.extra=1;Reject {PermitFacts $bad $uuid $sid Interrupt 100}
 $bad=$permit.Clone();$bad.step='Switch';Reject {PermitFacts $bad $uuid $sid Switch 100}
 $bad.scenario='success';PermitFacts $bad $uuid $sid Switch 100
 $bad=$permit.Clone();$bad.step='Rollback';Reject {PermitFacts $bad $uuid $sid Rollback 100}
 $bad.token=$token;$bad.incident=$digest;PermitFacts $bad $uuid $sid Rollback 100
 $a=@(@{InterfaceDescription='Microsoft KM-TEST Loopback Adapter';Status='Up';ifIndex=9})
 $n=@(@{ServiceName='kmloop';InterfaceIndex=9})
 $ips=@(@{IPAddress='192.168.20.218';InterfaceIndex=9;PrefixLength=32;PrefixOrigin='Manual';AddressState='Preferred'})
 $routes=@(@{InterfaceIndex=9;NextHop='0.0.0.0';DestinationPrefix='192.168.20.218/32'})
 NetworkFacts $a $n $ips $routes 9
 Reject {NetworkFacts ($a+$a) $n $ips $routes 9}
 Reject {NetworkFacts $a ($n+$n) $ips $routes 9}
 Reject {NetworkFacts $a $n ($ips+$ips) $routes 9}
 Reject {NetworkFacts $a $n $ips @() 9}
 $routes[0].DestinationPrefix='0.0.0.0/0';Reject {NetworkFacts $a $n $ips $routes 9}
 $cutLine='${stop}'
 $script:activated=$false
 $upgrade={param($Action,$ApprovalSha256)
  if($Action -cne 'Switch' -or $ApprovalSha256 -cne $digest){throw 'unexpected synthetic invocation'}
  "ACQUIRE token=$token";'BARRIER';$cutLine
  $script:activated=$true
 }
 $out=@(InterruptWorker)
 Require (!$script:activated -and (TransitionToken $out 'INTERRUPTED') -ceq $token) 'did not stop synchronously'
 Reject {TransitionToken ($out+$out) 'INTERRUPTED'}
 Reject {TransitionToken $out 'RELEASE VERIFIED'}
 $upgrade={"ACQUIRE token=$token";'BARRIER';$cutLine+' ';$script:activated=$true}
 Reject {InterruptWorker}
 Require (!$script:activated) 'unexpected line continued'
 $owner=@{schema=1;kind='update';pid=43;token=$token}|ConvertTo-Json -Compress
 $r=@{protocol='publisher-upgrade/v2';oldHost=$permit.oldHost;newHost=$permit.newHost;owner=$owner;approval=$digest}
 IncidentFacts $r $owner $token $token 43 $false $true 0 $false $digest
 foreach($i in 1,2,4,5,6,7,8,9){
  $parts=@($r,$owner,$token,$token,43,$false,$true,0,$false,$digest)
  $parts[$i]=@('',($owner+' '),'wrong','',44,$true,$false,1,$true,'wrong')[$i]
  Reject {IncidentFacts @parts}
 }
 'SYNTHETIC_ONLY'
 `;
 assert.equal(execFileSync('pwsh',['-NoProfile','-NonInteractive','-Command',command],{encoding:'utf8',timeout:30000}).trim(),'SYNTHETIC_ONLY');
});

test('guest binds the formal tree, receipt, complete history and separate executable paths',()=>{
 for(const pin of ['7128beed11c7bc9b150c86144530932e7923e196','f11bb3a6fdbb8e22fc2e3c7e091e49ea2aaa8f66',
  '98f75d5879cd6faef05c706c3a7504bb02784a5cf2a91893596fb1483e6d12de','Length -eq 1821',
  "'D:\\old-host.exe'=$permit.oldHost",'"D:\\$binary"=$permit.newHost',
  "NewBytes \"$old\\.service\\$binary\" ([IO.File]::ReadAllBytes('D:\\old-host.exe'))"])assert.ok(text.includes(pin),pin);
 assert.match(text,/'bundle','verify'[\s\S]*'bundle','unbundle'[\s\S]*'fsck','--full'[\s\S]*BundleFacts \$heads[\s\S]*'checkout','-b'/);
 assert.doesNotMatch(text,/\$permit\.host\b|NewBytes "\$new\\/i);
});
