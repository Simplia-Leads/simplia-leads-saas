# Configuración inicial de SimpliaLeads: producto, arquitectura y operación

Documento canónico del onboarding que está en producción. Describe el comportamiento vigente; el historial de migraciones de base de datos permanece en `ONBOARDING_BRE_MIGRATION.md`.

## 1. Alcance

La configuración inicial recopila contexto público y operativo de un negocio, genera la versión inicial de su asistente y prepara sus conexiones. No crea un CRM nuevo, no cambia la facturación y no configura Chatwoot desde la cuenta del cliente.

Rutas:

- Canónica: `/configuracion-inicial/:projectId`.
- Entrada sin proyecto: `/configuracion-inicial` resuelve el proyecto único del negocio o permite nombrarlo si aún no existe.
- Compatibilidad: `/onboarding-bre` y `/onboarding-bre/:projectId` redirigen a la ruta canónica conservando query y hash.
- Paso restaurable: `?paso=<OnboardingStepId>`; los mini-pasos internos usan `&sub=<id>`.

## 2. Acceso y roles

| Rol | Comportamiento |
|---|---|
| `company_owner`, `company_admin`, `project_admin` | Recorren el onboarding del negocio. No ven información técnica interna. |
| `platform_admin` | Puede abrir cualquier proyecto autorizado. Ve `Revisión técnica` como último paso de `Tu embudo de ventas`, incluso cuando entra al negocio mediante view-as. |
| `platform_admin` sin view-as | No configura credenciales de un negocio; en Conecta y activa recibe un enlace al portal interno. |
| `platform_admin` con view-as | Opera sobre la organización seleccionada y ve el estado real de sus conexiones, manteniendo además la revisión técnica por su rol. |
| `operator`, `viewer`, `marketing` | No pueden abrir el wizard. |

La ruta `admin.review` se valida en dos capas: no forma parte de las etapas visibles de un cliente y el componente técnico exige el rol real `platform_admin`. No basta escribir la URL.

## 3. Recorrido visible

La coordinación y la bienvenida viven antes del progreso. Después aparecen tres partes.

### 3.0 Coordinación obligatoria

Antes de mostrar la bienvenida de prerrequisitos, `?paso=coordination` presenta dos pantallas:

1. el alcance completo del acompañamiento: configuración inicial, funnel comercial, una capacitación de 1 hora y una sesión de soporte de 30 minutos, para un total de dos sesiones;
2. el medio de coordinación. WhatsApp es la opción principal y exige código de país, número válido y consentimiento. Debajo se ofrece, con menor jerarquía, coordinar por correo electrónico.

`Solicitar coordinación` permanece bloqueado por validación hasta que exista uno de los dos medios y el consentimiento. Al guardar, `onboarding-bre-api` crea o actualiza `bre.onboarding_coordination_requests`, registra auditoría y envía una notificación interna idempotente cuando el dato es nuevo o cambió. Solo entonces se abre la bienvenida de prerrequisitos y, después, las tres partes existentes. La compuerta aplica por igual a organizaciones de prueba y de pago; escribir manualmente otro `?paso=` no la evita.

### 3.1 Tu negocio

1. `business.website`: sitio web obligatorio.
2. `business.social`: redes opcionales seleccionadas por el negocio; Instagram acepta tanto el enlace público como `@usuario`/`usuario` y LinkedIn sigue como Próximamente.
3. `business.analysis`: análisis de las fuentes. El proceso continúa en segundo plano y la interfaz pasa a la siguiente tarea disponible.
4. `business.review`: confirma una pregunta a la vez; al terminar vuelve al resumen de lo encontrado para comprobar o corregir antes de avanzar. La revisión completa se abre en un diálogo amplio.
5. `business.internal`: modelo de negocio, ticket, LTV y CAC en mini-pasos, con cálculo asistido sin persistir resultados inventados. La estimación rápida de CAC pide solo gasto total de adquisición y clientes nuevos del mismo periodo.
6. `business.catalog`: explica para qué sirve el catálogo, permite fichas manuales o importar la plantilla existente y muestra una conversación simulada basada en las fichas actuales.

### 3.2 Tu embudo de ventas

Orden desde 2026-10-26: primero lo que define el negocio (objetivo, tiempo, tono) y al final la conversación que lo usa (preguntas + datos). Antes las preguntas iban primero y «Datos que pedirá» varios pasos después, así que el negocio armaba sus preguntas sin saber que podía pedir datos distintos según cada respuesta. Detalle de diseño y decisiones: [`PREGUNTAS_Y_DATOS_POR_RUTA.md`](PREGUNTAS_Y_DATOS_POR_RUTA.md).

1. `funnel.objective`: citas presenciales o reuniones online.
2. `funnel.locations`: solo aplica a citas presenciales; en reuniones se omite por completo.
3. `funnel.schedule`: días, horarios, intervalo, capacidad y, para reuniones, duración y zona horaria. El selector semanal comparte el mismo diseño en reuniones y sedes, ofrece presets (lunes a viernes, todos o fin de semana), estados abierto/cerrado y copia del primer horario a los días activos.
4. `funnel.style`: tono y uso de emojis con conversación simulada.
5. `funnel.qualifying` («Qué preguntar antes»): explica las preguntas previas (siete pantallas de guía con indicador animado, que se desactiva con `prefers-reduced-motion`), permite activarlas o continuar sin ellas y, si se activan, abre el editor **«Preguntas y datos»**: resumen con los **datos generales** (se piden en toda ruta que llega a la agenda) y cada pregunta con sus respuestas, destino y lo que pide al agendar; y un editor de pregunta en pasos (pregunta → respuestas → qué pasa con cada respuesta → qué datos pedir para agendar). En «¿Qué pasa con cada respuesta?» el selector ofrece siempre **«＋ Crear nueva pregunta»**, que abre la pregunta hija ahí mismo y, al guardarla, vuelve a la pregunta de origen con la respuesta ya conectada. Con preguntas activas, árbol y datos se guardan juntos (`save_qualifying_flow`).
6. `funnel.lead-data` («Datos que pedirá»): **solo aparece si el negocio decidió no hacer preguntas**. Recorre uno por uno nombre, celular, correo, identificación, edad y ciudad; luego permite datos propios. Cada dato define si se pide, si es obligatorio y, para nombre e identificación, en qué momento se pide.
7. `funnel.summary`: resumen de los datos actuales y generación del asistente.
8. `admin.review`: solo `platform_admin`; revisión de AI Brain, prompt candidato, matcher y datos operativos antes de continuar.

El negocio no ve el paso 8. Después de generar pasa directamente a Conecta y activa.

Desactivar las preguntas ya no las pierde: el árbol y las condiciones de sus datos de ruta se archivan (`bre.qualifying_config.archived_flow`) y, al volver a activarlas, el paso ofrece «Restaurar mis preguntas». Corregir la agenda o cambiar el objetivo tampoco borra los datos del lead (`invalidateFromAgenda`).

### 3.3 Conecta y activa

`ConnectStep` presenta una pantalla a la vez, con navegación Anterior/Continuar y acceso directo a cada pantalla. **Las pantallas dependen del plan** (`connectSlideRoutesFor`, `buildConnectStepRequirements`; cierre completo en la §12 y en `CIERRE_POR_PLAN_Y_AGENDAMIENTO_SIN_CORREO.md`):

| Paso | Prueba | Pago | Para qué sirve |
|---|---|---|---|
| `activate.telegram` | Opcional | No aparece | Prepara un bot de Telegram con el token de BotFather; el canal se provisiona cuando Simplia activa Chatwoot. Incluye el mismo manual paso a paso disponible en Integraciones. |
| `activate.website` | Opcional | No aparece | Prepara el widget del sitio web; el código se consulta después desde Integraciones. Incluye un manual compartido que explica la preparación, instalación y prueba. |
| `activate.google` | Bloqueado (modo `demo`) | **Opcional** | Define desde qué Gmail u Outlook salen las confirmaciones. Para citas solo se configura correo; para reuniones también se elige Google Calendar/Meet o Microsoft Calendar/Teams. Sin él el asistente agenda en modo `no_email`. |
| `activate.openai` | No aparece | **Obligatoria** | Guarda la clave propia del negocio que permite al asistente responder conversaciones. En prueba la pone Simplia. |
| `activate.notifications` | No aparece | Opcional, **solo si ya hay un correo conectado** | Define los correos que reciben avisos por dudas, errores y cancelaciones; sin correo no hay cómo enviarlos. |
| `activate.waiting` | Sí | Sí | Revisa requisitos, solicita la activación idempotente y espera a que Simplia conecte Chatwoot. |

En prueba no hay ninguna conexión obligatoria: el cierre es «Antes de terminar» (Telegram y sitio web, opcionales) y la espera. En un alta pagada la única obligatoria es la clave propia de OpenAI. Meta Ads y Meta CAPI no aparecen en el onboarding y se configuran después desde Integraciones. El servidor sigue la misma regla: `request_activation` no exige correo ni avisos, y `assertTrialActivationReady` tampoco, porque si lo exigiera ninguna prueba podría arrancar.

Al activar una prueba, Simplia carga desde `/admin` tres piezas técnicas: Chatwoot, `openai_api_key_bot` temporal y `openai_api_key_app`. La procedencia de la clave del bot se registra como `simplia_trial`. Cuando la organización convierte a un plan, `ProtectedRoute` obliga a abrir `activate.openai` en una compuerta de pantalla completa: el resto de la aplicación queda oculto, pero siguen disponibles la guía integrada y Ayuda. La entrada sin `projectId` conserva `?paso=activate.openai` al resolver el proyecto para evitar rebotes. Guardar la clave propia cambia la procedencia a `customer`, refresca el estado y desbloquea la app. Las claves existentes anteriores a este contrato se consideran del cliente por compatibilidad. El vencimiento sin pago conserva su ciclo de expiración; no convierte por sí solo la clave temporal en una clave exigible.

Para reuniones, correo y calendario pueden usar proveedores distintos si ambos están conectados. Para citas, `calendarProvider` no interviene en el requisito: basta el proveedor seleccionado para correo.

## 4. Estado y persistencia

- El servidor es la fuente de verdad de etapas, datos guardados y estado de integraciones.
- La coordinación previa se guarda por proyecto en `bre.onboarding_coordination_requests`; no depende de `localStorage` y sobrevive a dispositivo, recarga y cierre de sesión.
- `model/onboardingJourney.ts` traduce los estados existentes a identificadores visibles y estables.
- El último paso se guarda por proyecto en `localStorage` como `sl-onb-progress:v2:<projectId>` con `v`, `stepId` y `updatedAt`.
- Los formularios no secretos usan borradores locales versionados y con debounce. Al guardar en el backend se elimina el borrador correspondiente.
- API keys, client secrets, tokens y credenciales OAuth nunca se escriben en URL ni almacenamiento local.
- Los callbacks OAuth conservan `gcal` o `ms` solo hasta mostrar el resultado y limpiar esos parámetros.
- La solicitud `request_activation` es idempotente; reabrir la espera no duplica el aviso.

## 5. Contratos y datos que no cambian

El rediseño usa los clientes existentes:

- `OnboardingBreApiClient`: coordinación previa, proyecto, fuentes, contexto, catálogo, preguntas, objetivo, sedes, agenda, datos del lead, estilo y generación.
- `OrganizationIntegrationsClient`: estado de conexiones, credenciales Google/Microsoft, Telegram/sitio web pendientes, OpenAI del bot y solicitud de activación.
- `OrganizationSettingsClient`: correos de notificación.

La migración `20261022120000_trial_onboarding_integrations.sql` añade el estado de procedencia de la clave del bot y el staging de canales opcionales. Los tokens permanecen en Vault; la operación Chatwoot continúa en `cw.*`.

Claves de IA:

- `OPENAI_API_KEY`: global de Simplia para la IA del onboarding.
- `openai_api_key_bot`: en demo la carga Simplia temporalmente desde `/admin`; al contratar, el negocio debe reemplazarla en `activate.openai` por su propia clave.
- `openai_api_key_app`: clave que Simplia carga para funciones de la aplicación; no la pide el onboarding del cliente.

## 6. Arquitectura frontend

| Responsabilidad | Ubicación |
|---|---|
| Orquestación, URL, permisos y restauración | `src/features/onboarding-bre/ui/ProjectWizard.tsx` |
| Etapas, partes y aplicabilidad | `src/features/onboarding-bre/model/onboardingParts.ts` |
| IDs estables y persistencia del recorrido | `src/features/onboarding-bre/model/onboardingJourney.ts` |
| Prerrequisitos y mensajes de bloqueo | `src/features/onboarding-bre/model/stageGating.ts` |
| Copy común | `src/features/onboarding-bre/model/onboardingStepCopy.ts` |
| Pantallas | `src/features/onboarding-bre/ui/steps/` |
| Coordinación previa y validación | `CoordinationStep.tsx` + `model/onboardingCoordination.ts` |
| Revisión técnica | `src/features/onboarding-bre/ui/admin/aiBrainReview.tsx` |
| Shell, ayuda y borradores | `src/features/onboarding-bre/ui/shared/` |
| Controles compartidos de integraciones | `src/shared/ui/integrations/` |

Los componentes de UI no consultan Supabase directamente. Usan los clientes de infraestructura y TanStack Query para estado de servidor.

## 7. Seguridad y aislamiento

- La organización del cliente se resuelve desde la sesión o el contexto view-as validado, nunca desde un ID libre enviado por el navegador.
- La revisión técnica se decide por el rol real del usuario.
- Las claves se muestran como campos de contraseña y el backend responde solo estados `configured`, no sus valores.
- Chatwoot no aparece en la experiencia del negocio. Simplia lo conecta desde `/admin`.
- Telegram y sitio web se guardan como configuración pendiente por organización y se provisionan al activar Chatwoot; el token de Telegram nunca sale de Vault.
- El manual de Telegram reutiliza la guía audiovisual aprobada. El manual del sitio web es un componente compartido entre onboarding e Integraciones. Una vez creado el canal, `list_channels` devuelve el `website_token` público y la base de Chatwoot para que el negocio pueda volver a abrir y copiar su código de instalación; no expone una credencial privada.
- Las recomendaciones, ejemplos y previews no persisten valores ficticios.

## 8. Responsive y accesibilidad

- Objetivo mínimo de 44 px para controles interactivos.
- Foco visible, labels asociados y estados que no dependen únicamente del color.
- Contenido primero y preview después en móvil/tablet; dos columnas cuando hay espacio.
- La coordinación conserva una sola columna para el formulario, WhatsApp como opción principal y correo como alternativa textual de menor jerarquía.
- Sin overflow horizontal en 390×844, 1024×768, 1366×768, 1440×900 y 1920×1080.
- Transiciones breves y respeto de `prefers-reduced-motion`.
- Los mapas y revisiones extensas se abren en diálogos grandes, no como páginas saturadas.

## 9. Verificación obligatoria

Antes de integrar:

```sh
npm run lint
npm run check
node --env-file=.env.qa scripts/qa/ui-smoke-onboarding-v2.mjs
npx wrangler deploy --dry-run
```

El smoke debe verificar como mínimo:

- cliente nuevo y proyecto parcial;
- compuerta de coordinación para prueba y pago, teléfono válido, alternativa por correo, consentimiento, persistencia y bloqueo al manipular `?paso=`;
- URL, atrás/adelante, recarga y borradores;
- citas versus reuniones;
- catálogo, preguntas y datos del lead;
- condiciones de datos del lead basadas en respuestas guardadas por Preguntas filtro;
- las condiciones solo aparecen para datos que se piden al agendar: Nombre completo
  e Identificación, cuando están «Al inicio», se solicitan antes del filtro y no
  admiten una condición; «Obligatorio» controla si el dato puede omitirse, no la
  rama en la que aplica;
- al publicar, los datos pendientes de solicitudes abiertas adoptan la nueva
  configuración y sus títulos visibles; el árbol de preguntas, las respuestas ya
  recibidas y las solicitudes cerradas permanecen intactos;
- ausencia de Revisión técnica para el cliente y presencia para `platform_admin`;
- las pantallas de conexión de cada plan (prueba: Telegram y sitio web; pago: correo, clave de OpenAI y avisos) y su copy dependiente del objetivo;
- activación bloqueada si falta un requisito obligatorio (en pago, la clave de OpenAI);
- teclado, movimiento reducido, consola limpia y ausencia de overflow.

## 10. Producción y rollback

Producción se despliega únicamente desde un SHA ya integrado en `main` y desde un worktree limpio:

1. registrar SHA de `origin/main` y versión productiva actual;
2. ejecutar instalación limpia, checks y dry-run;
3. desplegar `simplia-leads-saas` incluyendo el SHA en el mensaje;
4. ejecutar smoke HTTP y autenticado sobre una organización QA;
5. registrar Version ID y Deployment ID nuevos.

Se revierte inmediatamente a la versión registrada si hay loop de autenticación, un requisito obligatorio no se puede guardar, un cliente ve la revisión técnica, un administrador no la ve, falla una integración existente o aparece rotura/overflow severo.

## 11. Límites intencionales

- No hay CRM, health score ni motor nuevo de plantillas dentro del onboarding.
- El resumen del embudo se deriva de la configuración existente y no se guarda como objeto separado.
- No hay autoguardado al servidor por tecla; varias acciones disparan análisis o invalidaciones de negocio.
- La reanudación exacta entre dispositivos llega hasta lo que ya guardó el backend. Los borradores solo se recuperan en el mismo navegador.
- El editor compartido de Asistente de Ventas y las páginas Ajustes, Facturación y Dashboard no cambian por este recorrido.

## 12. Cierre por plan (2026-10-26)

- **Prueba:** tras «Generar mi asistente», la pantalla «Antes de terminar» (Telegram y Sitio web, opcionales) y luego la espera. Correo y calendario quedan bloqueados.
- **Pago:** correo y calendario opcionales, clave de OpenAI obligatoria y avisos solo si hay correo conectado. Telegram y Sitio web no aparecen.
- Detalle: `docs/onboarding-cliente/CIERRE_POR_PLAN_Y_AGENDAMIENTO_SIN_CORREO.md`.
