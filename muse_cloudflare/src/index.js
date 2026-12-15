import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

// Only fixed synthetic data. No network calls, secrets, Sheets or writes.
const rows = [
  { descricao: "Receita fictícia", tipo: "Receita", valor: 100, status: "Consolidado" },
  { descricao: "Despesa fictícia", tipo: "Despesa", valor: 25, status: "Projetado" },
];
const respond = (data) => ({content:[{type:"text",text:JSON.stringify({ambiente:"DEMONSTRAÇÃO - dados fictícios",...data})}]});
const annotations = {readOnlyHint:true, destructiveHint:false, openWorldHint:false};

function createServer() {
  const server = new McpServer({name:"Fluxo de Caixa RF - DEMONSTRAÇÃO",version:"0.1.0"});
  server.registerTool("consultar_saldo",{description:"Retorna saldo fictício para testar a conexão. Não consulta dados reais.",inputSchema:z.object({}),annotations},async()=>respond({saldo_real:100,saldo_projetado:75,moeda:"BRL"}));
  server.registerTool("consultar_lancamentos",{description:"Lista lançamentos fictícios para testar a conexão.",inputSchema:z.object({tipo:z.enum(["Receita","Despesa"]).optional()}),annotations},async({tipo})=>respond({lancamentos:rows.filter(r=>!tipo||r.tipo===tipo)}));
  server.registerTool("listar_categorias",{description:"Lista categoria fictícia de demonstração.",inputSchema:z.object({}),annotations},async()=>respond({categorias:["DEMONSTRAÇÃO"]}));
  return server;
}
const handler = createMcpHandler(createServer);
export default {
  fetch(request,env,ctx){
    const path = new URL(request.url).pathname;
    if(path==="/health" && request.method==="GET") return Response.json({status:"ok",ambiente:"demo",gravacoes:false},{headers:{"Cache-Control":"no-store"}});
    if(path!=="/mcp") return new Response("Not found",{status:404});
    return handler(request,env,ctx);
  }
};
