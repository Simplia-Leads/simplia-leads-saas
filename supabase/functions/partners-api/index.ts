import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import { asInsert, type PublicInsert, type PublicUpdate } from "../_shared/db-typing.ts";
import { requireCapabilityForAction, resolveEffectiveCapabilities } from "../_shared/internal-auth.ts";
import type { InternalCapability } from "../_shared/internal-permissions.ts";
import { requireVerifiedStepUp } from "../_shared/step-up.ts";
import { createApprovalRequest, decideApprovalRequest, registerApprovalExecutor } from "../_shared/approvals.ts";
import { logAuditEvent } from "../_shared/audit-log.ts";
import { resolveClientIp } from "../_shared/client-ip.ts";
import { verifyServiceCaller } from "../_shared/service-caller.ts";
import { recordCronHeartbeat } from "../_shared/cron-heartbeat.ts";
import { resolveAdminNotificationEmails } from "../_shared/admin-notification-email.ts";
import { hasEmailCredentials, renderSimpliaEmail, sendSimpliaEmail } from "../_shared/ses-email.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";

// Programa de partners — Fase 1 (alcance acotado, ver
// docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md): vincular un negocio a un
// partner a mano, detectar cuando ese negocio completa su 3er mes pagado
// (permanencia mínima de 3 meses en todos los planes desde 2026-11-09),
// avisar al staff, y dejar que el staff decida a mano pagar/rechazar
// (maker/checker, mueve dinero real hacia un tercero externo).
//
// Los registros de partners (`partner_signups`) viven en OTRO proyecto de
// Supabase (bojwhgsmqfybvrikrowp, landing pública separada) — esta función
// es la ÚNICA que habla con ese proyecto. Todo lo del programa de recompensas
// (detección del 3er mes, decisión de recompensa, correos) trabaja
// exclusivamente contra `partner_referrals` (proyecto principal), que guarda
// un snapshot cacheado del partner al vincular — así un problema en el
// proyecto externo nunca bloquea la detección de recompensas ni el envío de
// un correo a un partner ya vinculado.
//
// Desde 2026-09-29 esta función también ESCRIBE en el proyecto externo, pero
// solo sobre `partner_public_profiles.status` (aprobar/ocultar/rechazar el
// perfil público que se muestra en simpliaconsulting.com/partnernetwork —
// ver docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md §8). Desde 2026-11-09 (§10)
// existe un gate DISTINTO y previo, local (`partner_contact_decisions`):
// ¿Simplia ya se reunió con el negocio referido y se suscribió? Sin eso en
// `approved`, ni "Vincular" ni la ficha pública del partner quedan
// disponibles — admin_link_partner_referral y admin_list_partner_public_profiles
// lo exigen server-side, no solo la UI. El perfil público (§8) sigue siendo
// una decisión de calidad de la ficha, independiente de esta.

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type UnknownRecord = Record<string, unknown>;

interface PartnerSignupRow {
    id: string;
    company: string;
    contact_name: string;
    city: string;
    email: string;
    whatsapp: string;
    partner_type: string;
    active_clients: string | null;
    fit: string;
    web_profile: string | null;
    potential_client: string | null;
    accepted_privacy: boolean;
    source_page: string;
    created_at: string;
    // Máquina de estado de onboarding del partner en el proyecto externo —
    // no existía cuando se diseñó la Fase 1, agregada 2026-09-15 tras
    // verificar el esquema real en vivo. assets_status por sí solo NO sirve
    // como filtro (avanza más allá de 'uploaded', p. ej. a 'approved') — el
    // filtro real usa assets_uploaded_at is not null, ver más abajo.
    assets_status: string | null;
    assets_uploaded_at: string | null;
    contract_accepted_at: string | null;
    contract_email_status: string | null;
    payout_bank: string | null;
    payout_account_number: string | null;
    payout_payment_link: string | null;
}

const PROOF_ALLOWED_CONTENT_TYPES = new Set(["image/png", "image/jpeg", "application/pdf"]);
const PROOF_MAX_BYTES = 5 * 1024 * 1024;

const ADMIN_ACTIONS = new Set([
    "admin_list_partner_signups",
    "admin_search_organizations",
    "admin_decide_partner_contact",
    "admin_link_partner_referral",
    "admin_refresh_partner_referral_snapshot",
    "admin_list_partner_referrals",
    "admin_create_partner_reward_proof_upload",
    "admin_get_partner_reward_proof_url",
    "admin_request_partner_reward_decision",
    "admin_decide_approval_request",
    "admin_list_partner_public_profiles",
    "admin_decide_partner_public_profile",
]);

// Cron diario (partner-rewards-third-period-scan), autenticado con una llave
// de servicio comprobada (verifyServiceCaller) — NUNCA por ADMIN_ACTIONS. Mismo
// patrón que payments-onboarding-api::generate_pending_invoices.
const CRON_ACTIONS = new Set(["cron_flag_third_paid_period"]);

// Fase D del RBAC interno, docs/admin/RBAC_INTERNO_SIMPLIALEADS.md — cada
// admin_* DEBE aparecer aquí, o queda sin restricción por omisión.
const PARTNERS_ADMIN_ACTION_CAPABILITIES: Record<string, InternalCapability[]> = {
    admin_list_partner_signups: ["manage_partners"],
    admin_search_organizations: ["manage_partners"],
    admin_decide_partner_contact: ["manage_partners"],
    admin_link_partner_referral: ["manage_partners"],
    admin_refresh_partner_referral_snapshot: ["manage_partners"],
    admin_list_partner_referrals: ["manage_partners"],
    admin_create_partner_reward_proof_upload: ["manage_partners"],
    admin_get_partner_reward_proof_url: ["manage_partners"],
    admin_request_partner_reward_decision: ["manage_partners"],
    admin_decide_approval_request: ["approve_critical_action"],
    admin_list_partner_public_profiles: ["manage_partners"],
    admin_decide_partner_public_profile: ["manage_partners"],
};

const REWARD_DECISION_STATUSES = new Set(["pending_payment", "paid", "rejected"]);

// Máquina de estado de partner_public_profiles en el proyecto externo — ver
// docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md §8. pending_review es el default
// real de la columna; partner-assets.js (simpliaconsultingcom) dejó de
// esquivarlo escribiendo 'published' directo, así que ahora sí llega vivo.
const PARTNER_PUBLIC_PROFILE_DECISIONS = new Set(["published", "hidden", "rejected"]);

interface PartnerPublicProfileRow {
    id: string;
    partner_signup_id: string;
    display_name: string;
    description: string;
    logo_key: string;
    logo_content_type: string;
    logo_size_bytes: number;
    logo_alt: string;
    status: string;
    submitted_at: string;
    published_at: string | null;
    reviewed_at: string | null;
    review_notes: string | null;
}

const jsonResponse = (payload: UnknownRecord, init?: ResponseInit) =>
    new Response(JSON.stringify(payload), {
        ...init,
        headers: { ...corsHeaders, "Content-Type": "application/json", ...(init?.headers || {}) },
    });

const errorMessage = (error: unknown) => {
    if (error instanceof Error) return error.message;
    if (typeof error === "string") return error;
    try {
        return JSON.stringify(error);
    } catch {
        return String(error);
    }
};

const cleanText = (value: unknown) => String(value ?? "").trim();
const escapeHtml = (value: unknown) => cleanText(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

const serviceClient = (): SupabaseClient => {
    const url = Deno.env.get("SUPABASE_URL");
    const key = supabaseServiceKey();
    if (!url || !key) throw new Error("SUPABASE_URL y la llave de servicio son obligatorios.");
    return createClient(url, key, { auth: { persistSession: false } });
};

// Cliente hacia el proyecto EXTERNO del programa de partners. Sin genérico
// <Database> a propósito — una sola tabla, no vale la pena mantener un
// segundo archivo de tipos generados solo para esto (mismo patrón de deuda
// aceptada que lead-payments-api tuvo temporalmente, ver CLAUDE.md). Cada
// llamador debe envolver el uso en try/catch: un fallo aquí solo debe romper
// la sub-pestaña "Nuevos registros", nunca la detección de recompensas ni
// las decisiones de pago, que trabajan solo contra partner_referrals local.
//
// Credenciales resueltas vía Vault + RPC (`get_partner_network_secret`,
// 20260915100000), NO vía Deno.env — la Supabase CLI no está disponible en
// el entorno de desarrollo para correr `supabase secrets set`, así que no
// hay forma de fijar variables de entorno de la Edge Function. Mismo
// principio que los secretos de cron (`chatwoot_sync_jwt`), solo que
// leídos desde la propia función en vez de SQL crudo en pg_cron.
const getPartnerNetworkSecret = async (supabase: SupabaseClient, key: string): Promise<string> => {
    const { data, error } = await supabase.rpc("get_partner_network_secret", { p_key: key });
    if (error) throw new Error(error.message);
    const value = cleanText(data);
    if (!value) throw new Error(`Falta el secreto "${key}" del proyecto del programa de partners en Vault.`);
    return value;
};

const partnerNetworkClient = async (supabase: SupabaseClient) => {
    const [url, key] = await Promise.all([
        getPartnerNetworkSecret(supabase, "partner_network_supabase_url"),
        getPartnerNetworkSecret(supabase, "partner_network_supabase_service_role_key"),
    ]);
    return createClient(url, key, { auth: { persistSession: false } });
};

const getAuthProfile = async (supabase: SupabaseClient, authHeader: string | null) => {
    const jwt = cleanText(authHeader).replace(/^Bearer\s+/i, "");
    if (!jwt) return null;
    const { data: userData, error: userError } = await supabase.auth.getUser(jwt);
    if (userError || !userData.user) return null;

    const { data: profile, error: profileError } = await supabase
        .from("user_profiles")
        .select("role")
        .eq("id", userData.user.id)
        .maybeSingle();
    if (profileError) return null;

    return {
        userId: userData.user.id,
        email: userData.user.email ?? "",
        role: cleanText((profile as UnknownRecord | null)?.role),
    };
};

const requirePlatformAdmin = async (supabase: SupabaseClient, req: Request) => {
    const profile = await getAuthProfile(supabase, req.headers.get("authorization"));
    if (!profile || profile.role !== "platform_admin") {
        throw Object.assign(new Error("Solo platform_admin puede ejecutar esta acción."), { status: 403 });
    }
    return profile;
};

// --- Correos --------------------------------------------------------------

const sendThirdPeriodFlaggedAlert = async (params: {
    to: string[];
    organizationName: string;
    partnerCompany: string;
    periodStart: string;
}) => {
    if (!hasEmailCredentials() || !params.to.length) return;
    await sendSimpliaEmail({
        role: "operations",
        to: params.to,
        subject: `[SimpliaLeads][Partners] ${params.organizationName} completó su 3er mes pagado`,
        html: renderSimpliaEmail({
            templateId: "PARTNER-REWARD-FLAGGED-INTERNAL",
            audience: "internal",
            senderRole: "operations",
            brandMode: "internal",
            preheader: "Un negocio referido por un partner completó su 3er mes pagado.",
            eyebrow: "PARTNERS · RECOMPENSA PENDIENTE",
            title: "Hay una recompensa de partner por decidir",
            paragraphsHtml: [
                `<strong>Negocio:</strong> ${escapeHtml(params.organizationName)}`,
                `<strong>Partner:</strong> ${escapeHtml(params.partnerCompany)}`,
                `Completó su 3er período pagado (${escapeHtml(params.periodStart)}). Decide desde /admin → Partners si corresponde pagar la recompensa.`,
            ],
        }),
    });
};

const PARTNER_REWARD_EMAIL_COPY: Record<string, { templateId: string; subject: string; title: string }> = {
    pending_payment: {
        templateId: "PARTNER-REWARD-PENDING-PAYMENT",
        subject: "Tu recompensa de SimpliaLeads está en camino",
        title: "Tu recompensa está en camino",
    },
    paid: {
        templateId: "PARTNER-REWARD-PAID",
        subject: "Tu recompensa de SimpliaLeads fue pagada",
        title: "Tu recompensa fue pagada",
    },
    rejected: {
        templateId: "PARTNER-REWARD-REJECTED",
        subject: "Sobre tu recompensa de SimpliaLeads",
        title: "Tu recompensa no fue aprobada",
    },
};

const formatUsd = (amount: number | null): string | null => {
    if (amount === null || !Number.isFinite(amount)) return null;
    return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);
};

// Correo al partner tras la decisión — enriquecido 2026-09-15 con negocio +
// plan + monto exactos (antes era texto genérico) per instrucción explícita
// del usuario: "Hemos abonado el valor x por el plan x por el negocio x".
const sendPartnerDecisionEmail = async (params: {
    to: string;
    partnerContactName: string;
    rewardStatus: string;
    organizationName: string | null;
    planName: string | null;
    rewardAmountUsd: number | null;
}) => {
    const copy = PARTNER_REWARD_EMAIL_COPY[params.rewardStatus];
    if (!copy || !params.to) return;
    if (!hasEmailCredentials()) return;

    const orgText = params.organizationName ? escapeHtml(params.organizationName) : "el negocio que nos presentaste";
    let bodyLine: string;
    if (params.rewardStatus === "paid") {
        const amountText = formatUsd(params.rewardAmountUsd) ?? "tu recompensa";
        const planText = params.planName ? ` (plan ${escapeHtml(params.planName)})` : "";
        bodyLine = `Hemos abonado ${amountText} por ${orgText}${planText}. ¡Gracias por confiar en SimpliaLeads!`;
    } else if (params.rewardStatus === "pending_payment") {
        bodyLine = `Confirmamos que ${orgText} ya cumple los requisitos del programa de partners y tu recompensa fue aprobada. En los próximos días recibirás el pago.`;
    } else {
        bodyLine = `Revisamos ${orgText} y, en este caso, no cumple los requisitos para la recompensa del programa de partners.`;
    }

    await sendSimpliaEmail({
        role: "partners",
        to: [params.to],
        subject: copy.subject,
        html: renderSimpliaEmail({
            templateId: copy.templateId,
            audience: "customer",
            senderRole: "partners",
            brandMode: "customer",
            preheader: bodyLine,
            eyebrow: "PROGRAMA DE PARTNERS",
            title: copy.title,
            paragraphsHtml: [
                `Hola ${escapeHtml(params.partnerContactName) || "👋"},`,
                bodyLine,
            ],
            footnote: "Si tienes dudas sobre tu recompensa, responde a este correo.",
        }),
    });
};

// --- Ejecutor de la decisión de recompensa (maker/checker) ----------------
// Registrado a nivel de módulo: solo se ejecuta cuando un SEGUNDO admin
// aprueba vía admin_decide_approval_request, con el payload congelado en el
// momento de la solicitud — nunca uno nuevo.
registerApprovalExecutor("decide_partner_reward", async (supabase, { resourceId, payload, requestedBy }) => {
    const referralId = cleanText(resourceId);
    const rewardStatus = cleanText((payload as UnknownRecord).rewardStatus);
    if (!referralId || !REWARD_DECISION_STATUSES.has(rewardStatus)) {
        throw new Error("Decisión de recompensa inválida.");
    }

    const { data: referralData, error: referralError } = await supabase
        .from("partner_referrals")
        // `organization_name` es el nombre congelado en la fila: la única fuente si el
        // negocio ya se borró (la llave es `on delete set null`, migración 20261214130000).
        .select("id, organization_id, organization_name, partner_email, partner_contact_name, organizations(name)")
        .eq("id", referralId)
        .maybeSingle();
    if (referralError) throw new Error(referralError.message);
    const referral = referralData as UnknownRecord | null;
    if (!referral) throw new Error("No se encontró el referido de partner.");

    const rewardAmountRaw = (payload as UnknownRecord).rewardAmountUsd;
    const rewardAmountUsd = rewardAmountRaw === null || rewardAmountRaw === undefined ? null : Number(rewardAmountRaw);
    const decisionNote = cleanText((payload as UnknownRecord).decisionNote) || null;
    const rewardProofPath = cleanText((payload as UnknownRecord).rewardProofPath) || null;
    if (rewardStatus === "paid" && !rewardProofPath) {
        // Congelado en el payload de la solicitud (admin_request_partner_reward_decision
        // ya lo exige ahí) — esta comprobación es defensa en profundidad, nunca el
        // único lugar que la aplica.
        throw new Error("Falta el comprobante de la transferencia para marcar la recompensa como pagada.");
    }

    const { error: updateError } = await supabase
        .from("partner_referrals")
        .update(asInsert<PublicUpdate<"partner_referrals">>({
            reward_status: rewardStatus as Database["public"]["Enums"]["partner_reward_status"],
            reward_amount_usd: rewardAmountUsd,
            decision_note: decisionNote,
            reward_proof_path: rewardProofPath,
            decided_at: new Date().toISOString(),
            decided_by: requestedBy,
        }))
        .eq("id", referralId);
    if (updateError) throw new Error(updateError.message);

    // Plan actual del negocio — solo informativo para el cuerpo del correo,
    // nunca decide el monto (eso sigue siendo criterio manual del admin).
    let planName: string | null = null;
    const referralOrganizationId = cleanText(referral.organization_id);
    try {
        // Sin negocio (se borró y la llave lo dejó en null) no hay plan que consultar:
        // un `eq` con cadena vacía sería un uuid inválido.
        if (referralOrganizationId) {
            const { data: subData } = await supabase
                .from("organization_subscriptions")
                .select("subscription_plans(name)")
                .eq("organization_id", referralOrganizationId)
                .maybeSingle();
            const planRecord = (subData as UnknownRecord | null)?.subscription_plans as UnknownRecord | undefined;
            planName = cleanText(planRecord?.name) || null;
        }
    } catch (planError) {
        console.error("partners-api: no se pudo resolver el plan del negocio para el correo de recompensa", errorMessage(planError));
    }

    try {
        await sendPartnerDecisionEmail({
            to: cleanText(referral.partner_email),
            partnerContactName: cleanText(referral.partner_contact_name),
            rewardStatus,
            organizationName: cleanText((referral.organizations as UnknownRecord | null)?.name)
                || cleanText(referral.organization_name)
                || null,
            planName,
            rewardAmountUsd,
        });
    } catch (mailError) {
        console.error("partners-api: no se pudo enviar el correo de decisión al partner", errorMessage(mailError));
    }

    return { referralId, rewardStatus };
});

serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    if (req.method !== "POST") return jsonResponse({ ok: false, error: "Método no permitido." }, { status: 405 });

    try {
        const body = await req.json().catch(() => ({})) as UnknownRecord;
        const action = cleanText(body.action);
        if (!action) return jsonResponse({ ok: false, error: "action es obligatorio." }, { status: 400 });
        if (!ADMIN_ACTIONS.has(action) && !CRON_ACTIONS.has(action)) {
            return jsonResponse({ ok: false, error: `Acción desconocida: ${action}` }, { status: 400 });
        }

        const supabase = serviceClient();

        if (CRON_ACTIONS.has(action)) {
            // verify_jwt = false: solo una llave de servicio comprobada, nunca un JWT que solo diga "service_role".
            if (!(await verifyServiceCaller(req)).trusted) {
                return jsonResponse({ ok: false, error: "El cron requiere el bearer de servicio dedicado." }, { status: 401 });
            }

            if (action === "cron_flag_third_paid_period") {
                let flagged = 0;
                let emailErrors = 0;
                try {
                    const { data: candidates, error: candidatesError } = await supabase.rpc("partner_referrals_pending_third_period_flag");
                    if (candidatesError) throw new Error(candidatesError.message);

                    for (const row of (candidates ?? []) as UnknownRecord[]) {
                        const referralId = cleanText(row.referral_id);
                        if (!referralId) continue;
                        const { data: claimedData, error: claimError } = await supabase
                            .from("partner_referrals")
                            .update(asInsert<PublicUpdate<"partner_referrals">>({
                                reward_status: "flagged",
                                third_period_flagged_at: new Date().toISOString(),
                                third_period_billing_period_id: cleanText(row.billing_period_id) || null,
                            }))
                            .eq("id", referralId)
                            .is("third_period_flagged_at", null)
                            .select("id, organization_id, partner_company")
                            .maybeSingle();
                        if (claimError) { emailErrors++; continue; }
                        const claimed = claimedData as UnknownRecord | null;
                        if (!claimed) continue; // otro run del cron ya lo reclamó

                        flagged++;
                        try {
                            const { data: orgData } = await supabase
                                .from("organizations")
                                .select("name")
                                .eq("id", cleanText(claimed.organization_id))
                                .maybeSingle();
                            const recipients = await resolveAdminNotificationEmails(supabase);
                            await sendThirdPeriodFlaggedAlert({
                                to: recipients,
                                organizationName: cleanText((orgData as UnknownRecord | null)?.name) || "(negocio sin nombre)",
                                partnerCompany: cleanText(claimed.partner_company),
                                periodStart: cleanText(row.period_start),
                            });
                        } catch (mailError) {
                            emailErrors++;
                            console.error("partners-api: no se pudo enviar el aviso interno de 3er período pagado", errorMessage(mailError));
                        }

                        await logAuditEvent(supabase, {
                            actorUserId: null,
                            action: "partner_referral.third_period_flagged",
                            resourceType: "partner_referral",
                            resourceId: referralId,
                            riskLevel: "N1",
                        });
                    }

                    await recordCronHeartbeat(supabase, "partner-rewards-third-period-scan", 1440, true, null, { flagged, emailErrors });
                    return jsonResponse({ ok: true, flagged, emailErrors });
                } catch (scanError) {
                    const message = errorMessage(scanError);
                    await recordCronHeartbeat(supabase, "partner-rewards-third-period-scan", 1440, false, message).catch(() => { /* nunca tapar el error real */ });
                    throw scanError;
                }
            }
        }

        if (ADMIN_ACTIONS.has(action)) {
            const profile = await requirePlatformAdmin(supabase, req);
            requireCapabilityForAction(await resolveEffectiveCapabilities(supabase, profile.userId), action, PARTNERS_ADMIN_ACTION_CAPABILITIES);

            if (action === "admin_list_partner_signups") {
                const external = await partnerNetworkClient(supabase);
                // assets_uploaded_at (no assets_status='uploaded' a secas) es la señal
                // fiable de "ya subió logo, contrato y descripción" — verificado en vivo
                // 2026-09-15 que assets_status es una máquina de estado que SIGUE
                // avanzando después de 'uploaded' (visto en producción: 'approved'), así
                // que un `.eq("assets_status","uploaded")` deja de matchear el mismo
                // signup en cuanto avanza de estado — el filtro original de esta
                // corrección de alcance. assets_uploaded_at es el único campo que se
                // fija una vez y nunca se revierte a null, así que capta 'uploaded' Y
                // cualquier estado posterior (aprobado, etc.) sin tener que enumerar
                // cada valor futuro del enum. Ver docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md.
                const { data: signupsData, error: signupsError } = await external
                    .from("partner_signups")
                    .select("id, company, contact_name, city, email, whatsapp, partner_type, active_clients, fit, web_profile, potential_client, accepted_privacy, source_page, created_at, assets_status, assets_uploaded_at, contract_accepted_at, contract_email_status, payout_bank, payout_account_number, payout_payment_link")
                    .not("assets_uploaded_at", "is", null)
                    .order("created_at", { ascending: false })
                    .limit(200);
                if (signupsError) throw new Error(signupsError.message);
                const signups = (signupsData ?? []) as PartnerSignupRow[];

                const signupIds = signups.map((row) => row.id);
                // Mapa signup -> negocio vinculado, para que "Nuevos registros" diga a
                // QUÉ negocio quedó cada partner, no solo un badge genérico
                // "Vinculado" sin detalle — pedido explícito del usuario 2026-09-15.
                //
                // Dos consultas planas en vez de un embed anidado
                // (`organizations(name)`) a propósito: el embed llegó a
                // devolver `linked=true` con el nombre vacío en producción —
                // nunca se aisló la causa exacta (¿ambigüedad de PostgREST,
                // forma inesperada del resultado?), así que se reemplazó por
                // el patrón más simple y verificable de "traer ids, después
                // traer nombres", sin depender de cómo PostgREST decida
                // anidar la relación.
                const linkedBysignupId = new Map<string, { organizationId: string; organizationName: string | null }>();
                if (signupIds.length) {
                    const { data: linkedData, error: linkedError } = await supabase
                        .from("partner_referrals")
                        .select("partner_signup_id, organization_id, organization_name")
                        .in("partner_signup_id", signupIds);
                    if (linkedError) throw new Error(linkedError.message);
                    const linkedRows = (linkedData ?? []) as UnknownRecord[];

                    const organizationIds = Array.from(new Set(linkedRows.map((row) => cleanText(row.organization_id)).filter(Boolean)));
                    const organizationNames = new Map<string, string>();
                    if (organizationIds.length) {
                        const { data: orgsData, error: orgsError } = await supabase
                            .from("organizations")
                            .select("id, name")
                            .in("id", organizationIds);
                        if (orgsError) throw new Error(orgsError.message);
                        for (const org of (orgsData ?? []) as UnknownRecord[]) {
                            organizationNames.set(cleanText(org.id), cleanText(org.name));
                        }
                    }

                    for (const row of linkedRows) {
                        const organizationId = cleanText(row.organization_id);
                        linkedBysignupId.set(cleanText(row.partner_signup_id), {
                            organizationId,
                            // Si el negocio se borró, `organization_id` quedó null y el nombre
                            // solo vive congelado en la fila (migración 20261214130000).
                            organizationName: organizationNames.get(organizationId)
                                || cleanText(row.organization_name)
                                || null,
                        });
                    }
                }

                // Decisión de contacto (proyecto principal, NO el externo) — ver
                // docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md §10 (reescrito
                // 2026-11-09). "Vincular" queda bloqueado hasta que el admin
                // confirme aquí que Simplia ya se reunió con el negocio referido
                // y que se suscribió. Sin fila en partner_contact_decisions =
                // pendiente (todavía no hubo esa reunión/decisión).
                const contactDecisionBySignupId = new Map<string, string>();
                if (signupIds.length) {
                    const { data: contactData, error: contactError } = await supabase
                        .from("partner_contact_decisions")
                        .select("partner_signup_id, decision")
                        .in("partner_signup_id", signupIds);
                    if (contactError) throw new Error(contactError.message);
                    for (const row of (contactData ?? []) as UnknownRecord[]) {
                        contactDecisionBySignupId.set(cleanText(row.partner_signup_id), cleanText(row.decision));
                    }
                }

                return jsonResponse({
                    ok: true,
                    // snake_case a propósito, igual que el resto de columnas de esta
                    // fila (viene de un external row spread) — el cliente
                    // (PartnersClient.ts::RawPartnerSignup) lee linked_organization_id/
                    // linked_organization_name, NO camelCase. Bug real encontrado
                    // 2026-09-15: una versión anterior devolvía linkedOrganizationId/
                    // linkedOrganizationName (camelCase), que el mapper nunca leía —
                    // siempre null → "(negocio)" en la UI, sin importar qué tan bien
                    // resolviera el backend el nombre real.
                    signups: signups.map((row) => {
                        const link = linkedBysignupId.get(row.id) ?? null;
                        return {
                            ...row,
                            linked: Boolean(link),
                            linked_organization_id: link?.organizationId ?? null,
                            linked_organization_name: link?.organizationName ?? null,
                            contact_decision: contactDecisionBySignupId.get(row.id) ?? null,
                        };
                    }),
                });
            }

            // Perfil público del partner (foto/descripción que se muestra en
            // simpliaconsulting.com/partnernetwork) — solo entran aquí los
            // signups cuyo contacto YA fue aprobado ("Nuevos registros", §10):
            // Simplia se reunió con el negocio referido y se suscribió. Antes de
            // esa aprobación no tiene sentido revisar la ficha pública del
            // partner, y si el contacto se rechaza, este signup nunca vuelve a
            // aparecer aquí. Ver docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md §8/§10.
            if (action === "admin_list_partner_public_profiles") {
                const { data: approvedContactsData, error: approvedContactsError } = await supabase
                    .from("partner_contact_decisions")
                    .select("partner_signup_id")
                    .eq("decision", "approved");
                if (approvedContactsError) throw new Error(approvedContactsError.message);
                const approvedSignupIds = ((approvedContactsData ?? []) as UnknownRecord[])
                    .map((row) => cleanText(row.partner_signup_id))
                    .filter(Boolean);
                if (!approvedSignupIds.length) return jsonResponse({ ok: true, profiles: [] });

                const external = await partnerNetworkClient(supabase);
                const { data: profilesData, error: profilesError } = await external
                    .from("partner_public_profiles")
                    .select("id, partner_signup_id, display_name, description, logo_key, logo_content_type, logo_size_bytes, logo_alt, status, submitted_at, published_at, reviewed_at, review_notes")
                    .in("partner_signup_id", approvedSignupIds)
                    .order("submitted_at", { ascending: false })
                    .limit(200);
                if (profilesError) throw new Error(profilesError.message);
                const profiles = (profilesData ?? []) as PartnerPublicProfileRow[];

                // Dos consultas planas, no un embed anidado — mismo motivo que
                // admin_list_partner_signups de arriba (el embed de PostgREST
                // llegó a devolver el nombre vacío en producción, ver §7.1 del doc).
                const signupIds = Array.from(new Set(profiles.map((row) => row.partner_signup_id).filter(Boolean)));
                const signupById = new Map<string, { company: string; contactName: string; email: string }>();
                if (signupIds.length) {
                    const { data: signupsData, error: signupsError } = await external
                        .from("partner_signups")
                        .select("id, company, contact_name, email")
                        .in("id", signupIds);
                    if (signupsError) throw new Error(signupsError.message);
                    for (const row of (signupsData ?? []) as UnknownRecord[]) {
                        signupById.set(cleanText(row.id), {
                            company: cleanText(row.company),
                            contactName: cleanText(row.contact_name),
                            email: cleanText(row.email),
                        });
                    }
                }

                return jsonResponse({
                    ok: true,
                    profiles: profiles.map((row) => {
                        const signup = signupById.get(row.partner_signup_id) ?? null;
                        return {
                            ...row,
                            partner_company: signup?.company ?? null,
                            partner_contact_name: signup?.contactName ?? null,
                            partner_email: signup?.email ?? null,
                        };
                    }),
                });
            }

            // Aprobar/ocultar/rechazar el perfil público — un solo admin decide
            // (mismo nivel de confianza que admin_link_partner_referral: reversible
            // con un clic, no mueve dinero, sin maker/checker ni step-up). Los dos
            // triggers existentes en el proyecto externo (sync_partner_signup_assets_status,
            // sync_partner_signup_public_profile_fields) denormalizan el cambio
            // hacia partner_signups por su cuenta — no hace falta escribir ahí.
            if (action === "admin_decide_partner_public_profile") {
                const partnerPublicProfileId = cleanText(body.partnerPublicProfileId);
                const decision = cleanText(body.decision);
                const reviewNotes = cleanText(body.reviewNotes) || null;
                if (!partnerPublicProfileId) throw new Error("Falta el perfil público del partner.");
                if (!PARTNER_PUBLIC_PROFILE_DECISIONS.has(decision)) throw new Error("Decisión de perfil público inválida.");

                const external = await partnerNetworkClient(supabase);
                const { data: existingData, error: existingError } = await external
                    .from("partner_public_profiles")
                    .select("id, published_at")
                    .eq("id", partnerPublicProfileId)
                    .maybeSingle();
                if (existingError) throw new Error(existingError.message);
                const existing = existingData as UnknownRecord | null;
                if (!existing) throw new Error("No se encontró ese perfil público de partner.");

                const now = new Date().toISOString();
                const updatePayload: UnknownRecord = {
                    status: decision,
                    reviewed_at: now,
                    review_notes: reviewNotes,
                };
                if (decision === "published" && !existing.published_at) {
                    updatePayload.published_at = now;
                }

                const { data: updatedData, error: updateError } = await external
                    .from("partner_public_profiles")
                    .update(updatePayload)
                    .eq("id", partnerPublicProfileId)
                    .select("id, partner_signup_id, display_name, description, logo_key, logo_content_type, logo_size_bytes, logo_alt, status, submitted_at, published_at, reviewed_at, review_notes")
                    .single();
                if (updateError) throw new Error(updateError.message);

                await logAuditEvent(supabase, {
                    actorUserId: profile.userId,
                    action: `partner_public_profile.${decision}`,
                    resourceType: "partner_public_profile",
                    resourceId: partnerPublicProfileId,
                    newValue: { decision, reviewNotes },
                    riskLevel: "N1",
                    ip: resolveClientIp(req),
                });

                return jsonResponse({ ok: true, profile: updatedData });
            }

            // Decisión de contacto — gate NUEVO (2026-11-09, §10), distinto del
            // perfil público: ¿Simplia ya se reunió con el negocio referido y se
            // suscribió? Un solo admin decide, sin maker/checker (no mueve
            // dinero por sí misma, solo habilita "Vincular" y la visibilidad en
            // "Perfil público"). Sin fila = pendiente ("no tuvo" la reunión
            // todavía). Vive en el proyecto PRINCIPAL (es dato de flujo interno
            // de Simplia, no algo que el partner declaró en la landing externa).
            if (action === "admin_decide_partner_contact") {
                const partnerSignupId = cleanText(body.partnerSignupId);
                const decision = cleanText(body.decision);
                const decisionNote = cleanText(body.decisionNote) || null;
                if (!partnerSignupId) throw new Error("Falta el registro de partner.");
                if (decision !== "approved" && decision !== "rejected") throw new Error("Decisión de contacto inválida.");

                const { data: upserted, error: upsertError } = await supabase
                    .from("partner_contact_decisions")
                    .upsert(asInsert<PublicInsert<"partner_contact_decisions">>({
                        partner_signup_id: partnerSignupId,
                        decision: decision as Database["public"]["Enums"]["partner_contact_decision"],
                        decision_note: decisionNote,
                        decided_by: profile.userId,
                        decided_at: new Date().toISOString(),
                    }), { onConflict: "partner_signup_id" })
                    .select("partner_signup_id, decision, decision_note, decided_at")
                    .single();
                if (upsertError) throw new Error(upsertError.message);

                await logAuditEvent(supabase, {
                    actorUserId: profile.userId,
                    action: `partner_contact_decision.${decision}`,
                    resourceType: "partner_signup",
                    resourceId: partnerSignupId,
                    newValue: { decision, decisionNote },
                    riskLevel: "N1",
                    ip: resolveClientIp(req),
                });

                return jsonResponse({ ok: true, decision: upserted });
            }

            if (action === "admin_search_organizations") {
                const query = cleanText(body.query);
                let organizationsQuery = supabase
                    .from("organizations")
                    .select("id, name, status")
                    .order("name")
                    .limit(20);
                if (query) organizationsQuery = organizationsQuery.ilike("name", `%${query}%`);
                const { data, error } = await organizationsQuery;
                if (error) throw new Error(error.message);
                return jsonResponse({ ok: true, organizations: data ?? [] });
            }

            if (action === "admin_link_partner_referral") {
                const organizationId = cleanText(body.organizationId);
                const partnerSignupId = cleanText(body.partnerSignupId);
                const linkedNote = cleanText(body.linkedNote) || null;
                if (!organizationId) throw new Error("Falta el negocio a vincular.");
                if (!partnerSignupId) throw new Error("Falta el partner a vincular.");

                const external = await partnerNetworkClient(supabase);
                // Snapshot COMPLETO del signup al vincular — "toda la info que se
                // recogió" pedida por el usuario 2026-09-15, no solo lo mínimo para
                // decidir el pago. Mismo principio que el resto del snapshot: una vez
                // vinculado, la pestaña "Vinculados" nunca vuelve a leer el proyecto
                // externo, así que lo que no se copie aquí queda inconsultable después.
                const { data: signupData, error: signupError } = await external
                    .from("partner_signups")
                    .select("id, company, contact_name, city, email, whatsapp, partner_type, active_clients, fit, web_profile, potential_client, source_page, created_at, payout_bank, payout_account_number, payout_payment_link")
                    .eq("id", partnerSignupId)
                    .maybeSingle();
                if (signupError) throw new Error(signupError.message);
                const signup = signupData as PartnerSignupRow | null;
                if (!signup) throw new Error("No se encontró ese registro de partner.");

                // Gate 2026-11-09 (reescrito, §10): no se puede vincular un signup
                // hasta que el admin confirme que Simplia ya se reunió con el
                // negocio referido y que se suscribió — defensa en profundidad, la
                // UI ya deshabilita "Vincular" pero esta función nunca confía solo
                // en eso. Es un gate DISTINTO del perfil público (§8), que ya no
                // condiciona vincular. Ver docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md §10.
                const { data: contactData, error: contactError } = await supabase
                    .from("partner_contact_decisions")
                    .select("decision")
                    .eq("partner_signup_id", partnerSignupId)
                    .maybeSingle();
                if (contactError) throw new Error(contactError.message);
                const contactDecision = cleanText((contactData as UnknownRecord | null)?.decision);
                if (contactDecision !== "approved") {
                    throw new Error("Confirma primero que Simplia ya se reunió con el negocio referido y que se suscribió (\"Nuevos registros\" → Decidir contacto) antes de vincular.");
                }

                const { data: inserted, error: insertError } = await supabase
                    .from("partner_referrals")
                    .insert(asInsert<PublicInsert<"partner_referrals">>({
                        organization_id: organizationId,
                        partner_signup_id: partnerSignupId,
                        partner_company: signup.company,
                        partner_contact_name: signup.contact_name,
                        partner_city: signup.city ?? null,
                        partner_email: signup.email,
                        partner_whatsapp: signup.whatsapp ?? null,
                        partner_type: signup.partner_type ?? null,
                        partner_active_clients: signup.active_clients ?? null,
                        partner_fit: signup.fit ?? null,
                        partner_web_profile: signup.web_profile ?? null,
                        partner_potential_client: signup.potential_client ?? null,
                        partner_source_page: signup.source_page ?? null,
                        partner_signup_created_at: signup.created_at ?? null,
                        partner_payout_bank: signup.payout_bank ?? null,
                        partner_payout_account_number: signup.payout_account_number ?? null,
                        partner_payout_payment_link: signup.payout_payment_link ?? null,
                        linked_by: profile.userId,
                        linked_note: linkedNote,
                    }))
                    .select("*")
                    .single();
                if (insertError) {
                    if ((insertError as { code?: string }).code === "23505") {
                        throw new Error("Ese negocio o ese partner ya están vinculados a otro registro.");
                    }
                    throw new Error(insertError.message);
                }

                await logAuditEvent(supabase, {
                    actorUserId: profile.userId,
                    action: "partner_referral.linked",
                    resourceType: "partner_referral",
                    resourceId: cleanText((inserted as UnknownRecord).id),
                    organizationId,
                    newValue: { organizationId, partnerSignupId, partnerCompany: signup.company },
                    riskLevel: "N1",
                    ip: resolveClientIp(req),
                });

                return jsonResponse({ ok: true, referral: inserted });
            }

            // Re-lee el signup externo y vuelve a escribir el snapshot completo —
            // el mismo copiado que admin_link_partner_referral hace al vincular,
            // pero como UPDATE. Necesario porque el snapshot es deliberadamente
            // de una sola vez (nunca se vuelve a leer el proyecto externo solo),
            // así que un partner que llena sus datos de cobro DESPUÉS de quedar
            // vinculado queda con esos campos en null para siempre — encontrado
            // en vivo 2026-09-15 (Test 1: banco/cuenta llenados después de
            // vincular, la ficha seguía mostrando "—"). Sin step-up: no mueve
            // dinero, mismo nivel de confianza que admin_link_partner_referral.
            if (action === "admin_refresh_partner_referral_snapshot") {
                const referralId = cleanText(body.referralId);
                if (!referralId) throw new Error("Falta el referido de partner.");

                const { data: existing, error: existingError } = await supabase
                    .from("partner_referrals")
                    .select("id, partner_signup_id")
                    .eq("id", referralId)
                    .maybeSingle();
                if (existingError) throw new Error(existingError.message);
                if (!existing) throw new Error("No se encontró ese referido de partner.");
                const partnerSignupId = cleanText((existing as UnknownRecord).partner_signup_id);

                const external = await partnerNetworkClient(supabase);
                const { data: signupData, error: signupError } = await external
                    .from("partner_signups")
                    .select("id, company, contact_name, city, email, whatsapp, partner_type, active_clients, fit, web_profile, potential_client, payout_bank, payout_account_number, payout_payment_link")
                    .eq("id", partnerSignupId)
                    .maybeSingle();
                if (signupError) throw new Error(signupError.message);
                const signup = signupData as PartnerSignupRow | null;
                if (!signup) throw new Error("Ese registro ya no existe en el proyecto externo del partner.");

                const { data: updated, error: updateError } = await supabase
                    .from("partner_referrals")
                    .update(asInsert<PublicUpdate<"partner_referrals">>({
                        partner_company: signup.company,
                        partner_contact_name: signup.contact_name,
                        partner_city: signup.city ?? null,
                        partner_email: signup.email,
                        partner_whatsapp: signup.whatsapp ?? null,
                        partner_type: signup.partner_type ?? null,
                        partner_active_clients: signup.active_clients ?? null,
                        partner_fit: signup.fit ?? null,
                        partner_web_profile: signup.web_profile ?? null,
                        partner_potential_client: signup.potential_client ?? null,
                        partner_payout_bank: signup.payout_bank ?? null,
                        partner_payout_account_number: signup.payout_account_number ?? null,
                        partner_payout_payment_link: signup.payout_payment_link ?? null,
                    }))
                    .eq("id", referralId)
                    .select("*")
                    .single();
                if (updateError) throw new Error(updateError.message);

                await logAuditEvent(supabase, {
                    actorUserId: profile.userId,
                    action: "partner_referral.snapshot_refreshed",
                    resourceType: "partner_referral",
                    resourceId: referralId,
                    riskLevel: "N1",
                    ip: resolveClientIp(req),
                });

                return jsonResponse({ ok: true, referral: updated });
            }

            if (action === "admin_list_partner_referrals") {
                const { data, error } = await supabase
                    .from("partner_referrals")
                    .select("*, organizations(name)")
                    .order("updated_at", { ascending: false });
                if (error) throw new Error(error.message);
                const referrals = (data ?? []) as UnknownRecord[];

                // Refleja si YA hay una decisión pedida y esperando que otra
                // persona la apruebe — sin esto, "Vinculados" seguía mostrando
                // el mismo badge de siempre después de pedir "Marcar pagado",
                // como si nada hubiera pasado; el admin no tenía forma de ver
                // que la solicitud está en /admin → Seguridad → Aprobaciones.
                const referralIds = referrals.map((row) => cleanText(row.id)).filter(Boolean);
                const pendingByReferralId = new Map<string, { approvalRequestId: string; rewardStatus: string | null }>();
                if (referralIds.length) {
                    const { data: pendingData, error: pendingError } = await supabase
                        .from("approval_requests")
                        .select("id, resource_id, payload")
                        .eq("action_type", "decide_partner_reward")
                        .eq("status", "pending")
                        .in("resource_id", referralIds);
                    if (pendingError) throw new Error(pendingError.message);
                    for (const row of (pendingData ?? []) as UnknownRecord[]) {
                        const resourceId = cleanText(row.resource_id);
                        if (!resourceId) continue;
                        const payload = (row.payload ?? {}) as UnknownRecord;
                        pendingByReferralId.set(resourceId, {
                            approvalRequestId: cleanText(row.id),
                            rewardStatus: cleanText(payload.rewardStatus) || null,
                        });
                    }
                }

                return jsonResponse({
                    ok: true,
                    referrals: referrals.map((row) => {
                        const pending = pendingByReferralId.get(cleanText(row.id)) ?? null;
                        return {
                            ...row,
                            pending_approval_request_id: pending?.approvalRequestId ?? null,
                            pending_approval_reward_status: pending?.rewardStatus ?? null,
                        };
                    }),
                });
            }

            // Comprobante de la transferencia — mismo patrón de dos pasos que
            // support-api::admin_create_attachment_upload (signed upload URL, el
            // cliente sube directo a Storage, nunca pasa por esta función) y
            // lead_payment_proofs (misma idea, otro dominio). La ruta resultante
            // se congela en el payload de admin_request_partner_reward_decision,
            // nunca se confía en el cliente para volver a mandarla luego.
            if (action === "admin_create_partner_reward_proof_upload") {
                const referralId = cleanText(body.referralId);
                const fileName = cleanText(body.fileName).slice(0, 200).replace(/[^a-zA-Z0-9._-]/g, "-");
                const contentType = cleanText(body.contentType);
                const sizeBytes = Number(body.sizeBytes);
                if (!referralId) throw new Error("Falta el referido de partner.");
                if (!fileName || !PROOF_ALLOWED_CONTENT_TYPES.has(contentType) || !Number.isFinite(sizeBytes) || sizeBytes < 1 || sizeBytes > PROOF_MAX_BYTES) {
                    throw new Error("Comprobante inválido. Usa PNG, JPG o PDF de hasta 5 MB.");
                }
                const { data: referral, error: referralError } = await supabase
                    .from("partner_referrals")
                    .select("id")
                    .eq("id", referralId)
                    .maybeSingle();
                if (referralError) throw new Error(referralError.message);
                if (!referral) throw new Error("No se encontró ese referido de partner.");

                const storagePath = `${referralId}/${crypto.randomUUID()}-${fileName}`;
                const { data, error } = await supabase.storage.from("partner-reward-proofs").createSignedUploadUrl(storagePath);
                if (error) throw new Error(error.message);
                return jsonResponse({ ok: true, storagePath, token: data.token });
            }

            if (action === "admin_get_partner_reward_proof_url") {
                // Acepta storagePath directo (para el diálogo de Aprobaciones,
                // que solo tiene el payload CONGELADO de una solicitud aún
                // pendiente — antes de aprobar, partner_referrals.reward_proof_path
                // todavía es null, así que buscar por referralId ahí fallaba
                // con "Este referido todavía no tiene comprobante de pago." aun
                // cuando el comprobante sí existía en Storage) o referralId
                // (comportamiento original, para "Vinculados" tras ya aprobado).
                const explicitStoragePath = cleanText(body.storagePath);
                let storagePath = explicitStoragePath;
                if (!storagePath) {
                    const referralId = cleanText(body.referralId);
                    if (!referralId) throw new Error("Falta el referido de partner.");
                    const { data: referral, error: referralError } = await supabase
                        .from("partner_referrals")
                        .select("reward_proof_path")
                        .eq("id", referralId)
                        .maybeSingle();
                    if (referralError) throw new Error(referralError.message);
                    storagePath = cleanText((referral as UnknownRecord | null)?.reward_proof_path);
                }
                if (!storagePath) throw new Error("Este referido todavía no tiene comprobante de pago.");
                const { data, error } = await supabase.storage.from("partner-reward-proofs").createSignedUrl(storagePath, 300);
                if (error) throw new Error(error.message);
                return jsonResponse({ ok: true, url: data.signedUrl });
            }

            if (action === "admin_request_partner_reward_decision") {
                const referralId = cleanText(body.referralId);
                const rewardStatus = cleanText(body.rewardStatus);
                const rewardAmountUsd = body.rewardAmountUsd === undefined || body.rewardAmountUsd === null
                    ? null
                    : Number(body.rewardAmountUsd);
                const decisionNote = cleanText(body.decisionNote) || null;
                const rewardProofPath = cleanText(body.rewardProofPath) || null;
                const stepUpChallengeId = cleanText(body.stepUpChallengeId);
                const reason = cleanText(body.reason);

                if (!referralId) throw new Error("Falta el referido de partner.");
                if (!REWARD_DECISION_STATUSES.has(rewardStatus)) throw new Error("Decisión de recompensa inválida.");
                if (rewardStatus === "paid" && !rewardProofPath) {
                    throw new Error("Sube el comprobante de la transferencia antes de marcar la recompensa como pagada.");
                }
                if (!stepUpChallengeId) throw new Error("Falta la reautenticación reforzada para esta acción.");
                if (reason.length < 4) throw new Error("Debes indicar el motivo (mínimo 4 caracteres).");

                const payload = { rewardStatus, rewardAmountUsd, decisionNote, rewardProofPath };
                await requireVerifiedStepUp(supabase, profile.userId, stepUpChallengeId, {
                    actionType: "decide_partner_reward",
                    resourceType: "partner_referral",
                    resourceId: referralId,
                    payload,
                });

                const request = await createApprovalRequest(supabase, profile.userId, {
                    actionType: "decide_partner_reward",
                    resourceType: "partner_referral",
                    resourceId: referralId,
                    payload,
                    riskLevel: "N2",
                    reason,
                    requestStepUpChallengeId: stepUpChallengeId,
                });

                await logAuditEvent(supabase, {
                    actorUserId: profile.userId,
                    action: "partner_referral.reward_decision_requested",
                    resourceType: "partner_referral",
                    resourceId: referralId,
                    newValue: payload,
                    reason,
                    riskLevel: "N2",
                    approvalRequestId: request.approvalRequestId,
                    ip: resolveClientIp(req),
                });

                return jsonResponse({ ok: true, pending: true, ...request });
            }

            if (action === "admin_decide_approval_request") {
                const approvalRequestId = cleanText(body.approvalRequestId);
                const decision = cleanText(body.decision);
                const stepUpChallengeId = cleanText(body.stepUpChallengeId);
                if (!approvalRequestId) throw new Error("Falta la solicitud de aprobación.");
                if (decision !== "approved" && decision !== "rejected") throw new Error("Decisión inválida.");
                if (!stepUpChallengeId) throw new Error("Falta la reautenticación reforzada para esta acción.");
                await requireVerifiedStepUp(supabase, profile.userId, stepUpChallengeId, {
                    actionType: "decide_approval_request",
                    resourceType: "approval_request",
                    resourceId: approvalRequestId,
                    payload: { decision },
                });

                const result = await decideApprovalRequest(supabase, profile.userId, { approvalRequestId, decision }, req);
                const isBootstrap = Boolean((result as UnknownRecord).selfApprovedBootstrap);
                await logAuditEvent(supabase, {
                    actorUserId: profile.userId,
                    action: isBootstrap ? `approval_request.self_approved_bootstrap_${decision}` : `approval_request.${decision}`,
                    resourceType: "approval_request",
                    resourceId: approvalRequestId,
                    newValue: result,
                    riskLevel: isBootstrap ? "N3" : "N2",
                    approvalRequestId,
                    ip: resolveClientIp(req),
                });
                return jsonResponse({ ok: true, ...result });
            }
        }

        return jsonResponse({ ok: false, error: `Acción no manejada: ${action}` }, { status: 400 });
    } catch (error) {
        const status = Number((error as { status?: number })?.status || 500);
        return jsonResponse({ ok: false, error: errorMessage(error) }, { status });
    }
});
