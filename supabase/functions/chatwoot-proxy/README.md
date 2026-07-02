# chatwoot-proxy

Proxy autenticado para todas las llamadas del frontend a la API de Chatwoot (conversaciones, contactos, labels, atributos custom...). El token de Chatwoot de cada negocio vive solo en Supabase Vault y nunca se envía al navegador — `src/infrastructure/chatwoot/ChatwootClient.ts` llama a esta función en vez de llamar a Chatwoot directamente.

```bash
supabase functions deploy chatwoot-proxy
```

## Body

```json
{ "method": "GET" | "POST" | "PUT" | "DELETE", "path": "/conversations", "params": { "page": 1 }, "data": { ... } }
```

`path` es relativo a `/api/v1/accounts/{accountId}` — el `accountId` y el `api_access_token` se resuelven server-side a partir de la organización del JWT del usuario (`organization_chatwoot_accounts` + `public.get_organization_secret`).
