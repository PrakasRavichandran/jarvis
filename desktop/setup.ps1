$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot
function Install-PackageId([string] $packageId) {
    & winget install --exact --id $packageId --accept-package-agreements --accept-source-agreements
    if ($LASTEXITCODE -ne 0 -and $LASTEXITCODE -ne -1978335189) { throw "Install $packageId and retry setup." }
}
$launcher = (Get-Command py -ErrorAction SilentlyContinue).Source
$installed = if ($launcher) { (& $launcher -0p | Out-String) } else { "" }
if ($installed -notmatch "3\.12" -and !(Test-Path "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe") -and !(Test-Path "$env:ProgramFiles\Python312\python.exe")) {
    Install-PackageId "Python.Python.3.12"
}
$python312 = @("$env:LOCALAPPDATA\Programs\Python\Python312\python.exe", "$env:ProgramFiles\Python312\python.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($python312) { & $python312 -m venv .venv } else { & py -3.12 -m venv .venv }
if ($LASTEXITCODE -ne 0) { throw "Python 3.12 environment creation failed." }
$venv = ".\.venv\Scripts\python.exe"
& $venv -m pip install -r requirements.txt
if ($LASTEXITCODE -ne 0) { throw "Python package installation failed." }
$ollama = (Get-Command ollama -ErrorAction SilentlyContinue).Source
if (!$ollama) {
    $ollama = "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe"
    if (!(Test-Path $ollama)) { Install-PackageId "Ollama.Ollama" }
}
if (!(Get-Command espeak-ng -ErrorAction SilentlyContinue) -and !(Test-Path "$env:ProgramFiles\eSpeak NG\espeak-ng.exe")) {
    Install-PackageId "eSpeak-NG.eSpeak-NG"
}
$env:OLLAMA_HOST = "127.0.0.1:11434"
try { $null = Invoke-RestMethod "http://127.0.0.1:11434/api/tags" -TimeoutSec 3 } catch {
    Start-Process -FilePath $ollama -ArgumentList "serve" -WindowStyle Hidden
    Start-Sleep -Seconds 3
}
& $ollama pull gemma3:4b
if ($LASTEXITCODE -ne 0) { throw "Ollama model download failed." }
& $venv -c "from assistant import DATA; from faster_whisper.utils import download_model; download_model('small', output_dir=str(DATA / 'whisper-small'))"
if ($LASTEXITCODE -ne 0) { throw "Speech model download failed." }
& $venv -c "from voice import espeak; from assistant import DATA; from faster_whisper import WhisperModel; espeak(); WhisperModel(str(DATA / 'whisper-small'), device='cpu', compute_type='int8', local_files_only=True); print('Offline voice assets ready.')"
if ($LASTEXITCODE -ne 0) { throw "Voice asset check failed." }
