# Instalador de la web de Videojuegos. Se abre con «Instalar.cmd». Se puede repetir sin miedo: no toca Steam ni lo que hayas apuntado (data).
# Los parámetros solo se usan en las pruebas.
param([string]$Carpeta, [string]$Escritorio = [Environment]::GetFolderPath('Desktop'), [string]$Steam, [switch]$SinAbrir)
$ErrorActionPreference = 'Stop'
$puerto = 3211

function Write-Paso($texto) { Write-Host "`n$texto" -ForegroundColor Cyan }

try {
  Write-Paso '1 de 4. Buscando Steam'
  if (-not $Steam) { $Steam = (Get-ItemProperty 'HKCU:\Software\Valve\Steam' -ErrorAction SilentlyContinue).SteamPath }
  if (-not $Steam) { $Steam = Join-Path ${env:ProgramFiles(x86)} 'Steam' }
  if (-not (Test-Path -LiteralPath (Join-Path $Steam 'userdata'))) {
    throw 'No encuentro Steam. Instálalo, entra con tu cuenta y abre «Instalar» otra vez.'
  }
  Write-Host "Encontrado: $Steam"

  Write-Paso '2 de 4. Comprobando Node.js, el programa que hace funcionar la web (si Windows pide permiso, di que sí)'
  $node = "$env:ProgramFiles\nodejs\node.exe"
  if (Test-Path -LiteralPath $node) { Write-Host 'Ya lo tienes' }
  else {
    Write-Host 'Instalando...'
    if (Get-Command winget -ErrorAction SilentlyContinue) {
      & winget install --id OpenJS.NodeJS.LTS --exact --source winget --silent --accept-package-agreements --accept-source-agreements | Out-Host
    }
    if (-not (Test-Path -LiteralPath $node)) { throw 'No se pudo instalar Node.js. Descárgalo de nodejs.org, instálalo y abre «Instalar» otra vez.' }
  }

  Write-Paso '3 de 4. Copiando la web'
  # Si ya estaba instalada, el icono del escritorio dice dónde. Si no, en tu carpeta de usuario
  $icono = Join-Path $Escritorio 'Videojuegos.lnk'
  $shell = New-Object -ComObject WScript.Shell
  if (-not $Carpeta -and (Test-Path -LiteralPath $icono)) {
    $destino = $shell.CreateShortcut($icono).TargetPath
    if ((Split-Path $destino -Leaf) -eq 'Abrir Videojuegos.cmd' -and (Test-Path -LiteralPath $destino)) { $Carpeta = Split-Path $destino -Parent }
  }
  if (-not $Carpeta) { $Carpeta = Join-Path $env:USERPROFILE 'Web_Videojuegos' }
  # Si la web está abierta, se cierra para poder cambiarla (solo la nuestra: node con servidor.js, y su vigilante)
  $abierta = Get-NetTCPConnection -LocalPort $puerto -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($abierta) {
    $proceso = Get-CimInstance Win32_Process -Filter "ProcessId=$($abierta.OwningProcess)"
    foreach ($p in $proceso, (Get-CimInstance Win32_Process -Filter "ProcessId=$($proceso.ParentProcessId)")) {
      if ($p -and $p.Name -eq 'node.exe' -and $p.CommandLine -match 'servidor\.js') { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
    }
    Start-Sleep 1
  }
  if ($PSScriptRoot.TrimEnd('\') -ne $Carpeta.TrimEnd('\')) {
    New-Item -ItemType Directory -Force $Carpeta | Out-Null
    foreach ($nombre in 'version.json', 'servidor.js', 'videojuegos.js', 'datos.js', 'instalar.ps1', 'Instalar.cmd', 'Abrir Videojuegos.cmd', 'publico') {
      Copy-Item -LiteralPath (Join-Path $PSScriptRoot $nombre) -Destination $Carpeta -Recurse -Force
    }
  }
  Write-Host "Está en: $Carpeta"

  Write-Paso '4 de 4. Creando el icono «Videojuegos» en el escritorio'
  $acceso = $shell.CreateShortcut($icono)
  $acceso.TargetPath = Join-Path $Carpeta 'Abrir Videojuegos.cmd'
  $acceso.WorkingDirectory = $Carpeta
  $acceso.WindowStyle = 7
  $acceso.Save()

  Write-Host "`n¡Listo! Desde ahora, abre la web con el icono «Videojuegos» del escritorio." -ForegroundColor Green
  if (-not $SinAbrir) { Invoke-Item -LiteralPath $icono }
} catch {
  Write-Host "`nNo se ha podido terminar: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}
