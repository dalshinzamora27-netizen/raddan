# Spec 009, RF-39 (CA-28.1): publica Raddan en internet con un solo comando.
#   1. Levanta el stack de Docker con el túnel de Cloudflare (perfil "publico").
#   2. Espera la dirección del túnel y comprueba que el backend responda a través de él.
#   3. Guarda esa dirección como secreto BACKEND_URL del proyecto de Cloudflare Pages.
#   4. Compila el frontend y lo publica en Pages (los secretos nuevos solo se aplican en un despliegue nuevo).
#
# Uso, desde la raíz del repositorio:  powershell -ExecutionPolicy Bypass -File deploy\publicar.ps1
# Requisitos: Docker Desktop abierto y "npx wrangler login" hecho una vez.

param([string]$Proyecto = 'raddan')

$ErrorActionPreference = 'Stop'
$raiz = Split-Path $PSScriptRoot -Parent
Set-Location $raiz

function Test-Paso([string]$Que) {
    if ($LASTEXITCODE -ne 0) { throw "Falló: $Que (código $LASTEXITCODE)" }
}

Write-Host '1/4 Levantando el backend y el túnel...' -ForegroundColor Cyan
docker compose --profile publico up -d
Test-Paso 'docker compose up'

Write-Host '2/4 Esperando la dirección del túnel...' -ForegroundColor Cyan
$url = $null
for ($i = 0; $i -lt 45 -and -not $url; $i++) {
    $logs = (docker compose logs tunnel 2>&1) | Out-String
    $encontradas = [regex]::Matches($logs, 'https://[a-z0-9-]+\.trycloudflare\.com')
    # La última es la del arranque actual: los logs conservan las de arranques anteriores.
    if ($encontradas.Count -gt 0) { $url = $encontradas[$encontradas.Count - 1].Value } else { Start-Sleep -Seconds 2 }
}
if (-not $url) { throw 'El túnel no mostró su dirección. Revisa: docker compose logs tunnel' }

# Un túnel nuevo tarda unos segundos en ser visible en internet.
$listo = $false
for ($i = 0; $i -lt 30 -and -not $listo; $i++) {
    try {
        $respuesta = Invoke-WebRequest -Uri "$url/health" -UseBasicParsing -TimeoutSec 10
        $listo = $respuesta.StatusCode -eq 200
    } catch {
        Start-Sleep -Seconds 3
    }
}
if (-not $listo) { throw "El backend no responde a través del túnel ($url)." }
Write-Host "    Túnel listo: $url"

Write-Host '3/4 Configurando la dirección del backend en Cloudflare Pages...' -ForegroundColor Cyan
# Por archivo y no por tubería: PowerShell 5.1 agrega caracteres al pasar texto a otro programa.
$archivo = Join-Path $env:TEMP 'raddan-pages-secret.json'
[IO.File]::WriteAllText($archivo, (@{ BACKEND_URL = $url } | ConvertTo-Json -Compress), (New-Object Text.UTF8Encoding $false))
try {
    npx wrangler pages secret bulk $archivo --project-name $Proyecto
    Test-Paso 'wrangler pages secret bulk'
} finally {
    Remove-Item $archivo -ErrorAction SilentlyContinue
}

Write-Host '4/4 Compilando y publicando el frontend...' -ForegroundColor Cyan
Push-Location frontend
try {
    npm run build
    Test-Paso 'npm run build'
    npx wrangler pages deploy dist --project-name $Proyecto --branch main --commit-dirty=true
    Test-Paso 'wrangler pages deploy'
} finally {
    Pop-Location
}

Write-Host ''
Write-Host "Raddan está en internet: https://$Proyecto.pages.dev" -ForegroundColor Green
Write-Host 'Deja esta computadora encendida con Docker Desktop abierto mientras se use.'
