# Correo y calendario: Google + Microsoft 365

> Versión simple para el cliente: `docs/onboarding-cliente/guias-simples-integraciones/GUIA_GMAIL.html` y `GUIA_OUTLOOK.html`.

> **Mandato MCP de Google (1-feb-2027):** no afecta a este módulo y no hay que migrar nada. Google exige que los agentes usen sus servidores MCP, pero su servidor de Gmail **no tiene herramienta de envío** (solo crea borradores) y ambos servidores siguen en Developer Preview. La sanción declarada es quedar en las cuotas del Standard Tier, donde ya estamos y muy por debajo. **Microsoft 365 no tiene mandato equivalente**, así que es la cobertura si Google endurece. Análisis completo y revisión fijada para enero de 2027: [`MANDATO_MCP_GOOGLE_WORKSPACE_2027.md`](MANDATO_MCP_GOOGLE_WORKSPACE_2027.md).

## Alcance

SimpliaLeads permite que cada negocio conecte Google y/o Microsoft 365 para las superficies que usa el bot:

- Correo del asistente: Gmail u Outlook (`Mail.Send`).
- Calendario y reuniones: Google Calendar + Meet o Outlook Calendar + Teams.

Los proveedores no son excluyentes. Un negocio puede enviar correos por Outlook y crear reuniones en Google Calendar, o cualquier combinación donde el proveedor activo esté conectado.

## Explicacion para el negocio

La configuracion no depende del correo del cliente final. Depende de la cuenta desde la que el asistente va a operar:

- Si el negocio elige Outlook como correo del asistente, los correos salen desde la cuenta Microsoft 365 conectada y pueden llegar a Gmail, Outlook, Yahoo, correos corporativos o cualquier destinatario valido.
- Si el negocio elige Gmail como correo del asistente, los correos salen desde la cuenta Google conectada y tambien pueden llegar a cualquier destinatario valido.
- Si el negocio elige Microsoft como calendario, las reuniones se crean en Outlook Calendar y el enlace generado es de Teams.
- Si el negocio elige Google como calendario, las reuniones se crean en Google Calendar y el enlace generado es de Google Meet.

Por eso la UI separa dos decisiones:

- Correo del asistente: cuenta que envia notificaciones, confirmaciones y otros correos automaticos del negocio.
- Calendario y reuniones: cuenta donde se crean, actualizan o eliminan reuniones, y proveedor del enlace de videollamada.

Ejemplos validos:

- Correo por Outlook y reuniones por Teams.
- Correo por Gmail y reuniones por Google Meet.
- Correo por Outlook y reuniones por Google Meet.
- Correo por Gmail y reuniones por Teams.

La unica regla es que el proveedor elegido para cada superficie debe estar conectado antes de activarlo.

## Entregabilidad de Outlook

La conexion de Microsoft 365 tiene dos niveles de validacion distintos:

- Prueba tecnica: Graph acepta el `refresh_token`, `POST /me/sendMail` responde 202, Outlook guarda el mensaje en enviados, y Calendar/Teams crea eventos.
- Entrega real: el servidor del destinatario acepta el correo y no lo rebota por reputacion, politica, autenticacion o configuracion DNS.

Que la prueba tecnica pase no garantiza entregabilidad final. En produccion, el negocio no debe operar con el dominio temporal `*.onmicrosoft.com` como remitente principal. Ese dominio sirve para validar OAuth, permisos, buzón, Calendar y Teams, pero es mas fragil para entrega real y puede rebotar ante algunos destinos.

Evidencia real observada durante QA:

- Remitente: `justin.gomezcoello@simplia9182.onmicrosoft.com`.
- Graph acepto el envio por `sendMail`.
- Teams creo correctamente la reunion.
- El correo a `justin.gomezcoello@simpliaconsulting.com` reboto con:
  - `550 5.7.708 Service unavailable. Access denied, traffic not accepted from this IP`
  - `AS(7910)`
  - `dkim=none`
  - `dmarc=none`
  - `header.from=simplia9182.onmicrosoft.com`
- El correo a `cristian.gomezcoello@udla.edu.ec` tambien reboto con el mismo patron:
  - `550 5.7.708 Service unavailable. Access denied, traffic not accepted from this IP`
  - `AS(7230)`
  - servidor de Microsoft 365: `DM6PR20MB3082.namprd20.prod.outlook.com`

Interpretacion: no es un problema de SimpliaLeads ni prueba que el destinatario no exista. Microsoft acepto el envio, pero la ruta de salida del tenant fue rechazada despues por reputacion/politica de IP. Al repetirse contra dos dominios distintos, debe tratarse como problema de entregabilidad del tenant/remitente `onmicrosoft.com`, no como incidente aislado del dominio destino. Este error es especialmente comun en tenants nuevos, dominios temporales `onmicrosoft.com`, remitentes sin DKIM/DMARC y cuentas que aun no tienen historial de envio.

Para produccion, antes de validar correos reales del bot:

- Agregar y verificar el dominio propio del negocio en Microsoft 365 Admin Center.
- Usar un buzon del dominio propio, no solo `usuario@tenant.onmicrosoft.com`.
- Configurar DNS de correo del dominio:
  - SPF con Microsoft 365 autorizado.
  - DKIM habilitado desde Microsoft 365.
  - DMARC publicado.
  - MX correcto si Microsoft 365 sera el proveedor principal del dominio.
- Hacer una prueba a por lo menos:
  - un correo Gmail externo,
  - un correo corporativo externo,
  - un correo interno del negocio.
- Revisar rebotes NDR. Si aparece `550 5.7.708`, tratarlo como incidente de entregabilidad/reputacion del tenant o dominio, no como fallo de OAuth.

La guia para el negocio debe decirlo asi: `onmicrosoft.com` permite probar que la integracion funciona, pero la salida final de correos debe hacerse desde el dominio verificado del negocio.

## Modelo operativo

- El onboarding sigue teniendo 3 requisitos obligatorios. El requisito antes llamado “Google Calendar y Gmail” ahora es “Correo y calendario del negocio”.
- Google queda como default para negocios existentes porque `organization_integration_providers` puede no tener fila y n8n usa `coalesce(..., 'google')`.
- La gestión permanente vive en `/integraciones?tab=correo` una vez que el negocio ya está activo.
- Microsoft usa una app Azure por negocio en v1. El Redirect URI debe registrarse como plataforma Web, no SPA.

## Backend

- Secretos por organización en Vault:
  - `google_calendar_client_id`
  - `google_calendar_client_secret`
  - `google_oauth_refresh_token`
  - `microsoft_client_id`
  - `microsoft_client_secret`
  - `microsoft_tenant_id`
  - `microsoft_oauth_refresh_token`
- `public.organization_integration_providers` guarda los proveedores activos:
  - `email_provider`
  - `calendar_provider`
- `organization-integrations-api` valida que no se active un proveedor desconectado.
- `microsoft-oauth-callback` intercambia el `code` con Microsoft Graph, guarda el refresh token y registra el buzón conectado en metadata.
- `microsoft-oauth-callback` debe desplegarse con `--no-verify-jwt`, igual que `google-calendar-oauth-callback`, porque Microsoft redirige al callback sin `Authorization` header. Si se despliega con JWT activo, el usuario ve `UNAUTHORIZED_NO_AUTH_HEADER` antes de que el código del callback pueda validar el `state`.

## n8n

`Resolve Business` resuelve secretos Google, secretos Microsoft y providers activos en cada ejecución. `Variables` propaga esos campos; los nodos no deben leer directo de `Resolve Business`.

Los nodos de correo bifurcan dentro del mismo `Code`:

- Google: Gmail API, igual que antes.
- Microsoft: `POST https://graph.microsoft.com/v1.0/me/sendMail`.

En `reuniones`, `Create an event` y `Delete an event` bifurcan por `calendar_provider`. La rama Microsoft crea eventos con:

- `isOnlineMeeting: true`
- `onlineMeetingProvider: 'teamsForBusiness'`
- salida normalizada a `hangoutLink`, `htmlLink` y `organizer.email`.

## Wording de la plataforma en la confirmación (bug real, corregido 2026-09-28)

La sección "n8n" de arriba describe correctamente que `Create an event`/`Delete an event` bifurcan por
`calendar_provider` y que la rama Microsoft normaliza la salida a `hangoutLink`/`htmlLink`/`organizer.email`
— eso siempre funcionó bien: el evento y el enlace se crean en la plataforma correcta. Lo que estaba roto
era el TEXTO que el bot y el correo de confirmación le mostraban al cliente: tanto la plantilla del prompt
(`PLANTILLA_CONFIRMACION_REUNION`) como el nodo `EXTRACT_CONFIRMATION_TEMPLATE` de `reuniones.json` tenían
`"Google Meet"` escrito a mano, sin mirar `calendar_provider` — un negocio con Teams conectado seguía
viendo "Plataforma: Google Meet" en el chat y en el correo, aunque el enlace real sí fuera de Teams.

Corregido en 4 puntos (detalle técnico completo en `N8N_WORKFLOW.md` §57): la plantilla usa ahora un bloque
runtime `{{ $('Variables').first().json.calendar_provider === 'microsoft' ? 'Microsoft Teams' : 'Google
Meet' }}`; `RENDER_PROMPT_FROM_DB` admite `calendar_provider`/`email_provider` en su lista blanca de
expresiones runtime; `EXTRACT_CONFIRMATION_TEMPLATE` calcula la plataforma con un nuevo
`getMeetingPlatformLabel()` en vez de un literal; `RESPONSE_CHUNKER_FINAL` ya no exige el substring
"google meet" para conservar la línea "Plataforma: …" al recortar la respuesta final del bot.

**El correo de confirmación quedó corregido de inmediato para todos los negocios** (lee la plataforma en
runtime). **El mensaje del bot en el chat depende del `compiled_prompt` ya publicado** — un negocio que
publicó su prompt antes de este fix sigue diciendo "Google Meet" en el chat hasta que regenere y publique
una versión nueva desde Asistente de Ventas.

Auditado en el mismo pase y descartado como bug: `citas.json` no tiene este problema (cita presencial, la
plantilla nunca menciona plataforma de reunión), y ningún correo de ninguno de los dos workflows muestra
"Gmail"/"Outlook" en texto visible al cliente — la elección de proveedor de correo ya era transparente.

## Riesgos conocidos

- Teams requiere licencia Microsoft 365 con Teams habilitado. Sin eso, Graph puede crear un evento sin poder crear la reunión online o responder 403.
- Algunos tenants exigen consentimiento de administrador para permisos delegados.
- Los client secrets de Azure expiran; el negocio debe reemplazarlos cuando Azure los venza.
- El refresh token de Microsoft puede rotar; v1 no persiste el token rotado desde n8n.
- `*.onmicrosoft.com` no debe considerarse validacion de entregabilidad final. Si un NDR devuelve `550 5.7.708`, la integracion puede estar funcionando aunque el destino rechace el correo por reputacion/politica de Microsoft 365.

## Correo opcional y bloqueado en prueba (2026-10-26)

- Conectar correo y calendario dejó de ser obligatorio en el onboarding de pago. Sin correo, el asistente agenda en modo `no_email`: guarda la cita, pero no crea el evento ni envía correos.
- En la prueba gratuita queda bloqueado, con `PlanLockedOverlay` en la interfaz y un 403 en `save_google_calendar_credential` / `save_microsoft_credential`.
- Al conectarlo desde `/integraciones?tab=correo`, el OAuth vuelve ahí (`_shared/oauth-return.ts`) si el negocio ya está activo.
- Detalle: `docs/onboarding-cliente/CIERRE_POR_PLAN_Y_AGENDAMIENTO_SIN_CORREO.md`.

## La misma conexión envía las Campañas por correo (2026-11-20)

- Las campañas por correo de `/campanas?tab=correo` salen de esta misma conexión, del proveedor activo (`email_provider`). No se pide ninguna credencial nueva. Manual: [`../campaigns/CAMPANAS_POR_CORREO.md`](../campaigns/CAMPANAS_POR_CORREO.md).
- **Google pide además `openid email`** (permisos no sensibles). `google-calendar-oauth-callback` lee `userinfo` y guarda `connectedMailbox`, como ya hacía Microsoft con `/me`. Con eso, Campañas muestra la cuenta remitente y elige el cupo diario (Gmail gratuito o Workspace). Una conexión de Google anterior no tiene cuenta y se le aplica el cupo más bajo hasta que reconecte; el asistente sigue funcionando igual.
- **Una app de Google en estado «Testing» pierde el token a los 7 días**, y eso corta las confirmaciones del asistente y las campañas. La guía de Gmail (paso 6) pide elegir el público «Interno» con Workspace, o «Externo» y luego «Publicar app» con un Gmail. En Campañas se ve como `email_auth_failed`: las campañas se pausan, llega `CMP-EMAIL-PAUSED` y, al reconectar, los dos callbacks limpian el bloqueo en `organization_email_sending_state`.
- Campañas envía a Graph el MIME en base64 (`Content-Type: text/plain`) para poder llevar `List-Unsubscribe`. No contradice la regla de n8n («JSON plano a Microsoft»): esa regla prohíbe mandarle a Graph el JSON de Gmail con `{raw}`.
