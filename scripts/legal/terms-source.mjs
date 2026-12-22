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
 * SL-LEGAL-002 («Términos y Condiciones de SQL calificado»): el único documento que
 * ya se redactó con encabezados markdown "## N." y con su propia cabecera de datos
 * del proveedor en vez de un encabezado de página de pandoc. Sólo hay que quitarle
 * el H1 (el título lo pinta la UI).
 */
export const normalizeSqlTermsSource = (raw) =>
    `${raw.replace(/\r\n/g, "\n").replace(/^#\s+[^\n]*\n/, "").replace(/\n{3,}/g, "\n\n").trim()}\n`;

/**
 * Cada documento controlado que se publica en public.terms_documents. `code` es lo
 * que selecciona getActiveTerms() en payments-onboarding-api; `key` sólo identifica
 * la entrada dentro de este archivo.
 *
 * `numberedSections` es cuántos encabezados "## N." debe tener el documento ya
 * normalizado, y `checkoutCheckbox` si debe contener literalmente el texto de la
 * casilla del checkout (SL-LEGAL-001 §48). SL-LEGAL-002 no se acepta en el checkout
 * sino dentro de la app, y lleva su propia casilla (`acceptanceCheckbox`).
 */
export const TERMS_DOCUMENTS = [
    {
        key: "mvp",
        sourcePath: repoPath("docs", "legal", "SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.2.md"),
        migrationPath: repoPath("supabase", "migrations", "20261221130000_terms_document_v1_2.sql"),
        code: "simplialeads-mvp",
        version: "1.2",
        title: "Términos y Condiciones de Uso y Contratación de SimpliaLeads",
        normalize: normalizeTermsSource,
        numberedSections: 49,
        checkoutCheckbox: true,
        requiredClauses: [
            "Ley Orgánica de Protección de Datos Personales",
            "cinco días hábiles",
            "treinta días calendario",
            "1793224254001",
            "SL-LEGAL-002",
            "sin que el lead haya compartido dato alguno de contacto",
        ],
        metadata: {
            document_code: "SL-LEGAL-001",
            requires_legal_approval: false,
            approved_by: "owner",
            approved_at: "2026-12-22",
            supersedes: "1.1",
            source_file: "docs/legal/SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.2.md",
            change_reason: "Seccion 13: SL-LEGAL-002 prevalece sobre esta seccion y un SQL calificado puede contar sin datos de contacto cuando la configuracion del Cliente pasa al equipo sin pedirlos",
        },
        migrationHeaderComment: `-- SL-LEGAL-001 v1.2 — Términos y Condiciones de Uso y Contratación de SimpliaLeads.
--
-- Reemplaza (archiva) la versión 1.1: reescribe la sección 13 («SQLs, leads calificados
-- y eventos facturables») para la definición nueva de SQL calificado (SL-LEGAL-002,
-- docs/ajustes/DEFINICION_OPERATIVA_SQL_v3.0.md, decisión del dueño). Dos cambios:
--   1. Cuando el Cliente aceptó SL-LEGAL-002, ese documento prevalece sobre la sección 13
--      en qué cuenta como SQL, desde cuándo, cuándo vuelve a contar y cómo se objeta.
--   2. Un SQL calificado PUEDE contar sin que el lead haya compartido ningún dato de
--      contacto, cuando la configuración del propio Cliente envía esa respuesta a su
--      equipo humano sin pedir datos. La v1.1 excluía expresamente esos registros
--      («leads sin datos mínimos de contacto»), lo que contradecía la regla nueva.
-- El resto de las 49 secciones no cambia de contenido.
--
-- ⚠️ PENDIENTE DE REVISIÓN LEGAL antes de producción: el cambio de la sección 13 y el
-- documento SL-LEGAL-002 que ahora prevalece sobre ella deben pasar por el abogado del
-- ✅ APROBADO por el dueño el 2026-12-22 (metadata.requires_legal_approval = false,
-- approved_by = 'owner'): no queda revisión pendiente antes de producción.
--
-- El texto NO se escribe a mano en esta migración: se genera desde el documento
-- controlado del repositorio con \`node scripts/legal/build-terms-migration.mjs\`.
-- Fuente: docs/legal/SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_v1.2.md
--
-- Las versiones anteriores NO se modifican: quedan archivadas para auditoría, porque
-- hay clientes que ya las aceptaron y esa aceptación se conserva apuntando al
-- terms_document_id exacto que leyeron (legal_acceptances / terms_acceptances no
-- guardan una copia del contenido).
`,
    },
    {
        key: "sql_calificado",
        sourcePath: repoPath("docs", "legal", "SL-LEGAL-002_Terminos_SQL_Calificado_v1.0.md"),
        migrationPath: repoPath("supabase", "migrations", "20261221131000_terms_document_sql_calificado_v1_0.sql"),
        code: "simplialeads-sql-calificado",
        version: "1.0",
        title: "Términos y Condiciones de SQL calificado",
        normalize: normalizeSqlTermsSource,
        numberedSections: 11,
        checkoutCheckbox: false,
        acceptanceCheckbox: null,
        // §11: no tiene casilla propia. Desarrolla la sección 13 de SL-LEGAL-001 y se acepta con los términos
        // generales, porque la frontera de cobro es una fecha global y no la aceptación de cada negocio.
        acceptedWithGeneralTerms: true,
        requiredClauses: [
            "1793224254001",
            // §9 describe el flujo real de la app, no un plazo que nadie mide: el boton, que entra como caso de
            // soporte, que se responde una sola vez y que aceptarla quita el SQL del cobro.
            "«Objetar este SQL»",
            "Es una ida y una vuelta",
            "sale de «SQLs calificados» de inmediato",
            "Pedir datos antes de pasar al equipo",
            "Si no responde ninguna opción clara",
            "2.º SQL de este lead",
            "No se cobra",
            "una única fecha de entrada en vigencia",
            "sin un acto de aceptación separado",
        ],
        metadata: {
            document_code: "SL-LEGAL-002",
            requires_legal_approval: false,
            approved_by: "owner",
            approved_at: "2026-12-22",
            accepted_in: "app",
            source_file: "docs/legal/SL-LEGAL-002_Terminos_SQL_Calificado_v1.0.md",
            change_reason: "Primera version: definicion de SQL calificado v3 (salida del arbol de preguntas), vigente para todos los negocios desde una fecha global y aceptada con los terminos generales",
        },
        migrationHeaderComment: `-- SL-LEGAL-002 v1.0 — Términos y Condiciones de SQL calificado.
--
-- Documento NUEVO, con su propio \`code\` ('simplialeads-sql-calificado'): no archiva ni
-- reemplaza a SL-LEGAL-001, lo desarrolla (su sección 13). Es la definición de SQL
-- calificado v3 que aprobó el dueño: lo que se cobra es la salida del árbol de «Qué
-- preguntar antes» hacia la cita, la reunión o el equipo humano, no la reserva.
--
-- NO tiene casilla propia (decisión del dueño, 2026-12-22): desarrolla la sección 13 de
-- SL-LEGAL-001 y se acepta con los términos generales, porque estar dentro de la app ya
-- cuenta como haberlos aceptado. La frontera de cobro v2 → v3 es UNA FECHA GLOBAL, igual
-- para todos: billing_settings.sql_rule.v3.effective_at, que lee
-- public.qualified_sql_v3_effective_at() y con la que run_qualified_leads_metering cobra
-- la regla v2 antes y la v3 desde entonces. La app solo lo muestra para leerlo.
--
-- ✅ APROBADO por el dueño el 2026-12-22 (metadata.requires_legal_approval = false,
-- approved_by = 'owner'): este documento lo redactó el equipo de producto a partir de
-- sus decisiones y él lo dio por bueno, sin revisión externa pendiente.
--
-- El texto NO se escribe a mano en esta migración: se genera desde el documento
-- controlado del repositorio con \`node scripts/legal/build-terms-migration.mjs\`.
-- Fuente: docs/legal/SL-LEGAL-002_Terminos_SQL_Calificado_v1.0.md
`,
    },
    {
        key: "fundador100",
        sourcePath: repoPath("docs", "legal", "SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_FUNDADOR100_v1.4.md"),
        migrationPath: repoPath("supabase", "migrations", "20261221132000_terms_document_fundador100_v1_4.sql"),
        code: "simplialeads-fundador100",
        version: "1.4",
        title: "Términos y Condiciones de Uso y Contratación de SimpliaLeads — Programa FUNDADOR100",
        normalize: normalizeFundador100TermsSource,
        numberedSections: 49,
        checkoutCheckbox: true,
        requiredClauses: [
            "Ley Orgánica de Protección de Datos Personales",
            "cinco días hábiles",
            "treinta días calendario",
            "1793224254001",
            "Sin permanencia mínima",
            "100 SQLs incluidos por ciclo de facturación",
            "SL-LEGAL-002",
            "sin que el lead haya compartido dato alguno de contacto",
        ],
        metadata: {
            document_code: "SL-LEGAL-001",
            requires_legal_approval: false,
            approved_by: "owner",
            approved_at: "2026-12-22",
            supersedes: "1.3",
            source_file: "docs/legal/SL-LEGAL-001_Terminos_Condiciones_SimpliaLeads_FUNDADOR100_v1.4.md",
            change_reason: "Seccion 13: SL-LEGAL-002 prevalece sobre esta seccion y un SQL calificado puede contar sin datos de contacto cuando la configuracion del Cliente pasa al equipo sin pedirlos",
        },
        migrationHeaderComment: `-- SL-LEGAL-001 v1.4 (Programa FUNDADOR100) — Términos y Condiciones de Uso y
-- Contratación de SimpliaLeads, variante específica para el código de descuento
-- FUNDADOR100 (docs/admin/CODIGOS_DESCUENTO_INTERNOS.md).
--
-- Reemplaza (archiva) la v1.3 del MISMO code ('simplialeads-fundador100'): trae el
-- mismo cambio de la sección 13 que la v1.2 del contrato general (SL-LEGAL-002 prevalece
-- sobre esa sección, y un SQL calificado puede contar sin datos de contacto cuando la
-- configuración del Cliente pasa al equipo sin pedirlos). El resto del documento no
-- cambió.
--
-- ⚠️ PENDIENTE DE REVISIÓN LEGAL antes de producción, igual que la v1.2 del general.
--
-- La corrección que trajo la v1.3 sigue vigente: el onboarding del Programa FUNDADOR100
-- se paga SIEMPRE en 2 cuotas, sin mencionar la opción de un solo pago.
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
