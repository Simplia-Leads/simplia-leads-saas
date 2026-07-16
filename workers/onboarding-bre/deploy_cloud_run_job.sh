#!/usr/bin/env bash
# One-time (and re-run-on-update) setup for the onboarding-bre worker as a
# Google Cloud Run Job. Requires: gcloud CLI authenticated
# (gcloud auth login) or GOOGLE_APPLICATION_CREDENTIALS pointing at the
# service account JSON key, and the required env vars set below.
#
# This does NOT change local development at all — `docker run` against this
# same Dockerfile keeps working exactly as before (BRE_RUN_MODE defaults to
# "loop"). This script only builds/deploys the Cloud Run Job, which runs
# with BRE_RUN_MODE=once and gets triggered per onboarding by
# onboarding-bre-api instead of polling forever.
#
# SECURITY (deployed 2026-07-16, see PROJECT_STATUS / memory):
#   * OPENAI_API_KEY and BRE_WORKER_SECRET are NOT baked as plaintext env vars
#     on the Job. They live in GCP Secret Manager and are wired with
#     --set-secrets, so they never sit readable in the Job config. Only the
#     public values (SUPABASE_URL / SUPABASE_ANON_KEY / models) are plain env
#     vars. This script creates/updates those secrets idempotently and grants
#     the runtime service account read access. Do NOT revert to plaintext.
#   * The Supabase trigger uses a dedicated LEAST-PRIVILEGE service account
#     (only roles/run.invoker on this Job), NOT this deployer account key.
#     See the final instructions block.

set -euo pipefail

: "${GCP_PROJECT_ID:?Set GCP_PROJECT_ID to the service account project_id}"
: "${GCP_REGION:=us-central1}"
: "${GCP_JOB_NAME:=onboarding-bre-worker}"
: "${GCP_ARTIFACT_REPO:=onboarding-bre}"
: "${SUPABASE_URL:?Set SUPABASE_URL}"
: "${SUPABASE_ANON_KEY:?Set SUPABASE_ANON_KEY}"
: "${BRE_WORKER_SECRET:?Set BRE_WORKER_SECRET (must match the Supabase secret of the same name)}"
: "${OPENAI_API_KEY:?Set OPENAI_API_KEY}"
: "${SUPABASE_PROJECT_REF:=imfgvtcqisknzuyzhsur}"

IMAGE="${GCP_REGION}-docker.pkg.dev/${GCP_PROJECT_ID}/${GCP_ARTIFACT_REPO}/onboarding-bre-worker:latest"

# Runtime service account the Job executes as (default compute SA). It needs
# read access to the two Secret Manager secrets below.
PROJECT_NUMBER="$(gcloud projects describe "${GCP_PROJECT_ID}" --format='value(projectNumber)')"
RUNTIME_SA="${RUNTIME_SA:-${PROJECT_NUMBER}-compute@developer.gserviceaccount.com}"

echo "--- Creando repositorio de Artifact Registry (si no existe) ---"
gcloud artifacts repositories create "${GCP_ARTIFACT_REPO}" \
    --project="${GCP_PROJECT_ID}" \
    --location="${GCP_REGION}" \
    --repository-format=docker \
    --description="Imagenes del worker onboarding-bre" 2>/dev/null || true

echo "--- Sembrando los 2 secretos sensibles en Secret Manager (idempotente) ---"
# Requires the Secret Manager API enabled and roles/secretmanager.admin on the
# deploy account. Values are read from the env vars above and piped in — never
# passed as plaintext to the Job.
seed_secret() {
    local name="$1" value="$2"
    if gcloud secrets describe "${name}" --project="${GCP_PROJECT_ID}" >/dev/null 2>&1; then
        printf '%s' "${value}" | gcloud secrets versions add "${name}" \
            --project="${GCP_PROJECT_ID}" --data-file=- --quiet >/dev/null
    else
        printf '%s' "${value}" | gcloud secrets create "${name}" \
            --project="${GCP_PROJECT_ID}" --replication-policy=automatic --data-file=- --quiet >/dev/null
    fi
    gcloud secrets add-iam-policy-binding "${name}" \
        --project="${GCP_PROJECT_ID}" \
        --member="serviceAccount:${RUNTIME_SA}" \
        --role="roles/secretmanager.secretAccessor" --quiet >/dev/null
}
seed_secret "OPENAI_API_KEY" "${OPENAI_API_KEY}"
seed_secret "BRE_WORKER_SECRET" "${BRE_WORKER_SECRET}"

echo "--- Construyendo y subiendo la imagen ---"
gcloud auth configure-docker "${GCP_REGION}-docker.pkg.dev" --quiet
docker build -t "${IMAGE}" .
docker push "${IMAGE}"

echo "--- Creando/actualizando el Cloud Run Job ---"
# Sensitive values via --set-secrets (Secret Manager); only public values as
# plain --set-env-vars. Runs as RUNTIME_SA, which has secretAccessor above.
gcloud run jobs deploy "${GCP_JOB_NAME}" \
    --project="${GCP_PROJECT_ID}" \
    --region="${GCP_REGION}" \
    --image="${IMAGE}" \
    --service-account="${RUNTIME_SA}" \
    --cpu=2 \
    --memory=2Gi \
    --task-timeout=1200 \
    --max-retries=0 \
    --set-env-vars="BRE_RUN_MODE=once,SUPABASE_URL=${SUPABASE_URL},SUPABASE_ANON_KEY=${SUPABASE_ANON_KEY},BRE_NORMALIZATION_MODEL=${BRE_NORMALIZATION_MODEL:-gpt-5.4},BRE_VALIDATION_MODEL=${BRE_VALIDATION_MODEL:-gpt-5.4-mini}" \
    --set-secrets="OPENAI_API_KEY=OPENAI_API_KEY:latest,BRE_WORKER_SECRET=BRE_WORKER_SECRET:latest"

cat <<EOF

--- Listo. El Job [${GCP_JOB_NAME}] esta desplegado. ---

Para activar el disparador desde onboarding-bre-api, usa una service account
DEDICADA de minimo privilegio (NO la cuenta con la que desplegaste):

  1. Crea una SA nueva (ej. bre-job-trigger) SIN roles.
  2. Dale SOLO permiso de invocar este Job:
       gcloud run jobs add-iam-policy-binding ${GCP_JOB_NAME} \\
         --project=${GCP_PROJECT_ID} --region=${GCP_REGION} \\
         --member="serviceAccount:<TRIGGER_SA_EMAIL>" --role="roles/run.invoker"
  3. Genera su clave JSON y configura los 3 secrets en Supabase:
       npx supabase secrets set GCP_SERVICE_ACCOUNT_KEY_JSON="\$(cat trigger-sa-key.json)" --project-ref ${SUPABASE_PROJECT_REF}
       npx supabase secrets set GCP_CLOUD_RUN_REGION=${GCP_REGION} --project-ref ${SUPABASE_PROJECT_REF}
       npx supabase secrets set GCP_CLOUD_RUN_JOB_NAME=${GCP_JOB_NAME} --project-ref ${SUPABASE_PROJECT_REF}

Mientras estos 3 secrets no esten configurados, onboarding-bre-api no dispara
nada y el worker local en modo loop sigue funcionando igual que hoy.
EOF
