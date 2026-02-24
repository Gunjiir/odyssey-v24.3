$ErrorActionPreference = "SilentlyContinue"
$logPath = "c:\Users\Terry\Downloads\odyssey-v12-master\odyssey-v12-master\.logs\order-monitor.log"
$conn = "postgresql://odyssey:odyssey@127.0.0.1:5432/odyssey"
$psql = "C:\Program Files\PostgreSQL\16\bin\psql.exe"
$state = @{}

"[$(Get-Date -Format s)] monitor started" | Add-Content -Path $logPath

for ($i = 0; $i -lt 3600; $i++) {
  $sql = "SELECT id || '|' || COALESCE(""orderNumber"",'(pending)') || '|' || status || '|' || to_char(""createdAt"",'YYYY-MM-DD HH24:MI:SS') FROM ""Order"" ORDER BY ""createdAt"" DESC LIMIT 30;"
  $rows = $sql | & $psql -At $conn
  foreach ($row in $rows) {
    if (-not $row) { continue }
    $parts = $row -split "\|", 4
    if ($parts.Count -lt 4) { continue }
    $id = $parts[0]
    $num = $parts[1]
    $status = $parts[2]
    $created = $parts[3]
    if (-not $state.ContainsKey($id)) {
      $state[$id] = $status
      "[$(Get-Date -Format s)] NEW order=$num id=$id status=$status created=$created" | Add-Content -Path $logPath
    } elseif ($state[$id] -ne $status) {
      $prev = $state[$id]
      $state[$id] = $status
      "[$(Get-Date -Format s)] UPDATE order=$num id=$id $prev -> $status" | Add-Content -Path $logPath
    }
  }
  Start-Sleep -Seconds 2
}

"[$(Get-Date -Format s)] monitor stopped" | Add-Content -Path $logPath
