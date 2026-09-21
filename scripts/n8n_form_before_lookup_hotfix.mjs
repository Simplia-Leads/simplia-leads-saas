import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
const base=(process.env.N8N_BASE_URL||"https://primary-production-407f7.up.railway.app").replace(/\/$/,"");const token=process.env.N8N_API_TOKEN||"";const id="iyNiZMuWGmkmiRaY";const apply=process.argv.includes("--apply");
async function api(route,opt={}){const r=await fetch(base+"/api/v1"+route,{...opt,headers:{"X-N8N-API-KEY":token,"Content-Type":"application/json",...(opt.headers||{})}});const t=await r.text();const b=t?JSON.parse(t):null;if(!r.ok)throw Error(`${r.status}: ${t}`);return b}
const wf=await api(`/workflows/${id}`);const n=wf.nodes.find(x=>x.name==="Form Lead Priority Gate?");if(!n)throw Error("Falta Form Lead Priority Gate?");
wf.connections["Build Waitlist Context"]={main:[[{node:"Form Lead Priority Gate?",type:"main",index:0}]]};
wf.connections["Form Lead Priority Gate?"]={main:[[{node:"Compose Deterministic Waitlist W1",type:"main",index:0}],[{node:"Waitlist Lookup Unavailable?",type:"main",index:0}]]};
await mkdir(path.resolve("scripts",".n8n_backups"),{recursive:true});const b=path.resolve("scripts",".n8n_backups",`simplia_chatwoot_pre_form_before_lookup_${new Date().toISOString().replace(/[:.]/g,"-")}.json`);await writeFile(b,JSON.stringify(wf,null,2));console.log(`Backup escrito: ${b}`);console.log(`Modo: ${apply?"APPLY":"DRY-RUN"}`);if(apply){const u=await api(`/workflows/${id}`,{method:"PUT",body:JSON.stringify({name:wf.name,nodes:wf.nodes,connections:wf.connections,settings:wf.settings||{executionOrder:"v1"}})});console.log(`Workflow actualizado: ${u.id}`)}
