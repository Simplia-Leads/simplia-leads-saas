# organization-integrations-api

API para que `company_owner`/`company_admin` configuren las credenciales de su propio negocio (Chatwoot, OpenAI para reportes). Solo el navegador la llama, siempre con JWT de Supabase de un usuario autenticado; por eso se despliega con verificación JWT del gateway activada (default).

```bash
supabase functions deploy organization-integrations-api
```

## Acciones (`body.action`)

- `get_status`: devuelve qué credenciales ya están configuradas para la organización del usuario (sin exponer valores), más la URL de webhook de Chatwoot ya lista para pegar.
- `save_chatwoot_credentials`: valida `{ apiToken, accountId }` contra `GET /api/v1/accounts/:id/profile` de Chatwoot antes de guardarlos; genera automáticamente un `chatwoot_webhook_secret` la primera vez.
- `save_reports_openai_key`: guarda la API key de OpenAI usada para generar los reportes de ese negocio (no es la del onboarding BRE, que es global).

Los valores nunca se escriben en texto plano: se guardan vía `public.set_organization_secret` (Supabase Vault) y solo se leen vía `public.get_organization_secret`, ambas restringidas a `service_role`.
