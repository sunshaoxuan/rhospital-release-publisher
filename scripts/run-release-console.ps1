param(
  [string]$RepositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path,
  [string]$ProjectRoot = 'C:\workspace\hospital-backend',
  [string]$BindAddress = '127.0.0.1',
  [int]$Port = 8787,
  [int]$RestartDelaySeconds = 10
)

$ErrorActionPreference = 'Stop'

$repo = (Resolve-Path $RepositoryRoot).Path
# Only the detached 8787 release runner may consume this installation-local binding.
function Assert-PreviewFile([string]$File,[switch]$Install) {
  if ([string]::IsNullOrWhiteSpace($File) -or $File -match '[\x00-\x1f]' -or
      ![IO.Path]::IsPathRooted($File) -or [IO.Path]::GetFullPath($File) -cne $File -or
      ([Environment]::OSVersion.Platform -eq 'Win32NT' -and $File -cnotmatch '^[A-Za-z]:\\[^:]+$')) {
    throw 'Expected a canonical local preview file'
  }
  $item = Get-Item -LiteralPath $File -Force
  if ($item -isnot [IO.FileInfo] -or $item.FullName -cne $File -or $item.LinkType -or
      ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'Invalid preview file identity'
  }
  for ($entry = $item.Directory; $null -ne $entry; $entry = $entry.Parent) {
    if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Linked preview directory' }
  }
  if ([Environment]::OSVersion.Platform -eq 'Win32NT') {
    $acl = Get-Acl -LiteralPath $File
    $trusted = @('S-1-5-18','S-1-5-32-544',[Security.Principal.WindowsIdentity]::GetCurrent().User.Value)
    if ($Install -and $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -notin $trusted) {
      throw 'Untrusted admin installation file owner'
    }
    $write = [Security.AccessControl.FileSystemRights]'Write,Delete,ChangePermissions,TakeOwnership'
    foreach ($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])) {
      if ($Install -and $rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Value -notin $trusted) {
        throw 'Untrusted access to admin installation file'
      }
      if ($rule.AccessControlType -eq 'Allow' -and ($rule.FileSystemRights -band $write) -and
          $rule.IdentityReference.Value -in @('S-1-1-0','S-1-5-11','S-1-5-32-545','S-1-5-32-546')) {
        throw 'Preview file grants broad write access'
      }
    }
  }
}

function Get-InstallDigest([byte[]]$Bytes) {
  $sha = [Security.Cryptography.SHA256]::Create()
  try { return [BitConverter]::ToString($sha.ComputeHash($Bytes)).Replace('-','').ToLowerInvariant() }
  finally { $sha.Dispose() }
}

function Assert-AdminV2File([string]$File) {
  Assert-PreviewFile $File -Install
  $item = Get-Item -LiteralPath $File -Force
  if ([Environment]::OSVersion.Platform -eq 'Win32NT') {
    $acl = Get-Acl -LiteralPath $item.DirectoryName
    $trusted = @('S-1-5-18','S-1-5-32-544',[Security.Principal.WindowsIdentity]::GetCurrent().User.Value)
    if ($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -notin $trusted) { throw 'Untrusted admin directory owner' }
    foreach ($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])) {
      if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Value -notin $trusted) {
        if ($item.DirectoryName -ceq 'C:\Program Files\RHospitalPublisher\.service' -and
            $rule.IdentityReference.Value -eq 'S-1-3-0' -and [int]$rule.PropagationFlags -eq 2 -and
            [int]$rule.InheritanceFlags -eq 3 -and [int]$rule.FileSystemRights -in 0x301bf,0x1301bf) { continue }
        throw 'Untrusted access to admin directory'
      }
    }
  } elseif (([int]$item.UnixFileMode -band 63) -or ([int]$item.Directory.UnixFileMode -band 18)) {
    throw 'Unprotected admin file or directory'
  }
}

function Set-AdminPreviewBinding {
  if (@(Get-ChildItem Env: | Where-Object { $_.Name -match '^RELEASE_PUBLISHER_ADMIN_(V2|TRUST)_' }).Count) {
    throw 'Conflicting inherited admin settings'
  }
  if (Test-Path Env:RELEASE_PUBLISHER_ADMIN_INSTALL_PIN) { throw 'Conflicting admin installation pin' }
  if ($Port -ne 8787 -or $repo -cne [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))) { return }
  $runtime = [IO.DirectoryInfo]$repo
  if ($runtime.Name -cnotmatch '^[0-9a-f]{12}$' -or $runtime.Parent.Name -cne 'releases' -or
      $runtime.Parent.Parent.Name -cne '.service') { return }
  $service = $runtime.Parent.Parent
  $binding = Join-Path $service.FullName 'admin-preview-8787.json'
  $hasPreview = [IO.Directory]::GetFileSystemEntries($service.FullName,'admin-preview-8787.json').Length
  $install = [IO.Directory]::GetFileSystemEntries($service.FullName,'admin-first-install-8787.json').Length -gt 0
  $v2 = [IO.Directory]::GetFileSystemEntries($service.FullName,'admin-v2-8787.json').Length -gt 0
  if ($service.Parent.FullName -eq 'C:\Program Files\RHospitalPublisher') {
    foreach ($scope in 'Process','User','Machine') {
      foreach ($key in [Environment]::GetEnvironmentVariables($scope).Keys) {
        if ($key -match '^RELEASE_PUBLISHER_(ADMIN_|HISTORY_FILE$|JOBS_FILE$)') { throw "Conflicting $scope setting: $key" }
      }
    }
    if ($hasPreview -or $install) { throw 'Legacy binding in protected installation' }
    if ($v2) {
      $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
      foreach ($dir in @($service.Parent.FullName,$service.FullName,$runtime.Parent.FullName,$repo,
          (Join-Path $service.FullName 'history'),(Join-Path $service.FullName 'worktrees'),
          (Join-Path $service.FullName 'admin-v2-8787.json'),(Join-Path $service.FullName 'admin-execute-8787.json'))) {
        if ($dir.EndsWith('admin-execute-8787.json') -and !(Test-Path -LiteralPath $dir)) { continue }
        $acl = Get-Acl -LiteralPath $dir
        if ((Get-Item -Force -LiteralPath $dir).Attributes -band [IO.FileAttributes]::ReparsePoint -or
            $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -notin 'S-1-5-18','S-1-5-32-544') { throw 'Invalid protected owner or path' }
        $allow = if ($dir -eq (Join-Path $service.FullName 'history')) {2} elseif ($dir -in $service.FullName,(Join-Path $service.FullName 'worktrees')) {4} else {0}
        $child=$false
        $inherit=if ($allow -eq 2) { [Security.AccessControl.InheritanceFlags]::ObjectInherit } else { [Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit' }
        if ($allow -and $dir -ne $service.FullName -and !$acl.AreAccessRulesProtected) { throw 'Inherited runtime directory ACL' }
        $effective=0
        foreach ($r in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])) {
          $id=$r.IdentityReference.Value
          if ($r.AccessControlType -ne 'Allow') { throw 'Unexpected deny rule' }
          if ($id -in 'S-1-5-18','S-1-5-32-544') { continue }
          if ($id -eq 'S-1-3-0' -and ($dir -eq $service.FullName -or ($r.IsInherited -and !$allow)) -and [int]$r.PropagationFlags -eq 2 -and
              [int]$r.InheritanceFlags -eq 3 -and [int]$r.FileSystemRights -in 0x301bf,0x1301bf) { $child=$true; continue }
          if ($id -ne $sid) { throw 'Unexpected protected principal' }
          if ([int]$r.PropagationFlags -eq 2 -and $dir -ne $service.FullName -and $allow -and
              [int]$r.FileSystemRights -in 0x301bf,0x1301bf -and [int]$r.InheritanceFlags -eq $inherit) { $child=$true; continue }
          $mask=[int]$r.FileSystemRights
          if (($mask -band 0xd0156 -band (-bnot $allow)) -or (($mask -band $allow) -and $r.InheritanceFlags)) { throw 'Excess protected access' }
          if (!($r.PropagationFlags -band 2)) { $effective=$effective -bor $mask }
        }
        if ($allow -and !$child) { throw 'Missing protected inheritance' }
        if (($effective -band ($allow -bor 0x20089)) -ne ($allow -bor 0x20089)) { throw 'Missing protected access' }
      }
    }
  }
  if (!$hasPreview -and !$install -and !$v2) { return }
  if ($v2) {
    if ($hasPreview -or $install -or (Test-Path Env:RELEASE_PUBLISHER_HISTORY_FILE)) { throw 'Conflicting admin bindings' }
    $binding = Join-Path $service.FullName 'admin-v2-8787.json'
  }
  if ($install -and $hasPreview) { throw 'Conflicting admin bindings' }
  if ($install) { $binding = Join-Path $service.FullName 'admin-first-install-8787.json' }
  if ((Test-Path Env:RELEASE_PUBLISHER_ADMIN_PREVIEW) -or (Test-Path Env:RELEASE_PUBLISHER_ADMIN_AUTHORIZATION)) {
    throw 'Conflicting admin preview or execution configuration'
  }
  if ($v2) { Assert-AdminV2File $binding } else { Assert-PreviewFile $binding -Install:$install }
  if (($runtime.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
      ($runtime.Parent.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Linked release directory' }
  $identity = @(git -C $repo rev-parse --path-format=absolute --git-common-dir HEAD --abbrev-ref HEAD)
  if ($LASTEXITCODE -ne 0 -or $identity.Count -ne 3 -or
      [IO.Path]::GetFullPath($identity[0]) -ne (Join-Path $service.Parent.FullName '.git') -or
      $identity[1] -cnotmatch '^[0-9a-f]{40}$' -or $identity[1].Substring(0,12) -cne $runtime.Name -or
      $identity[2] -cne 'HEAD') { throw 'Admin preview requires the installed detached release' }
  # Reject duplicate keys before ConvertFrom-Json can collapse them.
  if ((Get-Item -LiteralPath $binding -Force).Length -gt 16384) { throw 'Oversized admin preview binding' }
  $bytes = [IO.File]::ReadAllBytes($binding)
  $json = [Text.UTF8Encoding]::new($false,$true).GetString($bytes).TrimStart([char]0xfeff)
  $quoted = '"(?:[^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"'
  if ($v2) {
    $pair = '"(authorizationFile|authorizationSha256|trustFile|trustSha256)"\s*:\s*' + $quoted
    if ($json -cnotmatch ("\A\s*\{\s*$pair(?:\s*,\s*$pair){3}\s*\}\s*\z")) { throw 'Expected four admin v2 fields' }
    $keys = @([regex]::Matches($json,$pair) | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique)
    if ($keys.Count -ne 4) { throw 'Duplicate admin v2 fields' }
    $config = $json | ConvertFrom-Json
    if ($config.authorizationFile -eq $config.trustFile) { throw 'Admin v2 files must be separate' }
    foreach ($prefix in @('authorization','trust')) {
      $file = $config.($prefix + 'File')
      $digest = $config.($prefix + 'Sha256')
      Assert-AdminV2File $file
      $separator = [IO.Path]::DirectorySeparatorChar
      foreach ($root in @($ProjectRoot,$service.Parent.FullName)) {
        $directory = [IO.Path]::GetFullPath($root).TrimEnd($separator) + $separator
        if ($file.StartsWith($directory,[StringComparison]::OrdinalIgnoreCase)) { throw 'Admin v2 files must be external' }
      }
      if ($digest -cnotmatch '\A[a-f0-9]{64}\z' -or
          (Get-InstallDigest ([IO.File]::ReadAllBytes($file))) -cne $digest) { throw 'Admin v2 digest mismatch' }
    }
    return $config
  }
  if ($install) {
    $fileField = '"authorizationFile"\s*:\s*' + $quoted
    $hashField = '"authorizationSha256"\s*:\s*"[a-f0-9]{64}"'
    if ($json -cnotmatch ("\A\s*\{\s*(?:$fileField\s*,\s*$hashField|$hashField\s*,\s*$fileField)\s*\}\s*\z")) {
      throw 'Expected only authorizationFile and authorizationSha256'
    }
    $config = $json | ConvertFrom-Json
    $preview = $config.authorizationFile
  } else {
    if ($json -cnotmatch ('\A\s*\{\s*"previewFile"\s*:\s*' + $quoted + '\s*\}\s*\z')) {
      throw 'Expected a single previewFile field'
    }
    $preview = ($json | ConvertFrom-Json).previewFile
  }
  Assert-PreviewFile $preview -Install:$install
  $separator = [IO.Path]::DirectorySeparatorChar
  foreach ($root in @($ProjectRoot,$repo)) {
    $prefix = [IO.Path]::GetFullPath($root).TrimEnd($separator) + $separator
    if ($preview.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase)) { throw 'Preview material must be external' }
  }
  if ($preview -eq $binding) { throw 'Preview material must be separate from its binding' }
  if ($install) {
    $raw = [IO.File]::ReadAllBytes($preview)
    if ((Get-InstallDigest $raw) -cne $config.authorizationSha256) { throw 'Admin authorization digest mismatch' }
    $auth = [Text.UTF8Encoding]::new($false,$true).GetString($raw) | ConvertFrom-Json
    if ($auth.protocol -cne 'admin-environment/v1' -or $auth.target -cne 'admin' -or $auth.mode -cne 'production' -or
        $auth.firstInstall -isnot [bool] -or !$auth.firstInstall -or $auth.noHistory -isnot [bool] -or !$auth.noHistory -or
        $null -ne $auth.previous -or $null -ne $auth.migrationOwner -or
        'previous' -cnotin $auth.PSObject.Properties.Name -or 'migrationOwner' -cnotin $auth.PSObject.Properties.Name) {
      throw 'Expected production admin first installation without migrations'
    }
    Assert-PreviewFile $auth.driver -Install
    foreach ($root in @($ProjectRoot,$repo)) {
      $prefix = [IO.Path]::GetFullPath($root).TrimEnd($separator) + $separator
      if ($auth.driver.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase)) { throw 'Admin driver must be external' }
    }
    if ((Get-InstallDigest ([IO.File]::ReadAllBytes($auth.driver))) -cne $auth.driverSha256) {
      throw 'Admin driver digest mismatch'
    }
    $env:RELEASE_PUBLISHER_ADMIN_INSTALL_PIN = Get-InstallDigest $bytes
  } else {
    $env:RELEASE_PUBLISHER_ADMIN_PREVIEW = $preview
  }
}

$adminV2 = Set-AdminPreviewBinding

$logDir = Join-Path $repo '.service'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$logFile = Join-Path $logDir 'release-console.log'

$env:RELEASE_PUBLISHER_PORT = [string]$Port
$env:RELEASE_PUBLISHER_HOST = $BindAddress
$env:RHOSPITAL_PROJECT_ROOT = $ProjectRoot
if ([string]::IsNullOrWhiteSpace($env:RHOSPITAL_RELEASE_AUTH_TOKEN_FILE)) {
  $registeredAuthTokenFile = [Environment]::GetEnvironmentVariable('RHOSPITAL_RELEASE_AUTH_TOKEN_FILE', 'User')
  if ([string]::IsNullOrWhiteSpace($registeredAuthTokenFile)) {
    $registeredAuthTokenFile = [Environment]::GetEnvironmentVariable('RHOSPITAL_RELEASE_AUTH_TOKEN_FILE', 'Machine')
  }
  if (-not [string]::IsNullOrWhiteSpace($registeredAuthTokenFile)) {
    $env:RHOSPITAL_RELEASE_AUTH_TOKEN_FILE = $registeredAuthTokenFile
  }
}

Set-Location $repo
while ($true) {
  Add-Content -Path $logFile -Value "[$(Get-Date -Format o)] starting RHospital Release Console on ${BindAddress}:$Port"
  if ($null -eq $adminV2) {
    node server.js *>> $logFile
  } else {
    try {
      $env:RELEASE_PUBLISHER_ADMIN_V2_FILE = $adminV2.authorizationFile
      $env:RELEASE_PUBLISHER_ADMIN_V2_SHA256 = $adminV2.authorizationSha256
      $env:RELEASE_PUBLISHER_ADMIN_TRUST_FILE = $adminV2.trustFile
      $env:RELEASE_PUBLISHER_ADMIN_TRUST_SHA256 = $adminV2.trustSha256
      node server.js *>> $logFile
    } finally {
      $env:RELEASE_PUBLISHER_ADMIN_V2_FILE = $null
      $env:RELEASE_PUBLISHER_ADMIN_V2_SHA256 = $null
      $env:RELEASE_PUBLISHER_ADMIN_TRUST_FILE = $null
      $env:RELEASE_PUBLISHER_ADMIN_TRUST_SHA256 = $null
    }
  }
  $exitCode = if ($null -eq $LASTEXITCODE) { 1 } else { $LASTEXITCODE }
  Add-Content -Path $logFile -Value "[$(Get-Date -Format o)] release console exited with code $exitCode; restarting in $RestartDelaySeconds seconds"
  Start-Sleep -Seconds $RestartDelaySeconds
  if ($null -ne $adminV2) {
    $next = Set-AdminPreviewBinding
    if ($null -eq $next -or $next.authorizationFile -cne $adminV2.authorizationFile -or
        $next.authorizationSha256 -cne $adminV2.authorizationSha256 -or $next.trustFile -cne $adminV2.trustFile -or
        $next.trustSha256 -cne $adminV2.trustSha256) { throw 'Admin v2 binding changed' }
  }
}
