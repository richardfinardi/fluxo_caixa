import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";
import { authorize } from "./auth.js";
import { backendUrl } from "./backend.generated.js";
import { snapshot, balance, search, categories } from "./flow.js";

const annotations={readOnlyHint:true,destructiveHint:false,openWorldHint:true};
const answer=data=>({content:[{type:"text",text:JSON.stringify({ambiente:"REAL",...data})}]});
const failure=()=>({isError:true,content:[{type:"text",text:"Não foi possível consultar o financeiro. Verifique os filtros ou tente novamente."}]});
function createServer(){
  const server=new McpServer({name:"Fluxo de Caixa RF",version:"0.3.0"});
  const run=fn=>async args=>{try{return answer(fn(await snapshot(backendUrl),args));}catch{return failure();}};
  server.registerTool("consultar_saldo",{description:"Consulta o saldo real consolidado do fluxo e projeta receitas e despesas até uma data (padrão: 90 dias). Não é o saldo bancário.",inputSchema:z.object({ate:z.string().optional()}),annotations},run(balance));
  server.registerTool("consultar_lancamentos",{description:"Consulta lançamentos reais por período AAAA-MM-DD, tipo, descrição e pendências. Padrão: início do mês até 30 dias à frente.",inputSchema:z.object({inicio:z.string().optional(),fim:z.string().optional(),tipo:z.enum(["Receita","Despesa"]).optional(),descricao:z.string().max(160).optional(),somente_pendentes:z.boolean().optional(),limite:z.number().int().min(1).max(100).optional()}),annotations},run(search));
  server.registerTool("listar_categorias",{description:"Lista categorias reais cadastradas no fluxo.",inputSchema:z.object({}),annotations},run(data=>({categorias:categories(data)})));
  return server;
}
const handler=createMcpHandler(createServer);
export default {
  async fetch(request,env,ctx){
    const path=new URL(request.url).pathname;
    const configured=typeof env.MUSE_TOKEN==="string"&&/^[a-fA-F0-9]{64}$/.test(env.MUSE_TOKEN);
    if(path==="/health"&&request.method==="GET")return Response.json({status:"ok",ambiente:"real",gravacoes:false,autenticacao:configured?"configurada":"pendente"},{headers:{"Cache-Control":"no-store"}});
    if(path!=="/mcp")return new Response("Not found",{status:404});
    if(!await authorize(request,env.MUSE_TOKEN))return new Response("Unauthorized",{status:401,headers:{"WWW-Authenticate":"Bearer realm=\"Fluxo de Caixa RF\"","Cache-Control":"no-store"}});
    const response=await handler(request,env,ctx);
    const headers=new Headers(response.headers);headers.set("Cache-Control","no-store");
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  }
};
