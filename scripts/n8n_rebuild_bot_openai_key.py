# -*- coding: utf-8 -*-
"""
Reconstruye la sección de IA de los workflows del bot para que use la API key de
OpenAI del PROPIO NEGOCIO (SL-PMO-010).

Motivo: los nodos LangChain (`agent` / `lmChatOpenAi`) fijan la credencial en
tiempo de diseño y no aceptan expresiones, así que no se puede resolver la clave
por negocio en runtime. Se verificó además que `options.baseURL` es ignorado en
esta instancia (probado con expresión y con URL estática). La única vía es
controlar la petición completa con un nodo HTTP Request.

ANTES:
    RENDER_PROMPT_FROM_DB --main--> AI Agent Conversational --main--> RESPONSE_CHUNKER_FINAL
                                          ^ai_languageModel: OpenAI Chat Model      + Get Chat History1
                                          ^ai_memory:        Postgres Chat Memory1

DESPUÉS:
    RENDER_PROMPT_FROM_DB
      -> BOT_LOAD_MEMORY   (Postgres: últimos 30 turnos de n8n_chat_histories)
      -> BOT_BUILD_REQUEST (Code: arma {model, messages} con system+historial+turno actual)
      -> BOT_OPENAI_CHAT   (HTTP Request a OpenAI con la clave del negocio)
      -> BOT_PARSE_RESPONSE(Code: emite { output } — contrato de RESPONSE_CHUNKER_FINAL)
      -> BOT_SAVE_MEMORY   (Postgres: persiste turno humano + turno IA, devuelve { output })
      -> RESPONSE_CHUNKER_FINAL + Get Chat History1
"""
import json
import os
import sys
import urllib.request

# El token de la API de n8n es secreto y NO se commitea (ver N8N_WORKFLOW.md §0).
#   export N8N_API_TOKEN="<n8n api key>"
#   python3 scripts/n8n_rebuild_bot_openai_key.py
TOKEN = os.environ.get("N8N_API_TOKEN", "").strip()
if not TOKEN:
    sys.exit("Falta N8N_API_TOKEN en el entorno. Ver N8N_WORKFLOW.md §0.")

BASE = os.environ.get("N8N_HOST", "https://primary-production-407f7.up.railway.app").rstrip("/")
PG_CRED = {"id": "0bbeSrwCut57D5Gb", "name": "Simplia Leads SaaS Production"}

WORKFLOWS = {
    "citas": "AxLLw9gXslVlv4Mn",
    "reuniones": "wPpki2jnvFZNInw3",
}

OLD_AI_NODES = ["AI Agent Conversational", "OpenAI Chat Model", "Postgres Chat Memory1"]

SESSION_EXPR = ("{{ $('Variables').first().json.project_id }}::"
                "{{ $('Variables').first().json.conversation_id }}")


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


# --------------------------------------------------------------------------
# Código de los nodos Code
# --------------------------------------------------------------------------

BUILD_REQUEST_JS = r"""
// =====================================================
// BOT_BUILD_REQUEST
// Arma el cuerpo para POST /v1/chat/completions.
//
// Reemplaza lo que antes hacía el nodo "AI Agent Conversational"
// junto con "Postgres Chat Memory1": el prompt de sistema es el
// compiled_prompt del negocio y el historial se reconstruye a
// mano desde n8n_chat_histories (ver BOT_LOAD_MEMORY).
// Mode: Run Once for All Items
// =====================================================

const MODEL = 'o3-mini';
const MAX_TURNS = 30; // equivalente a contextWindowLength del nodo de memoria

function nodeJson(name) {
  try { return $(name).first().json ?? {}; } catch (e) { return {}; }
}

const compiledPrompt = nodeJson('RENDER_PROMPT_FROM_DB').compiled_prompt;
if (!compiledPrompt) {
  throw new Error('BOT_BUILD_REQUEST: RENDER_PROMPT_FROM_DB no entregó compiled_prompt.');
}

const apiKey = nodeJson('Variables').openai_api_key_bot;
if (!apiKey) {
  // Falla explícita y en español: es un problema de configuración del negocio,
  // no un error técnico. El negocio carga su clave en el paso "API key de
  // OpenAI" de su configuración inicial.
  throw new Error(
    'El negocio no tiene configurada su API key de OpenAI (openai_api_key_bot). ' +
    'Debe cargarla en su configuración inicial antes de que el asistente pueda responder.'
  );
}

const currentMessage = nodeJson('Message & Date').message;
if (!currentMessage) {
  throw new Error('BOT_BUILD_REQUEST: no hay mensaje entrante que responder.');
}

// BOT_LOAD_MEMORY devuelve los turnos MÁS NUEVOS PRIMERO (order by id desc)
// y con alwaysOutputData puede venir un item vacío si no hay historial.
const rows = $input.all()
  .map(i => i.json)
  .filter(r => r && r.message);

const history = rows.slice(0, MAX_TURNS).reverse(); // a orden cronológico

const messages = [{ role: 'system', content: String(compiledPrompt) }];

for (const row of history) {
  const m = row.message || {};
  const content = (m.data && m.data.content) || m.content || '';
  if (!content) continue;
  const type = m.type;
  if (type === 'human') messages.push({ role: 'user', content: String(content) });
  else if (type === 'ai') messages.push({ role: 'assistant', content: String(content) });
}

messages.push({ role: 'user', content: String(currentMessage) });

return [{ json: { model: MODEL, messages } }];
""".strip()


PARSE_RESPONSE_JS = r"""
// =====================================================
// BOT_PARSE_RESPONSE
// Extrae el texto de la respuesta de OpenAI y lo emite como
// { output }, que es EXACTAMENTE lo que espera
// RESPONSE_CHUNKER_FINAL (lee item.output ?? item.text ?? item.message).
// Mode: Run Once for All Items
// =====================================================

const resp = $input.first().json ?? {};

if (resp.error) {
  const msg = resp.error.message || JSON.stringify(resp.error);
  throw new Error('OpenAI rechazó la petición: ' + msg);
}

const choice = (resp.choices && resp.choices[0]) || {};
const content = (choice.message && choice.message.content) || '';

if (!content || !String(content).trim()) {
  throw new Error('OpenAI devolvió una respuesta vacía (finish_reason: ' + (choice.finish_reason || 'desconocido') + ').');
}

return [{ json: { output: String(content).trim() } }];
""".strip()


# Insert de los dos turnos + devolución de { output } para no romper la cadena.
# El CTE que modifica datos se ejecuta siempre, aunque el SELECT no lo lea.
# Solo se insertan (session_id, message): el trigger
# set_n8n_chat_history_tenant_columns deriva bre_project_id / conversation_id /
# organization_id del session_id, e id es GENERATED ALWAYS AS IDENTITY.
# Se usan parámetros ($1..$3) en vez de interpolar texto en el SQL: el contenido
# viene del usuario y del modelo, y podría contener comillas.
SAVE_MEMORY_SQL = """
with guardado as (
  insert into public.n8n_chat_histories (session_id, message)
  values
    ($1, jsonb_build_object('type', 'human', 'data', jsonb_build_object('content', $2::text))),
    ($1, jsonb_build_object('type', 'ai',    'data', jsonb_build_object('content', $3::text)))
  returning 1
)
select $3::text as output;
""".strip()

LOAD_MEMORY_SQL = f"""
select message
from public.n8n_chat_histories
where session_id = '{SESSION_EXPR}'
order by id desc
limit 30;
""".strip()


def build_new_nodes(anchor_x, anchor_y):
    """Los 5 nodos que reemplazan al agente, la memoria y el modelo."""
    y = anchor_y
    return [
        {
            "parameters": {
                "operation": "executeQuery",
                "query": LOAD_MEMORY_SQL,
                "options": {},
            },
            "type": "n8n-nodes-base.postgres",
            "typeVersion": 2.6,
            "position": [anchor_x, y],
            "id": "b07-1oad-4e11-8e11-memoryloader01",
            "name": "BOT_LOAD_MEMORY",
            "credentials": {"postgres": PG_CRED},
            # Una conversación nueva no tiene historial: sin esto el nodo no
            # emite items y la rama entera se detendría.
            "alwaysOutputData": True,
            "notes": "Historial de la conversación (equivale a Postgres Chat Memory1).",
        },
        {
            "parameters": {"jsCode": BUILD_REQUEST_JS},
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [anchor_x + 200, y],
            "id": "b07-bu1d-4e22-8e22-buildrequest02",
            "name": "BOT_BUILD_REQUEST",
            "notes": "Arma system + historial + turno actual para OpenAI.",
        },
        {
            "parameters": {
                "method": "POST",
                "url": "https://api.openai.com/v1/chat/completions",
                "sendHeaders": True,
                "headerParameters": {
                    "parameters": [
                        {
                            "name": "Authorization",
                            # Clave del PROPIO NEGOCIO, resuelta por Resolve Business.
                            "value": "=Bearer {{ $('Variables').first().json.openai_api_key_bot }}",
                        }
                    ]
                },
                "sendBody": True,
                "specifyBody": "json",
                "jsonBody": "={{ JSON.stringify($json) }}",
                "options": {
                    "timeout": 120000,
                    "response": {"response": {"neverError": True, "responseFormat": "json"}},
                },
            },
            "type": "n8n-nodes-base.httpRequest",
            "typeVersion": 4.2,
            "position": [anchor_x + 400, y],
            "id": "b07-http-4e33-8e33-openaichat003",
            "name": "BOT_OPENAI_CHAT",
            "notes": "Llama a OpenAI con la API key del negocio (su cuenta paga este consumo).",
        },
        {
            "parameters": {"jsCode": PARSE_RESPONSE_JS},
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [anchor_x + 600, y],
            "id": "b07-pars-4e44-8e44-parseresp0004",
            "name": "BOT_PARSE_RESPONSE",
            "notes": "Emite { output }, el contrato que espera RESPONSE_CHUNKER_FINAL.",
        },
        {
            "parameters": {
                "operation": "executeQuery",
                "query": SAVE_MEMORY_SQL,
                "options": {
                    "queryReplacement": (
                        "={{ [ $('Variables').first().json.project_id + '::' + "
                        "$('Variables').first().json.conversation_id, "
                        "$('Message & Date').first().json.message, "
                        "$json.output ] }}"
                    )
                },
            },
            "type": "n8n-nodes-base.postgres",
            "typeVersion": 2.6,
            "position": [anchor_x + 800, y],
            "id": "b07-save-4e55-8e55-savememory005",
            "name": "BOT_SAVE_MEMORY",
            "credentials": {"postgres": PG_CRED},
            "notes": "Persiste turno humano + turno IA y reemite { output }.",
        },
    ]


def rebuild(label, wf_id):
    print(f"\n{'='*64}\n{label}  ({wf_id})\n{'='*64}")
    status, wf = api("GET", f"/workflows/{wf_id}")
    if status != 200:
        print("  ERROR al leer:", wf); return False

    nodes = wf["nodes"]
    conns = wf["connections"]
    by_name = {n["name"]: n for n in nodes}

    # --- 1) Resolve Business: agregar la clave del bot ------------------
    rb = by_name["Resolve Business"]
    q = rb["parameters"]["query"]
    if "openai_api_key_bot" in q:
        print("  · Resolve Business ya traía openai_api_key_bot")
    else:
        marker = "public.get_organization_secret(oca.organization_id, 'chatwoot_api_token') as chatwoot_api_token,"
        assert marker in q, "no se encontró el ancla en Resolve Business"
        q = q.replace(
            marker,
            marker + "\n  public.get_organization_secret(oca.organization_id, 'openai_api_key_bot') as openai_api_key_bot,",
        )
        rb["parameters"]["query"] = q
        print("  · Resolve Business: + openai_api_key_bot")

    # --- 2) Variables: propagar la clave --------------------------------
    var = by_name["Variables"]
    asgs = var["parameters"]["assignments"]["assignments"]
    if any(a["name"] == "openai_api_key_bot" for a in asgs):
        print("  · Variables ya traía openai_api_key_bot")
    else:
        asgs.append({
            "id": "openai-bot-key-tenant-0001",
            "name": "openai_api_key_bot",
            "value": "={{ $('Resolve Business').first().json.openai_api_key_bot }}",
            "type": "string",
        })
        print("  · Variables: + openai_api_key_bot")

    # --- 3) Posición y salidas del agente viejo --------------------------
    agent = by_name["AI Agent Conversational"]
    ax, ay = agent["position"]
    downstream = []
    for branch in conns.get("AI Agent Conversational", {}).get("main", []):
        downstream.extend(branch)
    print(f"  · salidas del agente: {[c['node'] for c in downstream]}")

    # --- 4) Quitar los 3 nodos viejos ------------------------------------
    nodes = [n for n in nodes if n["name"] not in OLD_AI_NODES]
    for name in OLD_AI_NODES:
        conns.pop(name, None)
    # y cualquier conexión que apuntara a ellos
    for src, outs in conns.items():
        for ctype, branches in outs.items():
            for branch in branches:
                branch[:] = [c for c in branch if c["node"] not in OLD_AI_NODES]
    print(f"  · eliminados: {', '.join(OLD_AI_NODES)}")

    # --- 5) Nodos nuevos --------------------------------------------------
    new_nodes = build_new_nodes(ax, ay)
    nodes.extend(new_nodes)

    # --- 6) Cableado ------------------------------------------------------
    conns["RENDER_PROMPT_FROM_DB"] = {"main": [[{"node": "BOT_LOAD_MEMORY", "type": "main", "index": 0}]]}
    conns["BOT_LOAD_MEMORY"] = {"main": [[{"node": "BOT_BUILD_REQUEST", "type": "main", "index": 0}]]}
    conns["BOT_BUILD_REQUEST"] = {"main": [[{"node": "BOT_OPENAI_CHAT", "type": "main", "index": 0}]]}
    conns["BOT_OPENAI_CHAT"] = {"main": [[{"node": "BOT_PARSE_RESPONSE", "type": "main", "index": 0}]]}
    conns["BOT_PARSE_RESPONSE"] = {"main": [[{"node": "BOT_SAVE_MEMORY", "type": "main", "index": 0}]]}
    # BOT_SAVE_MEMORY hereda EXACTAMENTE las salidas que tenía el agente, y va
    # después de guardar: "Get Chat History1" lee de la BD el último mensaje de
    # la IA, así que debe correr con la memoria ya persistida.
    conns["BOT_SAVE_MEMORY"] = {"main": [downstream]}
    print(f"  · BOT_SAVE_MEMORY -> {[c['node'] for c in downstream]}")

    # --- 7) PUT (solo los campos que acepta la API pública) ---------------
    payload = {
        "name": wf["name"],
        "nodes": nodes,
        "connections": conns,
        "settings": {"executionOrder": "v1"},
    }
    status, resp = api("PUT", f"/workflows/{wf_id}", payload)
    if status != 200:
        print("  ERROR al guardar:", str(resp)[:800]); return False
    print(f"  ✓ guardado (HTTP {status})")
    return True


ok = all(rebuild(lbl, wid) for lbl, wid in WORKFLOWS.items())
sys.exit(0 if ok else 1)
