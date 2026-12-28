# SL-PMO-009 — Revisión funcional y control de cambios: Soporte, Facturación, Roles y Onboarding

## 1. Objetivo y alcance

Este documento registra, con fecha de corte 29 de julio de 2026, la resolución aplicada a las 12 decisiones de control de cambios (C01–C12) que jefatura emitió sobre el Centro de Ayuda, el Soporte y la Facturación de SimpliaLeads, más los hallazgos técnicos adicionales que aparecieron al auditar el código contra ese documento.

No es un plan a futuro: es el registro de lo que **ya se implementó, verificó y desplegó a producción** en la sesión de trabajo del 29 de julio de 2026, y de lo que queda intencionalmente pendiente.

## 2. Documentos de origen

| Documento | Autor | Rol en esta revisión |
|---|---|---|
| `Revisión Modulo Soporte` (PDF/MD/DOCX) | Jefatura | 12 decisiones de control de cambios (C01–C12) |
| `Video_18_Plan_Consumo_Facturacion_Pagos_SimpliaLeads` (DOCX/MD) | Jefatura | Guion aprobado del video de Facturación (C05) |

Ambos, fechados 29 de julio de 2026, viven fuera del repositorio (`mvp saas journey y desarrollo/soporte`) y se referencian aquí como fuente de la decisión, no como estado técnico vigente.

## 3. Resultado general

De las 12 decisiones, **una se resolvió en sentido distinto al propuesto por jefatura, por instrucción directa de Dirección durante esta sesión**: en vez de reducir el MVP a un único perfil "Gerencia" (C01) y a un canal exclusivo de WhatsApp sin tickets visibles (C02/C03), Dirección confirmó **mantener los cuatro roles de cliente ya existentes y robustecerlos**, y **lanzar ya el sistema de tickets** ("Mis solicitudes") en modo híbrido con WhatsApp como puerta de entrada, en vez de dejarlo en Fase 2. El resto de decisiones (C04–C12) se implementó siguiendo la dirección que planteó jefatura, en varios casos yendo más allá de lo pedido porque el código ya lo permitía (C07, C08, C09).

| # | Tema | Propuesta de jefatura | Resolución aplicada | Estado |
|---|---|---|---|---|
| C01 | Roles | Gerencia como único perfil | **Se mantienen los 4 roles de cliente** (Administrador, Marketing, Operador, Solo lectura) + se expone el 5º rol ya existente en backend (Administrador de proyecto), con etiquetas y descripciones unificadas | Implementado — decisión distinta a la propuesta, por instrucción de Dirección |
| C02 | Soporte | WhatsApp exclusivo, sin tickets | **Híbrido**: WhatsApp es puerta de entrada, el ticket es el registro único | Implementado — decisión distinta a la propuesta |
| C03 | Tickets y adjuntos | Diferir a Fase 2 | **Se lanza ahora**: formulario con categoría y adjuntos, código SUP, "Mis solicitudes", respuesta y reapertura | Implementado ahora, no en Fase 2 |
| C04 | SLA y pausas | Matriz propuesta (1h/4h/1h/4h ... ver detalle) | Matriz aplicada exactamente como propuso jefatura + reglas de pausa/recordatorio/cierre | Implementado, coincide con la propuesta |
| C05 | Facturación | Video con plan, SQLs, WhatsApp, alertas, próximo cobro | Pantalla construida punto por punto según el guion del Video 18 | Implementado, listo para grabar |
| C06 | Google Calendar | Asistido en MVP, OAuth propio en Fase 2 | **Ya estaba en Fase 2** (OAuth self-service del propio negocio) desde antes de esta sesión; no se tocó | Ya implementado, superando la propuesta de MVP |
| C07 | Seguridad de tokens Meta | Definir protección, rotación y revocación | Migrados a Supabase Vault + acción de revocar/reemplazar desde la UI | Implementado |
| C08 | Cobertura mínima de FAQs | ≥2 FAQs por categoría mínima | 23 FAQs publicadas, 6 categorías mínimas con ≥2 cada una (incluye las 2 categorías nuevas que pedía C08) | Implementado |
| C09 | Eliminar "BRE" | Quitar el término de texto visible | Texto **y** ruta (`/onboarding-bre` → `/configuracion-inicial`) con redirect permanente | Implementado, más allá de lo pedido |
| C10 | Separar flujo actual/futuro | Documentar MVP=WhatsApp, Fase 2=tickets | No aplica tal cual: como C02/C03 se resolvieron distinto, ambos flujos (WhatsApp y tickets) están vigentes hoy, documentados como uno solo en el runbook de soporte | Resuelto de forma distinta a la propuesta |
| C11 | Cuenta y costo de OpenAI | Confirmar responsable de pago | Ya decidido y en producción desde antes: Simplia asume el costo con una key global | ⚠️ **SUPERADO por SL-PMO-010 (2026-07-30)**: el modelo cambió a 3 claves por superficie |
| C12 | Alcance de Ajustes | Publicar solo lo que existe y pasó QA | El bloqueo real que impedía que "Publicar/Rollback" tuviera efecto (`Bring BRE bot version` ignoraba el estado publicado) quedó corregido en n8n | Bloqueo técnico resuelto; el módulo Ajustes → Bot sigue en construcción (ver `docs/ajustes/`) |

## 4. Detalle por decisión

### C01–C02–C03–C10. Roles y soporte: por qué la resolución difiere de la propuesta

Jefatura propuso simplificar el MVP a un perfil único y a un canal exclusivo de WhatsApp, dejando tickets, códigos SUP, adjuntos e historial para una Fase 2 posterior. Dirección revisó esa propuesta durante esta sesión y decidió lo contrario en ambos puntos, con el razonamiento siguiente:

- **Roles:** el producto ya tenía diferenciación real de valor por rol (Marketing ve embudo/scoring/reportes; Operador ve seguimiento/rendimiento; Solo lectura ve solo consulta). Reducirlo a un perfil único habría sido un retroceso, no una simplificación. Se optó por mantener los cuatro roles y robustecerlos: un único archivo de etiquetas y descripciones (`src/domain/auth/roleLabels.ts`), corrección de una fuga real (el sidebar mostraba el slug crudo en inglés, p. ej. `company owner`), y exposición del rol `project_admin` — que ya existía en el backend y se aceptaba en invitaciones, pero no se ofrecía en la pantalla de Equipo.
- **Soporte:** el sistema de tickets (`support_tickets`, SLA en horas hábiles, adjuntos privados, consola en `/admin`) ya estaba construido en el código antes de esta revisión; lo único que faltaba era que el cliente lo viera. En vez de ocultarlo hasta una Fase 2, se decidió exponerlo ya: el cliente ahora tiene "Mis solicitudes" con estado, respuesta del equipo, adjuntos y reapertura, y WhatsApp funciona como puerta de entrada al mismo registro (un caso reportado por WhatsApp lo carga el agente con `source_channel='whatsapp_group'` y aparece con su propio código SUP).

Esto vuelve parcialmente obsoleta la lógica de C10 (documentar un flujo "actual" limitado a WhatsApp y uno "futuro" de tickets): ambos coexisten desde ya, y así quedan documentados en `docs/help-center/OPERACION_SOPORTE_SLA_Y_CANALES.md`.

### C02. Grupo de WhatsApp por empresa

Se implementó **un grupo de WhatsApp por negocio**, no un grupo general compartido. El campo para cargar el link de invitación se agregó al mismo formulario de activación de Chatwoot en `/admin` (`PendingActivationsTab.tsx`), para que no se olvide configurarlo cuando ya existen empresa, contacto y correo. Se guarda en `support_channels` con `channel_type='whatsapp_group'`, `status='active'`, único por organización. El botón "Escribir por WhatsApp" en `/ayuda` solo se muestra si existe un canal activo para esa organización. A la fecha de este documento, ningún negocio real tiene todavía un grupo cargado — es una capacidad nueva que se irá poblando con cada activación desde ahora.

### C04. Matriz de SLA y reglas de pausa

La matriz propuesta por jefatura se implementó tal cual, corrigiendo tres errores que tenía el código antes de esta revisión:

| Prioridad | Primera respuesta | Resolución | Estado antes de esta sesión |
|---|---|---|---|
| P0 Crítica | 1 hora hábil | 4 horas hábiles | Resolución en `0` horas (P0 vencía antes de crearse) |
| P1 Alta | 4 horas hábiles | 9 horas hábiles (1 día) | Correcto |
| P2 Media | 9 horas hábiles (1 día) | 27 horas hábiles (3 días) | Resolución en 18 horas (2 días, no 3) |
| P3 Baja | 18 horas hábiles (2 días) | 45 horas hábiles (5 días) | Resolución en 27 horas (3 días, no 5) |

Con el error original, P0 (crítica) tenía el plazo de resolución **más laxo** de las cuatro prioridades — el peor caso posible para un bug de este tipo. Corregido en `supabase/functions/_shared/support-sla.ts`.

Reglas de pausa/recordatorio/cierre, también según la propuesta de jefatura:

- El reloj se pausa cuando el ticket pasa a `waiting_customer` y se reanuda cuando el cliente responde (`paused_at` / `paused_business_minutes`, aplicado de forma consistente por `applyStatusTransition()` en los tres flujos que cambian estado — antes, un cambio de prioridad simultáneo perdía la pausa).
- Recordatorio a los 2 días hábiles (1080 minutos) sin respuesta del cliente.
- Cierre administrativo reabrible a los 5 días hábiles (2700 minutos) sin respuesta.
- Cron `support_sla_sweep` cada 30 minutos, desplegado con el barrido activo.

### C05. Facturación y consumo

Se construyó pantalla por pantalla siguiendo el guion aprobado del Video 18: tarjeta de plan (nombre, valor base, ciclo), consumo de SQLs (incluidos/usados/disponibles/adicionales + tarifa), consumo de WhatsApp (mismo desglose), próximo pago siempre visible con desglose de base + extras de SQL + extras de WhatsApp (antes se ocultaba si había saldo pendiente), historial de períodos con su propio desglose, y datos fiscales con confirmación al cambiar RUC/razón social (esto último ya existía). La infraestructura de datos ya viajaba al navegador desde antes; el trabajo fue tipar y renderizar lo que faltaba.

Alertas de consumo: in-app siempre visibles al 70/90/100 % del cupo incluido (SQLs y WhatsApp por separado); correo únicamente al 90 % y 100 %, para no generar fatiga de notificaciones con el umbral más bajo. Lógica pura en `src/domain/billing/usageAlerts.ts`, barrido cada 15 minutos (`usage-alerts-sweep`), idempotente por período y umbral.

### C06. Google Calendar y Gmail — no se tocó

Jefatura asumía que el MVP todavía pedía a Simplia configurar Google Calendar por el negocio, dejando el OAuth propio para una Fase 2. Eso ya no es así: desde antes de esta sesión, el propio negocio conecta su cuenta de Google en el último paso del onboarding (Client ID/Secret propios + consentimiento OAuth), y tanto los correos del bot como (para el flujo de reuniones) la creación de eventos y enlaces de Meet ya usan esa cuenta propia. Por instrucción explícita de Dirección, esta integración **no se modificó**; el trabajo de esta sesión se limitó a confirmar en el código de n8n que los tres secretos (`google_calendar_client_id`, `google_calendar_client_secret`, `google_oauth_refresh_token`) se siguen resolviendo por Vault en el nodo `Resolve Business` de ambos workflows. La verificación end-to-end con un negocio real (intercambio refresh→access token, envío real desde el Gmail del negocio, creación real del evento) queda pendiente de una prueba en vivo — ver sección 7.

### C07. Seguridad de tokens de Meta

Antes de esta sesión, los tokens de Meta CAPI y Meta Ads Insights vivían en columnas de texto plano (`cw.meta_capi_configs.access_token`, `cw.meta_ads_configs.access_token`), leídos también en texto plano por el nodo `Resolve Business` de n8n. Se migraron a Supabase Vault en tres pasos:

1. Ampliación aditiva del whitelist de `organization_integration_secrets.secret_key`, nueva función `delete_organization_secret`, backfill de Vault para los negocios reales existentes (verificado byte a byte) y columnas `access_token` pasadas a nullable sin borrar nada.
2. `Resolve Business` en `citas` y `reuniones` cambiado para leer ambos tokens vía `get_organization_secret(...)` en vez de la columna en texto plano.
3. Acción `revoke_token` nueva en `meta-capi` y `meta-campaign-insights`, con botón "Revocar token" en la UI de configuración de cada integración.

Vaciar las columnas de texto plano y eliminarlas queda fuera de alcance de este documento (ver sección 8).

### C08. Cobertura mínima de FAQs

Se dividió el interruptor único en dos (`faqs_enabled` / `videos_enabled`): las FAQs ya están **encendidas en producción**; los videos siguen en "Próximamente" hasta que existan los 12 Loom grabados. Se agregaron las dos categorías que pedía C08 (`zero_data` = "Datos en cero", `sql` = "SQL y calificación") y se publicaron 23 FAQs, con las 6 categorías mínimas exigidas por C08 (Empieza aquí, Dashboard, Datos en cero, SQL, Facturación, Soporte) cubriendo 2 o más cada una.

### C09. Eliminación del término "BRE"

Se reemplazó en texto **y en la ruta**, con redirect permanente:

- Ruta: `/onboarding-bre` → `/configuracion-inicial` (`src/shared/navigation/routes.ts`), con `LegacyOnboardingRedirect` preservando `search` y `hash` — necesario porque el enlace de confirmación de Google Calendar ya enviado a negocios reales usa la ruta vieja con `?gcal=connected`, y ese redirect nunca debe eliminarse.
- 8 textos visibles al cliente reemplazados por "configuración inicial" / "configuración del agente" (`Register.tsx`, `PaymentRequired.tsx`, `CheckoutStatusPage.tsx`, `CheckoutPage.tsx`, `OnboardingBreRoute.tsx`) más 3 mensajes de error de backend que llegaban al toast del cliente.
- Nueva versión del documento de Términos y Condiciones (`2026-07-p2`) sin la palabra "BRE", sin tocar la versión ya firmada por clientes existentes.
- `index.html`: título, idioma y metadatos Open Graph en español, sin la marca de la plantilla original del proyecto.

### C11. Cuenta y costo de OpenAI

> ⚠️ **Esta decisión quedó superada el 2026-07-30 por `SL-PMO-010`.** Lo que sigue se conserva como registro de lo que se decidió en su momento, no como el modelo vigente. Hoy el costo se reparte por superficie: la clave global de Simplia cubre solo el onboarding, una clave por cliente (también de Simplia) cubre la app, y **el propio negocio paga la del bot**.

Ya resuelto y en producción antes de esta revisión: Simplia asume el costo de OpenAI con una única key global (`OPENAI_API_KEY`), replicada en Supabase Secrets, GCP Secret Manager (worker de onboarding) y la credencial "Testings" de n8n. Ningún negocio conecta ni paga su propia cuenta de OpenAI; el vault `openai_api_key` por-organización es legado y ya no se usa. No requirió cambios en esta sesión, solo quedar documentado aquí como respuesta formal a C11.

### C12. Alcance de Ajustes

El bloqueo técnico real que impedía que "Publicar" y "Rollback" desde `/ajustes` tuvieran efecto quedó identificado y corregido: el nodo `Bring BRE bot version` de ambos workflows de n8n tomaba siempre la última versión del prompt por número (`order by pv.version_number desc`), sin mirar su estado. Se cambió a:

```sql
order by (pv.status = 'published') desc, pv.version_number desc
limit 1;
```

con degradación segura — un negocio sin ninguna versión `published` todavía sigue tomando la última, para no apagar bots durante la transición. Verificado por lectura en ambos workflows tras la edición manual (ver sección 6). Confirmado por SQL que, a la fecha, **ninguna** versión de prompt está en estado `published` para los dos negocios reales conectados — es decir, la función "Publicar" del módulo Ajustes nunca se había usado en producción hasta ahora, porque no tenía ningún efecto real. El módulo Ajustes → Bot en sí (edición por módulo, regeneración controlada, ciclo candidate/published/archived completo) sigue en construcción según el diseño de `docs/ajustes/PLAN_MODULO_AJUSTES_SETTINGS_BOT.md`; el Video 19 no debe grabarse hasta que ese módulo exista y pase QA, tal como pedía C12.

## 5. Hallazgos técnicos no contemplados en el documento original

Ninguno de estos aparecía en la revisión de jefatura; se encontraron auditando el código durante esta sesión:

| Hallazgo | Riesgo si no se corregía | Corrección |
|---|---|---|
| `resolutionHours.p0 = 0` | La prioridad crítica vencía antes de crearse — el plazo más laxo de las cuatro | Corregido a 4 horas hábiles (ver C04) |
| Migración `20260725160000_recurring_dunning_v2.sql` committeada pero nunca aplicada | El cron diario de recordatorios de cobro fallaba con 500 en silencio desde su despliegue | Aplicada a producción, verificada con una invocación de prueba (200, no 500) |
| `Bring BRE bot version` ignoraba `status='published'` | "Publicar" y "Rollback" en Ajustes no tenían ningún efecto real | Corregido (ver C12) |
| Tokens de Meta en texto plano, leídos así por n8n | Sin rotación ni revocación posible sin tocar la base de datos directamente | Migrado a Vault (ver C07) |
| Predicados de rol de Meta discrepantes entre frontend y backend | `company_owner` podía configurar Meta en la UI pero el backend se lo rechazaba | Unificados |

## 6. Estado de n8n verificado en esta sesión

Los workflows `citas` (`AxLLw9gXslVlv4Mn`) y `reuniones` (`wPpki2jnvFZNInw3`) corren en una instancia externa de n8n (Railway), fuera de este repositorio — ver `N8N_WORKFLOW.md`. La API pública de n8n rechaza estructuralmente cualquier `PUT` que incluya `settings.binaryMode` / `settings.availableInMCP` (error 400 "additional properties"), incluso reenviando esos valores tal cual los devuelve un `GET` — por lo que las dos ediciones de esta sesión (tokens Meta por Vault en `Resolve Business`, orden por versión publicada en `Bring BRE bot version`) se aplicaron manualmente desde la interfaz de n8n, y se verificaron después por lectura (`GET`, sin riesgo): mismos `settings`, mismo número de nodos (142 en `citas`, 155 en `reuniones`), mismos nodos deshabilitados, ambos cambios de consulta presentes tal como se especificaron.

El gate de kill switch (`bot_enabled`) y horario de atención (`bre.service_hours`), que una revisión previa daba por pendiente, ya estaba completamente implementado y activo en ambos workflows antes de esta sesión: `Resolve Business → Variables → Incoming Message? → activation schedule → Does it meet the schedule? → [cumple] Agent? / [no cumple] No Operation, do nothing`. Se revisó el grafo completo de conexiones para confirmar que, si el bot está apagado o fuera de horario, la ejecución termina ahí y nunca llega a los nodos que arman o envían una respuesta.

## 7. Pendiente real, no delegable a jefatura ni a Producto

- **Prueba en vivo del kill switch y del horario de atención** con un negocio de prueba: apagar el bot, confirmar cero respuesta; encenderlo, confirmar respuesta normal; repetir con una ventana horaria configurada dentro y fuera de rango.
- **Endurecimiento defensivo del cálculo de zona horaria** en el nodo `activation schedule` (reemplazar `new Date(new Date().toLocaleString(...))` por `Intl.DateTimeFormat(...).formatToParts()`, determinista): el cambio está preparado pero no aplicado — ningún negocio real tiene todavía horario de atención configurado, así que esa rama del código no se ejecuta hoy en producción.
- **Verificación end-to-end de Google Calendar/Gmail** con un negocio real (sección C06).
- **Grabación de los 12 videos de lanzamiento y de las FAQs restantes** — trabajo de Contenido, no de esta revisión técnica.

## 8. Fuera de alcance de este documento

- Vaciar y eliminar las columnas `access_token` en texto plano de `cw.meta_capi_configs`/`cw.meta_ads_configs` (Release 2 y 3 del plan de Vault) — se deja nullable una release más; existe una réplica externa documentada en `docs/reference/` que aún las selecciona.
- Cambiar la integración de Google OAuth por instrucción explícita de Dirección (ver C06).
- Cualquier cambio de precios, cupos o modelo comercial — este documento solo confirma cuál ya está vigente (C11) y verifica que la pantalla lo refleje (C05).

## 9. Control del documento
