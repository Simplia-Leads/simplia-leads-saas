import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database, Json } from "../_shared/database.types.ts";
import { hasEmailCredentials, renderSimpliaEmail, sendSimpliaEmail } from "../_shared/ses-email.ts";
import { isServiceRoleRequest } from "../_shared/service-role-auth.ts";
import { parsePurgeStorageTargets } from "../_shared/organization-purge.ts";
import { recordCronHeartbeat } from "../_shared/cron-heartbeat.ts";

type UnknownRecord = Record<string, unknown>;
type SupabaseClient = ReturnType<typeof createClient<Database>>;

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// Columnas jsonb: el contenido es JSON válido por construcción, pero viene
// de UnknownRecord y el compilador no puede demostrarlo. Un único punto de
// conversión explícito es preferible a sembrar casts en cada insert.
const toJson = (value: unknown) => value as Json;

const cleanText = (value: unknown) => String(value ?? "").trim();
const errorMessage = (error: unknown) =>
    error instanceof Error ? error.message : cleanText(error) || "Error desconocido";

const jsonResponse = (payload: UnknownRecord, status = 200) =>
    new Response(JSON.stringify(payload), {
        status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

const removeStoragePaths = async (
    supabase: SupabaseClient,
    bucket: string,
    paths: string[],
) => {
    const unique = Array.from(new Set(paths.map(cleanText).filter(Boolean)));
    for (let index = 0; index < unique.length; index += 100) {
        const { error } = await supabase.storage.from(bucket).remove(unique.slice(index, index + 100));
        if (error) throw new Error(`No se pudo limpiar storage ${bucket}: ${error.message}`);
    }
    return unique.length;
};

const removeSimpliaChatwootWebhooks = async (params: {
    baseUrl: string;
    accountId: number;
    apiToken: string;
    targetUrls: string[];
}) => {
    const response = await fetch(
        `${params.baseUrl.replace(/\/$/, "")}/api/v1/accounts/${params.accountId}/webhooks`,
        {
            headers: { api_access_token: params.apiToken },
            signal: AbortSignal.timeout(15_000),
        },
    );
    if (!response.ok) throw new Error(`Chatwoot devolvió HTTP ${response.status} al listar webhooks.`);
    const payload = await response.json().catch(() => ({})) as UnknownRecord;
    const webhooks = (
        ((payload.payload as UnknownRecord | undefined)?.webhooks ?? payload) as unknown
    );
    const rows = Array.isArray(webhooks) ? webhooks as UnknownRecord[] : [];
    const targets = new Set(params.targetUrls.filter(Boolean));
    let deleted = 0;
    for (const webhook of rows) {
        const name = cleanText(webhook.name);
        const url = cleanText(webhook.url);
        const id = cleanText(webhook.id);
        if (!id || (!targets.has(url) && !name.toLowerCase().startsWith("simplialeads"))) continue;
        const deleteResponse = await fetch(
            `${params.baseUrl.replace(/\/$/, "")}/api/v1/accounts/${params.accountId}/webhooks/${id}`,
            {
                method: "DELETE",
                headers: { api_access_token: params.apiToken },
                signal: AbortSignal.timeout(15_000),
            },
        );
        if (!deleteResponse.ok && deleteResponse.status !== 404) {
            throw new Error(`Chatwoot devolvió HTTP ${deleteResponse.status} al retirar un webhook.`);
        }
        deleted += 1;
    }
    return deleted;
};

const sendLifecycleReminders = async (supabase: SupabaseClient) => {
    if (!hasEmailCredentials()) return 0;
    const { data: setting } = await supabase
        .from("billing_settings")
        .select("value")
        .eq("key", "free_trial")
        .maybeSingle();
    const config = ((setting as UnknownRecord | null)?.value ?? {}) as UnknownRecord;
    const { data: bankAccount } = await supabase
        .from("payment_bank_accounts")
        .select("bank_name,account_type,account_number,holder_name,holder_tax_id,email,phone")
        .eq("is_active", true)
        .order("sort_order")
        .limit(1)
        .maybeSingle();
    const rules = [
        {
            templateId: "ONB-REMINDER",
            status: "onboarding",
            dueField: "onboarding_due_at",
            sentKey: "onboarding_reminders_sent",
            thresholds: Array.isArray(config.onboarding_reminder_hours) ? config.onboarding_reminder_hours : [72, 24],
            subject: "Completa la configuración inicial de tu negocio",
            title: "Continúa la configuración inicial",
            ctaPath: "/configuracion-inicial",
        },
        {
            templateId: "TRL-ENDING",
            status: "trial_active",
            dueField: "trial_ends_at",
            sentKey: "trial_reminders_sent",
            thresholds: Array.isArray(config.trial_reminder_hours) ? config.trial_reminder_hours : [48, 24],
            subject: "Tu prueba está por finalizar",
            title: "Elige un plan para continuar",
            ctaPath: "/ajustes/elegir-plan",
        },
        {
            templateId: "TRL-PAYMENT-DUE",
            status: "payment_due",
            dueField: "payment_grace_ends_at",
            sentKey: "grace_reminders_sent",
            thresholds: Array.isArray(config.grace_reminder_hours) ? config.grace_reminder_hours : [6],
            subject: "Activa tu plan para conservar la información",
            title: "Completa el pago dentro del plazo de protección",
            ctaPath: "/ajustes/elegir-plan",
        },
    ] as const;
    const appBaseUrl = cleanText(Deno.env.get("APP_BASE_URL")).replace(/\/$/, "");
    let sent = 0;
    for (const rule of rules) {
        // No enviar urgencias de pago a una pantalla que ahora dice «Próximamente».
        if (Deno.env.get("CUSTOMER_PAYMENT_COLLECTION_ENABLED") !== "true" && rule.status !== "onboarding") continue;
        const { data: rows } = await supabase
            .from("organization_trials")
            .select("organization_id,metadata,onboarding_due_at,trial_ends_at,payment_grace_ends_at,organizations(name)")
            .eq("status", rule.status)
            .not(rule.dueField, "is", null);
        for (const rawRow of (rows ?? []) as UnknownRecord[]) {
            const row = rawRow as UnknownRecord;
            const dueAt = cleanText(row[rule.dueField]);
            if (!dueAt) continue;
            const remainingHours = (new Date(dueAt).getTime() - Date.now()) / 3_600_000;
            const metadata = (row.metadata ?? {}) as UnknownRecord;
            const sentThresholds = Array.isArray(metadata[rule.sentKey])
                ? metadata[rule.sentKey] as unknown[]
                : [];
            const threshold = (rule.thresholds as unknown[])
                .map(Number)
                .filter((value) => value > 0 && remainingHours > 0 && remainingHours <= value)
                .sort((a, b) => a - b)
                .find((value) => !sentThresholds.map(Number).includes(value));
            if (!threshold) continue;

            const { data: owner } = await supabase
                .from("organization_members")
                .select("user_id")
                .eq("organization_id", cleanText(row.organization_id))
                .eq("role", "company_owner")
                .limit(1)
                .maybeSingle();
            const ownerUserId = cleanText((owner as UnknownRecord | null)?.user_id);
            const { data: ownerProfile } = ownerUserId
                ? await supabase.from("user_profiles").select("email").eq("id", ownerUserId).maybeSingle()
                : { data: null };
            const email = cleanText((ownerProfile as UnknownRecord | null)?.email);
            if (!email) continue;
            const organizationName = cleanText((row.organizations as UnknownRecord | null)?.name) || "tu negocio";
            const paragraphsHtml = [
                `A <strong>${organizationName}</strong> le quedan aproximadamente <strong>${Math.ceil(remainingHours)} horas</strong>.`,
                `La fecha límite calculada por el servidor es <strong>${new Date(dueAt).toLocaleString("es-EC", { timeZone: "America/Guayaquil" })}</strong>.`,
            ];
            if (rule.status === "payment_due" && bankAccount) {
                const bank = bankAccount as UnknownRecord;
                paragraphsHtml.push(
                    `<strong>Transferencia:</strong> ${cleanText(bank.bank_name)} · ${cleanText(bank.account_type)} · cuenta ${cleanText(bank.account_number)} · ${cleanText(bank.holder_name)} · RUC ${cleanText(bank.holder_tax_id)} · ${cleanText(bank.email)} · ${cleanText(bank.phone)}.`,
                );
            }
            await sendSimpliaEmail({
                role: "default",
                to: [email],
                subject: `${rule.subject} — ${organizationName}`,
                html: renderSimpliaEmail({
                    templateId: rule.templateId,
                    audience: "customer",
                    preheader: `Quedan aproximadamente ${Math.ceil(remainingHours)} horas para completar la acción.`,
                    eyebrow: rule.status === "onboarding" ? "CONFIGURACIÓN INICIAL" : "ESTADO DE TU PRUEBA",
                    brandMode: "customer",
                    title: rule.title,
                    paragraphsHtml,
                    ...(appBaseUrl ? { cta: { label: "Continuar en SimpliaLeads", url: `${appBaseUrl}${rule.ctaPath}` } } : {}),
                }),
            });
            await supabase
                .from("organization_trials")
                .update({ metadata: toJson({ ...metadata, [rule.sentKey]: [...sentThresholds, threshold] }) })
                .eq("organization_id", cleanText(row.organization_id));
            sent += 1;
        }
    }
    return sent;
};

const cleanupStaleCheckoutRequests = async (supabase: SupabaseClient) => {
    const nowIso = new Date().toISOString();
    const retentionCutoff = new Date(Date.now() - 90 * 86_400_000).toISOString();
    const expirableStatuses = [
        "checkout_created",
        "terms_accepted",
        "awaiting_payment",
        "proof_uploaded",
        "pending_review",
        "rejected",
        "requires_information",
    ];

    const { error: expiryError } = await supabase
        .from("checkout_intents")
        .update({ status: "expired" })
        .lte("expires_at", nowIso)
        .in("status", expirableStatuses);
    if (expiryError) throw new Error(`No se pudieron expirar checkouts: ${expiryError.message}`);

    const { data: candidates, error: candidateError } = await supabase
        .from("checkout_intents")
        .select("id,metadata")
        .in("status", ["rejected", "expired", "canceled"])
        .is("converted_at", null)
        .lt("updated_at", retentionCutoff);
    if (candidateError) throw new Error(`No se pudieron listar checkouts obsoletos: ${candidateError.message}`);

    const checkoutIds = ((candidates ?? []) as UnknownRecord[])
        .filter((row) => !cleanText((row.metadata as UnknownRecord | null)?.pii_anonymized_at))
        .map((row) => cleanText(row.id))
        .filter(Boolean);

    let deletedStorageObjects = 0;
    if (checkoutIds.length > 0) {
        const { data: proofs, error: proofError } = await supabase
            .from("payment_proofs")
            .select("storage_bucket,storage_path")
            .in("checkout_intent_id", checkoutIds);
        if (proofError) throw new Error(`No se pudieron listar comprobantes obsoletos: ${proofError.message}`);

        const proofBuckets = new Map<string, string[]>();
        for (const proof of (proofs ?? []) as UnknownRecord[]) {
            const bucket = cleanText(proof.storage_bucket) || "payment-proofs";
            proofBuckets.set(bucket, [...(proofBuckets.get(bucket) ?? []), cleanText(proof.storage_path)]);
        }
        for (const [bucket, paths] of proofBuckets) {
            deletedStorageObjects += await removeStoragePaths(supabase, bucket, paths);
        }
    }

    const { data: databaseCleanup, error: cleanupError } = await supabase.rpc("cleanup_stale_checkout_requests");
    if (cleanupError) throw new Error(`No se pudo anonimizar checkouts obsoletos: ${cleanupError.message}`);

    return {
        ...((databaseCleanup ?? {}) as UnknownRecord),
        deleted_storage_objects: deletedStorageObjects,
    };
};

serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    if (req.method !== "POST") return jsonResponse({ ok: false, error: "Método no permitido." }, 405);

    const supabaseUrl = cleanText(Deno.env.get("SUPABASE_URL"));
    const serviceRoleKey = cleanText(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
    const authorization = cleanText(req.headers.get("authorization")).replace(/^Bearer\s+/i, "");
    if (!supabaseUrl || !serviceRoleKey) {
        return jsonResponse({ ok: false, error: "Falta configuración de Supabase." }, 500);
    }
    // The Edge gateway verifies the JWT signature before invoking this
    // function. Checking the signed service-role claim keeps pg_cron working
    // across automatic key rotations while still rejecting user JWTs.
    if (!isServiceRoleRequest(authorization, serviceRoleKey)) {
        return jsonResponse({ ok: false, error: "No autorizado." }, 401);
    }

    const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
    const body = await req.json().catch(() => ({})) as UnknownRecord;
    const forcedOrganizationId = cleanText(body.organization_id);
    const forceAdmin = body.force_admin === true;

    try {
        const { data: trialSetting, error: trialSettingError } = await supabase
            .from("billing_settings")
            .select("value")
            .eq("key", "free_trial")
            .maybeSingle();
        if (trialSettingError) throw new Error(trialSettingError.message);
        const trialConfig = ((trialSetting as UnknownRecord | null)?.value ?? {}) as UnknownRecord;
        const auditOnly = body.audit_only === true
            || (!forceAdmin && trialConfig.cleanup_audit_only !== false);
        const remindersSent = await sendLifecycleReminders(supabase);
        // Storage objects can only be deleted through the Storage API. The old
        // SQL-only cron attempted DELETE FROM storage.objects and was rejected
        // by Supabase's protect_delete trigger whenever a stale proof existed.
        const staleCheckoutCleanup = await cleanupStaleCheckoutRequests(supabase);

        // Las solicitudes que nunca llegaron a crear auth/org también pierden
        // su PII al vencer; el fingerprint reservado permanece bloqueado.
        const { data: staleRegistrations, error: staleError } = await supabase
            .from("trial_registration_requests")
            .select("id,email_fingerprint")
            .eq("status", "pending")
            .lte("expires_at", new Date().toISOString());
        if (staleError) throw new Error(staleError.message);
        const staleRows = (staleRegistrations ?? []) as UnknownRecord[];
        if (auditOnly) {
            for (const request of staleRows) {
                await supabase.from("trial_cleanup_events").insert({
                    organization_id: null,
                    email_fingerprint: cleanText(request.email_fingerprint) || "missing",
                    outcome: "registration_audit_candidate",
                    details: { reason: "registration_unconfirmed", pii_stored: false },
                });
            }
        } else {
            for (const request of staleRows) {
                const identityFingerprint = cleanText(request.email_fingerprint);
                if (!identityFingerprint) continue;
                await supabase
                    .from("trial_identity_registry")
                    .update({ state: "blocked", last_outcome: "registration_expired_without_account" })
                    .eq("email_fingerprint", identityFingerprint);
                await supabase.from("trial_lifecycle_events").insert({
                    identity_fingerprint: identityFingerprint,
                    event_name: "registration_abandoned",
                    details: { pii_stored: false },
                });
            }
        }
        if (staleRows.length && !auditOnly) {
            const { error } = await supabase
                .from("trial_registration_requests")
                .delete()
                .in("id", staleRows.map((row) => cleanText(row.id)));
            if (error) throw new Error(error.message);
        }

        let candidates: UnknownRecord[] = [];
        if (forcedOrganizationId && forceAdmin) {
            const { data: trial, error } = await supabase
                .from("organization_trials")
                .select("organization_id,email_fingerprint,status")
                .eq("organization_id", forcedOrganizationId)
                .maybeSingle();
            if (error) throw new Error(error.message);
            if (!trial) throw new Error("La organización no tiene una prueba.");
            candidates = [{
                ...(trial as UnknownRecord),
                reason: "admin_purge",
            }];
        } else {
            const { data, error } = await supabase.rpc("list_trial_cleanup_candidates");
            if (error) throw new Error(error.message);
            candidates = ((data ?? []) as UnknownRecord[]).filter((candidate) =>
                Deno.env.get("CUSTOMER_PAYMENT_COLLECTION_ENABLED") === "true"
                || cleanText(candidate.reason) !== "trial_unpaid");
        }

        const results: UnknownRecord[] = [];
        for (const candidate of candidates) {
            const organizationId = cleanText(candidate.organization_id);
            const reason = cleanText(candidate.reason) || "trial_expired";
            const emailFingerprint = cleanText(candidate.email_fingerprint);

            try {
                if (auditOnly) {
                    await supabase.from("trial_cleanup_events").insert({
                        organization_id: organizationId || null,
                        email_fingerprint: emailFingerprint || "missing",
                        outcome: "audit_candidate",
                        details: { reason, pii_stored: false },
                    });
                    results.push({ organizationId, auditOnly: true, wouldPurge: true, reason });
                    continue;
                }

                // Este RPC toma FOR UPDATE y vuelve a verificar que no exista
                // pago aprobado o comprobante ya enviado a revisión antes del claim.
                const { data: claimed, error: claimError } = await supabase.rpc(
                    "mark_trial_cleanup_pending",
                    { p_organization_id: organizationId, p_reason: reason },
                );
                if (claimError) throw new Error(claimError.message);
                if (!claimed) {
                    results.push({ organizationId, skipped: true, reason: "protected_by_payment_or_conversion" });
                    continue;
                }

                const [
                    { data: chatwootMapping },
                    { data: n8nMapping },
                    { data: googleCredentialMapping },
                    { data: checkouts },
                    { data: projectRows },
                    { data: supportTickets },
                ] = await Promise.all([
                    supabase.from("organization_chatwoot_accounts")
                        .select("chatwoot_account_id,chatwoot_base_url,webhook_route_token")
                        .eq("organization_id", organizationId)
                        .maybeSingle(),
                    supabase.from("integration_project_ids")
                        .select("metadata")
                        .eq("organization_id", organizationId)
                        .eq("integration", "n8n")
                        .order("updated_at", { ascending: false })
                        .limit(1)
                        .maybeSingle(),
                    supabase.from("integration_project_ids")
                        .select("external_project_id")
                        .eq("organization_id", organizationId)
                        .eq("integration", "google_calendar_oauth")
                        .order("updated_at", { ascending: false })
                        .limit(1)
                        .maybeSingle(),
                    supabase.from("checkout_intents")
                        .select("id")
                        .eq("organization_id", organizationId)
                        .eq("checkout_kind", "trial_conversion"),
                    supabase.schema("bre").from("projects")
                        .select("id")
                        .eq("organization_id", organizationId),
                    supabase.from("support_tickets")
                        .select("id")
                        .eq("organization_id", organizationId),
                ]);

                const checkoutIds = ((checkouts ?? []) as UnknownRecord[]).map((row) => cleanText(row.id));
                const projectIds = ((projectRows ?? []) as UnknownRecord[]).map((row) => cleanText(row.id));
                const ticketIds = ((supportTickets ?? []) as UnknownRecord[]).map((row) => cleanText(row.id));
                const [{ data: proofs }, { data: sourceDocs }, { data: attachments }] = await Promise.all([
                    checkoutIds.length
                        ? supabase.from("payment_proofs").select("storage_bucket,storage_path").in("checkout_intent_id", checkoutIds)
                        : Promise.resolve({ data: [] as UnknownRecord[] }),
                    projectIds.length
                        ? supabase.schema("bre").from("source_documents").select("storage_path").in("project_id", projectIds)
                        : Promise.resolve({ data: [] as UnknownRecord[] }),
                    ticketIds.length
                        ? supabase.from("support_ticket_attachments").select("storage_path").in("ticket_id", ticketIds)
                        : Promise.resolve({ data: [] as UnknownRecord[] }),
                ]);

                const externalWarnings: string[] = [];
                const googleCredentialId = cleanText(
                    (googleCredentialMapping as UnknownRecord | null)?.external_project_id,
                );
                const n8nApiKey = cleanText(Deno.env.get("N8N_API_KEY"));
                if (googleCredentialId && n8nApiKey) {
                    try {
                        const deleteCredentialResponse = await fetch(
                            `${cleanText(Deno.env.get("N8N_BASE_URL")) || "https://n8n-padre.simpliaconsulting.com"}/api/v1/credentials/${googleCredentialId}`,
                            {
                                method: "DELETE",
                                headers: { "X-N8N-API-KEY": n8nApiKey },
                                signal: AbortSignal.timeout(15_000),
                            },
                        );
                        if (!deleteCredentialResponse.ok && deleteCredentialResponse.status !== 404) {
                            externalWarnings.push("n8n_google_credential_deletion_pending");
                        }
                    } catch {
                        externalWarnings.push("n8n_google_credential_deletion_pending");
                    }
                }
                const accountId = Number((chatwootMapping as UnknownRecord | null)?.chatwoot_account_id ?? 0);
                if (accountId > 0) {
                    const { data: apiToken } = await supabase.rpc("get_organization_secret", {
                        p_organization_id: organizationId,
                        p_secret_key: "chatwoot_api_token",
                    });
                    const baseUrl = cleanText((chatwootMapping as UnknownRecord | null)?.chatwoot_base_url)
                        || cleanText(Deno.env.get("CHATWOOT_BASE_URL"))
                        || "https://app.chatwoot.com";
                    const targetUrls = [
                        `${supabaseUrl}/functions/v1/chatwoot-label-webhook`,
                        cleanText((chatwootMapping as UnknownRecord | null)?.webhook_route_token)
                            ? `${supabaseUrl}/functions/v1/chatwoot-label-webhook?integration=${encodeURIComponent(cleanText((chatwootMapping as unknown as UnknownRecord).webhook_route_token))}`
                            : "",
                        cleanText(((n8nMapping as UnknownRecord | null)?.metadata as UnknownRecord | undefined)?.webhookUrl),
                    ];
                    try {
                        if (cleanText(apiToken)) {
                            await removeSimpliaChatwootWebhooks({
                                baseUrl,
                                accountId,
                                apiToken: cleanText(apiToken),
                                targetUrls,
                            });
                        }
                    } catch {
                        externalWarnings.push("chatwoot_webhook_removal_pending");
                    }
                    // Chatwoot no expone aquí una eliminación segura de la
                    // cuenta completa: queda tarea administrativa auditada.
                    externalWarnings.push("chatwoot_account_manual_deletion_required");
                }

                const proofRows = (proofs ?? []) as UnknownRecord[];
                const proofBuckets = new Map<string, string[]>();
                for (const proof of proofRows) {
                    const bucket = cleanText(proof.storage_bucket) || "payment-proofs";
                    proofBuckets.set(bucket, [...(proofBuckets.get(bucket) ?? []), cleanText(proof.storage_path)]);
                }
                let deletedStorageObjects = 0;
                for (const [bucket, paths] of proofBuckets) {
                    deletedStorageObjects += await removeStoragePaths(supabase, bucket, paths);
                }
                deletedStorageObjects += await removeStoragePaths(
                    supabase,
                    "bre-raw",
                    ((sourceDocs ?? []) as UnknownRecord[]).map((row) => cleanText(row.storage_path)),
                );
                deletedStorageObjects += await removeStoragePaths(
                    supabase,
                    "support-attachments",
                    ((attachments ?? []) as UnknownRecord[]).map((row) => cleanText(row.storage_path)),
                );

                // No hay obligación financiera que conservar: el claim ya
                // excluyó cualquier pago aprobado o comprobante en revisión.
                if (checkoutIds.length) {
                    const { error } = await supabase.from("checkout_intents").delete().in("id", checkoutIds);
                    if (error) throw new Error(error.message);
                }
                const { error: registrationDeleteError } = await supabase
                    .from("trial_registration_requests")
                    .delete()
                    .eq("consumed_organization_id", organizationId);
                if (registrationDeleteError) throw new Error(registrationDeleteError.message);

                await supabase
                    .from("trial_identity_registry")
                    .update({
                        state: "blocked",
                        last_outcome: reason,
                        metadata: { pii_stored: false, cleanup_completed_at: new Date().toISOString() },
                    })
                    .eq("email_fingerprint", emailFingerprint);

                await supabase.from("trial_lifecycle_events").insert({
                    organization_id: organizationId,
                    identity_fingerprint: emailFingerprint,
                    event_name: "trial_purged",
                    details: { reason, pii_stored: false },
                });

                const { data: remainingStorage, error: purgeError } = await supabase.rpc(
                    "purge_organization_data",
                    { p_organization_id: organizationId },
                );
                if (purgeError) throw new Error(purgeError.message);
                // La pasada de arriba ya limpió lo que este cron conocía; el RPC
                // devuelve lo que quedaba, por bucket. Antes se leía como un
                // text[] de sólo `bre-raw`, así que cualquier comprobante o
                // factura que el cron no hubiera enumerado se quedaba en Storage.
                for (const [bucket, paths] of Object.entries(parsePurgeStorageTargets(remainingStorage))) {
                    deletedStorageObjects += await removeStoragePaths(supabase, bucket, paths);
                }

                await supabase.from("trial_cleanup_events").insert({
                    organization_id: organizationId,
                    email_fingerprint: emailFingerprint,
                    outcome: "purged",
                    details: {
                        reason,
                        deleted_storage_objects: deletedStorageObjects,
                        external_tasks: externalWarnings,
                        pii_stored: false,
                    },
                });
                results.push({
                    organizationId,
                    purged: true,
                    deletedStorageObjects,
                    externalTasks: externalWarnings,
                });
            } catch (candidateError) {
                await supabase.from("trial_cleanup_events").insert({
                    organization_id: organizationId || null,
                    email_fingerprint: emailFingerprint || "missing",
                    outcome: "failed",
                    details: { reason, error_code: "cleanup_failed", pii_stored: false },
                });
                results.push({ organizationId, purged: false, error: errorMessage(candidateError) });
            }
        }

        // Anti-abuse attempt log retention (default 30d, billing_settings.
        // free_trial.attempt_retention_days) — every create_trial_registration
        // attempt is logged (accepted or not) to back the IP rate limit;
        // without a purge that table grows forever.
        const attemptRetentionDays = Math.max(1, Number(trialConfig.attempt_retention_days) || 30);
        const attemptCutoff = new Date(Date.now() - attemptRetentionDays * 86_400_000).toISOString();
        const { error: attemptPurgeError } = await supabase
            .from("trial_registration_attempts")
            .delete()
            .lt("created_at", attemptCutoff);
        if (attemptPurgeError) console.error("No se pudo purgar trial_registration_attempts:", attemptPurgeError.message);

        await recordCronHeartbeat(supabase, "cleanup-expired-trials", 15, true, null, {
            remindersSent,
            staleRegistrationsPurged: auditOnly ? 0 : staleRows.length,
            processed: results.length,
        });

        return jsonResponse({
            ok: true,
            remindersSent,
            staleCheckoutCleanup,
            auditOnly,
            staleRegistrationCandidates: staleRows.length,
            staleRegistrationsPurged: auditOnly ? 0 : staleRows.length,
            processed: results.length,
            results,
        });
    } catch (error) {
        await recordCronHeartbeat(supabase, "cleanup-expired-trials", 15, false, errorMessage(error));
        return jsonResponse({ ok: false, error: errorMessage(error) }, 500);
    }
});
