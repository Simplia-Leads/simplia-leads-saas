# `legal/` — Documentos legales que el cliente acepta

| Documento | Qué es | Estado |
|---|---|---|
| `SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.1.md` | **Documento controlado**: los Términos y Condiciones de Uso y Contratación que el cliente acepta en el checkout. Es la fuente de la que se genera la migración que los publica. v1.1 agrega a la sección 16 la permanencia mínima de 3 meses de facturación pagados, aplicable a todos los planes | 🟢 vigente desde 2026-11-09 |
| `SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.0.md` | Versión anterior, **archivada** (`status='archived'` en `terms_documents`) — se conserva porque `legal_acceptances`/`terms_acceptances` de clientes que aceptaron antes del 2026-11-09 apuntan a esta versión exacta | 🔵 archivada desde 2026-11-09 |

## Cómo llega este `.md` a la aplicación

El texto **no se edita dentro de la migración ni dentro del código React**. El camino es uno solo:

```
docs/legal/SL-LEGAL-001_...v1.1.md          (documento aprobado por Dirección)
        │  node scripts/legal/build-terms-migration.mjs
        ▼
supabase/migrations/20261109160000_terms_document_v1_1.sql
        │  supabase db push
        ▼
public.terms_documents (code='simplialeads-mvp', version='1.1', status='active')
        │  payments-onboarding-api → getActiveTerms('simplialeads-mvp')
        ▼
Modal "Leer términos" del checkout · página pública /terminos
```

`tests/features/termsDocumentParity.test.mjs` (parte de `npm run check`) vuelve a comparar el
`.md` con el contenido de la migración, así que editar uno sin regenerar el otro rompe el gate.

### Publicar una versión nueva

1. Guardar el nuevo `.md` en esta carpeta (nombre `SL-LEGAL-001_..._vX.Y.md`).
2. Actualizar `TERMS_VERSION`, `TERMS_TITLE` y las rutas en `scripts/legal/terms-source.mjs`
   (`TERMS_MIGRATION_PATH` apunta al archivo de migración nuevo).
3. `node scripts/legal/build-terms-migration.mjs`.
4. `npm run check` y `supabase db push`.

La migración **archiva** la versión anterior (`status = 'archived'`) en vez de sobreescribirla:
`legal_acceptances` / `terms_acceptances` guardan `terms_document_id`, no una copia del texto, así
que borrar una versión antigua destruiría la evidencia de lo que ese cliente leyó y firmó.

## Dónde se ve el documento

| Superficie | Documento | Código |
|---|---|---|
| `/checkout` paso 3 (casilla + modal "Leer términos") | SL-LEGAL-001 v1.1 | `simplialeads-mvp` |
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

- **Las secciones tienen que ser `## N. Título`.** El documento original las trae como
  `**7. Pago inicial…**` en negrita; `normalizeTermsSource` las convierte. Sin esa conversión las
  49 secciones se renderizan como párrafos sueltos y el documento queda ilegible.
- **Los ítems numerados van separados por línea en blanco** en el original. El parser antes
  cerraba la lista en cada línea vacía, y el resultado eran decenas de listas de un solo elemento,
  todas renumeradas `1.`. Ahora una línea en blanco cierra el párrafo pero no la lista.

La negrita **sí** se conserva dentro de párrafos e ítems (`parseTermsInline`), porque la sección 1
del contrato son definiciones del tipo `**Cliente**: persona que…` y sin negrita ese bloque se lee
como un muro.
