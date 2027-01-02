#requires -Version 7.4
[CmdletBinding(PositionalBinding=$false)]
param(
 [ValidateSet('Inspect','Build','Import','Check','Prepare','Switch','Interrupt','Rollback','Verify')]
 [string]$Step='Inspect',
 [Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{64}$')][string]$PermitSha256,
 [switch]$Worker
)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$base='896575e3cd721b221a6f720a676b9f9d8a100b8e'
$target='7128beed11c7bc9b150c86144530932e7923e196'
$treeId='f11bb3a6fdbb8e22fc2e3c7e091e49ea2aaa8f66'
$root='C:\Program Files\RHospitalPublisher'
$svc="$root\.service"
$old="$svc\releases\896575e3cd72"
$new="$svc\releases\7128beed11c7"
$tools='C:\Program Files\RHospitalMigration'
$trusted="$tools\ProtectedRuntime"
$audit="$tools\GuestEvidence"
$binary='RHospitalReleaseConsoleService.build.exe'
$service='RHospitalReleaseConsole'
$lease="$svc\publisher-operation.lock"
$address='192.168.20.218'
$git='C:\Program Files\Git\cmd\git.exe'
$node='C:\Program Files\nodejs\node.exe'
$origin='https://github.com/sunshaoxuan/rhospital-release-publisher.git'
$upgrade="$trusted\protected-upgrade.ps1"
$marker='OFFLINE-SYNTHETIC-ONLY'
$cutLine='UNBARRIER serviceStopped=true updateLockHeld=true'

function Require($ok,$why){if(!$ok){throw "GUEST BLOCKED $why"}}
function Hex([byte[]]$bytes){[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant()}
function HashFile($file){(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()}
function ReadObject($p,$hash=''){
 $bytes=[IO.File]::ReadAllBytes($p)
 if($hash){Require ((Hex $bytes) -ceq $hash) 'changed input bytes'}
 $text=[Text.UTF8Encoding]::new($false,$true).GetString($bytes)
 $parsed=[Text.Json.JsonDocument]::Parse($text,[Text.Json.JsonDocumentOptions]::new())
 try{
  $keys=@{}
  foreach($field in $parsed.RootElement.EnumerateObject()){
   Require (!$keys.ContainsKey($field.Name)) 'duplicate field'
   $keys[$field.Name]=$true
  }
 }finally{$parsed.Dispose()}
 ConvertFrom-Json -AsHashtable -NoEnumerate -InputObject $text
}
function NewBytes($p,[byte[]]$bytes){
 $f=[IO.File]::Open($p,'CreateNew','Write','None')
 try{$f.Write($bytes,0,$bytes.Length);$f.Flush($true)}finally{$f.Dispose()}
}
function NewText($p,$value){NewBytes $p ([Text.Encoding]::UTF8.GetBytes($value))}
function NewRecord($name,$data){
 $record=[ordered]@{source=$marker;run=$permit.run;scenario=$permit.scenario;vm=$permit.vm;sid=$sid
  permit=$PermitSha256;utc=[datetime]::UtcNow.ToString('o');step=$Step;data=$data}
 NewText "$audit\$name.json" ($record|ConvertTo-Json -Depth 10 -Compress)
}
function Plain($path){
 $item=Get-Item -LiteralPath $path -Force
 Require ($item.FullName -ceq $path -and !$item.LinkType -and !($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) "linked or substituted $path"
}
function Absent($p){
 $parent=[IO.Path]::GetDirectoryName($p)
 Require (![IO.Directory]::GetFileSystemEntries($parent,[IO.Path]::GetFileName($p)).Length) "occupied $p"
}
function PermitFacts($p,$uuid,$who,$action,$now){
 $fields='protocol','run','vm','sid','scenario','step','expires','harness','oldHost','newHost','oldBuild','newBuild','bundle','git','node','approval','token','incident'
 Require ($p -is [Collections.IDictionary] -and $p.Count -eq $fields.Count) 'permit schema'
 foreach($key in $fields){Require ($key -cin $p.psbase.Keys -and ($key -eq 'expires' -or $p[$key] -is [string])) "permit $key"}
 Require ($p.protocol -ceq 'publisher-offline-guest/v2' -and $p.step -ceq $action -and
  $p.run -cmatch '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$' -and
  $p.scenario -cin 'success','recovery' -and $p.vm -ceq $uuid -and $uuid -cmatch '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' -and
  $uuid -notin [guid]::Empty.ToString(),'ffffffff-ffff-ffff-ffff-ffffffffffff' -and
  $p.sid -ceq $who -and $who -cmatch '^S-1-5-21-\d+-\d+-\d+-\d+$' -and
  $p.expires -is [long] -and $p.expires -gt $now) 'permit identity or expiry'
 foreach($key in 'harness','oldHost','newHost','oldBuild','newBuild','bundle','git','node'){Require ($p[$key] -cmatch '^[a-f0-9]{64}$') "digest $key"}
 Require ($p.oldHost -cne $p.newHost -and $p.oldBuild -cne $p.newBuild) 'distinct artifacts and build proofs required'
 if($action -in 'Inspect','Build'){Require (!$p.approval) 'premature approval'}
 else{Require ($p.approval -cmatch '^[a-f0-9]{64}$') 'missing separate upgrade approval'}
 if($action -eq 'Switch'){Require ($p.scenario -ceq 'success') 'success guest only'}
 if($action -in 'Interrupt','Rollback'){Require ($p.scenario -ceq 'recovery') 'recovery guest only'}
 if($action -eq 'Rollback'){
  Require ($p.token -cmatch '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' -and $p.incident -cmatch '^[a-f0-9]{64}$') 'independent incident authorization'
 }else{Require (!$p.token -and !$p.incident) 'unexpected incident'}
}
function RoleFacts($dir,$commit){
 if($dir -ceq $old -and $commit -ceq $base){
  return @{role='old';image=$permit.oldHost;commit=$base;tree='a056971a59f6dfd689f296378fc5e19c2e8ee58c'
   source='a801d7c71fccf50677d53b6e511e0a63bca414f0acd9e0519bb8df54809df60d';blob='8bed48b037a16fe2d86944a23c98363b75951e8a'}
 }
 Require ($dir -ceq $new -and $commit -ceq $target) 'host directory and commit'
 @{role='new';image=$permit.newHost;commit=$target;tree=$treeId
  source='053f902b70827d824a8eeeef1512e2594f1d65ce965062c30e7b101a539b8a02';blob='86522ee6224f1649cb6e9619f1959840650d17a1'}
}
function RequirePair($record){
 Require ($record.protocol -ceq 'publisher-upgrade/v2' -and $record.oldHost -ceq $permit.oldHost -and
  $record.newHost -ceq $permit.newHost) 'foreign host pair'
}
function BundleFacts($head,$ancestor,$fix,$tree,$shallow,$paths,$receipt){
 Require ($head -is [string] -and $head -ceq "$target refs/heads/master" -and $ancestor -ceq $base -and
  $fix -ceq 'bd77d2ee5c1fb6a6bc32dd49006afd5317d51e42' -and $tree -ceq $treeId -and $shallow -ceq 'false') 'incomplete offline master'
 Require ($paths.Count -eq 31 -and ($paths -join [char]0) -ceq ($receipt.changedPaths -join [char]0)) 'receipt path drift'
}
function MediaFacts {
 # Import only read-only predicates from the exact approved script, never its entry point.
 $file='D:\protected-upgrade.ps1'
 $raw=[IO.File]::ReadAllBytes($file)
 Require ((Hex $raw) -ceq $pins[$file]) 'upgrade predicates changed'
 $errors=$null
 $ast=[Management.Automation.Language.Parser]::ParseInput([Text.Encoding]::UTF8.GetString($raw),[ref]$null,[ref]$errors)
 Require (!$errors.Count) 'upgrade syntax'
 $names='ExactKeys','Scope','BytesHash','ReadBoundJson','BuildProof','ImageRole','SourceProof'
 $loaded=@()
 foreach($fn in $ast.EndBlock.Statements){
  if($fn -is [Management.Automation.Language.FunctionDefinitionAst] -and $fn.Name -cin $names){
   . ([scriptblock]::Create($fn.Extent.Text))
   $loaded+=$fn.Name
  }
 }
 Require ($loaded.Count -eq $names.Count -and !@(Compare-Object $loaded $names -CaseSensitive).Count) 'missing predicates'
 function Need($ok,$why){Require $ok $why}
 $proof='D:\release-source.json'
 Require ((Get-Item -LiteralPath $proof).Length -eq 1821) 'receipt size'
 $receipt=ReadBoundJson $proof $pins[$proof]
 $doc=if($Step -in 'Inspect','Build'){@{tree=$treeId}}else{
  $ap=if($Step -eq 'Import'){'E:\upgrade.json'}else{"$trusted\upgrade.json"}
  Plain $ap
  $approved=ReadBoundJson $ap $permit.approval
  Scope $approved ([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())
  RequirePair $approved
  Require ($approved.master -ceq $target -and $approved.tree -ceq $treeId -and $approved.sid -ceq $sid -and
   $approved.rollback -eq ($permit.scenario -ceq 'recovery') -and $approved.source -ceq $pins[$proof] -and
   $approved.tool -ceq $pins[$file] -and $approved.oldBuild -ceq $permit.oldBuild -and $approved.newBuild -ceq $permit.newBuild) 'guest approval binding'
  $approved
 }
 SourceProof $receipt
 $builds=@{}
 foreach($spec in (RoleFacts $old $base),(RoleFacts $new $target)){
  $role=$spec.role
  $record="D:\$role-build.json"
  $build=ReadBoundJson $record $pins[$record]
  Require ($build.content -is [string] -and $build.content -cmatch '^[a-f0-9]{64}$') 'build content'
  $spec.content=$build.content
  BuildProof $build $spec
  if($Step -notin 'Inspect','Build'){Require ($build.content -ceq $doc["${role}Content"]) 'approval content mismatch'}
  $builds[$role]=$build
  $image=if($role -ceq 'old'){'D:\old-host.exe'}else{"D:\$binary"}
  $stream=[IO.File]::OpenRead($image)
  try{
   $pe=[Reflection.PortableExecutable.PEReader]::new($stream)
   try{
    Require ($pe.HasMetadata -and $pe.PEHeaders.PEHeader.Subsystem -eq 'WindowsGui' -and
     $pe.PEHeaders.CorHeader.EntryPointTokenOrRelativeVirtualAddress -ne 0) 'invalid managed executable'
    $reader=[Reflection.Metadata.PEReaderExtensions]::GetMetadataReader($pe)
    $methods=@(foreach($handle in $reader.TypeDefinitions){
     $type=$reader.GetTypeDefinition($handle)
     $typeName=$reader.GetString($type.Name)
     foreach($m in $type.GetMethods()){$typeName+'.'+$reader.GetString($reader.GetMethodDefinition($m).Name)}
    })
    ImageRole $role $methods
   }finally{$pe.Dispose()}
  }finally{$stream.Dispose()}
 }
 Require ($builds.old.buildId -ne $builds.new.buildId -and $builds.old.content -cne $builds.new.content) 'reused build'
}
function NetworkFacts($adapters,$active,$ips,$routes,$index){
 Require ($adapters.Count -eq 1 -and $adapters[0].InterfaceDescription -ceq 'Microsoft KM-TEST Loopback Adapter' -and
  $adapters[0].Status -eq 'Up' -and $adapters[0].ifIndex -eq $index -and
  $active.Count -eq 1 -and $active[0].ServiceName -in 'msloop','kmloop' -and $active[0].InterfaceIndex -eq $index) 'only KM-TEST allowed'
 Require ($ips.Count -eq 1 -and $ips[0].IPAddress -ceq '192.168.20.218' -and $ips[0].InterfaceIndex -eq $index -and
  $ips[0].PrefixLength -eq 32 -and $ips[0].PrefixOrigin -eq 'Manual' -and $ips[0].AddressState -eq 'Preferred') 'fixed local /32'
 Require ($routes.Count -gt 0) 'missing route evidence'
 foreach($route in $routes){
  Require ($route.InterfaceIndex -in 1,$index -and $route.NextHop -in '0.0.0.0','::' -and
   $route.DestinationPrefix -cin '127.0.0.0/8','127.0.0.1/32','127.255.255.255/32','::1/128','192.168.20.218/32','224.0.0.0/4','255.255.255.255/32','ff00::/8') 'unexpected route'
 }
}
function Isolation {
 $system=Get-CimInstance Win32_ComputerSystem
 Require ($env:SystemRoot -ceq 'C:\Windows' -and $env:ProgramFiles -ceq 'C:\Program Files' -and
  $env:USERPROFILE -cmatch '^C:\\Users\\[A-Za-z0-9_.-]+$' -and $env:TEMP.StartsWith('C:\') -and $env:TMP.StartsWith('C:\')) 'local profile and system'
 foreach($dir in $env:USERPROFILE,$env:TEMP,$env:TMP){Plain $dir}
 $uuid=(Get-CimInstance Win32_ComputerSystemProduct).UUID.ToLowerInvariant()
 Require ($system.Manufacturer -ceq 'Microsoft Corporation' -and $system.Model -ceq 'Virtual Machine' -and
  $system.HypervisorPresent -and !$system.PartOfDomain -and $system.UserName -ceq $identity.Name -and
  $identity.Name.StartsWith("$env:COMPUTERNAME\") -and $env:SESSIONNAME -eq 'Console' -and
  (Get-Process -Id $PID).SessionId -gt 0 -and $env:COMPUTERNAME -ceq 'RH-OFFLINE') 'dedicated local virtual console'
 $disks=@(Get-CimInstance Win32_DiskDrive)
 Require ($disks.Count -eq 1 -and $disks[0].Model -eq 'Msft Virtual Disk') 'dedicated virtual disk'
 $volumes=@(Get-CimInstance Win32_LogicalDisk)
 Require ($volumes.Count -eq 3 -and !@(Get-PSDrive -PSProvider FileSystem|Where-Object {$_.DisplayRoot -or $_.Name -notin 'C','D','E','Temp'}).Count) 'extra disk or mapped share'
 foreach($letter in 'C','D','E'){
  $v=[IO.DriveInfo]::new($letter)
  if($letter -eq 'C'){Require ($v.DriveType -eq 'Fixed' -and $v.DriveFormat -ceq 'NTFS' -and $v.VolumeLabel -ceq 'RH-OFFLINE') 'NTFS fixture disk'}
  else{Require ($v.DriveType -eq 'CDRom' -and $v.IsReady -and $v.VolumeLabel -ceq "RH-GUEST-$letter") 'read-only optical media'}
 }
 Require (!@(Get-CimInstance Win32_NetworkConnection).Count -and
  !@(Get-Service -Name vmicguestinterface,vmicrdv,vmicvmsession | Where-Object Status -ne Stopped).Count) 'guest transfer or enhanced session'
 Require (!@(Get-CimInstance Win32_NetworkAdapterConfiguration|Where-Object {$_.IPEnabled -and ($_.DefaultIPGateway -or $_.DNSServerSearchOrder)}).Count) 'gateway or DNS configured'
 $adapters=@(Get-NetAdapter)
 Require (!@(Get-NetAdapter -IncludeHidden|Where-Object {$_.HardwareInterface -or $_.InterfaceDescription -match 'Hyper-V Network Adapter|Ethernet Adapter|Wi-Fi|Wireless'}|Where-Object ifIndex -ne $adapters[0].ifIndex).Count) 'hidden external adapter'
 $active=@(Get-CimInstance Win32_NetworkAdapter|Where-Object {$_.NetEnabled -or $_.PhysicalAdapter -or $_.ServiceName -in 'netvsc','VMSMP'})
 $ips=@(Get-NetIPAddress|Where-Object InterfaceIndex -ne 1)
 NetworkFacts $adapters $active $ips @(Get-NetRoute) $adapters[0].ifIndex
 foreach($scope in 'Machine','User','Process'){
  foreach($key in [Environment]::GetEnvironmentVariables($scope).Keys){
   Require ($key -notmatch '^(RELEASE_PUBLISHER_|RHOSPITAL_|NODE_|GIT_|SSH_|HTTP_PROXY$|HTTPS_PROXY$|ALL_PROXY$)') "inherited settings $scope/$key"
  }
 }
 foreach($p in 'C:\','C:\Program Files','D:\guest-tool.ps1','E:\guest.json',$node,$git){Plain $p}
 Absent 'C:\workspace'
 Require ((HashFile 'E:\guest.json') -ceq $PermitSha256) 'external permit pin'
 PermitFacts $permit $uuid $sid $Step ([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())
 foreach($key in $pins.Keys){Plain $key;Require ((HashFile $key) -ceq $pins[$key]) "input digest $key"}
 MediaFacts
 Require ((Get-Command node.exe -CommandType Application).Source -ceq $node -and (Get-Command git.exe -CommandType Application).Source -ceq $git) 'tool resolution'
}

# All ACL creation is confined to newly created fixture objects. No grants on an existing installation.
function NewDir($path,[switch]$ServiceRoot){
 Absent $path
 $acl=[Security.AccessControl.DirectorySecurity]::new()
 $acl.SetAccessRuleProtection($true,$false)
 $acl.SetOwner([Security.Principal.SecurityIdentifier]::new('S-1-5-32-544'))
 foreach($who in 'S-1-5-18','S-1-5-32-544',$sid){
  $rights=if($who -eq $sid){'ReadAndExecute'}else{'FullControl'}
  $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new($who),$rights,'ContainerInherit,ObjectInherit','None','Allow'))
 }
 if($ServiceRoot){
  $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($identity.User,'CreateDirectories','Allow'))
  $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-3-0'),'Modify','ContainerInherit,ObjectInherit','InheritOnly','Allow'))
 }
 [IO.FileSystemAclExtensions]::Create([IO.DirectoryInfo]::new($path),$acl)
 Plain $path
}
function StateFile($p,$text){
 NewText $p $text
 $acl=Get-Acl -LiteralPath $p
 $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($identity.User,'Write','Allow'))
 Set-Acl -LiteralPath $p -AclObject $acl
}
function LocalGit([string[]]$arguments){
 $r=& $git --no-optional-locks -C $root -c core.autocrlf=false -c core.fsmonitor=false -c protocol.allow=never @arguments
 Require ($LASTEXITCODE -eq 0) "Git $($arguments[0])"
 $r
}
function HostCommand($dir){
 '"{0}\.service\{1}" --service --repository-root "{0}" --project-root "C:\workspace\hospital-backend" --user "{2}" --bind-address "192.168.20.218" --port 8787' -f $dir,$binary,$identity.Name
}
function Listeners {Get-NetTCPConnection -State Listen | Where-Object LocalPort -eq 8787}
function Scm {Get-CimInstance Win32_Service -Filter "Name='$service'"}
function Snapshot {
 $rows=@(foreach($leaf in '.release-history.json','.release-jobs.json','.release-history-migrations.json','.release-history.json.admin-first-install','.service/semantic-diagnostics.clixml','.service/migration.json','.service/migration.json.sealed'){
  $path=Join-Path $root $leaf
  Plain $path
  "$leaf=$(HashFile $path)"
 })
 foreach($kind in '.runtime-status','.supplemental-verifications'){
  $folder="$svc\evidence\$kind"
  Plain $folder
  $files=@([IO.Directory]::GetFileSystemEntries($folder))
  Require ($files.Count -eq 1 -and $files[0] -ceq "$folder\fixture.txt") 'unexpected evidence'
  Plain $files[0]
  $rows+="$kind/fixture.txt=$(HashFile $files[0])"
 }
 [Array]::Sort($rows,[StringComparer]::Ordinal)
 Hex ([Text.Encoding]::UTF8.GetBytes(($rows -join [char]0)))
}
function InstalledImage($dir,$commit){
 $spec=RoleFacts $dir $commit
 foreach($item in $dir,"$dir\.service","$dir\.service\$binary"){Plain $item}
 Require ((HashFile "$dir\.service\$binary") -ceq $spec.image) 'installed host drift'
}
function Probe($dir,$commit){
 InstalledImage $dir $commit
 $spec=RoleFacts $dir $commit
 $proof=ReadObject "$trusted\$($spec.role)-build.json"
 $s=Scm
 $listeners=@(Listeners)
 Require ($s.State -ceq 'Running' -and $s.StartName -ceq 'LocalSystem' -and $s.ServiceType -eq 'Own Process' -and
  $s.PathName -ceq (HostCommand $dir) -and $listeners.Count -eq 1 -and $listeners[0].LocalAddress -ceq $address) 'SCM or listener'
 $process=Get-CimInstance Win32_Process -Filter "ProcessId=$($s.ProcessId)"
 Require ($process.ExecutablePath -ceq "$dir\.service\$binary" -and $process.CommandLine -ceq $s.PathName -and
  $process.SessionId -eq 0 -and (Invoke-CimMethod -InputObject $process -MethodName GetOwnerSid).Sid -ceq 'S-1-5-18') 'actual SCM host'
 $child=Get-CimInstance Win32_Process -Filter "ProcessId=$($listeners[0].OwningProcess)"
 $shell=Get-CimInstance Win32_Process -Filter "ProcessId=$($child.ParentProcessId)"
 Require ($child.ExecutablePath -ceq $node -and $shell.Name -eq 'powershell.exe' -and $shell.ParentProcessId -eq $s.ProcessId) 'SCM child chain'
 foreach($proc in $child,$shell){
  Require ($proc.SessionId -eq (Get-Process -Id $PID).SessionId -and (Invoke-CimMethod -InputObject $proc -MethodName GetOwnerSid).Sid -ceq $sid) 'child session'
 }
 $url="http://${address}:8787/api"
 $version=Invoke-RestMethod "$url/version" -NoProxy -MaximumRedirection 0 -TimeoutSec 5
 $jobs=Invoke-RestMethod "$url/jobs/active" -NoProxy -MaximumRedirection 0 -TimeoutSec 5
 Require ($version.status -ceq 'UP_TO_DATE' -and $version.publisherUpdateProtocol -eq 1 -and
  $version.runtime.commit -ceq $commit -and $version.repository.commit -ceq $commit -and
  $version.runtime.processId -eq $child.ProcessId -and $version.runtime.contentHash -cmatch '^[a-f0-9]{64}$' -and
  $version.repository.contentHash -ceq $version.runtime.contentHash -and !$version.repository.dirty -and !$version.runtime.dirty -and
  $jobs.busy -is [bool] -and !$jobs.busy -and $null -eq $jobs.job -and (Scm).ProcessId -eq $s.ProcessId) 'version or activity'
 if($dir -ceq $new){Require ($version.protectedRuntime -eq 1 -and $version.adminBinding -ceq 'none') 'new binding'}
 Require ($version.runtime.contentHash -ceq $proof.content) 'observed build content'
 @{image=$spec.image;hostPid=$s.ProcessId;nodePid=$child.ProcessId;shellPid=$shell.ProcessId;commit=$commit;content=$version.runtime.contentHash;listener=$address}
}
function Blank {
 Absent $root
 Absent $tools
 Require (!(Scm) -and !@(Listeners).Count) 'service or port occupied'
 $config=@(& $git config --global --no-includes --name-only --list)
 Require ($LASTEXITCODE -eq 0 -and $config.Count -eq 3 -and !@($config|Where-Object {$_ -cne 'safe.directory'}).Count) 'clean global configuration required'
 $safe=@(& $git config --global --no-includes --get-all safe.directory)
 Require ($LASTEXITCODE -eq 0 -and $safe.Count -eq 3) 'independently configured guest Git trust'
 foreach($d in $root,$old,$new){Require ($d.Replace('\','/') -cin $safe) "safe.directory $d"}
}
function BuildFixture {
 Blank
 NewDir $tools
 NewDir $trusted
 NewDir $audit
 NewDir $root
 foreach($file in $materials){
  NewBytes "$trusted\$file" ([IO.File]::ReadAllBytes("D:\$file"))
  Require ((HashFile "$trusted\$file") -ceq $pins["D:\$file"]) 'media changed'
 }
 $bundle="$trusted\publisher.bundle"
 $null=LocalGit @('init','-b','master')
 Require ((LocalGit @('config','--local','--get','core.bare')) -ceq 'false') 'unexpected repository'
 $null=LocalGit @('config','--local','core.autocrlf','false')
 $null=LocalGit @('config','--local','core.hooksPath','.githooks')
 $null=LocalGit @('remote','add','origin',$origin)
 $heads=LocalGit @('bundle','list-heads',$bundle)
 Require ($heads -is [string] -and $heads -ceq "$target refs/heads/master") 'single complete offline master bundle'
 $null=LocalGit @('bundle','verify',$bundle)
 $null=LocalGit @('bundle','unbundle',$bundle)
 $null=LocalGit @('fsck','--full','--no-dangling',$target)
 $fix='bd77d2ee5c1fb6a6bc32dd49006afd5317d51e42'
 $paths=@(LocalGit @('diff','--no-ext-diff','--name-only',$base,$target))
 BundleFacts $heads (LocalGit @('merge-base',$base,$target)) (LocalGit @('merge-base',$fix,$target)) (LocalGit @('rev-parse',"$target^{tree}")) (LocalGit @('rev-parse','--is-shallow-repository')) $paths (ReadObject "$trusted\release-source.json")
 Require ((LocalGit @('rev-parse',"${target}:scripts/protected-upgrade.ps1")) -ceq (LocalGit @('hash-object','--no-filters','--',$upgrade))) 'upgrade tool is not from the target'
 foreach($spec in (RoleFacts $old $base),(RoleFacts $new $target)){
  $id=$spec.commit
  Require ((LocalGit @('rev-parse',"$id^{tree}")) -ceq $spec.tree -and
   (LocalGit @('rev-parse',"${id}:service/RHospitalReleaseConsoleService.cs")) -ceq $spec.blob -and
   (LocalGit @('rev-parse',"${id}:scripts/build-windows-service.ps1")) -ceq '5c44861e9b05950071662129990fbe1e735fc1bb') 'source or recipe mismatch'
 }
 $null=LocalGit @('checkout','-b','master',$base)
 NewDir $svc -ServiceRoot
 NewDir "$svc\releases"
 $null=LocalGit @('worktree','add','--detach',$old,$base)
 Require ((LocalGit @('-C',$old,'rev-parse','HEAD')) -ceq $base -and (LocalGit @('-C',$old,'rev-parse','--abbrev-ref','HEAD')) -ceq 'HEAD' -and
  (LocalGit @('-C',$old,'rev-parse','--path-format=absolute','--git-common-dir')).Replace('/','\') -ceq "$root\.git") 'old worktree'
 NewDir "$old\.service"
 NewBytes "$old\.service\$binary" ([IO.File]::ReadAllBytes('D:\old-host.exe'))
 Require ((HashFile "$old\.service\$binary") -ceq $permit.oldHost) 'host drift'
 StateFile "$old\.service\release-console.log" ''
 $label="$marker/$($permit.run)/$($permit.scenario)"
 StateFile "$root\.release-jobs.json" "[]`n"
 StateFile "$root\.release-history.json" "[{`"source`":`"$label`",`"dryRun`":true,`"status`":`"FIXTURE`"}]`n"
 NewText "$root\.release-history-migrations.json" "[]`n"
 NewText "$root\.release-history.json.admin-first-install" $label
 NewText "$svc\semantic-diagnostics.clixml" ([Management.Automation.PSSerializer]::Serialize(@{source=$label}))
 $seal=Hex ([Text.Encoding]::UTF8.GetBytes($label))
 NewText "$svc\migration.json" (@{source=$label;sid=$sid;state=$seal}|ConvertTo-Json -Compress)
 NewText "$svc\migration.json.sealed" (@{source=$label;root=$old;state=$seal}|ConvertTo-Json -Compress)
 foreach($leaf in '.release-history.json','.release-history-migrations.json','.release-jobs.json'){
  $null=New-Item -ItemType SymbolicLink -Path "$old\$leaf" -Target "$root\$leaf"
 }
 $null=New-Item -ItemType SymbolicLink -Path "$old\.service\semantic-diagnostics.clixml" -Target "$svc\semantic-diagnostics.clixml"
 NewDir "$svc\evidence"
 foreach($kind in '.runtime-status','.supplemental-verifications'){
  NewDir "$svc\evidence\$kind"
  NewText "$svc\evidence\$kind\fixture.txt" $label
  $null=New-Item -ItemType Junction -Path "$old\$kind" -Target "$svc\evidence\$kind"
 }
 Require (!(LocalGit @('-C',$old,'status','--porcelain','--untracked-files=all'))) 'dirty old tree'
 $before=Snapshot
 Isolation
 Require (!(Scm) -and !@(Listeners).Count) 'SCM race'
 $null=New-Service -Name $service -BinaryPathName (HostCommand $old) -StartupType Manual
 Require ((Scm).PathName -ceq (HostCommand $old) -and (Scm).StartName -ceq 'LocalSystem') 'service registration'
 Start-Service -Name $service
 $limit=[datetime]::UtcNow.AddSeconds(90)
 while(!@(Listeners).Count){Require ([datetime]::UtcNow -lt $limit) 'startup timeout';Start-Sleep 1}
 $live=Probe $old $base
 Require ((Snapshot) -ceq $before) 'startup changed evidence'
 $facts=@{snapshot=$before;history=HashFile "$root\.release-history.json";gitConfig=HashFile "$root\.git\config";old=$live;bundle=$permit.bundle;oldHost=$permit.oldHost;newHost=$permit.newHost;oldBuild=$permit.oldBuild;newBuild=$permit.newBuild;harness=$permit.harness;git=$permit.git;node=$permit.node}
 NewRecord 'baseline' $facts
 $facts|ConvertTo-Json -Depth 5
}

function BoundFixture {
 foreach($path in $tools,$trusted,$audit,$root,$svc,"$svc\releases",$old,"$audit\baseline.json"){
  Plain $path
  $acl=Get-Acl -LiteralPath $path
  Require ($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -in 'S-1-5-18','S-1-5-32-544') 'fixture owner'
  foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
   if($rule.IdentityReference.Value -in 'S-1-5-18','S-1-5-32-544'){continue}
   if($path -ceq $svc -and $rule.IdentityReference.Value -eq 'S-1-3-0' -and $rule.PropagationFlags -eq 'InheritOnly'){continue}
   $mask=if($path -ceq $svc){0xd0152}else{0xd0156}
   Require ($rule.IdentityReference.Value -eq $sid -and $rule.AccessControlType -eq 'Allow' -and !([int]$rule.FileSystemRights -band $mask)) 'unexpected fixture writer'
  }
 }
 foreach($file in $materials){
  Plain "$trusted\$file"
  Require ((HashFile "$trusted\$file") -ceq $pins["D:\$file"]) 'unreviewed material'
 }
 InstalledImage $old $base
 if($Step -in 'Switch','Interrupt','Rollback','Verify' -or [IO.Directory]::Exists($new)){InstalledImage $new $target}
 $r=ReadObject "$audit\baseline.json"
 Require ($r.source -ceq $marker -and $r.run -ceq $permit.run -and $r.vm -ceq $permit.vm -and $r.sid -ceq $sid -and $r.scenario -ceq $permit.scenario -and
  $r.data.snapshot -ceq (Snapshot) -and $r.data.gitConfig -ceq (HashFile "$root\.git\config")) 'baseline mismatch'
 foreach($key in 'bundle','oldHost','newHost','oldBuild','newBuild','harness','git','node'){Require ($r.data[$key] -ceq $permit[$key]) "changed $key"}
 $approval=if($Step -eq 'Import'){'E:\upgrade.json'}else{"$trusted\upgrade.json"}
 Plain $approval
 Require ((HashFile $approval) -ceq $permit.approval) 'external upgrade approval'
 $doc=ReadObject $approval $permit.approval
 Require ($doc.master -ceq $target -and $doc.baseline -ceq $base -and $doc.tree -ceq $treeId -and $doc.sid -ceq $sid -and
  $doc.rollback -is [bool] -and $doc.rollback -eq ($permit.scenario -ceq 'recovery') -and $doc.expires -gt [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() -and
  $doc.oldContent -ceq $r.data.old.content -and $doc.snapshot -ceq $r.data.snapshot -and $doc.history -ceq $r.data.history -and
  $doc.tool -ceq $pins['D:\protected-upgrade.ps1'] -and $doc.source -ceq $pins['D:\release-source.json']) 'wrong guest approval'
 foreach($key in 'bundle','oldHost','newHost','oldBuild','newBuild','git','gitConfig'){Require ($doc[$key] -ceq $r.data[$key]) "approval $key"}
 if($Step -eq 'Import'){
  NewBytes "$trusted\upgrade.json" ([IO.File]::ReadAllBytes($approval))
  Require ((HashFile "$trusted\upgrade.json") -ceq $permit.approval) 'approval copy'
 }
}
function TransitionToken($lines,$last){
 Require ($lines.Count -eq 4 -and $lines[0] -cmatch '^ACQUIRE token=([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$' -and
  $lines[1] -ceq 'BARRIER' -and $lines[2] -ceq $cutLine -and $lines[3] -ceq $last) 'incomplete transition'
 $lines[0].Substring(14)
}
# Only the recovery child owns this synchronous consumer. No asynchronous observation or process termination.
function CutConsumer($line,$events,$fault){
 Require ($line -is [string] -and (
  ($events.Count -eq 0 -and $line -cmatch '^ACQUIRE token=[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$') -or
  ($events.Count -eq 1 -and $line -ceq 'BARRIER') -or
  ($events.Count -eq 2 -and $line -ceq $cutLine))) 'unexpected switch output'
 $events.Add($line)
 if($line -ceq $cutLine){throw $fault}
}
function InterruptWorker {
 $fault=[OperationCanceledException]::new('OFFLINE-GUEST-UNBARRIER')
 $events=[Collections.Generic.List[string]]::new()
 try{
  & $upgrade -Action Switch -ApprovalSha256 $permit.approval | ForEach-Object {CutConsumer $_ $events $fault}
  throw 'missing synchronous cut'
 }catch{
  if(![object]::ReferenceEquals($_.Exception,$fault)){throw}
 }
 $events.Add('INTERRUPTED')
 $null=TransitionToken $events 'INTERRUPTED'
 $events
}
function ChildSwitch {
 $pi=[Diagnostics.ProcessStartInfo]::new((Get-Process -Id $PID).Path)
 $pi.UseShellExecute=$false
 $pi.RedirectStandardOutput=$true
 foreach($arg in '-NoProfile','-NonInteractive','-File',$PSCommandPath,'-Step','Interrupt','-PermitSha256',$PermitSha256,'-Worker'){$pi.ArgumentList.Add($arg)}
 $child=[Diagnostics.Process]::Start($pi)
 try{
  $stream=$child.StandardOutput.ReadToEndAsync()
  Require ($child.WaitForExit(900000) -and $child.HasExited -and $child.ExitCode -eq 0) 'worker did not exit cleanly, preserve guest'
  $lines=@($stream.Result.TrimEnd([char[]]"`r`n") -split '\r?\n')
  $token=TransitionToken $lines 'INTERRUPTED'
  @{token=$token;pid=$child.Id;lines=$lines}
 }finally{$child.Dispose()}
}
function IncidentFacts($r,$ownerText,$retired,$token,$workerId,$running,$stopped,$portCount,$completed,$expected){
 RequirePair $r
 $l=ConvertFrom-Json -AsHashtable -InputObject $ownerText
 Require (!$running -and $stopped -and $portCount -eq 0 -and !$completed -and $retired -ceq $token -and
  $r.owner -ceq $ownerText -and $l.kind -ceq 'update' -and $l.token -ceq $token -and $l.schema -eq 1 -and
  $l.pid -is [long] -and $l.pid -gt 0 -and $l.pid -eq $workerId -and $r.approval -ceq $expected) 'invalid retained interruption'
}
function Retained($event){
 $token=$event.token
 $stage="$root\upgrade-$token"
 foreach($path in $stage,"$stage\record.json","$stage\retired.guard",$lease,"$lease\owner.json"){Plain $path}
 $s=Scm
 $r=ReadObject "$stage\record.json"
 Require ($s.PathName -ceq (HostCommand $old) -and $s.StartName -ceq 'LocalSystem' -and $s.ProcessId -eq 0 -and
  $r.prior -ceq $s.PathName -and $r.candidate -ceq (HostCommand $new) -and $r.hostPid -eq $event.old.hostPid) 'stopped original SCM command'
 $dead=@(Get-CimInstance Win32_Process|Where-Object {$_.ProcessId -in $event.pid,$event.old.hostPid,$event.old.nodePid,$event.old.shellPid})
 IncidentFacts $r ([IO.File]::ReadAllText("$lease\owner.json")) ([IO.File]::ReadAllText("$stage\retired.guard")) $token $event.pid ($dead.Count -gt 0) ($s.State -ceq 'Stopped') @(Listeners).Count (Test-Path -LiteralPath "$stage\completed-lock") $permit.approval
 Absent "$old\publisher-update-$token.guard"
 @{record=HashFile "$stage\record.json";owner=HashFile "$lease\owner.json";guard=HashFile "$stage\retired.guard";snapshot=Snapshot}
}
function Completed($token,$dir,$commit,$ownerPid){
 Absent $lease
 $stage="$root\upgrade-$token"
 $r=ReadObject "$stage\record.json"
 RequirePair $r
 $owner=[IO.File]::ReadAllText("$stage\completed-lock\owner.json")
 $l=ConvertFrom-Json -AsHashtable -InputObject $owner
 Require ($owner -ceq $r.owner -and $l.token -ceq $token -and $l.pid -eq $ownerPid -and $l.kind -ceq 'update' -and
  $r.approval -ceq $permit.approval -and [IO.File]::ReadAllText("$stage\retired.guard") -ceq $token) 'completed lock mismatch'
 $live=Probe $dir $commit
 BoundFixture
 @{token=$token;live=$live;snapshot=Snapshot;record=HashFile "$stage\record.json";owner=HashFile "$stage\completed-lock\owner.json"}
}
function RunGuest {
 Isolation
 if($Step -in 'Inspect','Build'){
  if($Step -eq 'Inspect'){Blank;return 'ISOLATION OBSERVED, no fixture started'}
  BuildFixture
  return
 }
 BoundFixture
 if($Step -eq 'Import'){return 'IMPORTED, independent Check required'}
 Isolation
 Set-Location -LiteralPath $trusted
 $approvalHash=$permit.approval
 if($Step -in 'Check','Verify'){
  $lines=@(& $upgrade -Action Check -ApprovalSha256 $approvalHash)
  Require ($lines.Count -eq 1) 'unexpected Check result'
  if($Step -eq 'Verify'){
   $end=ReadObject "$audit\completed.json"
   $success=$permit.scenario -ceq 'success'
   $expected=if($success){"CHECKED commit=$target unprepared=true"}else{"Check commit=$target prepared=True unchangedService=true"}
   $actual=if($success){$target}else{$base}
   $finalImage=if($success){$permit.newHost}else{$permit.oldHost}
   Require ($end.data.live.image -ceq $finalImage -and $end.run -ceq $permit.run -and $end.data.live.commit -ceq $actual -and $lines[0] -ceq $expected) 'wrong final service'
  }else{
   Require ($lines[0] -cin "Check commit=$target prepared=False unchangedService=true","Check commit=$target prepared=True unchangedService=true") 'old Check required'
  }
  return $lines
 }
 if($Step -eq 'Prepare'){
  $before=Probe $old $base
  $lines=@(& $upgrade -Action Prepare -ApprovalSha256 $approvalHash)
  Require ($lines.Count -eq 1 -and $lines[0] -ceq "Prepare commit=$target prepared=True unchangedService=true" -and (Probe $old $base).hostPid -eq $before.hostPid) 'preparation'
  BoundFixture
  InstalledImage $new $target
  NewRecord 'prepared' @{old=$before;approval=$approvalHash;result=$lines}
  return $lines
 }
 $ready=ReadObject "$audit\prepared.json"
 Require ($ready.run -ceq $permit.run -and $ready.data.approval -ceq $approvalHash) 'missing preparation'
 Absent "$audit\completed.json"
 if($Step -eq 'Rollback'){
  $file="$audit\interrupted.json"
  Plain $file
  Require ((HashFile $file) -ceq $permit.incident) 'incident approval mismatch'
  $incident=ReadObject $file $permit.incident
  $event=$incident.data
  Require ($incident.run -ceq $permit.run -and $event.token -ceq $permit.token) 'different run'
  $facts=Retained $event
  foreach($key in $facts.Keys){Require ($facts[$key] -ceq $event.facts[$key]) "incident drift $key"}
  Isolation
  $lines=@(& $upgrade -Action Rollback -Token $permit.token -ApprovalSha256 $approvalHash)
  Require ($lines.Count -eq 1 -and $lines[0] -ceq "RELEASE VERIFIED commit=$base historyPreserved=true unprepared=true") 'rollback incomplete'
  $result=Completed $permit.token $old $base $event.pid
  Require ($result.owner -ceq $facts.owner -and $result.record -ceq $facts.record) 'rollback record changed'
 }else{
  Require ($Step -cin 'Switch','Interrupt') 'unknown transition'
  Absent "$audit\interrupted.json"
  $before=Probe $old $base
  Require ($before.hostPid -eq $ready.data.old.hostPid) 'old host changed'
  if($Step -eq 'Interrupt'){
   if($Worker){InterruptWorker;return}
   $event=ChildSwitch
   $event.old=$before
   $event.facts=Retained $event
   BoundFixture
   NewRecord 'interrupted' $event
   return "RETAINED token=$($event.token) incident=$(HashFile "$audit\interrupted.json")"
  }
  $lines=@(& $upgrade -Action Switch -ApprovalSha256 $approvalHash)
  $token=TransitionToken $lines "RELEASE VERIFIED commit=$target historyPreserved=true unprepared=true"
  $result=Completed $token $new $target $PID
 }
 $result.lines=$lines
 NewRecord 'completed' $result
 $lines
}
Require ($IsWindows -and [Environment]::Is64BitProcess -and $PSCommandPath -ceq 'D:\guest-tool.ps1' -and
 (Get-Process -Id $PID).Path -ceq 'C:\Program Files\PowerShell\7\pwsh.exe') 'dedicated Windows guest media only'
Require (!$Worker -or $Step -ceq 'Interrupt') 'worker scope'
$identity=[Security.Principal.WindowsIdentity]::GetCurrent()
$sid=$identity.User.Value
$elevated=[Security.Principal.WindowsPrincipal]::new($identity).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
Require ($elevated -eq ($Step -notin 'Inspect','Check','Verify')) 'wrong elevation'
Require ([IO.DriveInfo]::new('E').DriveType -eq 'CDRom' -and [IO.DriveInfo]::new('D').DriveType -eq 'CDRom' -and
 (HashFile 'E:\guest.json') -ceq $PermitSha256) 'optical permit'
$permit=ReadObject 'E:\guest.json' $PermitSha256
$pins=@{
 'D:\guest-tool.ps1'=$permit.harness
 'D:\old-host.exe'=$permit.oldHost
 "D:\$binary"=$permit.newHost
 'D:\old-build.json'=$permit.oldBuild
 'D:\new-build.json'=$permit.newBuild
 'D:\publisher.bundle'=$permit.bundle
 'D:\protected-runtime.ps1'='11703e8461af65c1a5f67393943f91f2e7dc5e22438b0a33562201f3dafd6be5'
 'D:\protected-upgrade.ps1'='3a97b7cc7365d7d4a175fe8ae7827b414ab08c9f68cb68e65283587de5ea7dce'
 'D:\release-source.json'='98f75d5879cd6faef05c706c3a7504bb02784a5cf2a91893596fb1483e6d12de'
 $git=$permit.git
 $node=$permit.node
}
$materials='protected-runtime.ps1','protected-upgrade.ps1','publisher.bundle','release-source.json','old-build.json','new-build.json',$binary
RunGuest
