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
        sourcePath: repoPath("docs", "legal", "SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_FUNDADOR100_v1.3.md"),
        migrationPath: repoPath("supabase", "migrations", "20261126140000_terms_document_fundador100_v1_3.sql"),
        code: "simplialeads-fundador100",
        version: "1.3",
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
            supersedes: "1.2",
            source_file: "docs/legal/SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_FUNDADOR100_v1.3.md",
            change_reason: "Correccion del parrafo de pago de onboarding: el Programa FUNDADOR100 paga el onboarding SIEMPRE en 2 cuotas (no a eleccion), la mensualidad se paga completa desde el primer ciclo.",
        },
        migrationHeaderComment: `-- SL-LEGAL-001 v1.3 (Programa FUNDADOR100) — Términos y Condiciones de Uso y
-- Contratación de SimpliaLeads, variante específica para el código de descuento
-- FUNDADOR100 (docs/admin/CODIGOS_DESCUENTO_INTERNOS.md).
--
-- Reemplaza (archiva) la v1.2 del MISMO code ('simplialeads-fundador100'): corrige
-- el párrafo de pago de onboarding. La v1.2 describía dos modalidades a elección del
-- Cliente (pago único de $300+IVA o 2 cuotas de $150+IVA); el dueño del producto pidió
-- que el contrato diga que el onboarding de FUNDADOR100 SIEMPRE se paga en 2 cuotas,
-- sin mencionar la opción de un solo pago. El resto del documento no cambió (ver el
-- diff contra la v1.2, un solo párrafo).
--
-- ⚠️ Conocido y aceptado a propósito (decisión del dueño, 2026-11-26): el checkout
-- SIGUE ofreciendo ambas modalidades de onboarding para FUNDADOR100 (billing_discounts
-- .onboarding_fee_overrides = {"single": 300, "two_payments": 150}, sin cambios) — el
-- contrato ya no menciona la de pago único, pero el checkout no se restringió a
-- propósito. No "corrijas" esto sin que el dueño lo pida: ya se preguntó explícitamente
-- y se eligió dejar el checkout como estaba.
--
-- Documento independiente de 'simplialeads-mvp': no reemplaza ni archiva el contrato
-- general. FUNDADOR15 y el resto de clientes siguen bajo SL-LEGAL-001 v1.1 con su
-- permanencia mínima de 3 meses. payments-onboarding-api elige cuál mostrar y cuál
-- validar en getCheckoutCatalog/acceptTerms según el código de descuento resuelto para
-- ese checkout (resolveCheckoutTermsCode).
--
-- El texto NO se escribe a mano en esta migración: se genera desde el documento
-- controlado del repositorio con \`node scripts/legal/build-terms-migration.mjs\`.
`,
    },
];

export const readDocumentContent = (doc) => doc.normalize(readFileSync(doc.sourcePath, "utf8"));
