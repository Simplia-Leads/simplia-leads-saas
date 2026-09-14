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
import { hasExpectedServiceRoleClaims } from "../_shared/service-role-jwt.ts";
import { recordCronHeartbeat } from "../_shared/cron-heartbeat.ts";
import { resolveAdminNotificationEmails } from "../_shared/admin-notification-email.ts";
import { getResendEnv, renderSimpliaEmail, sendResendEmail } from "../_shared/resend.ts";

// Programa de partners — Fase 1 (alcance acotado, ver
// docs/admin/PARTNERS_PROGRAMA_REFERIDOS.md): vincular un negocio a un
// partner a mano, detectar cuando ese negocio completa su 2º mes pagado,
// avisar al staff, y dejar que el staff decida a mano pagar/rechazar
// (maker/checker, mueve dinero real hacia un tercero externo).
//
// Los registros de partners (`partner_signups`) viven en OTRO proyecto de
// Supabase (bojwhgsmqfybvrikrowp, landing pública separada) — esta función
// es la ÚNICA que habla con ese proyecto, y solo para LEER signups nuevos
// sin vincular. Todo lo demás (detección del 2º mes, decisión de
// recompensa, correos) trabaja exclusivamente contra `partner_referrals`
// (proyecto principal), que guarda un snapshot cacheado del partner al
// vincular — así un problema en el proyecto externo nunca bloquea la
// detección de recompensas ni el envío de un correo a un partner ya vinculado.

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
}

const ADMIN_ACTIONS = new Set([
    "admin_list_partner_signups",
    "admin_search_organizations",
    "admin_link_partner_referral",
    "admin_list_partner_referrals",
    "admin_request_partner_reward_decision",
    "admin_decide_approval_request",
]);

// Cron diario (partner-rewards-second-period-scan), autenticado por su
// propio bearer service_role — NUNCA por ADMIN_ACTIONS. Ver
// hasExpectedServiceRoleClaims más abajo, mismo patrón que
// payments-onboarding-api::generate_pending_invoices.
const CRON_ACTIONS = new Set(["cron_flag_second_paid_period"]);

// Fase D del RBAC interno, docs/admin/RBAC_INTERNO_SIMPLIALEADS.md — cada
// admin_* DEBE aparecer aquí, o queda sin restricción por omisión.
const PARTNERS_ADMIN_ACTION_CAPABILITIES: Record<string, InternalCapability[]> = {
    admin_list_partner_signups: ["manage_partners"],
    admin_search_organizations: ["manage_partners"],
    admin_link_partner_referral: ["manage_partners"],
    admin_list_partner_referrals: ["manage_partners"],
    admin_request_partner_reward_decision: ["manage_partners"],
    admin_decide_approval_request: ["approve_critical_action"],
};

const REWARD_DECISION_STATUSES = new Set(["pending_payment", "paid", "rejected"]);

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
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) throw new Error("SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY son obligatorios.");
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

const sendSecondPeriodFlaggedAlert = async (params: {
    to: string[];
    organizationName: string;
    partnerCompany: string;
    periodStart: string;
}) => {
    const resendEnv = getResendEnv();
    if (!resendEnv || !params.to.length) return;
    await sendResendEmail({
        apiKey: resendEnv.apiKey,
        from: resendEnv.from,
        to: params.to,
        subject: `[SimpliaLeads][Partners] ${params.organizationName} completó su 2º mes pagado`,
        html: renderSimpliaEmail({
            templateId: "PARTNER-REWARD-FLAGGED-INTERNAL",
            audience: "internal",
            senderRole: "operations",
            brandMode: "internal",
            preheader: "Un negocio referido por un partner completó su 2º mes pagado.",
            eyebrow: "PARTNERS · RECOMPENSA PENDIENTE",
            title: "Hay una recompensa de partner por decidir",
            paragraphsHtml: [
                `<strong>Negocio:</strong> ${escapeHtml(params.organizationName)}`,
                `<strong>Partner:</strong> ${escapeHtml(params.partnerCompany)}`,
                `Completó su 2º período pagado (${escapeHtml(params.periodStart)}). Decide desde /admin → Partners si corresponde pagar la recompensa.`,
            ],
        }),
    });
};

const PARTNER_REWARD_EMAIL_COPY: Record<string, { templateId: string; subject: string; title: string; paragraph: string }> = {
    pending_payment: {
        templateId: "PARTNER-REWARD-PENDING-PAYMENT",
        subject: "Tu recompensa de SimpliaLeads está en camino",
        title: "Tu recompensa está en camino",
        paragraph: "Confirmamos que el negocio que nos presentaste ya cumple los requisitos del programa de partners y tu recompensa fue aprobada. En los próximos días recibirás el pago.",
    },
    paid: {
        templateId: "PARTNER-REWARD-PAID",
        subject: "Tu recompensa de SimpliaLeads fue pagada",
        title: "Tu recompensa fue pagada",
        paragraph: "Tu recompensa por el negocio que nos presentaste ya fue pagada. ¡Gracias por confiar en SimpliaLeads!",
    },
    rejected: {
        templateId: "PARTNER-REWARD-REJECTED",
        subject: "Sobre tu recompensa de SimpliaLeads",
        title: "Tu recompensa no fue aprobada",
        paragraph: "Revisamos el negocio que nos presentaste y, en este caso, no cumple los requisitos para la recompensa del programa de partners.",
    },
};

const sendPartnerDecisionEmail = async (params: {
    to: string;
    partnerContactName: string;
    rewardStatus: string;
}) => {
    const copy = PARTNER_REWARD_EMAIL_COPY[params.rewardStatus];
    if (!copy || !params.to) return;
    const resendEnv = getResendEnv();
    if (!resendEnv) return;
    await sendResendEmail({
        apiKey: resendEnv.apiKey,
        from: resendEnv.from,
        to: [params.to],
        subject: copy.subject,
        html: renderSimpliaEmail({
            templateId: copy.templateId,
            audience: "customer",
            senderRole: "default",
            brandMode: "customer",
            preheader: copy.paragraph,
            eyebrow: "PROGRAMA DE PARTNERS",
            title: copy.title,
            paragraphsHtml: [
                `Hola ${escapeHtml(params.partnerContactName) || "👋"},`,
                copy.paragraph,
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
        .select("id, partner_email, partner_contact_name")
        .eq("id", referralId)
        .maybeSingle();
    if (referralError) throw new Error(referralError.message);
    const referral = referralData as UnknownRecord | null;
    if (!referral) throw new Error("No se encontró el referido de partner.");

    const rewardAmountRaw = (payload as UnknownRecord).rewardAmountUsd;
    const rewardAmountUsd = rewardAmountRaw === null || rewardAmountRaw === undefined ? null : Number(rewardAmountRaw);
    const decisionNote = cleanText((payload as UnknownRecord).decisionNote) || null;

    const { error: updateError } = await supabase
        .from("partner_referrals")
        .update(asInsert<PublicUpdate<"partner_referrals">>({
            reward_status: rewardStatus as Database["public"]["Enums"]["partner_reward_status"],
            reward_amount_usd: rewardAmountUsd,
            decision_note: decisionNote,
            decided_at: new Date().toISOString(),
            decided_by: requestedBy,
        }))
        .eq("id", referralId);
    if (updateError) throw new Error(updateError.message);

    try {
        await sendPartnerDecisionEmail({
            to: cleanText(referral.partner_email),
            partnerContactName: cleanText(referral.partner_contact_name),
            rewardStatus,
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
            const supabaseUrl = cleanText(Deno.env.get("SUPABASE_URL"));
            const bearer = cleanText(req.headers.get("Authorization")).replace(/^Bearer\s+/i, "");
            const projectRef = (() => {
                try {
                    return new URL(supabaseUrl).hostname.split(".")[0] || "";
                } catch {
                    return "";
                }
            })();
            const isServiceRole = Boolean(bearer)
                && hasExpectedServiceRoleClaims(bearer, `${supabaseUrl.replace(/\/+$/, "")}/auth/v1`, projectRef);
            if (!isServiceRole) {
                return jsonResponse({ ok: false, error: "El cron requiere el bearer de servicio dedicado." }, { status: 401 });
            }

            if (action === "cron_flag_second_paid_period") {
                let flagged = 0;
                let emailErrors = 0;
                try {
                    const { data: candidates, error: candidatesError } = await supabase.rpc("partner_referrals_pending_second_period_flag");
                    if (candidatesError) throw new Error(candidatesError.message);

                    for (const row of (candidates ?? []) as UnknownRecord[]) {
                        const referralId = cleanText(row.referral_id);
                        if (!referralId) continue;
                        const { data: claimedData, error: claimError } = await supabase
                            .from("partner_referrals")
                            .update(asInsert<PublicUpdate<"partner_referrals">>({
                                reward_status: "flagged",
                                second_period_flagged_at: new Date().toISOString(),
                                second_period_billing_period_id: cleanText(row.billing_period_id) || null,
                            }))
                            .eq("id", referralId)
                            .is("second_period_flagged_at", null)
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
                            await sendSecondPeriodFlaggedAlert({
                                to: recipients,
                                organizationName: cleanText((orgData as UnknownRecord | null)?.name) || "(negocio sin nombre)",
                                partnerCompany: cleanText(claimed.partner_company),
                                periodStart: cleanText(row.period_start),
                            });
                        } catch (mailError) {
                            emailErrors++;
                            console.error("partners-api: no se pudo enviar el aviso interno de 2º período pagado", errorMessage(mailError));
                        }

                        await logAuditEvent(supabase, {
                            actorUserId: null,
                            action: "partner_referral.second_period_flagged",
                            resourceType: "partner_referral",
                            resourceId: referralId,
                            riskLevel: "N1",
                        });
                    }

                    await recordCronHeartbeat(supabase, "partner-rewards-second-period-scan", 1440, true, null, { flagged, emailErrors });
                    return jsonResponse({ ok: true, flagged, emailErrors });
                } catch (scanError) {
                    const message = errorMessage(scanError);
                    await recordCronHeartbeat(supabase, "partner-rewards-second-period-scan", 1440, false, message).catch(() => { /* nunca tapar el error real */ });
                    throw scanError;
                }
            }
        }

        if (ADMIN_ACTIONS.has(action)) {
            const profile = await requirePlatformAdmin(supabase, req);
            requireCapabilityForAction(await resolveEffectiveCapabilities(supabase, profile.userId), action, PARTNERS_ADMIN_ACTION_CAPABILITIES);

            if (action === "admin_list_partner_signups") {
                const external = await partnerNetworkClient(supabase);
                const { data: signupsData, error: signupsError } = await external
                    .from("partner_signups")
                    .select("id, company, contact_name, city, email, whatsapp, partner_type, active_clients, fit, web_profile, potential_client, accepted_privacy, source_page, created_at")
                    .order("created_at", { ascending: false })
                    .limit(200);
                if (signupsError) throw new Error(signupsError.message);
                const signups = (signupsData ?? []) as PartnerSignupRow[];

                const signupIds = signups.map((row) => row.id);
                const linkedIds = new Set<string>();
                if (signupIds.length) {
                    const { data: linkedData, error: linkedError } = await supabase
                        .from("partner_referrals")
                        .select("partner_signup_id")
                        .in("partner_signup_id", signupIds);
                    if (linkedError) throw new Error(linkedError.message);
                    for (const row of (linkedData ?? []) as UnknownRecord[]) linkedIds.add(cleanText(row.partner_signup_id));
                }

                return jsonResponse({
                    ok: true,
                    signups: signups.map((row) => ({ ...row, linked: linkedIds.has(row.id) })),
                });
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
                const { data: signupData, error: signupError } = await external
                    .from("partner_signups")
                    .select("id, company, contact_name, email, whatsapp")
                    .eq("id", partnerSignupId)
                    .maybeSingle();
                if (signupError) throw new Error(signupError.message);
                const signup = signupData as PartnerSignupRow | null;
                if (!signup) throw new Error("No se encontró ese registro de partner.");

                const { data: inserted, error: insertError } = await supabase
                    .from("partner_referrals")
                    .insert(asInsert<PublicInsert<"partner_referrals">>({
                        organization_id: organizationId,
                        partner_signup_id: partnerSignupId,
                        partner_company: signup.company,
                        partner_contact_name: signup.contact_name,
                        partner_email: signup.email,
                        partner_whatsapp: signup.whatsapp ?? null,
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

            if (action === "admin_list_partner_referrals") {
                const { data, error } = await supabase
                    .from("partner_referrals")
                    .select("*, organizations(name)")
                    .order("updated_at", { ascending: false });
                if (error) throw new Error(error.message);
                return jsonResponse({ ok: true, referrals: data ?? [] });
            }

            if (action === "admin_request_partner_reward_decision") {
                const referralId = cleanText(body.referralId);
                const rewardStatus = cleanText(body.rewardStatus);
                const rewardAmountUsd = body.rewardAmountUsd === undefined || body.rewardAmountUsd === null
                    ? null
                    : Number(body.rewardAmountUsd);
                const decisionNote = cleanText(body.decisionNote) || null;
                const stepUpChallengeId = cleanText(body.stepUpChallengeId);
                const reason = cleanText(body.reason);

                if (!referralId) throw new Error("Falta el referido de partner.");
                if (!REWARD_DECISION_STATUSES.has(rewardStatus)) throw new Error("Decisión de recompensa inválida.");
                if (!stepUpChallengeId) throw new Error("Falta la reautenticación reforzada para esta acción.");
                if (reason.length < 4) throw new Error("Debes indicar el motivo (mínimo 4 caracteres).");

                const payload = { rewardStatus, rewardAmountUsd, decisionNote };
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
