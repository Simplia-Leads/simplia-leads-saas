/**
 * El evento «venta» a Meta desde el servidor, en el momento en que la venta queda guardada (2026-12-24,
 * docs/integraciones/META_ADS_Y_CAPI.md §«La venta sale del servidor»).
 *
 * Por qué aquí y no en la pantalla: el navegador solo mandaba el evento cuando la persona registraba la venta ella
 * misma. Una venta que pasaba por Aprobaciones (la aprueba otro, en otra pestaña) y las ventas manuales por Excel
 * nunca llegaban a Meta, y si la pestaña se cerraba a tiempo tampoco la venta directa. Además el navegador leía la
 * fecha de la venta de la fila de la conversación, que en ese instante todavía tenía la de la venta ANTERIOR (la
 * columna la escribe después el webhook de Chatwoot), y el `event_id` salía con otro día.
 *
 * Lo llaman `lead-workflow-api` (venta directa, venta aprobada, venta manual individual y por lote, directa o
 * aprobada). El barrido (`meta-capi-sweeper`) sigue siendo la red de seguridad: comparte el `event_id` determinista y
 * lee las mismas columnas de estado, así que nunca manda dos veces la misma venta.
 *
 * Reglas:
 *   - Nunca lanza ni deshace la venta: todo error queda en `cw.meta_capi_events` y en la fila de la conversación.
 *   - Meta NO deduplica los eventos de mensajería, así que la deduplicación es nuestra: un `event_id` que ya salió
 *     con éxito no se vuelve a mandar.
 *   - Un lote va en una sola llamada por conjunto de datos (hasta `META_EVENTS_PER_REQUEST`). Meta rechaza la llamada
 *     entera si un evento es inválido: entonces se reintenta cada evento por separado, para que uno malo no tumbe
 *     a los demás.
 *   - Solo un RECHAZO CONFIRMADO (`MetaCapiError`: Meta contestó con un error) se reintenta, aquí uno por uno y luego
 *     en el barrido (`error_meta`). Una falla sin respuesta clara (se cortó la red, la respuesta no se pudo leer o
 *     llegó sin contar eventos) puede haber entrado igual: queda `error_internal`, que el barrido no reencola, y no se
 *     reenvía sola, porque contaría dos veces la venta (revisión de Codex en el PR #145).
 *   - Dos ventas de la misma conversación con fechas distintas son dos eventos (el `event_id` lleva la fecha). La fila
 *     de la conversación guarda un solo estado: el de la última venta de la tanda, que es la que tiene la fila.
 *   - El único que habla con Meta sigue siendo `meta-capi-transport.ts` (`stagingEmailGuard.test.mjs`).
 */
import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "./database.types.ts";
import { toJson } from "./db-typing.ts";
import { resolveStagingMetaTestEventCode } from "./environment.ts";
import { metaCapiErrorDetail } from "./meta-capi-errors.ts";
import { buildCapiPayload, cleanText, normalizeChannel, type MetaCapiBuildResult } from "./meta-capi-payload.ts";
import { isTooOldMetaError, normalizeAccessToken, sendPayloadToMeta } from "./meta-capi-transport.ts";
import { getMetaAccessToken } from "./meta-secrets.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type UnknownRecord = Record<string, unknown>;
type ConversationUpdate = Database["cw"]["Tables"]["conversations_current_v2"]["Update"];

/** Meta acepta hasta 1.000 eventos por llamada; 500 deja margen de tamaño del cuerpo. */
export const META_EVENTS_PER_REQUEST = 500;
/** Cuántas filas se marcan a la vez (mismo criterio que el ejecutor de cargas: no saturar PostgREST). */
const MARK_CONCURRENCY = 5;
/** Lecturas por `in (...)`: una URL de PostgREST con cientos de ids se corta. */
const READ_CHUNK = 100;

export interface SaleEventInput {
    /** Id de la conversación en Chatwoot, o el negativo determinista de una venta manual. */
    conversationId: string | number;
    /** El monto de ESTA venta. Sin él se usa el de la fila (`monto_operacion`). */
    amount?: number | null;
    /** La fecha de ESTA venta (AAAA-MM-DD). Sin ella, la de la fila: puede ser la de una venta anterior. */
    saleDate?: string | null;
    /** Dónde se cerró una venta manual (chat, phone_call, physical_store, website). */
    saleOrigin?: string | null;
    /** Datos del cliente que trae la venta (una fila de Excel); mandan sobre los de la fila. */
    lead?: { fullName?: string | null; phone?: string | null; email?: string | null };
}

export interface SaleEventsSummary {
    /** No nulo si el negocio no manda ventas a Meta: sin Meta CAPI, apagado, en prueba gratuita o sin token. */
    inactiveReason: string | null;
    sent: number;
    alreadySent: number;
    skipped: number;
    failed: number;
    /** El primer motivo legible de lo omitido o fallido, para el aviso de la pantalla. */
    reason: string | null;
}

/** Lo que recibe la pantalla: un resumen sin datos del cliente. */
export type MetaSaleOutcome = {
    status: "sent" | "already_sent" | "skipped" | "failed" | "inactive";
    sent: number;
    failed: number;
    skipped: number;
    reason: string | null;
};

const emptySummary = (): SaleEventsSummary => ({ inactiveReason: null, sent: 0, alreadySent: 0, skipped: 0, failed: 0, reason: null });

/** Resume para la pantalla. Un fallo manda sobre lo enviado: es lo que la persona tiene que saber. */
export const metaSaleOutcome = (summary: SaleEventsSummary): MetaSaleOutcome => {
    const counts = { sent: summary.sent, failed: summary.failed, skipped: summary.skipped };
    if (summary.inactiveReason) return { status: "inactive", ...counts, reason: summary.inactiveReason };
    if (summary.failed > 0) return { status: "failed", ...counts, reason: summary.reason };
    if (summary.sent > 0) return { status: "sent", ...counts, reason: null };
    if (summary.alreadySent > 0 && summary.skipped === 0) return { status: "already_sent", ...counts, reason: null };
    return { status: "skipped", ...counts, reason: summary.reason };
};

const STATUS_BY_SKIP_CODE: Record<string, string> = {
    too_old: "skipped_too_old",
    no_match_data: "skipped_no_match",
    no_conversation: "skipped_no_match",
    no_value: "skipped_no_value",
};

const errorText = (error: unknown): string => error instanceof Error ? error.message : String(error ?? "");

export const chunk = <T>(items: readonly T[], size: number): T[][] => {
    const out: T[][] = [];
    for (let index = 0; index < items.length; index += size) out.push(items.slice(index, index + size));
    return out;
};

const mapWithLimit = async <T>(items: readonly T[], limit: number, work: (item: T) => Promise<void>) => {
    let next = 0;
    const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (next < items.length) {
            const item = items[next];
            next += 1;
            await work(item);
        }
    });
    await Promise.all(runners);
};

/** Agrupa los eventos por conjunto de datos de destino ("" = el principal de la configuración). */
export const groupByDataset = <T extends { datasetId: string }>(items: readonly T[]): Map<string, T[]> => {
    const groups = new Map<string, T[]>();
    for (const item of items) {
        const key = cleanText(item.datasetId);
        groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    return groups;
};

/** Las ventas sin id de conversación válido no tienen `event_id` estable: no se mandan (y no se inventa uno). */
export const usableSales = (sales: readonly SaleEventInput[]): SaleEventInput[] => {
    const seen = new Set<string>();
    const out: SaleEventInput[] = [];
    for (const sale of sales) {
        const id = cleanText(sale.conversationId);
        // El `event_id` de una venta es conversación + fecha: la misma persona en dos fechas son dos ventas.
        const key = `${id}|${cleanText(sale.saleDate)}`;
        if (!/^-?\d+$/.test(id) || id === "0" || seen.has(key)) continue;
        seen.add(key);
        out.push({ ...sale, conversationId: id });
    }
    return out;
};

const toPublicConfig = (config: UnknownRecord) => ({
    eventName: cleanText(config.event_name),
    source: cleanText(config.source) || "chatwoot",
    systemName: cleanText(config.system_name) || "Simplia Leads",
    appointmentStatus: cleanText(config.appointment_status) || "scheduled",
    actionSource: cleanText(config.action_source) || "website",
    defaultChannel: cleanText(config.default_channel) || "whatsapp",
    eventSourceUrl: cleanText(config.event_source_url),
    whatsappBusinessAccountId: cleanText(config.whatsapp_business_account_id),
    pageId: cleanText(config.page_id),
    messagingDatasetId: cleanText(config.messaging_dataset_id),
    messengerDatasetId: cleanText(config.messenger_dataset_id),
    instagramAccountId: cleanText(config.instagram_account_id),
    instagramDatasetId: cleanText(config.instagram_dataset_id),
    originSystem: "crm_saas",
});

const CONVERSATION_COLUMNS = [
    "chatwoot_conversation_id",
    "external_lead_id",
    "nombre_completo",
    "celular",
    "correo",
    "ciudad",
    "canal",
    "channel_type",
    "contact_source_id",
    "sale_origin",
    "monto_operacion",
    "fecha_monto_operacion",
    "fecha_visita",
    "hora_visita",
    "meta_capi_attempts",
].join(",");

type ActiveContext = { config: UnknownRecord; accessToken: string; accountId: number };

/** ¿Este negocio manda eventos de venta? Las mismas reglas que el envío de la pantalla y que el bot. */
const readActiveContext = async (
    supabase: SupabaseClient,
    organizationId: string,
): Promise<ActiveContext | { inactive: string }> => {
    const [access, tier, configResult] = await Promise.all([
        supabase.rpc("can_run_organization_automation", { p_organization_id: organizationId }),
        supabase.rpc("organization_plan_tier", { p_organization_id: organizationId }),
        supabase.schema("cw").from("meta_capi_configs").select("*").eq("organization_id", organizationId).maybeSingle(),
    ]);
    if (access.error || tier.error || configResult.error) throw new Error("No se pudo leer la configuración de Meta CAPI del negocio.");
    // Prueba gratuita: ningún evento de Meta (docs/business/SL-PMO-011).
    if (access.data !== true || tier.data === "trial") return { inactive: "El negocio no tiene el envío comercial habilitado." };
    const config = (configResult.data ?? null) as UnknownRecord | null;
    if (!config || config.enabled === false || !cleanText(config.dataset_id)) return { inactive: "Meta CAPI no está activo para este negocio." };
    const accessToken = normalizeAccessToken(await getMetaAccessToken(supabase, organizationId, "meta_capi_access_token", config.access_token));
    if (!accessToken) return { inactive: "Falta el token de Meta CAPI." };
    return { config, accessToken, accountId: Number(config.account_id ?? 0) || 0 };
};

const readConversationRows = async (supabase: SupabaseClient, organizationId: string, ids: number[]) => {
    const rows = new Map<string, UnknownRecord>();
    for (const part of chunk(ids, READ_CHUNK)) {
        const { data, error } = await supabase.schema("cw").from("conversations_current_v2")
            .select(CONVERSATION_COLUMNS)
            .eq("organization_id", organizationId)
            .in("chatwoot_conversation_id", part);
        if (error) throw new Error(error.message);
        for (const row of (data ?? []) as unknown as UnknownRecord[]) rows.set(cleanText(row.chatwoot_conversation_id), row);
    }
    return rows;
};

/** El clic de anuncio de WhatsApp de la conversación, si lo hubo. Una venta manual (id negativo) no tiene. */
const readAdReferral = async (supabase: SupabaseClient, organizationId: string, conversationId: string): Promise<UnknownRecord> => {
    const numericId = Number(conversationId);
    if (!(numericId > 0)) return {};
    const { data, error } = await supabase.schema("cw").from("messages_v2")
        .select("content_attributes")
        .eq("organization_id", organizationId)
        .eq("chatwoot_conversation_id", numericId)
        .not("content_attributes->referral->>ctwa_clid", "is", null)
        .order("created_at_chatwoot", { ascending: true })
        .limit(1)
        .maybeSingle();
    if (error) {
        console.error("Meta CAPI (venta): no se pudo leer el clic del anuncio:", error.message);
        return {};
    }
    const attributes = (data as UnknownRecord | null)?.content_attributes as UnknownRecord | undefined;
    const referral = attributes?.referral;
    return referral && typeof referral === "object" && !Array.isArray(referral) ? referral as UnknownRecord : {};
};

const readAlreadySent = async (supabase: SupabaseClient, organizationId: string, eventIds: string[]) => {
    const sent = new Set<string>();
    for (const part of chunk(eventIds, READ_CHUNK)) {
        const { data, error } = await supabase.schema("cw").from("meta_capi_events")
            .select("event_id")
            .eq("organization_id", organizationId)
            .eq("status", "success")
            .eq("test_mode", false)
            .in("event_id", part);
        // Si la consulta falla se deja pasar el envío: perder una venta es peor que arriesgar un duplicado (el mismo
        // criterio que `alreadySent` de meta-capi-transport.ts).
        if (error) {
            console.error("Meta CAPI (venta): no se pudo comprobar lo ya enviado:", error.message);
            continue;
        }
        for (const row of data ?? []) sent.add(cleanText(row.event_id));
    }
    return sent;
};

/** Prefijo del error cuando no se sabe si Meta recibió el evento (no se reenvía solo). */
export const UNCONFIRMED_PREFIX = "No se pudo confirmar si Meta recibió la venta; no se reenvía sola para no contarla dos veces. Detalle: ";

interface BuiltSale {
    /** Posición de la venta en la tanda: decide qué estado queda en la fila si la conversación se repite. */
    order: number;
    conversationId: string;
    attempts: number;
    built: MetaCapiBuildResult;
    datasetId: string;
}

export const sendSaleEvents = async (
    supabase: SupabaseClient,
    params: { organizationId: string; sales: readonly SaleEventInput[]; now?: Date },
): Promise<SaleEventsSummary> => {
    const summary = emptySummary();
    const sales = usableSales(params.sales);
    if (!sales.length) return summary;
    const organizationId = params.organizationId;
    const now = params.now ?? new Date();
    const testMode = Boolean(resolveStagingMetaTestEventCode());
    const noteReason = (reason: string) => {
        if (!summary.reason && reason) summary.reason = reason;
    };

    try {
        const context = await readActiveContext(supabase, organizationId);
        if ("inactive" in context) return { ...summary, inactiveReason: context.inactive };
        const { config, accessToken, accountId } = context;
        const publicConfig = toPublicConfig(config);

        const rows = await readConversationRows(supabase, organizationId, sales.map((sale) => Number(sale.conversationId)));
        const logRows: UnknownRecord[] = [];
        // Un estado por conversación: si se repite en la tanda, gana el de la venta que va más abajo (la de la fila).
        const marks = new Map<string, { order: number; patch: UnknownRecord }>();
        const setMark = (conversationId: string, order: number, patch: UnknownRecord) => {
            const current = marks.get(conversationId);
            if (!current || order >= current.order) marks.set(conversationId, { order, patch });
        };
        const log = (entry: {
            conversationId: string;
            built?: MetaCapiBuildResult;
            status: "success" | "error" | "skipped";
            requestPayload?: unknown;
            responsePayload?: unknown;
            errorMessage?: string;
        }) => {
            logRows.push({
                account_id: accountId,
                organization_id: organizationId,
                event_kind: "sale",
                conversation_id: entry.conversationId,
                meeting_id: entry.built?.meetingId || entry.conversationId,
                event_name: entry.built?.eventName || null,
                event_id: entry.built?.eventId || null,
                status: entry.status,
                test_mode: testMode,
                request_payload: toJson(entry.requestPayload ?? {}),
                response_payload: toJson(entry.responsePayload ?? {}),
                error_message: entry.errorMessage || null,
                sent_at: entry.status === "skipped" ? null : new Date().toISOString(),
            });
        };
        const markSent = (item: BuiltSale) => setMark(item.conversationId, item.order, {
            meta_capi_sale_status: "sent",
            meta_capi_sale_sent_at: new Date().toISOString(),
            meta_capi_sale_event_id: item.built.eventId,
            meta_capi_last_error: null,
        });

        // 1. Construir cada evento con el mismo constructor que el barrido y la pantalla.
        const ready: BuiltSale[] = [];
        for (const [order, sale] of sales.entries()) {
            const conversationId = cleanText(sale.conversationId);
            const row = rows.get(conversationId) ?? {};
            const referral = await readAdReferral(supabase, organizationId, conversationId);
            const built = await buildCapiPayload({
                kind: "sale",
                config: publicConfig,
                lead: {
                    conversationId,
                    meetingId: conversationId,
                    identityKey: row.external_lead_id,
                    fullName: cleanText(sale.lead?.fullName) || row.nombre_completo,
                    email: cleanText(sale.lead?.email) || row.correo,
                    phone: cleanText(sale.lead?.phone) || row.celular,
                    city: row.ciudad,
                    channel: normalizeChannel(row.canal || row.channel_type, publicConfig.defaultChannel),
                    // PSID en Messenger, IGSID en Instagram.
                    channelUserId: row.contact_source_id,
                },
                sale: {
                    amountNumber: typeof sale.amount === "number" ? sale.amount : undefined,
                    amountRaw: row.monto_operacion,
                    date: cleanText(sale.saleDate) || row.fecha_monto_operacion,
                    origin: cleanText(sale.saleOrigin) || row.sale_origin,
                },
                appointment: { date: row.fecha_visita, time: row.hora_visita },
                attribution: {
                    ctwaClid: referral.ctwa_clid,
                    adSourceId: referral.source_id,
                    adSourceUrl: referral.source_url,
                    adHeadline: referral.headline,
                },
                // La venta acaba de registrarse: si no trae fecha válida, ocurrió ahora.
                occurredAt: now.toISOString(),
                now,
            });
            const attempts = Number(row.meta_capi_attempts ?? 0) || 0;
            if (!built.shouldSend || !built.payload) {
                summary.skipped += 1;
                noteReason(built.reason);
                log({ conversationId, built, status: "skipped", errorMessage: built.reason });
                if (rows.has(conversationId)) {
                    setMark(conversationId, order, {
                        meta_capi_sale_status: STATUS_BY_SKIP_CODE[built.skipCode] || "skipped_no_match",
                        meta_capi_last_error: built.reason.slice(0, 1200),
                    });
                }
                continue;
            }
            ready.push({ order, conversationId, attempts, built, datasetId: cleanText(built.datasetId) });
        }

        // 2. Lo que ya salió con éxito no se vuelve a mandar.
        const already = await readAlreadySent(supabase, organizationId, ready.map((item) => item.built.eventId));
        const toSend: BuiltSale[] = [];
        for (const item of ready) {
            if (already.has(item.built.eventId)) {
                summary.alreadySent += 1;
                if (rows.has(item.conversationId)) markSent(item);
            } else {
                toSend.push(item);
            }
        }

        // 3. Una llamada por conjunto de datos; si Meta rechaza la llamada, evento por evento.
        const recordSuccess = (item: BuiltSale, response: unknown) => {
            summary.sent += 1;
            log({ conversationId: item.conversationId, built: item.built, status: "success", requestPayload: item.built.payload, responsePayload: response });
            if (rows.has(item.conversationId)) markSent(item);
        };
        const recordFailure = (item: BuiltSale, error: unknown) => {
            // Rechazo confirmado: Meta contestó con un error, así que el evento no entró y se puede reintentar.
            // Cualquier otra falla puede haber entrado: se registra y no se reenvía sola.
            const confirmed = metaCapiErrorDetail(error) !== null;
            const message = confirmed
                ? errorText(error) || "Meta rechazó el evento."
                : `${UNCONFIRMED_PREFIX}${errorText(error) || "sin respuesta de Meta"}`;
            const tooOld = confirmed && (isTooOldMetaError(error) || isTooOldMetaError(message));
            if (tooOld) summary.skipped += 1;
            else summary.failed += 1;
            noteReason(message);
            log({
                conversationId: item.conversationId,
                built: item.built,
                status: tooOld ? "skipped" : "error",
                requestPayload: item.built.payload,
                responsePayload: metaCapiErrorDetail(error)?.body ?? {},
                errorMessage: message,
            });
            if (rows.has(item.conversationId)) {
                setMark(item.conversationId, item.order, {
                    meta_capi_sale_status: tooOld ? "skipped_too_old" : confirmed ? "error_meta" : "error_internal",
                    meta_capi_attempts: tooOld ? item.attempts : item.attempts + 1,
                    meta_capi_last_error: message.slice(0, 1200),
                });
            }
        };
        const sendOne = async (item: BuiltSale) => {
            try {
                recordSuccess(item, await sendPayloadToMeta({ ...config, access_token: accessToken }, item.built.payload ?? {}, item.datasetId));
            } catch (error) {
                recordFailure(item, error);
            }
        };

        for (const [datasetId, group] of groupByDataset(toSend)) {
            for (const part of chunk(group, META_EVENTS_PER_REQUEST)) {
                if (part.length === 1) {
                    await sendOne(part[0]);
                    continue;
                }
                const events = part.flatMap((item) => (Array.isArray(item.built.payload?.data) ? item.built.payload.data : []));
                let response: unknown;
                try {
                    response = await sendPayloadToMeta({ ...config, access_token: accessToken }, { data: events }, datasetId);
                } catch (batchError) {
                    if (metaCapiErrorDetail(batchError) === null) {
                        // Sin respuesta clara de Meta: el lote pudo haber entrado. Reenviarlo contaría dos veces.
                        console.error("Meta CAPI (venta): el lote falló sin respuesta clara, no se reenvía:", errorText(batchError));
                        for (const item of part) recordFailure(item, batchError);
                        continue;
                    }
                    // Meta rechazó la llamada entera (un evento inválido tumba el lote): nada entró, así que reenviar
                    // uno por uno no duplica y deja pasar a los buenos.
                    console.error("Meta CAPI (venta): Meta rechazó el lote, se manda evento por evento:", errorText(batchError));
                    for (const item of part) await sendOne(item);
                    continue;
                }
                // Con 200 no se reenvía nada, aunque cuente menos: no se sabe cuáles entraron y Meta no deduplica.
                const received = Number((response as UnknownRecord)?.events_received);
                if (received !== part.length) console.error(`Meta CAPI (venta): Meta contó ${received} de ${part.length} eventos del lote.`);
                for (const item of part) recordSuccess(item, response);
            }
        }

        // 4. Dejar constancia: una sola inserción del registro y el estado de cada conversación.
        if (logRows.length) {
            const { error } = await supabase.schema("cw").from("meta_capi_events").insert(logRows as never);
            if (error) console.error("Meta CAPI (venta): no se pudo registrar el envío:", error.message);
        }
        await mapWithLimit([...marks].map(([conversationId, { patch }]) => ({ conversationId, patch })), MARK_CONCURRENCY, async ({ conversationId, patch }) => {
            const { error } = await supabase.schema("cw").from("conversations_current_v2")
                .update(patch as ConversationUpdate)
                .eq("organization_id", organizationId)
                .eq("chatwoot_conversation_id", Number(conversationId));
            if (error) console.error("Meta CAPI (venta): no se pudo marcar la conversación:", error.message);
        });
        return summary;
    } catch (error) {
        console.error("Meta CAPI (venta), no bloqueante:", errorText(error));
        const pending = sales.length - summary.sent - summary.alreadySent - summary.skipped - summary.failed;
        return { ...summary, failed: summary.failed + Math.max(pending, 0), reason: summary.reason ?? "No se pudo enviar la venta a Meta." };
    }
};
