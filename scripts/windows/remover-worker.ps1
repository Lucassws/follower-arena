# Remove a tarefa agendada do worker (para de iniciar com o Windows).
$ErrorActionPreference = "Stop"
$taskName = "Follower Arena Worker"
if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) {
  Stop-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
  Write-Host "✔ Worker removido da inicialização do Windows."
} else {
  Write-Host "O worker não estava instalado."
}
