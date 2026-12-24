# Onboarding BRE Worker

Worker independiente que consume `bre_scrape_jobs`, extrae contenido público y devuelve documentos, evidencias y contexto normalizado a `onboarding-bre-api`.

## Variables

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`: la llave **pública** del proyecto, la `sb_publishable_…` (la misma de `VITE_SUPABASE_ANON_KEY` en `.env.production`). Con una llave antigua (`anon` JWT) el worker recibe 401 del gateway, porque están apagadas en los dos entornos: en pruebas desde el 2026-12-13 y en producción desde el 2026-12-24, cuando el Job de producción pasó a la publicable (Fase 4 de `docs/operacion/ENTORNO_DE_PRUEBAS.md`). Va en `apikey` y en `Authorization`, y el gateway la acepta porque `onboarding-bre-api` corre con `verify_jwt = false`; la autorización real es `x-bre-worker-secret`.
- `BRE_WORKER_SECRET`
- `OPENAI_API_KEY`
- `BRE_NORMALIZATION_MODEL` (por defecto `gpt-5.4`)
- `YOUTUBE_API_KEY` (opcional, cuota gratuita)
- `BRE_POLL_SECONDS` (por defecto `5`)
- `BRE_RUN_MODE` (por defecto `loop`): `loop` sondea la cola para siempre (uso local/Docker manual); `once` reclama un solo job, lo procesa y termina (uso en Cloud Run Jobs — ver abajo).
- `BRE_MAX_PARALLEL_SOURCE_SCRAPES` (por defecto `3`, máximo `5`): cantidad de redes/fuentes no-web que el worker procesa en paralelo después de escanear el sitio web. El sitio web conserva `50 páginas / profundidad 3` para no perder cobertura.

Este worker usa OpenAI para normalizar el contexto (`gpt-5.4` por defecto) y generar embeddings con `text-embedding-3-small`. La validación y el AI Brain se ejecutan en `onboarding-bre-api`, no en el worker. Qué campos extrae y quién los lee: `docs/onboarding-cliente/SCRAPER_CAMPOS_Y_LECTORES.md`.

## Ejecución local (Docker, modo loop)

```bash
docker build -t simplia/onboarding-bre-worker .
docker run --rm --env-file .env simplia/onboarding-bre-worker
```

Este modo no cambia: sigue sondeando la cola cada `BRE_POLL_SECONDS` mientras el contenedor esté corriendo.

## Despliegue en Google Cloud Run Jobs (modo once, escala a cero)

En vez de un contenedor siempre encendido, `onboarding-bre-api` dispara una ejecución de Cloud Run Job por cada onboarding que se inicia (`start_scrape`/`retry_source`). Cada ejecución reclama un job, lo procesa, y se apaga — sin costo mientras nadie se está onboardeando, y soporta varios onboardings simultáneos porque cada uno dispara su propia ejecución.

1. Configura `gcloud` con las credenciales de la cuenta de servicio (ver más abajo qué se necesita en el proyecto de GCP).
2. Exporta las variables que pide el script (`GCP_PROJECT_ID`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `BRE_WORKER_SECRET`, `OPENAI_API_KEY`) y corre:

```bash
./deploy_cloud_run_job.sh
```

Esto construye la imagen (el mismo `Dockerfile` de siempre, sin cambios), la sube a Artifact Registry, y crea/actualiza el Cloud Run Job con `BRE_RUN_MODE=once`. Los 2 secretos sensibles (`OPENAI_API_KEY`, `BRE_WORKER_SECRET`) NO se hornean como env vars en texto plano: el script los siembra en **GCP Secret Manager** y el Job los referencia con `--set-secrets`; solo los valores públicos (`SUPABASE_URL`/`SUPABASE_ANON_KEY`/modelos) van como env vars planas. Requiere la Secret Manager API habilitada y `roles/secretmanager.admin` en la cuenta de despliegue.

3. Como paso final, activa el disparador en `onboarding-bre-api` usando una service account **dedicada de mínimo privilegio** (NO la cuenta con la que desplegaste — si esa clave se filtra, no debería poder hacer más que ejecutar el Job):
   - Crea una SA nueva (ej. `bre-job-trigger`) sin roles.
   - Dale **solo** `roles/run.invoker` sobre este Job: `gcloud run jobs add-iam-policy-binding <job-name> --member="serviceAccount:<trigger-sa>" --role="roles/run.invoker" --region=<region>`.
   - Genera su clave JSON y configura estos 3 secrets en Supabase:

```bash
npx supabase secrets set GCP_SERVICE_ACCOUNT_KEY_JSON="$(cat trigger-sa-key.json)" --project-ref <project-ref>
npx supabase secrets set GCP_CLOUD_RUN_REGION=<region> --project-ref <project-ref>
npx supabase secrets set GCP_CLOUD_RUN_JOB_NAME=<job-name> --project-ref <project-ref>
```

Mientras estos 3 secrets no estén configurados, `onboarding-bre-api` no intenta disparar nada — el comportamiento (y el worker local en modo `loop`) sigue exactamente igual que hoy.

La función Edge debe desplegarse sin verificación JWT del gateway porque autentica internamente dos tipos de llamada: JWT de usuario y `x-bre-worker-secret` para el worker.

```bash
supabase functions deploy onboarding-bre-api --no-verify-jwt
```

No usa proxies pagados, cuentas personales ni resolución de CAPTCHA. Facebook, LinkedIn, TikTok e Instagram pueden devolver `platform_blocked`; ese resultado se conserva y no se sustituye por información inventada.
