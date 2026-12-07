# Spec 005: Mensajes por WhatsApp

| Campo | Valor |
|---|---|
| Estado | Borrador (prioridad baja: se implementa si sobra tiempo) |
| Versión | 1.0 |
| Fecha | 2026-12-07 |
| Depende de | `specs/004-usuarios/spec.md` (requiere cuenta para los contactos) |

## 1. Objetivo

Que el usuario principal pueda preparar un mensaje de WhatsApp a un contacto solo con la voz.

## 2. Contexto técnico y limitación

- WhatsApp no ofrece una API para que una página web envíe mensajes en nombre de una persona.
- Sí permite abrir un chat con el mensaje **ya escrito** mediante un enlace `https://wa.me/<número>?text=<mensaje>`.
- **Limitación:** WhatsApp exige que el envío final se confirme dentro de WhatsApp. Esto se documenta
  en el informe como limitación de la plataforma, no del sistema.

## 3. Historias de usuario y criterios de aceptación

### HU-18: Contactos (acompañante)
- **CA-18.1** El acompañante registra contactos con un nombre corto ("mamá", "Luis") y un número con
  código de país, desde la pantalla de configuración.
- **CA-18.2** Los contactos se guardan como favoritos de tipo `contacto` (spec 004).

### HU-19: Preparar un mensaje por voz
- **CA-19.1** Cuando el usuario dice "Raddan, manda un WhatsApp a mamá diciendo que llego tarde",
  Raddan responde "Mensaje para mamá: 'llego tarde'. ¿Lo envío? Di sí o no".
- **CA-19.2** Si el usuario dice "sí", se abre WhatsApp en una pestaña nueva con el chat y el mensaje listos.
- **CA-19.3** Si dice "no" o "cancela", no se abre nada y Raddan confirma "Mensaje cancelado".
- **CA-19.4** Si el contacto no existe, Raddan dice "No tengo a [nombre] en tus contactos" y lee los contactos disponibles.

## 4. Requerimientos funcionales

| ID | Requerimiento | Historias |
|---|---|---|
| RF-23 | El servicio de asistente reconoce `whatsapp_enviar` y extrae `contacto` y `mensaje` | HU-19 |
| RF-24 | El frontend busca el contacto entre los favoritos, pide confirmación y arma el enlace `wa.me` con el mensaje codificado | HU-19 |

## 5. Requerimientos no funcionales

| ID | Categoría | Requerimiento | Cómo se verifica |
|---|---|---|---|
| RNF-25 | Privacidad | Los números de teléfono solo los ve su dueño y no se registran en el historial de comandos | Prueba de integración |
| RNF-26 | Seguridad | El mensaje se codifica en la URL (`encodeURIComponent`) para evitar inyección | Prueba unitaria |
