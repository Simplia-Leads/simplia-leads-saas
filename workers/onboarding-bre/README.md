# Onboarding BRE Worker

Worker independiente que consume `bre_scrape_jobs`, extrae contenido público y devuelve documentos, evidencias y contexto normalizado a `onboarding-bre-api`.

## Variables

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `BRE_WORKER_SECRET`
- `OPENAI_API_KEY`
- `BRE_NORMALIZATION_MODEL` (por defecto `gpt-5.4`)
- `BRE_VALIDATION_MODEL` (reservado para validación manual, por defecto `gpt-5.4-mini`)
- `YOUTUBE_API_KEY` (opcional, cuota gratuita)
- `BRE_POLL_SECONDS` (por defecto `5`)
- `BRE_RUN_MODE` (por defecto `loop`): `loop` sondea la cola para siempre (uso local/Docker manual); `once` reclama un solo job, lo procesa y termina (uso en Cloud Run Jobs — ver abajo).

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

Esto construye la imagen (el mismo `Dockerfile` de siempre, sin cambios), la sube a Artifact Registry, y crea/actualiza el Cloud Run Job con `BRE_RUN_MODE=once`.

3. Como paso final, configura estos 3 secrets en Supabase (el script los imprime al terminar) para activar el disparador en `onboarding-bre-api`:

```bash
npx supabase secrets set GCP_SERVICE_ACCOUNT_KEY_JSON="$(cat service-account-key.json)" --project-ref <project-ref>
npx supabase secrets set GCP_CLOUD_RUN_REGION=<region> --project-ref <project-ref>
npx supabase secrets set GCP_CLOUD_RUN_JOB_NAME=<job-name> --project-ref <project-ref>
```

Mientras estos 3 secrets no estén configurados, `onboarding-bre-api` no intenta disparar nada — el comportamiento (y el worker local en modo `loop`) sigue exactamente igual que hoy.

La función Edge debe desplegarse sin verificación JWT del gateway porque autentica internamente dos tipos de llamada: JWT de usuario y `x-bre-worker-secret` para el worker.

```bash
supabase functions deploy onboarding-bre-api --no-verify-jwt
```

No usa proxies pagados, cuentas personales ni resolución de CAPTCHA. Facebook, LinkedIn, TikTok e Instagram pueden devolver `platform_blocked`; ese resultado se conserva y no se sustituye por información inventada.
