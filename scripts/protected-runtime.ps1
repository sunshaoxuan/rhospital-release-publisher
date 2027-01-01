#requires -Version 7.4
[CmdletBinding(PositionalBinding=$false)]
param(
 [ValidateSet('Check','PrepareTools','Prepare','Install','Enable','Reload','Revoke')][string]$Action='Check',
 [string]$Commit='896575e3cd721b221a6f720a676b9f9d8a100b8e',
 [string]$UserSid,[string]$HostSha256,[string]$ContentHash,[string]$HistorySha256,
 [string]$BindingSha256,[string]$ExecutionSha256,
 [byte[]]$ToolBytes,[string]$ToolSha256
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$root='C:\Program Files\RHospitalPublisher'
$svc="$root\.service"
$state="$svc\history"
$work="$svc\worktrees"
$history="$root\.release-history.json"
$target="$state\.release-history.json"
$binding="$svc\admin-v2-8787.json"
$execute="$svc\admin-execute-8787.json"
$lock="$svc\publisher-operation.lock"
$toolParent='C:\Program Files\RHospitalMigration'
$trusted="$toolParent\ProtectedRuntime"
$installer='S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464'
$name='RHospitalReleaseConsole'
$admins='S-1-5-18','S-1-5-32-544'
function Need($ok,[string]$why){ if(!$ok){ throw "BLOCKED $why" } }
function Exists($p){ [IO.Directory]::GetFileSystemEntries([IO.Path]::GetDirectoryName($p),[IO.Path]::GetFileName($p)).Length -ne 0 }
function Digest($p){ [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([IO.File]::ReadAllBytes($p))).ToLowerInvariant() }
function Json($p){ ConvertFrom-Json -AsHashtable -NoEnumerate -InputObject ([Text.UTF8Encoding]::new($false,$true).GetString([IO.File]::ReadAllBytes($p))) }
function AncestorRules($p,$owner,$rows){
 Need ($owner -in $admins -or $owner -eq $installer) "ancestor owner $p"
 foreach($r in $rows){
  $id=$r.IdentityReference.Value
  if($r.AccessControlType -ne 'Allow' -or $id -in $admins -or $id -eq $installer){continue}
  if($r.PropagationFlags -band [Security.AccessControl.PropagationFlags]::InheritOnly){continue}
  # Only the volume root has the migration's Authenticated Users subdirectory exception.
  $forbidden=if($p -ceq 'C:\' -and $id -eq 'S-1-5-11'){0xd0152}else{0xd0156}
  Need (!([int]$r.FileSystemRights -band $forbidden)) "ancestor write $p"
 }
}
function ToolAncestors {
 foreach($p in 'C:\','C:\Program Files',$toolParent){
  $i=Get-Item -LiteralPath $p -Force
  PlainItem $i $p $false
  $acl=Get-Acl -LiteralPath $p
  AncestorRules $p $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])
 }
}
function ChildFlags($role){
 if($role -eq 'history'){return [Security.AccessControl.InheritanceFlags]::ObjectInherit}
 [Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit'
}
function Rules($role,$owner,$rows){
 Need ($owner -in $admins -or ($role -eq 'data' -and $owner -eq $UserSid)) "owner $role"
 $allow=switch($role){'service'{4} 'work'{4} 'history'{2} 'data'{0x10116} 'original'{0x116} default{0}}
 $seen=0
 $child=$false
 foreach($r in $rows){
  $id=$r.IdentityReference.Value
  $mask=[int]$r.FileSystemRights
  Need ($r.AccessControlType -eq 'Allow') "deny $role"
  if($id -in $admins){continue}
  if([int]$r.PropagationFlags -eq 2){
   $inherit=ChildFlags $role
   Need (((($role -eq 'service' -or ($role -eq 'read' -and $r.IsInherited)) -and $id -eq 'S-1-3-0') -or ($role -in 'work','history' -and $id -eq $UserSid)) -and
    [int]$r.InheritanceFlags -eq $inherit -and $mask -in 0x301bf,0x1301bf) "inheritance $role"
   $child=$true
   continue
  }
  Need ($id -eq $UserSid -and !($mask -band 0xd0156 -band (-bnot $allow))) "access $role"
  if($mask -band $allow){ Need (!$r.InheritanceFlags -and !$r.PropagationFlags) "propagation $role" }
  $seen=$seen -bor $mask
 }
 Need (($seen -band 0x20089) -eq 0x20089 -and ($seen -band $allow) -eq $allow) "missing rights $role"
 if($role -in 'service','history','work'){Need $child "missing inheritance $role"}
}
function PlainItem($i,$p,$isFile){
 Need ($i.FullName -ceq $p -and $i.PSIsContainer -ne $isFile -and !$i.LinkType -and
  !($i.Attributes -band [IO.FileAttributes]::ReparsePoint)) "path $p"
}
function Inspect($p,$role='read',[switch]$File){
 PlainItem (Get-Item -LiteralPath $p -Force) $p $File.IsPresent
 $acl=Get-Acl -LiteralPath $p
 if($p -ceq $trusted -or $role -in 'history','work'){
  Need $acl.AreAccessRulesProtected "unexpected inherited ACL $p"
 }
 Rules $role $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])
}
function Link($p,$to){
 $item=Get-Item -LiteralPath $p -Force
 Need ($item.LinkType -eq 'SymbolicLink' -and !$item.PSIsContainer -and $item.LinkTarget -ceq $to) "link $p"
}
function EnvironmentCheck {
 $bad=@()
 foreach($scope in 'Process','User','Machine'){
  foreach($key in [Environment]::GetEnvironmentVariables($scope).Keys){
   if($key -match '^(RELEASE_PUBLISHER_(ADMIN_|HISTORY_FILE$|JOBS_FILE$)|NODE_OPTIONS$|NODE_PATH$|GIT_(DIR|WORK_TREE|CONFIG.*)$)'){
    $bad+="$scope/$key"
   }
  }
 }
 Need (!$bad.Count) ("environment "+($bad -join ','))
}
function Get-PublisherHost {
 $s=Get-CimInstance Win32_Service -Filter "Name='$name'"
 Need ($s.StartName -ceq 'LocalSystem' -and $s.ServiceType -eq 'Own Process' -and $s.State -eq 'Running' -and
   $s.PathName -cmatch ' --user "([A-Za-z0-9_.-]+\\[^"\\/\x00-\x1f]+)" ') 'service identity'
 $user=$Matches[1]
 $line='"{0}" --service --repository-root "{1}" --project-root "C:\workspace\hospital-backend" --user "{2}" --bind-address "192.168.20.218" --port 8787' -f $exe,$rt,$user
 Need ($s.PathName -ceq $line -and [Security.Principal.NTAccount]::new($user).Translate([Security.Principal.SecurityIdentifier]).Value -ceq $UserSid) 'service command/SID'
 $s
}
function Health {
 $s=Get-PublisherHost
 $l=@(Get-NetTCPConnection -State Listen -LocalPort 8787)
 Need ($l.Count -eq 1 -and $l[0].LocalAddress -eq '192.168.20.218') 'listener'
 $node=Get-CimInstance Win32_Process -Filter "ProcessId=$($l[0].OwningProcess)"
 $ps=Get-CimInstance Win32_Process -Filter "ProcessId=$($node.ParentProcessId)"
 Need ($node.Name -eq 'node.exe' -and $ps.Name -eq 'powershell.exe' -and $ps.ParentProcessId -eq $s.ProcessId -and
   (Invoke-CimMethod -InputObject $node -MethodName GetOwnerSid).Sid -ceq $UserSid -and
   (Invoke-CimMethod -InputObject $ps -MethodName GetOwnerSid).Sid -ceq $UserSid) 'process chain'
 $url='http://192.168.20.218:8787/api'
 $v=Invoke-RestMethod "$url/version" -NoProxy -MaximumRedirection 0 -TimeoutSec 5
 $a=Invoke-RestMethod "$url/jobs/active" -NoProxy -MaximumRedirection 0 -TimeoutSec 5
 Need ($v.status -ceq 'UP_TO_DATE' -and $v.publisherUpdateProtocol -eq 1 -and $v.runtime.commit -ceq $Commit -and
   $v.repository.commit -ceq $Commit -and $v.runtime.processId -eq $node.ProcessId -and
   $v.runtime.contentHash -ceq $ContentHash -and $v.repository.contentHash -ceq $ContentHash -and
   !$v.runtime.dirty -and !$v.repository.dirty -and $a.busy -is [bool] -and !$a.busy -and $null -eq $a.job) 'version/activity'
 Need ($v.PSObject.Properties['protectedRuntime'] -and $v.protectedRuntime -eq 1) 'publisher lacks protected runtime protocol 1'
 $v.adminBinding
}
function Facts {
 Inspect $root
 Inspect $svc service
 Inspect "$svc\migration.json" read -File
 Inspect "$svc\migration.json.sealed" read -File
 $journal=Json "$svc\migration.json"
 $seal=Json "$svc\migration.json.sealed"
 Need ($journal.sid -ceq $UserSid -and $journal.state -cmatch '^[a-f0-9]{64}$' -and
   $seal.state -ceq $journal.state -and $seal.root -ceq "$svc\releases\896575e3cd72") 'migration seal'
 foreach($p in "$svc\releases",$rt,"$rt\.service","$root\.git"){ Inspect $p }
 Inspect "$rt\.git" read -File
 $id=$Commit.Substring(0,12)
 $git="$root\.git\worktrees\$id"
 Inspect "$root\.git\worktrees"
 Inspect $git
 foreach($leaf in 'gitdir','HEAD','commondir'){ Inspect "$git\$leaf" read -File }
 Need ([IO.File]::ReadAllText("$rt\.git").Trim().Replace('/','\') -ceq "gitdir: $git" -and
   [IO.File]::ReadAllText("$git\gitdir").Trim().Replace('/','\') -ceq "$rt\.git" -and
   [IO.File]::ReadAllText("$git\HEAD").Trim() -ceq $Commit -and
   [IO.File]::ReadAllText("$git\commondir").Trim() -ceq '../..') 'detached git identity'
 Inspect $exe read -File
 Need ((Digest $exe) -ceq $HostSha256) 'host digest'
 Link "$rt\.release-history.json" $history
 Link "$rt\.release-jobs.json" "$root\.release-jobs.json"
 Inspect "$root\.release-jobs.json" original -File
 $jobs=Json "$root\.release-jobs.json"
 Need ($jobs -is [array] -and !$jobs.Count) 'stored jobs'
 foreach($dir in $root,$rt,$svc){
  foreach($p in [IO.Directory]::GetFileSystemEntries($dir)){
   $leaf=[IO.Path]::GetFileName($p)
   if($dir -eq $svc -and $leaf -cmatch '^admin-(v2|execute)-8787\.json$'){continue}
   Need ($leaf -notmatch '^admin-.*8787|^\.release-history\.json\.(admin-v2-pending|admin-reviewed-v1|.*\.tmp)$|^publisher-update-.*\.guard$') "conflict $leaf"
  }
 }
 Need (!(Exists "$rt\.release-history.json.admin-first-install")) 'duplicate marker'
 if(Exists "$history.admin-first-install"){ Inspect "$history.admin-first-install" read -File }
 if(Exists $state){
  Inspect $state history
  Inspect $work work
  Need (![IO.Directory]::GetFileSystemEntries($work).Length) 'worktree occupied'
  Link $history $target
  Inspect $target data -File
  foreach($p in [IO.Directory]::GetFileSystemEntries($state)){
   Need ($p -cin $target,"$target.admin-reviewed-v1") 'pending or unknown history file'
   if($p -cne $target){ Inspect $p data -File }
  }
 }else{
  Need (!(Exists $work) -and !(Exists $binding) -and !(Exists $execute)) 'partial installation'
  Inspect $history original -File
 }
 $records=Json $history
 Need ((Digest $history) -ceq $HistorySha256 -and $records -is [array]) 'history drift'
 if(Exists $state){
  if(Exists "$target.admin-reviewed-v1"){
   $raw=[IO.File]::ReadAllText("$target.admin-reviewed-v1")
   Need ((Json "$target.admin-reviewed-v1") -is [array] -and [IO.File]::ReadAllText($target).EndsWith($raw.Substring($raw.IndexOf('[')+1),'Ordinal')) 'archive drift'
  }
 }
}
function Material($p,$hash){
 Inspect $p read -File
 Need ($hash -cmatch '^[a-f0-9]{64}$' -and (Digest $p) -ceq $hash) 'approval digest'
}
function BindingCheck($p){
 Material $p $BindingSha256
 $text=[IO.File]::ReadAllText($p)
 $keys=[regex]::Matches($text,'"([a-zA-Z0-9]+)"\s*:')
 Need ($keys.Count -eq 4 -and @($keys | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique).Count -eq 4) 'duplicate binding keys'
 $b=Json $p
 Need ($b.Count -eq 4 -and $b.authorizationFile -ne $b.trustFile -and (Get-Item -LiteralPath $p).Length -le 16384) 'binding fields'
 foreach($prefix in 'authorization','trust'){
  $path=$b[$prefix+'File']
  Need ($path -cmatch '^C:\\[^:*?"<>|]+$' -and [IO.Path]::GetFullPath($path) -ceq $path -and
    !$path.StartsWith("$root\",'OrdinalIgnoreCase') -and !$path.StartsWith('C:\workspace\hospital-backend\','OrdinalIgnoreCase')) 'external file'
  Inspect ([IO.Path]::GetDirectoryName($path))
  Material $path $b[$prefix+'Sha256']
 }
 $auth=Json $b.authorizationFile
 $trustDoc=Json $b.trustFile
 if($auth.ContainsKey('handoverId')){
  $approval=$trustDoc.approval
  Need ($approval.id -ceq $auth.handoverId -and $approval.authorizationDigest -ceq $b.authorizationSha256 -and
   $approval.historyBytesSha256 -ceq $HistorySha256 -and $approval.candidate -ceq $auth.candidate -and
   $approval.tree -ceq $auth.tree -and [DateTimeOffset]$approval.expiresAt -gt [DateTimeOffset]::UtcNow) 'handover drift'
  if(Exists "$history.admin-first-install"){
   Need ((Digest "$history.admin-first-install") -ceq $approval.markerDigest) 'marker drift'
  }else{Need ($null -eq $approval.markerDigest) 'missing marker'}
  if(Exists $state){ Need (!(Exists "$target.admin-reviewed-v1")) 'handover consumed' }
 }
 Need ($auth.protocol -ceq 'admin-environment/v2' -and $auth.mode -ceq 'production' -and $auth.target -ceq 'admin' -and
   [DateTimeOffset]$auth.expiresAt -gt [DateTimeOffset]::UtcNow -and $trustDoc.approval.protocol -ceq 'reviewed-handover/v1') 'v2 material'
}
function ExecutionCheck($p){
 $grant=Json $p
 Need ($grant.Count -eq 5 -and $grant.protocol -ceq 'admin-execute/v1' -and $grant.commit -ceq $Commit -and
   $grant.bindingSha256 -ceq $BindingSha256 -and $grant.planDigest -cmatch '^[a-f0-9]{64}$' -and
   [DateTimeOffset]$grant.expiresAt -gt [DateTimeOffset]::UtcNow) 'execution scope'
}
function Mode {
 if(Exists $binding){
  if($Action -eq 'Revoke'){Material $binding $BindingSha256}else{BindingCheck $binding}
  if(Exists $execute){
   Material $execute $ExecutionSha256
   if($Action -ne 'Revoke'){ ExecutionCheck $execute }
   return 'execute'
  }
  return 'plan'
 }
 Need (!(Exists $execute)) 'orphan approval'
 'none'
}
function PrivateAcl($p,[string]$kind){
 $dir=$kind -in 'work','history','tools'
 $acl=if($kind -eq 'tools'){[Security.AccessControl.DirectorySecurity]::new()}else{Get-Acl -LiteralPath $p}
 $acl.SetAccessRuleProtection($true,$false)
 $acl.SetOwner([Security.Principal.SecurityIdentifier]::new('S-1-5-32-544'))
 if($kind -ne 'tools'){foreach($rule in @($acl.Access)){ $acl.RemoveAccessRuleSpecific($rule) }}
 foreach($id in $admins+@($UserSid)){
  $rights=if($id -ne $UserSid){'FullControl'}elseif($kind -eq 'data'){'Modify'}else{'ReadAndExecute'}
  $flags=if($dir){3}else{0}
  $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new($id),$rights,$flags,0,'Allow'))
 }
 if($kind -in 'work','history'){
  $user=[Security.Principal.SecurityIdentifier]::new($UserSid)
  $right=if($kind -eq 'work'){'CreateDirectories'}else{'CreateFiles'}
  $inherit=ChildFlags $kind
  $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($user,$right,0,0,'Allow'))
  $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($user,'Modify',$inherit,2,'Allow'))
 }
 if($kind -eq 'tools'){
  [IO.FileSystemAclExtensions]::Create([IO.DirectoryInfo]::new($p),$acl)
 }else{ Set-Acl -LiteralPath $p -AclObject $acl }
}
function NewToolHome {
 Need (!(Exists $trusted)) 'ProtectedRuntime already exists'
 $tmp="$toolParent\.prepare-$([guid]::NewGuid())"
 Need (!(Exists $tmp)) 'tool staging collision'
 PrivateAcl $tmp tools
 Inspect $tmp
 [IO.Directory]::Move($tmp,$trusted)
 Inspect $trusted
}
function WriteNew($path,[byte[]]$bytes){
 $stream=[IO.File]::Open($path,'CreateNew','Write','None')
 try{ $stream.Write($bytes,0,$bytes.Length); $stream.Flush($true) }
 finally{ $stream.Dispose() }
}
function PrepareTools {
 Need (!$PSCommandPath -and $ToolBytes.Length -gt 0 -and $ToolSha256 -cmatch '^[a-f0-9]{64}$' -and
   [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($ToolBytes)).ToLowerInvariant() -ceq $ToolSha256) 'verified tool bytes required'
 NewToolHome
 $tool="$trusted\protected-runtime.ps1"
 WriteNew $tool $ToolBytes
 PrivateAcl $tool read
 Material $tool $ToolSha256
 "TOOLS_PREPARED sha256=$ToolSha256"
}
function PrepareState {
 foreach($kind in 'history','work'){
  $tmp="$stage\$kind"
  $null=New-Item -ItemType Directory -Path $tmp
  PrivateAcl $tmp $kind
  Inspect $tmp $kind
  $dest=if($kind -eq 'work'){$work}else{$state}
  [IO.Directory]::Move($tmp,$dest)
 }
 [IO.File]::Move($history,$target)
 PrivateAcl $target data
 Need ((Digest $target) -ceq $HistorySha256) 'moved history drift'
 $null=New-Item -ItemType SymbolicLink -Path $history -Target $target
}
function PublishFile($from,$to,$hash){
 $tmp="$stage\approved.json"
 [IO.File]::Copy($from,$tmp,$false)
 PrivateAcl $tmp read
 Material $tmp $hash
 [IO.File]::Move($tmp,$to)
}
function Own {
 Inspect $lock
 Inspect "$lock\owner.json" read -File
 Need ([IO.File]::ReadAllText("$lock\owner.json") -ceq $owner) 'lost operation lock'
}
function Run {
 Need ($IsWindows -and [Environment]::Is64BitProcess -and [IO.DriveInfo]::new('C').DriveFormat -eq 'NTFS') 'Windows x64 NTFS required'
 $me=[Security.Principal.WindowsIdentity]::GetCurrent()
 $admin=[Security.Principal.WindowsPrincipal]::new($me).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
 Need ($admin -eq ($Action -ne 'Check')) 'Check requires an unelevated session, maintenance requires elevation'
 EnvironmentCheck
 Need ($Commit -cmatch '^[a-f0-9]{40}$' -and $UserSid -cmatch '^S-1-5-21-\d+-\d+-\d+-\d+$' -and $me.User.Value -ceq $UserSid) 'approved version/run user'
 ToolAncestors
 if($Action -eq 'PrepareTools'){ PrepareTools; return }
 Need (!$ToolBytes -and !$ToolSha256) 'unexpected bootstrap input'
 Inspect $trusted
 Need ($PSCommandPath -ceq "$trusted\protected-runtime.ps1") 'tool location'
 Inspect $PSCommandPath read -File
 foreach($hash in $HostSha256,$ContentHash,$HistorySha256){Need ($hash -cmatch '^[a-f0-9]{64}$') 'provide approved host, content and history digests'}
 $rt="$svc\releases\$($Commit.Substring(0,12))"
 $exe="$rt\.service\RHospitalReleaseConsoleService.build.exe"
 Need (!(Exists $lock)) 'publisher operation locked'
 Facts
 $before=Mode
 Need ((Health) -ceq $before) 'loaded binding differs'
 if($Action -eq 'Check'){
  Need (Exists $state) 'workspace not prepared'
  return "CHECKED commit=$Commit binding=$before acl=static executionNotTested=true"
 }
 $expected=$before
 switch($Action){
  Prepare { Need (!(Exists $state)) 'already prepared' }
  Install {
   Need ($before -eq 'none') 'binding already exists'
   BindingCheck "$trusted\approved-binding.json"
   $expected='plan'
  }
  Enable {
   Need ($before -eq 'plan') 'plan binding required'
   Material "$trusted\approved-execution.json" $ExecutionSha256
   ExecutionCheck "$trusted\approved-execution.json"
   $expected='execute'
  }
  Revoke { Need ($before -ne 'none') 'no binding'; $expected='none' }
 }
 $token=[guid]::NewGuid().ToString()
 $stage="$root\maintenance-$token"
 $owner=@{schema=1;kind='update';pid=$PID;token=$token}|ConvertTo-Json -Compress
 $null=New-Item -ItemType Directory -Path $stage
 $null=New-Item -ItemType Directory -Path "$stage\lock"
 [IO.File]::WriteAllText("$stage\lock\owner.json",$owner)
 [IO.Directory]::Move("$stage\lock",$lock)
 # Retain the lock and evidence on every failure. Never force another owner's lock.
 Own
 Need ((Health) -ceq $before) 'changed under lock'
 Facts
 Need ((Mode) -ceq $before) 'material drift'
 Stop-Service -Name $name -ErrorAction Stop
 Need ((Get-Service $name).Status -eq 'Stopped' -and
   !@(Get-NetTCPConnection -State Listen | Where-Object LocalPort -eq 8787).Count) 'listener still active'
 Own
 Facts
 Need ((Mode) -ceq $before) 'material changed during stop'
 if(!(Exists $state)){ PrepareState }
 switch($Action){
  Install { PublishFile "$trusted\approved-binding.json" $binding $BindingSha256 }
  Enable { PublishFile "$trusted\approved-execution.json" $execute $ExecutionSha256 }
  Revoke {
   if(Exists $execute){[IO.File]::Move($execute,"$stage\revoked-execution.json")}
   [IO.File]::Move($binding,"$stage\revoked-binding.json")
  }
 }
 Own
 Facts
 Need ((Mode) -ceq $expected) 'staged binding mismatch'
 Start-Service -Name $name
 $deadline=[datetime]::UtcNow.AddSeconds(90)
 while(!@(Get-NetTCPConnection -State Listen | Where-Object LocalPort -eq 8787).Count){
  Need ([datetime]::UtcNow -lt $deadline) 'reload timeout'
  Start-Sleep -Seconds 1
 }
 Need ((Health) -ceq $expected) 'reload identity mismatch'
 Facts
 Own
 [IO.Directory]::Move($lock,"$stage\completed-lock")
 "VERIFIED commit=$Commit binding=$expected evidence=$stage"
}
Run
