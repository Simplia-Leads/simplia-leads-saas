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

La bienvenida vive antes del progreso. Después aparecen tres partes.

### 3.1 Tu negocio

1. `business.website`: sitio web obligatorio.
2. `business.social`: redes opcionales seleccionadas por el negocio; LinkedIn sigue como Próximamente.
3. `business.analysis`: análisis de las fuentes. El proceso continúa en segundo plano y la interfaz pasa a la siguiente tarea disponible.
4. `business.review`: confirma una pregunta a la vez; la revisión completa se abre en un diálogo amplio.
5. `business.internal`: modelo de negocio, ticket, LTV y CAC en mini-pasos, con cálculo asistido sin persistir resultados inventados.
6. `business.catalog`: explica para qué sirve el catálogo, permite fichas manuales o importar la plantilla existente y muestra una conversación simulada basada en las fichas actuales.

### 3.2 Tu embudo de ventas

1. `funnel.qualifying`: explica las preguntas previas, permite activarlas o continuar sin ellas, presenta destinos de ruta y una recomendación determinística, y luego abre el editor completo con preview y mapa en diálogo.
2. `funnel.objective`: citas presenciales o reuniones online.
3. `funnel.locations`: solo aplica a citas presenciales; en reuniones se omite por completo.
4. `funnel.schedule`: días, horarios, intervalo, capacidad y, para reuniones, duración y zona horaria.
5. `funnel.lead-data`: recorre uno por uno nombre, celular, correo, identificación, dirección y ciudad; luego permite datos propios. Cada dato define si se pide, si es obligatorio y cuándo se solicita.
6. `funnel.style`: tono y uso de emojis con conversación simulada.
7. `funnel.summary`: resumen de los datos actuales y generación del asistente.
8. `admin.review`: solo `platform_admin`; revisión de AI Brain, prompt candidato, matcher y datos operativos antes de continuar.

El negocio no ve el paso 8. Después de generar pasa directamente a Conecta y activa.

### 3.3 Conecta y activa

`ConnectStep` presenta una pantalla a la vez, con navegación Anterior/Continuar y acceso directo a cada pantalla:

| Paso | Obligatorio | Para qué sirve |
|---|---:|---|
| `activate.google` | Sí | Define desde qué Gmail u Outlook salen las confirmaciones. Para citas solo se configura correo. Para reuniones también se elige Google Calendar/Meet o Microsoft Calendar/Teams. |
| `activate.openai` | Sí | Guarda la clave de OpenAI del negocio que permite al bot responder conversaciones. Incluye un botón grande hacia el video guía. |
| `activate.notifications` | Sí | Define los correos que reciben avisos por dudas, errores y cancelaciones. |
| `activate.meta` | No | Trae el rendimiento de campañas y anuncios de Meta al dashboard. |
| `activate.meta-capi` | No | Avisa a Meta cuando un lead agenda o compra para medir resultados de anuncios. |
| `activate.waiting` | — | Revisa requisitos, solicita la activación idempotente y espera a que Simplia conecte Chatwoot. |

La activación cuenta únicamente las tres conexiones obligatorias. Meta puede quedar sin configurar y completarse después desde Integraciones.

Para reuniones, correo y calendario pueden usar proveedores distintos si ambos están conectados. Para citas, `calendarProvider` no interviene en el requisito: basta el proveedor seleccionado para correo.

## 4. Estado y persistencia

- El servidor es la fuente de verdad de etapas, datos guardados y estado de integraciones.
- `model/onboardingJourney.ts` traduce los estados existentes a identificadores visibles y estables.
- El último paso se guarda por proyecto en `localStorage` como `sl-onb-progress:v2:<projectId>` con `v`, `stepId` y `updatedAt`.
- Los formularios no secretos usan borradores locales versionados y con debounce. Al guardar en el backend se elimina el borrador correspondiente.
- API keys, client secrets, tokens y credenciales OAuth nunca se escriben en URL ni almacenamiento local.
- Los callbacks OAuth conservan `gcal` o `ms` solo hasta mostrar el resultado y limpiar esos parámetros.
- La solicitud `request_activation` es idempotente; reabrir la espera no duplica el aviso.

## 5. Contratos y datos que no cambian

El rediseño usa los clientes existentes:

- `OnboardingBreApiClient`: proyecto, fuentes, contexto, catálogo, preguntas, objetivo, sedes, agenda, datos del lead, estilo y generación.
- `OrganizationIntegrationsClient`: estado de conexiones, credenciales Google/Microsoft, proveedores activos, OpenAI del bot, Meta y solicitud de activación.
- `OrganizationSettingsClient`: correos de notificación.

No se añaden tablas, migraciones, Edge Functions ni payloads públicos. Los datos continúan en `bre.*`, las configuraciones de organización en `public.*`, los secretos en Vault y la operación Chatwoot en `cw.*`.

Claves de IA:

- `OPENAI_API_KEY`: global de Simplia para la IA del onboarding.
- `openai_api_key_bot`: clave del negocio para las respuestas de su bot; se captura en `activate.openai`.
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
| Revisión técnica | `src/features/onboarding-bre/ui/admin/aiBrainReview.tsx` |
| Shell, ayuda y borradores | `src/features/onboarding-bre/ui/shared/` |
| Controles compartidos de integraciones | `src/shared/ui/integrations/` |

Los componentes de UI no consultan Supabase directamente. Usan los clientes de infraestructura y TanStack Query para estado de servidor.

## 7. Seguridad y aislamiento

- La organización del cliente se resuelve desde la sesión o el contexto view-as validado, nunca desde un ID libre enviado por el navegador.
- La revisión técnica se decide por el rol real del usuario.
- Las claves se muestran como campos de contraseña y el backend responde solo estados `configured`, no sus valores.
- Chatwoot no aparece en la experiencia del negocio. Simplia lo conecta desde `/admin`.
- Meta se guarda primero como configuración pendiente por organización y se copia a `cw.*` al activar Chatwoot.
- Las recomendaciones, ejemplos y previews no persisten valores ficticios.

## 8. Responsive y accesibilidad

- Objetivo mínimo de 44 px para controles interactivos.
- Foco visible, labels asociados y estados que no dependen únicamente del color.
- Contenido primero y preview después en móvil/tablet; dos columnas cuando hay espacio.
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
- URL, atrás/adelante, recarga y borradores;
- citas versus reuniones;
- catálogo, preguntas y datos del lead;
- ausencia de Revisión técnica para el cliente y presencia para `platform_admin`;
- las seis pantallas de conexión y su copy dependiente del objetivo;
- Meta omitible y activación bloqueada si falta un requisito obligatorio;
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
