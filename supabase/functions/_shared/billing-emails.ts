import { renderSimpliaEmail } from "./ses-email.ts";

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

const templateCopy = (templateCode: string, amount: string, dueDate: string) => {
    switch (templateCode) {
        case "COB-01":
            return {
                subject: "Tu próxima mensualidad: valor estimado",
                title: "Revisa el valor estimado de tu próxima mensualidad",
                lead: `Tu próximo período vence el <strong>${dueDate}</strong>. El valor estimado a la fecha es <strong>${amount}</strong>.`,
                note: "Este valor es estimado y puede variar con el uso hasta el cierre del período.",
            };
        case "COB-02":
            return {
                subject: "Tu renovación es en 3 días",
                title: "Tu renovación se acerca",
                lead: `Faltan 3 días para tu renovación. El valor estimado a la fecha es <strong>${amount}</strong>.`,
                note: "El monto definitivo se confirmará al cerrar el período.",
            };
        case "COB-03":
            return {
                subject: "Tu mensualidad vence mañana",
                title: "Prepara el pago de tu mensualidad",
                lead: `Tu mensualidad vence mañana. El valor estimado a la fecha es <strong>${amount}</strong>.`,
                note: "Puedes preparar la transferencia; mañana recibirás el monto definitivo.",
            };
        case "COB-04":
            return {
                subject: "Tu mensualidad está lista para pagar",
                title: "Realiza el pago de tu mensualidad",
                lead: `Tu período cerró y el monto definitivo pendiente es <strong>${amount}</strong>.`,
                note: "Puedes cargar el comprobante en Facturación o responder este correo adjuntándolo.",
            };
        case "COB-05":
            return {
                subject: "Tu pago lleva 1 día pendiente",
                title: "Regulariza tu mensualidad",
                lead: `Tu mensualidad lleva 1 día pendiente. El saldo total es <strong>${amount}</strong>.`,
                note: "Si ya transferiste, carga o responde con el comprobante para pausar la cobranza mientras lo revisamos.",
            };
        case "COB-06":
            return {
                subject: "Tu pago lleva 3 días pendiente",
                title: "Necesitamos regularizar tu mensualidad",
                lead: `Tu mensualidad lleva 3 días pendiente. El saldo total es <strong>${amount}</strong>.`,
                note: "Tu servicio continúa activo durante esta etapa de gracia.",
            };
        case "COB-07":
            return {
                subject: "Acción requerida: evita la suspensión",
                title: "Evita la suspensión temporal",
                lead: `Tu mensualidad lleva 5 días pendiente. El saldo total es <strong>${amount}</strong>.`,
                note: "Si el pago no se confirma, el servicio se suspenderá temporalmente en D+8.",
            };
        case "COB-08":
            return {
                subject: "Servicio suspendido por pago pendiente",
                title: "Suscripción suspendida",
                lead: `Tu servicio fue pausado por un saldo pendiente de <strong>${amount}</strong>.`,
                note: "Facturación y Ayuda siguen disponibles. Reactivaremos el servicio al aprobar o confirmar el pago.",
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

export const renderBillingDunningEmail = ({
    templateCode,
    organizationName,
    cycleDueAt,
    payload,
    bankAccount,
    appBaseUrl = "",
}: BillingEmailRenderInput): BillingEmailRenderResult => {
    const estimated = Boolean(payload.is_estimate);
    const amountValue = estimated ? payload.estimated_amount_usd : payload.outstanding_total_usd;
    const copy = templateCopy(templateCode, money(amountValue), date(cycleDueAt));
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
                    ? `Puedes transferir a:${bankBlock(bankAccount)}`
                    : "Consulta los datos vigentes de transferencia en Facturación.",
                escapeHtml(copy.note),
            ].filter(Boolean),
            ...(appBaseUrl
                ? { cta: { label: "Ir a Facturación", url: `${appBaseUrl.replace(/\/$/, "")}/ajustes/facturacion` } }
                : {}),
            footnote: "También puedes responder este correo con el comprobante en PNG, JPG o PDF.",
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

export const renderBillingTransactionalEmail = (input: {
    templateCode: "COB-09" | "COB-10" | "COB-11" | "COB-12" | "COB-13";
    organizationName?: string;
    amountUsd?: unknown;
    visibleComment?: string;
    /** El pago es de la segunda cuota del onboarding, no de una mensualidad: cambia el «período» por «cuota». */
    oneTimeCharge?: boolean;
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
        "COB-10": {
            subject: "Necesitamos información de tu comprobante",
            title: "Información adicional requerida",
            paragraphs: [`Hola${name}, necesitamos información adicional para validar tu pago.`, comment, "Tienes 48 horas para responder o cargar un nuevo archivo."],
        },
        "COB-11": {
            subject: "No pudimos validar tu comprobante",
            title: "Comprobante rechazado",
            paragraphs: [`Hola${name}, no pudimos confirmar el comprobante enviado.`, comment, "Tienes 24 horas para corregirlo antes de retomar la etapa de cobranza correspondiente."],
        },
        "COB-12": {
            subject: "Tu pago fue confirmado",
            title: "Pago confirmado",
            paragraphs: [`Hola${name}, confirmamos tu pago${input.amountUsd === undefined ? "" : ` por <strong>${money(input.amountUsd)}</strong>`}.`, input.oneTimeCharge ? "No quedan acciones pendientes para esta cuota." : "No quedan acciones pendientes para este período."],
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
