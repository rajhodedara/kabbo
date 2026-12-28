param(
  [Parameter(Mandatory)]
  [int] $MatrixProcessId,
  [string[]] $RetryTrial
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$matrix = Get-CimInstance Win32_Process -Filter "ProcessId = $MatrixProcessId"
if ($matrix.Name -ne 'node.exe' -or $matrix.CommandLine -notmatch 'run-local-load-matrix\.mjs') {
  throw 'Expected the process ID of the local load matrix launcher'
}

Add-Type @'
using System.Runtime.InteropServices;
public static class KabboLoadPower {
  [DllImport("kernel32.dll")]
  public static extern uint SetThreadExecutionState(uint flags);
}
'@

if ([KabboLoadPower]::SetThreadExecutionState(2147483649) -eq 0) {
  throw 'Windows rejected the temporary system power request'
}

try {
  Push-Location $root
  try {
    Write-Output "Holding a temporary system power request for matrix process $MatrixProcessId"
    Wait-Process -Id $MatrixProcessId -ErrorAction SilentlyContinue
    if ($RetryTrial.Count) {
      node scripts/run-local-load-matrix.mjs @RetryTrial
      exit $LASTEXITCODE
    }
  } finally {
    Pop-Location
  }
} finally {
  [void][KabboLoadPower]::SetThreadExecutionState(2147483648)
}
