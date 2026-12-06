<#
  Faz o worker iniciar sozinho com o Windows (tarefa agendada do seu usuário, sem janela).

    powershell -ExecutionPolicy Bypass -File scripts\windows\instalar-worker.ps1
    powershell -ExecutionPolicy Bypass -File scripts\windows\instalar-worker.ps1 -AcordarAs 19:50

  -AcordarAs  (opcional) acorda o PC do modo suspensão todo dia nesse horário, um pouco antes da partida.
              Precisa de "Permitir temporizadores de ativação" ligado nas opções de energia do Windows.

  Para remover: scripts\windows\remover-worker.ps1
#>
param([string]$AcordarAs)

$ErrorActionPreference = "Stop"
$taskName = "Follower Arena Worker"
$launcher = Join-Path $PSScriptRoot "worker.ps1"

if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) { throw "Node.js/npm não encontrado. Instale o Node.js 22+." }
if (-not (Test-Path (Join-Path $PSScriptRoot "..\..\.env"))) { Write-Warning "Arquivo .env não encontrado na raiz: o worker não vai conseguir falar com o Supabase." }

$action = New-ScheduledTaskAction -Execute "powershell.exe" `
  -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$launcher`""

$triggers = @(New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME)
if ($AcordarAs) { $triggers += New-ScheduledTaskTrigger -Daily -At $AcordarAs }

$settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew `
  -WakeToRun:([bool]$AcordarAs)

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $triggers -Settings $settings `
  -Description "Follower Arena: partidas diárias e vídeos" -Force | Out-Null
Start-ScheduledTask -TaskName $taskName

Write-Host "✔ Worker instalado e iniciado. Ele liga sozinho sempre que você entrar no Windows."
if ($AcordarAs) { Write-Host "  O PC também vai acordar da suspensão todo dia às $AcordarAs." }
Write-Host "  Log: logs\worker.log · Status: painel → Dashboard (Worker online)"
