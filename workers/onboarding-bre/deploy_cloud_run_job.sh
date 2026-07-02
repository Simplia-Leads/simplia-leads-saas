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

set -euo pipefail

: "${GCP_PROJECT_ID:?Set GCP_PROJECT_ID (from the service account JSON's project_id field)}"
: "${GCP_REGION:=us-central1}"
: "${GCP_JOB_NAME:=onboarding-bre-worker}"
: "${GCP_ARTIFACT_REPO:=onboarding-bre}"
: "${SUPABASE_URL:?Set SUPABASE_URL}"
: "${SUPABASE_ANON_KEY:?Set SUPABASE_ANON_KEY}"
: "${BRE_WORKER_SECRET:?Set BRE_WORKER_SECRET (must match the Supabase secret of the same name)}"
: "${OPENAI_API_KEY:?Set OPENAI_API_KEY}"

IMAGE="${GCP_REGION}-docker.pkg.dev/${GCP_PROJECT_ID}/${GCP_ARTIFACT_REPO}/onboarding-bre-worker:latest"

echo "--- Creando repositorio de Artifact Registry (si no existe) ---"
gcloud artifacts repositories create "${GCP_ARTIFACT_REPO}" \
    --project="${GCP_PROJECT_ID}" \
    --location="${GCP_REGION}" \
    --repository-format=docker \
    --description="Imagenes del worker onboarding-bre" 2>/dev/null || true

echo "--- Construyendo y subiendo la imagen ---"
gcloud auth configure-docker "${GCP_REGION}-docker.pkg.dev" --quiet
docker build -t "${IMAGE}" .
docker push "${IMAGE}"

echo "--- Creando/actualizando el Cloud Run Job ---"
gcloud run jobs deploy "${GCP_JOB_NAME}" \
    --project="${GCP_PROJECT_ID}" \
    --region="${GCP_REGION}" \
    --image="${IMAGE}" \
    --cpu=2 \
    --memory=2Gi \
    --task-timeout=1200 \
    --max-retries=0 \
    --set-env-vars="BRE_RUN_MODE=once,SUPABASE_URL=${SUPABASE_URL},SUPABASE_ANON_KEY=${SUPABASE_ANON_KEY},BRE_WORKER_SECRET=${BRE_WORKER_SECRET},OPENAI_API_KEY=${OPENAI_API_KEY},BRE_NORMALIZATION_MODEL=${BRE_NORMALIZATION_MODEL:-gpt-5.4},BRE_VALIDATION_MODEL=${BRE_VALIDATION_MODEL:-gpt-5.4-mini}"

echo "--- Listo. Ahora configura estos 3 secrets en Supabase para activar el disparador: ---"
echo "npx supabase secrets set GCP_SERVICE_ACCOUNT_KEY_JSON=\"\$(cat service-account-key.json)\" --project-ref imfgvtcqisknzuyzhsur"
echo "npx supabase secrets set GCP_CLOUD_RUN_REGION=${GCP_REGION} --project-ref imfgvtcqisknzuyzhsur"
echo "npx supabase secrets set GCP_CLOUD_RUN_JOB_NAME=${GCP_JOB_NAME} --project-ref imfgvtcqisknzuyzhsur"
