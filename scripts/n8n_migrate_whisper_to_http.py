# -*- coding: utf-8 -*-
"""
Migra la transcripción de notas de voz (Whisper) a un nodo HTTP Request para que
use la API key de OpenAI DEL NEGOCIO, igual que ya hace el chat (SL-PMO-010).

Antes:  Download Audio1 -> OpenAI2 (langchain.openAi, credencial FIJA) -> Prepare Text1
Después: Download Audio1 -> BOT_WHISPER_TRANSCRIBE (HTTP) -> Prepare Text1

Contratos verificados antes de tocar nada:
  * `Download Audio1` entrega el audio en la propiedad binaria `file`.
  * `Prepare Text1` lee `$json.text`, y POST /v1/audio/transcriptions devuelve
    exactamente {"text": "..."} — reemplazo directo, sin adaptador.
  * `Variables` (que trae openai_api_key_bot) es ancestro de `Download Audio1`,
    así que la expresión resuelve.
  * Cero expresiones del workflow referencian $('OpenAI2'), así que renombrarlo
    es seguro.
"""
import json
import os
import sys
import urllib.request

TOKEN = os.environ.get("N8N_API_TOKEN", "").strip()
if not TOKEN:
    sys.exit("Falta N8N_API_TOKEN en el entorno. Ver N8N_WORKFLOW.md §0.")
BASE = os.environ.get("N8N_HOST", "https://primary-production-407f7.up.railway.app").rstrip("/")

WORKFLOWS = {"citas": "AxLLw9gXslVlv4Mn", "reuniones": "wPpki2jnvFZNInw3"}
OLD = "OpenAI2"
NEW = "BOT_WHISPER_TRANSCRIBE"


def api(method, path, payload=None):
    req = urllib.request.Request(
        f"{BASE}/api/v1{path}",
        method=method,
        headers={"X-N8N-API-KEY": TOKEN, "Content-Type": "application/json"},
        data=json.dumps(payload).encode("utf-8") if payload is not None else None,
    )
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8")


def migrate(label, wf_id):
    print(f"\n{'='*60}\n{label} ({wf_id})\n{'='*60}")
    status, wf = api("GET", f"/workflows/{wf_id}")
    if status != 200:
        print("  ERROR al leer:", wf)
        return False

    nodes = wf["nodes"]
    conns = wf["connections"]
    by_name = {n["name"]: n for n in nodes}

    if NEW in by_name:
        print(f"  · {NEW} ya existe, nada que hacer")
        return True
    if OLD not in by_name:
        print(f"  · no se encontró {OLD}")
        return False

    old_node = by_name[OLD]
    pos = old_node.get("position", [0, 0])
    raw = json.dumps(wf, ensure_ascii=False)
    refs = raw.count(f"$('{OLD}')")
    print(f"  · referencias $('{OLD}') en expresiones: {refs}")
    if refs:
        print("    ABORTA: hay expresiones que dependen del nombre viejo")
        return False

    downstream = []
    for branch in conns.get(OLD, {}).get("main", []):
        downstream.extend(branch)
    print(f"  · salidas: {[c['node'] for c in downstream]}")

    # Reemplazar el nodo
    nodes = [n for n in nodes if n["name"] != OLD]
    nodes.append({
        "parameters": {
            "method": "POST",
            "url": "https://api.openai.com/v1/audio/transcriptions",
            "sendHeaders": True,
            "headerParameters": {
                "parameters": [{
                    "name": "Authorization",
                    # Clave del PROPIO NEGOCIO: su cuenta de OpenAI paga también
                    # la transcripción de las notas de voz.
                    "value": "=Bearer {{ $('Variables').first().json.openai_api_key_bot }}",
                }]
            },
            "contentType": "multipart-form-data",
            "sendBody": True,
            "bodyParameters": {
                "parameters": [
                    # `file` es la propiedad binaria que produce Download Audio1.
                    {"parameterType": "formBinaryData", "name": "file", "inputDataFieldName": "file"},
                    {"name": "model", "value": "whisper-1"},
                ]
            },
            "options": {"timeout": 120000},
        },
        "type": "n8n-nodes-base.httpRequest",
        "typeVersion": 4.2,
        "position": pos,
        "id": "b07-whis-4e66-8e66-whispertrans06",
        "name": NEW,
        "notes": "Transcribe notas de voz con la API key de OpenAI del negocio. Devuelve {text}, que es lo que espera Prepare Text1.",
    })

    # Reconectar
    conns.pop(OLD, None)
    for src, outs in conns.items():
        for ctype, branches in outs.items():
            for branch in branches:
                for conn in branch:
                    if conn.get("node") == OLD:
                        conn["node"] = NEW
    conns[NEW] = {"main": [downstream]}

    payload = {
        "name": wf["name"],
        "nodes": nodes,
        "connections": conns,
        "settings": {"executionOrder": "v1"},
    }
    status, resp = api("PUT", f"/workflows/{wf_id}", payload)
    if status != 200:
        print("  ERROR al guardar:", str(resp)[:600])
        return False
    print(f"  ✓ {OLD} -> {NEW} (HTTP {status})")
    return True


ok = all(migrate(l, i) for l, i in WORKFLOWS.items())
sys.exit(0 if ok else 1)
