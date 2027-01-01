#requires -Version 7.4
[CmdletBinding(PositionalBinding=$false)]
param(
 [ValidateSet('Check','Prepare','Switch','Rollback')][string]$Action='Check',
 [string]$ApprovalSha256,[string]$Token
)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$base='896575e3cd721b221a6f720a676b9f9d8a100b8e'
$root='C:\Program Files\RHospitalPublisher'
$svc="$root\.service"
$state="$svc\history"
$work="$svc\worktrees"
$history="$root\.release-history.json"
$binding="$svc\admin-v2-8787.json"
$execute="$svc\admin-execute-8787.json"
$lock="$svc\publisher-operation.lock"
$toolParent='C:\Program Files\RHospitalMigration'
$trusted="$toolParent\ProtectedRuntime"
$installer='S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464'
$admins='S-1-5-18','S-1-5-32-544'
$name='RHospitalReleaseConsole'
$old="$svc\releases\896575e3cd72"
$binary='.service\RHospitalReleaseConsoleService.build.exe'
$git='C:\Program Files\Git\cmd\git.exe'
$bundle="$trusted\publisher.bundle"
$approval="$trusted\upgrade.json"
$proof="$trusted\release-source.json"
$library="$trusted\protected-runtime.ps1"
$pin='11703e8461af65c1a5f67393943f91f2e7dc5e22438b0a33562201f3dafd6be5'
$states='.release-history.json','.release-jobs.json','.release-history-migrations.json'
$diag='semantic-diagnostics.clixml'
$evidence='.runtime-status','.supplemental-verifications'
$origin='https://github.com/sunshaoxuan/rhospital-release-publisher.git'

function ExactKeys($obj,$keys){
 Need ($obj -is [Collections.IDictionary] -and $obj.Count -eq $keys.Count) 'unexpected fields'
 foreach($key in $keys){Need ($key -cin $obj.psbase.Keys) "missing $key"}
}
function Scope($doc,$now){
 $hashes='host','oldContent','newContent','history','snapshot','bundle','source','git','gitConfig','tool'
 ExactKeys $doc (@('protocol','baseline','master','tree','sid','expires','repository','formal','rollback')+$hashes)
 foreach($k in 'protocol','repository','baseline','master','tree','sid','formal'){Need ($doc[$k] -is [string]) "text field $k"}
 Need ($doc.protocol -ceq 'publisher-upgrade/v1' -and $doc.repository -ceq $origin -and
  $doc.baseline -ceq $base -and $doc.master -is [string] -and $doc.master -cmatch '^[0-9a-f]{40}$' -and
  $doc.master.Substring(0,12) -cne $base.Substring(0,12) -and $doc.tree -cmatch '^[0-9a-f]{40}$' -and
  $doc.sid -is [string] -and $doc.sid -cmatch '^S-1-5-21-\d+-\d+-\d+-\d+$' -and $doc.formal -ceq 'PASS' -and
  $doc.rollback -is [bool] -and $doc.expires -is [long] -and $doc.expires -gt $now) 'approval identity/expiry'
 foreach($key in $hashes){Need ($doc[$key] -is [string] -and $doc[$key] -cmatch '^[a-f0-9]{64}$') "digest $key"}
}
function SourceProof($r){
 Need ($r.state -ceq 'PASS' -and $r.baseline -ceq $base -and $r.candidateTree -ceq $doc.tree -and
  $r.policyIdentity -ceq $doc.tree -and $r.changedPaths -is [array] -and $r.changedPaths.Count -and
  $r.selectedKeys -is [array] -and $r.checks -is [array] -and $r.checks.Count -eq $r.selectedKeys.Count -and
  @($r.selectedKeys | Sort-Object -Unique).Count -eq $r.checks.Count) 'release-source receipt'
 foreach($key in 'documents','publisher-policy','publisher-runner','publisher-admin','publisher-plan','publisher-plugin','publisher-console','publisher-source','publisher-recovery'){
  Need ($key -cin $r.selectedKeys) "missing check $key"
 }
 for($i=0;$i -lt $r.checks.Count;$i++){
  Need ($r.checks[$i].key -ceq $r.selectedKeys[$i] -and $r.checks[$i].reused -is [bool]) 'receipt scope'
 }
}
function ApprovalCheck {
 Material $approval $ApprovalSha256
 Scope $doc ([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())
 Material $proof $doc.source
 SourceProof (Json $proof)
 Material $bundle $doc.bundle
 Material $PSCommandPath $doc.tool
 Material "$root\.git\config" $doc.gitConfig
 Need ((Digest $git) -ceq $doc.git) 'Git executable'
}
function GitAt($dir,[string[]]$argv,[switch]$UserConfig){
 Need ($dir -cin $root,$old,$new) 'git directory'
 $pi=[Diagnostics.ProcessStartInfo]::new($git)
 $pi.WorkingDirectory=$dir
 $pi.UseShellExecute=$false
 $pi.RedirectStandardOutput=$true
 $pi.StandardOutputEncoding=[Text.Encoding]::UTF8
 $pi.Environment.Clear()
 foreach($k in 'SystemRoot','TEMP','TMP','USERPROFILE'){ $pi.Environment[$k]=[Environment]::GetEnvironmentVariable($k) }
 $pi.Environment['PATH']='C:\Program Files\Git\cmd;C:\Windows\System32'
 $pi.Environment['GIT_CONFIG_NOSYSTEM']='1'
 $pi.Environment['GIT_NO_REPLACE_OBJECTS']='1'
 $pi.Environment['GIT_NO_LAZY_FETCH']='1'
 $pi.Environment['GIT_TERMINAL_PROMPT']='0'
 $pi.Environment['GIT_ALLOW_PROTOCOL']='file'
 $opts=@('--no-optional-locks','-c','core.fsmonitor=false','-c','core.quotePath=false')
 if(!$UserConfig){
  $pi.Environment['GIT_CONFIG_GLOBAL']='NUL'
  $opts+=@('-c',"safe.directory=$($dir.Replace('\','/'))")
 }
 foreach($arg in $opts+$argv){$pi.ArgumentList.Add($arg)}
 $proc=[Diagnostics.Process]::Start($pi)
 try{
  $output=$proc.StandardOutput.ReadToEndAsync()
  if(!$proc.WaitForExit(90000)){$proc.Kill($true);throw 'Git timeout'}
  Need ($proc.ExitCode -eq 0) "Git $($argv[0])"
  $output.Result.TrimEnd()
 }finally{$proc.Dispose()}
}
function TrustPaths($lines){
 $paths=@($lines -split '\r?\n' | ForEach-Object {$_.Replace('/','\')})
 Need (!@($paths | Where-Object { !$_.Length -or $_.Contains('*') }).Count) 'wildcard or reset in safe.directory'
 foreach($dir in $root,$old,$new){Need ($dir -cin $paths) "missing exact safe.directory $dir"}
}
function GitTrust {
 TrustPaths (GitAt $root @('config','--global','--no-includes','--get-all','safe.directory') -UserConfig)
 Need ((GitAt $root @('config','--local','--get-all','remote.origin.url')) -ceq $origin -and
  (GitAt $root @('config','--local','--get-all','core.hooksPath')) -ceq '.githooks' -and
  (GitAt $root @('rev-parse','HEAD')) -ceq $base -and (GitAt $root @('branch','--show-current')) -ceq 'master' -and
  (GitAt $root @('bundle','list-heads',$bundle)) -ceq "$($doc.master) refs/heads/master") 'repository or offline master'
}
function SnapshotRows($dir,$prefix){
 foreach($path in [IO.Directory]::EnumerateFileSystemEntries($dir)){
  $i=Get-Item -LiteralPath $path -Force
  PlainItem $i $path (!$i.PSIsContainer)
  $rel="$prefix/$($i.Name)"
  Need ($rel -notmatch '[\r\n=]') 'evidence name'
  if($i.PSIsContainer){"$rel=/"; SnapshotRows $path $rel}else{"$rel=$(Digest $path)"}
 }
}
function StateName($leaf,$atRoot){
 if($atRoot -and $leaf -ceq '.release-history.json.admin-first-install'){return}
 Need ($leaf -notmatch '^(admin-|\.release-history\.json\.|\.release-worktrees$)') 'binding, archive or pending state'
}
function StateCheck {
 foreach($p in $state,$work,$binding,$execute,"$svc\migration.json.rollback"){
  Need (!(Exists $p)) "incompatible layout $p"
 }
 Inspect $history original -File
 Inspect "$root\.release-jobs.json" original -File
 Need ([IO.File]::ReadAllText("$root\.release-jobs.json") -ceq "[]`n") 'jobs must be canonical and empty'
 foreach($dir in $root,$old,$svc,$new){
  if($dir -ceq $new -and !(Exists $new)){continue}
  foreach($path in [IO.Directory]::EnumerateFileSystemEntries($dir)){
   $leaf=[IO.Path]::GetFileName($path)
   StateName $leaf ($dir -ceq $root)
  }
 }
 $rows=@(foreach($leaf in $states+@('.release-history.json.admin-first-install',".service/$diag",'.service/migration.json','.service/migration.json.sealed')){
  $file=Join-Path $root $leaf
  if($leaf -notin $states[0..1]){Inspect $file read -File}
  "$leaf=$(Digest $file)"
 })
 Inspect "$svc\evidence"
 foreach($leaf in $evidence){
  $path="$svc\evidence\$leaf"
  PlainItem (Get-Item -LiteralPath $path -Force) $path $false
  $rows+=@(SnapshotRows $path $leaf)
 }
 [Array]::Sort($rows,[StringComparer]::Ordinal)
 $digest=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes(($rows -join [char]0)))).ToLowerInvariant()
 Need ($digest -ceq $doc.snapshot -and (Digest $history) -ceq $HistorySha256) "state digest $digest"
}
function Links($dir){
 foreach($leaf in $states){ Link "$dir\$leaf" "$root\$leaf" }
 Link "$dir\.service\$diag" "$svc\$diag"
 foreach($leaf in $evidence){
  $item=Get-Item -LiteralPath "$dir\$leaf" -Force
  Need ($item.LinkType -eq 'Junction' -and $item.LinkTarget -ceq "$svc\evidence\$leaf") 'evidence junction'
 }
 Inspect "$dir\.service\release-console.log" original -File
 Inspect "$dir\$binary" read -File
 Need ((Digest "$dir\$binary") -ceq $HostSha256) 'host drift'
}
function CandidateIdentity {
 $id=$doc.master
 Need ((GitAt $root @('rev-parse',"$id^{tree}")) -ceq $doc.tree -and
   (GitAt $root @('merge-base',$base,$id)) -ceq $base) 'unapproved history'
 $receipt=Json $proof
 $changed=(GitAt $root @('diff','--no-ext-diff','--name-only',$base,$id)) -split '\r?\n'
 Need (($changed -join "`n") -ceq ($receipt.changedPaths -join "`n")) 'incomplete release-source scope'
 # Pin the reviewed boot contract even for a squash merge.
 $required=@{
  'server.js'='493809b792b24d48f78ab91c406e92f6c4c10ffa'
  'scripts/run-release-console.ps1'='92ece684144758f4aa5e9428a680709f188b2ee8'
  'scripts/protected-runtime.ps1'='febfe3634029bc35677087f000d071041da83358'
  'src/protectedRuntime.js'='ddc52beaad5b22318ecda93affae37b0cd8b3eb8'
  'service/RHospitalReleaseConsoleService.cs'='8bed48b037a16fe2d86944a23c98363b75951e8a'
 }
 $members=(GitAt $root @('ls-tree','-r',$id)) -split '\r?\n'
 $seen=@{}
 foreach($row in $members){
  Need ($row -cmatch '^100(644|755) blob ([a-f0-9]{40})\t([-A-Za-z0-9_./]+)$') 'candidate mode'
  $rel=$Matches[3]
  $oid=$Matches[2]
  Need (!$seen.ContainsKey($rel) -and $rel -notmatch '(^|/)(\.\.?|\.service|\.git|\.release-[^/]*|\.runtime-status|\.supplemental-verifications)(/|$)' -and
   $rel -notmatch '^\.githooks/(?!pre-commit$|pre-push$)') 'unsafe tree path'
  $seen[$rel]=$oid
 }
 foreach($file in $required.Keys){Need ($seen[$file] -ceq $required[$file]) "unreviewed boot file $file"}
}
function VerifyTree($dir,$id){
 Need ((GitAt $dir @('rev-parse','HEAD')) -ceq $id -and (GitAt $dir @('rev-parse','--abbrev-ref','HEAD')) -ceq 'HEAD' -and
   (GitAt $dir @('rev-parse','--path-format=absolute','--git-common-dir')).Replace('/','\') -ceq "$root\.git" -and
   !(GitAt $dir @('status','--porcelain','--untracked-files=all'))) 'dirty or foreign tree'
 $list=(GitAt $dir @('ls-tree','-r',$id)) -split '\r?\n'
 $seen=@{}
 foreach($line in $list){
  Need ($line -cmatch '^100(644|755) blob [a-f0-9]{40}\t([-A-Za-z0-9_./]+)$') 'non-regular tree member'
  $rel=$Matches[2]
  Need (!$seen.ContainsKey($rel) -and $rel -notmatch '(^|/)(\.\.?|\.service|\.git)(/|$)') 'unsafe candidate path'
  $seen[$rel]=$true
  $p=Join-Path $dir $rel
  Inspect $p read -File
  for($parent=[IO.Path]::GetDirectoryName($p);$parent -cne $dir;$parent=[IO.Path]::GetDirectoryName($parent)){
   if($seen.ContainsKey("$parent/")){break}
   Inspect $parent
   $seen["$parent/"]=$true
  }
 }
 if($dir -ceq $new){CandidateIdentity}
 Links $dir
}
function PrepareTree {
 Need (!(Exists $new)) 'candidate already exists'
 $null=GitAt $root @('bundle','verify',$bundle)
 $null=GitAt $root @('bundle','unbundle',$bundle)
 CandidateIdentity
 $null=GitAt $root @('worktree','add','--detach',$new,$doc.master)
 Inspect $new
 $null=New-Item -ItemType Directory -Path "$new\.service"
 WriteNew "$new\$binary" ([IO.File]::ReadAllBytes("$old\$binary"))
 $log="$new\.service\release-console.log"
 WriteNew $log ([byte[]]@())
 $acl=Get-Acl -LiteralPath $log
 $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new($UserSid),'Write','Allow'))
 Set-Acl -LiteralPath $log -AclObject $acl
 foreach($leaf in $states){$null=New-Item -ItemType SymbolicLink -Path "$new\$leaf" -Target "$root\$leaf"}
 $null=New-Item -ItemType SymbolicLink -Path "$new\.service\$diag" -Target "$svc\$diag"
 foreach($leaf in $evidence){$null=New-Item -ItemType Junction -Path "$new\$leaf" -Target "$svc\evidence\$leaf"}
}
function TreeFacts($dir){
 $rt=$dir
 $exe="$rt\$binary"
 $Commit=if($dir -ceq $old){$base}else{$doc.master}
 Facts
 VerifyTree $rt $Commit
}
function LiveResult($v,$jobs,$nodeId,$id,$content,$blocked){
 $expected=if($blocked){'UNCOMMITTED_CHANGES'}else{'UP_TO_DATE'}
 Need ($v.status -ceq $expected -and $v.publisherUpdateProtocol -eq 1 -and $v.runtime.processId -eq $nodeId -and
  $v.runtime.commit -ceq $id -and $v.repository.commit -ceq $id -and $v.runtime.contentHash -ceq $content -and
  $v.repository.contentHash -ceq $content -and $v.runtime.dirty -is [bool] -and !$v.runtime.dirty -and
  $v.repository.dirty -is [bool] -and $v.repository.dirty -eq $blocked -and
  $jobs.busy -is [bool] -and !$jobs.busy -and $null -eq $jobs.job) 'version, barrier or busy'
 if($id -cne $base){ Need ($v.protectedRuntime -eq 1 -and $v.adminBinding -ceq 'none') 'protocol or mixed binding' }
}
function Live($dir,[bool]$blocked=$false){
 $rt=$dir
 $exe="$dir\$binary"
 $s=Get-PublisherHost
 if($admin){
  $proc=Get-CimInstance Win32_Process -Filter "ProcessId=$($s.ProcessId)"
  Need ($proc.ExecutablePath -ceq $exe -and $proc.CommandLine -ceq $s.PathName -and
    (Invoke-CimMethod -InputObject $proc -MethodName GetOwnerSid).Sid -ceq 'S-1-5-18') 'live service image'
 }
 $l=@(Get-NetTCPConnection -State Listen -LocalPort 8787)
 Need ($l.Count -eq 1 -and $l[0].LocalAddress -ceq '192.168.20.218') 'listener'
 $node=Get-CimInstance Win32_Process -Filter "ProcessId=$($l[0].OwningProcess)"
 $ps=Get-CimInstance Win32_Process -Filter "ProcessId=$($node.ParentProcessId)"
 Need ($node.Name -eq 'node.exe' -and $ps.Name -eq 'powershell.exe' -and $ps.ParentProcessId -eq $s.ProcessId -and
  $node.SessionId -eq $me.SessionId -and $ps.SessionId -eq $me.SessionId -and
  (Invoke-CimMethod -InputObject $node -MethodName GetOwnerSid).Sid -ceq $UserSid -and
  (Invoke-CimMethod -InputObject $ps -MethodName GetOwnerSid).Sid -ceq $UserSid) 'interactive process chain'
 $url='http://192.168.20.218:8787/api'
 $v=Invoke-RestMethod "$url/version" -NoProxy -MaximumRedirection 0 -TimeoutSec 5
 $jobs=Invoke-RestMethod "$url/jobs/active" -NoProxy -MaximumRedirection 0 -TimeoutSec 5
 if($dir -ceq $old){LiveResult $v $jobs $node.ProcessId $base $doc.oldContent $blocked}
 else{LiveResult $v $jobs $node.ProcessId $doc.master $doc.newContent $blocked}
 Need ((Get-PublisherHost).ProcessId -eq $s.ProcessId) 'service changed'
 $s
}
function Stopped($line){
 $s=Get-CimInstance Win32_Service -Filter "Name='$name'"
 Need ($s.State -ceq 'Stopped' -and $s.StartName -ceq 'LocalSystem' -and $s.ServiceType -eq 'Own Process' -and
  $s.PathName -ceq $line -and !@(Get-NetTCPConnection -State Listen | Where-Object LocalPort -eq 8787).Count) 'service or listener not stopped'
}
function Fence {
 Own
 ApprovalCheck
 StateCheck
 Need ((Digest "$stage\record.json") -ceq $recordHash) 'upgrade record drift'
}
function Activate($from,$line,$dir){
 Fence
 TreeFacts $dir
 Stopped $from
 $pi=[Diagnostics.ProcessStartInfo]::new('C:\Windows\System32\sc.exe')
 $pi.UseShellExecute=$false
 foreach($arg in 'config',$name,'binPath=',$line){$pi.ArgumentList.Add($arg)}
 $sc=[Diagnostics.Process]::Start($pi)
 Need ($sc.WaitForExit(15000) -and $sc.ExitCode -eq 0) 'SCM config'
 Stopped $line
 Fence
 Start-Service -Name $name
 $deadline=[datetime]::UtcNow.AddSeconds(90)
 while(!@(Get-NetTCPConnection -State Listen | Where-Object LocalPort -eq 8787).Count){
  Need ([datetime]::UtcNow -lt $deadline) 'reload timeout, retain lock'
  Start-Sleep -Seconds 1
 }
 $running=Live $dir
 TreeFacts $dir
 Fence
 Need ((Live $dir).ProcessId -eq $running.ProcessId) 'post-start host drift'
 Own
 [IO.Directory]::Move($lock,"$stage\completed-lock")
 $verified=if($dir -ceq $old){$base}else{$doc.master}
 "RELEASE VERIFIED commit=$verified historyPreserved=true unprepared=true"
}
function SwitchTree($initial){
 $Token=[guid]::NewGuid().ToString()
 $stage="$root\upgrade-$Token"
 $owner=@{schema=1;token=$Token;kind='update';pid=$PID}|ConvertTo-Json -Compress
 Need ($initial.PathName -ceq (HostLine $old)) 'interactive account mismatch'
 $line=HostLine $new
 $null=New-Item -ItemType Directory -Path $stage
 Inspect $stage
 $record=@{approval=$ApprovalSha256;owner=$owner;prior=$initial.PathName;candidate=$line;hostPid=$initial.ProcessId}|ConvertTo-Json -Compress
 WriteNew "$stage\record.json" ([Text.Encoding]::UTF8.GetBytes($record))
 $recordHash=Digest "$stage\record.json"
 $null=New-Item -ItemType Directory -Path "$stage\lock"
 WriteNew "$stage\lock\owner.json" ([Text.Encoding]::UTF8.GetBytes($owner))
 [IO.Directory]::Move("$stage\lock",$lock)
 "ACQUIRE token=$Token"
 Fence
 $guard="$old\publisher-update-$Token.guard"
 WriteNew $guard ([Text.Encoding]::UTF8.GetBytes($Token))
 Need ((GitAt $old @('status','--porcelain','--untracked-files=all')) -ceq "?? publisher-update-$Token.guard") 'barrier not exclusive'
 $live=Live $old $true
 Need ($live.ProcessId -eq $initial.ProcessId -and $live.PathName -ceq $initial.PathName) 'concurrent change'
 'BARRIER'
 Fence
 Stop-Service -Name $name
 Stopped $initial.PathName
 Fence
 Inspect $guard read -File
 Need ([IO.File]::ReadAllText($guard) -ceq $Token) 'barrier drift'
 [IO.File]::Move($guard,"$stage\retired.guard")
 'UNBARRIER serviceStopped=true updateLockHeld=true'
 TreeFacts $old
 Activate $initial.PathName $line $new
}
function HostLine($dir){
 '"{0}\{1}" --service --repository-root "{0}" --project-root "C:\workspace\hospital-backend" --user "{2}" --bind-address "192.168.20.218" --port 8787' -f $dir,$binary,$identity.Name
}
function AllowRollback($record,$lease,$actual){
 Need ($record.prior -ceq (HostLine $old) -and $record.candidate -ceq (HostLine $new)) 'recorded service command'
 Need ($doc.rollback -eq $true -and $record.approval -ceq $ApprovalSha256 -and
   $lease.kind -ceq 'update' -and $lease.token -ceq $Token -and $lease.schema -eq 1 -and
   $record.candidate -ceq $record.prior.Replace($old,$new) -and $actual -cin $record.prior,$record.candidate) 'rollback identity'
}
function RecoverTree {
 Need ($Token -cmatch '^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$') 'exact retained token required'
 $stage="$root\upgrade-$Token"
 Inspect $stage
 Inspect "$stage\record.json" read -File
 Inspect "$stage\retired.guard" read -File
 Need ([IO.File]::ReadAllText("$stage\retired.guard") -ceq $Token -and !(Exists "$stage\completed-lock")) 'not a stopped transition'
 $recordHash=Digest "$stage\record.json"
 $record=Json "$stage\record.json"
 $owner=$record.owner
 $lease=ConvertFrom-Json -InputObject $owner -AsHashtable
 $s=Get-CimInstance Win32_Service -Filter "Name='$name'"
 AllowRollback $record $lease $s.PathName
 Need ($lease.pid -is [long] -and $lease.pid -gt 0 -and !(Get-CimInstance Win32_Process -Filter "ProcessId=$($lease.pid)")) 'original operation may still be live'
 Fence
 TreeFacts $old
 if($s.State -eq 'Running'){
  Need ($s.PathName -ceq $record.candidate -and (Live $new).ProcessId -eq $s.ProcessId) 'unknown active state'
  Fence
  Stop-Service -Name $name
 }
 Stopped $s.PathName
 Activate $s.PathName $record.prior $old
}
function Upgrade {
 $me=Get-Process -Id $PID
 $identity=[Security.Principal.WindowsIdentity]::GetCurrent()
 $admin=[Security.Principal.WindowsPrincipal]::new($identity).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
 Need ($me.SessionId -gt 0 -and $identity.User.Value -ceq $UserSid -and $admin -eq ($Action -ne 'Check')) 'interactive SID or elevation'
 EnvironmentCheck
 ToolAncestors
 Inspect $trusted
 Inspect $library read -File
 Inspect $root
 Inspect $svc service
 Inspect "$svc\releases"
 Inspect $old
 if(Exists $new){Inspect $new}
 Inspect "$root\.git"
 ApprovalCheck
 GitTrust
 StateCheck
 if($Action -eq 'Rollback'){RecoverTree;return}
 Need (!$Token -and !(Exists $lock)) 'operation lock or unexpected token'
 TreeFacts $old
 if($Action -eq 'Check' -and (Get-CimInstance Win32_Service -Filter "Name='$name'").PathName.Contains($new)){
  TreeFacts $new
  $null=Live $new
  Need (!(Exists $lock)) 'upgrade not complete'
  return "CHECKED commit=$($doc.master) unprepared=true"
 }
 $initial=Live $old
 if($Action -eq 'Prepare'){ PrepareTree }
 $prepared=Exists $new
 if($prepared){TreeFacts $new}
 StateCheck
 Need (!(Exists $lock) -and (Live $old).ProcessId -eq $initial.ProcessId) 'operation or service changed'
 if($Action -ne 'Switch'){return "$Action commit=$($doc.master) prepared=$prepared unchangedService=true"}
 Need $prepared 'prepare candidate before switch'
 SwitchTree $initial
}

if(!$IsWindows -or ![Environment]::Is64BitProcess -or [IO.DriveInfo]::new('C').DriveFormat -ne 'NTFS' -or
 $PSCommandPath -cne "$trusted\protected-upgrade.ps1" -or (Get-Location).Path -cne $trusted){throw 'fixed Windows tool location required'}
# Import only function definitions from the byte-pinned, independently reviewed tool.
$bytes=[IO.File]::ReadAllBytes($library)
if([Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant() -cne $pin){throw 'runtime tool changed'}
$tree=[Management.Automation.Language.Parser]::ParseInput([Text.Encoding]::UTF8.GetString($bytes),[ref]$null,[ref]$null)
foreach($item in $tree.EndBlock.Statements){
 if($item -is [Management.Automation.Language.FunctionDefinitionAst] -and $item.Name -cin
   'Need','Exists','Digest','Json','AncestorRules','ToolAncestors','ChildFlags','Rules','PlainItem','Inspect','Link','EnvironmentCheck','Get-PublisherHost','Facts','Material','WriteNew','Own'){
  . ([scriptblock]::Create($item.Extent.Text))
 }
}
Need ($ApprovalSha256 -cmatch '^[a-f0-9]{64}$' -and (Digest $approval) -ceq $ApprovalSha256) 'approval digest'
$doc=Json $approval
Scope $doc ([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())
$UserSid=$doc.sid
$HistorySha256=$doc.history
$HostSha256=$doc.host
$new="$svc\releases\$($doc.master.Substring(0,12))"
Upgrade
