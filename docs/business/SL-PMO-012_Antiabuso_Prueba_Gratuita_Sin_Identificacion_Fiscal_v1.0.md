# SL-PMO-012: El free trial deja de pedir identificación fiscal — antiabuso por correo

Registro de la decisión de quitar el RUC (u otro identificador fiscal) del registro de prueba gratuita,
del reemplazo de tres capas para el antifraude, y de la generalización del campo fiscal a "Número de
identificación de tu negocio" donde sí sigue haciendo falta.

| Campo | Valor |
| --- | --- |
| Código | SL-PMO-012 |
| Versión | 1.1 |
| Estado | **Decidido, implementado y cerrado** — PR-1 y PR-2 desplegados a producción. `ruc`/`ruc_fingerprint` ya no existen en ninguna tabla del proyecto. |
| Fecha | 2026-08-06 |
| Responsable | Simplia - Producto y Tecnología |
| Audiencia | Dirección, Gerencia |
| Detalle técnico | `CLAUDE.md` (bullets de billing y free trial), `docs/billing/FACTURACION_AL_CLIENTE.md`, `docs/guides/FREE_TRIAL_ROLLOUT.md` |

## Control documental

| Versión | Fecha | Cambio |
| --- | --- | --- |
| 1.0 | 2026-08-06 | Primera versión: decisión, las tres capas antiabuso, generalización del campo fiscal, migración expand/contract, hallazgos negativos. |
| 1.1 | 2026-08-06 | PR-2 (contracción) aplicado a producción. Sección 4 actualizada con el resultado real y la auditoría de pre-vuelo que encontró 3 funciones con referencias a columnas eliminadas que el listado original de la migración no cubría — habrían roto producción de haberse aplicado tal cual. Sección 7 actualizada con la verificación post-PR-2. |

---

## 1. El problema

El registro de prueba gratuita (`/register`) pedía un **RUC ecuatoriano válido** antes de dejar crear la
cuenta, y ese RUC era además la **única** llave que impedía que una misma persona abriera pruebas
ilimitadas (`trial_identity_registry.ruc_fingerprint`, único). Esto tenía dos problemas:

1. **Cierra el producto a un solo país.** Un RUC solo existe en Ecuador; cualquier negocio de otro país
   no podía siquiera empezar la prueba.
2. **Pide un dato fiscal a quien todavía no va a facturar nada.** El identificador fiscal real solo hace
   falta cuando el negocio paga y hay que emitirle un documento — no antes.

## 2. La decisión

**El free trial deja de pedir cualquier identificador fiscal.** El formulario de `/register` (modo
prueba) pasa de seis campos a cuatro: Nombre comercial, Correo, Contraseña, Confirmar contraseña — más
la casilla de Términos y, cuando esté activo, la verificación de Turnstile. El identificador fiscal se
sigue pidiendo, pero solo en `/checkout` (pago inicial o conversión de una prueba a plan pagado), donde
sí corresponde porque ahí se emite el documento de cobro.

Como el RUC dejó de existir en el flujo, algo tenía que reemplazarlo como llave antifraude. La decisión
fue **tres capas**, en este orden de precedencia:

1. **Correo normalizado como llave única.** `src/domain/billing/emailIdentity.ts` (espejo Deno en
   `supabase/functions/_shared/anti-abuse-email.ts`, paridad probada en
   `tests/features/antiAbuseParity.test.mjs`): minúsculas, recorta espacios; en Gmail los puntos del
   local-part no importan y todo lo que sigue a un `+` se descarta; en cualquier otro dominio solo se
   descarta el `+sufijo`. **`googlemail.com` se canoniza a `gmail.com`** antes de aplicar esas reglas —
   si no, `a@gmail.com` y `a@googlemail.com` generan huellas distintas y la llave se evade con una sola
   tecla. La huella HMAC-SHA256 de ese correo normalizado (`trial_identity_registry.email_fingerprint`)
   es ahora el índice único; el correo que realmente ve `handle_new_user` para crear la cuenta es el que
   la persona escribió tal cual, sin normalizar — normalizar solo afecta a la huella antiabuso, nunca a
   la cuenta real.
2. **Lista de dominios de correo desechables.** `billing_settings.trial_email_blocklist` (privada — no
   pública en `GET`, porque publicarla le da a un abusador el mapa exacto de qué dominios siguen
   funcionando), fusionada en tiempo de lectura con una semilla en código
   (`DISPOSABLE_DOMAIN_SEED`, ~30 dominios conocidos). Una allowlist explícita gana siempre sobre la
   blocklist.
3. **Límite por IP + Cloudflare Turnstile.** `trial_registration_attempts` registra **todo intento**,
   aceptado o no — la tabla anterior (`trial_registration_requests`) solo guardaba los que llegaban a
   crear una solicitud, y el patrón de abuso real es "probar 40 correos desde la misma conexión", que
   esa tabla no podía frenar. El límite por defecto es 3/hora y 5/día por IP
   (`billing_settings.free_trial.ip_max_per_hour`/`ip_max_per_day`, ajustable sin desplegar). Turnstile
   se integró (`src/shared/ui/security/TurnstileWidget.tsx`) pero **se despliega apagado**
   (`billing_settings.free_trial.turnstile_required = false`) durante 24 horas de observación antes de
   exigirlo — activarlo es un `UPDATE`, no un despliegue.

## 3. Dónde sigue existiendo el identificador fiscal

Se generaliza, no desaparece. `organization_billing_profiles.tax_id` + `tax_id_country` (antes solo
`ruc`) alimentan un campo único, "Número de identificación de tu negocio"
(`src/shared/ui/billing/TaxIdField.tsx`), con selector de país y ayuda contextual (RUC en Ecuador, NIT
en Colombia, RFC en México, RUT en Chile, CUIT en Argentina...). **Ecuador conserva exactamente el mismo
validador de siempre** — `public.is_valid_ec_ruc`/`src/domain/billing/ruc.ts` no se tocaron, siguen
cubiertos por los 18 tests existentes. El resto de países usa una validación genérica de forma (5-20
caracteres alfanuméricos con guiones); no se implementó el dígito verificador real de cada país porque
hoy no hay clientes fuera de Ecuador que lo justifiquen — se revisita si aparecen.

## 4. Migración de base de datos: expand/contract

Con solo tres organizaciones reales en producción (dos de prueba interna, una de pago), el argumento de
los datos favorecía un cambio en un solo paso. El argumento de la mecánica de despliegue no: `db push`,
`functions deploy` y el build de Cloudflare Pages son pasos independientes sin transacción entre ellos,
así que un renombrado directo habría dejado una ventana de minutos donde el código viejo intenta escribir
una columna que ya no existe — y el peor punto posible para que eso pase es dentro de `handle_new_user`,
que crearía una cuenta de auth a medias.

Por eso el cambio va en dos partes:

- **PR-1 (aditiva, desplegada 2026-08-06)**: agrega `tax_id`/`tax_id_country`, un backfill desde
  `ruc`, y un trigger de sincronización bidireccional que mantiene ambas columnas iguales mientras
  conviven el código viejo y el nuevo. Incluye también el esquema de facturas
  (`docs/billing/FACTURACION_AL_CLIENTE.md`) y los datos de demostración para la organización de pago.
- **PR-2 (de contracción, desplegada 2026-08-06, el mismo día)**: elimina `ruc`, `customer_ruc` y las
  columnas `ruc`/`ruc_fingerprint` de las cuatro tablas de prueba, y redefine cada función que las usaba.
  Es irreversible (borra columnas con datos reales) — se aplicó con menos de las 24h de reposo
  originalmente diseñadas, por decisión explícita de negocio dado que solo Test 1, Test 2 y "Ef" están
  en producción (ningún cliente real todavía), verificando primero contra estado de salud real desde el
  despliegue de PR-1 (cero intentos de registro nuevos, cero filas huérfanas en `trial_identity_registry`).

  **Auditoría de pre-vuelo — 3 huecos reales encontrados antes de aplicar.** El archivo de la migración
  dejaba un único punto explícitamente pendiente de verificar contra la base de datos viva: la función de
  anonimización de PII (`public.cleanup_stale_checkout_requests()`, el job de retención de 90 días),
  cuyo nombre real y cuerpo se confirmaron con `pg_get_functiondef()` antes de escribir su redefinición.
  Resolver ese punto llevó a auditar **todas** las funciones `public.*` en vivo buscando referencias
  sueltas a `ruc`/`ruc_fingerprint` (`pg_get_functiondef(oid) ~ '\mruc\M'`, excluyendo agregados) —
  y aparecieron dos funciones más que el listado original de redefiniciones de la migración **no
  cubría**, ninguna de las dos llamada desde código de aplicación (por eso pasaron desapercibidas al
  leer solo los call-sites de las Edge Functions):

  - **`handle_new_user()`** — el trigger de `auth.users` que corre en **todo** registro nuevo, de prueba
    gratuita o de pago. Seguía insertando `organization_trials.ruc`/`.ruc_fingerprint` (leídos desde
    `trial_registration_requests.ruc`/`.ruc_fingerprint`) y `organization_billing_profiles.ruc`. De
    haberse aplicado la migración tal cual, **todo registro nuevo en la plataforma habría empezado a
    fallar en el instante en que la migración aterrizara** — el escenario exacto que el diseño
    expand/contract de la sección 4 buscaba evitar, pero originado dentro de la propia migración de
    contracción, no en la ventana de despliegue entre pasos.
  - **`audit_organization_billing_profile_change()`** — trigger `AFTER UPDATE` sobre
    `organization_billing_profiles` que comparaba `old.ruc`/`new.ruc`. PL/pgSQL no valida los campos de
    `OLD`/`NEW` contra la forma real de la tabla hasta el momento de ejecutarse (no al crear la función),
    así que habría empezado a fallar en silencio en la siguiente edición de un perfil de facturación —
    incluida la que hace el propio `convert_trial_checkout_after_payment()` al convertir una prueba.

  Los tres se corrigieron dentro de la misma migración antes de aplicarla (además de un ajuste técnico
  necesario: `list_trial_cleanup_candidates()` cambia su tipo de fila de retorno, y Postgres exige un
  `DROP FUNCTION` explícito antes del `CREATE OR REPLACE` en ese caso — error 42P13 en el primer intento
  de aplicación, que además confirmó que la migración corre dentro de una transacción real: el intento
  fallido no dejó nada a medias). `cleanup-expired-trials/index.ts` (la función de purga/recordatorios de
  pruebas vencidas) también seguía leyendo/escribiendo `ruc_fingerprint` en tres tablas afectadas y se
  corrigió en el mismo cambio, junto con dos fallbacks ya muertos (`?? checkout.ruc`) en
  `payments-onboarding-api/index.ts` que databan de la ventana de coexistencia de PR-1.

## 5. Hallazgos negativos (qué se decidió NO hacer, y por qué)

- **No se bloquean proveedores de correo gratuitos** (Gmail, Hotmail, Outlook, Yahoo, iCloud). La
  mayoría de PYMEs ecuatorianas se registran con Gmail; bloquearlos mataría el embudo, no el abuso.
- **No se bloquean buzones de rol** (`info@`, `ventas@`). Son direcciones legítimas de negocio.
- **No se publica la lista de dominios desechables.** Vive en `billing_settings`, de solo lectura para
  `service_role` — un operador la corrige en segundos vía SQL sin necesitar un despliegue, pero un
  abusador no puede consultarla.
- **No se implementó el dígito verificador real por país** fuera de Ecuador — ver sección 3.
- **No se creó una organización de prueba adicional** para demostrar el caso no-EC en el nuevo módulo de
  facturas; se usó temporalmente la organización de pago existente y se revirtió tras la verificación,
  porque una organización huérfana (sin usuario de auth real) habría añadido una superficie de invariantes
  nueva por una sola captura de pantalla.

## 6. Riesgos aceptados

- **CGNAT / NAT corporativo** puede hacer que varios negocios legítimos compartan una IP y golpeen el
  límite por accidente. Los umbrales son deliberadamente generosos (3/hora, 5/día) y es la tercera capa,
  nunca la única — el mensaje de rechazo debe ofrecer una vía de contacto.
- **Normalización de correo con alias**: `ventas+bot@empresa.com` y `ventas@empresa.com` ahora colisionan
  a propósito. Es intencional, pero puede generar un ticket de soporte la primera vez que pase — el
  override administrativo por correo (`/admin` → Pruebas) ya está listo para ese caso.
- **El texto legal de la casilla de Términos** en `/register` decía "una única prueba gratuita por RUC" —
  se corrigió a "por correo electrónico" en una nueva versión del documento (`SL-LEGAL-TRIAL` v1.1,
  `20260807170000_trial_terms_v1_1_email_key.sql`); la v1.0 queda archivada para auditoría de quien ya
  la aceptó con ese texto.

## 7. Verificación

**Tras PR-1**: `supabase/scripts/whitebox_billing_invariants.sql` (INV-5, INV-6, INV-20, INV-24, INV-25,
INV-26) se ejecutó contra producción: cero violaciones nuevas (el único resultado devuelto, INV-22, es un
hallazgo preexistente y ya documentado, no relacionado con este cambio). El pipeline completo
(`npm run check`, el ratchet de `deno check`, y `npm run verify:n8n`) pasó en verde; los dos workflows de
n8n en producción se confirmaron limpios de cualquier referencia a las columnas renombradas antes de
desplegar.

**Tras PR-2**: las cuatro tablas (`organization_billing_profiles`, `checkout_intents`, `tax_documents`,
`trial_registration_requests`/`organization_trials`/`trial_identity_registry`/`trial_cleanup_events`) se
verificaron sin `ruc`/`ruc_fingerprint`/`customer_ruc` en `information_schema.columns`, con los datos de
Test 2 (`tax_id`/`tax_id_country`/`razon_social`) intactos. Las dos funciones-trigger corregidas
(`handle_new_user` indirectamente vía `list_trial_cleanup_candidates()` y directamente
`audit_organization_billing_profile_change` con un `UPDATE` real dentro de una transacción revertida) se
probaron en vivo sin error. Los 26 invariantes se re-ejecutaron completos contra producción: cero
violaciones nuevas (mismo único resultado preexistente de INV-22 que en PR-1, un workflow de prueba
desechable ya documentado en `CLAUDE.md`, sin relación con este cambio — INV-20 se ajustó para dejar de
validar la columna `ruc_fingerprint` que esta misma migración elimina). `npm run check` completo
(typecheck, `deno lint`, el ratchet de `deno check` sin regresión frente a su línea base documentada en
`CLAUDE.md`, `test:unit`, `build`) pasó en verde después de regenerar
`supabase/functions/_shared/database.types.ts` contra el esquema ya migrado. Se revisó el listado de
`security advisors` de Supabase contra los nombres de las funciones/tablas tocadas por esta migración:
ninguna aparece — los hallazgos existentes (`rls_enabled_no_policy`, permisos de funciones
`security definer`) son preexistentes y no relacionados. `npm run verify:n8n` no se repitió tras PR-2 por
falta del token de API a mano en esa sesión, pero es una comprobación redundante aquí: valida invariantes
de los workflows de n8n (ausencia de `splitInBatches`, resolución de credenciales por ítem, sintaxis de
expresiones) que no dependen de los nombres de columna que cambia esta migración, y ninguna de las tablas
que PR-2 toca (`organization_trials`, `organization_billing_profiles`, `checkout_intents`,
`tax_documents`) es leída por n8n — n8n solo lee `n8n_chat_histories`/`scheduled_appointments`/
`n8n_followups_sent`/`n8n_error_logs`.
