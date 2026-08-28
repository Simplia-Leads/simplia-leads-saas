from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass

import httpx

from .catalog import UnsupportedDocumentError, build_chunks, embed_chunks
from .normalizer import normalize_context
from .security import UnsafeUrlError, normalize_public_url
from .social import PartialExtractionError, PlatformBlockedError, fetch_public_html, fetch_public_markdown_proxy, scrape_social


@dataclass
class WorkerConfig:
    supabase_url: str
    supabase_anon_key: str
    worker_secret: str
    poll_seconds: float = 5.0

    @classmethod
    def from_env(cls) -> "WorkerConfig":
        config = cls(
            supabase_url=os.environ["SUPABASE_URL"].rstrip("/"),
            supabase_anon_key=os.environ["SUPABASE_ANON_KEY"],
            worker_secret=os.environ["BRE_WORKER_SECRET"],
            poll_seconds=float(os.getenv("BRE_POLL_SECONDS", "5")),
        )
        return config


class BreApi:
    def __init__(self, config: WorkerConfig):
        self.endpoint = f"{config.supabase_url}/functions/v1/onboarding-bre-api"
        self.client = httpx.Client(
            timeout=60,
            headers={
                "apikey": config.supabase_anon_key,
                "Authorization": f"Bearer {config.supabase_anon_key}",
                "Content-Type": "application/json",
                "x-bre-worker-secret": config.worker_secret,
            },
        )

    def call(self, action: str, **payload):
        response = self.client.post(self.endpoint, json={"action": action, **payload})
        try:
            response.raise_for_status()
        except httpx.HTTPStatusError as exc:
            detail = response.text.strip()[:1000] or "sin detalle"
            raise RuntimeError(f"{action} failed with HTTP {response.status_code}: {detail}") from exc
        data = response.json()
        if data.get("error"):
            raise RuntimeError(data["error"])
        return data


def crawl_website(source: dict, limits: dict) -> tuple[list[dict], list[dict]]:
    payload = {
        "url": normalize_public_url(source["url"]),
        "maxPages": min(int(limits.get("maxPages", 50)), 50),
        "maxDepth": min(int(limits.get("maxDepth", 3)), 3),
    }
    process = subprocess.run(
        [sys.executable, "-m", "app.crawl_site"],
        input=json.dumps(payload),
        text=True,
        capture_output=True,
        timeout=900,
        check=False,
    )
    crawler_error = process.stderr.strip()[-2000:] if process.returncode != 0 else ""
    result = None
    lines = [line for line in process.stdout.splitlines() if line.strip()]
    if lines:
        result = json.loads(lines[-1])
        documents = result.get("documents") or []
        if documents:
            return documents, result.get("discoveredSources") or []
    try:
        return [fetch_public_html(payload["url"], use_browser_fallback=True)], result.get("discoveredSources") if result else []
    except Exception:
        try:
            return [fetch_public_markdown_proxy(payload["url"])], result.get("discoveredSources") if result else []
        except Exception as proxy_exc:
            if crawler_error:
                raise RuntimeError(crawler_error) from proxy_exc
            raise


def scrape_source(source: dict, limits: dict) -> tuple[dict, list[dict], list[dict]]:
    source_id = source["id"]
    source_type = source["type"]
    documents: list[dict] = []
    discovered_sources: list[dict] = []
    try:
        normalize_public_url(source["url"])
        if source_type == "website":
            documents, discovered_sources = crawl_website(source, limits)
        else:
            documents = scrape_social(source_type, source["url"])
        for document in documents:
            document["sourceId"] = source_id
            document["sourceType"] = source_type
        result = {
            "sourceId": source_id,
            "sourceType": source_type,
            "status": "completed",
            "pagesProcessed": len(documents),
        }
    except PartialExtractionError as exc:
        documents = exc.documents
        for document in documents:
            document["sourceId"] = source_id
            document["sourceType"] = source_type
        result = {
            "sourceId": source_id,
            "sourceType": source_type,
            "status": "partial",
            "pagesProcessed": len(documents),
            "errorCode": "partial_extraction",
            "errorMessage": str(exc),
        }
    except PlatformBlockedError as exc:
        result = {
            "sourceId": source_id,
            "sourceType": source_type,
            "status": "platform_blocked",
            "pagesProcessed": 0,
            "errorCode": "platform_blocked",
            "errorMessage": str(exc),
        }
    except UnsafeUrlError as exc:
        result = {
            "sourceId": source_id,
            "sourceType": source_type,
            "status": "failed",
            "pagesProcessed": 0,
            "errorCode": "unsafe_url",
            "errorMessage": str(exc),
        }
    except Exception as exc:
        result = {
            "sourceId": source_id,
            "sourceType": source_type,
            "status": "failed",
            "pagesProcessed": 0,
            "errorCode": "extraction_failed",
            "errorMessage": str(exc)[:1000],
        }
    return result, documents, discovered_sources


def process_job(api: BreApi, queue_job: dict) -> None:
    message_id = queue_job["msg_id"]
    message = queue_job["message"]
    project_id = message["projectId"]
    run_id = message["runId"]
    run_mode = message.get("mode") or "full"
    sources = message.get("sources") or []
    limits = message.get("limits") or {"maxPages": 50, "maxDepth": 3}
    documents: list[dict] = []
    discovered_sources: list[dict] = []
    source_results: list[dict] = []
    total_pages = 0
    completed = 0
    api.call("update_worker_progress", projectId=project_id, runId=run_id, pagesProcessed=0, sourcesCompleted=0)

    queued_source_ids = {source["id"] for source in sources}
    def mark_processing(source: dict) -> None:
        api.call(
            "update_worker_progress",
            projectId=project_id,
            runId=run_id,
            sourceId=source["id"],
            sourceStatus="processing",
            pagesProcessed=total_pages,
            sourcesCompleted=completed,
        )

    def record_result(result: dict, source_documents: list[dict], discovered: list[dict]) -> None:
        nonlocal completed, total_pages
        documents.extend(source_documents)
        discovered_sources.extend(discovered)
        total_pages += int(result.get("pagesProcessed") or 0)
        completed += 1
        source_results.append(result)
        api.call(
            "update_worker_progress",
            projectId=project_id,
            runId=run_id,
            sourceId=result["sourceId"],
            sourceStatus=result["status"],
            sourcePagesProcessed=result["pagesProcessed"],
            errorCode=result.get("errorCode"),
            errorMessage=result.get("errorMessage"),
            pagesProcessed=total_pages,
            sourcesCompleted=completed,
        )

    website_sources = [source for source in sources if source.get("type") == "website"]
    remaining_sources = [source for source in sources if source.get("type") != "website"]

    for source in website_sources:
        mark_processing(source)
        result, source_documents, discovered = scrape_source(source, limits)
        record_result(result, source_documents, discovered)
        if discovered:
            registered = api.call(
                "register_discovered_sources",
                projectId=project_id,
                runId=run_id,
                sources=discovered,
            ).get("sources", [])
            for discovered_source in registered:
                if discovered_source["id"] not in queued_source_ids:
                    queued_source_ids.add(discovered_source["id"])
                    remaining_sources.append(discovered_source)

    max_workers = max(1, min(int(os.getenv("BRE_MAX_PARALLEL_SOURCE_SCRAPES", "3")), 5, len(remaining_sources) or 1))
    for source in remaining_sources:
        mark_processing(source)
    with ThreadPoolExecutor(max_workers=max_workers) as executor:
        future_sources = {executor.submit(scrape_source, source, limits): source for source in remaining_sources}
        for future in as_completed(future_sources):
            result, source_documents, discovered = future.result()
            record_result(result, source_documents, discovered)

    website_ok = any(item["sourceType"] == "website" and item["status"] == "completed" for item in source_results)
    if run_mode == "source_retry":
        existing = api.call(
            "get_worker_normalization_documents",
            projectId=project_id,
            excludedSourceIds=list(queued_source_ids),
        )
        website_ok = website_ok or bool(existing.get("websiteCompleted"))
        documents = (existing.get("documents") or []) + documents
    context_fields = []
    ai_error = None
    ai_input_hash = None
    if website_ok:
        context_fields, ai_error, ai_input_hash = normalize_context(documents)
    api.call(
        "complete_worker_job",
        messageId=message_id,
        projectId=project_id,
        runId=run_id,
        sourceResults=source_results,
        documents=documents,
        discoveredSources=discovered_sources,
        contextFields=context_fields,
        runMode=run_mode,
        aiModel=os.getenv("BRE_NORMALIZATION_MODEL", "gpt-5.4"),
        aiError=ai_error,
        aiInputHash=ai_input_hash,
    )


def _fail_job(api: BreApi, job: dict, exc: Exception) -> None:
    message = job.get("message") or {}
    api.call(
        "fail_worker_job",
        messageId=job.get("msg_id"),
        projectId=message.get("projectId"),
        runId=message.get("runId"),
        errorCode="worker_failed",
        errorMessage=str(exc)[:2000],
    )


def process_catalog_job(api: BreApi, job: dict) -> None:
    """Indexa los documentos del catálogo de un negocio (RAG).

    Un documento que falla marca SOLO ese documento y la corrida queda `partial`:
    un PDF escaneado no puede impedir que se indexe la lista de precios que sí se
    pudo leer.
    """
    from openai import OpenAI

    project_id = job["projectId"]
    run_id = job["runId"]
    documents = job.get("documents") or []
    model = job.get("embeddingModel") or "text-embedding-3-small"
    max_chunks = int(job.get("maxChunksPerProject") or 6000)

    client = OpenAI(api_key=job["openAiKey"])
    http = httpx.Client(timeout=120, follow_redirects=True)

    completed = 0
    errors: list[dict] = []
    indexed_total = 0

    for document in documents:
        document_id = document["documentId"]
        file_name = document.get("fileName") or "documento"
        try:
            response = http.get(document["downloadUrl"])
            response.raise_for_status()
            chunks = build_chunks(file_name, response.content)
            if not chunks:
                raise UnsupportedDocumentError("No se pudo extraer texto del documento.")

            remaining = max_chunks - indexed_total
            truncated = False
            if remaining <= 0:
                raise UnsupportedDocumentError(
                    "Se alcanzó el máximo de fragmentos indexables para este negocio."
                )
            if len(chunks) > remaining:
                # Se corta en vez de rechazar: es preferible indexar parte del
                # catálogo a dejar el documento entero fuera.
                chunks = chunks[:remaining]
                truncated = True

            embedded = embed_chunks(client, chunks, model)
            indexed_total += len(embedded)

            api.call(
                "submit_catalog_chunks",
                projectId=project_id,
                documentId=document_id,
                embeddingModel=model,
                status="partial" if truncated else "indexed",
                chunks=[chunk.to_payload() for chunk in embedded],
            )
            completed += 1
        except Exception as exc:  # noqa: BLE001 — un documento roto no aborta la corrida
            message = str(exc)[:1000]
            print(f"catalog: fallo en {file_name}: {message}", file=sys.stderr, flush=True)
            errors.append({"documentId": document_id, "fileName": file_name, "error": message})
            try:
                api.call(
                    "fail_catalog_document",
                    documentId=document_id,
                    errorCode="unsupported_document" if isinstance(exc, UnsupportedDocumentError) else "ingestion_failed",
                    errorMessage=message,
                )
            except Exception as report_error:  # noqa: BLE001
                print(f"catalog: no se pudo reportar el fallo: {report_error}", file=sys.stderr, flush=True)

    http.close()
    api.call(
        "complete_catalog_job",
        runId=run_id,
        projectId=project_id,
        messageId=job.get("messageId"),
        documentsCompleted=completed,
        errors=errors,
    )


def claim_and_process_catalog(api: BreApi) -> bool:
    """Atiende una ingesta de catálogo si la hay. Devuelve si procesó algo."""
    job = api.call("claim_catalog_job", visibilityTimeout=1800).get("job")
    if not job:
        return False
    process_catalog_job(api, job)
    return True


def run_loop(api: BreApi, config: WorkerConfig) -> int:
    """Poll forever and process jobs as they arrive. Used for local/on-premise
    runs (docker run, no orchestrator) where nothing else wakes the worker up."""
    while True:
        try:
            job = api.call("claim_worker_job", visibilityTimeout=1800).get("job")
            if not job:
                # Las dos colas están separadas a propósito (una ingesta de 50 MB
                # no debe competir con un scrape), así que se atienden ambas.
                if not claim_and_process_catalog(api):
                    time.sleep(config.poll_seconds)
                continue
            try:
                process_job(api, job)
            except Exception as exc:
                _fail_job(api, job, exc)
        except KeyboardInterrupt:
            return 0
        except Exception as exc:
            print(f"Worker loop error: {exc}", file=sys.stderr, flush=True)
            time.sleep(max(config.poll_seconds, 5))


def run_once(api: BreApi, config: WorkerConfig) -> int:
    """Claim and process a single job, then exit. Used by Cloud Run Jobs:
    onboarding-bre-api triggers one execution per enqueued scrape, so each
    container only needs to grab whatever is next in the queue and stop —
    no polling loop, no idle billing between onboardings."""
    deadline = time.monotonic() + max(config.poll_seconds * 6, 30)
    job = None
    while time.monotonic() < deadline:
        job = api.call("claim_worker_job", visibilityTimeout=1800).get("job")
        if job:
            break
        # Una ejecución también sirve para indexar catálogo: onboarding-bre-api
        # dispara el Job igual para las dos colas, y así un contenedor que
        # despertó por una ingesta no se va de vacío.
        if claim_and_process_catalog(api):
            return 0
        time.sleep(config.poll_seconds)

    if not job:
        print("No job available to claim; exiting.", file=sys.stderr, flush=True)
        return 0

    try:
        process_job(api, job)
    except Exception as exc:
        _fail_job(api, job, exc)
        return 1
    return 0


def main() -> int:
    config = WorkerConfig.from_env()
    api = BreApi(config)
    run_mode = os.getenv("BRE_RUN_MODE", "loop").strip().lower()
    if run_mode == "once":
        return run_once(api, config)
    return run_loop(api, config)


if __name__ == "__main__":
    raise SystemExit(main())
