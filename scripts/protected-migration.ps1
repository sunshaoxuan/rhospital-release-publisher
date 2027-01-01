#requires -Version 7.4
[CmdletBinding()]
param(
 [ValidateSet('Preflight','GitCheck','ListFailed','IsolateFailed','Prepare','Fence','CancelFence','Switch','Verify','Rollback')]
 [string]$Action='Preflight',
 [ValidatePattern('^[a-f0-9]{64}$')][string]$Approved,
 [ValidatePattern('^[a-f0-9]{64}$')][string]$FailureApproval,
 [ValidatePattern('^S-1-5-21-[0-9]+-[0-9]+-[0-9]+-[0-9]+$')][string]$UserSid
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$old='C:\workspace\rhospital-release-publisher'
$new='C:\Program Files\RHospitalPublisher'
$sealedRoot="$new.failed-5da4273d"
$target='896575e3cd721b221a6f720a676b9f9d8a100b8e'
$previous='5362f22c34a831fecadd151e66e29787d5a7c338'
$source="$old\.service\releases\5362f22c34a8"
$origin="$old\.service\releases\1283dd0937fa"
$chain='5362f22c34a8,a6d00c10be50,70306b8081ae,6838d5558d1c,38073124e264,ea087b650250,89ebc4b37d18,699da0895ae0,61a72de2469d,7654ea74d288,d7caa0bab055,a303537584b1,f3dfc74ff24f,4acc6ebc578e,5ef32885d0e5,c14d57364d5b,575ee02f922e,d202254c9db4,32baa2a0d691,b344963725fc,0615f476d176,7995f370e840,7b592dfb562d,842e34ebbad5,e10f35c23898,bedb7e44565a,3bed315d60dd,441b4b3a3ef6,47c7673bed98,e194b3c1fb1c,771205872ca1,88b4496778ac,e7d3ec2219c2,13666881d589,8a7fce06a96e,577ea9dc3497,05102e46039a,96f41ec9b7ac,864c645bba88,bd0d796dbaeb,21f0999c7b90,e28033497cfb,1283dd0937fa'.Split(',')
$junctions=@{}
$launchers=@{}
$launcherProof=@{}
$chainSeal=@{}
$current="$new\.service\releases\896575e3cd72"
$rescue="$new\.service\releases\5362f22c34a8"
$journal="$new\.service\migration.json"
$service='RHospitalReleaseConsole'
$git='C:\Program Files\Git\cmd\git.exe'
$states=@('.release-history.json','.release-jobs.json','.release-history-migrations.json')
$marker='.release-history.json.admin-first-install'
$archive='.release-history.json.admin-reviewed-v1'
$evidence=@('.runtime-status','.supplemental-verifications')
$config='release-publisher.config.json'
$runtimeConfig="runtime/$config"
$backupName='admin-preview-8787.json.preview-backup-20261224'
$diag='semantic-diagnostics.clixml'
$hostFile='RHospitalReleaseConsoleService.build.exe'
$admins=@('S-1-5-18','S-1-5-32-544','S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464')
$held=@{}
function Require($condition,[string]$reason) {
 if(!$condition){ throw "迁移停止，$reason" }
}
function Digest([byte[]]$bytes) {
 [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant()
}
function Fingerprint($map) {
 $names=[string[]]@($map.Keys)
 [Array]::Sort($names,[StringComparer]::Ordinal)
 $rows=foreach($name in $names){ "$name=$($map[$name])" }
 Digest ([Text.Encoding]::UTF8.GetBytes(($rows -join [char]0)))
}
function Plain([string]$p,[bool]$directory=$false) {
 Require ([IO.Path]::GetFullPath($p) -ceq $p) "非规范路径 $p"
 $parent=[IO.Path]::GetDirectoryName($p)
 if($parent -and !$held.ContainsKey($parent)){ Plain $parent $true }
 if(!$held.ContainsKey($p)){
  if($IsWindows){ $held[$p]=[MigrationPin]::Open($p,$directory) }
  else { $held[$p]=$null }
 }
 $i=Get-Item -LiteralPath $p -Force
 Require ($i.PSIsContainer -eq $directory -and !$i.LinkType -and !($i.Attributes -band 1024)) "链接或类型异常 $p"
}
function Exists([string]$p) {
 $dir=[IO.Path]::GetDirectoryName($p)
 Plain $dir $true
 return [IO.Directory]::GetFileSystemEntries($dir,[IO.Path]::GetFileName($p)).Length -gt 0
}
function RawHash($p) {
 Plain $p
 $stream=[IO.File]::OpenRead($p)
 try { [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($stream)).ToLowerInvariant() }
 finally { $stream.Dispose() }
}
function LinkInfo($link){ Get-Item -LiteralPath $link -Force }
function ExactLink($link,$destination,$kind) {
 Plain ([IO.Path]::GetDirectoryName($link)) $true
 Plain $destination ($kind -eq 'Junction')
 $i=LinkInfo $link
 Require ($i.LinkType -ceq $kind -and $i.LinkTarget -ceq $destination -and
  $i.PSIsContainer -eq ($kind -eq 'Junction')) "链接目标不符 $link"
}
function CheckState($base) {
 $jobs=[IO.File]::ReadAllText("$base/.release-jobs.json")
 Require ($jobs -ceq ("[]"+[char]10)) '任务未清空或非原生空任务字节'
 $history=ConvertFrom-Json -NoEnumerate -AsHashtable -InputObject ([IO.File]::ReadAllText("$base/.release-history.json"))
 $m=ConvertFrom-Json -AsHashtable -InputObject ([IO.File]::ReadAllText("$base/$marker"))
 $receipt=ConvertFrom-Json -AsHashtable -InputObject ([IO.File]::ReadAllText("$base/.release-history-migrations.json"))
 Require ($receipt.schemaVersion -eq 2 -and $receipt.migrations -is [array]) '迁移记录异常'
 foreach($r in $receipt.migrations){ Require ($r.status -cin 'applied','rolled_back') '未决迁移' }
 Require ($history -is [array] -and $m.preview -cmatch '^[0-9a-f]{64}$') '首装或历史异常'
 $finished=$false
 $seen=@{}
 foreach($h in $history){
  Require ($h -is [Collections.IDictionary] -and $h.status -and $h.status -cin 'EXECUTED','DRY_RUN','BEFORE_PRODUCTION_PASS','RECOVERY_REQUIRED','INTERRUPTED','ERROR','ROLLED_BACK','CANCELLED') '历史未完成'
  if($h['dryRun'] -eq $true){continue}
  $app=$h['releaseTarget']
  if($h.status -cin 'RECOVERY_REQUIRED','INTERRUPTED'){ Require ($app -and $seen[$app]) '存在未决恢复' }
  if($h.status -ceq 'EXECUTED' -and $app){
   if($app -ne 'game' -or $h['includeStackDeploy'] -eq $true){ $seen[$app]=$true }
   if($app -ceq 'admin' -and $h['dryRun'] -eq $false -and $h['adminReceipt'] -and
    $h.adminReceipt['firstInstall'] -eq $true -and $h.adminReceipt['previewDigest'] -ceq $m.preview){ $finished=$true }
  }
 }
 Require $finished '首装占用没有完成凭据'
}
function Walk($dir,$relative,$map) {
 Plain $dir $true
 $map[$relative]='directory'
 foreach($entry in [IO.Directory]::EnumerateFileSystemEntries($dir)){
  $leaf=[IO.Path]::GetFileName($entry)
  Require ($leaf -notmatch '[:/\\\x00-\x1f]|[. ]$' -and !$map.ContainsKey("$relative/$leaf")) '异常或重复名称'
  if($relative.Split('/')[0] -in $evidence){
   Require ($leaf -notmatch '\.(exe|dll|com|msi|ps1|cmd|bat|vbs|lnk|cjs|mjs|js|sys)$') '证据目录内存在程序'
  }
  if([IO.Directory]::Exists($entry)){ Walk $entry "$relative/$leaf" $map }
  else { $map["$relative/$leaf"]=RawHash $entry }
 }
}
function Boundary($base,$runtime) {
 foreach($dir in @($base,$runtime,"$base/.service","$runtime/.service")){
  $dir=[IO.Path]::GetFullPath($dir)
  Plain $dir $true
  foreach($file in [IO.Directory]::EnumerateFileSystemEntries($dir)){
   $n=[IO.Path]::GetFileName($file)
   if($base -ceq $old -and $dir -ceq (ChildPath $old '.service') -and $n -ceq $backupName){
    Plain $file
    continue
   }
   Require ($n -notmatch '^admin-|pending|\.tmp$|\.lock$' -or $n -ceq 'publisher-operation.lock') "绑定或未决文件 $n"
   if($n -like '.release-*' -and $n -ne '.release-worktrees'){
    Require ($n -cin $states -or ($dir -ceq $base -and $n -cin $marker,$archive)) "未知状态 $n"
   }
  }
 }
}
function ChildPath($parent,$child) {
 [IO.Path]::GetFullPath("$parent/$child")
}
function ConfigPair($base,$runtime) {
 $rootPath=ChildPath $base $config
 $livePath=ChildPath $runtime $config
 $pair=@{}
 $pair[$config]=RawHash $rootPath
 $pair[$runtimeConfig]=RawHash $livePath
 Require (([IO.FileInfo]$rootPath).Length -eq 1020 -and
  $pair[$config] -ceq 'c57c154c9e8f9a647169f1eb8fc7ca6cfcbb77cad00623a18f22300f8abf4471') '安装配置漂移'
 Require (([IO.FileInfo]$livePath).Length -eq 1061 -and
  $pair[$runtimeConfig] -ceq '94fb787e97e7c80870dc499ac53aefdd9d4e2aec2c31f632ed23c1ece3e18216') '运行配置漂移'
 return $pair
}
function ChainIdentity([string]$path,[string]$next) {
 if($next){
  if(!$junctions.ContainsKey($path)){ $junctions[$path]=[MigrationPin]::OpenHop($path) }
  return [MigrationPin]::Confirm($junctions[$path],$path,$next)
 }
 return [MigrationPin]::Confirm($held[$path],$path,'')
}
function ConfirmOldChain {
 $roots=@(foreach($id in $chain){ ChildPath $old ".service/releases/$id" })
 Require ($roots.Count -eq 43 -and $roots[0] -ceq $source -and $roots[-1] -ceq $origin) '旧链端点错误'
 $pins=@{}
 $seen=@{}
 # Check all physical parents before opening any mount point. Never resolve the link path.
 $parents=[Collections.Generic.List[string]]::new()
 for($p=[IO.Path]::GetDirectoryName($source);$p;$p=[IO.Path]::GetDirectoryName($p)){ $parents.Insert(0,$p) }
 foreach($p in @($parents.ToArray())+$roots){
  Plain $p $true
  $pins[$p]=ChainIdentity $p ''
  Require (!$seen.ContainsKey($pins[$p])) '旧链祖先身份重复'
  $seen[$pins[$p]]=$true
 }
 foreach($name in $evidence){
  for($index=0;$index -lt $roots.Count;$index++){
   $path=ChildPath $roots[$index] $name
   $next=''
   if($index -lt 42){ $next=ChildPath $roots[$index+1] $name }
   else { Plain $path $true }
   $identity=ChainIdentity $path $next
   Require ($identity -and !$seen.ContainsKey($identity)) '旧链身份重复'
   $seen[$identity]=$true
   $pins[$path]="$identity|$next"
  }
 }
 $digest=Fingerprint $pins
 if($chainSeal.Count){ Require ($chainSeal.digest -ceq $digest) '旧链拓扑或身份漂移' }
 else { $chainSeal.digest=$digest }
 return $digest
}
function Inventory($base,$runtime,$storage) {
 Boundary $base $runtime
 $map=ConfigPair $base $runtime
 foreach($n in $states){
  ExactLink (ChildPath $runtime "$n") (ChildPath $base "$n") SymbolicLink
  $map[$n]=RawHash (ChildPath $base "$n")
 }
 $map[$marker]=RawHash (ChildPath $base $marker)
 if(Exists (ChildPath $base "$archive")){ $map[$archive]=RawHash (ChildPath $base "$archive") }
 ExactLink (ChildPath $runtime ".service/$diag") (ChildPath $base ".service/$diag") SymbolicLink
 $map[".service/$diag"]=RawHash (ChildPath $base ".service/$diag")
 if($base -ceq $old){
  Require ($runtime -ceq $source -and $storage -ceq $origin) '旧证据位置错误'
  $null=ConfirmOldChain
 }
 foreach($n in $evidence){
  if($base -cne $old){ ExactLink (ChildPath $runtime "$n") (ChildPath $storage "$n") Junction }
  Walk (ChildPath $storage "$n") $n $map
 }
 if($base -ceq $old){ $null=ConfirmOldChain }
 CheckState $base
 return $map
}
function Command($runtime,$user) {
 Require ($user -cmatch '^[A-Za-z0-9_.-]+\\[^"\\/\x00-\x1f]+$') '交互用户格式异常'
 '"{0}\.service\{1}" --service --repository-root "{0}" --project-root "C:\workspace\hospital-backend" --user "{2}" --bind-address "192.168.20.218" --port 8787' -f $runtime,$hostFile,$user
}
function ParseCommand($line) {
 Require ($line -cmatch ' --user ("([^"]+)"|([^ "]+)) ') '缺少用户'
 $user=$Matches[1].Trim('"')
 foreach($dir in @($source,$current,$rescue)){
  $canonical=Command $dir $user
  $parts=[regex]::Matches($line,'(?:^| +)(?:"([^"\r\n]+)"|([^ "\r\n]+))(?= |$)')
  $tokens=@(foreach($part in $parts){ $part.Value.Trim().Trim('"') })
  $want=@(foreach($part in [regex]::Matches($canonical,'"[^"]+"|[^ "]+')){ $part.Value.Trim('"') })
  if(($parts.Value -join '') -ceq $line -and ($tokens -join [char]0) -ceq ($want -join [char]0)){ return @{root=$dir;user=$user} }
 }
 throw 'SCM 路径或参数漂移'
}
function ServiceInfo {
 $s=Get-CimInstance Win32_Service -Filter "Name='RHospitalReleaseConsole'"
 Require ($s.StartName -ceq 'LocalSystem' -and $s.ServiceType -eq 'Own Process' -and $s.State -in 'Running','Stopped') 'SCM 身份或状态异常'
 $c=ParseCommand $s.PathName
 $sid=[Security.Principal.NTAccount]::new($c.user).Translate([Security.Principal.SecurityIdentifier]).Value
 Require ($sid -cmatch '^S-1-5-21-[0-9]+-[0-9]+-[0-9]+-[0-9]+$' -and (!$UserSid -or $UserSid -ceq $sid)) '用户 SID 漂移'
 if($s.State -eq 'Running'){
  $proc=Get-CimInstance Win32_Process -Filter "ProcessId=$($s.ProcessId)"
  Require ($proc.ExecutablePath -ieq "$($c.root)\.service\$hostFile" -and
    (Invoke-CimMethod -InputObject $proc -MethodName GetOwnerSid).Sid -eq 'S-1-5-18') '宿主进程不符'
 }
 @{root=$c.root;user=$c.user;sid=$sid;running=($s.State -eq 'Running');id=$s.ProcessId;line=$s.PathName}
}
function Health($s,$blocked) {
 $listeners=@(Get-NetTCPConnection -State Listen | Where-Object LocalPort -eq 8787)
 Require ($listeners.Count -eq 1 -and $listeners[0].LocalAddress -eq '192.168.20.218') '端口归属异常'
 $node=Get-CimInstance Win32_Process -Filter "ProcessId=$($listeners[0].OwningProcess)"
 $runner=Get-CimInstance Win32_Process -Filter "ProcessId=$($node.ParentProcessId)"
 Require ($node.Name -eq 'node.exe' -and $runner.Name -eq 'powershell.exe' -and $runner.ParentProcessId -eq $s.id -and
  (Invoke-CimMethod -InputObject $node -MethodName GetOwnerSid).Sid -ceq $s.sid -and
  (Invoke-CimMethod -InputObject $runner -MethodName GetOwnerSid).Sid -ceq $s.sid) '监听进程链异常'
 $url='http://192.168.20.218:8787/api'
 $v=Invoke-RestMethod "$url/version" -NoProxy -MaximumRedirection 0 -TimeoutSec 5
 $a=Invoke-RestMethod "$url/jobs/active" -NoProxy -MaximumRedirection 0 -TimeoutSec 5
 $commit=if($s.root -eq $current){$target}else{$previous}
 $expected=if($blocked){'UNCOMMITTED_CHANGES'}else{'UP_TO_DATE'}
 Require ($v.runtime.processId -eq $node.ProcessId -and $v.runtime.commit -ceq $commit -and
  $v.repository.commit -ceq $commit -and $v.runtime.contentHash -cmatch '^[a-f0-9]{64}$' -and
  $v.runtime.contentHash -ceq $v.repository.contentHash -and !$v.runtime.dirty -and
  $v.status -ceq $expected -and $v.publisherUpdateProtocol -eq 1 -and
  $a.busy -is [bool] -and !$a.busy -and $null -eq $a.job) '版本、屏障或空闲检查失败'
}
function BackupIdentity {
 $file=ChildPath $old ".service/$backupName"
 if(Exists $file){ return RawHash $file }
 return 'absent'
}
function OldIdentity($map,$user,$sid) {
 Plain "$old\.git\HEAD"
 Require ([IO.File]::ReadAllText("$old\.git\HEAD").Trim() -ceq 'ref: refs/heads/master') '旧分支异常'
 $ref="$old\.git\refs\heads\master"
 if(Exists $ref){ Plain $ref; $commit=[IO.File]::ReadAllText($ref).Trim() }
 else {
  Plain "$old\.git\packed-refs"
  $lines=@([IO.File]::ReadAllLines("$old\.git\packed-refs") -cmatch '^[a-f0-9]{40} refs/heads/master$')
  Require ($lines.Count -eq 1) '旧 master 不唯一'
  $commit=$lines[0].Split(' ')[0]
 }
 Require ($commit -cmatch '^265664d[0-9a-f]{33}$') '旧 master 漂移'
 Plain "$source\.git"
 $pointer=[IO.File]::ReadAllText("$source\.git").Trim().Replace('/','\')
 Require ($pointer -ieq "gitdir: $old\.git\worktrees\5362f22c34a8") '旧工作树指针异常'
 Plain "$old\.git\worktrees\5362f22c34a8\HEAD"
 Require ([IO.File]::ReadAllText("$old\.git\worktrees\5362f22c34a8\HEAD").Trim() -ceq $previous) '旧运行提交漂移'
 foreach($n in @('node_modules','package-lock.json','.env')){
  Require (!(Exists "$source\$n")) "未知运行依赖 $n"
 }
 $facts=@{state=(Fingerprint $map);master=$commit;sid=$sid;command=(Command $source $user);host=(RawHash "$source\.service\$hostFile")}
 foreach($n in @('scripts','src','service','public')){ Walk "$source\$n" $n $facts }
 foreach($n in @('server.js','package.json')){ $facts[$n]=RawHash "$source\$n" }
 $facts[".service/$backupName"]=BackupIdentity
 $facts.evidenceChain=ConfirmOldChain
 $script:capturedFacts=$facts
 Fingerprint $facts
}
function Owner($base,$runtime,$token,$mode) {
 Require ($token -cmatch '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$') '锁标识错误'
 $lock=(ChildPath $base ".service/publisher-operation.lock")
 $file=(ChildPath $lock "owner.json")
 $guard=(ChildPath $runtime "publisher-update-$token.guard")
 Plain (ChildPath $base ".service") $true
 Plain $runtime $true
 if($mode -eq 'create'){
  $null=New-Item -ItemType Directory -Path $lock
  Plain $lock $true
  WriteRecord $file @{schema=1;token=$token;kind='update';pid=$PID}
  $f=[IO.File]::Open($guard,'CreateNew','Write','None')
  try { $f.Write([Text.Encoding]::ASCII.GetBytes($token)) } finally { $f.Dispose() }
 }
 Plain $file
 $o=ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($file))
 Require ($o.token -ceq $token -and $o.schema -eq 1 -and $o.kind -ceq 'update' -and $o.pid -gt 0) '原生锁归属变化'
 $guards=@([IO.Directory]::GetFileSystemEntries($runtime,'publisher-update-*.guard'))
 if($mode -in 'locked','release'){
  Require (!$guards.Count) '意外屏障'
 }else{
  Plain $guard
  Require ($guards.Count -eq 1 -and [IO.File]::ReadAllText($guard) -ceq $token) '屏障归属变化'
  if($mode -in 'remove','cancel'){ Unpin $guard; [IO.File]::Delete($guard) }
 }
 if($mode -in 'release','cancel'){
  Unpin $file; Unpin $lock
  [IO.File]::Delete($file)
  [IO.Directory]::Delete($lock)
 }
}
function Unpin($p) {
 if($held[$p]){ $held[$p].Dispose() }
 $held.Remove($p)
}
function NoLock($base,$runtime) {
 Require (!(Exists (ChildPath $base ".service/publisher-operation.lock")) -and
  ![IO.Directory]::GetFileSystemEntries($runtime,'publisher-update-*.guard').Length) '已有操作锁或屏障'
}
function RoleMask($role) {
 switch($role){ 'lockParent'{4} 'data'{0x10116} 'log'{0x116} default{0} }
}
function Protected($p,[string]$role='read') {
 $acl=Get-Acl -LiteralPath $p
 $ownerSid=$acl.GetOwner([Security.Principal.SecurityIdentifier]).Value
 $rules=$acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])
 CheckRules $p $role $ownerSid $rules
}
function CheckRules($p,$role,$ownerSid,$rules) {
 Require ($ownerSid -in $admins -or ($role -eq 'data' -and $ownerSid -eq $UserSid)) "所有者异常 $p"
 $permitted=$false
 $creator=$false
 $readable=$false
 foreach($r in $rules){
  if($r.AccessControlType -ne 'Allow'){ Require ($role -eq 'ancestor') '保护根存在拒绝规则'; continue }
  $id=$r.IdentityReference.Value
  if($id -in $admins){continue}
  $mask=[int]$r.FileSystemRights
  if($role -eq 'ancestor'){
   if($r.PropagationFlags -band 2){continue}
   $forbidden=if($p -ceq 'C:\' -and $id -eq 'S-1-5-11'){0xd0152}else{0xd0156}
   Require (!($mask -band $forbidden)) "祖先可被替换 $p"
   continue
  }
  if($id -eq 'S-1-3-0'){
   Require ($r.PropagationFlags -eq 2 -and [int]$r.InheritanceFlags -eq 3 -and
     $mask -in 0x301bf,0x1301bf) "Creator Owner 规则异常 $p"
   $creator=$true
   continue
  }
  $allowed=0
  if($id -eq $UserSid){
   if(($mask -band 0x20089) -eq 0x20089 -and !($r.PropagationFlags -band 2)){ $readable=$true }
   $allowed=RoleMask $role
   if($role -eq 'lockParent' -and ($mask -band 4)){
    Require (!$r.InheritanceFlags -and !$r.PropagationFlags) '锁目录创建权限不得下传'
   }
   if($allowed -and ($mask -band $allowed) -eq $allowed){ $permitted=$true }
  }
  Require (!(($mask -band 0xd0156) -band (-bnot $allowed))) "权限过宽 $p"
  if($role -ne 'ancestor'){ Require ($id -eq $UserSid) "意外读取权限 $p" }
 }
 if($role -ne 'ancestor'){ Require $readable "运行用户缺少读取权限 $p" }
 if($role -eq 'lockParent'){ Require $creator '缺少锁目录 Creator Owner' }
 if($role -in 'lockParent','data','log'){ Require $permitted "运行用户权限不足 $p" }
}
function Grant($p,$who,$rights,$inherit='None',$propagate='None') {
 $acl=Get-Acl -LiteralPath $p
 $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
  [Security.Principal.SecurityIdentifier]::new($who),$rights,$inherit,$propagate,'Allow'))
 Set-Acl -LiteralPath $p -AclObject $acl
}
function InitRoot {
 Require (!(Exists $new)) '目标目录已存在'
 $null=New-Item -ItemType Directory -Path $new
 Plain $new $true
 $acl=Get-Acl -LiteralPath $new
 $acl.SetAccessRuleProtection($true,$false)
 $acl.SetOwner([Security.Principal.SecurityIdentifier]::new('S-1-5-32-544'))
 foreach($id in @('S-1-5-18','S-1-5-32-544',$UserSid)){
  $rights=if($id -eq $UserSid){'ReadAndExecute'}else{'FullControl'}
  $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
   [Security.Principal.SecurityIdentifier]::new($id),$rights,'ContainerInherit,ObjectInherit','None','Allow'))
 }
 Set-Acl -LiteralPath $new -AclObject $acl
 Protected $new
}
function CheckLauncherPair($pair) {
 Require ($pair.Count -eq 2 -and $pair[0].path -ceq 'C:\Program Files\Git\cmd\git.exe' -and
  $pair[1].path -ceq 'C:\Program Files\Git\cmd\git-lfs.exe') 'Git 启动器名称不匹配'
 foreach($item in $pair){
  Require ($item.key -cmatch '^[0-9a-f]{16}:000000000000000000040000000761f4:[0-9a-f]{16}:C954FCC8E65A38450895CA65D308ECAEE63F044D16494B5385FAA5E036A3FACB$' -and
   $item.key -ceq $pair[0].key -and $item.version -ceq '2.50.1.windows.1' -and
   $item.status -ceq 'Valid' -and $item.signer -ceq '3EB14A3AEF84B7153E139397F0A49E2FAC662B0E') 'Git 启动器版本、签名或文件身份不匹配'
 }
}
function ConfirmGit([switch]$Full) {
 foreach($dir in @('C:\','C:\Program Files','C:\Program Files\Git','C:\Program Files\Git\cmd')){
  Plain $dir $true
  Protected $dir ancestor
  $null=[MigrationPin]::Confirm($held[$dir],$dir,'')
 }
 $paths=@($git,'C:\Program Files\Git\cmd\git-lfs.exe')
 foreach($path in $paths){
  if(!$launchers.ContainsKey($path)){ $launchers[$path]=[MigrationPin]::OpenLauncher($path) }
 }
 # Two distinct long names, each opened without following links, sharing the same
 # NTFS identity with exactly two names. A short-name alias cannot stand in for either.
 $names=[IO.Directory]::GetFiles('C:\Program Files\Git\cmd')
 $pair=foreach($path in $paths){
  Require ($names -ccontains $path) 'Git 启动器名称漂移'
  $key=[MigrationPin]::ConfirmLauncher($launchers[$path],$path)
  Protected $path ancestor
  if($Full){
   $sig=Microsoft.PowerShell.Security\Get-AuthenticodeSignature -LiteralPath $path
   $record=@{path=$path;key=$key;status=[string]$sig.Status;signer=$sig.SignerCertificate.Thumbprint
    version=[Diagnostics.FileVersionInfo]::GetVersionInfo($path).FileVersion}
   Require ([MigrationPin]::ConfirmLauncher($launchers[$path],$path) -ceq $key) 'Git 签名读取期间文件漂移'
   $launcherProof[$path]=$record
  }
  Require ($launcherProof[$path].key -ceq $key) 'Git 启动器已替换'
  $launcherProof[$path]
 }
 CheckLauncherPair $pair
}
function GitAt($dir,[string[]]$arguments) {
 Require ($dir -cin $new,$current,$rescue) '禁止在共享根调用 Git'
 ConfirmGit
 $out=& $git -c core.hooksPath=NUL -c core.fsmonitor=false -C $dir @arguments
 $gitExit=$LASTEXITCODE
 ConfirmGit
 Require ($gitExit -eq 0) '可信 Git 失败'
 $out
}
function AssertCleanTree($dir,$commit) {
 $tree=if($commit -eq $target){'a056971a59f6dfd689f296378fc5e19c2e8ee58c'}else{'c26901451b27173d90bd8f6857016e93ad22c717'}
 $branch=if($dir -eq $new){'master'}else{'HEAD'}
 Require ((GitAt $dir @('rev-parse','HEAD')) -ceq $commit -and
  (GitAt $dir @('rev-parse','HEAD^{tree}')) -ceq $tree -and
  (GitAt $dir @('rev-parse','--abbrev-ref','HEAD')) -ceq $branch -and
  (GitAt $dir @('rev-parse','--path-format=absolute','--git-common-dir')).Replace('/','\') -ieq "$new\.git" -and
  !(GitAt $dir @('status','--porcelain','--untracked-files=all'))) '候选或分离工作树漂移'
}
function CopyChecked($inputPath,$dest,$expected) {
  Require ((RawHash $inputPath) -ceq $expected) '复制源漂移'
  $inputFile=[IO.File]::OpenRead($inputPath)
  try {
   $outputFile=[IO.File]::Open($dest,'CreateNew','Write','None')
   try { $inputFile.CopyTo($outputFile); $outputFile.Flush($true) } finally { $outputFile.Dispose() }
  } finally { $inputFile.Dispose() }
  Require ((RawHash $dest) -ceq $expected) "复制字节不一致 $dest"
}
function CopyInventory($map) {
 # Validate the entire namespace before creating any destination. Ordinal order
 # puts every exact parent prefix first, independently of hashtable enumeration.
 $keys=[string[]]@($map.Keys)
 [Array]::Sort($keys,[StringComparer]::Ordinal)
 $seen=[Collections.Generic.Dictionary[string,string]]::new([StringComparer]::OrdinalIgnoreCase)
 $store=ChildPath $new '.service/evidence'
 Plain $store $true
 Require (![IO.Directory]::GetFileSystemEntries($store).Length) '目标证据目录非空'
 $unique=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
 foreach($key in $keys){ Require ($unique.Add($key)) "复制路径碰撞 $key" }
 $plan=foreach($key in $keys){
  $seen.Add($key,$key)
  $parts=$key.Split('/')
  foreach($part in $parts){
   Require ($part -and $part -notmatch '[<>:"\\|?*\x00-\x1f]|[. ]$|^(CON|NUL|AUX|PRN|COM[0-9¹²³]|LPT[0-9¹²³])(\.|$)') "非法复制路径 $key"
  }
  $kind=$map[$key]
  $directory=$kind -ceq 'directory'
  $proof=$parts[0] -cin $evidence
  if($proof){
   if($parts.Length -eq 1){ Require $directory '证据根必须为目录' }
   else {
    $parent=$key.Substring(0,$key.LastIndexOf('/'))
    Require ($seen.ContainsKey($parent) -and $seen[$parent] -ceq $parent -and $map[$parent] -ceq 'directory') '复制父目录缺失或碰撞'
   }
  }else{
   Require (!$directory -and ($key -cin $states -or $key -cin $marker,$archive,$config,$runtimeConfig,".service/$diag")) "未知复制项 $key"
  }
  Require ($directory -or $kind -cmatch '\A[0-9a-f]{64}\z') '复制摘要格式错误'
  if($key -cin $config,$runtimeConfig){ continue }
  $from=if($proof){$origin}else{$old}
  $to=if($proof){$store}else{$new}
  $dest=ChildPath $to $key
  $src=ChildPath $from $key
  Require ([IO.Path]::GetRelativePath($to,$dest).Replace('\','/') -ceq $key -and
   [IO.Path]::GetRelativePath($from,$src).Replace('\','/') -ceq $key) '复制路径越界'
  if(!$proof){ Require (!(Exists $dest)) '状态目标已存在' }
  if($directory){ Plain $src $true }else{ Require ((RawHash $src) -ceq $kind) '复制源漂移' }
  @{source=$src;dest=$dest;hash=$kind;folder=$directory}
 }
 foreach($required in $states+@($config,$runtimeConfig,$marker,".service/$diag")+$evidence){
  Require ($seen.ContainsKey($required)) "缺少复制项 $required"
 }
 foreach($item in $plan){
  Require (!(Exists $item.dest)) '禁止覆盖或合并复制目标'
  if($item.folder){
   # Create exactly one level. A missing ancestor must fail.
   if($IsWindows){ [MigrationPin]::CreateOne($item.dest) }
   else { $null=New-Item -ItemType Directory -Path $item.dest }
   Plain $item.dest $true
  }else{ CopyChecked $item.source $item.dest $item.hash }
 }
}
function Install($map) {
 InitRoot
 $url='https://github.com/sunshaoxuan/rhospital-release-publisher.git'
 $null=GitAt $new @('-c','credential.helper=manager','clone','--no-local','--no-checkout','--branch','master','--no-tags','--template=',$url,'.')
 # Shared default for detached releases, including future updates. Only master uses LF.
 $null=GitAt $new @('config','--local','core.autocrlf','true')
 $null=GitAt $new @('-c','core.autocrlf=false','checkout','-B','master',$target)
 AssertCleanTree $new $target
 $null=GitAt $new @('config','core.hooksPath','.githooks')
 $null=GitAt $new @('merge-base','--is-ancestor',$previous,$target)
 $null=GitAt $new @('merge-base','--is-ancestor',$target,'refs/remotes/origin/master')
 $null=[IO.Directory]::CreateDirectory("$new\.git\info")
 $null=New-Item -ItemType Directory -Path "$new\.service"
 $null=New-Item -ItemType Directory -Path "$new\.service\evidence"
 [IO.File]::AppendAllLines("$new\.git\info\exclude",[string[]]@("/$marker","/$archive"))
 $bins=@{}
 foreach($rt in @($current,$rescue)){
  $commit=if($rt -eq $current){$target}else{$previous}
  $null=GitAt $new @('worktree','add','--detach',$rt,$commit)
  AssertCleanTree $rt $commit
  $null=ConfigPair $new $rt
  & "$rt\scripts\build-windows-service.ps1" -RepositoryRoot $rt | Out-Host
  $bins[$rt]=RawHash "$rt\.service\$hostFile"
  [IO.File]::WriteAllBytes("$rt\.service\release-console.log",[byte[]]@())
  Grant "$rt\.service\release-console.log" $UserSid 'Write'
 }
 $null=ConfirmOldChain
 CopyInventory $map
 $null=ConfirmOldChain
 foreach($n in $states[0..1]){ Grant "$new\$n" $UserSid 'Write' }
 foreach($n in $evidence){ Grant "$new\.service\evidence\$n" $UserSid Modify 'ContainerInherit,ObjectInherit' }
 foreach($rt in @($current,$rescue)){
  foreach($n in $states){ $null=New-Item -ItemType SymbolicLink -Path "$rt\$n" -Target "$new\$n" }
  $null=New-Item -ItemType SymbolicLink -Path "$rt\.service\$diag" -Target "$new\.service\$diag"
  foreach($n in $evidence){ $null=New-Item -ItemType Junction -Path "$rt\$n" -Target "$new\.service\evidence\$n" }
 }
 Grant "$new\.service" 'S-1-3-0' Modify 'ContainerInherit,ObjectInherit' 'InheritOnly'
 Grant "$new\.service" $UserSid CreateDirectories
 return $bins
}
function AuditTree($dir) {
 Plain $dir $true
 foreach($p in [IO.Directory]::EnumerateFileSystemEntries($dir)){
  $leaf=[IO.Path]::GetFileName($p)
  if(($dir -cin $current,$rescue -and ($leaf -cin $states -or $leaf -cin $evidence)) -or
     ($dir -cin "$current\.service","$rescue\.service" -and $leaf -ceq $diag)){ continue }
  $role='read'
  if($p -ceq "$new\.service"){ $role='lockParent' }
  if(($dir -ceq $new -and $leaf -cin $states[0..1]) -or
     ($dir -cin "$current\.service","$rescue\.service" -and $leaf -ceq 'release-console.log')){ $role='log' }
  if($p.StartsWith("$new\.service\evidence\",[StringComparison]::Ordinal)){ $role='data' }
  $folder=[IO.Directory]::Exists($p)
  Plain $p $folder
  Protected $p $role
  if($folder){ AuditTree $p }
 }
}
function AssertSnapshot($j) {
 Protected $new
 AuditTree $new
 foreach($rt in @($current,$rescue)){
  $map=Inventory $new $rt "$new\.service\evidence"
  Require ((Fingerprint $map) -ceq $j.state -and (RawHash "$rt\.service\$hostFile") -ceq $j.bins[$rt]) '新状态或宿主已变化，禁止回退'
 }
 $oldMap=Inventory $old $source $origin
 Require ((OldIdentity $oldMap $j.user $UserSid) -ceq $Approved) '旧基线漂移'
}
function GuardedClean {
 AssertCleanTree $new $target
 AssertCleanTree $current $target
 AssertCleanTree $rescue $previous
 ConfirmGit -Full
}
function WriteRecord($file,$value) {
 $f=[IO.File]::Open($file,'CreateNew','Write','None')
 try {
  $f.Write([Text.Encoding]::UTF8.GetBytes(($value|ConvertTo-Json -Depth 6 -Compress)))
  $f.Flush($true)
 } finally { $f.Dispose() }
}
function StageFor($action,$running,$root,$sealed,$started,$back) {
 Require (!$sealed) '已开放写入，禁止再切换或回退'
 switch($action){
  'Switch' { Require (!$back -and $running -and $root -ceq $source) '只能由原服务首次切换'; $current }
  'Rollback' { Require ($started -and (!$running -or $root -ceq $current)) '回退要求已进入切换且旧宿主已停'; $rescue }
  'Verify' {
   $want=if($back){$rescue}else{$current}
   Require ($started -and $running -and $root -ceq $want) '服务未按记录启动'
   $want
  }
 }
}
function SetCommand($cmd) {
 & 'C:\Windows\System32\sc.exe' config $service binPath= $cmd | Out-Null
 Require ($LASTEXITCODE -eq 0) 'SCM 配置失败'
}
function Transition($j,$s) {
 $started=Exists "$journal.started"
 $back=Exists "$journal.rollback"
 $dest=StageFor $Action $s.running $s.root (Exists "$journal.sealed") $started $back
 Require ($s.user -ceq $j.user) '用户变化'
 Owner $old $source $j.oldToken check
 AssertSnapshot $j
 if(Exists (ChildPath $current "publisher-update-$($j.token).guard")){
  Require (!$started -or !$s.running -or $s.root -ceq $source) '候选屏障状态异常'
  Owner $new $current $j.token check
 }else{
  Require $started '缺少候选屏障'
  Owner $new $current $j.token locked
 }
 if($Action -eq 'Verify'){
  GuardedClean
  Health $s $false
  AssertSnapshot $j
  $again=ServiceInfo
  Require ($again.id -eq $s.id -and $again.line -ceq $s.line) '验证期间服务变化'
  Owner $old $source $j.oldToken check
  WriteRecord "$journal.sealed" @{root=$dest;state=$j.state;time=[datetime]::UtcNow}
  Owner $new $current $j.token release
  return 'VERIFIED'
 }
 if($s.running){
  if($s.root -eq $source){
   Require ($s.id -eq $j.pid -and $s.line -ceq $j.line) '旧宿主已变更'
   Health $s $true
  }else{
   if(@(Get-NetTCPConnection -State Listen | Where-Object LocalPort -eq 8787).Count){ Health $s $false }
  }
 }
 if(!$started){ WriteRecord "$journal.started" @{pid=$s.id} }
 if($Action -eq 'Rollback' -and !$back){ WriteRecord "$journal.rollback" @{root=$dest} }
 $again=ServiceInfo
 Require ($again.id -eq $s.id -and $again.line -ceq $s.line -and $again.running -eq $s.running) 'SCM 并发变化'
 if($s.running){ Stop-Service -Name $service -ErrorAction Stop }
 $off=ServiceInfo
 Require (!$off.running -and $off.line -ceq $s.line -and
  !@(Get-NetTCPConnection -State Listen | Where-Object LocalPort -eq 8787).Count) '停机不完整'
 Owner $old $source $j.oldToken check
 if(Exists (ChildPath $current "publisher-update-$($j.token).guard")){ Owner $new $current $j.token remove }
 Owner $new $current $j.token locked
 AssertSnapshot $j
 GuardedClean
 $cmd=Command $dest $j.user
 SetCommand $cmd
 $off=ServiceInfo
 Require (!$off.running -and $off.line -ceq $cmd) 'SCM 回读不符'
 Start-Service -Name $service
 $live=ServiceInfo
 Require ($live.running -and $live.line -ceq $cmd) '启动身份不符'
 'STARTED_LOCKED'
}
function FailureShape($rows) {
 # Fingerprints of ordinal path=raw SHA256 (or directory) from the frozen
 # LF master checkout and the two CRLF worktrees. Git is never run here.
 $sets=@(@{},@{},@{})
 $metadata=@{}
 $special=@{}
 $pack=@{}
 foreach($key in $rows.Keys){
  $kind=$rows[$key].hash
  if($key -ceq '.git' -or $key.StartsWith('.git/',[StringComparison]::Ordinal)){
   $name=$key
   if($key -cmatch '^\.git/objects/pack/pack-([0-9a-f]{40})\.(idx|rev|pack)$'){
    $pack[$Matches[1]]=1
    $name=$key.Replace($Matches[1],'ID')
   }
   $metadata[$name]=if($kind -ceq 'directory'){'D'}else{'F'}
  }elseif($key -cmatch '^\.service/releases/(896575e3cd72|5362f22c34a8)/(.+)$'){
   $id=$Matches[1]
   $tail=$Matches[2]
   if($tail -ceq '.git' -or $tail -ceq '.service' -or $tail.StartsWith('.service/',[StringComparison]::Ordinal)){
    $special[$key]=$kind
   }else{
    $index=if($id -ceq '896575e3cd72'){1}else{2}
    $sets[$index][$tail]=$kind
   }
  }elseif($key -ceq '.service' -or $key.StartsWith('.service/',[StringComparison]::Ordinal)){
   $special[$key]=$kind
  }else{ $sets[0][$key]=$kind }
 }
 Require ($special.Count -eq 13) '失败目录出现额外状态或阶段'
 foreach($dir in @('.service','.service/evidence','.service/releases')){
  Require ($special[$dir] -ceq 'directory') '缺少空证据结构'
 }
 foreach($id in @('896575e3cd72','5362f22c34a8')){
  $dir=".service/releases/$id"
  Require ($special[$dir] -ceq 'directory' -and $special["$dir/.service"] -ceq 'directory' -and
    $special["$dir/.git"] -cmatch '^[0-9a-f]{64}$' -and
    $special["$dir/.service/release-console.log"] -ceq (Digest ([byte[]]@())) -and
    $rows["$dir/.service/$hostFile"].size -eq 17920) '宿主、指针或日志不符合本次失败形态'
 }
 Require ($rows.Count -eq 1739 -and $pack.Count -eq 1 -and $metadata.Count -eq 47 -and
  (Fingerprint $metadata) -ceq 'd8a9fdd1456ba4595d6923ca473cf116d116e17a749314f390ad64ccb25e8937') '失败 Git 元数据布局异常'
 $expected=@('84c520decbd6ddbc5ff6ea15ce89ffb55e1a6a2e32387dfca815eae5ece818a4',
  '3c25f3a61f81c930dc8adfe251e6d993281ca134002e4b0503eada23167576d6',
  '6a2daf436c73d80887f5b2516c58a77304d4e55d3e6fde95df9dd8d7e0e3406e')
 for($i=0;$i -lt 3;$i++){
  Require ((Fingerprint $sets[$i]) -ceq $expected[$i]) "失败目录检出内容漂移 $i"
 }
}
function FailureRefs {
 $refs=@{'.git/HEAD'='ref: refs/heads/master';'.git/refs/heads/master'=$target}
 foreach($sha in @($target,$previous)){
  $id=$sha.Substring(0,12)
  $refs[".git/worktrees/$id/HEAD"]=$sha
  $refs[".git/worktrees/$id/commondir"]='../..'
  $refs[".git/worktrees/$id/gitdir"]="$new/.service/releases/$id/.git".Replace('\','/')
  $refs[".service/releases/$id/.git"]="gitdir: $new/.git/worktrees/$id".Replace('\','/')
 }
 foreach($key in $refs.Keys){
  $raw=[IO.File]::ReadAllText((ChildPath $new $key))
  Require ($raw.TrimEnd([char]13,[char]10).Replace('\','/') -ceq $refs[$key]) "失败工作树指针异常 $key"
 }
 $lines=[IO.File]::ReadAllLines((ChildPath $new '.git/info/exclude'))
 Require ($lines.Count -eq 2 -and $lines[0] -ceq "/$marker" -and $lines[1] -ceq "/$archive") '失败根排除项异常'
}
function FailureRow($p,$dir,$role) {
 # Only the two pre-created logs can be written by the runtime user. Exclude
 # writers during review until descendant handles must close for the rename.
 if($role -eq 'log' -and !$held.ContainsKey($p)){
  Plain ([IO.Path]::GetDirectoryName($p)) $true
  $held[$p]=[MigrationPin]::OpenEmptyLog($p)
 }
 Plain $p $dir
 $acl=Get-Acl -LiteralPath $p
 CheckRules $p $role ($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value) ($acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]))
 $item=Get-Item -LiteralPath $p -Force
 $row=[ordered]@{identity=[MigrationPin]::SnapshotId($held[$p],$dir)
  acl=$acl.GetSecurityDescriptorSddlForm([Security.AccessControl.AccessControlSections]'Owner,Group,Access')
  attributes=[int]$item.Attributes;size=0;hash='directory'}
 if(!$dir){
  $row.size=$item.Length
  $row.hash=RawHash $p
 }
 return $row
}
function FailureWalk($dir,$rows) {
 foreach($p in [IO.Directory]::EnumerateFileSystemEntries($dir)){
  $key=[IO.Path]::GetRelativePath($new,$p).Replace('\','/')
  Require (!$rows.ContainsKey($key) -and $rows.Count -lt 1739 -and $key -notmatch '(?i)(^|/)(\.release-|admin-.*8787|migration\.json|publisher-update-.*\.guard|publisher-operation\.lock)|\.lock$') "额外状态或碰撞 $key"
  $role=if($key -cmatch '^\.service/releases/(896575e3cd72|5362f22c34a8)/\.service/release-console\.log$'){'log'}else{'read'}
  $folder=([IO.File]::GetAttributes($p) -band 16) -ne 0
  $rows[$key]=FailureRow $p $folder $role
  if($folder){ FailureWalk $p $rows }
 }
}
function FailureIdle {
 $s=ServiceInfo
 Require ($s.running -and $s.root -ceq $source -and $s.id -eq 6204 -and $s.sid -ceq $UserSid) '本次旧宿主身份已变'
 $hosts=@(Get-CimInstance Win32_Process -Filter "Name LIKE 'RHospitalReleaseConsoleService%.exe'")
 $services=@(Get-CimInstance Win32_Service -Filter "PathName LIKE '%RHospitalReleaseConsoleService%' OR PathName LIKE '%RHospitalPublisher%'")
 Require ($hosts.Count -eq 1 -and $hosts[0].ProcessId -eq $s.id -and $services.Count -eq 1 -and $services[0].Name -ceq $service) '存在其他发布器宿主或服务'
 NoLock $old $source
 Boundary $old $source
 Health $s $false
 return $s
}
function FailureDigest($rows,$facts) {
 $hashes=@{}
 foreach($key in $rows.Keys){ $hashes[$key]=ConvertTo-Json -InputObject $rows[$key] -Compress }
 $hashes[':facts']=ConvertTo-Json -InputObject $facts -Depth 5 -Compress
 Fingerprint $hashes
}
function FailureList {
 $s=FailureIdle
 Require (!(Exists $sealedRoot)) '隔离目的已存在'
 $parent=[IO.Path]::GetDirectoryName($new)
 $facts=[ordered]@{protocol='publisher-failed-5da4273d/v1';source=$new;destination=$sealedRoot
  sid=$s.sid;pid=$s.id;command=$s.line
  drive=(FailureRow 'C:\' $true ancestor);parent=(FailureRow $parent $true ancestor)
  root=(FailureRow $new $true read)}
 $rows=@{}
 FailureWalk $new $rows
 FailureShape $rows
 FailureRefs
 $facts.oldIdentity=OldIdentity (Inventory $old $source $origin) $s.user $s.sid
 $again=FailureIdle
 Require ($again.line -ceq $s.line) '清点期间服务变化'
 return @{facts=$facts;files=$rows;count=$rows.Count;approval=(FailureDigest $rows $facts)}
}
function FailedInstall {
 $report=FailureList
 if($Action -eq 'ListFailed'){ return $report }
 Require ($Action -eq 'IsolateFailed' -and $FailureApproval -ceq $report.approval) '失败目录未独立核准'
 $again=FailureList
 Require ($again.approval -ceq $FailureApproval) '隔离前清单漂移'
 Require (!(Exists $sealedRoot)) '禁止覆盖隔离目录'
 MoveFailed $report
 return @{result='ISOLATED';destination=$sealedRoot;approval=$FailureApproval;identity=$report.facts.root.identity}
}
function MoveFailed($report) {
 # NTFS will not move a directory with non-delete-sharing descendants.
 # Only release handles below this exact root. Keep Program Files and the old installation pinned.
 foreach($p in @($held.Keys)){
  if($p.StartsWith($new+'\',[StringComparison]::OrdinalIgnoreCase) -and
     [IO.Path]::GetFileName($p) -cne 'release-console.log'){ Unpin $p }
 }
 $parent=[IO.Path]::GetDirectoryName($new)
 $null=[MigrationPin]::Confirm($held[$parent],$parent,'')
 $id=$report.facts.root.identity
 Require ([MigrationPin]::SnapshotId($held[$new],$true) -ceq $id) '失败根身份漂移'
 foreach($runtime in @($current,$rescue)){ Unpin "$runtime\.service\release-console.log" }
 Unpin $new
 [MigrationPin]::Isolate($new,$sealedRoot,$id,$held[$parent])

}
function Main {
 Require ($IsWindows -and [Environment]::Is64BitProcess) '须使用 Windows x64 PowerShell'
 $identity=[Security.Principal.WindowsIdentity]::GetCurrent()
 $elevated=[Security.Principal.WindowsPrincipal]::new($identity).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
 Require (!$FailureApproval -or $Action -eq 'IsolateFailed') '核准参数与动作不匹配'
 if($Action -eq 'GitCheck'){
  Require (!$elevated -and !$Approved -and !$UserSid) 'GitCheck 仅允许非提升、无迁移参数调用'
  ConfirmGit -Full
  ConfirmGit
  return @{action=$Action;result='PASS';launchers=@($launcherProof.Values)}
 }
 Require ($PSCommandPath -ceq 'C:\Program Files\RHospitalMigration\protected-migration.ps1') '须使用可信固定目录'
 $operator=$Action -in 'Fence','CancelFence'
 Require ($operator -ne $elevated) '请核对执行身份，工具不自行提权'
 if($operator){ Require ($identity.User.Value -ceq $UserSid) '须由指定非提升用户执行' }
 Require (!(Get-ChildItem Env: | Where-Object Name -match '^(GIT_|NODE_OPTIONS|NODE_PATH|RELEASE_PUBLISHER_)')) '拒绝继承覆盖变量'
 foreach($dir in @('C:\','C:\Program Files',$PSScriptRoot)){
  Plain $dir $true
  Protected $dir ancestor
 }
 Plain $PSCommandPath
 Protected $PSCommandPath ancestor
 if($Action -in 'ListFailed','IsolateFailed'){
  Require ($UserSid -and !$Approved -and ($Action -eq 'ListFailed' -or $FailureApproval)) '仅接受运行 SID 和独立失败目录核准'
  return FailedInstall
 }
 if($Action -ne 'Preflight'){ Require ($Approved -and $UserSid) '缺少独立核准摘要或 SID' }
 if($Action -in 'Preflight','Prepare'){
  Require (!(Exists $new)) '目标已存在'
  $s=ServiceInfo
  Require ($s.root -ceq $source -and $s.running) '非预期旧服务'
  NoLock $old $source
  Health $s $false
  $map=Inventory $old $source $origin
  $hash=OldIdentity $map $s.user $s.sid
  if($Action -eq 'Preflight'){
   return @{action=$Action;sid=$s.sid;fingerprint=$hash;state=(Fingerprint $map);files=$map;facts=$script:capturedFacts}
  }
  Require ($Approved -ceq $hash) '未核准旧快照'
 }
 if(!$operator){
  ConfirmGit -Full
  $env:GIT_CONFIG_NOSYSTEM='1'
  $env:GIT_CONFIG_GLOBAL='NUL'
  $env:GIT_TERMINAL_PROMPT='0'
  $env:GCM_INTERACTIVE='Never'
  $env:GIT_OPTIONAL_LOCKS='0'
  $env:PATH='C:\Windows\System32;C:\Windows;C:\Program Files\Git\cmd'
  $env:WINDIR='C:\Windows'
  $env:SystemRoot='C:\Windows'
 }
 if($Action -eq 'Prepare'){
  $bins=Install $map
  $j=@{user=$s.user;sid=$UserSid;pid=$s.id;line=$s.line;approved=$Approved;state=(Fingerprint $map)
   bins=$bins;token=[guid]::NewGuid().ToString();oldToken=[guid]::NewGuid().ToString()}
  AssertSnapshot $j
  GuardedClean
  Owner $new $current $j.token create
  WriteRecord $journal $j
  return 'PREPARED'
 }
 Plain $new $true
 Protected $new
 Plain $journal
 Protected $journal
 $j=ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($journal)) -AsHashtable
 Require ($j.approved -ceq $Approved -and $j.sid -ceq $UserSid) '准备记录不匹配'
 if($operator){
  Require (!(Exists "$journal.started") -and !(Exists "$journal.sealed")) '已切换，禁止解除旧屏障'
  Protected (ChildPath $new '.service') lockParent
  # Operator reads the migration journal, lock and guard only. Never open host logs for write.
  Owner $new $current $j.token check
  $s=Get-CimInstance Win32_Service -Filter "Name='RHospitalReleaseConsole'"
  Require ($s.State -eq 'Running' -and $s.PathName -ceq $j.line -and $s.ProcessId -eq $j.pid) '旧服务已变化'
  if($Action -eq 'CancelFence'){ Owner $old $source $j.oldToken cancel; return 'CANCELLED' }
  NoLock $old $source
  Owner $old $source $j.oldToken create
  return 'FENCED'
 }
 Transition $j (ServiceInfo)
}

# Keep each physical ancestor open without delete sharing. Never follow a reparse point.
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
public static class MigrationPin {
 [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
 static extern SafeFileHandle CreateFileW(string name,uint access,uint share,IntPtr sa,uint mode,uint flags,IntPtr template);
 [DllImport("kernel32.dll", SetLastError=true)]
 static extern bool GetFileInformationByHandle(SafeFileHandle h,out Info info);
 [StructLayout(LayoutKind.Sequential)]
 struct Info {
  public uint attrs,ct1,ct2,at1,at2,wt1,wt2,volume,hi,lo,links,idHi,idLo;
 }
 [DllImport("kernel32.dll", SetLastError=true)]
 static extern bool DeviceIoControl(SafeFileHandle h,uint code,IntPtr input,uint inputSize,
     [Out] byte[] output,uint capacity,out uint count,IntPtr overlapped);
 [StructLayout(LayoutKind.Sequential)]
 struct FileIdInfo { public ulong volume,low,high; }
 [DllImport("kernel32.dll", SetLastError=true)]
 static extern bool GetFileInformationByHandleEx(SafeFileHandle h,int kind,out FileIdInfo id,uint size);
 public static SafeFileHandle OpenLauncher(string path) {
  if(path!=@"C:\Program Files\Git\cmd\git.exe" && path!=@"C:\Program Files\Git\cmd\git-lfs.exe")
   throw new InvalidOperationException("Unexpected launcher path");
  // GENERIC_READ, FILE_SHARE_READ, OPEN_EXISTING, OPEN_REPARSE_POINT.
  var h=CreateFileW(path,0x80000000,1,IntPtr.Zero,3,0x00200000,IntPtr.Zero);
  if(!h.IsInvalid) return h;
  int error=Marshal.GetLastWin32Error();
  h.Dispose();
  throw new System.ComponentModel.Win32Exception(error,"Cannot pin "+path);
 }
 public static void CheckLauncherFields(uint attrs,uint links,ulong length,ulong high,ulong low,ulong index) {
  if((attrs & 0x410)!=0 || links!=2 || length!=46464 || high!=0 ||
     low!=0x00040000000761f4UL || low!=index)
   throw new InvalidOperationException("Unexpected Git launcher ID, type, link count or size");
 }
 static string LauncherIdentity(SafeFileHandle h) {
  Info i;
  FileIdInfo id;
  if(!GetFileInformationByHandle(h,out i) || !GetFileInformationByHandleEx(h,18,out id,24))
   throw new InvalidOperationException("Cannot inspect Git launcher");
  CheckLauncherFields(i.attrs,i.links,((ulong)i.hi<<32)|i.lo,id.high,id.low,((ulong)i.idHi<<32)|i.idLo);
  return id.volume.ToString("x16")+":"+id.high.ToString("x16")+id.low.ToString("x16")+
    ":"+i.ct2.ToString("x8")+i.ct1.ToString("x8");
 }
 public static string ConfirmLauncher(SafeFileHandle held,string path) {
  var key=LauncherIdentity(held);
  using(var fresh=OpenLauncher(path)){
   if(LauncherIdentity(fresh)!=key) throw new InvalidOperationException("Git name replaced");
   var data=new byte[46464];
   for(int n=0;n<data.Length;){
    int read=System.IO.RandomAccess.Read(held,data.AsSpan(n),n);
    if(read<=0) throw new InvalidOperationException("Git read incomplete");
    n+=read;
   }
   if(LauncherIdentity(held)!=key || LauncherIdentity(fresh)!=key)
    throw new InvalidOperationException("Git identity drift");
   return key+":"+Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(data));
  }
 }
 public static SafeFileHandle OpenHop(string path) {
  // OPEN_EXISTING, BACKUP_SEMANTICS | OPEN_REPARSE_POINT, no write/delete sharing.
  var h=CreateFileW(path,0x80,1,IntPtr.Zero,3,0x02200000,IntPtr.Zero);
  if(!h.IsInvalid) return h;
  h.Dispose();
  throw new InvalidOperationException("Cannot pin junction: "+path);
 }
 public static void Validate(byte[] raw,string next) {
  // Mount point data: eight bytes of offsets, exact substitute, two UTF-16 NULs.
  byte[] target=System.Text.Encoding.Unicode.GetBytes(@"\??\"+next);
  int n=target.Length;
  if(raw.Length!=20+n || BitConverter.ToUInt32(raw,0)!=0xa0000003 ||
     BitConverter.ToUInt16(raw,4)!=12+n || BitConverter.ToUInt16(raw,6)!=0 ||
     BitConverter.ToUInt16(raw,8)!=0 || BitConverter.ToUInt16(raw,10)!=n ||
     BitConverter.ToUInt16(raw,12)!=n+2 || BitConverter.ToUInt16(raw,14)!=0 ||
     BitConverter.ToUInt32(raw,16+n)!=0)
   throw new InvalidOperationException("Invalid junction layout");
  if(!System.MemoryExtensions.SequenceEqual<byte>(raw.AsSpan(16,n),target.AsSpan()))
   throw new InvalidOperationException("Unexpected junction target");
 }
 static string Identity(SafeFileHandle h,string next) {
  Info i;
  if(!GetFileInformationByHandle(h,out i) || (i.attrs & 0x410)!=(next.Length==0?0x10:0x410)
      || (i.idHi|i.idLo)==0) throw new InvalidOperationException("Unsafe chain identity");
  if(next.Length!=0){
   var raw=new byte[16384];
   uint count;
   if(!DeviceIoControl(h,0x900a8,IntPtr.Zero,0,raw,(uint)raw.Length,out count,IntPtr.Zero)
       || count>raw.Length) throw new InvalidOperationException("FSCTL_GET_REPARSE_POINT failed");
   Array.Resize(ref raw,(int)count);
   Validate(raw,next);
  }
  return i.volume.ToString("x8")+":"+i.idHi.ToString("x8")+i.idLo.ToString("x8")+
         ":"+i.ct2.ToString("x8")+i.ct1.ToString("x8");
 }
 public static string Confirm(SafeFileHandle pinned,string path,string next) {
  var original=Identity(pinned,next);
  using(var live=next.Length==0?Open(path,true):OpenHop(path)){
   if(Identity(live,next)!=original || Identity(pinned,next)!=original)
    throw new InvalidOperationException("Chain path replaced: "+path);
  }
  return original;
 }
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
 static extern bool CreateDirectoryW(string name,IntPtr security);
 public static void CreateOne(string path) {
  if(!CreateDirectoryW(path,IntPtr.Zero))
   throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error(),"Cannot create fresh evidence directory");
 }
 public static SafeFileHandle OpenEmptyLog(string path) {
  var h=CreateFileW(path,0x80000000,1,IntPtr.Zero,3,0x00200000,IntPtr.Zero);
  Info i;
  if(h.IsInvalid || !GetFileInformationByHandle(h,out i) || (i.attrs&0x410)!=0 ||
    i.links!=1 || i.hi!=0 || i.lo!=0){
   h.Dispose();
   throw new InvalidOperationException("Unexpected or busy failed-install log");
  }
  return h;
 }
 public static string SnapshotId(SafeFileHandle h,bool directory) {
  Info i;
  if(!GetFileInformationByHandle(h,out i) || (i.attrs & 0x410)!=(directory?16:0) ||
     (!directory && i.links!=1) || (i.idHi|i.idLo)==0)
   throw new InvalidOperationException("Failed tree identity invalid");
  return i.volume.ToString("x8")+":"+i.idHi.ToString("x8")+i.idLo.ToString("x8")+
    ":"+i.ct2.ToString("x8")+i.ct1.ToString("x8");
 }
 [DllImport("ntdll.dll")]
 static extern int NtSetInformationFile(SafeFileHandle h,out StatusBlock status,IntPtr data,uint length,int kind);
 [StructLayout(LayoutKind.Sequential)]
 struct StatusBlock { public IntPtr status,information; }
 public static void Isolate(string source,string dest,string approved,SafeFileHandle parent) {
  const string prefix=@"C:\Program Files\";
  const string leaf="RHospitalPublisher.failed-5da4273d";
  if(IntPtr.Size!=8 || source!=prefix+"RHospitalPublisher" || dest!=prefix+leaf ||
     !approved.StartsWith(SnapshotId(parent,true).Substring(0,9),StringComparison.Ordinal))
   throw new InvalidOperationException("Unexpected isolation boundary");
  // DELETE | FILE_READ_ATTRIBUTES, OPEN_EXISTING, no traversal or delete sharing.
  using(var anchor=CreateFileW(@"C:\Program Files",0xa4,3,IntPtr.Zero,3,0x02200000,IntPtr.Zero))
  using(var root=CreateFileW(source,0x10080,3,IntPtr.Zero,3,0x02200000,IntPtr.Zero)){
   if(anchor.IsInvalid || SnapshotId(anchor,true)!=SnapshotId(parent,true))
    throw new InvalidOperationException("Isolation parent changed");
   if(root.IsInvalid || SnapshotId(root,true)!=approved)
    throw new InvalidOperationException("Failed root changed before rename");
   // x64 FILE_RENAME_INFORMATION: ReplaceIfExists=false, pinned parent, single leaf.
   var name=System.Text.Encoding.Unicode.GetBytes(leaf);
   var bytes=new byte[20+name.Length];
   BitConverter.GetBytes(anchor.DangerousGetHandle().ToInt64()).CopyTo(bytes,8);
   BitConverter.GetBytes(name.Length).CopyTo(bytes,16);
   name.CopyTo(bytes,20);
   var data=Marshal.AllocHGlobal(bytes.Length);
   try {
    Marshal.Copy(bytes,0,data,bytes.Length);
    StatusBlock status;
    int rc=NtSetInformationFile(root,out status,data,(uint)bytes.Length,10);
    GC.KeepAlive(anchor);
    if(rc!=0) throw new InvalidOperationException("Isolation rename refused, NTSTATUS "+rc.ToString("x8"));
   } finally { Marshal.FreeHGlobal(data); }
  }
  using(var moved=Open(dest,true)){
   if(SnapshotId(moved,true)!=approved)
    throw new InvalidOperationException("Isolation identity not confirmed, inspect both locations");
  }
 }
 public static SafeFileHandle Open(string path,bool directory) {
  var h=CreateFileW(path,0x80,3,IntPtr.Zero,3,0x02200000,IntPtr.Zero);
  Info i;
  if(h.IsInvalid || !GetFileInformationByHandle(h,out i) || (i.attrs & 1024)!=0 ||
      ((i.attrs & 16)!=0)!=directory || (!directory && i.links!=1)){
   h.Dispose();
   throw new InvalidOperationException("Unsafe physical path: "+path);
  }
  return h;
 }
}
'@
$mutex=$null
$owns=$false
try {
 if($Action -ne 'GitCheck'){
  $mutex=[Threading.Mutex]::new($false,'Global\RHospitalPublisherProtectedMigrationV1')
  $owns=$mutex.WaitOne(0)
  Require $owns '另一个迁移阶段正在运行'
 }
 $result=Main
 $result | ConvertTo-Json -Depth 6
} finally {
 if($owns){ $mutex.ReleaseMutex() }
 if($mutex){ $mutex.Dispose() }
 foreach($h in $launchers.Values){ $h.Dispose() }
 foreach($h in $junctions.Values){ $h.Dispose() }
 foreach($h in $held.Values){ if($h){ $h.Dispose() } }
}
