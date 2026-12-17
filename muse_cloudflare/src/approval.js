// Separate human approval channel; never expose these credentials or nonce to MCP.
export const validId=x=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
export const approvalReady=env=>env.MUSE_APPROVAL_ENABLED==="true"&&env.MUSE_ENABLE_WRITES==="true"&&typeof env.MUSE_APPROVAL_SECRET==="string"&&env.MUSE_APPROVAL_SECRET.length>=24&&env.MUSE_APPROVAL_SECRET.length<=128&&env.MUSE_APPROVAL_SECRET!==env.MUSE_TOKEN;
const enc=new TextEncoder();
export async function verifyApprovalSecret(candidate,env){
  if(!approvalReady(env)||typeof candidate!=="string"||candidate.length<24||candidate.length>128)return false;
  const algorithm={name:"HMAC",hash:"SHA-256"},message=enc.encode("muse-human-approval-v1");
  const [actual,expected]=await Promise.all([crypto.subtle.importKey("raw",enc.encode(candidate),algorithm,false,["sign"]),crypto.subtle.importKey("raw",enc.encode(env.MUSE_APPROVAL_SECRET),algorithm,false,["verify"])]);
  return crypto.subtle.verify("HMAC",expected,await crypto.subtle.sign("HMAC",actual,message),message);
}
export const escapeHtml=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const e=escapeHtml;
export const approvalHeaders={"Content-Type":"text/html;charset=utf-8","Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
export function approvalPage(title,body,status=200){
  return new Response(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(title)}</title><style>body{font:16px system-ui;max-width:36rem;margin:2rem auto;padding:0 1rem;color:#182230}input,button{font:inherit;padding:.8rem;box-sizing:border-box;width:100%;margin:.6rem 0}button{background:#14385a;color:white;border:0;border-radius:8px}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f0f3f6;padding:1rem;border-radius:8px}</style><h1>${e(title)}</h1>${body}</html>`,{status,headers:approvalHeaders});
}
export const reviewForm=id=>approvalPage("Revisar conciliação",`<p>Autentique-se com sua senha exclusiva de aprovação. Nenhum lançamento será gravado nesta etapa.</p><form method="post" action="/aprovar/${e(id)}"><input type="hidden" name="acao" value="revisar"><label>Senha de aprovação<input type="password" name="senha" required maxlength="128" autocomplete="current-password"></label><button>Consultar prévia</button></form>`);
export const confirmForm=(id,nonce,preview)=>approvalPage("Conferir e aprovar",`<p>Confira todos os dados antes de confirmar. A aprovação é individual e vale somente para esta prévia.</p><pre>${e(JSON.stringify(preview,null,2))}</pre><form method="post" action="/aprovar/${e(id)}"><input type="hidden" name="acao" value="confirmar"><input type="hidden" name="nonce" value="${e(nonce)}"><button>Confirmar esta conciliação</button></form>`);
export function approvalOrigin(request){
  return request.headers.get("Origin")===new URL(request.url).origin&&String(request.headers.get("Content-Type")||"").split(";")[0]==="application/x-www-form-urlencoded";
}

// Checks scope and exact approved preview; the client must enforce the actual human permission.
export function validateChatApproval(input,row){
  if(input?.confirmado_pelo_usuario!==true||!validId(input.id_confirmacao)||typeof input.resumo_confirmado!=="string")return {erro:"Confirmação explícita, identificador e resumo da prévia obrigatórios.",status:400};
  if(!row||row.id!==input.id_confirmacao)return {erro:"Prévia inexistente.",status:404};
  const draft=JSON.parse(row.payload);
  const actions={CRIAR:"criarLancamentoBancoV510",CONCILIAR:"conciliarMovimentoBancoV510"};
  if(!Object.hasOwn(actions,draft.preview?.acao)||actions[draft.preview.acao]!==draft.funcao)return {erro:"Operação não permitida por este canal.",status:403};
  if(input.resumo_confirmado!==JSON.stringify(draft.preview))return {erro:"Resumo diferente da prévia original. Apresente novamente e solicite outra aprovação.",status:409};
  return {ok:true};
}
