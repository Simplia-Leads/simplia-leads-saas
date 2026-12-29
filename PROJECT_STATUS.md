# Estado del proyecto: SimpliaLeads SaaS

Cómo está hoy el producto y dónde está el detalle de cada cosa. Comprobado contra la base y el repo el 2026-11-06.

- **Comandos:** [README.md](README.md) y `CLAUDE.md`.
- **Bot:** [N8N_WORKFLOW.md](N8N_WORKFLOW.md) y el [manual del asistente](docs/qualification/MANUAL_DEL_ASISTENTE_DE_VENTAS.md).
- **Numeración:** los números de sección son anclas que otros documentos citan. No se renumeran.

**Regla de este documento:** describe lo vigente. Lo reemplazado se borra (git guarda la historia) y los reportes de QA con fecha quedan como evidencia.

## Estado vigente: 6 de noviembre de 2026

- **Clientes:** PRODESEG es un cliente real, en plan de pago. El resto son negocios de prueba y las dos cuentas de demostración de los videos del onboarding.
- **El asistente sigue el flujo que configura cada negocio** y solo afirma lo que el negocio le dio: dirección, precios y coberturas. La plataforma de la reunión sale de su calendario.
- **Lo que recopila se ve en la app:** ficha y recorrido del lead en las tres ventanas de conversación, y «Leads por atender» en Conversaciones.
- **Avisos:** van a los correos que configura el negocio; sin ellos, a su dueño.
- **PRODESEG está en la v6 (2026-11-19, pedido del dueño):** la v5 (la v4 con alias en Seguro Vehicular, datos en varios mensajes y oferta de contacto al mostrar los horarios) **sin pedir datos antes de pasar al equipo**: toda respuesta que deriva pasa directo, porque todavía no se sabe qué datos quieren; se agregan por respuesta en Preguntas filtro cuando lo decidan. **Horario de atención: 18:00 a 09:00 todos los días** (America/Guayaquil), para observarlo de noche antes de pasar a 24/7. **Espera de respuesta: 10 s** (bajó de 20 s el 2026-11-18, a pedido de Jorge; con 20 s la mediana era de 35 s, sin medición nueva). Sin canales conectados todavía desde la plataforma: el siguiente paso es que los conecten en Integraciones → Canales.
- **La v4 (2026-11-12) trajo:** fecha de nacimiento en lugar de edad en el seguro médico, con género y parentesco de cada asegurado; placa o RAMV, o marca, modelo y año, en vehicular; emojis solo en bienvenida y ofertas. La espera de respuesta bajó a 10 s el 2026-11-18, a pedido de Jorge.
- **Segunda prueba de Jorge (conversación 19, 2026-11-18), Plan 6:**
  - **Corregido para todos los negocios:** etiquetas de datos cortadas a 100 caracteres; celular pegado a la cédula; «no quiero reunión»; «que me llame un asesor»; «estoy buscando»; otro producto tras agendar.
  - **Opciones nuevas por negocio**, que PRODESEG decide si enciende:
    - «Otras formas de decirlo» en cada opción del árbol;
    - «Pedir los datos en varios mensajes», en Ajustes → Datos del lead (desde el 2026-11-19, solo un interruptor; el reparto lo decide el código);
    - «Ofrecer contacto con un asesor sin agendar», en Ajustes → Agenda;
    - «Pedir datos antes de pasar al equipo», en cada respuesta que pasa a una persona. No se cobra como SQL, por decisión del dueño. Desde el 2026-11-19 cada salida que pasa al equipo, también «sin respuesta clara», elige sus propios datos; las salidas guardadas antes siguen pidiendo lo mismo hasta que se editen.
  - **Probado en vivo el 2026-11-19** en Prodeseg Test, con la configuración de PRODESEG copiada: 10/10 turnos ([reporte](docs/qa/REPORTE_QA_PLAN6_PRODESEG_TEST_2026-11-19.md)). El mismo día se encendieron en PRODESEG real, a pedido del dueño, como pasaron la prueba: **v5 publicada**, que frente a la v4 solo cambia `runtime_rules`.
- **Plan 7, terminado y probado en vivo el 2026-11-19** ([reporte](docs/qa/REPORTE_QA_PLAN7_PRODESEG_TEST_2026-11-19.md), 15/15 turnos en Prodeseg Test, publicado en la v8): «Sinónimos» explicados, «Pedir los datos en varios mensajes» como interruptor (reparto automático), «Ofrecer contacto sin agendar» con momento recomendado, ejemplos y vista previa, las dos opciones también en el onboarding («Cómo conversa el asistente»), y cada salida que pasa al equipo —también «sin respuesta clara»— con sus propios datos. PRODESEG real quedó en la v6, sin pedir datos antes de pasar al equipo.
- **La batería `run-bot-suite.mjs` no llega al asistente (visto el 2026-11-19):** su conductor llama directo a n8n sin token `?integration=`, sin firma y sin id de entrega, y n8n lo descarta. Mientras tanto, la prueba en vivo se hace con el arnés del widget. Falta repararla para que entre por el widget ([detalle](docs/qa/BATERIA_CONVERSACIONAL.md)).
- **Borrar un negocio con preguntas encadenadas, sin verificar (2026-11-18):** guardar el árbol fallaba según el orden físico de las filas por los `ON DELETE SET NULL` de las salidas. `saveQualifyingTree` ya borra en orden, pero `purge_organization_data` borra por cascada desde la organización y podría toparse con lo mismo. Hay que probarlo en un negocio de prueba antes de que lo encuentre el cron `cleanup-expired-trials` ([detalle](docs/onboarding-cliente/PREGUNTAS_Y_DATOS_POR_RUTA.md) §4).
- **Flujo de campañas: datos fijados de prueba en `Every 5 Minutes`** (vistos en producción el 2026-11-18). El generador `scripts/n8n_followup_campaigns_workflow.mjs` no los conoce, así que regenerar el flujo los quita; no cambian el comportamiento. El `retryOnFail` del reclamo, que también estaba puesto a mano, ya lo pone el generador (2026-12-25, `N8N_WORKFLOW.md` §80).
- **Buffer de mensajes:** la clave de Redis lleva el negocio en citas y reuniones, y un mensaje que es solo un enlace recibe respuesta en los dos.
- **Entrega de mensajes:** durable. El webhook de sincronización guarda cada mensaje entrante en `bot_event_deliveries` y un cron reintenta (`N8N_WORKFLOW.md`). Desde el 2026-12-07 también reentrega un mensaje que n8n aceptó y nunca ejecutó (sin marca y sin respuesta a los 6 min; migración `20261207120000`).
- **Metrovalores: dos canales con el asistente apagado desde el 2026-12-02** («Metrovalores Casa de Valores S.A.», 162082, y «metrovalores», 162396, de Facebook/Instagram). Los apagó un `platform_admin` al probar el interruptor por canal. «Simplialeads» (161679) se volvió a encender el 2026-12-08 (migración `20261208190000`). Falta que el dueño decida si se encienden los otros dos, que responden a clientes reales ([canales](docs/integraciones/CANALES_DE_CHATWOOT.md) §5.3).
- **La base interna de n8n deja de responder unos minutos (visto el 2026-12-05 y el 2026-12-07):** las ejecuciones mueren antes del primer nodo (`timeout exceeded when trying to connect`) y se saltan cerca del 1 % de los turnos de campañas, sobre todo entre las 22:00 y las 00:30 UTC. Sin pérdidas hasta ahora. Causa probable: en 2 vCPU y 4 GB corren 5 Chatwoot de prueba, dos n8n y más, sin límites de memoria. Decidido (2026-12-08 y 2026-12-10): los Chatwoot de prueba se quedan en ese servidor y se apagan cuando no se usan, y el entorno de pruebas no suma otro n8n: usa `n8n-padre`, con su propia carpeta ([capacidad](docs/architecture/CAPACIDAD_Y_RESILIENCIA_N8N.md) §14.2). La memoria no se mide: el dueño lo descartó el 2026-12-12; la señal a vigilar al prender un Chatwoot de prueba son las alertas `timeout exceeded when trying to connect`. También: la base de n8n-padre no tiene respaldos y la imagen es `n8nio/n8n:latest` ([capacidad](docs/architecture/CAPACIDAD_Y_RESILIENCIA_N8N.md) §14.1).
- **Seguridad, arreglo urgente del 2026-12-09:** seis funciones con `verify_jwt = false` aceptaban como si fuera el cron cualquier JWT que solo *dijera* `role: "service_role"`. En `cleanup-expired-trials`, eso alcanzaba para borrar un negocio en prueba con su id. Ahora autorizan con `verifyServiceCaller`: la llave exacta, o una que Supabase Auth confirma ([detalle y evidencia](docs/operacion/ENTORNO_DE_PRUEBAS.md) §9).
- **Seguridad, arreglo urgente del 2026-12-11:** cuatro funciones de cron con `verify_jwt = true` (`send-scheduled-reports`, `send-billing-reminders`, `operational-reminders-sweep`, `archive-onboarding-live-data`) no comprobaban quién las llamaba, y el portón deja pasar la llave pública del navegador. Con ella se podían forzar los reportes programados de todos los negocios. Ahora exigen `verifyServiceCaller`, y la prueba exige que toda función que llama un cron compruebe quién la llama. Desplegado y comprobado: 401 con la llave pública y latidos sanos; falta solo ver el de `billing-send-reminders`, que corre a diario a las 13:00 UTC ([detalle](docs/operacion/ENTORNO_DE_PRUEBAS.md) §9.7).
- **Arreglo urgente del 2026-12-14: borrar un negocio referido por un partner era imposible.** `partner_referrals` colgaba de `organizations` con `on delete restrict` y el purge no toca esa tabla, así que la aprobación de «Eliminar negocio» moría con una violación de llave foránea (nada quedó a medias: la transacción deshizo todo). La llave pasa a `on delete set null` y el nombre del negocio se congela en `partner_referrals.organization_name`, porque el pago al partner es evidencia de dinero que salió. La guarda `organizationPurgeCoverage` ahora también falla ante una llave bloqueante. **Cerrado el mismo día:** con el arreglo vivo se borraron los 4 negocios que se mudan a pruebas (Prodeseg Test, Test 100, Test 4 y testpayhone), quedan los 5 esperados, el referido pagado se conservó con su nombre congelado y el barrido de 116 tablas no dejó ninguna huérfana ([detalle](docs/operacion/BORRADO_DE_NEGOCIO.md) §4 bis, [partners](docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md) §11).
- **Entorno de pruebas, decidido (2026-12-08); su proyecto de Supabase (`fhbprhcqynsqfafceuxk`, 2026-12-11) ya tiene todas las migraciones y sus datos, sin negocios:** a producción van directo solo los arreglos urgentes; lo demás espera en su rama hasta que pruebas funcione ([plan](docs/operacion/ENTORNO_DE_PRUEBAS.md)).
- **Negocios por versión y motor:** [manual](docs/qualification/MANUAL_DEL_ASISTENTE_DE_VENTAS.md) §12. PRODESEG tiene 0 productos cargados.
- **Correos de Auth:** los manda `auth-email-hook`, con parte de texto plano. Si el hook falla, el registro falla, a propósito; se apaga con `hook_send_email_enabled = false`.
- **Tiempo de respuesta:** con 20 s de espera, la mediana de PRODESEG era de 35 s; desde el 2026-11-18 espera 10 s, sin medición nueva todavía. n8n comparte servidor con los Chatwoot de prueba ([capacidad](docs/architecture/CAPACIDAD_Y_RESILIENCIA_N8N.md) §14).
- **Base de datos:** 167 MB (2026-12-09). Supabase Pro desde el 2026-12-09: 8 GB de disco por proyecto. La alerta de capacidad sigue midiendo contra 500 MB hasta «a producción» (migración `20261210120000`, [retención](docs/operacion/RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md) §4.1).
- **Dominio:** `simplialeads.com`, para la app y el correo. `leads.simpliaconsulting.com` redirige (301) y no se apaga, porque hay correos enviados que apuntan ahí.

**Decisiones explícitas de no hacer:** DMARC se queda en `p=none`, y la protección de contraseñas filtradas sigue apagada. Se apagó porque exigía plan Pro; Pro se pagó el 2026-12-09, así que encenderla queda como decisión del dueño (en Auth de cada proyecto).

**Decisiones pendientes del dueño:**

- La consulta legal de Cobros ([SL-PMO-016](docs/cobros/README.md)).

---

## 1. Qué es

Un **sistema de control comercial** sobre Chatwoot y Supabase, no un BI estático. Un negocio se registra, configura con ayuda de IA un asistente que califica y agenda, y su equipo atiende los leads desde el dashboard. Cada negocio está aislado por `organization_id` y `project_id`.

---

## 2. Proyecto Supabase

**Producción:** `imfgvtcqisknzuyzhsur`, el único de este producto.

Otros proyectos, que no son de este SaaS: `bojwhgsmqfybvrikrowp` (landings y partners, leído por `partners-api`) y `knsmqbkdsfhttizaepzv` (uso interno de Simplia).

---

## 3. Arquitectura

### 3.1 Frontend

React con Feature-Sliced Design y Clean Architecture: `domain` → `application` → `infrastructure` → `features`. Reglas de dependencia en `CLAUDE.md`.

`src/features/`: `admin`, `billing`, `campaigns`, `conversations`, `dashboard`, `followup`, `help-center`, `import`, `integrations`, `manual-sale`, `meta-ads`, `navigation`, `onboarding-bre`, `partners`, `payments-onboarding`, `provider-status`, `reporting`, `sales-assistant`, `scoring`, `settings`, `team`.

### 3.2 Base de datos

| Esquema | Tablas | Propósito | Acceso |
|---|---|---|---|
| `public` | 118 | Identidad, negocios, facturación, motor de calificación, tablas vivas del bot | RLS por organización. **Una tabla nueva necesita además su `grant`** |
| `cw` | 42 | Estado de Chatwoot (tablas `_v2`), métricas, reportes, archivo del bot | RLS por organización |
| `bre` | 34 | Onboarding, prompts, árbol, catálogo | Solo `service_role`, por `onboarding-bre-api` |

227 migraciones. Se aplican con `supabase db push`, no con MCP. Las tablas legacy de `cw` ya no existen: lee siempre `_v2`.

### 3.3 Edge Functions

42 funciones en `supabase/functions/` (38 desplegadas en producción; `lead-attend-reminder-sweep` está en pruebas, pendiente de «a producción»). **29 corren con `verify_jwt = false`** (consulta del 2026-12-24) y se redespliegan con `--no-verify-jwt`; la lista se lee del proyecto vivo, nunca de memoria.

En esas funciones nadie verifica la firma antes del código. Su camino de servicio (cron u otra función) se autoriza con `verifyServiceCaller`, nunca por un claim ([seguridad](docs/operacion/ENTORNO_DE_PRUEBAS.md) §9).

Desde la Fase 4 (en producción desde el 2026-12-13), las 17 funciones que llaman los cron (18 con `lead-attend-reminder-sweep`, en pruebas) van siempre sin `verify_jwt` y autorizan con `verifyServiceCaller` ([Fase 4](docs/operacion/ENTORNO_DE_PRUEBAS.md)).

| Área | Funciones |
|---|---|
| Chatwoot | `chatwoot-proxy`, `chatwoot-sync`, `chatwoot-label-webhook`, `chatwoot-repair-conversations`, `bot-delivery-worker` |
| Asistente | `qualification-runtime-api`, `qualification-handoff-dispatcher`, `lead-file-upload-api`, `lead-file-maintenance-api` |
| Onboarding y negocio | `onboarding-bre-api`, `organization-integrations-api`, `invite-organization-member` (invitar, grupos, reenviar invitación, editar nombre y correo, correo para cambiar contraseña), `member-email-change-confirm` (confirmación pública del correo nuevo de una persona del equipo, `--no-verify-jwt`, 2026-12-23), `lead-availability-api` (solicitudes para dejar de recibir leads y reparto), `lead-workflow-api` (bandejas y aprobaciones: acciones de una persona sobre un lead, 2026-12-15), `google-calendar-oauth-callback`, `microsoft-oauth-callback` |
| Cobro | `payments-onboarding-api`, `send-billing-reminders`, `billing-email-webhook`, `cleanup-expired-trials`, `lead-payments-api`, `partners-api` |
| Meta | `meta-capi`, `meta-capi-bot`, `meta-capi-sweeper`, `meta-campaign-insights` |
| Campañas | `campaigns-api` (cuenta de WhatsApp Cloud, plantillas de WhatsApp y de correo, campañas e importación), `campaign-dispatch-worker` (envío por cron de WhatsApp y de correo), `campaign-email-unsubscribe` (baja pública de las campañas por correo, `--no-verify-jwt`) |
| Reportes y correo | `generate-ai-report`, `send-scheduled-reports`, `auth-email-hook`, `marketing-api` |
| Operación | `internal-admin-api`, `support-api`, `provider-status-api`, `archive-onboarding-live-data`, `cron-heartbeat-monitor`, `operational-reminders-sweep`, `lead-attend-reminder-sweep` (recordatorio al asesor por leads sin responder; en pruebas, pendiente de «a producción») |
| Legal | `legal-terms-sync` (recibe los textos legales que se publican en el otro entorno; firmada con `LEGAL_SYNC_SECRET`, `--no-verify-jwt`; solo en pruebas hasta «a producción») |

`_shared/` se empaqueta dentro de cada función: cambiarlo no llega a producción hasta redesplegar las que lo importan.

### 3.4 Marca

Brand V2: [`BRAND_UI_V2.md`](docs/brand/BRAND_UI_V2.md). Correos: [manual integral](docs/email/Manual_Integral_Correos_SimpliaLeads_Brand_V2.md), [Amazon SES](docs/email/MIGRACION_RESEND_A_SES.md) y [entregabilidad](docs/email/ENTREGABILIDAD_Y_SPAM.md).

---

## 4. Cómo se aísla cada negocio

- **Identidad:** `organizations` y `organization_members`. `handle_new_user()` crea o une al negocio al registrarse.
- **Secretos:** `organization_integration_secrets` guarda solo el id de Vault. `set_organization_secret` y `get_organization_secret` son solo de `service_role`; `has_organization_secret` es lo único expuesto a `authenticated`.
- **Datos:** todo por `organization_id`. **Nunca se resuelve un negocio solo por `account_id`:** dos Chatwoot autoalojados numeran igual ([incidente](docs/operacion/INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md)).
- **Token de Chatwoot:** nunca llega al navegador. Pasa por `chatwoot-proxy`.
- **Sesión:** por pestaña ([detalle](docs/operacion/SESION_POR_PESTANA.md)).

---

## 5. Recorrido de un negocio

**Prueba gratuita:** `/register` (Turnstile exigido, correo como identidad) → confirma su correo → configuración inicial → Simplia conecta Chatwoot desde `/admin` → corre la prueba: 120 horas, con 168 para terminar el onboarding y 25 de gracia para pagar. Reglas: `billing_settings.free_trial` y [rollout](docs/guides/FREE_TRIAL_ROLLOUT.md).

**De pago:** `/checkout` (plan, datos de facturación, términos SL-LEGAL-001, pago) → Simplia aprueba → enlace de registro → configuración inicial, que exige solo su clave de OpenAI → Simplia conecta Chatwoot.

**Configuración inicial:** 3 partes (Tu negocio, Tu asistente, Conecta y activa). [Rediseño](docs/onboarding-cliente/REDISENO_ONBOARDING_UI_UX.md), [preguntas y datos por ruta](docs/onboarding-cliente/PREGUNTAS_Y_DATOS_POR_RUTA.md), [cierre por plan](docs/onboarding-cliente/CIERRE_POR_PLAN_Y_AGENDAMIENTO_SIN_CORREO.md).

**Roles:** `platform_admin`, `company_owner`, `company_admin`, `project_admin`, `marketing`, `operator`, `viewer`. Reglas en `src/domain/auth/permissions.ts`. El portal `/admin` tiene además 11 roles internos ([RBAC](docs/admin/RBAC_INTERNO_SIMPLIALEADS.md)).

---

## 6. Onboarding

### 6.1 Un proyecto por negocio

La base admite varios; la interfaz muestra uno. `platform_admin` ve la lista.

### 6.3 Webhooks

Se crean solos: **SimpliaLeads Sync**, hacia `chatwoot-label-webhook`, y **SimpliaLeads Bot**, hacia el flujo del objetivo, con `?integration=<token>` (`_shared/n8n-bot-webhook.ts`). `ensureChatwootWebhook` compara la URL exacta. Al activar también se crean 10 etiquetas y 21 atributos de contacto (`chatwoot-provisioning.ts`).

Chatwoot puede ser Cloud o autoalojado: usa `resolveOrganizationChatwootBaseUrl()` e `isSelfHostedChatwootInstance()`. Los negocios reales usan Chatwoot Cloud.

### 6.4 Conecta y activa

El negocio nunca ve Chatwoot. Lo conecta Simplia en `/admin`, que además copia la configuración de Meta preparada.

| Conexión | Prueba | Pago |
|---|---|---|
| Clave de OpenAI del bot | La pone Simplia | Obligatoria, del cliente |
| Correo y calendario | Bloqueado (modo `demo`) | Opcional (sin él, `no_email`) |
| Telegram, sitio web | Opcionales | No se muestran |
| Meta Ads y CAPI | Bloqueados | Opcionales, en `/integraciones` |

### 6.5 Worker de scraping

`workers/onboarding-bre/`, en Python, con Playwright. Corre como **Cloud Run Job** (`BRE_RUN_MODE=once`), que escala a cero; en local usa `loop`. No puede ser Edge Function: Deno no tiene navegador y el rastreo supera el tiempo límite. Mover este worker a Vultr se evaluó y se difirió ([decisión](docs/architecture/Decision_Tecnica_Vultr_Coolify_para_Onboarding_BRE_Worker_2026-09-16.md)).

---

## 7. Mapa de módulos

| Módulo | Documento |
|---|---|
| Asistente: cómo actúa | [Manual](docs/qualification/MANUAL_DEL_ASISTENTE_DE_VENTAS.md), [mapa](docs/qualification/MAPA_DE_LA_CONVERSACION.md), [contrato](docs/qa/CONTRATO_CONVERSACIONAL.md) |
| Catálogo, RAG y preguntas filtro | [`CATALOGO_RAG_Y_PREGUNTAS_FILTRO.md`](docs/catalogo/CATALOGO_RAG_Y_PREGUNTAS_FILTRO.md) |
| Ajustes y Asistente de Ventas | [`docs/ajustes/`](docs/ajustes/) |
| Definición de SQL | [`DEFINICION_OPERATIVA_SQL_v3.0.md`](docs/ajustes/DEFINICION_OPERATIVA_SQL_v3.0.md) |
| Canales | [`CANALES_DE_CHATWOOT.md`](docs/integraciones/CANALES_DE_CHATWOOT.md) |
| Correo y calendario | [`CORREO_Y_CALENDARIO_MICROSOFT365.md`](docs/integraciones/CORREO_Y_CALENDARIO_MICROSOFT365.md) |
| Meta | [`META_ADS_Y_CAPI.md`](docs/integraciones/META_ADS_Y_CAPI.md) |
| Panel de conversación | [`PANEL_DE_CONVERSACION.md`](docs/conversaciones/PANEL_DE_CONVERSACION.md) |
| Embudo y flujo humano | [`ESTANDAR_EMBUDO_Y_FLUJO_HUMANO.md`](docs/conversaciones/ESTANDAR_EMBUDO_Y_FLUJO_HUMANO.md) |
| Reparto de leads | [`REPARTO_DE_LEADS_POR_PRODUCTO.md`](docs/operacion/REPARTO_DE_LEADS_POR_PRODUCTO.md) |
| Campañas de seguimiento | [`CAMPANAS_DE_SEGUIMIENTO.md`](docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md) |
| Campañas puntuales y plantillas de WhatsApp | [`CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md`](docs/campaigns/CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md) |
| Costos y tarifas de WhatsApp | [`COSTOS_Y_TARIFAS_WHATSAPP.md`](docs/campaigns/COSTOS_Y_TARIFAS_WHATSAPP.md) |
| Marketing interno | [`MARKETING_INTERNO_SIMPLIALEADS.md`](docs/campaigns/MARKETING_INTERNO_SIMPLIALEADS.md) |
| Cobros en el chat | [`docs/cobros/README.md`](docs/cobros/README.md) |
| Ayuda y soporte | [`OPERACION_SOPORTE_SLA_Y_CANALES.md`](docs/help-center/OPERACION_SOPORTE_SLA_Y_CANALES.md), [videos](docs/help-center/PRODUCCION_DE_VIDEOS.md) |
| Monitoreo de proveedores | [`MONITOREO_PROVEEDORES_E_INCIDENTES_SIMPLIALEADS.md`](docs/provider-status/MONITOREO_PROVEEDORES_E_INCIDENTES_SIMPLIALEADS.md) |
| Auditoría de negocio | [`AUDITORIA_ACCIONES_NEGOCIO.md`](docs/admin/AUDITORIA_ACCIONES_NEGOCIO.md) |
| Métricas financieras | [`METRICAS_FINANCIERAS_SIMPLIALEADS.md`](docs/admin/METRICAS_FINANCIERAS_SIMPLIALEADS.md) |
| Partners | [`PARTNERS_PROGRAMA_REFERIDOS.md`](docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md) |
| Legal | [`docs/legal/README.md`](docs/legal/README.md) |
| Borrar un negocio | [`BORRADO_DE_NEGOCIO.md`](docs/operacion/BORRADO_DE_NEGOCIO.md) |
| Observabilidad | [`MANUAL_GRAFANA_SIMPLIALEADS_v1.0.md`](docs/observabilidad/MANUAL_GRAFANA_SIMPLIALEADS_v1.0.md) |
| QA conversacional | [`BATERIA_CONVERSACIONAL.md`](docs/qa/BATERIA_CONVERSACIONAL.md) |
| Todos los documentos | [`docs/README.md`](docs/README.md) |

---

## 8. Secretos

| Secreto | Alcance | Dónde |
|---|---|---|
| `OPENAI_API_KEY` | Global, paga Simplia. IA del onboarding y respaldo de la app | Supabase y GCP Secret Manager |
| `openai_api_key_app` | Por negocio, paga Simplia. Reportes y Asistente de Ventas | Vault |
| `openai_api_key_bot` | Por negocio. Del cliente; en prueba, de Simplia. Bot, clasificador, embeddings y audio | Vault |
| `chatwoot_api_token`, `chatwoot_webhook_secret`, `chatwoot_bot_webhook_secret` | Por negocio | Vault |
| `google_*`, `microsoft_*`, `meta_*` | Por negocio | Vault |
| `BRE_*`, `PAYPHONE_*`, `TURNSTILE_SECRET_KEY` y el correo de SES | Global | Supabase secrets |

Los `VITE_*` públicos están en `.env.production`, versionado a propósito: sin ellos, un build sale sin Faro ni Turnstile y sin ningún error. Los secretos nunca van ahí. Modelo de costos: [`Uso_de_IA_y_Modelo_de_Costos_SimpliaLeads.md`](docs/architecture/Uso_de_IA_y_Modelo_de_Costos_SimpliaLeads.md).

---

## 9. Fuera de alcance, a propósito

### 9.1 Cobro recurrente automático

No existe la recarga tokenizada de PayPhone ([estado](docs/payments-qa/PAYPHONE_GOLIVE_ESTADO.md)). Los períodos cierran solos y se pagan por transferencia o se marcan a mano.

### 9.2 Varios proyectos por negocio

La base lo admite y la interfaz no. Un negocio que quiera otro bot facturado aparte registra otra organización.

### 9.3 Invitar usuarios

Solo el dueño y los administradores del negocio.

---

## 10. Principios

1. Capas: `supabase.from(...)` nunca en un componente de interfaz.
2. Toda tabla o función nueva nace con `organization_id`. Verifica el aislamiento con llamadas reales, no leyendo el SQL.
3. Secretos nunca en el navegador; decide si son globales o por negocio.
4. Configuración por negocio siempre en runtime, nunca en `VITE_*`.
5. Prueba con datos reales desechables y limpia después.
6. Nada de `any` en código nuevo.
7. Identificadores en inglés; lo que ve el usuario, en español.
8. `npm run check` antes de dar algo por terminado.
9. La documentación describe lo vigente y es parte de terminar.

---

## 11. Crons y datos vivos

27 jobs de `pg_cron` en producción; 28 con `lead-attend-reminder-sweep` (`11-59/15`), en pruebas, pendiente de «a producción». La lista real está en `cron.job`. Agenda y latidos: [`CONFIABILIDAD_CRON_Y_SOPORTE.md`](docs/operacion/CONFIABILIDAD_CRON_Y_SOPORTE.md).

| Área | Jobs |
|---|---|
| Chatwoot | `sync-chatwoot-diario`, `reconcile-chatwoot-inventory`, `bot-event-delivery-retry`, `provider-status-chatwoot` |
| Asistente | `qualification-handoff-notifications`, `lead-file-maintenance`, `meta-capi-sweeper` |
| Facturación | `billing-qualified-leads-metering`, `billing-close-due-periods`, `billing-generate-invoices`, `billing-send-reminders`, `billing-suspend-overdue`, `billing-expire-payphone-intents`, `usage-alerts-sweep`, `cleanup-expired-trials` |
| Operación | `send-scheduled-reports`, `marketing-campaign-sender`, `campaign-dispatch-worker`, `support-sla-sweep`, `operational-reminders-sweep`, `approval-requests-expire`, `enforce-admin-session-max-duration`, `partner-rewards-third-period-scan`, `bre-scrape-stall-sweep`, `archive-onboarding-live-data`, `log-retention-sweep`, `cron-heartbeat-monitor`, `lead-attend-reminder-sweep` (en pruebas) |

**`net.http_post` no prueba nada:** el job sale «succeeded» aunque la función falle. Mira `cron_job_heartbeats`. **Una tabla de logs nueva se clasifica** en [`RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md`](docs/operacion/RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md). Al renombrar un job, borra su fila vieja de latidos.

**En vivo y archivo:** el bot lee y escribe `public.n8n_*` y `scheduled_appointments`. `archive-onboarding-live-data` copia a `cw.*`, una vez al día por negocio en su hora local, sin tocar el original.

**Dashboard:** `chatwoot-label-webhook` actualiza `cw.*` en tiempo real y `chatwoot-sync` reconcilia. Si `cw.*` parece vacío, mira primero `cw.sync_runs_v2`. El navegador guarda una copia en IndexedDB.

---

## 12. Bot de n8n

[N8N_WORKFLOW.md](N8N_WORKFLOW.md). Los flujos se versionan en `n8n/workflows/*.json`. El bot y el dashboard comparten Postgres y no se llaman entre sí.

---

## 13. Suscripciones y facturación

Todo es dato en la base: cambiar un plan es un `UPDATE`, no un despliegue.

### 13.1 Planes

Leídos de `public.subscription_plans`:

| Plan | Mes (USD) | SQLs incluidos | SQL extra | WhatsApp incluido | Mensaje extra |
|---|---|---|---|---|---|
| Starter | 149 | 30 | 2.50 | 200 | 0 |
| Growth | 499 | 175 | 2.00 | 1 200 | 0 |
| Scale | 999 | 450 | 1.50 | 3 000 | 0 |

El cargo de onboarding está en `billing_settings.onboarding_fee_options`. **La facturación es por organización, nunca por proyecto.**

### 13.2 Cómo se mide

- **SQLs (v3 desde 2026-12-21):** el SQL cobrable es la salida del árbol de «Qué preguntar antes» hacia la cita, la reunión o el equipo humano (`billing_qualified_leads.rule_source = 'qualified_sql'`, una fila por evento de `qualification_sql_events`). **La frontera es por negocio:** rige desde que ese negocio acepta SL-LEGAL-002 dentro de la app; antes de esa fecha sigue cobrando la v2 (`bot_booking`, la cita que agenda el asistente, una fila por cita; reagendar antes de la fecha anterior no cobra otra vez). En prueba gratuita se registra y no se cobra. Las filas `legacy_label` (regla v1, «primera vez interesado») se conservan; para borrar una, borra también su evento en `cw.conversation_label_events_v2`, o reaparece en 15 minutos. [Definición v3.0](docs/ajustes/DEFINICION_OPERATIVA_SQL_v3.0.md).
- **WhatsApp:** `count_whatsapp_messages`, salientes no privados, en vivo. Los mensajes de un humano también cuentan. El cierre corre desde pg_cron (`auth.role()` nulo): hasta `20261228150000` la guarda de la función lo rechazaba y **todos los períodos cerrados guardaron 0** (Metrovalores tenía 36). Sin efecto en dinero, porque el mensaje extra cuesta $0; las fotos ya cerradas no se reescriben.
- **Cierre:** `close_due_billing_periods()` escribe el snapshot del período y su factura.
- **Cobro mensual** ([SL-PMO-007 v1.2](docs/business/SL-PMO-007_Implementacion_Modulo_Cobranzas_MVP_v1.2.md) §2): avisos con el monto aproximado 7, 3 y 1 día antes; el día del cierre «ya puedes pagar», con tarjeta o transferencia; plazo hasta el día 7; suspensión el día 8. Los días salen de `billing_settings.recurring_dunning` y la app y los correos los calculan con `monthlyPaymentSchedule` (copia exacta TS ↔ Deno). Pagar por adelantado quedó descartado (§2.0).
- **Descuentos recurrentes:** [`CODIGOS_DESCUENTO_INTERNOS.md`](docs/admin/CODIGOS_DESCUENTO_INTERNOS.md). Un neto de 0 nace `waived`.

### 13.3 Identificación fiscal

`tax_id` + `tax_id_country`, sin reglas de país fijas fuera del validador: `EC` valida RUC; los demás, forma genérica. Paridad en `taxIdParity`. La prueba gratuita no pide identificación ([SL-PMO-012](docs/business/SL-PMO-012_Antiabuso_Prueba_Gratuita_Sin_Identificacion_Fiscal_v1.0.md)).

### 13.4 Registro

`handle_new_user()` tiene tres ramas: `platform_admin` (con token de un solo uso, nunca por `user_metadata` directo), invitado y auto-registro. La configuración de Meta se prepara en `organization_pending_meta_configs` hasta que Chatwoot exista.

### 13.5 Portal `/admin`

Módulos: Resumen, Empresas (Suscripciones, Pruebas, Activaciones, Facturas), Finanzas (Planes, Métricas), Soporte, Operación y Seguridad. MFA obligatorio, reautenticación en acciones sensibles y doble aprobación en las críticas.

**Cada `registerApprovalExecutor` nuevo necesita su `action_type` en `decideApprovalRequestByActionType`** (`ApprovalsPanel.tsx`), o «Aprobar» falla. Reconectar un negocio activo: [`CONEXION_CHATWOOT_NEGOCIO_ACTIVO.md`](docs/admin/CONEXION_CHATWOOT_NEGOCIO_ACTIVO.md).

### 13.6 Administrador de plataforma

El primero es `admin@simpliaconsulting.com`.

### 13.7 Checkout

`/checkout` es público y tiene 4 pasos ([gotchas](docs/payments-qa/CHECKOUT_UI_4_PASOS.md)). `checkout_intents` guarda el estado; `payment_intents`, `payment_proofs`, `payment_reviews`, `tax_documents`, `terms_documents` y `terms_acceptances`, el resto. **Toda acción de `payments-onboarding-api` debe estar en su lista** (`paymentsActionsRegistry`). El texto legal se genera desde `docs/legal/` y nunca se escribe a mano.

### 13.8 PayPhone

**Transferencia manual y tarjeta por PayPhone están activas** (`billing_settings.active_payment_provider`). El panel ya autoriza `simplialeads.com`, y el dueño confirmó un pago real con tarjeta. Antes de tocar PayPhone, lee [`PAYPHONE_GOLIVE_ESTADO.md`](docs/payments-qa/PAYPHONE_GOLIVE_ESTADO.md)

**Segunda cuota del onboarding y tarjeta con sesión** (en producción desde el 2026-12-29): Simplia envía a cobrar la segunda cuota desde `/admin`, y el negocio paga desde Facturación la cuota y las mensualidades, con tarjeta (Cajita de PayPhone) o por transferencia. Detalle: [`SEGUNDA_CUOTA_Y_TARJETA_DE_MIEMBROS.md`](docs/payments-qa/SEGUNDA_CUOTA_Y_TARJETA_DE_MIEMBROS.md)..

---

## 14. «Entrar como administrador»

`platform_admin` abre la app real de un negocio. `src/lib/adminViewContext.ts` guarda el objetivo por pestaña (`sessionStorage`, para que la vista sobreviva al volver de PayPhone, Google o Microsoft) y `src/lib/supabase.ts` agrega `x-admin-view-account` y `x-admin-view-organization` solo a `/rest/v1/*` y a las funciones de `ADMIN_VIEW_EDGE_FUNCTIONS`. Una función nueva que respalde una pantalla necesita ese tratamiento, o dará 403 o vacío.

### 14.2 Punto único de control

`public.is_member_of_chatwoot_account()`: todas las políticas de `cw.*` pasan por ella, y con el encabezado restringe a esa cuenta.

### 14.5 Cómo combinar encabezados

Con `new Headers(init?.headers)` y `.set(...)`, nunca `{...headers}`: postgrest-js pasa un `Headers` real y el spread lo vacía, incluida la autorización.

### 14.6 El refresh del token

Corre en segundo plano y vuelve a resolver el perfil. `checkOnboardingStatus` comprueba `getAdminViewTarget()` antes de limpiar `chatwootAccountId`.

### 14.7 Límite conocido

`accessState`, `subscriptionStatus` y `onboardingCompleted` son los del administrador, no los del negocio que está viendo.

---

## 15. Si `cw.*` se ve vacío

`chatwoot-sync` puede morir antes de escribir nada mientras el cron sale «succeeded». Mira `cw.sync_runs_v2`. Si `chatwoot-label-webhook` da 400 justo después de `raw_ingest_v2`, busca escrituras a tablas legacy (`writeLegacy`).

---

## 31. Etiquetas estructurales vacías

En `cw.dashboard_tag_settings` los arreglos activos se guardan como `[]`, y `autoTagGroups` es solo una sugerencia. `normalizeStructuralTagArray` hace que vacío caiga al estándar ([post-mortem](docs/conversaciones/ESTANDAR_EMBUDO_Y_FLUJO_HUMANO.md)). Listas donde vacío es una elección válida conservan el valor.

---

## 32. Historial de migraciones

MCP registra otra versión. Si `db push` se niega: revisa `migration list`, compara el objeto vivo con el archivo y usa `supabase migration repair`, que solo toca metadatos. **Un nombre igual no significa SQL igual.** Un `UPDATE` seguido de `ALTER` en una tabla con trigger diferido necesita `set constraints all immediate`.

---

## 33. Tipado de las Edge Functions

`database.types.ts` se versiona a propósito, y `scripts/typecheck-functions.mjs` es un trinquete: la deuda solo baja. Regenéralo si una migración cambia una tabla que las funciones usan.

---

## Pendiente y planeado

Lo que falta construir o decidir. **Esto no se borra por antiguo:** sale de aquí cuando se construye o se descarta a propósito.

### Producto

| Tema | Qué falta | Detalle |
|---|---|---|
| Cobros en el chat | Sigue en «Próximamente». Faltan visión de comprobantes, flujo de recordatorios y reuniones. Implementar Datafast además de PayPhone: tiene consulta de estado y reembolsos por API. Consulta legal pendiente | [`docs/cobros/README.md`](docs/cobros/README.md), SL-PMO-016 |
| Cotización sin reunión | Pedido de PRODESEG (2026-11-12): que el cliente elija entre agendar o recibir la cotización por correo o WhatsApp. Hoy una respuesta solo lleva a agendar (`qualify`) o a derivar (`handoff`); falta una salida que pida los datos, cierre sin reunión, avise al equipo y cuente como SQL | — |
| Calendario del asesor | Pedido de PRODESEG (2026-11-12): ofrecer solo horas libres en el calendario real del asesor. Hoy los horarios salen de la agenda configurada y de las reservas en `scheduled_appointments`; no se lee Outlook ni Google (haría falta `getSchedule`/free-busy con la conexión que ya existe) | [`agenda-slots.ts`](supabase/functions/_shared/agenda-slots.ts) |
| Dato que depende de otro dato | El motor no puede preguntar algo distinto según lo que el cliente respondió en otro dato (por ejemplo, si no tiene placa, pedir marca, modelo y año). Se resuelve con un solo dato que admite las dos respuestas | — |
| Venta de productos | Tercer objetivo `ventas`. Bloqueado por inventario: validar la reserva con 3 clientes | SL-PMO-017 |
| Campañas por correo: QA en vivo | En producción desde el 2026-11-23 (migración, secreto, funciones y frontend). Falta la QA en vivo, que hará el dueño en Prodeseg Test, incluida la comprobación de que Graph conserva `List-Unsubscribe` (con un negocio de Microsoft, como Test 4). Después, sumar el aviso `CMP-EMAIL-PAUSED` al catálogo de correos con su evidencia (`scripts/docs_generation/build_email_catalog.mjs`) | [`CAMPANAS_POR_CORREO.md`](docs/campaigns/CAMPANAS_POR_CORREO.md) §10 |
| Campañas por correo: consulta legal | Base para escribirles por correo a los leads del dashboard (interés legítimo con oposición, LOPDP art. 16) y alcance de la declaración de consentimiento del Excel | [`CAMPANAS_POR_CORREO.md`](docs/campaigns/CAMPANAS_POR_CORREO.md) §9 |
| Campañas por correo: siguientes pasos | Varios remitentes (alias de Gmail o buzones compartidos de Microsoft; piden permisos más amplios), ver rebotes y respuestas en la app (permiso restringido de Gmail con auditoría CASA) y mover las imágenes de las plantillas a R2 si el egress crece | [`CAMPANAS_POR_CORREO.md`](docs/campaigns/CAMPANAS_POR_CORREO.md) §13 |
| Una etiqueta, bandejas y aprobaciones (gran cambio) | **Todo en pruebas** (fases 1 y 4 a 9, más P-4 en el dashboard; `BANDEJAS_Y_APROBACIONES.md` §8 «Estado en pruebas (2026-12-23)»): migraciones aplicadas hasta `20261224120000`, funciones y app al día con `staging`, `verify:n8n -- --env=pruebas` en verde, y el envío del seguimiento automático desde el Historial encendido (`delivery_enabled = true`; el flujo de campañas de pruebas `BfQRVzHHHIgcBdvi` sigue apagado).<br>**Falta:**<br>• la prueba del dueño en `pruebas.simplialeads.com`: bandejas, aprobaciones, importar y venta manual, y el seguimiento desde el Historial encendiendo ese flujo (humo sin modelo en `CAMPANAS_DE_SEGUIMIENTO.md` «Encendido», paso 4);<br>• una venta que se aprueba después todavía no manda su evento a Meta CAPI;<br>• «a producción»: sale todo junto, con el orden de §8, y la llave del envío por migración cuando las otras piezas ya estén vivas;<br>• los pendientes P2 (fase 10) | [`BANDEJAS_Y_APROBACIONES.md`](docs/operacion/BANDEJAS_Y_APROBACIONES.md) §8 |
| Bandejas: pantallas más claras (2026-12-26, referencia: el HTML de flujo del dueño) | **Parte 1 en `staging` y en pruebas** (PR #150): el canal como logo en las cinco tablas y en Integraciones, las mismas celdas y columnas, un solo mapa de colores, la Ficha por bloques, los botones en «Cerrar la gestión» / «Mover el lead», «Resuelto» con botones de color, los filtros sin «Estado» y con las etiquetas de cada sección, e importar y venta manual **solo para administradores** (candado para el asesor, 403 en `lead-workflow-api`, migración `20261226120000`). **Parte 2 en `staging` y en pruebas** (PR #151, migración `20261226130000`): punto verde de no leídos por persona (`lead_inbox_reads`, `mark_lead_read`, `leads_to_attend` v5), la columna «Ventana» ordenada por cierre, una sola barra de filtros (canal, campaña, producto del catálogo, etiquetas de la sección) en las tres vistas y en Seguimiento, la campaña **solo del anuncio** (`lead_ad_attributions` desde `chatwoot-label-webhook`, rellenada hacia atrás desde `cw.messages_v2`) y «Qué trajo cada campaña» en Tendencias. **Parte 3 en `staging` y en pruebas** (PR #152, migración `20261226140000`): la casilla «Avisarle por correo» en los cuatro diálogos que envían un lead a otra persona y en el reparto, con su ajuste en Ajustes → Notificaciones (`notify_advisor_on_assignment`), el correo `TEAM-LEAD-ASSIGNED` solo a quien lo recibe (`lead_notice_context`, `_shared/lead-assigned-notice.ts`) y la línea de la ventana en el recordatorio. **Parte 4 en `staging` y en pruebas** (PR #153, migración `20261226150000`): «Enviar plantilla» desde la conversación con la ventana de 24 h cerrada, en las tres ventanas de historial, como campaña de un destinatario de origen conversación (`start_conversation_template_send`, `send_conversation_template` en `campaigns-api`, `CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md` §7 ter). **Falta:**<br>• **«A producción» de la parte 2:** decidir `lead_inbox_reads` (omitir: estado de cada persona) y `lead_ad_attributions` (copiar) en `TABLE_PLAN` de `scripts/pruebas/clone-plan.mjs` junto con la foto del catálogo de producción, y regenerar `database.types.ts` (el webhook usa `asUntypedRpcClient` mientras tanto);<br>• completar con Graph el `campaign_id` de las atribuciones rellenadas, que hoy no entran al cruce con Meta (`META_ADS_Y_CAPI.md` §11);<br>• **«A producción» de la parte 3:** redesplegar `lead-workflow-api`, `lead-availability-api` y `lead-attend-reminder-sweep`, y regenerar `database.types.ts` (`lead_notice_context` va por `asUntypedRpcClient` mientras tanto);<br>• **Parte 4:** la prueba en vivo de «Enviar plantilla» cuesta un mensaje de Meta y necesita el visto bueno del dueño; al subirla, redesplegar `campaigns-api` y regenerar `database.types.ts` (`campaigns.origin` y `start_conversation_template_send`, que hoy van con un cast y `asUntypedRpcClient`); | [`BANDEJAS_Y_APROBACIONES.md`](docs/operacion/BANDEJAS_Y_APROBACIONES.md) §5 «Presentación» |
| Simplia dentro de un negocio (2026-12-27, decisión del dueño: «Simplia actúa como el administrador que elige») | **En `staging` y en pruebas** (migración `20261227120000`): «Entrar como administrador» sin pasar por el portal y en una sola petición; «a nombre de» solo con Propietario, Administrador y Administrador de proyecto, con el Propietario ya elegido y el servidor rechazando a un asesor; Aprobaciones a nombre de ese administrador (`decided_actor_user_id`); la configuración inicial con «Volver al portal» y su auditoría en Actividad (`onboarding-bre-api`, 32 acciones); se borró el camino de aprobación sin uso de Importar leads y la venta manual. **Falta, al decir «a producción»:** redesplegar `internal-admin-api`, `onboarding-bre-api`, `lead-workflow-api` y `chatwoot-proxy`, y regenerar `database.types.ts` (`decided_actor_user_id`). | [`PERFILES_DE_ASESOR_EN_LA_APP.md`](docs/operacion/PERFILES_DE_ASESOR_EN_LA_APP.md) §3 bis, [`AUDITORIA_ACCIONES_NEGOCIO.md`](docs/admin/AUDITORIA_ACCIONES_NEGOCIO.md) §3 bis |
| SQL calificado v3: QA | Construido el 2026-12-21 (regla, cobro por negocio, evidencia una fila por SQL, tarjeta de Estrategia, documento SL-LEGAL-002 y el cambio de la sección 13 en SL-LEGAL-001 v1.2 / FUNDADOR100 v1.4), más «Objetar un SQL» el 2026-12-22. **En pruebas desde el 2026-12-22** (comprobado en `fhbprhcqynsqfafceuxk`): migraciones aplicadas, `onboarding-bre-api` y `payments-onboarding-api` redesplegadas y la app publicada. El corte rige desde `2026-12-22 23:05 UTC` y **`qualification_sql_events` sigue en 0 filas**: la regla todavía no ha producido un solo SQL, así que nada de esto está probado contra una conversación real. Falta:<br>• **la corrida de `flujoProdtest`** (`BATERIA_CONVERSACIONAL.md`), que evidencia las cuatro filas de la regla de punta a punta: exige la plantilla de costo y el «aprobado» del dueño, y el horario de atención de Prodeseg Test (09:00–18:00 `America/Guayaquil`);<br>• sede y producto relacionado **no se pueden evidenciar todavía**: ninguna opción del árbol de Prodeseg Test los tiene, y su versión publicada (19 de noviembre) es anterior a esas claves;<br>• la QA en el navegador: que al final de «Qué preguntar antes» se vea el documento como «Aceptados» con su fecha (onboarding y app), que la evidencia liste una fila por SQL con su regla, que «Ver conversación» resalte los mensajes y que una objeción llegue a `/admin` → Soporte. | [`DEFINICION_OPERATIVA_SQL_v3.0.md`](docs/ajustes/DEFINICION_OPERATIVA_SQL_v3.0.md), [`docs/legal/README.md`](docs/legal/README.md) |
| Equipo: nombre, correo y contraseña (2026-12-23): QA y subida | En pruebas desde el 2026-12-23 (editar nombre y correo, confirmar el correo nuevo, correo para cambiar contraseña, nombre propio, nombre de su momento en Actividad, Aprobaciones e Historial). Falta la QA en `pruebas.simplialeads.com` con Prodeseg Test y, al subir, los tres pasos de [§1 ter](docs/operacion/PERFILES_DE_ASESOR_EN_LA_APP.md), incluida la decisión en `TABLE_PLAN` de `organization_member_email_changes`, `user_identity_history` y `staging_team_email_recipients` (`cloneOrganizationsPlan.test.mjs` exige que cada entrada exista en la foto de producción, así que entran al subir, junto con la foto nueva). «Reenviar invitación» ya está en producción desde el 2026-12-23. Correos del equipo permitidos en pruebas sin tocar `EMAIL_ALLOWED_RECIPIENTS`: en pruebas desde el 2026-12-23 ([entorno de pruebas](docs/operacion/ENTORNO_DE_PRUEBAS.md) §11.3) | [perfiles](docs/operacion/PERFILES_DE_ASESOR_EN_LA_APP.md) §1 ter |
| La app se pone al día sola (2026-12-23): QA y subida | En pruebas: una pestaña abierta avisa «Hay una versión nueva» y se recarga al cambiar de pantalla. Falta verlo en producción con «a producción» (sin migración ni funciones: llega con el merge a `main`) | [`ACTUALIZACION_DE_LA_APP_EN_EL_NAVEGADOR.md`](docs/architecture/ACTUALIZACION_DE_LA_APP_EN_EL_NAVEGADOR.md) |
| Ciclo de GitHub (2026-12-23): lo que hace el dueño | Ya está: «Verificación» obligatoria, reglas en `main`/`staging`, ramas que se borran solas, la nota de publicación, los builds de Cloudflare solo para `main` y Watch → Custom → «Releases». En el remoto quedan solo `main` y `staging`: la vieja `feat/una-etiqueta-y-bandejas` (`a7fa8e0a`), superada por `staging`, se borró el 2026-12-23. Falta, en el panel de GitHub: Settings → Notifications → «System» → «Actions», sin «Email» | [`CICLO_DE_CAMBIOS_Y_PUBLICACIONES.md`](docs/operacion/CICLO_DE_CAMBIOS_Y_PUBLICACIONES.md) |
| Copia de textos legales, dos arreglos (2026-12-23) | En pruebas: «Copiar a / Traer de» ya piden el código, y el mismo texto con versión mayor ya se copia. **Al subir**, junto con el resto de Legal: redesplegar `organization-integrations-api` y `legal-terms-sync` | [`docs/legal/README.md`](docs/legal/README.md) |
| Todo con el nombre del grupo (2026-12-23): QA y subida | Construido en la rama de pruebas: bandejas, Aprobaciones, Rendimiento, el reparto, los desplegables, las plantillas de Excel y lo que se escribe en `responsable` dicen «Operador 1», no la persona (Equipo y Actividad son la excepción). Falta la QA en `pruebas.simplialeads.com`. **Al subir**, redesplegar con su `verify_jwt` vivo las funciones que importan los módulos que cambiaron: `lead-workflow-api`, `lead-availability-api`, `chatwoot-label-webhook`, `qualification-handoff-dispatcher` y `campaign-dispatch-worker`. Sin migración. Límite aceptado: el `responsable` ya escrito sigue con el nombre de la persona | [`PERFILES_DE_ASESOR_EN_LA_APP.md`](docs/operacion/PERFILES_DE_ASESOR_EN_LA_APP.md) §1 quater |
| Textos legales editables en /admin → Legal (2026-12-23): QA y subida | Construido en la rama de pruebas: los cuatro textos que acepta el cliente se editan con vista previa y se publican al instante con el código de doble autenticación (capacidad `manage_legal_documents`, solo `platform_owner`). Publicar copia el texto al otro entorno (`legal-terms-sync`, 2026-12-23) y nunca avisa a los clientes. Falta: QA en `pruebas.simplialeads.com` (editar, vista previa, publicar con 2FA, ver la versión archivada, el checkout pide recargar con la versión vieja) y subir con «a producción»: migraciones `20261223140000` y `20261223150000`, `organization-integrations-api`, `legal-terms-sync` con `--no-verify-jwt`, y en producción `LEGAL_SYNC_SECRET` (el de pruebas) y `LEGAL_SYNC_PEER_URL` (la de pruebas). **Decisión pendiente del dueño:** SL-LEGAL-002 §10 todavía promete avisar antes de cambiar las reglas de SQL, y la app nunca avisa | [legal](docs/legal/README.md) §«Editar desde /admin» |
| Ajustes por módulos, datos de las plantillas y sin «Filtros» (2026-12-28): QA y subida | En `staging` y en pruebas: Cuenta, Actividad (un tema por módulo, 20 por página), Notificaciones, Facturación (abre en «Pagos» si hay algo que pagar) y Equipo van por módulos con `?modulo=`; los correos de cobro abren su módulo; los datos de una plantilla (`[nombre]`…) se editan como una pieza; «Filtros» ya no es una pestaña. Falta la QA del dueño en pruebas (cada módulo y un pago con tarjeta volviendo de PayPhone) y «a producción», que redespliega las funciones que importan `_shared/billing-emails.ts` | `docs/ajustes/README.md` §«Módulos de cada sección», `docs/admin/AUDITORIA_ACCIONES_NEGOCIO.md` §«Temas de Actividad» |
| Calidad: historial solo para ver (2026-12-29): QA y subida | En `staging` y en pruebas: «Ver historial de conversación» de Calidad muestra los mensajes, la ficha y la auditoría, sin responder, «Seguimiento manual», cambiar la etiqueta ni enviar plantilla; marketing, que solo ve Calidad, ya no envía plantillas (`CONVERSATION_TEMPLATE_ROLES`). Falta la QA del dueño en pruebas y «a producción», que redespliega `campaigns-api` | `docs/conversaciones/PANEL_DE_CONVERSACION.md` §«Calidad: solo para ver» |
| Recordatorios de pago | Pospuesto. Se retoma con plantillas utility; la carga de cartera vencida va aparte | SL-PMO-018 |
| Campañas puntuales | Construidas por WhatsApp (ventana abierta, plantillas, Excel, tandas, insights). Desplegadas en producción el 2026-11-09. Falta la QA en vivo, que hará el dueño con Prodeseg Test en Chatwoot Cloud. Faltan también el canal Email, la baja automática por «BAJA», plantillas con multimedia y estados de entrega/lectura. Costos de WhatsApp: falta descontar los 1 000 mensajes de servicio gratis del mes y tomar el costo real de los webhooks de estado de Meta | [manual](docs/campaigns/CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md) §9 y §11, [costos](docs/campaigns/COSTOS_Y_TARIFAS_WHATSAPP.md) §7 |
| Cobro recurrente con tarjeta | **Hace falta un VPS en Ecuador**, porque PayPhone bloquea llamadas de servidores de fuera y el cobro corre sin navegador. El proxy ya está escrito (`infra/payphone-proxy/`). Hoy el recurrente es manual | [checklist](docs/payments-qa/PAYPHONE_GOLIVE_ESTADO.md) §6, SL-PMO-003, SL-PMO-006 |
| «Avisarle por correo» con un lead importado | Codex, PR #180: al enviar un lead importado (id negativo) a un asesor con el aviso marcado, la asignación se hace pero el correo no sale, porque `_shared/lead-assigned-notice.ts` y la función SQL `lead_notice_context` solo aceptan ids positivos. Falta aceptar el id negativo en los dos (migración) | [BANDEJAS_Y_APROBACIONES.md](docs/operacion/BANDEJAS_Y_APROBACIONES.md) |
| Tipar `LeadWorkflowDb` (hoy `any`) | Codex, PR #180: el acceso a la base del flujo de leads (`_shared/lead-workflow-executor.ts`, usado en 8 archivos) es `any`, contra la regla de no sumar `any`. Los tipos ya existen en `database.types.ts`, pero con el cliente tipado salen unos 60 errores, casi todos porque las funciones `lead_workflow_*` aceptan `null` y el generador no lo escribe: hay que sumarlas a los parches de `scripts/gen-database-types.mjs` y regenerar. No cambia nada en ejecución | [BANDEJAS_Y_APROBACIONES.md](docs/operacion/BANDEJAS_Y_APROBACIONES.md) |
| Checkout inicial con tarjeta: prueba en vivo y el aviso automático de PayPhone | C1 a C6 arreglados el 2026-12-29: el checkout usa la misma regla que la tarjeta con sesión (`settleCheckoutCardPayment`). Falta probarlo en vivo con el modo Prueba de PayPhone (una tarjeta aprobada, una rechazada y, si se puede forzar, una que el servidor no logra comprobar). C7: PayPhone habilitó la «Notificación Externa» el 13-jul (DOC-852) y nuestra función la recibe, pero nunca envió nada; el dueño le escribió a PayPhone el 2026-12-29 para que revise su registro de envíos | [PAGOS_CON_TARJETA_QUE_FALLAN.md §5](docs/payments-qa/PAGOS_CON_TARJETA_QUE_FALLAN.md) |
| Factura electrónica SRI | Emisión automática; recomendación API-first: Dátil. Hoy es manual | SL-PMO-002 |
| Varios proyectos por negocio | Solo falta la interfaz: mostrar `ProjectList` a `company_owner` y `company_admin`. El backend ya lo soporta | §9.2 |
| LinkedIn como fuente | «Próximamente» en el onboarding | — |
| Video de 1 minuto | En la pantalla inicial del onboarding. Todavía no existe | [rediseño](docs/onboarding-cliente/REDISENO_ONBOARDING_UI_UX.md) |
| Rediseño 2026-12-01 (fases 1, 2 y 3): QA en vivo | Construidas y desplegadas el 2026-12-01 (pedido del dueño tras la reunión con Metrovalores). Falta probarlas en el navegador con Test 3:<br>• el correo de derivación abre «Leads por atender» con la conversación;<br>• Seguimiento ya no tiene pastillas;<br>• «Cambiar estado» no ofrece `cita_agendada` ni `seguimiento_humano`;<br>• en view-as, sin elegir miembro, se bloquea; eligiéndolo, Actividad muestra «Simplia, en nombre de …»;<br>• un lead sin asesor pasa a quien lo responde;<br>• Operación muestra la tarjeta del asesor con los casos de Prodeseg Test y la fila «Asistente · {negocio}»;<br>• **vistas por rol (fase A, `20261201150000`):** el asesor solo ve «Leads por atender» e «Historial de leads» con lo suyo; el administrador manda un lead a un asesor desde el Listado y le aparece en su bandeja; Enviar al historial / Cita agendada / Venta exitosa lo sacan de la bandeja al Historial. Comprobado por SQL (el asesor de la conversación 8 de Test 3 recibe solo esa); falta el navegador. | [`PERFILES_DE_ASESOR_EN_LA_APP.md`](docs/operacion/PERFILES_DE_ASESOR_EN_LA_APP.md), [`TIEMPOS_DE_RESPUESTA_Y_LEADS_SIN_RESPUESTA.md`](docs/operacion/TIEMPOS_DE_RESPUESTA_Y_LEADS_SIN_RESPUESTA.md) |
| Apagarse con aprobación (fase B, `20261201160000`): QA en vivo | Desplegado el 2026-12-01. Comprobado por SQL: la vista previa de un asesor de Test 3 con un lead de vehículo recomienda primero a los dos generalistas (nadie más cubre vehículo). Falta en el navegador con Test 3: un asesor pide apagarse → llega el correo y el aviso en Conversaciones → «Parejo entre 2» → sus leads quedan con los otros dos y él queda Ausente; y apagar a alguien desde Ajustes → Equipo abre el mismo reparto. | [`REPARTO_DE_LEADS_POR_PRODUCTO.md`](docs/operacion/REPARTO_DE_LEADS_POR_PRODUCTO.md) §2 bis |
| Asistente por canal (`20261202100000`): QA en vivo y una decisión | Desplegado el 2026-12-02 (Integraciones → Canales, interruptor «Asistente de Ventas» en cada canal). Comprobado en producción: tabla con RLS y sin grants al navegador, y `claim_due_followups` con la condición nueva y sin perder la de lápidas. Falta en el navegador:<br>• apagar un canal de un negocio de prueba y escribir por él: el asistente no contesta (sin costo de modelo);<br>• comprobar que otro canal encendido sí contesta (llama al modelo: exige la aprobación de `BATERIA_CONVERSACIONAL.md`).<br>**Decisión de producto pendiente:** las conversaciones de un canal apagado no entran a «Leads por atender»; ¿se reparten solas a un asesor? | [`CANALES_DE_CHATWOOT.md`](docs/integraciones/CANALES_DE_CHATWOOT.md) §5.3 |
| Catálogo de correos: `BOT-TEAM-NOTICE`, `TEAM-EMAIL-CHANGE-CONFIRM`, `TEAM-EMAIL-CHANGED`, `BOT-ATTEND-REMINDER`, `TEAM-LEAD-ASSIGNED` | `BOT-TEAM-NOTICE` está en producción (2026-11-30), los dos de cambio de correo del equipo en pruebas (2026-12-23, `_shared/member-email-change.ts`), el recordatorio al asesor en pruebas (2026-12-24, `_shared/attend-reminder-email.ts`) y «Tiene un lead nuevo» en `staging` (2026-12-26, `_shared/lead-assigned-email.ts`), pero ninguno está en `docs/email/email-catalog.json` ni en el manifiesto de evidencia: falta su ficha y la captura renderizada. (`TEAM-AVAILABILITY-REQUEST` se retiró el 2026-12-15: las solicitudes de apagarse ya no mandan correo.) `emailBrandV2.test.mjs` no lo detecta porque comprueba del catálogo al código, no al revés. | [`Manual_Integral_Correos_SimpliaLeads_Brand_V2.md`](docs/email/Manual_Integral_Correos_SimpliaLeads_Brand_V2.md) | [`PERFILES_DE_ASESOR_EN_LA_APP.md`](docs/operacion/PERFILES_DE_ASESOR_EN_LA_APP.md), [`TIEMPOS_DE_RESPUESTA_Y_LEADS_SIN_RESPUESTA.md`](docs/operacion/TIEMPOS_DE_RESPUESTA_Y_LEADS_SIN_RESPUESTA.md) |
| Negocios de prueba (Test 100 y Prodeseg Test) | **Solo pruebas** (2026-12-26): Test 100 configurado como corredora de seguros de citas con tres sedes, cada una con su horario, y Prodeseg Test como corredora de reuniones con cinco asesores por producto. Se guardan con `scripts/pruebas/configurar-negocios-demo.mjs` desde una especificación por negocio; aplicado el 2026-12-26 (Test 100 v5, Prodeseg Test v9, reparto comprobado en ensayo). Falta que el dueño agregue los asesores de Test 100 y pruebe los escenarios | [`ENTORNO_DE_PRUEBAS.md`](docs/operacion/ENTORNO_DE_PRUEBAS.md) §17 |
| Recordatorio al asesor | **En pruebas, pendiente de «a producción»** (desplegado el 2026-12-25 y encendido con 1 hora en Test 100 y Prodeseg Test): correo al asesor asignado cuando un lead de su «Leads por atender» lleva N horas de su turno sin respuesta, por origen. Falta la QA en pruebas con un asesor de la lista blanca y, al subir, decidir `lead_attend_reminders` y `lead_attend_reminder_checks` en `TABLE_PLAN` de la copia de negocios | [`TIEMPOS_DE_RESPUESTA_Y_LEADS_SIN_RESPUESTA.md`](docs/operacion/TIEMPOS_DE_RESPUESTA_Y_LEADS_SIN_RESPUESTA.md) §8 |

### Integraciones y bot

| Tema | Qué falta |
|---|---|
| Microsoft 365 | Manejo de buzón sin licencia de Teams. Tenants que exigen consentimiento de administrador. Recordatorio de vencimiento del secret de Azure. Persistir el `refresh_token` si rota. Pruebas de `oauth-state.ts` y `microsoft-oauth-callback`. Decidir si `buildMicrosoftAuthUrl` agrega `consent`, como Google |
| Google Workspace: cumplimiento | Tres incumplimientos vigentes de la política de datos de Google, **ajenos al mandato MCP y sin fecha límite externa**: el scope OAuth que pedimos es `auth/calendar` cuando basta `auth/calendar.events`; falta la declaración «Limited Use» visible en la app; y `n8n_error_logs` no tiene ventana de retención, pero el Addendum topa esos registros en 30 días. Además, **revisión fijada para enero de 2027**: reconfirmar si el MCP de Gmail ya expone `send_message` en GA y si los servidores salieron de Developer Preview — de esos dos hechos depende la decisión de no migrar | [`MANDATO_MCP_GOOGLE_WORKSPACE_2027.md`](docs/integraciones/MANDATO_MCP_GOOGLE_WORKSPACE_2027.md) §8 y §10 |
| Agenda | Endurecer el cálculo de zona horaria de `activation schedule` (`toLocaleString`) |
| Mensajes tardíos | Un mensaje que llega después de la espera puede recibir la respuesta un turno tarde (B16) |
| Horarios | El modelo a veces se contradice sobre una hora concreta: el código lo corrige si el cliente nombra día y hora, pero no hay guarda para frases sueltas. La ventana de 30 días es una constante, no una opción por negocio |
| Preguntas filtro | Revisar contra el motor: no bloqueante sin coincidencia y `PLANTILLA_LEAD_CALIFICADO`; tope a mitad de rama; `multi_choice` con una opción que descalifica y otra que continúa |
| Preguntas filtro: ir directo a la rama | En producción desde el 2026-12-10 ([manual](docs/qualification/MANUAL_DEL_ASISTENTE_DE_VENTAS.md) §4). Queda:<br>• **la negación anula todo el mensaje:** «no quiero comprar, quiero papel comercial» no deduce nada y pregunta desde arriba. **Decisión del dueño (2026-12-10): no se toca sin un caso real.** Medido en 60 días de `cw.messages_v2`: 0 de 28 mensajes de clientes que nombran una opción del árbol traen un «no» (Metrovalores 0/19, PRODESEG 0/9). Cuando pasa, el costo es una pregunta de más. Leer mal a qué se refiere el «no» («no sé si comprar o vender», «no, quiero vender», «¿no tienen papel comercial?») llevaría a la rama equivocada. Si aparece un caso real, se arregla desde esa conversación literal (golden primero) y solo para la forma «no quiero X, quiero Y»;<br>• **las fixtures de PRODESEG y Prodeseg Test difieren de lo publicado:** regenerarlas con `scripts/qa/export-conversation-fixtures.mjs` y revisar uno por uno los goldens que cambien (el 2026-12-10 solo se agregó la de Metrovalores);<br>• **Metrovalores:** decidir con el negocio más sinónimos, con el costo de cada uno a la vista ([informe](docs/qa/REPORTE_QA_SALTO_DIRECTO_A_LA_RAMA_METROVALORES_2026-12-10.md)) |
| Meta Ads y CAPI (rediseño del 2026-12-14) | La pestaña se rehízo entera ([runbook](docs/integraciones/META_ADS_Y_CAPI.md)): credencial única, Graph **v25.0**, permisos 1/3/6, dos destinos, panel de prueba aparte y el texto literal de Meta en los errores. Queda:<br>• **probar «WhatsApp con anuncio» con un clic real**, con el cliente que sí tiene anuncios de clic a WhatsApp: hasta entonces el subcódigo **2804087** solo está diagnosticado, no cerrado contra una conversación real (en pruebas había 0 de 171 conversaciones con `ctwa_clid`);<br>• **Messenger, Instagram y TikTok siguen fuera de `AD_ATTRIBUTION_CHANNELS`**: sus citas y ventas se avisan como `chat` al conjunto principal, sin decir de qué anuncio vinieron. Depende de tener el PSID/IGSID, que hoy no se captura (§9 del runbook) |
| Guías de integración: los 5 Loom nuevos | Incrustados tal cual desde `loom.com/embed` (decisión del dueño: primero que estén). **No han pasado la revisión fotograma a fotograma** de v9-v19 y son grabaciones en cuentas reales del dueño. Queda: editarlos, censurarlos y subirlos a R2 bajo `guias/v2/`, y entonces cambiar su `src` en los HTML fuente y regenerar. También faltan **capturas propias** para `GUIA_META_ADS_MANAGER.html` y `GUIA_META_WHATSAPP_ANUNCIO.html`, que hoy van con pasos de texto ([bitácora](docs/onboarding-cliente/guias-simples-integraciones/README.md) v21) |
| n8n | Clave de idempotencia en cada efecto externo y negocio canario ([capacidad](docs/architecture/CAPACIDAD_Y_RESILIENCIA_N8N.md) §7) |
| Infraestructura | Mover el worker de scraping a Vultr ([decisión](docs/architecture/Decision_Tecnica_Vultr_Coolify_para_Onboarding_BRE_Worker_2026-09-16.md)). Sacar los Chatwoot de prueba del servidor de n8n (§14 de capacidad) |
| Simplia Collect | Instancia propia de n8n (§12 de capacidad) |

### Plataforma

| Tema | Qué falta |
|---|---|
| Entorno de pruebas | **Funciona desde el 2026-12-13** (`fhbprhcqynsqfafceuxk`, `pruebas.simplialeads.com` y los flujos « - Entorno Pruebas» en `n8n-padre`), con Prodeseg Test, Test 100, Test 4 y testpayhone copiados y conectados; el humo y una conversación real pasaron ese día. Lo construido para pruebas (Fase 1, el arreglo de latidos de `chatwoot-sync`, conectar Chatwoot a un negocio que ya pagó y el aviso de Equipo) está **en producción desde el 2026-12-13** (punto 12 de la Fase 1 del plan). Faltan:<br>• **Fase 4 en producción: hecha el 2026-12-24 salvo el paso 9.** Navegador con la `sb_publishable_…` (PR #138), Vault `cron_service_key`, la credencial «Simplia Leads SaaS Production» (Supabase API) de n8n y el worker BRE con las nuevas; las llaves antiguas apagadas a las 15:49 UTC y el secreto HS256 revocado a las 16:02 en Auth y hacia las 16:55 en Storage, que tiene llaves de firma propias (sonda 35 de 35, cron y n8n sin fallas). Quedan:<br>  ◦ `.env.qa`, que lo actualiza el dueño;<br>  ◦ borrar el respaldo «confirmado por Auth» (paso 9), con «a producción».<br>• **Dueño: Meta CAPI, «Probar» con un anuncio y sin él**, en pruebas con Prodeseg Test (§11.4 del plan).<br>• PayPhone en pruebas sin probar (decisión del dueño: es el código de producción, con la app en modo «Prueba»).<br>• `asUntypedRpcClient` de `_shared/chatwoot-test-instances.ts` ya puede pasar a llamadas tipadas: los tipos se regeneraron el 2026-12-13 (§10.6).<br>• **Fase 5:** el gran cambio de los TXT, en pruebas. La etiqueta única quedó desplegada ahí el 2026-12-13; siguen las fases 4 a 11 del anexo.<br>• **Clave de OpenAI de QA** (`openai_api_key_qa`, 2026-12-13, pedido del dueño): tercera clave por negocio, que se carga en `/admin` → Conexiones técnicas → «API key de QA». **Toda corrida de QA la paga esa clave** (decisión del dueño, 2026-12-14, después de comprobar que la primera corrida en pruebas la pagó la del negocio): el arnés marca cada contacto que crea —`silenciosa` en un negocio real, `qa` en uno de prueba— y **aborta si la clave no está cargada**. **En pruebas**; a producción con «a producción», y ahí hacen falta los **tres** parches en `citas` y `reuniones`, en este orden: `scripts/n8n_qa_openai_key_2026-12-13.mjs`, `scripts/n8n_qa_openai_key_toda_qa_2026-12-14.mjs` y `scripts/n8n_qa_openai_key_marca_contacto_2026-12-14.mjs` (el tercero arregla que el primer turno de cada conversación caía en la clave del negocio, porque `messages[0].sender` viene null en el primer webhook).<br>• **`campanas`: el generador va por delante del JSON versionado** (diagnosticado el 2026-12-22). El generador ganó el encendido del seguimiento desde el Historial en `fb2a654b`, pero `n8n/workflows/campanas.json` sigue en `4a0aa1fd`: el nodo `Lead Still Eligible?` tiene 791 caracteres de parámetros generados contra 545 versionados. **Pruebas se regeneró ese día** (`BfQRVzHHHIgcBdvi`, 16 nodos, sigue apagado), así que ahora lleva la lógica nueva; **`export --check --env=pruebas` seguirá marcando DRIFT en `campanas` hasta que producción se regenere y se exporte**, con «a producción». No se arregla a mano: el generador no escribe el archivo versionado, solo un respaldo, y el versionado solo se refresca exportando desde producción. | [`ENTORNO_DE_PRUEBAS.md`](docs/operacion/ENTORNO_DE_PRUEBAS.md) |
| Archivo `cw.*` de citas y seguimientos | Hallado el 2026-12-11 al comparar esquemas: `archive-onboarding-live-data` no archivaba citas desde el 2026-08-26 (`PGRST204`: al espejo `cw.scheduled_appointments` le faltaba `lead_payment_intent_id` y su CHECK no aceptaba `pending_payment`; a `cw.n8n_followups_sent` le faltaban 3 columnas), y su latido decía «éxito». **Arreglado en producción el 2026-12-13** (migración `20261211130000`, la función redesplegada y `database.types.ts` regenerado): la corrida de las 00:59 UTC procesó 9 negocios, archivó 4 y no falló ninguno, y `cw.scheduled_appointments` pasó de 12 a 39 filas. Falta, **en la copia del dueño:** reescribir las migraciones con LF (comando en §12.1 del plan), o `npm run check` falla y un `db push` metería `\r` en la base | [`ENTORNO_DE_PRUEBAS.md`](docs/operacion/ENTORNO_DE_PRUEBAS.md) §12.1 |
| Credenciales en los errores de n8n | Hallado el 2026-12-09: `n8n_error_logs.error_payload` guardaba el encabezado `api_access_token` de Chatwoot en claro (4 filas, una vigente, de Test 3; solo las leía Simplia). El disparador `redact_secrets` (migración `20261209140000`) está en producción desde el 2026-12-13, y ese día había 0 credenciales en claro. Falta, **dueño:** rotar el token de Chatwoot de Test 3 (`chatwoot-test1`) y revisar la cuenta 165009 de `app.chatwoot.com`, que ningún negocio usa | [`INCIDENTE_CREDENCIALES_EN_ERRORES_N8N_2026-12-09.md`](docs/operacion/INCIDENTE_CREDENCIALES_EN_ERRORES_N8N_2026-12-09.md) |
| Secretos de las bandejas de Chatwoot | Hallado el 2026-12-11: el token de Chatwoot es de administrador y Chatwoot devuelve en cada bandeja el token de WhatsApp Cloud, `webhook_verify_token`, `hmac_token` y `secret`. Llegaban a todo el equipo del negocio por `chatwoot-proxy` (`GET /inboxes` al cargar) y por `cw.inboxes_v2.raw_payload` (23 filas; en Metrovalores, 3 asesores podían leer su token de WhatsApp). Corregido en pruebas y en producción (arreglo urgente del 2026-12-12: `_shared/chatwoot-secrets.ts`, migración `20261211140000`; 0 de 23 filas con secretos). El dueño decidió que Metrovalores no rote su token. Falta:<br>• **`chatwoot-proxy` sin lista de rutas:** cualquier miembro puede pedir con el token de administrador cualquier ruta de la cuenta (también `DELETE`). Cerrarlo exige una lista de rutas permitidas por rol | [`INCIDENTE_SECRETOS_EN_BANDEJAS_CHATWOOT_2026-12-11.md`](docs/operacion/INCIDENTE_SECRETOS_EN_BANDEJAS_CHATWOOT_2026-12-11.md) |
| Conectar Chatwoot a un negocio que ya pagó | Hallado el 2026-12-12 al conectar en pruebas Prodeseg Test y Test 100: `admin_save_chatwoot_credentials` trataba cualquier fila de `organization_trials` como una demo (también las `converted`), pedía la clave temporal del bot y quería arrancar la prueba. Corregido en la raíz: decide con `organization_plan_tier` (`resolveOrgPlanTierOrThrow`), con `chatwootReconnectPlanTier.test.mjs`; desplegado en pruebas. Falta subir `organization-integrations-api` con «a producción» ([Fase 3, paso 6](docs/operacion/ENTORNO_DE_PRUEBAS.md)). |
| Meta CAPI: quién es la persona en Messenger e Instagram | Hallado el 2026-12-12: `cw.conversations_current_v2.contact_source_id` (PSID o IGSID) está vacía en todas las filas de producción. `chatwoot-sync` la toma de `contact_inbox.source_id` o de `meta.sender.identifier`, y la lista de conversaciones de Chatwoot no trae ninguno de los dos. Sin ese dato, el barrido de Meta CAPI no identifica a la persona en esos canales. Falta sacarlo de otra fuente: comprobar si el webhook `message_created` lo trae en `conversation.contact_inbox.source_id` | [`META_ADS_Y_CAPI.md`](docs/integraciones/META_ADS_Y_CAPI.md) §9 |
| Respaldos | **Supabase Pro pagado el 2026-12-09** (US$35 al mes con el proyecto de pruebas). Hasta ese día producción **no tenía ningún respaldo**: el plan gratuito no los incluye, y `supabase-offsite-backup.yml` nunca se ejecutó porque solo arranca a mano. Pro da respaldos diarios de 7 días: falta comprobar en el panel (Database → Backups) que aparezca el primero, y que el tope de gasto esté encendido. **También es capacidad:** el plan gratuito se saturó con unas pocas pestañas ([incidente](docs/operacion/INCIDENTE_SATURACION_BD_2026-12-01.md)). Pedido para la gerencia, con por qué no hacerlo gratis: [`SUPABASE_PRO_Y_RESPALDOS_PARA_GERENCIA_2026-08-21.md`](docs/operations/SUPABASE_PRO_Y_RESPALDOS_PARA_GERENCIA_2026-08-21.md) v2.0 |
| Capacidad y disponibilidad | Plan completo en [`ESCALABILIDAD_Y_CAPACIDAD.md`](docs/architecture/ESCALABILIDAD_Y_CAPACIDAD.md). Pendiente de prioridad 0: monitor externo de disponibilidad (`/auth/v1/health` y la página), retroceso del refresco del navegador ante fallas, límite de ritmo por usuario en `chatwoot-proxy`. Hecho el 2026-12-01: el dashboard lee de la base (no de Chatwoot) y la copia no se reescribe sin cambios. Prioridad 1 pendiente: una sola consulta con caché en `chatwoot-proxy`, entorno de pruebas, pruebas de carga y corregir los cruces `::text` que no usan índice. Producción en Small suma US$5 a los 35 de Pro (total 40): decisión del dueño, ver §4 del plan |
| Archivos de leads | **Deshabilitado a propósito** hasta tener un escáner antimalware: el editor rechaza campos de tipo archivo. Para activarlo hay que elegir escáner, fijar `LEAD_FILE_SCANNER_URL` y `LEAD_FILE_SCANNER_TOKEN`, y quitar ese bloqueo en `src/domain/bre/leadCaptureFields.ts`. Por eso `lead-file-maintenance` reporta `scannerUnavailable`, y no es un fallo. La tabla está vacía |
| Permisos | La RLS de `cw.*` es ciega al rol. Rendimiento Humano y Reportes muestran el total del negocio, sin reparto |
| Reparto por asesor: QA en vivo | Código, migraciones y pruebas listos (2026-11-30). Falta una derivación real sin preguntas filtro en Test 3 que llegue a un generalista y al negocio, y a ningún otro asesor, con la plantilla de costo aprobada. Ver [`REPARTO_DE_LEADS_POR_PRODUCTO.md`](docs/operacion/REPARTO_DE_LEADS_POR_PRODUCTO.md) §11 |
| Soporte | Probar un ticket real con correo (hay 0 tickets). Cargar los grupos de WhatsApp (hay 0). Validar en servidor la nota obligatoria al cerrar. Alerta de P0/P1 sin responsable o por vencer. Métricas por organización, módulo y categoría |
| Auditoría | Llevar `auditedAction()` a más Edge Functions |
| QA | Reescribir la parte de remitentes de `marketing-e2e-verification.mjs` y `marketing-screenshots.mjs`. Pruebas de SMTP y SNS de la migración a SES |
| Arquitectura | **La regla de capas se cumple sola desde el 2026-12-27** (`tests/features/architectureBoundaries.test.mjs`; de 109 dependencias que la rompían quedan 71, en listas que solo se achican). Falta, **después de «a producción»** (decisión del dueño):<br>• **Partir las 3 funciones gigantes**, un PR por función y con sus pruebas: `onboarding-bre-api` (9 369 líneas), `organization-integrations-api` (5 624) y `payments-onboarding-api` (5 120). Otros 22 archivos pasan de 1 000 líneas y solo pueden achicarse (`OVERSIZED`).<br>• **Los 18 pares entre módulos** (60 dependencias), por grupos: el cliente y los tipos de cobro a `src/infrastructure/payments/` y `src/domain/billing/` (21, con `AuthContext`); los de partners (16); lo que el Asistente de Ventas toma del onboarding (8); los lectores de Excel a `src/domain/import/` (8, con `lib/leadImport.ts`); y las pantallas que montan piezas de otro módulo (11).<br>• `messageTraffic` con el huso del negocio en vez de `lib/guayaquilTime`, para bajar a `domain/`.<br>• Las fachadas de `lib/reportExport.ts`, la parte pura de `approvalsModel` y la precarga de `AdminOrgDashboardView`.<br>• Los 9 archivos que usan el cliente de Supabase fuera de la infraestructura (`KNOWN_SUPABASE_CLIENT_USERS`): un cliente de autenticación para MFA y contraseñas, y los clientes de cada módulo.<br>• **Lecturas sin paginar:** la tendencia histórica (`HistoricalTrendClient`), el historial de etiquetas (`LabelEventClient`) y el respaldo de etiquetas de `DashboardDataContext` piden todo en una consulta, y PostgREST corta en 1 000 filas sin avisar. Hoy no afecta a nadie (el negocio más grande: 79 conversaciones y 228 eventos de etiqueta, 2026-12-27) | [`REVISION_ARQUITECTURA_2026-12-27.md`](docs/architecture/REVISION_ARQUITECTURA_2026-12-27.md) |
| Lecturas sin límite en las funciones | Desde el 2026-12-28 el navegador lee completo y en orden fijo (`readAllPages`, `postgrestReads.test.mjs`, [PAGINACION_DE_LISTAS.md](docs/architecture/PAGINACION_DE_LISTAS.md)). En `supabase/functions/` la guarda vigila el orden de toda paginación, pero no las lecturas sin límite: el escáner marca 217 candidatas, casi todas acotadas por un id o por un lote (`.in(ids)` de 100). Falta revisarlas con la misma regla y llevar a la prueba la lista de lo que no crece. La única real que apareció, el conteo de leads abiertos por asesor en Equipo, ya pagina |
| Limpieza | `_shared/google-integration.ts` y `EmailCalendarProviderCard` no los usa nadie. `bre._matcher_backup_20260803` se puede borrar |

---

## Lecciones que siguen vigentes

| Lección | Dónde |
|---|---|
| Un `CHECK` en SQL no lo ven typecheck ni pruebas: cada `purpose` nuevo necesita migración | `aiRunPurposeParity` |
| El formato de `supabase gen types --linked` lo decide la API de Supabase, no la CLI: cambió solo el 2026-12-01 y rompió 12 funciones | `databaseTypesFormat`, `scripts/database-types-normalize.mjs` |
| El refresco del dashboard corre en cada pestaña: 250 detalles cada 2 min + tiempo real sin filtro tumbaron la base del plan gratuito para todos (2026-12-01) | `dashboardRefreshBudget`, [`INCIDENTE_SATURACION_BD_2026-12-01.md`](docs/operacion/INCIDENTE_SATURACION_BD_2026-12-01.md) |
| `action` en el cuerpo también es el enrutador: un filtro de acción lleva otro nombre | [`AUDITORIA_ACCIONES_NEGOCIO.md`](docs/admin/AUDITORIA_ACCIONES_NEGOCIO.md) |
| Reutilizar una clave de idempotencia reenvía lo viejo o da 409 | [`MARKETING_INTERNO_SIMPLIALEADS.md`](docs/campaigns/MARKETING_INTERNO_SIMPLIALEADS.md) |
| Cambiar de dominio rompe Turnstile, Faro y PayPhone sin avisar | [`MIGRACION_DOMINIO_SIMPLIALEADS.md`](docs/operacion/MIGRACION_DOMINIO_SIMPLIALEADS.md) |
| Las plantillas de Auth viven en la configuración, no en el repo | [`ENTREGABILIDAD_Y_SPAM.md`](docs/email/ENTREGABILIDAD_Y_SPAM.md) |
| Un campo con lectura y escritura completas puede no llenarlo nadie | `autoTagGroups`, `weekday_*` |
| `export --check` comparaba bytes: en Windows (`core.autocrlf=true`) daba DRIFT con flujos idénticos | `scriptsEnvironment` (`sameAsVersioned`), [`ENTORNO_DE_PRUEBAS.md`](docs/operacion/ENTORNO_DE_PRUEBAS.md) §14.6 |
| Con `verify_jwt = false` nadie verifica la firma: un claim no prueba nada. Y la llave que mandan los cron no es la del runtime: una comparación exacta los deja fuera | `serviceCallerAuth`, [`ENTORNO_DE_PRUEBAS.md`](docs/operacion/ENTORNO_DE_PRUEBAS.md) §9 |
