// Genera supabase/migrations/20260820120000_terms_document_v1_0.sql a partir del
// documento controlado docs/legal/SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.0.md.
//
//   node scripts/legal/build-terms-migration.mjs
//
// Se genera en vez de escribirse a mano porque son ~58 KB de texto legal: copiarlo
// manualmente a un literal SQL es exactamente el tipo de transcripción donde se
// pierde un párrafo sin que nadie lo note. tests/features/termsDocumentParity.test.mjs
// vuelve a comparar los dos archivos en cada `npm run check`.

import { readFileSync, writeFileSync } from "node:fs";
import {
    TERMS_CODE,
    TERMS_MIGRATION_PATH,
    TERMS_TITLE,
    TERMS_VERSION,
    readTermsContent,
} from "./terms-source.mjs";

const content = readTermsContent();
if (content.includes("$terms$")) {
    throw new Error("El documento contiene el delimitador $terms$ y rompería el literal SQL.");
}

const header = `-- SL-LEGAL-001 v${TERMS_VERSION} — Términos y Condiciones de Uso y Contratación de SimpliaLeads.
--
-- Reemplaza la versión 1.0 (vigente desde 2026-08-20): agrega a la sección 16
-- (Cancelación de suscripción) la permanencia mínima de tres (3) meses de
-- facturación pagados, aplicable a todos los planes, con su justificación —
-- decisión de negocio 2026-11-09, ver docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md
-- (el mismo hito ahora dispara también la recompensa de partner en el 3er mes
-- pagado). El resto de las 49 secciones no cambia de contenido.
--
-- El texto NO se escribe a mano en esta migración: se genera desde el documento
-- controlado del repositorio con \`node scripts/legal/build-terms-migration.mjs\`.
-- Fuente: docs/legal/SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.0.md
--
-- Las versiones anteriores NO se modifican: quedan archivadas para auditoría, porque
-- hay clientes que ya las aceptaron y esa aceptación se conserva apuntando al
-- terms_document_id exacto que leyeron (legal_acceptances / terms_acceptances no
-- guardan una copia del contenido).

update public.terms_documents
set status = 'archived',
    updated_at = now()
where code = '${TERMS_CODE}'
  and status = 'active';

insert into public.terms_documents (code, version, title, content_md, status, effective_at, metadata)
values (
    '${TERMS_CODE}',
    '${TERMS_VERSION}',
    '${TERMS_TITLE.replace(/'/g, "''")}',
    $terms$
`;

const footer = `$terms$,
    'active',
    now(),
    '{"document_code":"SL-LEGAL-001","requires_legal_approval":true,"supersedes":"1.0","source_file":"docs/legal/SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.1.md","change_reason":"Permanencia minima de 3 meses de facturacion pagados en todos los planes (seccion 16), con su justificacion"}'::jsonb
)
on conflict (code, version) do update
set title = excluded.title,
    content_md = excluded.content_md,
    status = excluded.status,
    effective_at = excluded.effective_at,
    metadata = excluded.metadata,
    updated_at = now();
`;

writeFileSync(TERMS_MIGRATION_PATH, `${header}${content}${footer}`, "utf8");
console.log(`Migración generada (${content.length} caracteres de contenido legal): ${TERMS_MIGRATION_PATH}`);
