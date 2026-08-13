# SL-PMO-013 — Conexión asistida de Facebook, Instagram y TikTok

| Campo | Valor |
|-------|-------|
| Código | SL-PMO-013 |
| Versión | 1.0 |
| Estado | **Decidido e implementado** |
| Fecha | 12 de agosto de 2026 |
| Responsable | Simplia — Producto y Tecnología |
| Audiencia | Dirección, Gerencia |
| Detalle técnico | `docs/integraciones/CANALES_DE_CHATWOOT.md`, `CLAUDE.md` |
| Relacionados | `SL-PMO-011` (prueba vs pago), `SL-PMO-008` (Chatwoot self-hosted) |

## Control documental

| Versión | Fecha | Cambio |
|---------|-------|--------|
| 1.0 | 2026-08-12 | Decisión inicial y su implementación. |

---

## 1. Contexto

`/integraciones` solo conocía dos canales (Telegram y Sitio web). El objetivo comercial era llegar a los seis por los que un negocio recibe mensajes: **Sitio web, Telegram, WhatsApp, Facebook, Instagram y TikTok**, todos ellos de pago salvo el Telegram de la prueba gratuita.

## 2. El hecho técnico que condiciona la decisión

Chatwoot **no permite crear canales de Facebook, Instagram ni TikTok por API**. Verificado leyendo su código fuente (`Api::V1::Accounts::InboxesController`, `config/routes.rb`), no su documentación:

> `POST /inboxes` acepta únicamente `web_widget`, `api`, `email`, `line`, `telegram`, `whatsapp` y `sms`.

Esos tres canales se dan de alta con un handshake OAuth que ejecuta **el propio Chatwoot con su App de Meta**. El login de Facebook, además, solo funciona desde los dominios declarados en esa app, que no son los nuestros.

**WhatsApp sí es creable por API** — es el único canal de Meta que lo es — pegando las credenciales de Meta Cloud API del propio negocio.

## 3. Decisión

1. **WhatsApp: autoservicio completo.** El negocio pega número, Phone Number ID, Business Account ID y token permanente. Chatwoot valida contra Meta antes de crear, así que unas credenciales incorrectas no dejan un canal a medias.
2. **Facebook, Instagram y TikTok: conexión asistida.** La tarjeta existe y muestra el estado real del canal; el negocio pulsa «Solicitar conexión» y Simplia lo conecta. La solicitud es un **ticket de soporte de los que ya existen** (número SUP, SLA, correo interno, seguimiento en *Ayuda → Mis solicitudes*): cero mecanismos nuevos.
3. **Todos los canales nuevos son de pago.** La prueba gratuita mantiene lo de SL-PMO-011: solo Telegram, tope de 1. El control es el **403 del backend**, no el candado de la interfaz.

## 4. Alternativas descartadas

| Alternativa | Por qué no |
|---|---|
| **Meta App propia de Simplia** | Exige App Review de Meta y verificación de negocio (semanas de dependencia externa). Y sobre todo: `SL-PMO-008` ya advierte que **una sola app de Meta para todos los clientes es un punto único de falla regulatorio** — si Meta la suspende por el comportamiento de un cliente, caen los canales de todos. En Chatwoot Cloud, además, la página debe estar suscrita al webhook de la app *de Chatwoot*, así que un token emitido por la nuestra no serviría. |
| **Enviar al negocio a la interfaz de Chatwoot** | El negocio nunca ve Chatwoot. Es un principio del producto. |
| **Dejarlos como «Próximamente»** | No dice nada útil sobre un canal que quizá ya está conectado y funcionando. |

## 5. Decisiones de alcance que acompañan a la principal

- **Se listan todos los inboxes, no una lista blanca.** El inbox de WhatsApp que Simplia provisiona a mano era **invisible** para el negocio. Además, un canal nuevo de Chatwoot aparece solo, sin esperar un despliegue nuestro.
- **Salud por canal con tres señales reales** (proveedor, inbox, actividad) y **sin infraestructura nueva**: se reutiliza el monitoreo de proveedores que ya existía. Cuando no hay evidencia, el estado es «Sin verificar»; nunca se afirma «Operativo» por defecto.
- **Reconexión sin borrar el inbox**, para no perder conversaciones.

## 6. Impacto comercial

- Los seis canales quedan visibles y explicados para todo negocio de pago, incluidos los tres que conecta Simplia.
- El trabajo manual de Simplia queda **encauzado y medido**: cada conexión asistida es un ticket con SLA, no un correo suelto.
- Si en el futuro se decide asumir el coste y el riesgo de una Meta App propia, la decisión es reversible sin tocar la interfaz: bastaría cambiar esos canales de `assisted` a `self_service` en el catálogo.

## 7. Aceptación

- [x] Los seis canales aparecen en `/integraciones` con su estado.
- [x] El inbox de WhatsApp provisionado por Simplia es visible y no borrable por el negocio.
- [x] Un canal desconocido de Chatwoot se muestra en «Otros canales» en vez de desaparecer.
- [x] El gate de pago responde 403 desde el backend (verificado en producción).
- [x] «Solicitar conexión» genera un ticket de soporte con número SUP.
- [ ] Conexión real de un WhatsApp Cloud API con credenciales de un negocio (requiere una cuenta real de WhatsApp Business).
