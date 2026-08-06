# SL-PMO-012: El free trial deja de pedir identificación fiscal — antiabuso por correo

Registro de la decisión de quitar el RUC (u otro identificador fiscal) del registro de prueba gratuita,
del reemplazo de tres capas para el antifraude, y de la generalización del campo fiscal a "Número de
identificación de tu negocio" donde sí sigue haciendo falta.

| Campo | Valor |
| --- | --- |
| Código | SL-PMO-012 |
| Versión | 1.0 |
| Estado | **Decidido e implementado** (PR-1 desplegado a producción; PR-2 pendiente de 24h de reposo) |
| Fecha | 2026-08-06 |
| Responsable | Simplia - Producto y Tecnología |
| Audiencia | Dirección, Gerencia |
| Detalle técnico | `CLAUDE.md` (bullets de billing y free trial), `docs/billing/FACTURACION_AL_CLIENTE.md`, `docs/guides/FREE_TRIAL_ROLLOUT.md` |

## Control documental

| Versión | Fecha | Cambio |
| --- | --- | --- |
| 1.0 | 2026-08-06 | Primera versión: decisión, las tres capas antiabuso, generalización del campo fiscal, migración expand/contract, hallazgos negativos. |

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

- **PR-1 (aditiva, ya desplegada 2026-08-06)**: agrega `tax_id`/`tax_id_country`, un backfill desde
  `ruc`, y un trigger de sincronización bidireccional que mantiene ambas columnas iguales mientras
  conviven el código viejo y el nuevo. Incluye también el esquema de facturas
  (`docs/billing/FACTURACION_AL_CLIENTE.md`) y los datos de demostración para la organización de pago.
- **PR-2 (de contracción, pendiente de 24h+ de observación)**: elimina `ruc`, `customer_ruc` y las
  columnas `ruc`/`ruc_fingerprint` de las tablas de prueba, y redefine cada función que las usaba. Es
  irreversible — requiere respaldo confirmado antes de aplicarse y no se ejecuta un viernes.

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

`supabase/scripts/whitebox_billing_invariants.sql` (INV-5, INV-6, INV-20, INV-24, INV-25, INV-26) se
ejecutó contra producción tras aplicar PR-1: cero violaciones nuevas (el único resultado devuelto,
INV-22, es un hallazgo preexistente y ya documentado, no relacionado con este cambio). El pipeline
completo (`npm run check`, el ratchet de `deno check`, y `npm run verify:n8n`) pasa en verde; los dos
workflows de n8n en producción se confirmaron limpios de cualquier referencia a las columnas renombradas
antes de desplegar.
