import { renderSimpliaEmail } from "./ses-email.ts";
import {
    DEFAULT_MONTHLY_PAYMENT_POLICY,
    formatScheduleDate,
    monthlyPaymentSchedule,
    type MonthlyPaymentPolicy,
} from "./monthly-payment-schedule.ts";

type UnknownRecord = Record<string, unknown>;

export const BILLING_DUNNING_TEMPLATE_CODES = [
    "COB-01", "COB-02", "COB-03", "COB-04", "COB-05", "COB-06", "COB-07", "COB-08",
] as const;
export const USAGE_ALERT_TEMPLATE_CODES = ["CON-01", "CON-02", "CON-03", "CON-04"] as const;
export type BillingDunningTemplateCode = typeof BILLING_DUNNING_TEMPLATE_CODES[number];
export type UsageAlertTemplateCode = typeof USAGE_ALERT_TEMPLATE_CODES[number];

export interface BillingEmailRenderInput {
    templateCode: string;
    organizationName?: string;
    cycleDueAt: string;
    payload: UnknownRecord;
    bankAccount?: UnknownRecord | null;
    appBaseUrl?: string;
    /** Días del cobro (billing_settings.recurring_dunning, leído con monthlyPaymentPolicyFrom): de ahí salen las fechas. */
    policy?: MonthlyPaymentPolicy;
    /** Se puede pagar con tarjeta desde Facturación (billing_collection_features.payphone_box_member_enabled). */
    cardEnabled?: boolean;
}

export interface BillingEmailRenderResult {
    subject: string;
    html: string;
}

const cleanText = (value: unknown) => String(value ?? "").trim();
const asNumber = (value: unknown) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
};
const escapeHtml = (value: unknown) => cleanText(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
const money = (value: unknown) =>
    new Intl.NumberFormat("es-EC", {
        style: "currency",
        currency: "USD",
        minimumFractionDigits: 2,
    }).format(asNumber(value));
const date = (value: unknown) => {
    const parsed = new Date(cleanText(value));
    return Number.isNaN(parsed.getTime())
        ? escapeHtml(value)
        : parsed.toLocaleDateString("es-EC", { dateStyle: "long", timeZone: "America/Guayaquil" });
};

const bankBlock = (bank: UnknownRecord | null | undefined) => {
    if (!bank) return "";
    const rows = [
        ["Banco", bank.bank],
        ["Tipo", bank.account_type],
        ["Cuenta", bank.account_number],
        ["Titular", bank.account_holder ?? bank.holder],
        ["RUC / ID", bank.tax_id ?? bank.holder_id ?? bank.document_id],
    ].filter(([, value]) => cleanText(value));
    if (!rows.length) return "";
    return `<table role="presentation" style="margin:10px 0 16px;font-size:14px;color:#071D4F;">${rows
        .map(([key, value]) => `<tr><td style="padding:2px 14px 2px 0;color:#5F6F8C;">${escapeHtml(key)}</td><td style="padding:2px 0;font-weight:600;">${escapeHtml(value)}</td></tr>`)
        .join("")}</table>`;
};

const periodsBlock = (payload: UnknownRecord) => {
    const periods = Array.isArray(payload.open_periods)
        ? payload.open_periods.filter((item): item is UnknownRecord => Boolean(item) && typeof item === "object")
        : [];
    if (!periods.length) return "";
    const rows = periods.map((period) =>
        `<tr><td style="padding:5px 12px 5px 0;">${date(period.period_start)} – ${date(period.period_end)}</td>`
        + `<td style="padding:5px 0;text-align:right;font-weight:600;">${money(period.total_amount_usd)}</td></tr>`,
    ).join("");
    return `<table role="presentation" width="100%" style="margin:8px 0 16px;border-collapse:collapse;font-size:14px;color:#071D4F;">${rows}</table>`;
};

interface CopyDates {
    /** Día en que termina el mes («27 de diciembre»). */
    cycleEnd: string;
    /** Día desde el que se puede pagar el monto final. */
    payableFrom: string;
    /** Último día para pagar sin suspensión. */
    lastDay: string;
    /** Día en que se suspende si el pago no está confirmado. */
    suspension: string;
    /** «con tarjeta o por transferencia» o «por transferencia». */
    howToPay: string;
}

const daysWord = (days: number) => (days === 1 ? "1 día" : `${days} días`);

// Los textos dicen fechas, nunca «D+8» (pedido del dueño, 2026-12-28: «que se entienda»). Las fechas salen de la
// política del cobro con monthlyPaymentSchedule, la misma función que arma el plazo en Facturación.
const templateCopy = (templateCode: string, amount: string, dates: CopyDates, payload: UnknownRecord) => {
    const daysBefore = asNumber(payload.days_before);
    const overdueDays = asNumber(payload.overdue_days);
    const suspensionNote = `Si el ${dates.suspension} el pago no está confirmado, se suspende el servicio: tu asistente deja de responder a tus clientes y tu equipo no puede entrar a la app hasta que se confirme.`;
    switch (templateCode) {
        case "COB-01":
        case "COB-02":
        case "COB-03": {
            const fallback = templateCode === "COB-01" ? 7 : templateCode === "COB-02" ? 3 : 1;
            const days = daysBefore > 0 ? daysBefore : fallback;
            return {
                subject: days === 1 ? "Tu mes termina mañana: valor aproximado de tu mensualidad" : `Faltan ${daysWord(days)} para el cierre de tu mes`,
                title: "El valor aproximado de tu próxima mensualidad",
                lead: `Tu mes termina el <strong>${dates.cycleEnd}</strong>. El valor aproximado a hoy es <strong>${amount}</strong>.`,
                note: `Es aproximado: el monto final se calcula al cierre. Desde el ${dates.payableFrom} podrás pagarlo ${dates.howToPay}, y tendrás hasta el ${dates.lastDay}.`,
            };
        }
        case "COB-04":
            return {
                subject: "Tu mensualidad ya se puede pagar",
                title: "Ya puedes pagar tu mensualidad",
                lead: `Tu mes cerró y el monto final es <strong>${amount}</strong>. Puedes pagarlo ${dates.howToPay} hasta el <strong>${dates.lastDay}</strong>.`,
                note: "Si pagas por transferencia, sube el comprobante en Facturación: mientras lo revisamos, el servicio no se suspende.",
            };
        case "COB-05":
            return {
                subject: "Tu mensualidad sigue pendiente",
                title: "Regulariza tu mensualidad",
                lead: `Tu mensualidad sigue pendiente. El saldo total es <strong>${amount}</strong> y puedes pagarlo hasta el <strong>${dates.lastDay}</strong>.`,
                note: "Si ya transferiste, sube el comprobante en Facturación: mientras lo revisamos, la cobranza se pausa.",
            };
        case "COB-06":
            return {
                subject: `Tu pago lleva ${daysWord(overdueDays > 0 ? overdueDays : 3)} pendiente`,
                title: "Tu mensualidad sigue pendiente",
                lead: `Tu mensualidad lleva <strong>${daysWord(overdueDays > 0 ? overdueDays : 3)}</strong> pendiente. El saldo total es <strong>${amount}</strong>.`,
                note: `Tienes hasta el ${dates.lastDay} para pagar; mientras tanto, tu servicio sigue activo.`,
            };
        case "COB-07":
            return {
                subject: "Acción requerida: evita la suspensión",
                title: "Último aviso antes de la suspensión",
                lead: `Tu mensualidad lleva <strong>${daysWord(overdueDays > 0 ? overdueDays : 5)}</strong> pendiente. El saldo total es <strong>${amount}</strong>. Tienes hasta el <strong>${dates.lastDay}</strong> para pagar.`,
                note: suspensionNote,
            };
        case "COB-08":
            return {
                subject: "Servicio suspendido por pago pendiente",
                title: "Suscripción suspendida",
                lead: `Tu servicio está suspendido desde el <strong>${dates.suspension}</strong> por un saldo pendiente de <strong>${amount}</strong>: tu asistente no responde a tus clientes y tu equipo no puede entrar a la app.`,
                // «De todo lo pendiente»: con otra deuda (otra mensualidad o la cuota del onboarding vencida), pagar solo
                // esta no reactiva (suspend_overdue_subscriptions; Codex, PR #168).
                note: "Facturación y Ayuda siguen disponibles. Apenas se confirme el pago de todo lo pendiente, todo vuelve a funcionar.",
            };
        default:
            return {
                subject: "Revisa el estado de tu facturación",
                title: "Información de facturación",
                lead: `Tienes un saldo pendiente de <strong>${amount}</strong>.`,
                note: "Ingresa a Facturación para revisar el detalle.",
            };
    }
};

/** Las fechas del correo; si `cycleDueAt` no es una fecha válida, las dice sin día en vez de inventarlo. */
const copyDates = (cycleDueAt: string, policy: MonthlyPaymentPolicy, cardEnabled: boolean): CopyDates => {
    const howToPay = cardEnabled ? "con tarjeta o por transferencia" : "por transferencia";
    try {
        const schedule = monthlyPaymentSchedule(cycleDueAt, policy);
        return {
            cycleEnd: formatScheduleDate(schedule.cycleEndDate),
            payableFrom: formatScheduleDate(schedule.payableFromDate),
            lastDay: formatScheduleDate(schedule.lastDayToPayDate),
            suspension: formatScheduleDate(schedule.suspensionDate),
            howToPay,
        };
    } catch {
        return { cycleEnd: "el cierre", payableFrom: "el cierre", lastDay: "la fecha indicada en Facturación", suspension: "el día siguiente", howToPay };
    }
};

export const renderBillingDunningEmail = ({
    templateCode,
    organizationName,
    cycleDueAt,
    payload,
    bankAccount,
    appBaseUrl = "",
    policy = DEFAULT_MONTHLY_PAYMENT_POLICY,
    cardEnabled = false,
}: BillingEmailRenderInput): BillingEmailRenderResult => {
    const estimated = Boolean(payload.is_estimate);
    const amountValue = estimated ? payload.estimated_amount_usd : payload.outstanding_total_usd;
    const copy = templateCopy(templateCode, money(amountValue), copyDates(cycleDueAt, policy, cardEnabled), payload);
    const greeting = organizationName
        ? `Hola <strong>${escapeHtml(organizationName)}</strong>,`
        : "Hola,";

    return {
        subject: copy.subject,
        html: renderSimpliaEmail({
            templateId: templateCode,
            audience: "customer",
            preheader: copy.lead.replace(/<[^>]+>/g, ""),
            eyebrow: "FACTURACIÓN",
            senderRole: "billing",
            brandMode: "billing",
            title: copy.title,
            paragraphsHtml: [
                greeting,
                copy.lead,
                periodsBlock(payload),
                bankAccount
                    ? `${cardEnabled ? "Puedes pagar con tarjeta en Facturación, o transferir a:" : "Puedes transferir a:"}${bankBlock(bankAccount)}`
                    : "Consulta los datos vigentes de transferencia en Facturación.",
                escapeHtml(copy.note),
            ].filter(Boolean),
            ...(appBaseUrl
                ? { cta: { label: "Ir a Facturación", url: `${appBaseUrl.replace(/\/$/, "")}/ajustes/facturacion` } }
                : {}),
            // Este buzón no recibe respuestas (billing_collection_features.inbound_proof_enabled = false): el comprobante
            // se sube en Facturación.
            footnote: "Para pagar o subir tu comprobante (PNG, JPG o PDF), entra a Facturación. Si tienes dudas, escríbenos desde Ayuda.",
            supportEmail: "facturacion@simplialeads.com",
        }),
    };
};

const USAGE_RESOURCE_LABELS: Record<string, string> = {
    qualified_leads: "SQLs calificados",
    whatsapp_messages: "mensajes de WhatsApp",
};

// Alertas de consumo (Video 18 / SL-PMO-009): CON-01/03 al 90%, CON-02/04 al
// 100% (leads/WhatsApp respectivamente). A diferencia de las plantillas COB,
// no hay un monto adeudado que anunciar — el aviso es sobre cupo consumido.
export const renderUsageAlertEmail = (input: {
    templateCode: string;
    organizationName?: string;
    payload: UnknownRecord;
    appBaseUrl?: string;
}): BillingEmailRenderResult => {
    const resource = cleanText(input.payload.resource);
    const resourceLabel = USAGE_RESOURCE_LABELS[resource] ?? "tu consumo incluido";
    const used = asNumber(input.payload.used_count);
    const included = asNumber(input.payload.included_count);
    const thresholdPct = asNumber(input.payload.threshold_pct);
    const name = input.organizationName ? ` <strong>${escapeHtml(input.organizationName)}</strong>` : "";
    const isOver = thresholdPct >= 100;
    const subject = isOver
        ? `Superaste tu cupo de ${resourceLabel}`
        : `Estás cerca de tu cupo de ${resourceLabel}`;
    const title = isOver ? "Ya generaste excedentes" : "Aviso de consumo";
    const lead = isOver
        ? `Hola${name}, tu consumo de ${resourceLabel} (<strong>${used}</strong> de <strong>${included}</strong> incluidos) ya superó el cupo de tu plan. Los adicionales se cobran a la tarifa vigente de tu plan y se confirman al cerrar el período.`
        : `Hola${name}, tu consumo de ${resourceLabel} llegó al <strong>${thresholdPct}%</strong> del cupo incluido en tu plan (<strong>${used}</strong> de <strong>${included}</strong>).`;
    return {
        subject,
        html: renderSimpliaEmail({
            templateId: input.templateCode,
            audience: "customer",
            preheader: isOver ? "Tu consumo ya genera excedentes." : `Tu consumo llegó al ${thresholdPct}% del cupo incluido.`,
            eyebrow: "CONSUMO DEL PLAN",
            senderRole: "billing",
            brandMode: "billing",
            title,
            paragraphsHtml: [lead, "Puedes revisar el detalle en Facturación."],
            ...(input.appBaseUrl
                ? { cta: { label: "Ir a Facturación", url: `${input.appBaseUrl.replace(/\/$/, "")}/ajustes/facturacion` } }
                : {}),
            supportEmail: "facturacion@simplialeads.com",
        }),
    };
};

/**
 * Qué correo confirma un pago aprobado. COB-13 («Tu servicio está activo nuevamente») solo si el negocio estaba
 * suspendido por cobranza Y `suspend_overdue_subscriptions` de verdad lo reactivó: con otra deuda (otra mensualidad
 * pendiente o un cobro único vencido) sigue suspendido, y entonces va COB-12 diciendo que el servicio sigue suspendido
 * (Codex, PR #168). `statusAfter` es `organization_subscriptions.status` leído después de reconciliar; si no se pudo
 * leer, nunca se promete la reactivación.
 */
export const paymentConfirmationTemplate = (wasDunningSuspended: boolean, statusAfter: string | null | undefined): {
    templateCode: "COB-12" | "COB-13";
    eventCode: "payment_confirmed" | "payment_reactivated";
    stillSuspended: boolean;
} => {
    if (wasDunningSuspended && statusAfter === "active") {
        return { templateCode: "COB-13", eventCode: "payment_reactivated", stillSuspended: false };
    }
    return { templateCode: "COB-12", eventCode: "payment_confirmed", stillSuspended: wasDunningSuspended && statusAfter === "suspended" };
};

export const renderBillingTransactionalEmail = (input: {
    templateCode: "COB-09" | "COB-10" | "COB-11" | "COB-12" | "COB-13";
    organizationName?: string;
    amountUsd?: unknown;
    visibleComment?: string;
    /** El pago es de la segunda cuota del onboarding, no de una mensualidad: cambia el «período» por «cuota». */
    oneTimeCharge?: boolean;
    /** COB-12 de un negocio que sigue suspendido por otra deuda (`paymentConfirmationTemplate`). */
    stillSuspended?: boolean;
    /**
     * COB-10/COB-11 de un pago con tarjeta (PayPhone) que Simplia revisó: el negocio no envió ningún comprobante, así
     * que el correo habla de la tarjeta. El motivo concreto (no se cobró, monto distinto, pago doble devuelto) va en el
     * comentario visible (Codex, PR #171).
     */
    cardPayment?: boolean;
    appBaseUrl?: string;
}): BillingEmailRenderResult => {
    const name = input.organizationName ? ` <strong>${escapeHtml(input.organizationName)}</strong>` : "";
    const comment = input.visibleComment
        ? `Mensaje de nuestro equipo: <strong>${escapeHtml(input.visibleComment)}</strong>`
        : "";
    const copy = {
        "COB-09": {
            subject: "Recibimos tu comprobante",
            title: "Comprobante recibido",
            paragraphs: [`Hola${name}, recibimos tu comprobante y pausamos la cobranza mientras lo revisamos.`, "La recepción no equivale todavía a pago aprobado."],
        },
        // Nunca «responder»: `inbound_proof_enabled = false` y nadie lee el reply-to (2026-12-29).
        "COB-10": input.cardPayment
            ? {
                subject: "Necesitamos información de tu pago con tarjeta",
                title: "Información adicional requerida",
                paragraphs: [`Hola${name}, necesitamos información adicional para validar tu pago con tarjeta.`, comment, "Tienes 48 horas para cargar en Facturación lo que te pedimos, por ejemplo el comprobante que te dio PayPhone."],
            }
            : {
                subject: "Necesitamos información de tu comprobante",
                title: "Información adicional requerida",
                paragraphs: [`Hola${name}, necesitamos información adicional para validar tu pago.`, comment, "Tienes 48 horas para cargar en Facturación un nuevo comprobante con lo que falta."],
            },
        "COB-11": input.cardPayment
            ? {
                subject: "No pudimos aprobar tu pago con tarjeta",
                title: "Pago con tarjeta no aprobado",
                paragraphs: [`Hola${name}, revisamos tu pago con tarjeta y no pudimos aprobarlo.`, comment, "Si ese valor sigue pendiente, puedes pagarlo en Facturación, con tarjeta o por transferencia. Tienes 24 horas antes de que se retome la cobranza."],
            }
            : {
                subject: "No pudimos validar tu comprobante",
                title: "Comprobante rechazado",
                paragraphs: [`Hola${name}, no pudimos confirmar el comprobante enviado.`, comment, "Tienes 24 horas para cargar en Facturación el comprobante correcto antes de retomar la etapa de cobranza correspondiente."],
            },
        "COB-12": {
            subject: "Tu pago fue confirmado",
            title: "Pago confirmado",
            paragraphs: [
                `Hola${name}, confirmamos tu pago${input.amountUsd === undefined ? "" : ` por <strong>${money(input.amountUsd)}</strong>`}.`,
                input.oneTimeCharge ? "No quedan acciones pendientes para esta cuota." : "No quedan acciones pendientes para este período.",
                input.stillSuspended
                    ? "Tu servicio sigue suspendido porque todavía tienes otro pago pendiente. Revísalo en Facturación: cuando se confirme todo lo pendiente, el servicio se reactiva."
                    : "",
            ],
        },
        "COB-13": {
            subject: "Tu pago fue confirmado y el servicio está activo",
            title: "Tu servicio está activo nuevamente",
            paragraphs: [`Hola${name}, confirmamos tu pago${input.amountUsd === undefined ? "" : ` por <strong>${money(input.amountUsd)}</strong>`}.`, "La suspensión por cobranza fue retirada y tu servicio volvió a estar activo."],
        },
    }[input.templateCode];

    return {
        subject: copy.subject,
        html: renderSimpliaEmail({
            templateId: input.templateCode,
            audience: "customer",
            preheader: copy.paragraphs.map((paragraph) => paragraph.replace(/<[^>]+>/g, "")).join(" "),
            eyebrow: "FACTURACIÓN",
            senderRole: "billing",
            brandMode: "billing",
            title: copy.title,
            paragraphsHtml: copy.paragraphs.filter(Boolean),
            ...(input.appBaseUrl
                ? { cta: { label: "Ir a Facturación", url: `${input.appBaseUrl.replace(/\/$/, "")}/ajustes/facturacion` } }
                : {}),
            supportEmail: "facturacion@simplialeads.com",
        }),
    };
};

// COB-14: se envía cuando close_due_billing_periods()/generate_pending_invoices
// generan el comprobante de cobro de un período — ANTES del pago, para que el
// cliente vea el monto a pagar con anticipación (como el "Amount due" del
// modelo OpenAI en el que se basa este documento). No reemplaza COB-04 (que
// avisa que "está lista para pagar" con el mismo tono de cobranza); este es
// el aviso de que el documento fiscal ya existe y se puede descargar.
export const renderInvoiceAvailableEmail = (input: {
    organizationName?: string;
    invoiceNumber: string;
    amountDueUsd: number;
    dueDate?: string | null;
    appBaseUrl?: string;
}): BillingEmailRenderResult => {
    const name = input.organizationName ? ` <strong>${escapeHtml(input.organizationName)}</strong>` : "";
    const dueDateLabel = input.dueDate ? date(input.dueDate) : null;
    return {
        subject: `Comprobante de cobro ${input.invoiceNumber} disponible`,
        html: renderSimpliaEmail({
            templateId: "COB-14",
            audience: "customer",
            preheader: `Tu comprobante ${input.invoiceNumber} ya está disponible.`,
            eyebrow: "DOCUMENTO DE COBRO",
            senderRole: "billing",
            brandMode: "billing",
            title: "Comprobante de cobro disponible",
            paragraphsHtml: [
                `Hola${name}, generamos el comprobante <strong>${escapeHtml(input.invoiceNumber)}</strong> por <strong>${money(input.amountDueUsd)}</strong>${dueDateLabel ? ` con vencimiento el <strong>${dueDateLabel}</strong>` : ""}.`,
                "Puedes revisarlo y descargarlo en cualquier momento desde Facturación.",
            ],
            ...(input.appBaseUrl
                ? { cta: { label: "Ver comprobante", url: `${input.appBaseUrl.replace(/\/$/, "")}/ajustes/facturacion` } }
                : {}),
            supportEmail: "facturacion@simplialeads.com",
        }),
    };
};

// COB-15: segunda cuota del onboarding («entrega de MVP»), cobrada desde /admin. Un solo correo para el aviso
// de emisión y para los recordatorios de mora (días 1, 3 y 5): la variante sale de `overdueDays`.
export const renderOneTimeChargeEmail = (input: {
    organizationName?: string;
    totalUsd: unknown;
    dueAt?: unknown;
    overdueDays?: number;
    appBaseUrl?: string;
}): BillingEmailRenderResult => {
    const name = input.organizationName ? ` <strong>${escapeHtml(input.organizationName)}</strong>` : "";
    const amount = money(input.totalUsd);
    const dueLabel = input.dueAt ? date(input.dueAt) : "";
    const overdueDays = Math.max(0, Math.floor(Number(input.overdueDays) || 0));
    const overdue = overdueDays > 0;
    const paragraphs = overdue
        ? [
            `Hola${name}, la segunda cuota de tu onboarding por <strong>${amount}</strong> venció${dueLabel ? ` el <strong>${dueLabel}</strong>` : ""} y todavía no la hemos recibido.`,
            "Puedes pagarla con tarjeta o por transferencia desde Facturación. Si ya la pagaste, sube tu comprobante allí mismo y la revisamos.",
            "Si no se regulariza, tu servicio puede suspenderse a los 8 días del vencimiento.",
        ]
        : [
            `Hola${name}, llegó el momento de la segunda cuota de tu onboarding, que se cobra con la entrega de tu MVP: <strong>${amount}</strong>.`,
            `${dueLabel ? `Tienes hasta el <strong>${dueLabel}</strong> (7 días) para pagarla. ` : ""}Puedes hacerlo con tarjeta o por transferencia, desde Facturación.`,
            "Si pagas por transferencia, sube tu comprobante allí mismo y lo revisamos.",
        ];
    return {
        subject: overdue ? "Tu segunda cuota del onboarding está vencida" : "Segunda cuota de tu onboarding, por entrega de MVP",
        html: renderSimpliaEmail({
            templateId: "COB-15",
            audience: "customer",
            preheader: paragraphs[0].replace(/<[^>]+>/g, ""),
            eyebrow: "FACTURACIÓN",
            senderRole: "billing",
            brandMode: "billing",
            title: overdue ? "Segunda cuota vencida" : "Segunda cuota de tu onboarding",
            paragraphsHtml: paragraphs,
            ...(input.appBaseUrl
                ? { cta: { label: "Pagar en Facturación", url: `${input.appBaseUrl.replace(/\/$/, "")}/ajustes/facturacion` } }
                : {}),
            supportEmail: "facturacion@simplialeads.com",
        }),
    };
};

// Comprobante del PAGO INICIAL (checkout, antes de que exista la cuenta): mismo copy/estilo que
// COB-14, pero el cliente todavía no puede loguearse, así que el CTA no puede apuntar al portal
// (/ajustes/facturacion) como en renderInvoiceAvailableEmail — apunta directo al PDF (signed URL
// de vida más larga que los 10 min estándar, ver ensureInvoicePdf). Enviado SEPARADO del correo
// "Pago aprobado, crea tu cuenta" (PAY-INITIAL-APPROVED) — decisión de producto del 2026-08-19.
export const renderInitialPaymentReceiptEmail = (input: {
    organizationName?: string;
    invoiceNumber: string;
    totalUsd: number;
    pdfUrl: string;
}): BillingEmailRenderResult => {
    const name = input.organizationName ? ` <strong>${escapeHtml(input.organizationName)}</strong>` : "";
    return {
        subject: `Comprobante de cobro ${input.invoiceNumber} disponible`,
        html: renderSimpliaEmail({
            templateId: "PAY-INITIAL-RECEIPT",
            audience: "customer",
            preheader: `Tu comprobante ${input.invoiceNumber} ya está disponible.`,
            eyebrow: "DOCUMENTO DE COBRO",
            senderRole: "billing",
            brandMode: "billing",
            title: "Comprobante de cobro disponible",
            paragraphsHtml: [
                `Hola${name}, este es el comprobante de tu pago inicial <strong>${escapeHtml(input.invoiceNumber)}</strong> por <strong>${money(input.totalUsd)}</strong>.`,
                "Puedes descargarlo desde el botón de abajo. Una vez que crees tu cuenta administrativa, también quedará disponible en Facturación.",
            ],
            cta: { label: "Descargar comprobante", url: input.pdfUrl },
            supportEmail: "facturacion@simplialeads.com",
        }),
    };
};
