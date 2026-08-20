import unittest
from unittest.mock import patch

from app.main import WorkerConfig, process_job, run_once


def document(source_id: str, source_type: str, text: str) -> dict:
    return {
        "sourceId": source_id,
        "sourceType": source_type,
        "url": f"https://example.com/{source_id}",
        "title": source_type,
        "extractedText": text,
        "rawContent": text,
        "contentType": "text/plain",
        "contentHash": f"hash-{source_id}",
        "capturedAt": "2026-06-15T00:00:00Z",
        "metadata": {},
    }


class FakeApi:
    def __init__(self):
        self.calls = []

    def call(self, action: str, **payload):
        self.calls.append((action, payload))
        if action == "get_worker_normalization_documents":
            return {
                "websiteCompleted": True,
                "documents": [document("website-1", "website", "Sitio web principal")],
            }
        return {}


class WorkerIntegrationTests(unittest.TestCase):
    @patch("app.main.normalize_context")
    @patch("app.main.scrape_social")
    def test_social_retry_rebuilds_context_with_existing_website_documents(self, scrape_social, normalize_context):
        scrape_social.return_value = [document("social-1", "facebook", "Contenido social nuevo")]
        normalize_context.return_value = ([{"key": "commercial_name"}], None, "input-hash")
        api = FakeApi()

        process_job(api, {
            "msg_id": 123,
            "message": {
                "projectId": "project-1",
                "runId": "run-1",
                "mode": "source_retry",
                "sources": [{"id": "social-1", "type": "facebook", "url": "https://facebook.com/example"}],
                "limits": {"maxPages": 5, "maxDepth": 1},
            },
        })

        normalized_documents = normalize_context.call_args.args[0]
        self.assertEqual({item["sourceType"] for item in normalized_documents}, {"website", "facebook"})
        complete_payload = next(payload for action, payload in api.calls if action == "complete_worker_job")
        self.assertEqual(complete_payload["contextFields"], [{"key": "commercial_name"}])
        self.assertEqual(complete_payload["sourceResults"][0]["status"], "completed")


class ClaimingFakeApi(FakeApi):
    """FakeApi whose claim_worker_job returns a queued job once, then nothing —
    mirrors a single Cloud Run Job execution claiming exactly one message."""

    def __init__(self, job: dict):
        super().__init__()
        self._job = job

    def call(self, action: str, **payload):
        if action == "claim_worker_job":
            self.calls.append((action, payload))
            job, self._job = self._job, None
            return {"job": job} if job else {}
        return super().call(action, **payload)


class RunOnceTests(unittest.TestCase):
    @patch("app.main.normalize_context")
    @patch("app.main.scrape_social")
    def test_run_once_claims_and_processes_a_single_job(self, scrape_social, normalize_context):
        scrape_social.return_value = [document("social-1", "facebook", "Contenido social nuevo")]
        normalize_context.return_value = ([{"key": "commercial_name"}], None, "input-hash")
        job = {
            "msg_id": 456,
            "message": {
                "projectId": "project-2",
                "runId": "run-2",
                "mode": "source_retry",
                "sources": [{"id": "social-1", "type": "facebook", "url": "https://facebook.com/example"}],
                "limits": {"maxPages": 5, "maxDepth": 1},
            },
        }
        api = ClaimingFakeApi(job)
        config = WorkerConfig(supabase_url="https://example.test", supabase_anon_key="anon", worker_secret="secret", poll_seconds=0.01)

        result = run_once(api, config)

        self.assertEqual(result, 0)
        complete_payload = next(payload for action, payload in api.calls if action == "complete_worker_job")
        self.assertEqual(complete_payload["runId"], "run-2")

    @patch("app.main.time.sleep")
    @patch("app.main.time.monotonic")
    def test_run_once_exits_cleanly_when_no_job_becomes_available(self, monotonic, sleep):
        # 1 call to set the deadline + 3 loop-condition checks (last one expires it).
        monotonic.side_effect = [0, 1, 2, 999]
        api = FakeApi()
        config = WorkerConfig(supabase_url="https://example.test", supabase_anon_key="anon", worker_secret="secret", poll_seconds=0.01)

        result = run_once(api, config)

        self.assertEqual(result, 0)
        self.assertTrue(api.calls)
        # run_once atiende las dos colas separadas (scraping y catálogo). Si
        # ambas están vacías solo debe consultar claims; nunca debe ejecutar ni
        # completar un trabajo fantasma.
        self.assertTrue(all(action in {"claim_worker_job", "claim_catalog_job"} for action, _ in api.calls))
        self.assertEqual([action for action, _ in api.calls].count("claim_worker_job"), 2)
        self.assertEqual([action for action, _ in api.calls].count("claim_catalog_job"), 2)


if __name__ == "__main__":
    unittest.main()
