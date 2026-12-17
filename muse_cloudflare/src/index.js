import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";
import { env } from "cloudflare:workers";
export { MuseLedger } from "./ledger.js";
export { PluggyLedger } from "./pluggy-ledger.js";
import { ready as pluggyReady, verify as verifyPluggy, parseEvent as parsePluggyEvent } from "./pluggy.js";
import { authorize } from "./auth.js";
import { approvalReady, validId, approvalOrigin, approvalPage, reviewForm, confirmForm, escapeHtml } from "./approval.js";
import { backendUrl } from "./backend.generated.js";
import { snapshot, balance, search, categories } from "./flow.js";
import { pending, listPending, diagnoseReconciliation } from "./reconcile.js";
import { consultManagement, indicators, forecast, hoursPdf } from "./management.js";

const annotations={readOnlyHint:true,destructiveHint:false,openWorldHint:true};
const answer=data=>({content:[{type:"text",text:JSON.stringify({ambiente:"REAL",...data})}]});
const failure=()=>({isError:true,content:[{type:"text",text:"Não foi possível consultar o financeiro. Verifique os filtros ou tente novamente."}]});
function createServer(){
  const server=new McpServer({name:"Fluxo de Caixa RF",version:"0.6.4"});
  const run=fn=>async args=>{try{return answer(fn(await snapshot(backendUrl),args));}catch{return failure();}};
  server.registerTool("consultar_saldo",{description:"Consulta o saldo real consolidado do fluxo e projeta receitas e despesas até uma data (padrão: 90 dias). Não é o saldo bancário.",inputSchema:z.object({ate:z.string().optional()}),annotations},run(balance));
  server.registerTool("consultar_lancamentos",{description:"Consulta lançamentos reais por período AAAA-MM-DD, tipo, descrição e pendências. Padrão: início do mês até 30 dias à frente.",inputSchema:z.object({inicio:z.string().optional(),fim:z.string().optional(),tipo:z.enum(["Receita","Despesa"]).optional(),descricao:z.string().max(160).optional(),somente_pendentes:z.boolean().optional(),limite:z.number().int().min(1).max(100).optional()}),annotations},run(search));
  server.registerTool("listar_categorias",{description:"Lista categorias reais cadastradas no fluxo.",inputSchema:z.object({}),annotations},run(data=>({categorias:categories(data)})));
  server.registerTool("consultar_status_pluggy",{description:"Consulta o diagnóstico privado do webhook Pluggy: configuração, último evento recebido, última importação, situação da notificação no celular e contadores. Não dispara importações nem altera dados.",inputSchema:z.object({}),annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false}},async()=>{
    try{
      if(!env.PLUGGY_LEDGER)return answer({configurado:false,status:"pendente"});
      const stub=env.PLUGGY_LEDGER.get(env.PLUGGY_LEDGER.idFromName("pluggy-rf-v1"));
      const res=await stub.fetch("https://pluggy.internal/status");
      if(!res.ok)return {isError:true,...answer({erro:"Diagnóstico indisponível."})};
      return answer({configurado:pluggyReady(env),...await res.json()});
    }catch{return {isError:true,...answer({erro:"Diagnóstico indisponível."})};}
  });
  server.registerTool("consultar_pendencias_conciliacao",{description:"Lista movimentos bancários importados e ainda não conciliados, com sugestões do aplicativo. Somente leitura. Nunca execute sugestões automaticamente.",inputSchema:z.object({limite:z.number().int().min(1).max(50).optional(),conta:z.enum(["PF","PJ"]).optional(),descricao:z.string().max(160).optional()}),annotations},async args=>{try{return answer(listPending(await pending(backendUrl),args));}catch(e){return {isError:true,...answer({erro:e.message})};}});
  server.registerTool("diagnosticar_conciliacao",{description:"Simula exclusivamente em leitura uma conciliação individual (CONCILIAR), criação de lançamento a partir de movimento bancário (CRIAR) ou transferência PF/PJ (TRANSFERENCIA). Consulte as pendências e categorias antes de preencher os IDs e a categoria. Informa a prévia ou motivo específico da falha. Não grava, não cria autorização, não gera ID de confirmação e não pode executar a conciliação.",inputSchema:z.object({acao:z.enum(["CONCILIAR","CRIAR","TRANSFERENCIA"]),id_movimento:z.string(),id_par:z.string().optional(),id_lancamento:z.string().optional(),descricao:z.string().optional(),categoria:z.string().optional()}),annotations},async args=>{try{return answer(await diagnoseReconciliation(backendUrl,args));}catch(e){return {isError:true,...answer({gravado:false,erro:e.message})};}});
  server.registerTool("consultar_gestao",{description:"Consultas do aplicativo: BANCO (saldo PF/PJ), CARTOES (faturas, limites, compras), PREVISOES_CARTAO (despesas conciliáveis), HORAS (relatórios), CLIENTES, CATEGORIAS, CONDICOES, RECORRENCIAS, REGRAS_BANCO e LANCAMENTOS_CONCILIAVEIS. Resultados paginados; cadastros em ordem alfabética. Não força sincronização nem autoriza gravações.",inputSchema:z.object({secao:z.enum(["BANCO","CARTOES","PREVISOES_CARTAO","HORAS","CLIENTES","CATEGORIAS","CONDICOES","RECORRENCIAS","REGRAS_BANCO","LANCAMENTOS_CONCILIAVEIS"]),consulta:z.string().max(160).optional(),conta:z.enum(["PF","PJ"]).optional(),inicio:z.string().optional(),fim:z.string().optional(),limite:z.number().int().min(1).max(50).optional(),offset:z.number().int().min(0).optional()}),annotations},async args=>{try{return answer(await consultManagement(backendUrl,args));}catch(e){return {isError:true,...answer({erro:e.message})};}});
  server.registerTool("consultar_indicadores",{description:"Calcula totais de receita, despesa, resultado, agrupamentos por categoria e mês no período. Use REALIZADO para caixa consolidado, PENDENTE para previsões, TODOS para ambos; pode filtrar categoria. Não inclui despesas pagas no cartão para não duplicar o caixa.",inputSchema:z.object({inicio:z.string().optional(),fim:z.string().optional(),situacao:z.enum(["TODOS","REALIZADO","PENDENTE"]).optional(),categoria:z.string().optional()}),annotations},run(indicators));
  server.registerTool("projetar_caixa",{description:"Projeção diária do fluxo, com vencidos, menor saldo, primeiro dia negativo e necessidade de caixa. Opcionalmente simula receitas/despesas hipotéticas sem gravar. Não constitui saldo bancário; vencidos são projetados para hoje por hipótese.",inputSchema:z.object({dias:z.number().int().min(1).max(180).optional(),cenarios:z.array(z.object({data:z.string(),tipo:z.enum(["Receita","Despesa"]),valor:z.number().positive()})).max(20).optional()}),annotations},run(forecast));
  server.registerTool("gerar_pdf_horas",{description:"Gera o PDF de um relatório de horas existente, a pedido do usuário, sem enviar a terceiros. Consulte HORAS para obter o ID. O PDF é devolvido como recurso MCP privado; a entrega como anexo depende do cliente Muse. Nunca afirme que enviou o arquivo sem confirmação.",inputSchema:z.object({id:z.union([z.string(),z.number().int()])}),annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false}},async args=>{
    try{
      const d=await hoursPdf(backendUrl,args.id);
      return {content:[{type:"text",text:JSON.stringify({nome:d.nome,totalHoras:d.totalHoras,valorTotal:d.valorTotal,entrega:"Recurso PDF privado. Entregue como anexo apenas se seu cliente suportar."})},{type:"resource",resource:{uri:"muse://relatorios/horas/"+encodeURIComponent(String(args.id))+"/"+encodeURIComponent(d.nome),mimeType:"application/pdf",blob:d.base64}}]};
    }catch(e){return {isError:true,...answer({erro:e.message})};}
  });
  const reconciliarChat=action=>async input=>{
    if(!approvalReady(env))return {isError:true,...answer({erro:"Gravações desativadas.",gravado:false})};
    try{
      const stub=env.MUSE_LEDGER.get(env.MUSE_LEDGER.idFromName("fluxo-caixa-rf-v1"));
      const res=await stub.fetch("https://ledger.internal/"+action,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,input})});
      const d=await res.json();
      if(!res.ok||d.erro)return {isError:true,...answer({erro:d.erro||"Operação indisponível."})};
      if(action==="reconcile_prepare"){
        if(!validId(d.id_confirmacao))return {isError:true,...answer({erro:"Prévia indisponível."})};
        return answer({...d,resumo_confirmado:JSON.stringify(d.previa)});
      }
      return answer(d);
    }catch{return {isError:true,...answer({erro:"Resultado não confirmado. Consulte as pendências antes de repetir."})};}
  };
  server.registerTool("preparar_conciliacao",{description:"Prepara conciliação individual de movimento bancário (CRIAR ou CONCILIAR), sem gravar lançamento financeiro. Mostre a prévia integral e aguarde nova mensagem de aprovação explícita. Retorna ID e resumo exato da prévia.",inputSchema:z.object({acao:z.enum(["CRIAR","CONCILIAR"]),id_movimento:z.string(),id_lancamento:z.string().optional(),descricao:z.string().optional(),categoria:z.string().optional()}),annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false}},reconciliarChat("reconcile_prepare"));
  server.registerTool("confirmar_conciliacao",{description:"Grava exclusivamente a conciliação individual preparada e aprovada pelo usuário. Escrita sensível: requer aprovação individual no Muse a cada execução, além de nova mensagem explícita aprovando a prévia. Envie o id_confirmacao e resumo_confirmado exatos retornados por preparar_conciliacao. Nunca execute por conta própria, por evento, sincronização ou regra aprendida. Não transfere dinheiro. Não repita operação incerta.",inputSchema:z.object({id_confirmacao:z.string(),resumo_confirmado:z.string().max(20000),confirmado_pelo_usuario:z.literal(true)}),annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:true,openWorldHint:false}},reconciliarChat("reconcile_chat_confirm"));
  if(false){ // Write tools intentionally unavailable pending independent approval.
    const send=action=>async input=>{
      try{
        const stub=env.MUSE_LEDGER.get(env.MUSE_LEDGER.idFromName("fluxo-caixa-rf-v1"));
        const res=await stub.fetch("https://ledger.internal/"+action,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,input})});
        const data=await res.json();
        if(!res.ok||data.erro)return {isError:true,...answer(data)};
        return answer(data);
      }catch{return {isError:true,...answer({erro:"Não foi possível confirmar o resultado. Confira o aplicativo antes de repetir."})};}
    };
    server.registerTool("preparar_gestao",{description:"Prepara alteração do aplicativo SEM gravar. Use EDITAR_LANCAMENTO (id e campos a alterar: data,descricao,valor,tipo,categoria), ADIAR (id,data), BAIXAR (id, somente registro de pagamento/recebimento já efetivado), EXCLUIR_LANCAMENTO (id), MARCAR_EM_ABERTO (id), CRIAR_CATEGORIA (nome), EXCLUIR_CATEGORIA (id sem uso), CRIAR_RECORRENCIA (descricao,valor,tipo,categoria,frequencia Semanal/Mensal,diaAlvo 1=segunda ou dia do mês,dataInicio,tipoTermino nunca/data/ocorrencias,valorTermino), CANCELAR_RECORRENCIA (id da série,data de corte), CRIAR_CLIENTE/EDITAR_CLIENTE (id se editar,cliente,valorVisita,condicaoNome,modalidadeCobranca VISITA/HORA/FIXO_MENSAL,novoValor,dataVigor,condicaoFutura,inicioCondicaoFutura), CRIAR_CONDICAO (nome,periodo,diaCorte,mesDeslocamento,diaPagamento,modoPagamento PADRAO/ANTECIPADO), CRIAR_RELATORIO_HORAS/EDITAR_RELATORIO_HORAS (id se editar,cliente,periodoInicio,periodoFim,vencimento,valorHora,categoria), ADICIONAR_HORAS (id do relatório,data,horaEntrada,horaSaida,observacao), EXCLUIR_HORAS (id do relatório,idHora), IGNORAR_MOVIMENTO (id_movimento), CONCILIAR_COMPRA_CARTAO (id_movimento da compra,id da previsão), CONCILIAR_GRUPO (ids_movimentos,ids_lancamentos,ratearDiferenca se aprovado), PAGAMENTO_FATURA (id_movimento e id da previsão de fatura se existir,ratearDiferenca se aprovado), REGISTRAR_PAGAMENTO_CARTAO (id da despesa,accountId do cartão,data,parcelas), RENOMEAR_CATEGORIA (id,nome; categorias de sistema protegidas), EDITAR_RECORRENCIA (id da série,descricao,valor,categoria; mantém calendário, tipo, frequência e término, preserva histórico e ajustes), CRIAR_REGRA_BANCO (conta PF/PJ,padraoBanco,descricao,tipo,categoria; somente sugestões), DESATIVAR_REGRA_BANCO (id da regra). Consulte registros para obter IDs reais. Mostre prévia integral e efeitos, e aguarde NOVA mensagem de aprovação explícita antes de confirmar. Nunca chame confirmação automaticamente.",inputSchema:z.object({acao:z.enum(["EDITAR_LANCAMENTO","ADIAR","BAIXAR","EXCLUIR_LANCAMENTO","MARCAR_EM_ABERTO","CRIAR_CATEGORIA","EXCLUIR_CATEGORIA","CRIAR_RECORRENCIA","CANCELAR_RECORRENCIA","CRIAR_CLIENTE","EDITAR_CLIENTE","CRIAR_CONDICAO","CRIAR_RELATORIO_HORAS","EDITAR_RELATORIO_HORAS","ADICIONAR_HORAS","EXCLUIR_HORAS","IGNORAR_MOVIMENTO","CONCILIAR_COMPRA_CARTAO","CONCILIAR_GRUPO","PAGAMENTO_FATURA","REGISTRAR_PAGAMENTO_CARTAO","RENOMEAR_CATEGORIA","EDITAR_RECORRENCIA","CRIAR_REGRA_BANCO","DESATIVAR_REGRA_BANCO"]),dados:z.object({id:z.union([z.string(),z.number().int()]).optional(),idHora:z.union([z.string(),z.number().int()]).optional(),conta:z.enum(["PF","PJ"]).optional(),padraoBanco:z.string().optional(),id_movimento:z.string().optional(),ids_movimentos:z.array(z.string()).min(1).max(20).optional(),ids_lancamentos:z.array(z.union([z.string(),z.number().int()])).min(1).max(20).optional(),ratearDiferenca:z.boolean().optional(),accountId:z.string().optional(),parcelas:z.number().int().optional(),data:z.string().optional(),descricao:z.string().optional(),valor:z.number().optional(),tipo:z.enum(["Receita","Despesa"]).optional(),categoria:z.string().optional(),nome:z.string().optional(),frequencia:z.string().optional(),diaAlvo:z.number().int().optional(),dataInicio:z.string().optional(),tipoTermino:z.string().optional(),valorTermino:z.union([z.string(),z.number()]).optional(),cliente:z.string().optional(),valorVisita:z.number().optional(),condicaoNome:z.string().optional(),modalidadeCobranca:z.string().optional(),novoValor:z.union([z.number(),z.literal("")]).optional(),dataVigor:z.string().optional(),condicaoFutura:z.string().optional(),inicioCondicaoFutura:z.string().optional(),periodo:z.string().optional(),diaCorte:z.number().int().optional(),mesDeslocamento:z.number().int().optional(),diaPagamento:z.union([z.string(),z.number()]).optional(),modoPagamento:z.string().optional(),periodoInicio:z.string().optional(),periodoFim:z.string().optional(),vencimento:z.string().optional(),valorHora:z.number().optional(),horaEntrada:z.string().optional(),horaSaida:z.string().optional(),observacao:z.string().optional()})}),annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:true}},send("management_prepare"));
    server.registerTool("confirmar_gestao",{description:"Executa exclusivamente a prévia de gestão identificada, após aprovação expressa em nova mensagem do usuário. Exige confirmação individual, inclusive exclusões, alterações e baixas. Nunca execute por conta própria, rotina, evento ou regra aprendida. Não transfere dinheiro. Se resultado incerto, não repita.",inputSchema:z.object({id_confirmacao:z.string(),confirmado_pelo_usuario:z.literal(true)}),annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:true,openWorldHint:true}},send("management_confirm"));
    server.registerTool("preparar_conciliacao",{description:"Prepara, sem gravar, conciliação 1:1 de movimento bancário com lançamento existente (CONCILIAR), cria lançamento a partir de movimento comum (CRIAR), ou prepara transferência PF/PJ (TRANSFERENCIA). Consulte pendências e categorias primeiro. Mostre toda a prévia, valor previsto, realizado, diferença e nova data. Aguarde aprovação explícita em NOVA mensagem. Mostre ambas as pontas da transferência. Pagamentos de cartão exigem revisão na tela Banco nesta versão.",inputSchema:z.object({acao:z.enum(["CONCILIAR","CRIAR","TRANSFERENCIA"]),id_movimento:z.string(),id_par:z.string().optional(),id_lancamento:z.string().optional(),descricao:z.string().optional(),categoria:z.string().optional()}),annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:true}},send("reconcile_prepare"));
    server.registerTool("confirmar_conciliacao",{description:"Executa exclusivamente a prévia indicada, após o usuário aprovar expressamente em nova mensagem. Nunca chame automaticamente por correspondência exata, evento Pluggy, regra aprendida ou pedido genérico. Requer id_confirmacao da prévia. Não repita resultado incerto.",inputSchema:z.object({id_confirmacao:z.string(),confirmado_pelo_usuario:z.literal(true)}),annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:true}},send("reconcile_confirm"));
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
    if(path==="/health"&&request.method==="GET")return Response.json({status:"ok",ambiente:"real",gravacoes:approvalReady(env),modo_gravacao:approvalReady(env)?"aprovacao_individual_muse":"bloqueado",versao:"0.6.4",webhook_pluggy:!!env.PLUGGY_LEDGER&&pluggyReady(env)?"configurado":"pendente",autenticacao:configured?"configurada":"pendente"},{headers:{"Cache-Control":"no-store"}});
    if(path.startsWith("/aprovar/")){
      const id=path.slice("/aprovar/".length);
      if(!validId(id)||!approvalReady(env))return approvalPage("Aprovação indisponível","<p>Função não habilitada ou endereço inválido.</p>",404);
      if(request.method==="GET")return reviewForm(id);
      if(request.method!=="POST"||!approvalOrigin(request))return approvalPage("Solicitação inválida","<p>Nenhuma gravação realizada.</p>",403);
      try{
        const raw=await request.text();
        if(raw.length>4096)return approvalPage("Solicitação inválida","<p>Nenhuma gravação realizada.</p>",400);
        const fields=new URLSearchParams(raw),action=fields.get("acao");
        if(!["revisar","confirmar"].includes(action))return approvalPage("Solicitação inválida","<p>Nenhuma gravação realizada.</p>",400);
        const stub=env.MUSE_LEDGER.get(env.MUSE_LEDGER.idFromName("fluxo-caixa-rf-v1"));
        const res=await stub.fetch("https://ledger.internal/human",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:action==="revisar"?"human_review":"human_approve",input:{id,senha:fields.get("senha"),nonce:fields.get("nonce")}})});
        const d=await res.json();
        if(!res.ok||d.erro)return approvalPage("Operação não concluída","<p>"+escapeHtml(d.erro||"Confira o estado antes de repetir.")+"</p>",res.status);
        if(action==="revisar")return confirmForm(id,d.nonce,d.previa);
        return approvalPage(d.gravado===true?"Conciliação registrada":"Resultado não confirmado","<p>"+escapeHtml(d.mensagem||"Confira o fluxo.")+"</p>");
      }catch{return approvalPage("Resultado não confirmado","<p>Não repita a aprovação sem conferir o fluxo.</p>",500);}
    }
    if(path==="/pluggy/status"){
      if(request.method!=="GET")return new Response("Method not allowed",{status:405});
      if(!await authorize(request,env.MUSE_TOKEN))return new Response("Unauthorized",{status:401});
      if(!env.PLUGGY_LEDGER)return Response.json({status:"pendente"},{status:503});
      const stub=env.PLUGGY_LEDGER.get(env.PLUGGY_LEDGER.idFromName("pluggy-rf-v1"));
      const res=await stub.fetch("https://pluggy.internal/status");
      return Response.json({configurado:pluggyReady(env),...await res.json()},{headers:{"Cache-Control":"no-store"}});
    }
    if(path==="/pluggy/webhook"||path.startsWith("/pluggy/webhook/")){
      if(request.method!=="POST")return new Response("Method not allowed",{status:405});
      if(!env.PLUGGY_LEDGER||!pluggyReady(env))return new Response("Unavailable",{status:503});
      const reader=request.body?.getReader();
      if(!reader)return new Response("Bad request",{status:400});
      let chunks=[],size=0;
      for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>262144){await reader.cancel();return new Response("Too large",{status:413});}chunks.push(value);}
      const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
      const raw=new TextDecoder().decode(bytes);
      if(!await verifyPluggy(request,raw,env))return new Response("Unauthorized",{status:401});
      const event=parsePluggyEvent(raw,env.PLUGGY_WEBHOOK_CLIENT_ID);
      if(!event)return new Response("Bad request",{status:400});
      if(event.ignored)return Response.json({accepted:true,ignored:true},{status:202});
      const stub=env.PLUGGY_LEDGER.get(env.PLUGGY_LEDGER.idFromName("pluggy-rf-v1"));
      return stub.fetch("https://pluggy.internal/event",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(event)});
    }
    if(path!=="/mcp")return new Response("Not found",{status:404});
    if(!await authorize(request,env.MUSE_TOKEN))return new Response("Unauthorized",{status:401,headers:{"WWW-Authenticate":"Bearer realm=\"Fluxo de Caixa RF\"","Cache-Control":"no-store"}});
    const response=await handler(request,env,ctx);
    const headers=new Headers(response.headers);headers.set("Cache-Control","no-store");
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  }
};
