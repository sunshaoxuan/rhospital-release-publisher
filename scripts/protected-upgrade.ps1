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
$artifact="$trusted\RHospitalReleaseConsoleService.build.exe"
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
 $hashes='oldHost','newHost','oldSource','newSource','oldBuild','newBuild','oldContent','newContent','history','snapshot','bundle','source','git','gitConfig','tool'
 ExactKeys $doc (@('protocol','baseline','master','tree','sid','expires','repository','formal','rollback')+$hashes)
 foreach($k in 'protocol','repository','baseline','master','tree','sid','formal'){Need ($doc[$k] -is [string]) "text field $k"}
 Need ($doc.protocol -ceq 'publisher-upgrade/v2' -and $doc.repository -ceq $origin -and
  $doc.baseline -ceq $base -and $doc.master -is [string] -and $doc.master -cmatch '^[0-9a-f]{40}$' -and
  $doc.master.Substring(0,12) -cne $base.Substring(0,12) -and $doc.tree -cmatch '^[0-9a-f]{40}$' -and
  $doc.sid -is [string] -and $doc.sid -cmatch '^S-1-5-21-\d+-\d+-\d+-\d+$' -and $doc.formal -ceq 'PASS' -and
  $doc.rollback -is [bool] -and $doc.expires -is [long] -and $doc.expires -gt $now) 'approval identity/expiry'
 foreach($key in $hashes){Need ($doc[$key] -is [string] -and $doc[$key] -cmatch '^[a-f0-9]{64}$') "digest $key"}
 Need ($doc.oldSource -ceq 'a801d7c71fccf50677d53b6e511e0a63bca414f0acd9e0519bb8df54809df60d' -and
  $doc.newSource -ceq '053f902b70827d824a8eeeef1512e2594f1d65ce965062c30e7b101a539b8a02' -and
  $doc.oldHost -cne $doc.newHost -and $doc.oldBuild -cne $doc.newBuild -and
  $doc.oldContent -cne $doc.newContent -and $doc.tree -cne 'a056971a59f6dfd689f296378fc5e19c2e8ee58c') 'mixed host identities'
}
function HostSpec($dir){
 if($dir -ceq $old){
  return @{role='old';commit=$base;tree='a056971a59f6dfd689f296378fc5e19c2e8ee58c';content=$doc.oldContent
   blob='8bed48b037a16fe2d86944a23c98363b75951e8a';source=$doc.oldSource;image=$doc.oldHost;build=$doc.oldBuild}
 }
 Need ($dir -ceq $new) 'unknown host directory'
 @{role='new';commit=$doc.master;tree=$doc.tree;content=$doc.newContent
  blob='86522ee6224f1649cb6e9619f1959840650d17a1';source=$doc.newSource;image=$doc.newHost;build=$doc.newBuild}
}
function BuildProof($b,$spec){
 ExactKeys $b @('protocol','repository','role','commit','tree','content','blob','source','image','recipe','compiler','compilerSha256','buildId','builder','reviewer','review')
 foreach($k in $b.psbase.Keys){Need ($b[$k] -is [string]) 'build text fields'}
 foreach($k in 'role','commit','tree','content','blob','source','image'){Need ($b[$k] -ceq $spec[$k]) "build mismatch $k"}
 Need ($b.protocol -ceq 'publisher-host-build/v1' -and $b.repository -ceq $origin -and
  $b.recipe -ceq 'd6f07cf728a428c632f1aaaefb07284eedb234f1927a6623f58b975aa27d2816' -and
  $b.compiler -ceq 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe' -and
  $b.compilerSha256 -cmatch '^[a-f0-9]{64}$' -and $b.review -ceq 'APPROVED' -and
  $b.builder -ne $b.reviewer) 'unreviewed build'
 foreach($k in 'buildId','builder','reviewer'){Need ($b[$k] -cmatch '^[A-Za-z0-9][A-Za-z0-9._@-]{0,127}$') "build identity $k"}
}
function BytesHash([byte[]]$bytes){
 [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant()
}
function PinnedJson($file,$hash){
 Material $file $hash
 ReadBoundJson $file $hash
}
function ReadBoundJson($file,$hash){
 $bytes=[IO.File]::ReadAllBytes($file)
 Need ((BytesHash $bytes) -ceq $hash) 'changed JSON bytes'
 $text=[Text.UTF8Encoding]::new($false,$true).GetString($bytes)
 $parsed=[Text.Json.JsonDocument]::Parse($text,[Text.Json.JsonDocumentOptions]::new())
 try{
  $keys=@{}
  foreach($field in $parsed.RootElement.EnumerateObject()){
   Need (!$keys.ContainsKey($field.Name)) 'duplicate material field'
   $keys[$field.Name]=$true
  }
 }finally{$parsed.Dispose()}
 ConvertFrom-Json -InputObject $text -AsHashtable -NoEnumerate
}
# Read metadata only. Never load or execute an approval artifact.
function ImageRole($role,$methods){
 foreach($key in 'ReleaseConsoleService.OnStart','InteractiveProcessLauncher.TryStart','NativeMethods.CreateKillOnCloseJob'){
  Need ($key -cin $methods) 'incomplete service image'
 }
 $legacy='ReleaseConsoleService.StopChildProcessTree' -cin $methods
 Need ($role -cin 'old','new' -and $legacy -eq ($role -ceq 'old')) 'wrong service generation'
 foreach($key in 'Runner.Drain','Runner.Close','ReleaseConsoleService.RetireRunner','NativeMethods.QueryInformationJobObject'){
  Need (($key -cin $methods) -eq ($role -ceq 'new')) 'mixed service generations'
 }
}
function ImageBytes($path,$spec){
 Material $path $spec.image
 $bytes=[IO.File]::ReadAllBytes($path)
 Need ((BytesHash $bytes) -ceq $spec.image) 'artifact replacement'
 $stream=[IO.MemoryStream]::new($bytes,$false)
 try{
  $pe=[Reflection.PortableExecutable.PEReader]::new($stream)
  try{
   Need ($pe.HasMetadata -and $pe.PEHeaders.PEHeader.Subsystem -eq 'WindowsGui' -and
    $pe.PEHeaders.CorHeader.EntryPointTokenOrRelativeVirtualAddress -ne 0) 'not a managed service executable'
   $reader=[Reflection.Metadata.PEReaderExtensions]::GetMetadataReader($pe)
   $methods=@(foreach($handle in $reader.TypeDefinitions){
    $type=$reader.GetTypeDefinition($handle)
    $typeName=$reader.GetString($type.Name)
    foreach($m in $type.GetMethods()){$typeName+'.'+$reader.GetString($reader.GetMethodDefinition($m).Name)}
   })
   ImageRole $spec.role $methods
  }finally{$pe.Dispose()}
 }finally{$stream.Dispose()}
 return ,$bytes
}
function HostMaterials {
 $before=PinnedJson "$trusted\old-build.json" $doc.oldBuild
 $after=PinnedJson "$trusted\new-build.json" $doc.newBuild
 BuildProof $before (HostSpec $old)
 BuildProof $after (HostSpec $new)
 Need ($before.buildId -ne $after.buildId) 'reused build identity'
 $null=ImageBytes $artifact (HostSpec $new)
 $null=ImageBytes "$old\$binary" (HostSpec $old)
 if(Exists $new){Material "$new\$binary" $doc.newHost}
}
function SourceProof($r){
 Need ($r.state -is [string] -and $r.baseline -is [string] -and $r.candidateTree -is [string] -and $r.policyIdentity -is [string]) 'receipt types'
 Need ($r.state -ceq 'PASS' -and $r.baseline -ceq $base -and $r.candidateTree -ceq $doc.tree -and
  $r.policyIdentity -ceq $doc.tree -and $r.changedPaths -is [array] -and $r.changedPaths.Count -and
  $r.selectedKeys -is [array] -and $r.checks -is [array] -and $r.checks.Count -eq $r.selectedKeys.Count -and
  @($r.selectedKeys | Sort-Object -Unique).Count -eq $r.checks.Count) 'release-source receipt'
 foreach($item in $r.changedPaths+$r.selectedKeys){Need ($item -is [string] -and $item -cnotmatch '[\r\n]') 'receipt item'}
 foreach($key in 'documents','publisher-policy','publisher-runner','publisher-admin','publisher-plan','publisher-plugin','publisher-console','publisher-source','publisher-recovery','publisher-upgrade'){
  Need ($key -cin $r.selectedKeys) "missing check $key"
 }
 for($i=0;$i -lt $r.checks.Count;$i++){
  Need ($r.checks[$i].key -is [string] -and $r.checks[$i].key -ceq $r.selectedKeys[$i] -and $r.checks[$i].reused -is [bool]) 'receipt scope'
 }
}
function ApprovalCheck {
 Material $approval $ApprovalSha256
 Scope $doc ([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())
 SourceProof (PinnedJson $proof $doc.source)
 HostMaterials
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
 $fix='bd77d2ee5c1fb6a6bc32dd49006afd5317d51e42'
 Need ((GitAt $root @('merge-base',$fix,$id)) -ceq $fix) 'missing session job fix'
 Need ((GitAt $root @('rev-parse',"$id^{tree}")) -ceq $doc.tree -and
   (GitAt $root @('merge-base',$base,$id)) -ceq $base) 'unapproved history'
 $receipt=PinnedJson $proof $doc.source
 $changed=(GitAt $root @('diff','--no-ext-diff','--name-only',$base,$id)) -split '\r?\n'
 Need (($changed -join "`n") -ceq ($receipt.changedPaths -join "`n")) 'incomplete release-source scope'
 # Pin the reviewed boot contract even for a squash merge.
 $required=@{
  'server.js'='493809b792b24d48f78ab91c406e92f6c4c10ffa'
  'scripts/run-release-console.ps1'='92ece684144758f4aa5e9428a680709f188b2ee8'
  'scripts/protected-runtime.ps1'='febfe3634029bc35677087f000d071041da83358'
  'src/protectedRuntime.js'='ddc52beaad5b22318ecda93affae37b0cd8b3eb8'
  'service/RHospitalReleaseConsoleService.cs'='86522ee6224f1649cb6e9619f1959840650d17a1'
  'scripts/build-windows-service.ps1'='5c44861e9b05950071662129990fbe1e735fc1bb'
  'scripts/protected-upgrade.ps1'=(GitAt $root @('hash-object','--no-filters','--',$PSCommandPath))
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
function HostSources($dir,$spec){
 $id=$spec.commit
 Need ((GitAt $dir @('rev-parse',"$id^{tree}")) -ceq $spec.tree) 'host source tree'
 foreach($path in 'service/RHospitalReleaseConsoleService.cs','scripts/build-windows-service.ps1'){
  $blob=if($path.StartsWith('service/')){$spec.blob}else{'5c44861e9b05950071662129990fbe1e735fc1bb'}
  $hash=if($path.StartsWith('service/')){$spec.source}else{'d6f07cf728a428c632f1aaaefb07284eedb234f1927a6623f58b975aa27d2816'}
  Need ((GitAt $dir @('rev-parse',"${id}:$path")) -ceq $blob) 'host source blob'
  $bytes=[IO.File]::ReadAllBytes((Join-Path $dir $path))
  $raw=[Text.UTF8Encoding]::new($false,$true).GetString($bytes)
  $lf=$raw.Replace("`r`n","`n")
  Need (($raw -ceq $lf -or $raw -ceq $lf.Replace("`n","`r`n")) -and
    (BytesHash ([Text.Encoding]::UTF8.GetBytes($lf))) -ceq $hash) 'host source checkout'
 }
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
 HostSources $dir (HostSpec $dir)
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
 $bytes=ImageBytes $artifact (HostSpec $new)
 WriteNew "$new\$binary" $bytes
 Material "$new\$binary" $doc.newHost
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
 $spec=HostSpec $dir
 $Commit=$spec.commit
 $HostSha256=$spec.image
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
function HostProcess($s,$proc,$dir,$elevated){
 $exe="$dir\$binary"
 Need ($s.PathName -ceq (HostLine $dir) -and $s.ProcessId -gt 0 -and $proc.ProcessId -eq $s.ProcessId -and
  $proc.Name -ceq 'RHospitalReleaseConsoleService.build.exe' -and $proc.SessionId -eq 0) 'SCM process mismatch'
 if($elevated -or $proc.ExecutablePath){Need ($proc.ExecutablePath -ceq $exe) 'service executable mismatch'}
 if($elevated -or $proc.CommandLine){Need ($proc.CommandLine -ceq $s.PathName) 'service command mismatch'}
}
function Live($dir,[bool]$blocked=$false){
 $rt=$dir
 $exe="$dir\$binary"
 $spec=HostSpec $dir
 Material $exe $spec.image
 $s=Get-PublisherHost
 $proc=Get-CimInstance Win32_Process -Filter "ProcessId=$($s.ProcessId)"
 HostProcess $s $proc $dir $admin
 if($admin){
  Need ((Invoke-CimMethod -InputObject $proc -MethodName GetOwnerSid).Sid -ceq 'S-1-5-18') 'live service owner'
 }
 $l=@(Get-NetTCPConnection -State Listen -LocalPort 8787)
 Need ($l.Count -eq 1 -and $l[0].LocalAddress -ceq '192.168.20.218') 'listener'
 $node=Get-CimInstance Win32_Process -Filter "ProcessId=$($l[0].OwningProcess)"
 $ps=Get-CimInstance Win32_Process -Filter "ProcessId=$($node.ParentProcessId)"
 $runner='"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}\scripts\run-release-console.ps1" -RepositoryRoot "{0}" -ProjectRoot "C:\workspace\hospital-backend" -BindAddress "192.168.20.218" -Port 8787' -f $dir
 Need ($ps.CommandLine -ceq $runner -and $ps.CreationDate -ge $proc.CreationDate -and $node.CreationDate -ge $ps.CreationDate) 'foreign runner'
 Need ($node.Name -eq 'node.exe'  -and $ps.Name -eq 'powershell.exe' -and $ps.ParentProcessId -eq $s.ProcessId -and
  $node.SessionId -eq $me.SessionId -and $ps.SessionId -eq $me.SessionId -and
  (Invoke-CimMethod -InputObject $node -MethodName GetOwnerSid).Sid -ceq $UserSid -and
  (Invoke-CimMethod -InputObject $ps -MethodName GetOwnerSid).Sid -ceq $UserSid) 'interactive process chain'
 $url='http://192.168.20.218:8787/api'
 $v=Invoke-RestMethod "$url/version" -NoProxy -MaximumRedirection 0 -TimeoutSec 5
 $jobs=Invoke-RestMethod "$url/jobs/active" -NoProxy -MaximumRedirection 0 -TimeoutSec 5
 LiveResult $v $jobs $node.ProcessId $spec.commit $spec.content $blocked
 $again=Get-PublisherHost
 $listeners=@(Get-NetTCPConnection -State Listen -LocalPort 8787)
 Need ($again.ProcessId -eq $s.ProcessId -and $again.PathName -ceq $s.PathName -and $listeners.Count -eq 1 -and
  $listeners[0].OwningProcess -eq $node.ProcessId -and $listeners[0].LocalAddress -ceq '192.168.20.218') 'service changed'
 Material $exe $spec.image
 @{ProcessId=$s.ProcessId;PathName=$s.PathName;runnerPid=$ps.ProcessId;nodePid=$node.ProcessId;started=$proc.CreationDate}
}
function SameChain($a,$b){
 foreach($k in 'ProcessId','PathName','runnerPid','nodePid','started'){Need ($a[$k] -ceq $b[$k]) "process drift $k"}
}
function ExitedChain($chain){
 foreach($id in $chain.ProcessId,$chain.runnerPid,$chain.nodePid){
  Need (!(Get-CimInstance Win32_Process -Filter "ProcessId=$id")) 'prior process still present'
 }
}
function Stopped($line){
 $s=Get-CimInstance Win32_Service -Filter "Name='$name'"
 Need ($s.State -ceq 'Stopped' -and $s.ProcessId -eq 0 -and $s.StartName -ceq 'LocalSystem' -and $s.ServiceType -eq 'Own Process' -and
  $s.PathName -ceq $line -and !@(Get-NetTCPConnection -State Listen | Where-Object LocalPort -eq 8787).Count) 'service or listener not stopped'
}
function Fence {
 Own
 ApprovalCheck
 StateCheck
 Need ((Digest "$stage\record.json") -ceq $recordHash) 'upgrade record drift'
}
function Activate($from,$line,$dir){
 Need ($line -ceq (HostLine $dir) -and $from -cin (HostLine $old),(HostLine $new)) 'activation direction'
 Fence
 TreeFacts $old
 TreeFacts $new
 Stopped $from
 $pi=[Diagnostics.ProcessStartInfo]::new('C:\Windows\System32\sc.exe')
 $pi.UseShellExecute=$false
 foreach($arg in 'config',$name,'binPath=',$line){$pi.ArgumentList.Add($arg)}
 $sc=[Diagnostics.Process]::Start($pi)
 Need ($sc.WaitForExit(15000) -and $sc.ExitCode -eq 0) 'SCM config'
 Stopped $line
 Fence
 TreeFacts $dir
 Stopped $line
 Start-Service -Name $name
 $deadline=[datetime]::UtcNow.AddSeconds(90)
 while(!@(Get-NetTCPConnection -State Listen | Where-Object LocalPort -eq 8787).Count){
  Need ([datetime]::UtcNow -lt $deadline) 'reload timeout, retain lock'
  Start-Sleep -Seconds 1
 }
 $running=Live $dir
 TreeFacts $old
 TreeFacts $new
 Fence
 SameChain $running (Live $dir)
 Fence
 Own
 [IO.Directory]::Move($lock,"$stage\completed-lock")
 $verified=(HostSpec $dir).commit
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
 $record=@{protocol=$doc.protocol;oldHost=$doc.oldHost;newHost=$doc.newHost;approval=$ApprovalSha256;owner=$owner;prior=$initial.PathName;candidate=$line;hostPid=$initial.ProcessId}|ConvertTo-Json -Compress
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
 SameChain $initial $live
 'BARRIER'
 Fence
 SameChain $live (Live $old $true)
 Stop-Service -Name $name
 Stopped $initial.PathName
 ExitedChain $live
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
 ExactKeys $record @('protocol','oldHost','newHost','approval','owner','prior','candidate','hostPid')
 ExactKeys $lease @('kind','token','schema','pid')
 foreach($key in 'protocol','oldHost','newHost','approval','owner','prior','candidate'){Need ($record[$key] -is [string]) 'rollback record fields'}
 Need ($lease.kind -is [string] -and $lease.token -is [string] -and $lease.schema -is [long]) 'rollback lease fields'
 Need ($record.protocol -ceq $doc.protocol -and $record.oldHost -ceq $doc.oldHost -and $record.newHost -ceq $doc.newHost -and
  $record.hostPid -is [long] -and $record.hostPid -gt 0) 'rollback host identity'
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
 $record=PinnedJson "$stage\record.json" $recordHash
 $owner=$record.owner
 Need ($owner -is [string]) 'missing original owner'
 $lease=PinnedJson "$lock\owner.json" (BytesHash ([Text.Encoding]::UTF8.GetBytes($owner)))
 $s=Get-CimInstance Win32_Service -Filter "Name='$name'"
 AllowRollback $record $lease $s.PathName
 Need (!(Get-CimInstance Win32_Process -Filter "ProcessId=$($record.hostPid)")) 'original host may still be live'
 Need ($lease.pid -is [long] -and $lease.pid -gt 0 -and !(Get-CimInstance Win32_Process -Filter "ProcessId=$($lease.pid)")) 'original operation may still be live'
 Fence
 TreeFacts $old
 TreeFacts $new
 if($s.State -eq 'Running'){
  $active=Live $new
  Need ($s.PathName -ceq $record.candidate -and $active.ProcessId -eq $s.ProcessId) 'unknown active state'
  Fence
  SameChain $active (Live $new)
  Stop-Service -Name $name
  ExitedChain $active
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
 if($Action -eq 'Check' -and (Get-CimInstance Win32_Service -Filter "Name='$name'").PathName -ceq (HostLine $new)){
  TreeFacts $new
  $null=Live $new
  ApprovalCheck
  StateCheck
  Need (!(Exists $lock)) 'upgrade not complete'
  return "CHECKED commit=$($doc.master) unprepared=true"
 }
 $initial=Live $old
 if($Action -eq 'Prepare'){ PrepareTree }
 $prepared=Exists $new
 if($prepared){TreeFacts $new}
 StateCheck
 ApprovalCheck
 SameChain $initial (Live $old)
 Need (!(Exists $lock)) 'operation or service changed'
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
$doc=ReadBoundJson $approval $ApprovalSha256
Scope $doc ([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())
$UserSid=$doc.sid
$HistorySha256=$doc.history
$new="$svc\releases\$($doc.master.Substring(0,12))"
Upgrade
