# Spec 009: Despliegue en internet con Cloudflare

| Campo | Valor |
|---|---|
| Estado | Implementada |
| Versión | 1.0 |
| Fecha | 2026-12-14 |
| Depende de | `specs/constitucion.md` (frontend estático desde una CDN, DNS y CDN con Cloudflare), specs 004 y 006 (gateway, balanceador, CI) |

## 1. Problema

Raddan solo funcionaba en `localhost`: nadie fuera de la computadora del autor podía usarlo, y el
reconocimiento de voz del navegador exige HTTPS fuera de `localhost`. La constitución pide servir el
frontend desde una CDN con Cloudflare. El dominio propio dependía del GitHub Student Pack, que fue
rechazado, y el proyecto no tiene presupuesto para un servidor en la nube.

## 2. Solución

1. **Frontend en Cloudflare Pages:** los archivos estáticos se sirven desde la CDN de Cloudflare, con HTTPS,
   en el subdominio gratuito `*.pages.dev`.
2. **Backend detrás de Cloudflare Tunnel:** el stack de Docker Compose sigue en la computadora del autor y
   se publica con un túnel saliente (`cloudflared`), sin abrir puertos ni alquilar un servidor.
3. **Mismo origen:** una función de Pages reenvía `/api/*` al túnel. El navegador solo habla con
   `*.pages.dev`, así que no hace falta CORS y la dirección del túnel nunca queda escrita en el frontend.
4. **Un solo comando** levanta el stack, el túnel y publica la versión actual.

## 3. Historias de usuario y criterios de aceptación

### HU-27: Usar Raddan desde cualquier lugar
**Como** usuario principal o acompañante, **quiero** abrir Raddan con un link de internet, **para** usarlo
sin instalar nada y desde cualquier computadora con Chrome o Edge.

- **CA-27.1** La página abre en `https://<proyecto>.pages.dev` con HTTPS válido, y el micrófono funciona.
- **CA-27.2** Buscar videos, buscar en internet, leer una página, la IA y las cuentas funcionan desde el
  link público igual que en local.
- **CA-27.3** Si el backend está apagado, la página abre igual y Raddan dice que no puede conectarse, en
  lugar de quedarse "pensando".

### HU-28: Publicar con un solo comando
**Como** autor, **quiero** publicar Raddan con un comando, **para** prepararlo rápido el día de la
presentación.

- **CA-28.1** Un script levanta el stack con el túnel, espera su dirección, la configura en Pages y publica
  el frontend. Al terminar muestra el link público.
- **CA-28.2** Cada push a `main` con las pruebas en verde publica el frontend en Pages desde GitHub Actions,
  si el repositorio tiene configurados los secretos de Cloudflare.

## 4. Requerimientos funcionales

| ID | Requerimiento | Origen |
|---|---|---|
| RF-36 | El frontend de producción llama a la API con rutas relativas (`/api/...`) | HU-27 |
| RF-37 | Una función de Pages reenvía `/api/*` al backend indicado en la variable `BACKEND_URL`, con el mismo método, cabeceras y cuerpo | HU-27 |
| RF-38 | El servicio `tunnel` de Docker Compose (perfil `publico`) abre un túnel de Cloudflare hacia el balanceador | HU-27 |
| RF-39 | El script de publicación configura `BACKEND_URL` en Pages y despliega el frontend | HU-28 |
| RF-40 | El CI despliega el frontend en Pages después de las pruebas, solo en `main` | HU-28 |

## 5. Requerimientos no funcionales

| ID | Categoría | Requerimiento | Cómo se verifica |
|---|---|---|---|
| RNF-39 | Seguridad | Sin puertos abiertos en el router ni IP pública expuesta: el túnel es una conexión saliente | Revisión de la configuración |
| RNF-40 | Seguridad | Ningún secreto en el repositorio ni en el frontend: la dirección del túnel vive en Pages y el token de Cloudflare en los secretos de GitHub | Búsqueda de secretos en el repositorio |
| RNF-41 | Disponibilidad | Si el túnel no responde, la función devuelve `502` con la cabecera `X-Raddan-Tunnel: down` en menos de 8 s, y el frontend lo trata como backend no disponible (no como el `503` de YouTube) | Pruebas unitarias de la función y del cliente HTTP |
| RNF-42 | Costo | Todo el despliegue usa planes gratuitos; el gasto de la IA queda limitado por el tope mensual de la consola de Anthropic | Revisión de los planes |

## 6. Fuera de alcance y limitaciones

- **Dominio propio:** se usa el subdominio gratuito `*.pages.dev`. Si más adelante se consigue un dominio,
  basta con agregarlo a Pages y cambiar el túnel rápido por uno con nombre.
- **Disponibilidad 24/7:** el backend solo responde mientras la computadora del autor esté encendida con
  Docker. El túnel rápido de Cloudflare es para pruebas y demostraciones, no para producción.
- **Pruebas de carga contra internet:** siguen fuera de alcance (spec 006), por los límites del túnel rápido.
