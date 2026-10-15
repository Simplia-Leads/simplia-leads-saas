#!/usr/bin/env node
/**
 * Keeps the two onboarding demo businesses (Clínica Buena Vida / Estudio
 * Contable Horizonte) out of the abandoned-trial purge.
 *
 * They are ordinary free-trial accounts registered through the real /register
 * page (Turnstile is enforced, so a script cannot create them — on purpose).
 * A trial that never activates is purged by cleanup-expired-trials once
 * `onboarding_due_at` passes (168 h after confirmation; `cleanup_audit_only`
 * is false in production), and its owner gets reminder e-mails 72 h / 24 h
 * before. This script pushes that deadline forward through the supported
 * admin action, `admin_extend_onboarding`, which ADDS hours on top of the
 * current deadline (max 720 per call): `--months 4` = 4 calls of 720 h.
 *
 * Re-run it before the printed deadline (doc REDISENO_ONBOARDING_UI_UX.md §8).
 *
 *   node --env-file=.env.qa scripts/onboarding-demo/keep-demo-accounts-alive.mjs \
 *     --email <citas owner> --email <reuniones owner> [--months 4]
 */
import { createClient } from "@supabase/supabase-js";
import { mintSessionForEmail } from "../video/lib/capture.mjs";

const SUPABASE_URL = process.env.SUPABASE_URL || "https://imfgvtcqisknzuyzhsur.supabase.co";
const SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE || process.env.SUPABASE_SERVICE_ROLE_KEY;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "admin@simpliaconsulting.com";

const args = process.argv.slice(2);
const emails = args.flatMap((arg, i) => (arg === "--email" ? [String(args[i + 1] || "").trim().toLowerCase()] : [])).filter(Boolean);
const monthsIndex = args.indexOf("--months");
const months = Math.max(1, Math.min(12, Number(monthsIndex >= 0 ? args[monthsIndex + 1] : 4) || 4));

if (!SERVICE_ROLE) throw new Error("Missing SUPABASE_SERVICE_ROLE (run with --env-file=.env.qa).");
if (!emails.length) throw new Error("Pass at least one --email <owner e-mail>.");

const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });

const findUserId = async (email) => {
    for (let page = 1; page <= 20; page += 1) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
        if (error) throw error;
        const user = data.users.find((u) => (u.email || "").toLowerCase() === email);
        if (user) return user.id;
        if (data.users.length < 200) break;
    }
    return null;
};

const callAdmin = async (token, body) => {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/organization-integrations-api`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.ok === false) throw new Error(`${body.action}: HTTP ${res.status} ${json.error || ""}`);
    return json;
};

const main = async () => {
    const adminSession = await mintSessionForEmail(SUPABASE_URL, SERVICE_ROLE, ADMIN_EMAIL);
    for (const email of emails) {
        const userId = await findUserId(email);
        if (!userId) {
            console.log(`${email}: no existe esa cuenta.`);
            continue;
        }
        const { data: member, error } = await admin
            .from("organization_members")
            .select("organization_id, role, organizations(name)")
            .eq("user_id", userId)
            .eq("role", "company_owner")
            .maybeSingle();
        if (error) throw error;
        if (!member) {
            console.log(`${email}: no es propietario de ningún negocio.`);
            continue;
        }
        let due = null;
        for (let i = 0; i < months; i += 1) {
            const result = await callAdmin(adminSession.access_token, {
                action: "admin_extend_onboarding",
                targetOrganizationId: member.organization_id,
                hours: 720,
            });
            due = result.onboardingDueAt;
        }
        console.log(`${member.organizations?.name ?? "?"} (${member.organization_id}): onboarding vence ${due}`);
    }
};

main().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
