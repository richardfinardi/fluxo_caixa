import { DurableObject } from "cloudflare:workers";
import { backendUrl } from "./backend.generated.js";
import { snapshot,categories,today } from "./flow.js";
import { validate,fingerprint,normalize,submit,decision } from "./write.js";
const DAY=86400000;
const reply=(data,status=200)=>Response.json(data,{status});
export class MuseLedger extends DurableObject {
  constructor(ctx,env){
    super(ctx,env);
    this.storage=ctx.storage;
    this.sql=ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS drafts (id TEXT PRIMARY KEY, fp TEXT NOT NULL, payload TEXT NOT NULL, created INTEGER NOT NULL, state TEXT NOT NULL, result TEXT)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS drafts_fp ON drafts(fp,created)");
  }
  async fetch(request){
    if(request.method!=="POST")return reply({erro:"Método inválido."},405);
    try{
      const body=await request.json();
      if(body.action==="prepare")return await this.prepare(body.input);
      if(body.action==="confirm")return await this.confirm(body.input);
      return reply({erro:"Operação inválida."},400);
    }catch{return reply({erro:"Não foi possível completar a operação. Consulte o fluxo antes de repetir."},500);}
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
}
