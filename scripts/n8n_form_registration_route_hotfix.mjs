import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
const base=(process.env.N8N_BASE_URL||"https://primary-production-407f7.up.railway.app").replace(/\/$/,"");const token=process.env.N8N_API_TOKEN||"";const id="iyNiZMuWGmkmiRaY";const apply=process.argv.includes("--apply");
async function api(route,opt={}){const r=await fetch(base+"/api/v1"+route,{...opt,headers:{"X-N8N-API-KEY":token,"Content-Type":"application/json",...(opt.headers||{})}});const t=await r.text();const b=t?JSON.parse(t):null;if(!r.ok)throw Error(`${r.status}: ${t}`);return b}
const wf=await api(`/workflows/${id}`);const source=wf.nodes.find(x=>x.name==="Compose Deterministic Waitlist W1");const gate=wf.nodes.find(x=>x.name==="Form Lead Priority Gate?");if(!source||!gate)throw Error("Faltan nodos de formulario");
let form=wf.nodes.find(x=>x.name==="Compose Form Waitlist Registration");if(!form){form=JSON.parse(JSON.stringify(source));form.id=crypto.randomUUID();form.name="Compose Form Waitlist Registration";form.position=[28384,7200];wf.nodes.push(form)}
form.parameters.jsCode=`const identity = $('Normalize Waitlist Identity').first().json || {};
const fetched = $('Fetch Waitlist Conversation Messages').first().json || {};
const webhook = $('Webhook').first().json || {};
const texts = [
  ...(Array.isArray(fetched.payload) ? fetched.payload : []),
  ...(Array.isArray(webhook.body?.messages) ? webhook.body.messages : []),
  ...(Array.isArray(webhook.body?.conversation?.messages) ? webhook.body.conversation.messages : [])
].map(x => typeof x === 'string' ? x : String(x.content || x.text || '')).join('\\n');
function field(label) { return texts.match(new RegExp('(?:^|\\\\n)\\\\s*' + label + '\\\\s*:\\\\s*([^\\\\n]*)', 'i'))?.[1]?.trim() || ''; }
function phone(value) { let d=String(value||'').replace(/\\D/g,''); if(d.startsWith('00')) d=d.slice(2); if(d.startsWith('5930')) d='593'+d.slice(4); else if(d.length===10&&d.startsWith('0')) d='593'+d.slice(1); else if(d.length===9&&d.startsWith('9')) d='593'+d; return d; }
const fullName = identity.form_full_name || field('Full name|Nombre completo');
const email = String(identity.form_email || field('Email|Correo')).trim().toLowerCase();
const whatsapp = phone(identity.form_phone || field('Phone number|Telefono|Teléfono|WhatsApp'));
return [{json:{output:'[[WAITLIST_REGISTER]]\\nfull_name: '+fullName+'\\ncompany: Pendiente\\njob_title: No indicado\\nemail: '+email+'\\nwhatsapp: '+whatsapp+'\\naccepted_privacy: true\\nidentity_confirmed: true\\nsource: form\\n[[/WAITLIST_REGISTER]]',waitlist_reply_intent:true,waitlist_reply_outcome:'form_register',waitlist_offer_pending_next:'false',waitlist_interest_pending_next:'false',waitlist_data_pending_next:'false'}}];`;
wf.connections["Form Lead Priority Gate?"].main[0]=[{node:"Compose Form Waitlist Registration",type:"main",index:0}];
wf.connections["Compose Form Waitlist Registration"]={main:[[{node:"Parse Waitlist Action",type:"main",index:0}]]};
await mkdir(path.resolve("scripts",".n8n_backups"),{recursive:true});const b=path.resolve("scripts",".n8n_backups",`simplia_chatwoot_pre_form_registration_route_${new Date().toISOString().replace(/[:.]/g,"-")}.json`);await writeFile(b,JSON.stringify(wf,null,2));console.log(`Backup escrito: ${b}`);console.log(`Modo: ${apply?"APPLY":"DRY-RUN"}`);if(apply){const u=await api(`/workflows/${id}`,{method:"PUT",body:JSON.stringify({name:wf.name,nodes:wf.nodes,connections:wf.connections,settings:wf.settings||{executionOrder:"v1"}})});console.log(`Workflow actualizado: ${u.id}`)}
