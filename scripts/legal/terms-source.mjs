// Fuente única del contenido legal que se publica en public.terms_documents.
//
// El documento aprobado por Dirección vive en
// docs/legal/SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.0.md, tal cual
// fue redactado (con sus secciones en negrita). El renderizador del checkout
// (parseTermsBlocks) sólo reconoce encabezados markdown "#", así que la
// normalización convierte "**7. Pago inicial...**" en "## 7. Pago inicial...".
// Sin esa conversión las 49 secciones se renderizan como párrafos sueltos y el
// documento queda ilegible dentro del modal.
//
// El H1 se elimina porque el título ya se pinta desde terms_documents.title en
// las tres superficies (modal del checkout, /terminos y el registro de prueba).
//
// Esta misma función la usan el generador de la migración y el test de paridad
// (tests/features/termsDocumentParity.test.mjs), para que el texto guardado en
// la base de datos nunca se separe del documento controlado del repositorio.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));

export const TERMS_SOURCE_PATH = path.join(here, "..", "..", "docs", "legal", "SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.0.md");
export const TERMS_MIGRATION_PATH = path.join(here, "..", "..", "supabase", "migrations", "20260820120000_terms_document_v1_0.sql");

export const TERMS_CODE = "simplialeads-mvp";
export const TERMS_VERSION = "1.0";
export const TERMS_TITLE = "Términos y Condiciones de Uso y Contratación de SimpliaLeads";

export const normalizeTermsSource = (raw) => {
    const lines = raw.replace(/\r\n/g, "\n").split("\n");
    const out = [];
    let titleDropped = false;

    for (const line of lines) {
        if (!titleDropped && /^#\s+/.test(line)) {
            titleDropped = true;
            continue;
        }
        const section = line.match(/^\*\*(\d+)\.\s+(.+?)\s*\*\*$/);
        if (section) {
            out.push(`## ${section[1]}. ${section[2]}`);
            continue;
        }
        out.push(line);
    }

    return `${out.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
};

export const readTermsContent = () => normalizeTermsSource(readFileSync(TERMS_SOURCE_PATH, "utf8"));
