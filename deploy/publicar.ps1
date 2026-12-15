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

function Get-DireccionTunel {
    for ($i = 0; $i -lt 45; $i++) {
        $logs = (docker compose logs tunnel 2>&1) | Out-String
        $encontradas = [regex]::Matches($logs, 'https://[a-z0-9-]+\.trycloudflare\.com')
        # La última es la del arranque actual: los logs conservan las de arranques anteriores.
        if ($encontradas.Count -gt 0) { return $encontradas[$encontradas.Count - 1].Value }
        Start-Sleep -Seconds 2
    }
    throw 'El túnel no mostró su dirección. Revisa: docker compose logs tunnel'
}

function Test-Backend([string]$Direccion, [int]$Intentos) {
    # Un túnel nuevo tarda unos segundos en ser visible en internet.
    for ($i = 0; $i -lt $Intentos; $i++) {
        try {
            if ((Invoke-WebRequest -Uri "$Direccion/health" -UseBasicParsing -TimeoutSec 10).StatusCode -eq 200) { return $true }
        } catch {
            Start-Sleep -Seconds 3
        }
    }
    return $false
}

$url = Get-DireccionTunel
if (-not (Test-Backend $url 10)) {
    # Si el backend se recreó (por ejemplo, tras reiniciar Docker Desktop), el túnel viejo pierde la
    # conexión con el balanceador. Se recrea (no basta "restart": conserva el túnel viejo) y se lee la
    # dirección nueva en sus logs, que empiezan vacíos.
    Write-Host '    El túnel no llega al backend; recreándolo...'
    docker compose --profile publico up -d --force-recreate tunnel 2>&1 | Out-Null
    Test-Paso 'docker compose up --force-recreate tunnel'
    $url = Get-DireccionTunel
    if (-not (Test-Backend $url 30)) { throw "El backend no responde a través del túnel ($url)." }
}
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
