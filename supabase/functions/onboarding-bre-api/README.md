# onboarding-bre-api

API exclusiva del bounded context `onboarding-bre`. El navegador entra con JWT de Supabase y el worker con `x-bre-worker-secret`; por eso debe desplegarse con validación JWT del gateway desactivada y mantener la validación interna de `index.ts`.

```bash
supabase functions deploy onboarding-bre-api --no-verify-jwt
```

## Secretos

- `BRE_WORKER_SECRET`
- `OPENAI_API_KEY`
- `BRE_NORMALIZATION_MODEL` (por defecto `gpt-5.4`; en esta función etiqueta auditoría, mientras el worker elige el modelo real)
- `BRE_BRAIN_MODEL` (por defecto `gpt-5.4`)
- `BRE_VALIDATION_MODEL` (por defecto `gpt-5.4-mini`)
- `BRE_GEO_ENRICHER_MODEL` (por defecto `gpt-5.4-mini`)

Los embeddings de documentos y catálogo usan `text-embedding-3-small`. El inventario canónico de modelos y claves está en `docs/architecture/Uso_de_IA_y_Modelo_de_Costos_SimpliaLeads.md`.

El esquema `bre` debe incluirse en los esquemas expuestos por la Data API del proyecto para que la función pueda usar `supabase-js` con service role. No se conceden permisos a `anon` ni `authenticated`; todas las tablas tienen RLS y solo la función opera con `service_role`.
