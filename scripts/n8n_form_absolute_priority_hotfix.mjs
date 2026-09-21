import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
const BASE=(process.env.N8N_BASE_URL||"https://primary-production-407f7.up.railway.app").replace(/\/$/,"");
const TOKEN=process.env.N8N_API_TOKEN||""; const ID="iyNiZMuWGmkmiRaY"; const APPLY=process.argv.includes("--apply");
if(!TOKEN) throw new Error("Falta N8N_API_TOKEN");
async function api(route,opt={}){const r=await fetch(`${BASE}/api/v1${route}`,{...opt,headers:{"X-N8N-API-KEY":TOKEN,"Content-Type":"application/json",...(opt.headers||{})}});const t=await r.text();let b;try{b=t?JSON.parse(t):null}catch{b=t}if(!r.ok)throw new Error(`${r.status}: ${t}`);return b}
const wf=await api(`/workflows/${ID}`); const get=n=>{const x=wf.nodes.find(a=>a.name===n);if(!x)throw new Error(`Falta ${n}`);return x};
const existing=wf.nodes.find(n=>n.name==="Form Lead Priority Gate?");
let gate=existing;
if(!gate){const src=get("Form Lead Detected?");gate=JSON.parse(JSON.stringify(src));gate.id=crypto.randomUUID();gate.name="Form Lead Priority Gate?";gate.position=[25500,8000];wf.nodes.push(gate)}
gate.parameters.conditions.conditions=[{id:"form-lead-priority",leftValue:"={{ String($(\'Build Waitlist Context\').first().json.is_form_lead === true) }}",rightValue:"true",operator:{type:"string",operation:"equals"}}];
wf.connections["Waitlist Conflict?"]={main:[[{node:"Compose Deterministic Waitlist Conflict",type:"main",index:0}],[{node:"Form Lead Priority Gate?",type:"main",index:0}]]};
wf.connections["Form Lead Priority Gate?"]={main:[[{node:"Compose Deterministic Waitlist W1",type:"main",index:0}],[{node:"Waitlist Conflict Follow-up?",type:"main",index:0}]]};
await mkdir(path.resolve("scripts",".n8n_backups"),{recursive:true});const backup=path.resolve("scripts",".n8n_backups",`simplia_chatwoot_pre_form_absolute_priority_${new Date().toISOString().replace(/[:.]/g,"-")}.json`);await writeFile(backup,JSON.stringify(wf,null,2));
console.log(`Backup escrito: ${backup}`);console.log(`Modo: ${APPLY?"APPLY":"DRY-RUN"}`);if(APPLY){const u=await api(`/workflows/${ID}`,{method:"PUT",body:JSON.stringify({name:wf.name,nodes:wf.nodes,connections:wf.connections,settings:wf.settings||{executionOrder:"v1"}})});console.log(`Workflow actualizado: ${u.id}`)}else console.log("Dry-run OK");
