#requires -Version 7.4
param([string]$Tool,[string]$Sandbox)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
# Load only declarations and the handle type. Never execute Main or the entrypoint.
$code=[IO.File]::ReadAllText($Tool)
$declarations=$code.Substring(0,$code.IndexOf('$mutex=$null'))
. ([scriptblock]::Create($declarations))
Require ([IO.Path]::GetFullPath($Sandbox) -ceq (Get-Location).Path -and
 [IO.Path]::GetFileName($Sandbox).StartsWith('publisher-protected-')) 'fixture boundary'
$script:neg=0
function Deny([scriptblock]$block,[string]$message) {
 try { & $block | Out-Null } catch {
  if($_.Exception.Message -notmatch $message){ throw }
  $script:neg++
  return
 }
 throw "Expected rejection $message"
}
# The fixture never opens the installed Git executables or invokes GitCheck.
$fileId=[uint64]0x00040000000761f4
[MigrationPin]::CheckLauncherFields(32,2,46464,0,$fileId,$fileId)
foreach($count in @(0,1,3)){ Deny { [MigrationPin]::CheckLauncherFields(32,$count,46464,0,$fileId,$fileId) } 'launcher' }
foreach($attr in @(16,1024)){ Deny { [MigrationPin]::CheckLauncherFields($attr,2,46464,0,$fileId,$fileId) } 'launcher' }
Deny { [MigrationPin]::CheckLauncherFields(32,2,46465,0,$fileId,$fileId) } 'launcher'
Deny { [MigrationPin]::CheckLauncherFields(32,2,46464,1,$fileId,$fileId) } 'launcher'
Deny { [MigrationPin]::CheckLauncherFields(32,2,46464,0,123,123) } 'launcher'
Deny { [MigrationPin]::CheckLauncherFields(32,2,46464,0,$fileId,123) } 'launcher'
Deny { [MigrationPin]::OpenLauncher('C:\other\git.exe') } 'launcher path'
$first=@{path='C:\Program Files\Git\cmd\git.exe';version='2.50.1.windows.1';status='Valid'
 signer='3EB14A3AEF84B7153E139397F0A49E2FAC662B0E'
 key='0000000000000001:000000000000000000040000000761f4:0000000000000002:C954FCC8E65A38450895CA65D308ECAEE63F044D16494B5385FAA5E036A3FACB'}
$second=$first.Clone()
$second.path='C:\Program Files\Git\cmd\git-lfs.exe'
CheckLauncherPair @($first,$second)
Deny { CheckLauncherPair @($first,$second,$first) } '启动器'
Deny { CheckLauncherPair @($first,$first) } '启动器'
foreach($field in 'version','status','signer','path','key'){
 $bad=$second.Clone()
 $bad[$field]+='X'
 Deny { CheckLauncherPair @($first,$bad) } '启动器'
}
foreach($offset in 0,17,50,67){
 $bad=$second.Clone()
 $bad.key=$bad.key.Remove($offset,1).Insert($offset,'b')
 Deny { CheckLauncherPair @($first,$bad) } '启动器'
}
function Put($p,$v){[IO.File]::WriteAllText($p,$v)}
function Folder($p){$null=[IO.Directory]::CreateDirectory($p)}
$UserSid='S-1-5-21-1-2-3-4'
$rule=@{AccessControlType='Allow';IdentityReference=@{Value=$UserSid};FileSystemRights=0x1200ad;PropagationFlags=0;InheritanceFlags=0}
$creator=@{AccessControlType='Allow';IdentityReference=@{Value='S-1-3-0'};FileSystemRights=0x1301bf;PropagationFlags=2;InheritanceFlags=3}
CheckRules service lockParent $admins[0] @($rule,$creator)
Deny { CheckRules service lockParent $admins[0] @($rule) } 'Creator Owner'
$rule.InheritanceFlags=1
Deny { CheckRules service lockParent $admins[0] @($rule,$creator) } '不得下传'
$rule.InheritanceFlags=0
$creator.PropagationFlags=0
Deny { CheckRules service lockParent $admins[0] @($rule,$creator) } 'Creator Owner'
$creator.PropagationFlags=2
$read=$rule.Clone()
$read.FileSystemRights=0x1200a9
foreach($name in 'migration.json','owner.json','publisher-update-test.guard'){ CheckRules $name read $admins[0] @($read) }
Deny { CheckRules journal read $admins[0] @() } '读取权限'
$auth=@{AccessControlType='Allow';IdentityReference=@{Value='S-1-5-11'};FileSystemRights=4;PropagationFlags=0}
CheckRules 'C:\' ancestor $admins[0] @($auth)
foreach($loc in 'C:\Program Files','C:\Program Files\RHospitalMigration','C:\Program Files\RHospitalMigration\protected-migration.ps1'){
 Deny { CheckRules $loc ancestor $admins[0] @($auth) } '祖先'
}
$auth.FileSystemRights=2
Deny { CheckRules 'C:\' ancestor $admins[0] @($auth) } '祖先'
Deny { CheckRules host read $admins[0] @($rule) } '权限过宽'
Deny { CheckRules host read $UserSid @() } '所有者'
$rule.FileSystemRights=0x1201bf
CheckRules log log $admins[1] @($rule)
Deny { CheckRules service lockParent $admins[1] @($rule) } '权限过宽'
$rule.FileSystemRights=0x10000
Deny { CheckRules service log $admins[1] @($rule) } '权限过宽'
# Exercise the actual Protected call shape without querying or setting machine ACLs.
& {
 function Get-Acl($LiteralPath){
  $result=[pscustomobject]@{rules=$fakeRules}
  $result | Add-Member ScriptMethod GetOwner { param($type) [pscustomobject]@{Value='S-1-5-32-544'} }
  $result | Add-Member ScriptMethod GetAccessRules { param($explicit,$inherited,$type) $this.rules }
  return $result
 }
 $fakeRules=@($read)
 Protected $first.path ancestor
 Protected $second.path ancestor
 Protected 'root'
 $fakeRules=@($auth)
 Deny { Protected $first.path ancestor } '祖先'
 Deny { Protected $second.path ancestor } '祖先'
}
$user='LAB\Operator'
$line=Command $current $user
Require ((ParseCommand $line).root -ceq $current) 'quoted path'
Deny { ParseCommand ($line+' --port 8787') } 'SCM'
Deny { ParseCommand $line.Replace('8787','8788') } 'SCM'
Deny { ParseCommand $line.Replace('896575e3cd72','896575e3cd73') } 'SCM'
Deny { ParseCommand $line.Replace('"','') } 'SCM'
Deny { GitAt $old @('status') } '共享根'
$old=ChildPath $Sandbox old
$new=ChildPath $Sandbox new
$source=ChildPath $old '.service/releases/5362f22c34a8'
$origin=ChildPath $old '.service/releases/1283dd0937fa'
$current=ChildPath $new '.service/releases/896575e3cd72'
$rescue=ChildPath $new '.service/releases/5362f22c34a8'
$journal=ChildPath $new '.service/migration.json'
foreach($dir in @($source,$origin,$current,$rescue)){ Folder "$dir/.service" }
$preview='a'*64
$history=@{releaseTarget='admin';status='EXECUTED';dryRun=$false;adminReceipt=@{firstInstall=$true;previewDigest=$preview}}
Put "$old/$marker" ('{"preview":"'+$preview+'","jobId":"synthetic"}'+[char]13+[char]10)
Put "$old/$archive" '[{"old":true}]'
Put "$old/.release-jobs.json" ('[]'+[char]10)
Put "$old/.release-history.json" (ConvertTo-Json -InputObject @($history) -Depth 5)
Put "$old/.release-history-migrations.json" '{"schemaVersion":2,"migrations":[{"status":"applied"}]}'
Put "$old/.service/$diag" 'synthetic'
# Only the fixture config is rendered twice. All state bytes are opaque.
$blob=[IO.File]::ReadAllText((Join-Path (Split-Path (Split-Path $Tool)) $config))
$lf=$blob.Replace(([string][char]13+[char]10),[string][char]10)
$crlf=$lf.Replace([string][char]10,([string][char]13+[char]10))
foreach($baseDir in $old,$new){ Put "$baseDir/$config" $lf }
foreach($release in $source,$current,$rescue){ Put "$release/$config" $crlf }
foreach($release in $current,$rescue){ $null=ConfigPair $new $release }
Put "$source/$config" $lf
Deny { ConfigPair $old $source } '运行配置'
Put "$source/$config" ('!'+$crlf.Substring(1))
Deny { ConfigPair $old $source } '运行配置'
Put "$source/$config" $crlf
Put "$old/$config" $crlf
Deny { ConfigPair $old $source } '安装配置'
Put "$old/$config" $lf
$backup=ChildPath $old ".service/$backupName"
Folder $backup
Deny { Boundary $old $source } '类型异常|Unsafe physical path'
Unpin $backup
[IO.Directory]::Delete($backup)
Put "$Sandbox/backup-data" 'test'
$null=New-Item -ItemType HardLink -Path $backup -Target "$Sandbox/backup-data"
Deny { Boundary $old $source } '类型异常|Unsafe physical path'
Unpin $backup
[IO.File]::Delete($backup)
Put $backup 'archive1'
$firstBackup=BackupIdentity
Put $backup 'archive2'
Require ($firstBackup -cne (BackupIdentity)) 'backup drift'
foreach($p in @("$old/$backupName","$source/.service/$backupName","$old/.service/$backupName.extra","$new/.service/$backupName")){
 Put $p '{}'
 Deny { Boundary $old $source; Boundary $new $current } '绑定'
 [IO.File]::Delete($p)
}
$links=@{}
# Use real directory entries and model only Windows reparse metadata on other systems.
function ModelLink($name,$to,$kind) {
 $p=ChildPath $source $name
 $folder=$kind -eq 'Junction'
 if(!$IsWindows){$null=New-Item -ItemType SymbolicLink -Path $p -Target $to}
 $links[$p]=@{LinkType=$kind;LinkTarget=$to;PSIsContainer=$folder}
}
function LinkInfo($link) {
 if(!$IsWindows){
  $i=Get-Item -LiteralPath $link -Force
  Require ($i.LinkType -eq 'SymbolicLink' -and $i.LinkTarget -ceq $links[$link].LinkTarget) '链接目标不符'
 }
 $links[$link]
}
foreach($n in $states){ ModelLink $n (ChildPath $old $n) SymbolicLink }
ModelLink ".service/$diag" (ChildPath $old ".service/$diag") SymbolicLink
Require ((Digest ([Text.Encoding]::ASCII.GetBytes(($chain -join ',')))) -ceq
 'f8e4b4460e2b1ce34566656d5edaed7b0405a9cdecb156b69ad996d95df001dd') 'fixed chain order'
# Independent byte encoder for the field layout. No fixture writer is shipped in the tool.
Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
public static class FixturePoint {
 public static byte[] Buffer(string dest){
  byte[] name=System.Text.Encoding.Unicode.GetBytes(@"\??\"+dest);
  using(var m=new MemoryStream()){
   using(var w=new BinaryWriter(m)){
    w.Write(0xa0000003u); w.Write((ushort)(name.Length+12)); w.Write((ushort)0);
    w.Write((ushort)0); w.Write((ushort)name.Length); w.Write((ushort)(name.Length+2));
    w.Write((ushort)0); w.Write(name); w.Write(0);
   }
   return m.ToArray();
  }
 }
 [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
 static extern SafeFileHandle CreateFileW(string p,uint access,uint share,IntPtr sa,uint mode,uint flags,IntPtr t);
 [DllImport("kernel32.dll", SetLastError=true)]
 static extern bool DeviceIoControl(SafeFileHandle h,uint code,byte[] input,uint size,
    IntPtr output,uint cap,out uint used,IntPtr ov);
 public static void Make(string p,byte[] data){
  Directory.CreateDirectory(p);
  using(var h=CreateFileW(p,0x40000000,0,IntPtr.Zero,3,0x02200000,IntPtr.Zero)){
   uint used;
   if(h.IsInvalid || !DeviceIoControl(h,0x900a4,data,(uint)data.Length,IntPtr.Zero,0,out used,IntPtr.Zero))
    throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
  }
 }
}
'@
$sampleNext='C:\workspace\rhospital-release-publisher\.service\releases\a6d00c10be50\.runtime-status'
$raw=[FixturePoint]::Buffer($sampleNext)
[MigrationPin]::Validate($raw,$sampleNext)
foreach($pos in @(0,4,6,8,10,12,14,16,($raw.Length-4),($raw.Length-1))){
 $bad=$raw.Clone()
 $bad[$pos]=$bad[$pos] -bxor 1
 Deny { [MigrationPin]::Validate($bad,$sampleNext) } 'junction'
}
Deny { [MigrationPin]::Validate([byte[]]($raw+0),$sampleNext) } 'layout'
Deny { [MigrationPin]::Validate([byte[]]$raw[0..($raw.Length-2)],$sampleNext) } 'layout'
foreach($wrong in @($sampleNext.Replace('a6d00c10be50','5362f22c34a8'),
 $sampleNext.Replace('a6d00c10be50','70306b8081ae'),$sampleNext.Replace('.runtime-status','.supplemental-verifications'),
 $sampleNext.Replace('C:\','D:\'),'..\other','.runtime-status')){
 Deny { [MigrationPin]::Validate([FixturePoint]::Buffer($wrong),$sampleNext) } 'junction'
}
$points=@{}
$dirs=@(foreach($id in $chain){ ChildPath $old ".service/releases/$id" })
foreach($dir in $dirs){ Folder $dir }
foreach($name in $evidence){
 Folder "$origin/$name/child/deep/empty"
 Put "$origin/$name/child/deep/result.json" 'deep'
 Put "$origin/$name/game.json" 'game'
 Put "$origin/$name/child/result.json" '{"test":123}'
 for($idx=0;$idx -lt 42;$idx++){
  $at=ChildPath $dirs[$idx] $name
  $next=ChildPath $dirs[$idx+1] $name
  $points[$at]=[FixturePoint]::Buffer($next)
  if($IsWindows){ [FixturePoint]::Make($at,$points[$at]) }
 }
}
if(!$IsWindows){
 function ChainIdentity([string]$path,[string]$next){
  if($next){ [MigrationPin]::Validate($points[$path],$next) }
  return $path
 }
}
$initial=ConfirmOldChain
Require ($points.Count -eq 84 -and (!$IsWindows -or $junctions.Count -eq 84)) '84 mount points'
$realIdentity=(Get-Item Function:ChainIdentity).ScriptBlock
function ChainIdentity([string]$path,[string]$next){
 $found=& $realIdentity $path $next
 if($path -ceq $replaced){ return 'different-id' }
 return $found
}
$replaced=ChildPath $dirs[22] '.runtime-status'
Deny { ConfirmOldChain } '身份漂移'
$replaced=ChildPath $origin '.supplemental-verifications'
Deny { ConfirmOldChain } '身份漂移'
$replaced=''
Set-Item Function:ChainIdentity $realIdentity
$chain[2],$chain[3]=$chain[3],$chain[2]
Deny { ConfirmOldChain } 'junction'
$chain[2],$chain[3]=$chain[3],$chain[2]
Require ((ConfirmOldChain) -ceq $initial) 'chain pin'
if($IsWindows){
 $one=ChildPath $dirs[1] '.runtime-status'
 $other=ChildPath $dirs[2] '.runtime-status'
 Deny { [MigrationPin]::Confirm($junctions[$one],$other,$other) } 'junction'
 Deny { [MigrationPin]::Open($one,$true) } 'Unsafe physical path'
}
Deny { Inventory $old $source $dirs[1] } '旧证据位置'
function Sample { Inventory $old $source $origin }
$map=Sample
Require (!$map.ContainsKey(".service/$backupName") -and $map[$runtimeConfig] -cne $map[$config]) 'backup copied or config missing'
Require ($links.Count -eq 4 -and $map[$marker] -ceq (Digest ([IO.File]::ReadAllBytes("$old/$marker"))) -and
 $map[$archive] -and $map['.runtime-status/child/result.json']) 'missing raw state'
$baseline=Fingerprint $map
Folder "$new/.service/evidence"
$reverse=[Collections.Specialized.OrderedDictionary]::new([StringComparer]::Ordinal)
$keys=[string[]]@($map.Keys)
[Array]::Sort($keys,[StringComparer]::Ordinal)
[Array]::Reverse($keys)
foreach($k in $keys){ $reverse.Add($k,$map[$k]) }
foreach($badPath in @('.runtime-status/../other','.runtime-status//game.json','.runtime-status/x:ads',
  '.runtime-status/a\b','.runtime-status/COM1.txt','.runtime-status/missing/result','.runtime-status/game.json/file',
  '.runtime-status/game.json.', '.service/migration.json','/absolute')){
 $reverse.Add($badPath,'a'*64)
 Deny { CopyInventory $reverse } '非法复制|复制父目录|未知复制'
 $reverse.Remove($badPath)
}
$reverse.Add('.runtime-status/child/RESULT.JSON',$map['.runtime-status/child/result.json'])
Deny { CopyInventory $reverse } '碰撞'
$reverse.Remove('.runtime-status/child/RESULT.JSON')
Require (![IO.Directory]::GetFileSystemEntries("$new/.service/evidence").Length -and
 ![IO.File]::Exists("$new/$marker")) 'rejected plan wrote files'
Put "$new/$archive" 'unrelated'
Deny { CopyInventory $reverse } '状态目标已存在'
Require ([IO.File]::ReadAllText("$new/$archive") -ceq 'unrelated') 'overwrite'
[IO.File]::Delete("$new/$archive")
CopyInventory $reverse
foreach($k in $map.Keys){
 if($k -cin $config,$runtimeConfig){ continue }
 $dest=if($k.Split('/')[0] -cin $evidence){ChildPath $new ".service/evidence/$k"}else{ChildPath $new $k}
 if($map[$k] -ceq 'directory'){ Plain $dest $true }
 else{ Require ((RawHash $dest) -ceq $map[$k]) "copy drift $k" }
}
Deny { CopyInventory $reverse } '目标证据目录非空'
Require (!(Exists (ChildPath $new ".service/$backupName"))) 'old backup copied'
& {
 foreach($extra in @('.service/migration.json','.service/publisher-operation.lock','.service/admin-v2-8787.json','.release-jobs.json')){
  $extraPath=ChildPath $Sandbox 'unexpected'
  Folder $extraPath
  $leaf=Split-Path $extra -Leaf
  Put "$extraPath/$leaf" 'unexpected'
  $new=$extraPath
  Deny { FailureWalk $extraPath @{} } '额外状态'
  [IO.File]::Delete("$extraPath/$leaf")
 }
 $new=ChildPath $Sandbox new
 Deny { FailureShape @{} } '额外状态'
 Deny { [MigrationPin]::Isolate('other','different','pin',$null) } 'boundary'
 # No live process or rename API. Exercise the two-stage approval decisions.
 $fake=@{source='failed';destination='sibling'}
 $files=@{'log'=@{hash='unchanged'}}
 $digest=FailureDigest $files $fake
 $files.log.hash='changed'
 Require ((FailureDigest $files $fake) -cne $digest) 'quarantine digest'
 $script:attempt=0
 function FailureList {
  $script:attempt++
  $value=if($script:attempt -eq 2 -and $drift){'changed'}else{$digest}
  return @{approval=$value;facts=@{root=@{identity='pin'}}}
 }
 $sealedRoot=ChildPath $Sandbox 'sibling'
 function MoveFailed($report){
  [IO.Directory]::Move("$Sandbox/failed",$sealedRoot)
 }
 Folder "$Sandbox/failed"
 Put "$Sandbox/failed/data" 'intact'
 $drift=$false
 $Action='ListFailed'
 Require ((FailedInstall).approval -ceq $digest) 'read-only list'
 $Action='IsolateFailed'
 $FailureApproval='unapproved'
 Deny { FailedInstall } '独立核准'
 $script:attempt=0
 $FailureApproval=$digest
 $drift=$true
 Deny { FailedInstall } '清单漂移'
 $drift=$false
 Folder $sealedRoot
 Deny { FailedInstall } '禁止覆盖'
 [IO.Directory]::Delete($sealedRoot)
 Require ((FailedInstall).result -ceq 'ISOLATED' -and [IO.File]::ReadAllText("$sealedRoot/data") -ceq 'intact') 'move unchanged'
}

Deny { CopyChecked (ChildPath $old $archive) (ChildPath $new $archive) $map[$marker] } "复制源漂移"
Require ((RoleMask read) -eq 0 -and (RoleMask lockParent) -eq 4 -and !((RoleMask log) -band 0xd0000) -and ((RoleMask data) -band 0x10000)) "role separation"
foreach($name in $links.Keys){
 $saved=$links[$name].LinkTarget
 $links[$name].LinkTarget=$Sandbox
 Deny { Sample } '链接目标'
 $links[$name].LinkTarget=$saved
}
foreach($n in @('admin-v2-8787.json','admin-first-install-8787.json','admin-preview-8787.json')){
 Put "$old/.service/$n" '{}'
 Deny { Sample } '绑定'
 [IO.File]::Delete("$old/.service/$n")
}
Put "$old/.release-history.json.admin-v2-pending" '{}'
Deny { Sample } '未决'
[IO.File]::Delete("$old/.release-history.json.admin-v2-pending")
Put "$old/.release-jobs.json" '[{"status":"RUNNING"}]'
Deny { Sample } '任务'
Put "$old/.release-jobs.json" ('[]'+[char]10)
Put "$old/.release-history.json" (ConvertTo-Json -InputObject @(@{releaseTarget='game';status='RECOVERY_REQUIRED'},$history) -Depth 5)
Deny { Sample } '未决恢复'
Put "$old/.release-history.json" '[]'
Deny { Sample } '首装'
Put "$old/.release-history.json" (ConvertTo-Json -InputObject @($history) -Depth 5)
Require ((Fingerprint (Sample)) -ceq $baseline) 'raw bytes'
Put "$origin/.runtime-status/child/result.json" '{"test":124}'
Require ((Fingerprint (Sample)) -cne $baseline) 'same-size drift'
Put "$origin/.runtime-status/child/result.json" '{"test":123}'
$j=@{state=$baseline;oldToken=[guid]::NewGuid().ToString();token=[guid]::NewGuid().ToString();user=$user;pid=23;line='old'}
Owner $old $source $j.oldToken create
Owner $new $current $j.token create
Deny { NoLock $old $source } '操作锁'
Deny { Owner $old $source $j.token cancel } '归属'
Owner $old $source $j.oldToken check
Owner $new $current $j.token check
$script:scm=@{root=$source;id=23;user=$user;line='old';running=$true}
$script:calls=@()
function ServiceInfo { $script:scm.Clone() }
function Health($s,$blocked){Require (($s.root -eq $source) -eq $blocked) 'barrier'}
function AssertSnapshot($j){ Require ((Fingerprint (Sample)) -ceq $baseline) '状态漂移' }
function GuardedClean { Owner $new $current $j.token locked }
function Get-NetTCPConnection($State){}
function Stop-Service($Name,$ErrorAction){
 Require $script:scm.running 'double stop'
 $script:scm.running=$false
 $script:scm.id=0
 $script:calls+='stop'
}
function SetCommand($cmd){
 Require (!$script:scm.running) 'overlap'
 $dir=(ParseCommand $cmd).root
 Require ($dir -cin $current,$rescue) 'untrusted host'
 $script:scm.line=$cmd
 $script:scm.root=$dir
 $script:calls+='config'
}
function Start-Service($Name){
 Require (!$script:scm.running) 'double start'
 $script:scm.id=84
 $script:scm.running=$true
 $script:calls+='start'
}
$Action='Switch'
Require ((Transition $j (ServiceInfo)) -ceq 'STARTED_LOCKED') 'switch'
Deny { Transition $j (ServiceInfo) } '首次切换'
$Action='Rollback'
Put "$old/$archive" 'changed'
Deny { Transition $j (ServiceInfo) } '漂移'
Put "$old/$archive" '[{"old":true}]'
Require ((Transition $j (ServiceInfo)) -ceq 'STARTED_LOCKED') 'rollback'
Require ($script:scm.root -ceq $rescue -and ($script:calls -join ',') -ceq 'stop,config,start,stop,config,start') 'service sequence'
$Action='Verify'
Require ((Transition $j (ServiceInfo)) -ceq 'VERIFIED') 'verify'
NoLock $new $current
Owner $old $source $j.oldToken check
$Action='Rollback'
Deny { Transition $j (ServiceInfo) } '开放写入'
Require ((StageFor Rollback $false $source $false $true $false) -ceq $rescue) 'stopped recovery'
Require ($script:neg -ge 20) 'negative coverage'
"migration_fixture=PASS negatives=$script:neg links=4 junctions=84 gitPair=2 orderedCopy=1 quarantine=1 native=$IsWindows switch=1 rollback=1 sealed=1"
