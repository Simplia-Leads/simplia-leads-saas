// Fuente única del contenido legal que se publica en public.terms_documents.
//
// Cada documento controlado vive en docs/legal/*.md, tal cual fue redactado (con sus
// secciones en negrita o, cuando viene de un .docx convertido con pandoc, como
// encabezados "#"/"##"). El renderizador del checkout (parseTermsBlocks) sólo reconoce
// encabezados markdown "#", así que cada documento trae su propia función de
// normalización para llegar a esa forma.
//
// El H1/encabezado de página se elimina porque el título ya se pinta desde
// terms_documents.title en las tres superficies (modal del checkout, /terminos y el
// registro de prueba).
//
// Esta misma lista la usan el generador de la migración (build-terms-migration.mjs) y
// el test de paridad (tests/features/termsDocumentParity.test.mjs), para que el texto
// guardado en la base de datos nunca se separe del documento controlado del repositorio.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoPath = (...parts) => path.join(here, "..", "..", ...parts);

/**
 * SL-LEGAL-001 general: las secciones vienen como párrafos "**N. Título**" (tal cual
 * las redactó Dirección en el .md). Hay que convertirlas a "## N. Título" y quitar el
 * H1 inicial (el título ya lo pinta la UI por separado).
 */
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

/**
 * SL-LEGAL-001 · Programa FUNDADOR100: viene de un .docx convertido con
 * `pandoc --wrap=none` (estilos Heading reales, no párrafos en negrita), así que los
 * encabezados numerados ya llegan como "# N. Título" y sólo hay que subirlos a "##"
 * para que midan igual que las 49 secciones del documento general. La sección especial
 * "# Condiciones específicas del Programa FUNDADOR100" se deja en nivel 1 a propósito,
 * para que se note que no es una sección numerada más. Se descarta también el
 * encabezado de página que dejó pandoc ("Simplia Servicios S.A.S. · RUC … · Vigente
 * desde …" + la regla horizontal "---") porque es un artefacto de maquetación del
 * .docx, no contenido del contrato.
 */
export const normalizeFundador100TermsSource = (raw) => {
    const lines = raw.replace(/\r\n/g, "\n").split("\n");
    const out = [];
    let skippingPageHeader = true;

    for (const line of lines) {
        if (skippingPageHeader) {
            if (/^-{3,}\s*$/.test(line.trim())) {
                skippingPageHeader = false;
            }
            continue;
        }
        const numbered = line.match(/^#\s+(\d+)\.\s+(.+)$/);
        if (numbered) {
            out.push(`## ${numbered[1]}. ${numbered[2]}`);
            continue;
        }
        out.push(line);
    }

    return `${out.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
};

/**
 * Cada documento controlado que se publica en public.terms_documents. `code` es lo
 * que selecciona getActiveTerms() en payments-onboarding-api; `key` sólo identifica
 * la entrada dentro de este archivo.
 */
export const TERMS_DOCUMENTS = [
    {
        key: "mvp",
        sourcePath: repoPath("docs", "legal", "SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.1.md"),
        migrationPath: repoPath("supabase", "migrations", "20261109160000_terms_document_v1_1.sql"),
        code: "simplialeads-mvp",
        version: "1.1",
        title: "Términos y Condiciones de Uso y Contratación de SimpliaLeads",
        normalize: normalizeTermsSource,
        requiredClauses: [
            "Ley Orgánica de Protección de Datos Personales",
            "cinco días hábiles",
            "treinta días calendario",
            "1793224254001",
        ],
        metadata: {
            document_code: "SL-LEGAL-001",
            requires_legal_approval: true,
            supersedes: "1.0",
            source_file: "docs/legal/SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.1.md",
            change_reason: "Permanencia minima de 3 meses de facturacion pagados en todos los planes (seccion 16), con su justificacion",
        },
        migrationHeaderComment: `-- SL-LEGAL-001 v1.1 — Términos y Condiciones de Uso y Contratación de SimpliaLeads.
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
-- Fuente: docs/legal/SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.1.md
--
-- Las versiones anteriores NO se modifican: quedan archivadas para auditoría, porque
-- hay clientes que ya las aceptaron y esa aceptación se conserva apuntando al
-- terms_document_id exacto que leyeron (legal_acceptances / terms_acceptances no
-- guardan una copia del contenido).
`,
    },
    {
        key: "fundador100",
        sourcePath: repoPath("docs", "legal", "SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_FUNDADOR100_v1.2.md"),
        migrationPath: repoPath("supabase", "migrations", "20261126120000_terms_document_fundador100_v1_2.sql"),
        code: "simplialeads-fundador100",
        version: "1.2",
        title: "Términos y Condiciones de Uso y Contratación de SimpliaLeads — Programa FUNDADOR100",
        normalize: normalizeFundador100TermsSource,
        requiredClauses: [
            "Ley Orgánica de Protección de Datos Personales",
            "cinco días hábiles",
            "treinta días calendario",
            "1793224254001",
            "Sin permanencia mínima",
            "100 SQLs incluidos por ciclo de facturación",
        ],
        metadata: {
            document_code: "SL-LEGAL-001",
            requires_legal_approval: true,
            source_file: "docs/legal/SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_FUNDADOR100_v1.2.md",
            change_reason: "Terminos especificos del Programa FUNDADOR100: mensualidad con 15% permanente, 100 SQLs incluidos, sin permanencia minima, dos modalidades de pago de onboarding.",
        },
        migrationHeaderComment: `-- SL-LEGAL-001 v1.2 (Programa FUNDADOR100) — Términos y Condiciones de Uso y
-- Contratación de SimpliaLeads, variante específica para el código de descuento
-- FUNDADOR100 (docs/admin/CODIGOS_DESCUENTO_INTERNOS.md).
--
-- Documento NUEVO (code = 'simplialeads-fundador100'), independiente de
-- 'simplialeads-mvp': no reemplaza ni archiva el contrato general, porque
-- FUNDADOR15 y el resto de clientes siguen bajo SL-LEGAL-001 v1.1 con su
-- permanencia mínima de 3 meses. payments-onboarding-api elige cuál mostrar y
-- cuál validar en getCheckoutCatalog/acceptTerms según el código de descuento
-- resuelto para ese checkout (resolveCheckoutTermsCode).
--
-- Carve-outs frente al contrato general: mensualidad USD 126,65 IVA incluido
-- (15% permanente), 100 SQLs incluidos por ciclo sin acumulación, SQL extra a
-- USD 2,50, leads/usuarios/registro manual de ventas ilimitados, sin
-- permanencia mínima (cancela cuando quiera, sección 16 reescrita para este
-- documento), y dos modalidades de pago de onboarding (USD 300 + IVA en un
-- solo pago, o dos cuotas de USD 150 + IVA cada una, cobradas por separado —
-- ver la sección "Condiciones específicas del Programa FUNDADOR100").
--
-- El texto NO se escribe a mano en esta migración: se genera desde el documento
-- controlado del repositorio con \`node scripts/legal/build-terms-migration.mjs\`.
-- Fuente original: Terminos_y_Condiciones_SimpliaLeads_FUNDADOR100.docx, convertido
-- con \`pandoc --wrap=none\` y editado solo en el párrafo de modalidades de pago de
-- onboarding, para que el contrato describa exactamente cómo cobra el checkout
-- (dos cuotas de SOLO el onboarding, cobradas aparte de las mensualidades — no el
-- modelo de "mes 1 + onboarding completo partido en 2" que traía el borrador).
`,
    },
];

export const readDocumentContent = (doc) => doc.normalize(readFileSync(doc.sourcePath, "utf8"));
