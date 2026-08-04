# -*- coding: utf-8 -*-
"""
Corte de persistencia de citas/reuniones en free trial (docs/business/SL-PMO-011).

En trial el bot debe seguir confirmando por chat, creando el evento de Google
Calendar y enviando los correos (lead + negocio) exactamente igual que en un
negocio pagado — eso ya pasa ANTES del punto que este script toca. Lo único que
se corta es:
  1. el INSERT en public.scheduled_appointments (nodo "create new appointment")
  2. el evento de conversión a Meta CAPI (que cuelga de ese INSERT)

Ambos workflows terminan su cadena de confirmación exactamente igual:

  ... -> "That appointment already exists?" -> [out1, false]
      -> "retrieve values​​from custom attributes"  (¡OJO! el nombre real de
         este nodo lleva DOS caracteres U+200B (zero-width space) entre
         "values" y "from", y existen variantes numeradas ("...attributes1",
         "...attributes3", "...attributes4") de otros nodos parecidos en el
         mismo workflow. Por eso este script NUNCA busca ese nodo por nombre:
         lo encuentra recorriendo `connections` y preguntando quién apunta a
         "create new appointment" (ese nombre sí es estable, sin caracteres
         raros, verificado con codePointAt antes de escribir este script).
      -> "create new appointment" (Supabase insert)
      -> "payload Meta CAPI" -> "CAPI meta"

Este script inserta un nodo IF nuevo, "TRIAL_PERSIST_GATE", justo antes de
"create new appointment": el predecesor real (encontrado por conexión, no por
nombre) pasa a apuntar al gate; la salida "true" (plan_tier = paid) sigue hacia
"create new appointment" tal cual; la salida "false" no va a ningún lado — la
rama simplemente termina ahí para un negocio en trial.

Requiere además:
  - Resolve Business (Postgres, ambos workflows): + columna plan_tier, leída
    de public.organization_plan_tier(oca.organization_id) — la MISMA función
    que usa el frontend y organization-integrations-api/onboarding-bre-api
    (supabase/migrations/20260804120000_plan_tier_and_channels.sql). Ella
    misma permite la llamada desde una conexión Postgres directa (sin sesión
    de PostgREST, auth.role() da NULL) como esta.
  - Variables (Set, ambos workflows): + campo plan_tier, copiado de
    Resolve Business.

Uso:
    export N8N_API_TOKEN="<n8n api key>"
    python3 scripts/n8n_add_trial_gate.py

Respalda cada workflow a disco (JSON tal como estaba) ANTES de tocar nada,
en scripts/.n8n_backups/<workflow>_<timestamp>.json — no se commitea (ver
.gitignore). Aplica primero a "citas", verifica, y solo entonces a "reuniones"
(activo en producción) — mismo runbook de N8N_WORKFLOW.md §0.
"""
import datetime
import json
import os
import sys
import urllib.error
import urllib.request

# Windows' console defaults to cp1252, which can't encode the ✓/✗/· glyphs
# below and crashes mid-run right after a successful save. Force UTF-8 output
# regardless of platform.
sys.stdout.reconfigure(encoding="utf-8")

TOKEN = os.environ.get("N8N_API_TOKEN", "").strip()
if not TOKEN:
    sys.exit("Falta N8N_API_TOKEN en el entorno. Ver N8N_WORKFLOW.md §0.")

BASE = os.environ.get("N8N_HOST", "https://primary-production-407f7.up.railway.app").rstrip("/")

WORKFLOWS = [
    ("citas", "AxLLw9gXslVlv4Mn"),
    ("reuniones", "wPpki2jnvFZNInw3"),
]

TARGET_NODE = "create new appointment"
GATE_NODE_NAME = "TRIAL_PERSIST_GATE"

RESOLVE_BUSINESS_ANCHOR = (
    "public.get_organization_secret(oca.organization_id, 'chatwoot_api_token') as chatwoot_api_token,"
)
RESOLVE_BUSINESS_ADDITION = (
    "\n  public.organization_plan_tier(oca.organization_id) as plan_tier,"
)

BACKUP_DIR = os.path.join(os.path.dirname(__file__), ".n8n_backups")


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
        body = e.read().decode("utf-8")
        try:
            return e.code, json.loads(body)
        except ValueError:
            return e.code, body


def backup(label, wf):
    os.makedirs(BACKUP_DIR, exist_ok=True)
    stamp = datetime.datetime.now(datetime.UTC).strftime("%Y%m%dT%H%M%SZ")
    path = os.path.join(BACKUP_DIR, f"{label}_{stamp}.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(wf, f, ensure_ascii=False, indent=1)
    print(f"  · respaldo: {path}")
    return path


def build_gate_node(anchor_x, anchor_y):
    return {
        "parameters": {
            "conditions": {
                "options": {
                    "caseSensitive": True,
                    "leftValue": "",
                    "typeValidation": "strict",
                    "version": 3,
                },
                "conditions": [
                    {
                        "id": "tr1a1gat3-0000-4000-8000-planTierPaid",
                        "leftValue": "={{ $('Variables').first().json.plan_tier }}",
                        "rightValue": "paid",
                        "operator": {"type": "string", "operation": "equals"},
                    }
                ],
                "combinator": "and",
            },
            "options": {},
        },
        "type": "n8n-nodes-base.if",
        "typeVersion": 2.3,
        "position": [anchor_x - 150, anchor_y - 120],
        "id": "tr1a1gat3-node-4000-8000-persistgate01",
        "name": GATE_NODE_NAME,
        "notes": (
            "Free trial (SL-PMO-011): en trial NO se inserta en "
            "scheduled_appointments ni sale evento Meta CAPI. El evento de "
            "Calendar y los correos ya pasaron antes de este punto — no se tocan."
        ),
    }


def apply_gate(label, wf_id):
    print(f"\n{'=' * 64}\n{label}  ({wf_id})\n{'=' * 64}")
    status, wf = api("GET", f"/workflows/{wf_id}")
    if status != 200:
        print("  ERROR al leer:", wf)
        return False

    backup(label, wf)

    nodes = wf["nodes"]
    conns = wf["connections"]
    by_name = {n["name"]: n for n in nodes}

    # --- 0) Idempotencia: si el gate ya existe, no hacer nada -------------
    if GATE_NODE_NAME in by_name:
        print(f"  · {GATE_NODE_NAME} ya existe, no se toca nada.")
        return True

    # --- 1) Resolve Business: + plan_tier ----------------------------------
    rb = by_name["Resolve Business"]
    q = rb["parameters"]["query"]
    assert RESOLVE_BUSINESS_ANCHOR in q, "no se encontró el ancla en Resolve Business"
    rb["parameters"]["query"] = q.replace(
        RESOLVE_BUSINESS_ANCHOR, RESOLVE_BUSINESS_ANCHOR + RESOLVE_BUSINESS_ADDITION
    )
    print("  · Resolve Business: + plan_tier")

    # --- 2) Variables: + plan_tier ------------------------------------------
    var = by_name["Variables"]
    asgs = var["parameters"]["assignments"]["assignments"]
    assert not any(a["name"] == "plan_tier" for a in asgs), "Variables ya traía plan_tier"
    asgs.append(
        {
            "id": "plan-tier-tenant-0000001",
            "name": "plan_tier",
            "value": "={{ $('Resolve Business').first().json.plan_tier }}",
            "type": "string",
        }
    )
    print("  · Variables: + plan_tier")

    # --- 3) Encontrar el predecesor REAL de "create new appointment" -------
    # Nunca por nombre (ver docstring): se busca recorriendo connections.
    hits = []
    for src_name, out in conns.items():
        for branch_idx, branch in enumerate(out.get("main", [])):
            for link in branch or []:
                if link.get("node") == TARGET_NODE:
                    hits.append((src_name, branch_idx, link))
    assert len(hits) == 1, (
        f"Se esperaba exactamente 1 predecesor de '{TARGET_NODE}', se encontraron {len(hits)}. "
        "El workflow cambió de forma inesperada — abortando sin enviar nada."
    )
    predecessor_name, branch_idx, link = hits[0]
    predecessor = by_name[predecessor_name]
    print(f"  · predecesor real de '{TARGET_NODE}': {predecessor_name!r} (id={predecessor['id']})")

    # --- 4) Insertar el nodo gate y recablear -------------------------------
    ax, ay = by_name[TARGET_NODE]["position"]
    gate = build_gate_node(ax, ay)
    nodes.append(gate)

    # El predecesor deja de apuntar directo a create new appointment...
    link["node"] = GATE_NODE_NAME
    # ...y el gate decide: true (paid) -> create new appointment, false (trial) -> nada.
    conns[GATE_NODE_NAME] = {
        "main": [
            [{"node": TARGET_NODE, "type": "main", "index": 0}],
            [],
        ]
    }
    print(f"  · {predecessor_name!r} -> {GATE_NODE_NAME} -> (true) {TARGET_NODE} / (false) fin de rama")

    # --- 5) PUT (solo los campos que acepta la API pública, sin binaryMode/
    # availableInMCP/active — se preservan solos, ver N8N_WORKFLOW.md §0) ----
    payload = {
        "name": wf["name"],
        "nodes": nodes,
        "connections": conns,
        "settings": {"executionOrder": "v1"},
    }
    status, resp = api("PUT", f"/workflows/{wf_id}", payload)
    if status != 200:
        print("  ERROR al guardar:", str(resp)[:800])
        return False
    print(f"  ✓ guardado (HTTP {status})")

    # --- 6) Verificación: GET de vuelta y comparar lo que debe preservarse -
    status, verify_wf = api("GET", f"/workflows/{wf_id}")
    if status != 200:
        print("  ERROR al verificar:", verify_wf)
        return False
    settings_ok = verify_wf.get("settings", {}).get("binaryMode") == wf.get("settings", {}).get("binaryMode")
    active_ok = verify_wf.get("active") == wf.get("active")
    node_count_ok = len(verify_wf["nodes"]) == len(nodes)
    gate_present = any(n["name"] == GATE_NODE_NAME for n in verify_wf["nodes"])
    print(
        f"  · verificación: settings.binaryMode intacto={settings_ok}, "
        f"active sin cambios={active_ok} ({verify_wf.get('active')}), "
        f"nº de nodos correcto={node_count_ok} ({len(verify_wf['nodes'])}), "
        f"gate presente={gate_present}"
    )
    return settings_ok and active_ok and node_count_ok and gate_present


ok = True
for label, wf_id in WORKFLOWS:
    result = apply_gate(label, wf_id)
    ok = ok and result
    if not result:
        print(f"\nDeteniendo: falló '{label}'. No se continúa con el siguiente workflow.")
        break

sys.exit(0 if ok else 1)
