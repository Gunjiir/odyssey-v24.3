param()

$base = Split-Path -Parent $MyInvocation.MyCommand.Definition
$envFile = Join-Path $base "..\.env"

Write-Host "Starting backend..."
Start-Process -FilePath npm.cmd -ArgumentList "run","dev" -WorkingDirectory $base -RedirectStandardOutput "$base\dev.out.log" -RedirectStandardError "$base\dev.err.log"

Write-Host "Starting worker..."
Start-Process -FilePath npm.cmd -ArgumentList "run","worker" -WorkingDirectory $base -RedirectStandardOutput "$base\worker.out.log" -RedirectStandardError "$base\worker.err.log"

Start-Sleep -Seconds 2

Write-Host "Running smoke test (tolerant)..."
npm.cmd run smoke

Write-Host "Dev harness launched (backend, worker, smoke). Ctrl+C to stop."
