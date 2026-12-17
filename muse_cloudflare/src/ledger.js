import { DurableObject } from "cloudflare:workers";
import { backendUrl } from "./backend.generated.js";
import { snapshot,categories,today } from "./flow.js";
import { validate,fingerprint,normalize,submit,decision } from "./write.js";
import { prepareReconciliation, executeReconciliation } from "./reconcile.js";
import { prepareManagement, executeManagement } from "./management.js";
import { approvalReady, validId, verifyApprovalSecret } from "./approval.js";
const DAY=86400000;
const reply=(data,status=200)=>Response.json(data,{status});
export class MuseLedger extends DurableObject {
  constructor(ctx,env){
    super(ctx,env);
    this.storage=ctx.storage;
    this.sql=ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS drafts (id TEXT PRIMARY KEY, fp TEXT NOT NULL, payload TEXT NOT NULL, created INTEGER NOT NULL, state TEXT NOT NULL, result TEXT)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS drafts_fp ON drafts(fp,created)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS reconciliation_drafts (id TEXT PRIMARY KEY, movement TEXT NOT NULL, payload TEXT NOT NULL, created INTEGER NOT NULL, state TEXT NOT NULL, result TEXT)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS reconciliation_movement ON reconciliation_drafts(movement,created)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS management_drafts (id TEXT PRIMARY KEY, target TEXT NOT NULL, payload TEXT NOT NULL, created INTEGER NOT NULL, state TEXT NOT NULL, result TEXT)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS management_target ON management_drafts(target,created)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS approval_reviews (id TEXT PRIMARY KEY, nonce TEXT NOT NULL, expires INTEGER NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS approval_attempts (id TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires INTEGER NOT NULL)");
  }
  async fetch(request){
    if(request.method!=="POST")return reply({erro:"Método inválido."},405);
    // Only individual reconciliation is eligible, and only via separate owner approval.
    if(!approvalReady(this.env))return reply({erro:"Aprovação humana ainda não configurada; nenhuma gravação liberada."},403);
    try{
      const {action,input}=await request.json();
      if(action==="reconcile_prepare"){
        if(!["CRIAR","CONCILIAR"].includes(input?.acao))return reply({erro:"Somente conciliação individual habilitada nesta etapa."},400);
        const res=await this.prepareReconciliation(input);
        const data=await res.json();
        if(!res.ok)return reply(data,res.status);
        return reply({...data,mensagem:"Apresente a prévia completa. Aguarde nova mensagem de aprovação do proprietário e a autorização nativa do Muse antes de chamar confirmar_conciliacao."});
      }
      if(action==="reconcile_chat_confirm")return await this.chatConfirm(input);
      if(action==="human_review")return await this.humanReview(input);
      if(action==="human_approve")return await this.humanApprove(input);
      return reply({erro:"Operação fora do escopo de conciliação individual."},403);
    }catch{return reply({erro:"Operação indisponível. Não repita uma confirmação de resultado incerto."},500);}
  }
  async chatConfirm(input){
    if(input?.confirmado_pelo_usuario!==true||!validId(input.id_confirmacao)||typeof input.resumo_confirmado!=="string")return reply({erro:"Confirmação explícita, identificador e resumo da prévia obrigatórios."},400);
    const row=this.sql.exec("SELECT * FROM reconciliation_drafts WHERE id=?",input.id_confirmacao).toArray()[0];
    if(!row)return reply({erro:"Prévia inexistente."},404);
    const draft=JSON.parse(row.payload);
    if(!["CRIAR","CONCILIAR"].includes(draft.preview?.acao)||!["criarLancamentoBancoV510","conciliarMovimentoBancoV510"].includes(draft.funcao))return reply({erro:"Operação não permitida por este canal."},403);
    if(input.resumo_confirmado!==JSON.stringify(draft.preview))return reply({erro:"Resumo diferente da prévia original. Apresente novamente e solicite outra aprovação."},409);
    // The authenticated Muse client is responsible for obtaining the user's actual
    // approval before invoking this write. A boolean alone is not independent proof.
    return this.confirmReconciliation(input);
  }
  async humanReview(input){
    const id=input?.id;
    if(!validId(id))return reply({erro:"Prévia inválida."},400);
    const now=Date.now();
    const allowed=this.storage.transactionSync(()=>{
      const row=this.sql.exec("SELECT * FROM reconciliation_drafts WHERE id=?",id).toArray()[0];
      if(decision(row,now)!=="ready")return false;
      const p=this.sql.exec("SELECT * FROM approval_attempts WHERE id=?",id).toArray()[0];
      if(p&&p.expires>now&&p.attempts>=5)return false;
      if(!p||p.expires<=now)this.sql.exec("INSERT OR REPLACE INTO approval_attempts VALUES (?,1,?)",id,now+900000);
      else this.sql.exec("UPDATE approval_attempts SET attempts=attempts+1 WHERE id=?",id);
      return true;
    });
    if(!allowed||!await verifyApprovalSecret(input.senha,this.env))return reply({erro:"Senha inválida, limite atingido ou prévia expirada."},403);
    return this.storage.transactionSync(()=>{
      const row=this.sql.exec("SELECT * FROM reconciliation_drafts WHERE id=?",id).toArray()[0];
      if(decision(row)!=="ready")return reply({erro:"Prévia expirada."},409);
      const nonce=crypto.randomUUID()+crypto.randomUUID();
      this.sql.exec("INSERT OR REPLACE INTO approval_reviews VALUES (?,?,?)",id,nonce,Math.min(row.created+900000,Date.now()+300000));
      return reply({previa:JSON.parse(row.payload).preview,nonce});
    });
  }
  async humanApprove(input){
    const id=input?.id,nonce=input?.nonce;
    if(!validId(id)||typeof nonce!=="string"||nonce.length!==72)return reply({erro:"Aprovação inválida."},400);
    const approved=this.storage.transactionSync(()=>{
      const rev=this.sql.exec("SELECT * FROM approval_reviews WHERE id=?",id).toArray()[0];
      const row=this.sql.exec("SELECT * FROM reconciliation_drafts WHERE id=?",id).toArray()[0];
      if(!rev||rev.nonce!==nonce||rev.expires<=Date.now()||decision(row)!=="ready")return false;
      this.sql.exec("DELETE FROM approval_reviews WHERE id=?",id);
      return true;
    });
    if(!approved)return reply({erro:"Aprovação inválida, já utilizada ou expirada."},409);
    return await this.confirmReconciliation({id_confirmacao:id,confirmado_pelo_usuario:true});
  }

  async prepare(input){
    let item;
    try{item=validate(input);}catch(e){return reply({erro:e.message},400);}
    const data=await snapshot(backendUrl);
    const cat=categories(data).find(c=>normalize(c)===normalize(item.categoria));
    if(!cat)return reply({erro:"Categoria não cadastrada. Consulte listar_categorias."},400);
    item.categoria=cat;
    try{item=validate({...item,vencimento:item.data,situacao:item.status});}catch(e){return reply({erro:e.message},400);}
    const fp=await fingerprint(item),now=Date.now();
    const row=this.storage.transactionSync(()=>{
      const found=this.sql.exec("SELECT * FROM drafts WHERE fp=? AND (state IN ('sending','uncertain') OR (state='done' AND created>?) OR (state='pending' AND created>?)) ORDER BY created DESC LIMIT 1",fp,now-DAY,now-900000).toArray()[0];
      if(found)return found;
      const id=crypto.randomUUID();
      this.sql.exec("INSERT INTO drafts(id,fp,payload,created,state) VALUES (?,?,?,?,'pending')",id,fp,JSON.stringify(item),now);
      return {id,payload:JSON.stringify(item),created:now,state:"pending"};
    });
    if(row.state==="done")return reply({gravado:true,repeticao:true,lancamento:JSON.parse(row.payload),mensagem:"Lançamento igual já gravado nas últimas 24 horas. Não repita."});
    if(row.state!=="pending")return reply({erro:"Lançamento igual com resultado incerto. Confira o fluxo manualmente; não repita."},409);
    return reply({gravado:false,id_confirmacao:row.id,lancamento:JSON.parse(row.payload),expira_em:new Date(row.created+900000).toISOString(),mensagem:"Mostre estes dados e aguarde a confirmação explícita do usuário em uma nova mensagem."});
  }
  async confirm(input){
    if(input.confirmado_pelo_usuario!==true||typeof input.id_confirmacao!=="string"||!/^[0-9a-f-]{36}$/.test(input.id_confirmacao))return reply({erro:"Confirmação explícita e ID válidos obrigatórios."},400);
    const id=input.id_confirmacao;
    // Reserve synchronously before any external call; crash/timeout never permits a second send.
    const claim=this.storage.transactionSync(()=>{
      const row=this.sql.exec("SELECT * FROM drafts WHERE id=?",id).toArray()[0];
      const state=decision(row);
      if(state!=="ready")return {state,row};
      const item=JSON.parse(row.payload);
      if((item.data>today()?"Projetado":"Consolidado")!==item.status)return {state:"expired",row};
      this.sql.exec("UPDATE drafts SET state='sending' WHERE id=?",id);
      return {state:"ready",row,item};
    });
    if(claim.state==="done")return reply({gravado:true,repeticao:true,lancamento:JSON.parse(claim.row.payload),mensagem:claim.row.result});
    if(claim.state!=="ready")return reply({erro:claim.state==="uncertain"?"Resultado incerto. Confira o fluxo; não repita.":"Confirmação expirada ou inexistente. Prepare novamente."},409);
    try{
      // Confirm backend success only if exact response matches existing Apps Script.
      const message=await submit(backendUrl,claim.item);
      this.sql.exec("UPDATE drafts SET state='done',result=? WHERE id=?",message,id);
      return reply({gravado:true,repeticao:false,lancamento:claim.item,mensagem:message});
    }catch{
      this.sql.exec("UPDATE drafts SET state='uncertain' WHERE id=?",id);
      return reply({erro:"Resultado incerto. Confira o aplicativo manualmente. Não reenvie."},409);
    }
  }

  async prepareReconciliation(input){
    if(this.env.MUSE_ENABLE_WRITES!=="true")return reply({erro:"Gravações desativadas."},403);
    let draft;
    try{draft=await prepareReconciliation(backendUrl,input);}catch(e){return reply({erro:e.message},400);}
    const movement=draft.args.idPluggy,now=Date.now(),payload=JSON.stringify(draft);
    const row=this.storage.transactionSync(()=>{
      const old=this.sql.exec("SELECT * FROM reconciliation_drafts WHERE movement=? AND state IN ('sending','uncertain','done') ORDER BY created DESC LIMIT 1",movement).toArray()[0];
      if(old)return old;
      const existing=this.sql.exec("SELECT * FROM reconciliation_drafts WHERE movement=? AND state='pending' AND created>? ORDER BY created DESC LIMIT 1",movement,now-900000).toArray()[0];
      if(existing&&existing.payload===payload)return existing;
      // Changing a proposal invalidates the earlier confirmation for the same movement.
      this.sql.exec("UPDATE reconciliation_drafts SET state='expired' WHERE movement=? AND state='pending'",movement);
      const id=crypto.randomUUID();
      this.sql.exec("INSERT INTO reconciliation_drafts VALUES(?,?,?,?,'pending',NULL)",id,movement,payload,now);
      return {id,payload,created:now,state:"pending"};
    });
    if(row.state==="done")return reply({erro:"Movimento já processado. Atualize as pendências."},409);
    if(row.state!=="pending")return reply({erro:"Há operação de resultado incerto. Verifique o aplicativo; não repita."},409);
    return reply({gravado:false,id_confirmacao:row.id,previa:JSON.parse(row.payload).preview,expira_em:new Date(row.created+900000).toISOString(),mensagem:"Apresente a prévia completa, inclusive valor previsto/realizado, diferença e mudança de data. Aguarde nova mensagem com aprovação expressa do usuário. Não execute automaticamente."});
  }
  async confirmReconciliation(input){
    if(this.env.MUSE_ENABLE_WRITES!=="true")return reply({erro:"Gravações desativadas."},403);
    if(input.confirmado_pelo_usuario!==true||typeof input.id_confirmacao!=="string"||!/^[a-f0-9-]{36}$/.test(input.id_confirmacao))return reply({erro:"Confirmação explícita e ID válidos obrigatórios."},400);
    const id=input.id_confirmacao;
    const claim=this.storage.transactionSync(()=>{
      const row=this.sql.exec("SELECT * FROM reconciliation_drafts WHERE id=?",id).toArray()[0];
      const state=decision(row);
      if(state!=="ready")return {state,row};
      this.sql.exec("UPDATE reconciliation_drafts SET state='sending' WHERE id=?",id);
      return {state,row};
    });
    if(claim.state==="done")return reply({gravado:true,repeticao:true,mensagem:claim.row.result});
    if(claim.state!=="ready")return reply({erro:claim.state==="uncertain"?"Resultado incerto. Confira o aplicativo; não repita.":"Confirmação expirada ou inexistente."},409);
    try{
      const draft=JSON.parse(claim.row.payload);
      const message=await executeReconciliation(backendUrl,draft);
      this.sql.exec("UPDATE reconciliation_drafts SET state='done',result=? WHERE id=?",message,id);
      return reply({gravado:true,repeticao:false,previa:draft.preview,mensagem:message});
    }catch{
      this.sql.exec("UPDATE reconciliation_drafts SET state='uncertain' WHERE id=?",id);
      return reply({erro:"Operação recusada ou com resultado incerto. Confira o aplicativo; não repita."},409);
    }
  }

  async prepareManagement(input){
    if(this.env.MUSE_ENABLE_WRITES!=="true")return reply({erro:"Gravações desativadas."},403);
    let draft;
    try{draft=await prepareManagement(backendUrl,input);}catch(e){return reply({erro:e.message},400);}
    const target=draft.chave,now=Date.now(),payload=JSON.stringify(draft);
    const row=this.storage.transactionSync(()=>{
      const busy=this.sql.exec("SELECT * FROM management_drafts WHERE target=? AND state IN ('sending','uncertain') ORDER BY created DESC LIMIT 1",target).toArray()[0];
      if(busy)return busy;
      const recent=this.sql.exec("SELECT * FROM management_drafts WHERE target=? AND payload=? AND state='done' AND created>? ORDER BY created DESC LIMIT 1",target,payload,now-DAY).toArray()[0];
      if(recent)return recent;
      const existing=this.sql.exec("SELECT * FROM management_drafts WHERE target=? AND state='pending' AND created>? ORDER BY created DESC LIMIT 1",target,now-900000).toArray()[0];
      if(existing&&existing.payload===payload)return existing;
      this.sql.exec("UPDATE management_drafts SET state='expired' WHERE target=? AND state='pending'",target);
      const id=crypto.randomUUID();
      this.sql.exec("INSERT INTO management_drafts VALUES(?,?,?,?,'pending',NULL)",id,target,payload,now);
      return {id,payload,created:now,state:"pending"};
    });
    if(row.state==="done")return reply({gravado:true,repeticao:true,mensagem:row.result});
    if(row.state!=="pending")return reply({erro:"Operação anterior de resultado incerto. Confira o aplicativo; não repita."},409);
    return reply({gravado:false,id_confirmacao:row.id,previa:JSON.parse(row.payload).previa,expira_em:new Date(row.created+900000).toISOString(),mensagem:"Mostre a prévia completa e os efeitos ao usuário. Aguarde aprovação expressa em NOVA mensagem. Não execute por evento, rotina ou regra aprendida."});
  }
  async confirmManagement(input){
    if(this.env.MUSE_ENABLE_WRITES!=="true")return reply({erro:"Gravações desativadas."},403);
    if(input.confirmado_pelo_usuario!==true||typeof input.id_confirmacao!=="string"||!/^[a-f0-9-]{36}$/.test(input.id_confirmacao))return reply({erro:"Confirmação explícita e ID válidos obrigatórios."},400);
    const id=input.id_confirmacao;
    const claim=this.storage.transactionSync(()=>{
      const row=this.sql.exec("SELECT * FROM management_drafts WHERE id=?",id).toArray()[0];
      const state=decision(row);
      if(state!=="ready")return {state,row};
      this.sql.exec("UPDATE management_drafts SET state='sending' WHERE id=?",id);
      return {state,row};
    });
    if(claim.state==="done")return reply({gravado:true,repeticao:true,mensagem:claim.row.result});
    if(claim.state!=="ready")return reply({erro:claim.state==="uncertain"?"Resultado incerto. Confira o aplicativo; não repita.":"Confirmação expirada ou inexistente."},409);
    try{
      const draft=JSON.parse(claim.row.payload);
      const msg=await executeManagement(backendUrl,draft);
      this.sql.exec("UPDATE management_drafts SET state='done',result=? WHERE id=?",msg,id);
      return reply({gravado:true,repeticao:false,previa:draft.previa,mensagem:msg});
    }catch{
      this.sql.exec("UPDATE management_drafts SET state='uncertain' WHERE id=?",id);
      return reply({erro:"Operação recusada ou resultado incerto. Confira o aplicativo; não repita."},409);
    }
  }
}
