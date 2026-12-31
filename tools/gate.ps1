<#
  tools/gate.ps1 — the single allowed gate entry point for this repo (CODER may run:
  powershell -NoProfile -File tools/gate.ps1 [-Check])

  -Check : syntax-check every .js/.mjs under js/ tests/ test/ tools/ (no product code touched)
  default: run the test suite via node test/run.mjs

  Deliberately narrow: runs only this repo's own runner, writes nothing, touches no product data.
#>
param([switch]$Check)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function NodeExe {
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $candidates = @(
    (Join-Path $env:ProgramFiles 'nodejs\node.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'nodejs\node.exe'),
    '/usr/local/bin/node',
    '/usr/bin/node',
    '/opt/homebrew/bin/node'
  )
  foreach ($c in $candidates) {
    if ($c -and (Test-Path $c)) { return $c }
  }
  throw 'node not found: install Node.js or add it to PATH'
}

$node = NodeExe

if ($Check) {
  $targets = @()
  foreach ($d in @('js', 'tests', 'test', 'tools')) {
    $p = Join-Path $root $d
    if (Test-Path $p) {
      $targets += Get-ChildItem $p -Recurse -File -Include *.js, *.mjs -ErrorAction SilentlyContinue
    }
  }
  $bad = 0
  foreach ($f in $targets) {
    & $node --check $f.FullName 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) {
      $out = & $node --check $f.FullName 2>&1 | Out-String
      Write-Output ("SYNTAX FAIL  " + $f.FullName.Substring($root.Length + 1))
      Write-Output ($out.Trim())
      $bad++
    }
  }
  Write-Output ("checked " + $targets.Count + " files, " + $bad + " failed")
  exit $(if ($bad) { 1 } else { 0 })
}

$runner = Join-Path $root 'test\run.mjs'
if (-not (Test-Path $runner)) {
  Write-Output 'gate: test/run.mjs not found yet'
  exit 1
}
& $node $runner
$code = $LASTEXITCODE
Write-Output ("gate exit code: " + $code)
exit $code
