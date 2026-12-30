@echo off
rem Instalador de la web de Videojuegos: un solo archivo, sin descomprimir nada. Se puede repetir sin miedo.
rem Descarga la web de GitHub y, si falta, Node.js de su web oficial. No toca Steam ni lo que hayas apuntado.
rem Las lineas de arriba abren PowerShell, que ejecuta lo que hay debajo de la marca.
title Instalar Videojuegos
set "YO=%~f0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$t = [IO.File]::ReadAllText($env:YO); & ([scriptblock]::Create($t.Substring($t.LastIndexOf('#POWERSHELL'))))"
set "SALIDA=%ERRORLEVEL%"
echo.
if not defined VJ_PRUEBA pause
exit /b %SALIDA%

#POWERSHELL
$ErrorActionPreference = 'Stop'
# Las variables VJ_… solo se usan en las pruebas
function Get-Ajuste($nombre, $normal) { $valor = [Environment]::GetEnvironmentVariable("VJ_$nombre"); if ($valor) { $valor } else { $normal } }
$origen = Get-Ajuste 'ORIGEN' 'https://raw.githubusercontent.com/nizsm/Web_Videojuegos'
$origenNode = Get-Ajuste 'ORIGEN_NODE' 'https://nodejs.org/dist/latest-v24.x'
$nodeInstalado = Get-Ajuste 'NODE' "$env:ProgramFiles\nodejs\node.exe"
$escritorio = Get-Ajuste 'ESCRITORIO' ([Environment]::GetFolderPath('Desktop'))
$puerto = 3211

function Write-Paso($texto) { Write-Host "`n$texto" -ForegroundColor Cyan }
function Get-Huella($archivo) { (Get-FileHash -LiteralPath $archivo -Algorithm SHA256).Hash.ToLower() }
# Con el curl de Windows. Con -Barra se ve cuánto lleva
function Save-Archivo($direccion, $archivo, [switch]$Barra) {
  New-Item -ItemType Directory -Force (Split-Path $archivo -Parent) | Out-Null
  $modo = if ($Barra) { '--progress-bar' } else { '--silent' }
  & "$env:SystemRoot\System32\curl.exe" --fail --location --retry 2 $modo --output $archivo $direccion
  if ($LASTEXITCODE) { throw 'No se ha podido descargar. Comprueba que tienes internet y prueba otra vez.' }
}

$temporal = Join-Path ([IO.Path]::GetTempPath()) "Web_Videojuegos_$PID"
try {
  Write-Paso '1 de 4. Buscando Steam'
  $steam = (Get-ItemProperty 'HKCU:\Software\Valve\Steam' -ErrorAction SilentlyContinue).SteamPath
  if (-not $steam) { $steam = Join-Path ${env:ProgramFiles(x86)} 'Steam' }
  $steam = Get-Ajuste 'STEAM' $steam
  if (-not (Test-Path -LiteralPath (Join-Path $steam 'userdata'))) { throw 'No encuentro Steam. Instálalo, entra con tu cuenta y abre este archivo otra vez.' }
  Write-Host 'Encontrado'

  Write-Paso '2 de 4. Descargando la web'
  # version.json dice cuál es la última versión y la huella de cada archivo: si alguno no llega bien, no se instala nada
  Save-Archivo "$origen/main/web/version.json" "$temporal\version.json"
  $version = [IO.File]::ReadAllText("$temporal\version.json") | ConvertFrom-Json
  foreach ($archivo in $version.archivos.PSObject.Properties) {
    if ($archivo.Name -notmatch '^(publico/)?\w[\w .-]*$') { throw 'La versión publicada no es válida.' }
    Save-Archivo "$origen/v$($version.version)/web/$([Uri]::EscapeUriString($archivo.Name))" "$temporal\$($archivo.Name)"
    if ((Get-Huella "$temporal\$($archivo.Name)") -ne $archivo.Value) { throw "«$($archivo.Name)» no ha llegado bien. No se ha cambiado nada: prueba otra vez." }
  }
  Write-Host "Versión $($version.version)"

  # Si ya estaba instalada, el icono del escritorio dice dónde. Si no, en tu carpeta de usuario
  $icono = Join-Path $escritorio 'Videojuegos.lnk'
  $shell = New-Object -ComObject WScript.Shell
  $carpeta = Get-Ajuste 'CARPETA' (Join-Path $env:USERPROFILE 'Web_Videojuegos')
  if (Test-Path -LiteralPath $icono) {
    $destino = $shell.CreateShortcut($icono).TargetPath
    if ($destino -and (Split-Path $destino -Leaf) -eq 'Abrir Videojuegos.cmd' -and (Test-Path -LiteralPath $destino)) { $carpeta = Split-Path $destino -Parent }
  }

  Write-Paso '3 de 4. Preparando Node.js, el programa que hace funcionar la web'
  $nodePropio = Join-Path $carpeta 'node\node.exe'
  if ((Test-Path -LiteralPath $nodeInstalado) -or (Test-Path -LiteralPath $nodePropio)) { Write-Host 'Ya lo tienes' }
  else {
    # La versión portátil: un solo archivo, dentro de la carpeta de la web. No se instala nada en Windows
    $tipo = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'win-arm64' } else { 'win-x64' }
    Write-Host 'Descargándolo de nodejs.org (unos 90 MB)...'
    Save-Archivo "$origenNode/SHASUMS256.txt" "$temporal\huellas.txt"
    Save-Archivo "$origenNode/$tipo/node.exe" "$temporal\node.exe" -Barra
    $linea = Get-Content -LiteralPath "$temporal\huellas.txt" | Where-Object { $_ -match "\s$tipo/node\.exe$" }
    if (-not $linea -or (Get-Huella "$temporal\node.exe") -ne ($linea -split '\s+')[0]) { throw 'Node.js no ha llegado bien. Prueba otra vez.' }
    New-Item -ItemType Directory -Force (Split-Path $nodePropio -Parent) | Out-Null
    Move-Item -LiteralPath "$temporal\node.exe" -Destination $nodePropio
  }

  Write-Paso '4 de 4. Instalando'
  # Si la web está abierta, se cierra para poder cambiarla (solo la nuestra: node con servidor.js, y su vigilante)
  $abierta = Get-NetTCPConnection -LocalPort $puerto -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($abierta) {
    $proceso = Get-CimInstance Win32_Process -Filter "ProcessId=$($abierta.OwningProcess)"
    foreach ($p in $proceso, (Get-CimInstance Win32_Process -Filter "ProcessId=$($proceso.ParentProcessId)")) {
      if ($p -and $p.Name -eq 'node.exe' -and $p.CommandLine -match 'servidor\.js') { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
    }
    Start-Sleep 1
  }
  foreach ($nombre in @($version.archivos.PSObject.Properties.Name) + 'version.json') {
    $sitio = Join-Path $carpeta $nombre
    New-Item -ItemType Directory -Force (Split-Path $sitio -Parent) | Out-Null
    Copy-Item -LiteralPath "$temporal\$nombre" -Destination $sitio -Force
  }
  $acceso = $shell.CreateShortcut($icono)
  $acceso.TargetPath = Join-Path $carpeta 'Abrir Videojuegos.cmd'
  $acceso.WorkingDirectory = $carpeta
  $acceso.WindowStyle = 7
  $acceso.Save()
  Write-Host "La web está en: $carpeta"

  Write-Host "`n¡Listo! Desde ahora, ábrela con el icono «Videojuegos» del escritorio." -ForegroundColor Green
  if (-not $env:VJ_PRUEBA) { Invoke-Item -LiteralPath $icono }
} catch {
  Write-Host "`nNo se ha podido terminar: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
} finally {
  if (Test-Path -LiteralPath $temporal) { Remove-Item -LiteralPath $temporal -Recurse -Force }
}
