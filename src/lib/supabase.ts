import { createClient } from '@supabase/supabase-js';
import { config } from '../config';
import { getActingForHeaders, getAdminViewHeaders } from './adminViewContext';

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
  "campaigns-api",
  // Solicitudes para dejar de recibir leads y su reparto (2026-12-01).
  "lead-availability-api",
  // Bandejas y aprobaciones: enviar, asignar, resolver, regresar y registrar ventas (2026-12-15).
  "lead-workflow-api",
];
const ADMIN_VIEW_HEADER_PATH_PATTERNS = [
  /\/rest\/v1\//,
  new RegExp(`/functions/v1/(${ADMIN_VIEW_EDGE_FUNCTIONS.join("|")})(/|$|\\?)`),
];

const shouldAttachAdminViewHeaders = (input: RequestInfo | URL): boolean => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  return ADMIN_VIEW_HEADER_PATH_PATTERNS.some((pattern) => pattern.test(url));
};

// sessionStorage alone does NOT stop one tab's login from overwriting
// another's: supabase-js's GoTrueClient also opens a BroadcastChannel named
// after the auth storageKey (default "sb-<ref>-auth-token", the SAME string
// in every tab regardless of which storage backend is configured) to sync
// session changes across every tab of the same origin — verified live: tab A
// kept its own correct session in sessionStorage the whole time, but its
// rendered UI still switched to tab B's account the instant tab B signed in,
// because both tabs' GoTrueClient instances were listening on that identical
// channel name. Suffixing the storageKey with a per-tab id (cached in that
// same tab's sessionStorage, so it's stable across reloads of the SAME tab)
// gives each tab its own channel name too, so tabs stop hearing each other.
// A tab opened via a link/Ctrl+click DOES inherit the opener's session on
// purpose — sessionStorage (and this id with it) is cloned into it by the
// browser per spec — only a brand-new tab (Ctrl+T + typing the URL) starts
// isolated and asks for login again.
const TAB_ID_STORAGE_KEY = 'sl-tab-id';
const getTabId = (): string => {
  try {
    let id = window.sessionStorage.getItem(TAB_ID_STORAGE_KEY);
    if (!id) {
      id = crypto.randomUUID();
      window.sessionStorage.setItem(TAB_ID_STORAGE_KEY, id);
    }
    return id;
  } catch {
    return 'no-session-storage';
  }
};

// Custom fetch: injects the "Ver dashboard" admin-view headers on the
// requests that need them, without every query call site knowing about it.
// IMPORTANT: postgrest-js passes `init.headers` as a real `Headers` instance
// (not a plain object) — merging with `{ ...init.headers }` silently drops
// every existing header (Authorization included). Always go through the
// `Headers` constructor, which accepts any valid HeadersInit shape.
const fetchWithAdminViewHeaders: typeof fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  // `x-acting-for-user` (a nombre de qué miembro registra Simplia) va SOLO a los destinos que lo esperan y lo
  // admiten en su CORS (`ACTING_FOR_EDGE_FUNCTIONS`); a cualquier otra función le rompería el preflight.
  const adminHeaders = {
    ...(shouldAttachAdminViewHeaders(input) ? getAdminViewHeaders() : {}),
    ...getActingForHeaders(url),
  };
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
    // sessionStorage (no localStorage): cada PESTAÑA tiene su propia sesión.
    // localStorage se comparte entre todas las pestañas del mismo sitio, así
    // que iniciar sesión en una pestaña pisaba silenciosamente la sesión de
    // cualquier otra pestaña abierta (dos negocios en onboarding a la vez, o
    // negocio + /admin), incluso sin que la URL de esa otra pestaña cambiara
    // — ProtectedRoute/assertProjectAccess entonces seguían renderizando lo
    // que hubiera ahí con las credenciales nuevas. Costo aceptado: una
    // pestaña totalmente NUEVA (Ctrl+T y escribir la URL) ya no hereda sesión
    // sola; abrir un link en pestaña nueva (clic derecho/Ctrl+clic) sí la
    // hereda, porque sessionStorage se clona en ese caso por spec.
    storage: window.sessionStorage,
    // Ver el comentario de getTabId(): sin esto, el BroadcastChannel interno
    // de supabase-js seguía sincronizando la sesión entre pestañas aunque
    // cada una ya tuviera su propio sessionStorage correcto.
    storageKey: `sb-${getTabId()}-auth-token`,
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
