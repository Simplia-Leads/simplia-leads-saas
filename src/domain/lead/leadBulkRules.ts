// Reglas de «Importar leads» y «Venta manual» (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5, fase 7).
// Copia EXACTA en supabase/functions/_shared/lead-bulk-rules.ts (leadBulkRules.test.mjs las compara, sin
// excepciones: este archivo no importa nada). Cambia las dos juntas.
//
// Todo aquí es puro y sin red. El navegador lo usa para validar cada fila antes de enviarla y el servidor
// (`lead-workflow-api`) lo vuelve a usar, porque nunca confía en lo que manda el cliente: lo mismo vale cuando la
// carga la pide un asesor y la ejecuta un administrador después, con la carga que quedó guardada.
//
// Lo que NO vive aquí: la normalización de teléfonos (`normalizePhoneE164`, que tiene su propia copia) llega como
// función, y la lectura de Excel es del navegador.

/** Tope de filas por solicitud. Un archivo más grande se parte en varias; cada una es una aprobación. */
export const LEAD_BULK_MAX_ROWS_PER_REQUEST = 100;
/** Tope de filas de un archivo (el navegador lo parte en solicitudes de `LEAD_BULK_MAX_ROWS_PER_REQUEST`). */
export const LEAD_BULK_MAX_ROWS_PER_FILE = 500;

// --- Texto ---------------------------------------------------------------------------------------------

const text = (value: unknown): string => String(value ?? "").trim();

/** Minúsculas, sin tildes y con espacios simples: así se comparan nombres escritos a mano. */
export const foldBulkText = (value: unknown): string =>
    text(value)
        .toLowerCase()
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/\s+/g, " ");

// --- Canales de «Importar leads» ------------------------------------------------------------------------

/** Los canales que se pueden elegir al importar (decisión del dueño: un desplegable, nunca texto libre). */
export const IMPORT_CHANNELS = [
    { value: "instagram", label: "Instagram" },
    { value: "facebook", label: "Facebook" },
    { value: "whatsapp", label: "WhatsApp" },
    { value: "telegram", label: "Telegram" },
    { value: "website", label: "Sitio web" },
    { value: "tiktok", label: "TikTok" },
] as const;

export type ImportChannel = typeof IMPORT_CHANNELS[number]["value"];

export const importChannelLabel = (channel: ImportChannel): string =>
    IMPORT_CHANNELS.find((option) => option.value === channel)?.label ?? channel;

/** Acepta el valor («website»), la etiqueta («Sitio web») o la etiqueta sin tildes ni mayúsculas. */
export const parseImportChannel = (raw: unknown): ImportChannel | null => {
    const wanted = foldBulkText(raw);
    if (!wanted) return null;
    const found = IMPORT_CHANNELS.find((option) => option.value === wanted || foldBulkText(option.label) === wanted);
    return found ? found.value : null;
};

// --- Lugar donde se concretó una venta manual -----------------------------------------------------------

/** Igual a `META_CAPI_SALE_ORIGIN_OPTIONS`: lo que Meta recibe como origen del evento (lo vigila la prueba). */
export const SALE_ORIGINS = ["chat", "phone_call", "physical_store", "website"] as const;
export type SaleOrigin = typeof SALE_ORIGINS[number];

export const isSaleOrigin = (value: unknown): value is SaleOrigin =>
    typeof value === "string" && (SALE_ORIGINS as readonly string[]).includes(value);

// --- Fechas, montos y correos --------------------------------------------------------------------------

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const isBulkIsoDate = (value: unknown): value is string => {
    if (typeof value !== "string" || !DATE.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

/** Un monto de venta: número finito, mayor que cero y razonable. Devuelve `null` si no sirve. */
export const parseBulkAmount = (value: unknown): number | null => {
    const amount = typeof value === "number" ? value : NaN;
    return Number.isFinite(amount) && amount > 0 && amount < 1e12 ? Math.round(amount * 100) / 100 : null;
};

/** Un correo razonable: una arroba, algo antes, un dominio con punto y sin espacios. */
export const isPlausibleEmail = (value: unknown): boolean => {
    const email = text(value);
    return email.length <= 254 && /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email);
};

// --- Responsable ---------------------------------------------------------------------------------------

export interface BulkMember {
    userId: string;
    displayName: string | null;
    email: string | null;
    groupName?: string | null;
}

export type ResponsibleResolution =
    | { ok: true; userId: string }
    | { ok: false; reason: "empty" | "unknown" | "ambiguous" };

const memberLabels = (member: BulkMember): string[] => {
    const name = text(member.displayName);
    const email = text(member.email);
    const group = text(member.groupName);
    const full = [group, name, email].filter(Boolean);
    // El grupo solo («Operador 1») es como la app nombra a cada persona (decisión del dueño, 2026-12-23): una sola
    // persona activa por grupo, así que no es ambiguo.
    return [member.userId, group, name, email, [...new Set(full)].join(" · "), [...new Set([group, name].filter(Boolean))].join(" · ")]
        .map(foldBulkText)
        .filter(Boolean);
};

/**
 * Quién es el responsable que se escribió en una celda de Excel. Acepta el grupo («Operador 1», como lo muestra la
 * app), el nombre, el correo o «grupo · nombre · correo». Un nombre que comparten dos personas es ambiguo: hay que escribir el
 * correo. Alguien que no está en el equipo no se crea desde aquí: primero se invita (decisión del dueño).
 */
export const resolveResponsible = (raw: unknown, members: readonly BulkMember[]): ResponsibleResolution => {
    const wanted = foldBulkText(raw);
    if (!wanted) return { ok: false, reason: "empty" };
    const found = members.filter((member) => memberLabels(member).includes(wanted));
    if (found.length === 1) return { ok: true, userId: found[0].userId };
    return { ok: false, reason: found.length === 0 ? "unknown" : "ambiguous" };
};

export const RESPONSIBLE_PROBLEM: Record<"empty" | "unknown" | "ambiguous", string> = {
    empty: "Falta el responsable o asesor.",
    unknown: "Ese responsable no existe en el equipo: primero invítalo al equipo y vuelve a subir esta fila.",
    ambiguous: "Hay dos personas con ese nombre: escribe el correo del responsable.",
};

// --- Ids sintéticos ------------------------------------------------------------------------------------

const hashSeed = (seed: string): number => {
    let hash = 2166136261;
    for (let index = 0; index < seed.length; index += 1) {
        hash ^= seed.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
};

/**
 * Una venta manual o un lead importado no tienen conversación en Chatwoot: su id es NEGATIVO y sale de su
 * identidad, así que repetir la carga cae sobre la misma fila (idempotente).
 */
export const deterministicNegativeId = (seed: string): number => -(1000000000 + (hashSeed(seed) % 1000000000));

// --- Venta manual --------------------------------------------------------------------------------------

/** Una venta manual lista para guardar (el monto ya es número y el responsable ya es una persona). */
export interface ManualSaleRowInput {
    fullName: string;
    cedula?: string;
    phone?: string;
    amount: number;
    /** AAAA-MM-DD: la fecha en que se registró el monto. */
    saleDate: string;
    saleOrigin: SaleOrigin;
    agency?: string;
    responsibleUserId: string;
}

/** Lo que se pregunta del equipo al validar: solo quién está activo. */
export interface BulkTeamContext {
    activeMemberIds: ReadonlySet<string>;
}

/** Errores de una venta manual, en español y listos para mostrar. Vacío = la fila sirve. */
export const validateManualSaleInput = (row: Partial<ManualSaleRowInput>, team: BulkTeamContext): string[] => {
    const errors: string[] = [];
    if (text(row.fullName).length < 3) errors.push("El nombre completo es obligatorio y debe tener al menos 3 letras.");
    if (parseBulkAmount(row.amount) === null) errors.push("El monto de la operación es obligatorio y debe ser un número mayor a 0.");
    if (!isBulkIsoDate(row.saleDate)) errors.push("La fecha en que se registró el monto es obligatoria (AAAA-MM-DD).");
    if (!text(row.saleOrigin)) errors.push("Indica dónde se concretó la venta (chat, llamada, local o página web).");
    else if (!isSaleOrigin(row.saleOrigin)) errors.push(`"${text(row.saleOrigin)}" no es un origen de venta válido (chat, phone_call, physical_store o website).`);
    const responsible = text(row.responsibleUserId);
    if (!responsible) errors.push(RESPONSIBLE_PROBLEM.empty);
    else if (!team.activeMemberIds.has(responsible)) errors.push(RESPONSIBLE_PROBLEM.unknown);
    return errors;
};

const SOURCE_SYSTEM_MANUAL = "dashboard_manual";

/**
 * La identidad de una venta manual: la cédula, si no el teléfono, si no el nombre con la fecha. Es la misma regla
 * de siempre (`ManualSaleRepository`): una venta repetida cae sobre el mismo contacto y la misma conversación.
 */
export const manualSaleIdentity = (row: Pick<ManualSaleRowInput, "fullName" | "cedula" | "phone" | "saleDate">) => {
    const name = text(row.fullName);
    const cedula = text(row.cedula);
    const phone = text(row.phone);
    const token = cedula || phone || `${name}:${row.saleDate}`;
    const identityKey = `${SOURCE_SYSTEM_MANUAL}:${token}`;
    const externalLeadId = cedula ? `cedula:${cedula}` : phone ? `phone:${phone}` : `manual:${name}:${row.saleDate}`;
    return {
        identityKey,
        externalLeadId,
        conversationId: deterministicNegativeId(`manual_sale:conversation:${identityKey}`),
        contactId: deterministicNegativeId(`manual_sale:contact:${identityKey}`),
    };
};

// --- Importar leads ------------------------------------------------------------------------------------

/** Un lead a importar tal como lo escribe una persona (el teléfono todavía sin normalizar). */
export interface ImportLeadRowInput {
    fullName: string;
    channel: ImportChannel;
    cedula?: string;
    phone?: string;
    email?: string;
    /** Contexto: en qué estaba la conversación. Solo se lee, no se interpreta. */
    summary?: string;
    responsibleUserId: string;
    /** AAAA-MM-DD: la última vez que el lead escribió. La fecha de ingreso la pone el sistema. */
    lastInteraction: string;
    /**
     * Carga masiva «por producto» (2026-12-29): el producto con el que se repartió. El lead NUEVO queda con él
     * (`producto` y la asignación); a uno que ya existía no se le cambia el suyo.
     */
    product?: string;
}

export const IMPORT_SUMMARY_MAX = 1500;

export interface ImportLeadContext extends BulkTeamContext {
    /** E.164 o `null` si el número no se puede leer (es `normalizePhoneE164` con el código de país ya resuelto). */
    normalizePhone: (raw: string) => string | null;
}

export interface NormalizedImportLead {
    fullName: string;
    channel: ImportChannel;
    channelLabel: string;
    cedula: string;
    phoneE164: string | null;
    email: string | null;
    summary: string;
    responsibleUserId: string;
    lastInteraction: string;
    product: string;
}

export type ImportLeadValidation =
    | { ok: true; lead: NormalizedImportLead }
    | { ok: false; errors: string[] };

/**
 * Un lead importado exige nombre, canal, asesor, última interacción y teléfono o correo (sin ninguno de los dos
 * se descarta y se dice por qué). Un teléfono escrito pero ilegible también descarta la fila: mejor corregirlo
 * que cruzarlo mal con otro lead.
 */
export const validateImportLeadInput = (row: Partial<ImportLeadRowInput>, context: ImportLeadContext): ImportLeadValidation => {
    const errors: string[] = [];
    const fullName = text(row.fullName);
    if (fullName.length < 2) errors.push("El nombre del lead es obligatorio.");
    const channel = parseImportChannel(row.channel);
    if (!channel) errors.push("Elige el canal: Instagram, Facebook, WhatsApp, Telegram, Sitio web o TikTok.");
    const responsible = text(row.responsibleUserId);
    if (!responsible) errors.push(RESPONSIBLE_PROBLEM.empty);
    else if (!context.activeMemberIds.has(responsible)) errors.push(RESPONSIBLE_PROBLEM.unknown);
    if (!isBulkIsoDate(row.lastInteraction)) errors.push("La última interacción es obligatoria (AAAA-MM-DD).");

    const rawPhone = text(row.phone);
    const rawEmail = text(row.email);
    let phoneE164: string | null = null;
    if (rawPhone) {
        phoneE164 = context.normalizePhone(rawPhone);
        if (!phoneE164) errors.push("El teléfono no se pudo leer: escríbelo completo, con el código de país si es de otro país.");
    }
    let email: string | null = null;
    if (rawEmail) {
        if (isPlausibleEmail(rawEmail)) email = rawEmail.toLowerCase();
        else errors.push("El correo no es válido.");
    }
    if (!rawPhone && !rawEmail) {
        errors.push("Falta el teléfono o el correo: sin uno de los dos no hay cómo reconocer a este lead, así que se descarta.");
    }
    if (text(row.summary).length > IMPORT_SUMMARY_MAX) errors.push(`El resumen no puede pasar de ${IMPORT_SUMMARY_MAX} caracteres.`);
    if (errors.length > 0 || !channel) return { ok: false, errors };
    return {
        ok: true,
        lead: {
            fullName,
            channel,
            channelLabel: importChannelLabel(channel),
            cedula: text(row.cedula),
            phoneE164,
            email,
            summary: text(row.summary),
            responsibleUserId: responsible,
            lastInteraction: text(row.lastInteraction),
            product: text(row.product).slice(0, 200),
        },
    };
};

export const SOURCE_SYSTEM_IMPORT = "lead_import";

/**
 * La marca que deja la unión de una importación con su conversación real (`_shared/lead-import-merge.ts`), con el valor
 * `SOURCE_SYSTEM_IMPORT`: así la app la reconoce como importada aunque el Excel no trajera resumen (Codex, PR #188).
 */
export const IMPORT_ORIGIN_ATTRIBUTE = "origen_importacion";

/** La identidad de un lead importado: el teléfono normalizado y, sin teléfono, el correo. */
export const importLeadIdentity = (lead: Pick<NormalizedImportLead, "phoneE164" | "email">) => {
    const token = lead.phoneE164 ? `phone:${lead.phoneE164}` : `email:${lead.email ?? ""}`;
    const identityKey = `${SOURCE_SYSTEM_IMPORT}:${token}`;
    return {
        identityKey,
        externalLeadId: token,
        conversationId: deterministicNegativeId(`lead_import:conversation:${identityKey}`),
        contactId: deterministicNegativeId(`lead_import:contact:${identityKey}`),
    };
};

/** Un lead que ya existe y con el que se cruza una fila (`cw.conversations_current_v2`). */
export interface ExistingLeadCandidate {
    conversationId: number;
    contactId: number | null;
    phone: string | null;
    email: string | null;
}

export interface LeadMatch {
    candidate: ExistingLeadCandidate;
    by: "phone" | "email";
}

/**
 * Con quién se cruza una fila: PRIMERO por teléfono y, solo si no hay, por correo (decisión del dueño). Con varios
 * candidatos del mismo teléfono gana el más reciente: el de id más alto es el de una conversación real posterior,
 * y entre ids negativos el más cercano a cero; en todo caso el resultado no depende del orden en que llegaron.
 */
export const matchExistingLead = (
    lead: Pick<NormalizedImportLead, "phoneE164" | "email">,
    candidates: readonly ExistingLeadCandidate[],
    normalizeStoredPhone: (raw: string) => string | null,
): LeadMatch | null => {
    const newest = (list: ExistingLeadCandidate[]) =>
        [...list].sort((a, b) => b.conversationId - a.conversationId)[0] ?? null;
    if (lead.phoneE164) {
        const byPhone = newest(candidates.filter((candidate) => {
            const stored = text(candidate.phone);
            return stored !== "" && normalizeStoredPhone(stored) === lead.phoneE164;
        }));
        if (byPhone) return { candidate: byPhone, by: "phone" };
    }
    if (lead.email) {
        const byEmail = newest(candidates.filter((candidate) => text(candidate.email).toLowerCase() === lead.email));
        if (byEmail) return { candidate: byEmail, by: "email" };
    }
    return null;
};

// --- Resultado por fila --------------------------------------------------------------------------------

export type BulkRowStatus =
    /** Se guardó una fila nueva. */
    | "created"
    /** Ya existía (la misma venta, o un lead de una importación anterior): se actualizó, sin duplicar. */
    | "updated"
    /** Un lead que ya existía pasó a Leads por atender del asesor elegido. */
    | "moved"
    /** No se tocó: ya estaba donde tenía que estar (o está en Citas Agendadas). */
    | "skipped"
    /** La fila no sirve (dato obligatorio, responsable que ya no está, etc.). No se reintenta. */
    | "invalid"
    /** Falló algo técnico. Se puede reintentar: repetir no duplica. */
    | "error";

export interface BulkRowOutcome {
    /** Posición de la fila en lo que se envió (desde 0). */
    index: number;
    status: BulkRowStatus;
    reason?: string;
    conversationId?: number;
}

export interface BulkSummary {
    created: number;
    updated: number;
    moved: number;
    skipped: number;
    invalid: number;
    error: number;
}

export const summarizeBulkOutcomes = (outcomes: readonly BulkRowOutcome[]): BulkSummary => {
    const summary: BulkSummary = { created: 0, updated: 0, moved: 0, skipped: 0, invalid: 0, error: 0 };
    for (const outcome of outcomes) summary[outcome.status] += 1;
    return summary;
};

/** Qué dice el resumen de una carga, en una frase. */
export const describeBulkSummary = (summary: BulkSummary, noun: { one: string; many: string }): string => {
    const parts: string[] = [];
    const add = (count: number, singular: string, plural: string) => {
        if (count > 0) parts.push(`${count} ${count === 1 ? singular : plural}`);
    };
    add(summary.created, "nueva", "nuevas");
    add(summary.updated, "actualizada", "actualizadas");
    add(summary.moved, "pasó a Leads por atender", "pasaron a Leads por atender");
    add(summary.skipped, "sin cambios", "sin cambios");
    add(summary.invalid, "descartada", "descartadas");
    add(summary.error, "con error", "con error");
    const total = summary.created + summary.updated + summary.moved + summary.skipped + summary.invalid + summary.error;
    return `${total} ${total === 1 ? noun.one : noun.many}: ${parts.join(", ") || "nada que guardar"}.`;
};
