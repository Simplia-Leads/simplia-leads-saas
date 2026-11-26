# `legal/` — Documentos legales que el cliente acepta

| Documento | Qué es | Estado |
|---|---|---|
| `SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.1.md` | **Documento controlado**: los Términos y Condiciones de Uso y Contratación que el cliente acepta en el checkout. Es la fuente de la que se genera la migración que los publica. v1.1 agrega a la sección 16 la permanencia mínima de 3 meses de facturación pagados, aplicable a todos los planes | 🟢 vigente desde 2026-11-09 |
| `SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.0.md` | Versión anterior, **archivada** (`status='archived'` en `terms_documents`) — se conserva porque `legal_acceptances`/`terms_acceptances` de clientes que aceptaron antes del 2026-11-09 apuntan a esta versión exacta | 🔵 archivada desde 2026-11-09 |
| `SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_FUNDADOR100_v1.3.md` | **Documento controlado independiente** (`code='simplialeads-fundador100'`, no archiva ni reemplaza al general): variante específica para quien contrata con el código de descuento FUNDADOR100 — sin permanencia mínima, 100 SQLs incluidos, onboarding en 2 cuotas de $150+IVA. Ver `docs/admin/CODIGOS_DESCUENTO_INTERNOS.md` | 🟢 vigente desde 2026-11-26 |
| `SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_FUNDADOR100_v1.2.md` | Versión anterior del mismo `code`, **archivada**: describía el onboarding como dos modalidades a elección (pago único o 2 cuotas); v1.3 corrige ese párrafo para que diga siempre 2 cuotas | 🔵 archivada desde 2026-11-26 |

## Cómo llega cada `.md` a la aplicación

El texto **no se edita dentro de la migración ni dentro del código React**. `scripts/legal/terms-source.mjs`
exporta `TERMS_DOCUMENTS`, una lista con una entrada por documento controlado (hoy: el general
`simplialeads-mvp` y la variante `simplialeads-fundador100`). Cada entrada trae su `.md` fuente, su
ruta de migración, su `code`/`version`/`title` y su propia función de normalización — porque no
todos los `.md` llegan con el mismo formato (ver "Trampa del renderizador" abajo). El camino:

```
docs/legal/*.md                              (un documento por entrada de TERMS_DOCUMENTS)
        │  node scripts/legal/build-terms-migration.mjs   (regenera TODAS las migraciones de la lista)
        ▼
supabase/migrations/20261109160000_terms_document_v1_1.sql
supabase/migrations/20261126120000_terms_document_fundador100_v1_2.sql
        │  supabase db push
        ▼
public.terms_documents (code='simplialeads-mvp' | 'simplialeads-fundador100', status='active')
        │  payments-onboarding-api → getActiveTerms(resolveCheckoutTermsCode(discountCode))
        ▼
Modal "Leer términos" del checkout · página pública /terminos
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
   `normalize`, `requiredClauses` y `migrationHeaderComment`.
3. En `payments-onboarding-api/index.ts`, extender `resolveCheckoutTermsCode` (o la función que
   corresponda) para que el código de descuento nuevo resuelva a ese `code`.
4. `node scripts/legal/build-terms-migration.mjs`, `npm run check`, `supabase db push`.

La migración **archiva** la versión anterior del MISMO `code` (`status = 'archived'`) en vez de
sobreescribirla: `legal_acceptances` / `terms_acceptances` guardan `terms_document_id`, no una copia
del texto, así que borrar una versión antigua destruiría la evidencia de lo que ese cliente leyó y
firmó. Un documento con `code` distinto (como `simplialeads-fundador100` frente a `simplialeads-mvp`)
nunca archiva al otro: son contratos independientes que coexisten `active` a la vez.

## Dónde se ve el documento

| Superficie | Documento | Código |
|---|---|---|
| `/checkout` paso 3 (casilla + modal "Leer términos"), checkout sin `?discount=FUNDADOR100` | SL-LEGAL-001 v1.1 | `simplialeads-mvp` |
| `/checkout?discount=FUNDADOR100` paso 3 | SL-LEGAL-001 v1.3 (Programa FUNDADOR100) | `simplialeads-fundador100` |
| `/terminos` (URL pública; la exige PayPhone para la tokenización) | SL-LEGAL-001 v1.1 | `simplialeads-mvp` |
| `/register` (prueba gratuita) | Términos de la prueba v1.2, que **enlazan** a SL-LEGAL-001 | `SL-LEGAL-TRIAL` |
| `/login` | enlace a `/terminos` | — |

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

## Trampa del renderizador

El contrato se guarda como markdown y se pinta con `parseTermsBlocks`
(`src/features/payments-onboarding/model/termsBlocks.ts`), un parser mínimo — no es
`react-markdown`. Dos cosas que hay que respetar al traer un documento nuevo:

- **Las secciones tienen que ser `## N. Título`.** El documento general las trae como
  `**7. Pago inicial…**` en negrita; `normalizeTermsSource` las convierte. El de FUNDADOR100 viene
  de un `.docx` convertido con `pandoc --wrap=none` (estilos Heading reales, no negrita), así que
  llega como `# N. Título` y `normalizeFundador100TermsSource` solo sube el nivel a `##` (la sección
  especial sin número, "Condiciones específicas del Programa FUNDADOR100", se deja en nivel 1 a
  propósito). Sin esa conversión las 49 secciones se renderizan como párrafos sueltos y el documento
  queda ilegible.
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
