import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";
import { env } from "cloudflare:workers";
export { MuseLedger } from "./ledger.js";
import { authorize } from "./auth.js";
import { backendUrl } from "./backend.generated.js";
import { snapshot, balance, search, categories } from "./flow.js";

const annotations={readOnlyHint:true,destructiveHint:false,openWorldHint:true};
const answer=data=>({content:[{type:"text",text:JSON.stringify({ambiente:"REAL",...data})}]});
const failure=()=>({isError:true,content:[{type:"text",text:"Não foi possível consultar o financeiro. Verifique os filtros ou tente novamente."}]});
function createServer(){
  const server=new McpServer({name:"Fluxo de Caixa RF",version:"0.4.0"});
  const run=fn=>async args=>{try{return answer(fn(await snapshot(backendUrl),args));}catch{return failure();}};
  server.registerTool("consultar_saldo",{description:"Consulta o saldo real consolidado do fluxo e projeta receitas e despesas até uma data (padrão: 90 dias). Não é o saldo bancário.",inputSchema:z.object({ate:z.string().optional()}),annotations},run(balance));
  server.registerTool("consultar_lancamentos",{description:"Consulta lançamentos reais por período AAAA-MM-DD, tipo, descrição e pendências. Padrão: início do mês até 30 dias à frente.",inputSchema:z.object({inicio:z.string().optional(),fim:z.string().optional(),tipo:z.enum(["Receita","Despesa"]).optional(),descricao:z.string().max(160).optional(),somente_pendentes:z.boolean().optional(),limite:z.number().int().min(1).max(100).optional()}),annotations},run(search));
  server.registerTool("listar_categorias",{description:"Lista categorias reais cadastradas no fluxo.",inputSchema:z.object({}),annotations},run(data=>({categorias:categories(data)})));
  if(env.MUSE_LEDGER && env.MUSE_ENABLE_WRITES==="true"){
    const send=action=>async input=>{
      try{
        const stub=env.MUSE_LEDGER.get(env.MUSE_LEDGER.idFromName("fluxo-caixa-rf-v1"));
        const res=await stub.fetch("https://ledger.internal/"+action,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,input})});
        const data=await res.json();
        if(!res.ok||data.erro)return {isError:true,...answer(data)};
        return answer(data);
      }catch{return {isError:true,...answer({erro:"Não foi possível confirmar o resultado. Confira o aplicativo antes de repetir."})};}
    };
    server.registerTool("preparar_lancamento",{description:"Prepara receita/despesa avulsa no fluxo, sem gravar. Pergunte a categoria e situação se não estiverem claras. Vencimento futuro exige Projetado; hoje ou passado exige Consolidado e dinheiro efetivamente recebido/pago. Mostre descrição, valor, vencimento, tipo, categoria e status e aguarde uma nova mensagem com confirmação explícita antes de chamar confirmar_lancamento.",inputSchema:z.object({descricao:z.string().min(1).max(160),valor:z.number().positive(),vencimento:z.string(),tipo:z.enum(["Receita","Despesa"]),categoria:z.string().min(1).max(160),situacao:z.enum(["Projetado","Consolidado"])}),annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:true}},send("prepare"));
    server.registerTool("confirmar_lancamento",{description:"Grava o lançamento preparado apenas após o usuário confirmar expressamente em nova mensagem. Use o id_confirmacao retornado por preparar_lancamento. Não repita operações incertas. Não transfere dinheiro nem paga boletos.",inputSchema:z.object({id_confirmacao:z.string(),confirmado_pelo_usuario:z.literal(true)}),annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:true}},send("confirm"));
  }
  return server;
}
const handler=createMcpHandler(createServer);
export default {
  async fetch(request,env,ctx){
    const path=new URL(request.url).pathname;
    const configured=typeof env.MUSE_TOKEN==="string"&&/^[a-fA-F0-9]{64}$/.test(env.MUSE_TOKEN);
    if(path==="/health"&&request.method==="GET")return Response.json({status:"ok",ambiente:"real",gravacoes:configured&&!!env.MUSE_LEDGER&&env.MUSE_ENABLE_WRITES==="true",versao:"0.4.0",autenticacao:configured?"configurada":"pendente"},{headers:{"Cache-Control":"no-store"}});
    if(path!=="/mcp")return new Response("Not found",{status:404});
    if(!await authorize(request,env.MUSE_TOKEN))return new Response("Unauthorized",{status:401,headers:{"WWW-Authenticate":"Bearer realm=\"Fluxo de Caixa RF\"","Cache-Control":"no-store"}});
    const response=await handler(request,env,ctx);
    const headers=new Headers(response.headers);headers.set("Cache-Control","no-store");
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  }
};
