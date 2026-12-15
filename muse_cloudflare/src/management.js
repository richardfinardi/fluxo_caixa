import { today } from "./flow.js";
const ACTIONS=new Set(["EDITAR_LANCAMENTO","ADIAR","BAIXAR","EXCLUIR_LANCAMENTO","MARCAR_EM_ABERTO","CRIAR_CATEGORIA","EXCLUIR_CATEGORIA","CRIAR_RECORRENCIA","CANCELAR_RECORRENCIA","CRIAR_CLIENTE","EDITAR_CLIENTE","CRIAR_CONDICAO","CRIAR_RELATORIO_HORAS","EDITAR_RELATORIO_HORAS","ADICIONAR_HORAS","EXCLUIR_HORAS","IGNORAR_MOVIMENTO","CONCILIAR_COMPRA_CARTAO","CONCILIAR_GRUPO","PAGAMENTO_FATURA","REGISTRAR_PAGAMENTO_CARTAO"]);
const FUNCTIONS=new Set(["atualizarLancamentoAvancado","atualizarLancamentoBackend","marcarEmAbertoBackend","liquidarLancamentoBackend","excluirLancamentoAvancado","salvarCategoria","excluirLinha","salvarContasRecorrentesMaster","atualizarClienteBackend","salvarRegra","salvarCondicaoPagamento","salvarRelatorioHoras","salvarHoraRelatorio","excluirHoraRelatorio","ignorarMovimentoBancoV510","conciliarCompraCartaoV604","conciliarGrupoBancoV515","criarLancamentoBancoV510","pagarLancamentoComCartaoV516"]);
const SECTIONS=new Set(["BANCO","CARTOES","PREVISOES_CARTAO","HORAS","REGRAS_BANCO","LANCAMENTOS_CONCILIAVEIS","CLIENTES","CATEGORIAS","CONDICOES","RECORRENCIAS"]);
const norm=x=>String(x??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
export async function rpc(url,body,fetcher=fetch){
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url))throw Error("Backend inválido.");
  const res=await fetcher(url,{method:"POST",redirect:"follow",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({...body,retornarDados:false}),signal:AbortSignal.timeout(120000)});
  if(!res.ok)throw Error("Backend indisponível.");
  const result=await res.json();
  if(result?.erro)throw Error(String(result.erro).slice(0,500));
  return result;
}
export async function prepareManagement(url,pedido,fetcher=fetch){
  if(!ACTIONS.has(pedido.acao)||!pedido.dados||typeof pedido.dados!=="object"||Array.isArray(pedido.dados))throw Error("Ação ou dados inválidos.");
  const plan=await rpc(url,{funcao:"obterDadosIniciais",args:{museGestao:"PREPARAR",pedido}},fetcher);
  if(plan.museGestaoVersao!==2||!FUNCTIONS.has(plan.funcao)||typeof plan.selo!=="string"||typeof plan.chave!=="string"||plan.previa?.acao!==pedido.acao)throw Error("Backend de gestão ainda não publicado.");
  return {...plan,pedido};
}
export async function executeManagement(url,plan,fetcher=fetch){
  const now=await prepareManagement(url,plan.pedido,fetcher);
  if(now.selo!==plan.selo||now.funcao!==plan.funcao||JSON.stringify(now.args)!==JSON.stringify(plan.args))throw Error("Prévia mudou; confira e prepare novamente.");
  // Revalidação final do mesmo plano acontece no Apps Script, sob lock.
  const r=await rpc(url,{funcao:plan.funcao,args:plan.args,museGestaoRevisao:{pedido:plan.pedido,selo:plan.selo}},fetcher);
  if(typeof r!=="string"||!r.trim())throw Error("Resultado incerto.");
  return r;
}
export async function consultManagement(url,{secao,consulta="",limite=30,offset=0,conta,inicio,fim}={},fetcher=fetch){
  if(!SECTIONS.has(secao)||!Number.isInteger(limite)||limite<1||limite>50||!Number.isInteger(offset)||offset<0)throw Error("Filtros inválidos.");
  const d=await rpc(url,{funcao:"obterDadosIniciais",args:{museGestao:"CONSULTAR",secao}},fetcher);
  if(d.museGestaoVersao!==2)throw Error("Backend de gestão ainda não publicado.");
  const src=secao==="CARTOES"?d.movimentos:secao==="BANCO"?d.contas:d.registros;
  if(!Array.isArray(src))throw Error("Resposta inválida.");
  const rows=src.filter(x=>(!conta||x.conta===conta)&&(!consulta||norm([x.nome,x.descricao,x.cliente,x.cartao,x.padraoBanco].join(" ")).includes(norm(consulta)))&&(!inicio||!x.data||x.data>=inicio)&&(!fim||!x.data||x.data<=fim));
  if(["CLIENTES","CATEGORIAS","CONDICOES","RECORRENCIAS"].includes(secao))rows.sort((a,b)=>String(a.nome||a.cliente||a.descricao).localeCompare(String(b.nome||b.cliente||b.descricao),"pt-BR"));
  const result={secao,total:rows.length,offset,proximo_offset:offset+limite<rows.length?offset+limite:null,registros:rows.slice(offset,offset+limite)};
  if(secao==="CARTOES"){result.cartoes=d.cartoes;result.resumo=d.resumo;result.observacao="Histórico limitado aos 300 movimentos retornados pelo módulo de cartões.";}
  if(secao==="BANCO"){result.total_banco=d.total;result.observacao=d.observacao;}
  return result;
}
export function indicators(data,{inicio=today().slice(0,7)+"-01",fim=today(),situacao="TODOS",categoria}={}){
  const date=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
  if(!date(inicio)||!date(fim)||fim<inicio||(Date.parse(fim)-Date.parse(inicio))/86400000>3660)throw Error("Período inválido.");
  if(!["TODOS","REALIZADO","PENDENTE"].includes(situacao))throw Error("Situação inválida.");
  const groups=new Map(),months=new Map();let receita=0,despesa=0,quantidade=0;
  const acc=(map,key,r,d)=>{const x=map.get(key)||{receitas:0,despesas:0};x.receitas+=r;x.despesas+=d;map.set(key,x);};
  for(const l of data.lancamentos){
    if(l.data<inicio||l.data>fim||!["Receita","Despesa"].includes(l.tipo)||norm(l.status)==="pago no cartao"||(categoria&&norm(l.categoria)!==norm(categoria)))continue;
    const realized=norm(l.status)==="consolidado";
    if((situacao==="REALIZADO"&&!realized)||(situacao==="PENDENTE"&&realized))continue;
    const n=Math.round(Number(l.valor)*100);if(!Number.isSafeInteger(n))throw Error("Valor inválido.");
    const r=l.tipo==="Receita"?n:0,d=l.tipo==="Despesa"?n:0;receita+=r;despesa+=d;quantidade++;acc(groups,l.categoria||"Sem Categoria",r,d);acc(months,l.data.slice(0,7),r,d);
  }
  const format=map=>Array.from(map,([nome,x])=>({nome,receitas:x.receitas/100,despesas:x.despesas/100,resultado:(x.receitas-x.despesas)/100}));
  return {inicio,fim,situacao,quantidade,receitas:receita/100,despesas:despesa/100,resultado:(receita-despesa)/100,por_categoria:format(groups).sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR")),por_mes:format(months).sort((a,b)=>a.nome.localeCompare(b.nome)),observacao:"Valores do fluxo, por data de lançamento; despesas pagas no cartão excluídas para não duplicar o caixa."};
}
