# Plan: Spec 009 (despliegue con Cloudflare)

## 1. Arquitectura

```
Navegador ──HTTPS──▶ Cloudflare Pages (CDN)  ──▶ archivos estáticos del frontend
                         │
                         └─ /api/*  función de Pages ──HTTPS──▶ *.trycloudflare.com
                                                                    │ (túnel saliente)
                                              PC del autor: cloudflared ──▶ edge (nginx) ──▶ gateway ──▶ servicios
```

- **Mismo origen (RF-36):** `frontend/.env.production` deja `VITE_API_URL` vacío, así que el build de
  producción llama a `/api/...`. En desarrollo sigue usando `http://localhost:8000`.
- **Función (RF-37):** `frontend/functions/api/[[path]].ts` reenvía la petición a `BACKEND_URL` con la misma
  ruta y consulta. Corta a los 7 s (antes que el límite de 8 s del frontend) y, si falla, responde `502` con
  la cabecera `X-Raddan-Tunnel: down` (RNF-41). No usa `503`, porque el servicio de medios ya lo usa para
  "YouTube no disponible". `apiFetch` convierte esa respuesta en `BackendUnavailableError`, que el frontend ya
  anuncia como error de conexión. La lógica vive en `frontend/functions/proxy.ts`, que se prueba con Vitest
  sin Cloudflare.
- **Túnel (RF-38):** servicio `tunnel` con la imagen oficial `cloudflare/cloudflared`, perfil `publico`,
  comando `tunnel --no-autoupdate --url http://edge:8000`. No publica puertos (RNF-39). La dirección
  `https://*.trycloudflare.com` cambia cada vez que el túnel se reinicia; por eso el script la vuelve a leer.

## 2. Script de publicación (RF-39)

`deploy/publicar.ps1` (PowerShell, porque el autor usa Windows):

1. `docker compose --profile publico up -d`.
2. Espera hasta 60 s a que los logs del túnel muestren la dirección y verifica que `/api/.../health`
   responda a través de ella.
3. Guarda la dirección como secreto `BACKEND_URL` del proyecto de Pages con
   `wrangler pages secret put` (se pasa por la entrada estándar, nunca en la línea de comandos).
4. Compila el frontend y lo publica con `wrangler pages deploy`. Los cambios de variables de Pages solo se
   aplican en un despliegue nuevo, por eso se publica siempre.
5. Muestra el link público.

## 3. CI/CD (RF-40)

Nuevo job `deploy` en `ci.yml`: corre solo en `push` a `main`, después de los jobs de pruebas y E2E, y solo
si existen los secretos `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID` (RNF-40). Compila y ejecuta
`wrangler pages deploy`. `BACKEND_URL` queda guardado en el proyecto de Pages, así que el CI no lo necesita.

## 4. Riesgos

| Riesgo | Mitigación |
|---|---|
| Uso abusivo de la IA desde el link público | Tope mensual de 5 USD en la consola de Anthropic; *rate limiting* del gateway; sin saldo, Raddan sigue con reglas |
| El *rate limiting* por IP ve a todos los usuarios con la IP del túnel | Aceptado para la demostración: actúa como límite global, lo que también protege el costo |
| La PC se apaga | La página sigue abriendo (CA-27.3); se vuelve a publicar con el script |
