import { createClient } from '@supabase/supabase-js';
import { config } from '../config';
import { getAdminViewHeaders } from './adminViewContext';

// RECONNECTED - Supabase for the new project

// Get credentials from config.ts
const supabaseUrl = config.supabase.url;
const supabaseAnonKey = config.supabase.anonKey;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase configuration. Please check src/config.ts');
}

// Only requests that actually consume the "Ver dashboard" admin-view headers
// get them attached: PostgREST (RLS scoping, migration 20260707150000) and
// the Edge Functions patched to resolve an explicit organización instead of
// the caller's own (chatwoot-proxy, organization-integrations-api,
// generate-ai-report, invite-organization-member, payments-onboarding-api,
// support-api, provider-status-api — las tres últimas permiten que
// Facturación/Ayuda/avisos operativos funcionen bajo view-as too, part of the
// CustomerAppShell reuse for the admin org view — and onboarding-bre-api,
// añadida para que Ajustes → Asistente de Ventas también sea editable bajo
// view-as, no solo visible). meta-capi y meta-campaign-insights se sumaron el
// 2026-09-24: desde el incidente de colisión de account_id resuelven el
// negocio por la sesión (o por este header), nunca por el accountId del
// cliente. Every other Edge Function keeps its current CORS allow-list and
// behavior untouched.
const ADMIN_VIEW_EDGE_FUNCTIONS = [
  "chatwoot-proxy",
  "organization-integrations-api",
  "generate-ai-report",
  "invite-organization-member",
  "payments-onboarding-api",
  "support-api",
  "provider-status-api",
  "onboarding-bre-api",
  "meta-capi",
  "meta-campaign-insights",
];
const ADMIN_VIEW_HEADER_PATH_PATTERNS = [
  /\/rest\/v1\//,
  new RegExp(`/functions/v1/(${ADMIN_VIEW_EDGE_FUNCTIONS.join("|")})(/|$|\\?)`),
];

const shouldAttachAdminViewHeaders = (input: RequestInfo | URL): boolean => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  return ADMIN_VIEW_HEADER_PATH_PATTERNS.some((pattern) => pattern.test(url));
};

// Custom fetch: injects the "Ver dashboard" admin-view headers on the
// requests that need them, without every query call site knowing about it.
// IMPORTANT: postgrest-js passes `init.headers` as a real `Headers` instance
// (not a plain object) — merging with `{ ...init.headers }` silently drops
// every existing header (Authorization included). Always go through the
// `Headers` constructor, which accepts any valid HeadersInit shape.
const fetchWithAdminViewHeaders: typeof fetch = (input, init) => {
  const adminHeaders = shouldAttachAdminViewHeaders(input) ? getAdminViewHeaders() : {};
  if (Object.keys(adminHeaders).length === 0) return fetch(input, init);

  const mergedHeaders = new Headers(init?.headers);
  for (const [key, value] of Object.entries(adminHeaders)) {
    mergedHeaders.set(key, value);
  }

  return fetch(input, { ...init, headers: mergedHeaders });
};

// Create the Supabase client
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
  global: {
    headers: {
      'x-client-info': 'supabase-js-web',
    },
    fetch: fetchWithAdminViewHeaders,
  },
  // Disable the content reporter that causes errors in Vercel
  db: {
    schema: 'public',
  },
});

// Types for TypeScript
export type Database = {
  public: {
    // Add generated table types here when the Supabase schema is formalized.
    Tables: Record<string, never>;
  };
};
