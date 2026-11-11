/**
 * ¿Meta clasificará como Marketing una plantilla pedida como Utilidad?
 *
 * Meta no ofrece una API que lo prediga: decide al revisar y, desde abril de
 * 2025, una «Utilidad» que considera promocional se APRUEBA como Marketing (no
 * se rechaza), y cada envío cuesta la tarifa de Marketing. Esta revisión aplica
 * las reglas que Meta publica para que el negocio lo sepa ANTES de enviar:
 *
 * - Utilidad = un mensaje sobre una transacción o cuenta concreta del cliente
 *   (su cita, su pedido, su pago), que él pidió o espera.
 * - Cualquier contenido promocional, invitación o reactivación la vuelve Marketing.
 * - Un texto genérico, sin datos de esa transacción, también.
 *
 * Es una estimación: Meta tiene la última palabra. Solo la usa el navegador
 * (no hay espejo Deno). Doc: docs/campaigns/CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md §5.
 */

export type CategoryRiskLevel = 'low' | 'medium' | 'high';

export interface CategoryRiskReason {
    level: Exclude<CategoryRiskLevel, 'low'>;
    message: string;
}

export interface CategoryRiskAssessment {
    level: CategoryRiskLevel;
    reasons: CategoryRiskReason[];
}

export interface CategoryRiskInput {
    headerText: string;
    bodyText: string;
    footerText: string;
    buttons: Array<{ type: string; text: string; url?: string }>;
}

const normalize = (text: string) => text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

/** Señales promocionales (español e inglés, sin tildes). */
const PROMOTIONAL_TERMS = [
    'oferta', 'descuento', 'promocion', 'promo', 'gratis', 'cupon', 'aprovecha', 'no te pierdas',
    'ultima oportunidad', 'ultimos dias', 'ultima invitacion', 'invitacion', 'te invitamos', 'invitamos',
    'lanzamiento', 'nueva coleccion', 'novedad', 'evento', 'webinar', 'descubre', 'conoce nuestro',
    'conoce nuestra', 'visitanos', 'suscribete', 'precio especial', 'black friday', 'sorteo', 'premio',
    // Sin «sale» ni «vuelve»: en español son verbos comunes en avisos reales («tu pedido sale hoy»).
    'regalo', 'compra ahora', 'reserva ya', 'agenda ya', 'te esperamos', 'te extranamos',
    'reactiva', 'no olvides visitarnos', 'discount', 'offer', 'free', 'shop now', 'limited time',
];

/** Lo que ancla un mensaje a una transacción concreta del cliente. */
const TRANSACTION_TERMS = [
    'cita', 'reserva', 'reservacion', 'turno', 'reunion', 'pedido', 'orden', 'pago', 'factura',
    'recibo', 'entrega', 'envio', 'cuenta', 'saldo', 'confirmada', 'confirmacion', 'cancelada',
    'reprogramada', 'reprogramar', 'poliza', 'contrato', 'solicitud', 'ticket', 'caso', 'tramite',
    'appointment', 'order', 'payment', 'invoice', 'delivery', 'booking',
];

/** Variables que solo saludan: no identifican ninguna transacción. */
const GREETING_VARIABLES = new Set(['nombre', 'name', 'cliente', 'customer', 'primer_nombre', 'first_name', '1']);

const GENERIC_TERMS = ['test', 'prueba', 'probando', 'demo'];

const containsTerm = (text: string, term: string) =>
    new RegExp(`(^|[^a-z0-9])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(text);

const variableKeys = (text: string) => [...text.matchAll(/\{\{\s*([^}\s]+)\s*\}\}/g)].map((match) => normalize(match[1]));

const quoteList = (terms: string[]) => terms.slice(0, 4).map((term) => `«${term}»`).join(', ');

export const assessUtilityCategoryRisk = (input: CategoryRiskInput): CategoryRiskAssessment => {
    const reasons: CategoryRiskReason[] = [];
    const visible = normalize([input.headerText, input.bodyText, input.footerText, ...input.buttons.map((button) => button.text)].join('\n'));

    const promotional = PROMOTIONAL_TERMS.filter((term) => containsTerm(visible, term));
    if (promotional.length > 0) {
        reasons.push({
            level: 'high',
            message: `Tiene palabras de promoción o invitación (${quoteList(promotional)}). Para Meta, cualquier contenido promocional la vuelve Marketing, aunque el resto sea informativo.`,
        });
    }

    const keys = [...new Set([...variableKeys(input.headerText), ...variableKeys(input.bodyText)])];
    const specificKeys = keys.filter((key) => !GREETING_VARIABLES.has(key));
    if (specificKeys.length === 0) {
        reasons.push({
            level: 'high',
            message: 'No incluye ningún dato de una transacción concreta (fecha, hora, número de pedido, monto…). Saludar por el nombre no basta: Meta la ve como un mensaje genérico que podría ir a cualquiera.',
        });
    }

    const hasTransaction = TRANSACTION_TERMS.some((term) => containsTerm(visible, term));
    if (!hasTransaction) {
        reasons.push({
            level: 'medium',
            message: 'No menciona una cita, pedido, pago, cuenta o solicitud del cliente. Utilidad es solo para avisos sobre algo que esa persona ya pidió o tiene en curso.',
        });
    }

    const generic = GENERIC_TERMS.filter((term) => containsTerm(visible, term));
    if (generic.length > 0) {
        reasons.push({
            level: 'medium',
            message: `Palabras como ${quoteList(generic)} la hacen genérica: no informan nada concreto al cliente.`,
        });
    }

    if (input.buttons.some((button) => button.type === 'URL')) {
        reasons.push({
            level: 'medium',
            message: 'Un botón que abre tu sitio web puede leerse como promoción. En Utilidad, enlaza solo a algo de esa transacción (el detalle del pedido, la cita).',
        });
    }

    const level: CategoryRiskLevel = reasons.some((reason) => reason.level === 'high')
        ? 'high'
        : reasons.length > 0 ? 'medium' : 'low';
    return { level, reasons };
};

export const CATEGORY_RISK_TITLES: Record<CategoryRiskLevel, string> = {
    high: 'Es muy probable que Meta la clasifique como Marketing',
    medium: 'Meta podría clasificarla como Marketing',
    low: 'Parece una plantilla de Utilidad',
};
