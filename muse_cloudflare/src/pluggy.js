const enc = new TextEncoder();
const EVENT_TYPES = new Set(["item/created","item/updated","item/error","item/waiting_user_input","item/waiting_user_action","item/deleted","transactions/created","transactions/updated","transactions/deleted"]);
const IMPORT_TYPES = new Set(["item/created","item/updated","transactions/created","transactions/updated","transactions/deleted"]);
const ID = /^[A-Za-z0-9_-]{1,100}$/;
const TOKEN = /^[a-fA-F0-9]{64}$/;
const hex = b => Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");
export function ready(env){
  return env.PLUGGY_WEBHOOK_ENABLED==="true" && ID.test(env.PLUGGY_WEBHOOK_CLIENT_ID||"") && (TOKEN.test(env.PLUGGY_WEBHOOK_TOKEN||"") || /^whsec_[a-fA-F0-9]{64}$/.test(env.PLUGGY_WEBHOOK_SIGNING_SECRET||""));
}
async function equal(a,b){
  const [x,y]=await Promise.all([crypto.subtle.digest("SHA-256",enc.encode(a)),crypto.subtle.digest("SHA-256",enc.encode(b))]);
  return crypto.subtle.timingSafeEqual(x,y);
}
export async function signed(raw,header,secret,now=Date.now()){
  const m=/^t=(\d{1,12}),\s*v1=([a-f0-9]{64})$/.exec(header||"");
  if(!m||Math.abs(now/1000-Number(m[1]))>300)return false;
  const k=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  return equal(hex(await crypto.subtle.sign("HMAC",k,enc.encode(m[1]+"."+raw))),m[2]);
}
export async function verify(request,raw,env){
  if(!ready(env))return false;
  // If a signing secret is configured, signature is mandatory; no fallback.
  if(env.PLUGGY_WEBHOOK_SIGNING_SECRET){
    if(!/^whsec_[a-fA-F0-9]{64}$/.test(env.PLUGGY_WEBHOOK_SIGNING_SECRET))return false;
    return signed(raw,request.headers.get("X-Pluggy-Signature"),env.PLUGGY_WEBHOOK_SIGNING_SECRET);
  }
  const secret=env.PLUGGY_WEBHOOK_TOKEN;
  if(!TOKEN.test(secret||""))return false;
  const path=new URL(request.url).pathname;
  const presented=request.headers.get("X-Webhook-Token") || (path.startsWith("/pluggy/webhook/")?path.slice("/pluggy/webhook/".length):"");
  return TOKEN.test(presented)&&await equal(presented,secret);
}
export function parseEvent(raw,clientId){
  let p;try{p=JSON.parse(raw);}catch{return null;}
  if(!p||p.clientId!==clientId||typeof p.eventId!=="string"||!ID.test(p.eventId))return null;
  if(!EVENT_TYPES.has(p.event))return {ignored:true};
  if(typeof p.itemId!=="string"||!ID.test(p.itemId))return null;
  // Store identifiers only, never bank data, raw payload, or supplied URLs.
  return {id:p.eventId,type:p.event,import:IMPORT_TYPES.has(p.event)};
}
export async function importExisting(url,fetcher=fetch){
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url))throw new Error("backend");
  const response=await fetcher(url,{method:"POST",redirect:"follow",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({funcao:"importarTudoPluggyV513",args:{origem:"WEBHOOK_PLUGGY"},retornarDados:false}),signal:AbortSignal.timeout(120000)});
  if(!response.ok)throw new Error("http");
  const p=await response.json();
  if(!p||p.erro||!Number.isFinite(p.novosBanco)||!Number.isFinite(p.novosCartao))throw new Error("resposta");
  const errors=(p.errosCartao||[]).length+(p.errosConciliacao||[]).length;
  return {novosBanco:p.novosBanco,novosCartao:p.novosCartao,conciliados:Number(p.conciliadosAutomaticamente||0),erros:errors,modoConciliacao:p.modoConciliacao==="MANUAL"?"MANUAL":"nao_confirmado",notificacao:["enviada","falha","sem_movimentos"].includes(p.notificacao?.status)?p.notificacao.status:"backend_sem_confirmacao"};
}
