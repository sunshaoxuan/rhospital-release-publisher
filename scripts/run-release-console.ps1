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
function Assert-PreviewFile([string]$File) {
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
    $write = [Security.AccessControl.FileSystemRights]'Write,Delete,ChangePermissions,TakeOwnership'
    foreach ($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])) {
      if ($rule.AccessControlType -eq 'Allow' -and ($rule.FileSystemRights -band $write) -and
          $rule.IdentityReference.Value -in @('S-1-1-0','S-1-5-11','S-1-5-32-545','S-1-5-32-546')) {
        throw 'Preview file grants broad write access'
      }
    }
  }
}

function Set-AdminPreviewBinding {
  if ($Port -ne 8787 -or $repo -cne [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))) { return }
  $runtime = [IO.DirectoryInfo]$repo
  if ($runtime.Name -cnotmatch '^[0-9a-f]{12}$' -or $runtime.Parent.Name -cne 'releases' -or
      $runtime.Parent.Parent.Name -cne '.service') { return }
  $service = $runtime.Parent.Parent
  $binding = Join-Path $service.FullName 'admin-preview-8787.json'
  if (![IO.Directory]::GetFileSystemEntries($service.FullName,'admin-preview-8787.json').Length) { return }
  if ((Test-Path Env:RELEASE_PUBLISHER_ADMIN_PREVIEW) -or (Test-Path Env:RELEASE_PUBLISHER_ADMIN_AUTHORIZATION)) {
    throw 'Conflicting admin preview or execution configuration'
  }
  Assert-PreviewFile $binding
  if (($runtime.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
      ($runtime.Parent.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Linked release directory' }
  $identity = @(git -C $repo rev-parse --path-format=absolute --git-common-dir HEAD --abbrev-ref HEAD)
  if ($LASTEXITCODE -ne 0 -or $identity.Count -ne 3 -or
      [IO.Path]::GetFullPath($identity[0]) -ne (Join-Path $service.Parent.FullName '.git') -or
      $identity[1] -cnotmatch '^[0-9a-f]{40}$' -or $identity[1].Substring(0,12) -cne $runtime.Name -or
      $identity[2] -cne 'HEAD') { throw 'Admin preview requires the installed detached release' }
  # Reject duplicate keys before ConvertFrom-Json can collapse them.
  if ((Get-Item -LiteralPath $binding -Force).Length -gt 16384) { throw 'Oversized admin preview binding' }
  $json = [IO.File]::ReadAllText($binding,[Text.UTF8Encoding]::new($false,$true))
  if ($json -cnotmatch '\A\s*\{\s*"previewFile"\s*:\s*"(?:[^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"\s*\}\s*\z') {
    throw 'Expected a single previewFile field'
  }
  $preview = ($json | ConvertFrom-Json).previewFile
  Assert-PreviewFile $preview
  $separator = [IO.Path]::DirectorySeparatorChar
  foreach ($root in @($ProjectRoot,$repo)) {
    $prefix = [IO.Path]::GetFullPath($root).TrimEnd($separator) + $separator
    if ($preview.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase)) { throw 'Preview material must be external' }
  }
  if ($preview -eq $binding) { throw 'Preview material must be separate from its binding' }
  $env:RELEASE_PUBLISHER_ADMIN_PREVIEW = $preview
}

Set-AdminPreviewBinding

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
  node server.js *>> $logFile
  $exitCode = if ($null -eq $LASTEXITCODE) { 1 } else { $LASTEXITCODE }
  Add-Content -Path $logFile -Value "[$(Get-Date -Format o)] release console exited with code $exitCode; restarting in $RestartDelaySeconds seconds"
  Start-Sleep -Seconds $RestartDelaySeconds
}
