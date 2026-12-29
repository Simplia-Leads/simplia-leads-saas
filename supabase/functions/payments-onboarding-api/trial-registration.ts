/**
 * Prueba gratis: la oferta (`get_trial_offer`) y el alta (`create_trial_registration`), con sus guardas antiabuso
 * (Turnstile, correo desechable, huella del correo y límite por IP). Vive aparte para que `index.ts` no crezca
 * (tope de tamaño de `architectureBoundaries`).
 */
import { normalizeAntiAbuseEmail, isDisposableEmailDomain } from "../_shared/anti-abuse-email.ts";
import { trialEmailFingerprint } from "../_shared/trial-identity.ts";
import { evaluateTrialRegistrationGate } from "../_shared/trial-registration-gate.ts";
import { resolveClientIp } from "../_shared/client-ip.ts";
import { verifyTurnstileToken } from "../_shared/turnstile.ts";
import { cleanText, lowerText, toJson, asNumber, sha256Hex, randomToken, getSettings, getActiveTerms } from "./common.ts";
import type { SupabaseClient, UnknownRecord } from "./common.ts";

export const getTrialOffer = async (supabase: SupabaseClient) => {
    const [settings, terms] = await Promise.all([
        getSettings(supabase, ["free_trial"]),
        getActiveTerms(supabase, "SL-LEGAL-TRIAL"),
    ]);
    const freeTrial = (settings.get("free_trial") ?? {}) as UnknownRecord;
    return {
        ok: true,
        enabled: freeTrial.enabled === true && freeTrial.legal_version_approved === true,
        legalApprovalPending: freeTrial.legal_version_approved !== true,
        onboardingHours: asNumber(freeTrial.onboarding_hours, 168),
        trialHours: asNumber(freeTrial.trial_hours, 120),
        paymentGraceHours: asNumber(freeTrial.payment_grace_hours, 25),
        unconfirmedRegistrationHours: asNumber(freeTrial.unconfirmed_registration_hours, 24),
        terms,
    };
};

export const createTrialRegistration = async (
    supabase: SupabaseClient,
    req: Request,
    body: UnknownRecord,
) => {
    const businessName = cleanText(body.businessName);
    // The RAW typed address — this is what the person will actually log in
    // with, and what handle_new_user matches auth.users.email against
    // (lower(new.email) <> lower(trial_request.admin_email)). It must NEVER
    // be the anti-abuse-normalized form, or a Gmail signup would silently get
    // a different account email than what the person typed.
    const adminEmail = lowerText(body.adminEmail);
    const termsDocumentId = cleanText(body.termsDocumentId);
    const turnstileToken = cleanText(body.turnstileToken);
    const clientIp = resolveClientIp(req);
    const userAgent = req.headers.get("user-agent") || null;

    let emailFingerprint = "";
    let emailDomain = "";

    // Every attempt is logged — accepted or not — because the abuse pattern
    // this defends against is "try 40 emails from one IP", and only a full
    // attempt log (not the historically success-only trial_registration_
    // requests table) can back an IP rate limit against that.
    const recordAttempt = async (outcome: string, details: UnknownRecord = {}) => {
        try {
            await supabase.from("trial_registration_attempts").insert({
                ip_address: clientIp,
                email_fingerprint: emailFingerprint || null,
                email_domain: emailDomain || null,
                outcome,
                user_agent: userAgent,
                details: toJson(details),
            });
        } catch (logError) {
            console.error("No se pudo registrar el intento de prueba gratuita:", logError);
        }
    };

    if (businessName.length < 2) {
        await recordAttempt("invalid_input", { reason: "business_name" });
        throw new Error("Nombre del negocio obligatorio.");
    }

    const normalizedEmail = normalizeAntiAbuseEmail(adminEmail);
    if (!normalizedEmail) {
        await recordAttempt("invalid_input", { reason: "email" });
        throw new Error("Correo inválido.");
    }
    emailDomain = normalizedEmail.originalDomain;

    if (!termsDocumentId) {
        await recordAttempt("invalid_input", { reason: "terms" });
        throw new Error("Debes aceptar los términos y la política de privacidad.");
    }

    const [offer, terms, registeredResult, blocklistSettings, quotaResult] = await Promise.all([
        getSettings(supabase, ["free_trial"]),
        getActiveTerms(supabase, "SL-LEGAL-TRIAL"),
        supabase.rpc("is_registered_auth_email", { p_email: adminEmail }),
        getSettings(supabase, ["trial_email_blocklist"]),
        supabase.rpc("trial_registration_ip_quota", { p_ip: clientIp ?? "" }),
    ]);
    const config = (offer.get("free_trial") ?? {}) as UnknownRecord;
    if (config.enabled !== true || config.legal_version_approved !== true) {
        await recordAttempt("disabled");
        throw Object.assign(new Error("Las nuevas pruebas gratuitas todavía no están habilitadas."), { status: 503 });
    }
    if (cleanText(terms.id) !== termsDocumentId) {
        await recordAttempt("invalid_input", { reason: "terms_version" });
        throw new Error("La versión legal aceptada ya no está vigente. Recarga la página.");
    }
    if (registeredResult.error) throw new Error(registeredResult.error.message);
    if (registeredResult.data) {
        await recordAttempt("email_exists");
        throw Object.assign(
            new Error("Este correo ya tiene una cuenta. Inicia sesión o recupera tu contraseña."),
            { status: 409, code: "email_exists" },
        );
    }

    emailFingerprint = await trialEmailFingerprint(normalizedEmail.normalized);

    const { data: identity, error: identityError } = await supabase
        .from("trial_identity_registry")
        .select("id,state,organization_id,metadata")
        .eq("email_fingerprint", emailFingerprint)
        .maybeSingle();
    if (identityError) throw new Error(identityError.message);
    const existingIdentity = identity as UnknownRecord | null;
    const existingMetadata = (existingIdentity?.metadata ?? {}) as UnknownRecord;
    const adminOverrideAvailable =
        cleanText(existingIdentity?.state) === "admin_reactivated" &&
        existingMetadata.allow_next_registration === true &&
        !cleanText(existingIdentity?.organization_id);
    const alreadyReserved = Boolean(
        existingIdentity &&
        !adminOverrideAvailable &&
        (
            cleanText(existingIdentity.organization_id) ||
            ["consumed", "blocked", "admin_reactivated"].includes(cleanText(existingIdentity.state))
        ),
    );

    const blocklistConfig = (blocklistSettings.get("trial_email_blocklist") ?? {}) as UnknownRecord;
    const domainBlocked = blocklistConfig.enabled === true && isDisposableEmailDomain(normalizedEmail.originalDomain, {
        blocked: Array.isArray(blocklistConfig.blocked_domains) ? blocklistConfig.blocked_domains as string[] : [],
        allowed: Array.isArray(blocklistConfig.allowed_domains) ? blocklistConfig.allowed_domains as string[] : [],
        blockSubdomains: blocklistConfig.block_subdomains !== false,
    });

    if (quotaResult.error) throw new Error(quotaResult.error.message);
    const quota = (quotaResult.data ?? {}) as UnknownRecord;

    const turnstileRequired = config.turnstile_required === true;
    const turnstileVerified = turnstileRequired
        ? await verifyTurnstileToken({ token: turnstileToken, remoteIp: clientIp, action: "trial_signup" })
        : Boolean(turnstileToken); // informational only while the flag is off — never blocks

    const gate = evaluateTrialRegistrationGate(
        {
            alreadyReserved,
            domainBlocked,
            ipAttemptsLastHour: asNumber(quota.lastHour, 0),
            ipAttemptsLastDay: asNumber(quota.lastDay, 0),
            turnstileVerified,
        },
        {
            turnstileRequired,
            ipMaxPerHour: asNumber(config.ip_max_per_hour, 3),
            ipMaxPerDay: asNumber(config.ip_max_per_day, 5),
        },
    );
    if (!gate.allowed) {
        await recordAttempt(gate.outcome);
        const status = gate.outcome === "ip_rate_limited" ? 429 : gate.outcome === "turnstile_failed" ? 403 : 409;
        throw Object.assign(new Error(gate.message), { status, code: gate.outcome });
    }

    if (!existingIdentity) {
        const { error: reserveError } = await supabase.from("trial_identity_registry").insert({
            email_fingerprint: emailFingerprint,
            state: "reserved",
            last_outcome: "registration_requested",
            metadata: { pii_stored: false },
        });
        if (reserveError) {
            if (reserveError.code === "23505") {
                await recordAttempt("already_reserved");
                throw Object.assign(
                    new Error("Este correo ya reservó una prueba. Contacta a Simplia si necesitas ayuda."),
                    { status: 409, code: "trial_already_reserved" },
                );
            }
            throw new Error(reserveError.message);
        }
    } else if (adminOverrideAvailable) {
        const { error: consumeOverrideError } = await supabase
            .from("trial_identity_registry")
            .update({
                state: "reserved",
                organization_id: null,
                last_outcome: "admin_override_registration_requested",
                metadata: { ...existingMetadata, allow_next_registration: false, pii_stored: false },
            })
            .eq("id", cleanText(existingIdentity.id));
        if (consumeOverrideError) throw new Error(consumeOverrideError.message);
        await supabase
            .from("trial_registration_requests")
            .update({ status: "revoked" })
            .eq("email_fingerprint", emailFingerprint)
            .eq("status", "pending");
    }

    const token = randomToken();
    const tokenHash = await sha256Hex(token);
    const hours = Math.max(1, asNumber(config.unconfirmed_registration_hours, 24));
    const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
    const { data: registration, error: registrationError } = await supabase
        .from("trial_registration_requests")
        .insert({
            token_hash: tokenHash,
            business_name: businessName,
            admin_email: adminEmail,
            email_fingerprint: emailFingerprint,
            terms_document_id: termsDocumentId,
            expires_at: expiresAt,
            ip_address: clientIp,
            user_agent: userAgent,
            metadata: { source: "trial_signup" },
        })
        .select("id,expires_at")
        .single();
    if (registrationError) throw new Error(registrationError.message);

    const { error: eventError } = await supabase.from("trial_lifecycle_events").insert({
        identity_fingerprint: emailFingerprint,
        event_name: "trial_registration_created",
        details: { expires_at: registration.expires_at, pii_stored: false },
    });
    if (eventError) console.error("No se pudo registrar trial_registration_created:", eventError.message);

    await recordAttempt("accepted");

    return {
        ok: true,
        registrationToken: token,
        registrationRequestId: registration.id,
        expiresAt: registration.expires_at,
        businessName,
        adminEmail,
    };
};
