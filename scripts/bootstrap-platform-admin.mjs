// One-off bootstrap: creates the Simplia platform_admin user and empties the
// bre-raw storage bucket (SQL cannot delete storage objects — protected by
// storage.protect_delete).
//
// Requires the platform_admin branch of handle_new_user (migration
// 20260706121000): app_metadata.platform_admin=true makes the trigger create
// ONLY the user_profiles row (no organization, no membership).
//
// Usage (never commit these values):
//   SUPABASE_URL=https://<ref>.supabase.co \
//   SUPABASE_SERVICE_ROLE_KEY=<service-role-key> \
//   node scripts/bootstrap-platform-admin.mjs [admin-email]
//
// The user is created with email_confirm=true and no known password: the
// admin sets it through "Olvidé mi contraseña" on /login (recovery email).

import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = process.argv[2] ?? 'soporte@simpliaconsulting.com';

if (!url || !serviceKey) {
    console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY env vars.');
    process.exit(1);
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

const emptyBucket = async (bucket) => {
    let removed = 0;
    for (;;) {
        const { data, error } = await admin.storage.from(bucket).list('', { limit: 100 });
        if (error) throw new Error(`storage list failed: ${error.message}`);
        const files = (data ?? []).filter((item) => item.id).map((item) => item.name);
        const folders = (data ?? []).filter((item) => !item.id).map((item) => item.name);
        for (const folder of folders) {
            const { data: inner, error: innerError } = await admin.storage.from(bucket).list(folder, { limit: 1000 });
            if (innerError) throw new Error(`storage list ${folder} failed: ${innerError.message}`);
            files.push(...(inner ?? []).filter((item) => item.id).map((item) => `${folder}/${item.name}`));
        }
        if (files.length === 0) return removed;
        const { error: removeError } = await admin.storage.from(bucket).remove(files);
        if (removeError) throw new Error(`storage remove failed: ${removeError.message}`);
        removed += files.length;
    }
};

const main = async () => {
    const removed = await emptyBucket('bre-raw');
    console.log(`bre-raw bucket: removed ${removed} objects.`);

    const { data, error } = await admin.auth.admin.createUser({
        email,
        email_confirm: true,
        app_metadata: { platform_admin: true },
        user_metadata: { full_name: 'Simplia Soporte' },
    });
    if (error) {
        if (String(error.message).toLowerCase().includes('already')) {
            console.log(`User ${email} already exists — skipping creation.`);
        } else {
            throw new Error(`createUser failed: ${error.message}`);
        }
    } else {
        console.log(`platform_admin created: ${data.user?.id} <${email}>`);
    }

    console.log('Done. Set the password via "Olvidé mi contraseña" on /login.');
};

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
