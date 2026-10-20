/**
 * Genera supabase/functions/_shared/auth-email-content.ts desde
 * supabase/templates/email/auth-email-templates.mjs.
 *
 * Por qué existe: la Edge Function `auth-email-hook` (Deno) necesita el
 * CONTENIDO de las plantillas de Auth, pero no puede importar el .mjs con
 * garantías — el empaquetador de `supabase functions deploy` resuelve rutas
 * fuera de supabase/functions/ de forma no documentada, y esto es el correo de
 * registro: si falla, nadie puede crear una cuenta. Así que se genera un
 * espejo tipado y `tests/features/authEmailContentParity.test.mjs` falla si
 * los dos se separan. Mismo patrón que scripts/legal/build-terms-migration.mjs.
 *
 * Uso: node scripts/build-auth-email-content.mjs
 */
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AUTH_EMAIL_TEMPLATES } from "../supabase/templates/email/auth-email-templates.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const target = path.join(repoRoot, "supabase/functions/_shared/auth-email-content.ts");

const payload = AUTH_EMAIL_TEMPLATES.map((t) => ({
    templateId: t.templateId,
    subjectKey: t.subjectKey,
    contentKey: t.contentKey,
    subject: t.subject,
    title: t.title,
    preheader: t.preheader,
    paragraphs: t.paragraphs,
    cta: t.cta ?? null,
    operationalNote: t.operationalNote,
}));

const file = `// GENERADO POR scripts/build-auth-email-content.mjs — NO EDITAR A MANO.
// Fuente: supabase/templates/email/auth-email-templates.mjs
// Paridad verificada por tests/features/authEmailContentParity.test.mjs.
export interface AuthEmailTemplateContent {
    templateId: string;
    subjectKey: string;
    contentKey: string;
    subject: string;
    title: string;
    preheader: string;
    paragraphs: string[];
    cta: { label: string; url: string } | null;
    operationalNote: string;
}

export const AUTH_EMAIL_TEMPLATES: AuthEmailTemplateContent[] = ${JSON.stringify(payload, null, 4)};

export const authTemplateById = (templateId: string): AuthEmailTemplateContent | undefined =>
    AUTH_EMAIL_TEMPLATES.find((template) => template.templateId === templateId);
`;

await writeFile(target, file, "utf8");
console.log(`auth-email-content.ts generado con ${payload.length} plantillas.`);
