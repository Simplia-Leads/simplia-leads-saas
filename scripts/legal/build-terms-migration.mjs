// Genera, para cada documento de TERMS_DOCUMENTS (scripts/legal/terms-source.mjs), su
// migración supabase/migrations/*.sql a partir del .md controlado en docs/legal/.
//
//   node scripts/legal/build-terms-migration.mjs
//
// Se genera en vez de escribirse a mano porque son decenas de KB de texto legal:
// copiarlo manualmente a un literal SQL es exactamente el tipo de transcripción donde
// se pierde un párrafo sin que nadie lo note. tests/features/termsDocumentParity.test.mjs
// vuelve a comparar cada documento con su migración en cada `npm run check`.

import { writeFileSync } from "node:fs";
import { TERMS_DOCUMENTS, readDocumentContent } from "./terms-source.mjs";

for (const doc of TERMS_DOCUMENTS) {
    const content = readDocumentContent(doc);
    if (content.includes("$terms$")) {
        throw new Error(`${doc.key}: el documento contiene el delimitador $terms$ y rompería el literal SQL.`);
    }

    const header = `${doc.migrationHeaderComment}
update public.terms_documents
set status = 'archived',
    updated_at = now()
where code = '${doc.code}'
  and status = 'active';

insert into public.terms_documents (code, version, title, content_md, status, effective_at, metadata)
values (
    '${doc.code}',
    '${doc.version}',
    '${doc.title.replace(/'/g, "''")}',
    $terms$
`;

    const footer = `$terms$,
    'active',
    now(),
    '${JSON.stringify(doc.metadata).replace(/'/g, "''")}'::jsonb
)
on conflict (code, version) do update
set title = excluded.title,
    content_md = excluded.content_md,
    status = excluded.status,
    effective_at = excluded.effective_at,
    metadata = excluded.metadata,
    updated_at = now();
`;

    writeFileSync(doc.migrationPath, `${header}${content}${footer}`, "utf8");
    console.log(`Migración generada (${doc.key}, ${content.length} caracteres de contenido legal): ${doc.migrationPath}`);
}
