# `legal/` — Documentos legales que el cliente acepta

| Documento | Qué es | Estado |
|---|---|---|
| `SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.2.md` | **Documento controlado**: los Términos y Condiciones de Uso y Contratación que el cliente acepta en el checkout. Es la fuente de la que se genera la migración que los publica. v1.2 reescribe la sección 13 para que SL-LEGAL-002 prevalezca sobre ella en todo lo relativo a qué cuenta como SQL calificado, y deja escrito que **un SQL puede contar sin que el lead haya compartido dato alguno de contacto** cuando la configuración del Cliente envía esa respuesta al equipo humano sin pedir datos | 🟢 vigente desde 2026-12-21, **aprobado por el dueño (2026-12-22)** |
| `SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.1.md` | Versión anterior del mismo `code`, **archivada**: agregó a la sección 16 la permanencia mínima de 3 meses de facturación pagados, aplicable a todos los planes. Se conserva porque las aceptaciones entre el 2026-11-09 y el 2026-12-21 apuntan a esta versión exacta | 🔵 archivada desde 2026-12-21 |
| `SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.0.md` | Versión anterior, **archivada** (`status='archived'` en `terms_documents`) — se conserva porque `legal_acceptances`/`terms_acceptances` de clientes que aceptaron antes del 2026-11-09 apuntan a esta versión exacta | 🔵 archivada desde 2026-11-09 |
| `SL-LEGAL-002_Terminos_SQL_Calificado_v1.0.md` | **Documento controlado independiente** (`code='simplialeads-sql-calificado'`): la definición operativa de qué cuenta como SQL calificado y se cobra. **No se acepta en el checkout ni con una casilla**: su §11 dice que se acepta al mantener activa la cuenta, así que todo negocio dentro de la app lo tiene aceptado (decisión del dueño, 2026-12-22). Rige para todos desde una sola fecha global (`billing_settings.sql_rule.v3.effective_at`). Se lee al final de «Qué preguntar antes», en el onboarding y en Configuración del asistente, donde dice «Aceptados» y la fecha (`SqlTermsNotice`). Regla técnica y de cobro: `docs/ajustes/DEFINICION_OPERATIVA_SQL_v3.0.md` | 🟢 vigente desde 2026-12-21, **aprobado por el dueño (2026-12-22)** |
| `SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_FUNDADOR100_v1.4.md` | **Documento controlado independiente** (`code='simplialeads-fundador100'`, no archiva ni reemplaza al general): variante específica para quien contrata con el código de descuento FUNDADOR100 — sin permanencia mínima, 100 SQLs incluidos, onboarding en 2 cuotas de $150+IVA. v1.4 trae el mismo cambio de la sección 13 que la v1.2 del general. Ver `docs/admin/CODIGOS_DESCUENTO_INTERNOS.md` | 🟢 vigente desde 2026-12-21, **aprobado por el dueño (2026-12-22)** |
| `SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_FUNDADOR100_v1.3.md` | Versión anterior del mismo `code`, **archivada**: dejaba el onboarding en 2 cuotas pero conservaba la redacción vieja de la sección 13 | 🔵 archivada desde 2026-12-21 |
| `SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_FUNDADOR100_v1.2.md` | Versión anterior del mismo `code`, **archivada**: describía el onboarding como dos modalidades a elección (pago único o 2 cuotas); v1.3 corrige ese párrafo para que diga siempre 2 cuotas | 🔵 archivada desde 2026-11-26 |

> ✅ **Las tres versiones del 2026-12-21 están aprobadas por el dueño (2026-12-22).** No queda
> revisión legal pendiente: suben a producción con el resto de la tanda cuando el dueño diga «a producción».
> Las migraciones ya aplicadas en pruebas conservan en su encabezado el aviso viejo de revisión pendiente;
> es solo un comentario, y el generador ya escribe el estado aprobado.

## Cómo llega cada `.md` a la aplicación

El texto **no se edita dentro de la migración ni dentro del código React**. `scripts/legal/terms-source.mjs`
exporta `TERMS_DOCUMENTS`, una lista con una entrada por documento controlado (hoy: el general
`simplialeads-mvp`, la variante `simplialeads-fundador100` y el de SQL calificado
`simplialeads-sql-calificado`). Cada entrada trae su `.md` fuente, su ruta de migración, su
`code`/`version`/`title`, cuántas secciones numeradas debe tener y su propia función de
normalización — porque no todos los `.md` llegan con el mismo formato (ver "Trampa del
renderizador" abajo). El camino:

```
docs/legal/*.md                              (un documento por entrada de TERMS_DOCUMENTS)
        │  node scripts/legal/build-terms-migration.mjs   (regenera TODAS las migraciones de la lista)
        ▼
supabase/migrations/20261221130000_terms_document_v1_2.sql
supabase/migrations/20261221131000_terms_document_sql_calificado_v1_0.sql
supabase/migrations/20261221132000_terms_document_fundador100_v1_4.sql
        │  supabase db push
        ▼
public.terms_documents (code='simplialeads-mvp' | 'simplialeads-fundador100'
                        | 'simplialeads-sql-calificado', status='active')
        │  payments-onboarding-api → getActiveTerms(resolveCheckoutTermsCode(discountCode))
        │  onboarding-bre-api    → get_sql_terms (solo lectura)
        ▼
Modal "Leer términos" del checkout · página pública /terminos
Lectura de SQL calificado dentro de «Qué preguntar antes»
```

`resolveCheckoutTermsCode` (en `payments-onboarding-api/index.ts`) devuelve `simplialeads-fundador100`
solo cuando el código de descuento resuelto para ESE checkout es exactamente `FUNDADOR100`; cualquier
otro caso (incluido FUNDADOR15) usa `simplialeads-mvp`. `getCheckoutCatalog` lo resuelve con el
`?discount=` de la URL; `acceptTerms` lo vuelve a resolver con `checkout_intents.discount_snapshot.code`
(el código que quedó fijado al crear ese checkout), nunca con la URL actual — así ambos siempre
coinciden aunque el cliente recargue `/checkout` sin el parámetro.

`tests/features/termsDocumentParity.test.mjs` (parte de `npm run check`) corre, para **cada** entrada
de `TERMS_DOCUMENTS`, la misma comparación `.md` ↔ migración, así que editar uno sin regenerar el
otro rompe el gate — para cualquiera de los documentos.

### Publicar una versión nueva (de un documento existente)

1. Guardar el nuevo `.md` en esta carpeta (nombre `SL-LEGAL-001_..._vX.Y.md`).
2. Actualizar `version`, `title` y las rutas de esa entrada en `TERMS_DOCUMENTS`
   (`scripts/legal/terms-source.mjs`) — `migrationPath` apunta al archivo de migración nuevo.
3. `node scripts/legal/build-terms-migration.mjs` (regenera TODAS las entradas; las que no cambiaron
   salen con diff vacío).
4. `npm run check` y `supabase db push`.

### Publicar un documento NUEVO (otro `code`, para otro código de descuento)

1. Guardar el `.md` fuente en esta carpeta.
2. Agregar una entrada nueva a `TERMS_DOCUMENTS` con su propio `code`, `sourcePath`, `migrationPath`,
   `normalize`, `numberedSections` (cuántos `## N.` debe tener ya normalizado), `requiredClauses`,
   `migrationHeaderComment` y, según dónde se acepte, `checkoutCheckbox: true` o
   `acceptanceCheckbox: "<clave>"`.
3. Si se acepta en el checkout, extender `resolveCheckoutTermsCode` en
   `payments-onboarding-api/index.ts` para que el código de descuento nuevo resuelva a ese `code`.
   Si se acepta dentro de la app, agregar sus acciones en la función que corresponda y su casilla en
   `src/domain/billing/termsAcceptance.ts` + `supabase/functions/_shared/terms-acceptance.ts`. Si se
   acepta con los términos generales, declararlo con `acceptedWithGeneralTerms: true` y sin casilla
   (modelo: SL-LEGAL-002, que solo se lee con `get_sql_terms` en `onboarding-bre-api`).
4. `node scripts/legal/build-terms-migration.mjs`, `npm run check`, `supabase db push`.

La migración **archiva** la versión anterior del MISMO `code` (`status = 'archived'`) en vez de
sobreescribirla: `legal_acceptances` / `terms_acceptances` guardan `terms_document_id`, no una copia
del texto, así que borrar una versión antigua destruiría la evidencia de lo que ese cliente leyó y
firmó. Un documento con `code` distinto (como `simplialeads-fundador100` frente a `simplialeads-mvp`)
nunca archiva al otro: son contratos independientes que coexisten `active` a la vez.

### Editar desde /admin → Legal (sin desplegar)

Desde el 2026-12-23 (decisión del dueño) los cuatro textos que acepta el cliente se editan también en **/admin →
Legal**: el contrato general (`simplialeads-mvp`), el de FUNDADOR100 (`simplialeads-fundador100`), el de SQL
calificado (`simplialeads-sql-calificado`) y el de la prueba gratuita (`SL-LEGAL-TRIAL`). La pestaña solo aparece
con la capacidad interna `manage_legal_documents` (`docs/admin/RBAC_INTERNO_SIMPLIALEADS.md`).

- **Dónde está:** `/admin`, pestaña **«Legal»**, entre «Partners» y «Seguridad» (en los dos entornos:
  `simplialeads.com/admin` y `pruebas.simplialeads.com/admin`). Arriba, un texto explica para qué es la sección; cada tarjeta dice **para qué
  sirve** el documento, **quién lo acepta y cuándo**, y **dónde lo lee** el cliente (`purpose`, `acceptedWhen` y
  `shownIn` de `EDITABLE_TERMS_DOCUMENTS`, `src/domain/legal/termsEditor.ts`).

- **Cómo se usa:** «Editar» abre el texto con una barra de formato (negrita, título de sección, título principal,
  lista numerada, viñetas, texto normal, párrafo nuevo; cada botón explica qué hace al pasar el mouse) y la pestaña
  «Vista previa», que pinta el documento con **el mismo componente** que ve el cliente (`ContractTermsArticle` del
  checkout, `SqlTermsDocumentBody` de «Qué preguntar antes» o la caja de texto del registro de la prueba). Se
  escribe la versión nueva (por defecto, la siguiente) y «Qué cambió», que queda en la auditoría.
- **Guardar:** «Guardar y publicar» → «¿Estás seguro de guardar los cambios?» → código de doble autenticación
  (step-up `publish_terms_document`, atado al texto exacto) → se publica **al instante en los dos entornos**: aquí y,
  por la copia, en el otro (§«Pruebas y producción, siempre iguales»). No hay que desplegar nada, y **nunca se avisa a
  los clientes** (decisión del dueño, 2026-12-23).
- **Qué hace por dentro:** `organization-integrations-api` (`admin_publish_terms_document`) valida con
  `termsDraftError` (`src/domain/legal/termsEditor.ts` ↔ `_shared/terms-editor.ts`, copia exacta) y llama
  `public.admin_publish_terms_document` (migración `20261223140000`, solo `service_role`): bloquea la versión
  vigente, **la archiva** e inserta la nueva `active` con `effective_at = now()` y en `metadata` quién, por qué y
  qué versión reemplazó. Nunca sobrescribe: la evidencia de lo que aceptó cada cliente se conserva. Si otra persona
  publicó mientras tanto, responde «Otra persona publicó…» y pide recargar. Queda en la auditoría interna
  (`terms_document.published`).
- **Reglas que no se pueden saltar:** la versión nueva debe ser mayor que la vigente; «Qué cambió» es obligatorio;
  sin cambios no se publica; los dos contratos del checkout deben conservar **al pie de la letra** la frase de la
  casilla (`TERMS_ACCEPTANCE_CHECKBOX_TEXT`). Perder secciones numeradas avisa, pero no impide.
- **El navegador ya no escribe `terms_documents`:** la migración quitó la política `terms_documents_admin_all` y
  los permisos de escritura de `anon`/`authenticated`. Antes un `platform_admin` podía cambiar un contrato por
  PostgREST sin doble autenticación.
- **Ningún texto legal se lee por PostgREST sin sesión** (comprobado el 2026-12-23, en producción y en pruebas):
  `GET /rest/v1/terms_documents` con la llave pública responde **401 «permission denied for function
  check_is_platform_admin»**, aun filtrando `status=eq.active`. La política de lectura
  (`status = 'active' or public.check_is_platform_admin()`, migración `20260710120000`) se evalúa fila por fila antes
  del filtro, y `anon` no puede ejecutar esa función. Hoy no rompe nada: `/terminos`, el checkout y el registro leen
  por `payments-onboarding-api` (`get_checkout_catalog`) y «Qué preguntar antes» por `get_sql_terms`, todas con la
  llave de servicio. Una pantalla pública nueva debe leer igual, por una función, no directo de la tabla.
- **Efecto en los clientes:** el checkout acepta solo la versión vigente; quien tenga el checkout abierto con la
  anterior verá «ya no está vigente. Recarga». El de SQL calificado se lee en «Qué preguntar antes» con la fecha
  nueva.

> ⚠️ **Nunca se avisa a los clientes** (decisión del dueño, 2026-12-23): publicar no manda correos ni avisos, y el
> texto nuevo rige al instante. **Pero SL-LEGAL-002 §10 todavía dice** «Si Simplia modifica estas reglas, publicará una
> versión nueva de este documento y te avisará antes de que entre en vigencia». Mientras esa frase siga, el contrato
> promete algo que la app no hace: quitarla o cambiarla es una edición más desde /admin → Legal (pendiente del dueño).

> ⚠️ **Después de editar en /admin, la base manda y el `.md` de esta carpeta queda atrás.** «Ver como el cliente»
> muestra el texto vivo. Si después se publica una versión por el camino del repositorio (generador + migración),
> parte del texto vivo, no del `.md` viejo, y usa una versión **mayor que la viva**: la migración generada hace
> `on conflict (code, version) do update` y, con el mismo número, **sobrescribiría** la versión publicada desde
> /admin, que ya pudo haber aceptado alguien. Con la copia entre entornos, la versión tiene que ser mayor que la vigente
> **en los dos**, y la migración llega a producción días después que a pruebas: mientras tanto, la tarjeta dice
> «Distinto en producción».

### Pruebas y producción, siempre iguales

**Decisión del dueño (2026-12-23):** «si yo actualizo en el entorno de pruebas, se actualiza en el prod, y si yo
actualizo en prod, se actualiza en el entorno de pruebas, para que siempre maneje lo mismo». Y nunca se avisa a los
clientes.

- **Cómo:** al publicar, `organization-integrations-api` publica aquí y llama a la función **`legal-terms-sync`** del
  otro entorno, que publica el mismo texto con la misma función SQL (`admin_publish_terms_document`, archiva y nunca
  sobrescribe) y la misma regla (`termsDraftError`). La versión copiada guarda en `metadata.synced_from` de qué
  entorno vino, qué versión y quién la publicó allá (migración `20261223150000`, argumento `p_origin`), y la tarjeta
  dice «Copiada desde pruebas» o «Copiada desde producción». Queda en `audit_events` (`terms_document.synced`).
- **Quién puede pedir una copia:** solo el otro entorno. `legal-terms-sync` corre sin `verify_jwt` (las llaves de un
  proyecto no valen en el otro) y exige una firma HMAC-SHA256 del cuerpo y la hora con **`LEGAL_SYNC_SECRET`**, el
  mismo valor en los dos proyectos; una firma de más de 5 minutos no sirve, y el pedido debe decir que va de un entorno
  al otro. Del lado que publica siguen la capacidad `manage_legal_documents` y el step-up. Código:
  `_shared/legal-terms-sync.ts`; prueba: `tests/features/legalTermsSync.test.mjs`.
- **A dónde:** `resolveLegalSyncPeer()` (`_shared/environment.ts`). Desde pruebas, siempre la función de producción
  (sin variable, la que trae el código; una que no sea de producción es un error). Desde producción, la de pruebas, en
  `LEGAL_SYNC_PEER_URL`; sin ella, producción no copia a ningún lado, y nunca puede apuntar a producción.
- **Comparar:** cada tarjeta muestra el mismo documento en el otro entorno: **«Igual»** (misma versión y misma huella
  SHA-256 del título y el texto) o **«Distinto»**, con **«Copiar a …»** (si la versión de aquí es mayor) o **«Traer
  de …»** (si la de allá es mayor), cada uno con «¿Seguro?» y step-up `sync_terms_document` atado a la versión y la
  huella que se ven (`admin_sync_terms_document`). Si las dos tienen el mismo número con textos distintos, se edita y
  se publica una versión mayor.
  - «Sí, igualar» evita que el diálogo se cierre solo (`event.preventDefault()`): cerrado por Radix, su
    `onOpenChange(false)` borraba la solicitud y el código nunca se pedía. Los dos botones no hacían nada hasta el
    2026-12-23. Lo encontró la revisión automática de Codex en el PR #133.
  - **Copiar el mismo texto con un número mayor sí se puede** (`termsDraftError(…, { allowSameText: true })`, solo
    desde `applySyncedTermsDocument`). Si no, cuando un entorno publica el mismo texto con otra versión, el otro lo
    rechazaría con «No hay cambios» y quedarían «Distinto» para siempre. El editor sigue exigiendo un cambio.
- **Nunca retrocede:** el otro entorno rechaza una versión igual o menor que la suya. Por eso, antes de publicar, el
  editor propone la siguiente de la mayor entre los dos (`nextTermsVersionAfter`) y el servidor rechaza una versión que
  el otro ya tenga. Si el otro no responde, se publica igual aquí y el aviso dice que falta copiar.
- **En los dos entornos desde el 2026-12-29:** ese día subieron a producción el editor y `legal-terms-sync` (sin
  `verify_jwt`), y se pusieron en producción `LEGAL_SYNC_SECRET` (el mismo valor de pruebas, comprobado por su huella
  SHA-256 sin leerlo) y `LEGAL_SYNC_PEER_URL` (la `legal-terms-sync` de pruebas), con `supabase secrets set --yes`. Un
  pedido `status` firmado a cada lado respondió bien y los cuatro documentos quedaron «Igual»: `simplialeads-mvp` 1.2,
  `SL-LEGAL-TRIAL` 1.2, `simplialeads-fundador100` 1.4 y `simplialeads-sql-calificado` 1.0.
- **Hallazgo (2026-12-29): `publicar` no pedía esos dos secretos.** En el plan de pruebas `LEGAL_SYNC_SECRET` es opcional
  (`local(false)`) y `LEGAL_SYNC_PEER_URL` tiene valor en el código (que solo vale desde pruebas), así que
  `requiredSecretsMissing` los saltaba y la publicación terminó sin ellos: la copia quedó apagada sin ningún error.
  Ahora van en `REQUIRED_IN_PRODUCTION` (`scripts/lib/publish-plan.mjs`, con su prueba en `publishPlan.test.mjs`), y
  publicar en producción se detiene si falta alguno.
- **Riesgo aceptado:** desde pruebas se puede cambiar un contrato de producción. Lo frenan el secreto compartido (que
  vive solo en los secretos de las dos funciones y en `.env.pruebas.local`), la capacidad `manage_legal_documents`
  (solo `platform_owner`) y el step-up, los mismos que protegen el editor de producción.

## Dónde se ve el documento

| Superficie | Documento | Código |
|---|---|---|
| `/checkout` paso 3 (casilla + modal "Leer términos"), checkout sin `?discount=FUNDADOR100` | SL-LEGAL-001 v1.2 | `simplialeads-mvp` |
| `/checkout?discount=FUNDADOR100` paso 3 | SL-LEGAL-001 v1.4 (Programa FUNDADOR100) | `simplialeads-fundador100` |
| `/terminos` (URL pública; la exige PayPhone para la tokenización) | SL-LEGAL-001 v1.2 | `simplialeads-mvp` |
| `/register` (prueba gratuita) | Términos de la prueba v1.2, que **enlazan** a SL-LEGAL-001 | `SL-LEGAL-TRIAL` |
| `/login` | enlace a `/terminos` | — |
| Onboarding y «Configuración del asistente» → «Qué preguntar antes»: botón «Términos de SQL calificado», solo para leerlo | SL-LEGAL-002 v1.0 | `simplialeads-sql-calificado` |

### El de SQL calificado no se acepta por separado

**No tiene casilla ni aceptación por negocio** (decisión del dueño, 2026-12-22): desarrolla la
sección 13 de SL-LEGAL-001 y se acepta con los términos generales, porque estar dentro de la app ya
cuenta como haberlos aceptado. Así todos los negocios pasan a la regla nueva el mismo día y ninguno
se queda en la anterior por no haber vuelto a tocar sus preguntas. Tampoco va en el checkout: un
negocio que ya contrató no vuelve a pasar por `/checkout`, así que ponerlo ahí nunca lo habría
alcanzado. El camino técnico completo está en `docs/ajustes/DEFINICION_OPERATIVA_SQL_v3.0.md` §0.

- UI: `src/features/onboarding-bre/ui/shared/SqlTermsDialog.tsx`, montado por `QualifyingStep.tsx`.
  Solo muestra el documento y desde cuándo rige; **no bloquea el guardado**.
- Backend: acción `get_sql_terms` de `onboarding-bre-api`, de solo lectura.
- Frontera: `public.qualified_sql_v3_effective_at()` = `billing_settings.sql_rule.v3.effective_at`,
  una sola fecha global e igual para todos los negocios.
- Espejo Deno de la misma pregunta, sin RPC: `supabase/functions/_shared/sql-terms.ts`.

La prueba gratuita mantiene su documento corto y propio (plazos, eliminación, huella antifraude):
el negocio en prueba todavía no contrata un plan y necesita leer las reglas de la prueba, no el
contrato de 49 secciones. Desde la v1.2 ese documento incluye una cláusula 8 que engancha el uso
de la plataforma durante la prueba a SL-LEGAL-001 y da la URL para leerlo.

## Evidencia de aceptación (§48 y §49 del contrato)

La sección 49 exige conservar, como mínimo, empresa, RUC, usuario, correo, fecha, IP, user agent,
**versión del documento** y **texto de aceptación**. Lo que guarda hoy `acceptTerms`
(`payments-onboarding-api`) en `terms_acceptances` y `legal_acceptances`:

- `terms_document_id` → código, versión y contenido exacto leído.
- `ip_address`, `user_agent`, `accepted_at`.
- `metadata.document_code`, `metadata.document_version`, `metadata.acceptance_text`.

`acceptance_text` es la constante `TERMS_ACCEPTANCE_CHECKBOX_TEXT`, duplicada a propósito en
`src/domain/billing/termsAcceptance.ts` (la pinta el checkout) y en
`supabase/functions/_shared/terms-acceptance.ts` (la guarda el backend), porque Deno no puede
importar desde `src/`. El test de paridad compara ambas y además verifica que ese texto exista
literalmente dentro del contrato (§48). Si alguien cambia la frase de la casilla y no la otra
copia, el registro dejaría de probar lo que el cliente realmente leyó.

La aceptación de SL-LEGAL-002 guarda lo mismo, pero **solo en `legal_acceptances`**: `terms_acceptances`
exige `checkout_intent_id`, y aquí no hay checkout. La fila queda con `source='account'`,
`purpose='sql_qualified_terms'`, `source_reference='bre_project:<id>'`, IP, user agent y
`metadata.acceptance_text` = `SQL_TERMS_ACCEPTANCE_CHECKBOX_TEXT`, duplicada igual que la otra en
`src/domain/billing/termsAcceptance.ts` y `supabase/functions/_shared/terms-acceptance.ts` y
comparada por el mismo test de paridad. Esa fila **es** la evidencia del cobro: de su `accepted_at`
sale la frontera por negocio.

## Trampa del renderizador

El contrato se guarda como markdown y se pinta con `parseTermsBlocks`
(`src/domain/legal/termsBlocks.ts` — vive en `domain/` porque lo usan el checkout, la página
pública y el modal de SQL calificado, que están en features distintos y no pueden importarse entre
sí), un parser mínimo — no es `react-markdown`. Dos cosas que hay que respetar al traer un
documento nuevo:

- **Las secciones tienen que ser `## N. Título`.** El documento general las trae como
  `**7. Pago inicial…**` en negrita; `normalizeTermsSource` las convierte. El de FUNDADOR100 viene
  de un `.docx` convertido con `pandoc --wrap=none` (estilos Heading reales, no negrita), así que
  llega como `# N. Título` y `normalizeFundador100TermsSource` solo sube el nivel a `##` (la sección
  especial sin número, "Condiciones específicas del Programa FUNDADOR100", se deja en nivel 1 a
  propósito). Sin esa conversión las 49 secciones se renderizan como párrafos sueltos y el documento
  queda ilegible. SL-LEGAL-002 se escribió directamente en este repo con `## N. Título`, así que
  `normalizeSqlTermsSource` solo le quita el `#` del título principal.
- **Los ítems numerados van separados por línea en blanco** en el original. El parser antes
  cerraba la lista en cada línea vacía, y el resultado eran decenas de listas de un solo elemento,
  todas renumeradas `1.`. Ahora una línea en blanco cierra el párrafo pero no la lista.
- **Un `.docx` convertido con pandoc nunca va sin `--wrap=none`.** Por defecto pandoc envuelve el
  texto a ~80 columnas con saltos de línea duros dentro del mismo párrafo/ítem; el parser trata cada
  línea de un ítem de lista como un ítem nuevo si no empieza con `- ` o `N. `, así que un renglón de
  continuación envuelto se desprende de su lista y queda como párrafo huérfano. `--wrap=none` deja
  cada párrafo/ítem en una sola línea física, igual que los `.md` escritos a mano en este repo.

La negrita **sí** se conserva dentro de párrafos e ítems (`parseTermsInline`), porque la sección 1
del contrato son definiciones del tipo `**Cliente**: persona que…` y sin negrita ese bloque se lee
como un muro.
