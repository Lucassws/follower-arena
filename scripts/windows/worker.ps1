# Inicia o worker e grava a saída em logs\worker.log (usado pela tarefa agendada do Windows).
$ErrorActionPreference = "Continue"
$root = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$logs = Join-Path $root "logs"
New-Item -ItemType Directory -Force $logs | Out-Null
$log = Join-Path $logs "worker.log"

# Mantém o log pequeno: acima de 10 MB vira worker.old.log
if ((Test-Path $log) -and (Get-Item $log).Length -gt 10MB) {
  Move-Item $log (Join-Path $logs "worker.old.log") -Force
}

Set-Location $root
"`n===== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') iniciando worker =====" | Out-File $log -Append -Encoding utf8
& npm.cmd run worker *>> $log
exit $LASTEXITCODE
