import { today } from "./flow.js";
const ACTIONS=new Set(["EDITAR_LANCAMENTO","ADIAR","BAIXAR","EXCLUIR_LANCAMENTO","MARCAR_EM_ABERTO","CRIAR_CATEGORIA","EXCLUIR_CATEGORIA","CRIAR_RECORRENCIA","CANCELAR_RECORRENCIA","CRIAR_CLIENTE","EDITAR_CLIENTE","CRIAR_CONDICAO","CRIAR_RELATORIO_HORAS","EDITAR_RELATORIO_HORAS","ADICIONAR_HORAS","EXCLUIR_HORAS","IGNORAR_MOVIMENTO","CONCILIAR_COMPRA_CARTAO","CONCILIAR_GRUPO","PAGAMENTO_FATURA","REGISTRAR_PAGAMENTO_CARTAO","RENOMEAR_CATEGORIA","EDITAR_RECORRENCIA","CRIAR_REGRA_BANCO","DESATIVAR_REGRA_BANCO"]);
const FUNCTIONS=new Set(["atualizarLancamentoAvancado","atualizarLancamentoBackend","marcarEmAbertoBackend","liquidarLancamentoBackend","excluirLancamentoAvancado","salvarCategoria","excluirLinha","salvarContasRecorrentesMaster","atualizarClienteBackend","salvarRegra","salvarCondicaoPagamento","salvarRelatorioHoras","salvarHoraRelatorio","excluirHoraRelatorio","ignorarMovimentoBancoV510","conciliarCompraCartaoV604","conciliarGrupoBancoV515","criarLancamentoBancoV510","pagarLancamentoComCartaoV516","museAplicarComplementoV3"]);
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
  const {alteracoes,...safePlan}=plan;
  return {...safePlan,pedido};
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
  if(secao==="CARTOES"){result.cartoes=d.cartoes;result.resumo=d.resumo;result.ciclosCompras=d.ciclosCompras||[];result.observacao="Compras até dia 10 inclusive projetadas para 21 do mesmo mês; desde dia 11, dia 21 do mês seguinte. Compras brutas por ciclo não são saldo a pagar; saldo retornado pela Pluggy não equivale à fatura fechada. Não grave previsões sem confirmar pagamentos e créditos. Histórico de movimentos limitado a 300 itens.";}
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

export function forecast(data,{dias=30,cenarios=[]}={},now=today()){
  if(!Number.isInteger(dias)||dias<1||dias>180||!Array.isArray(cenarios)||cenarios.length>20)throw Error("Horizonte de 1 a 180 dias; até 20 cenários.");
  const add=(d,n)=>{const x=new Date(d+"T12:00:00Z");x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);};
  const end=add(now,dias),pending=new Map(),overdue=[];let opening=0;
  const addFlow=(day,v)=>{const x=pending.get(day)||{receitas:0,despesas:0};if(v>0)x.receitas+=v;else x.despesas-=v;pending.set(day,x);};
  for(const l of data.lancamentos){
    if(!["Receita","Despesa"].includes(l.tipo)||norm(l.status)==="pago no cartao")continue;
    const n=Math.round(Number(l.valor)*100);if(!Number.isSafeInteger(n)||n<0)throw Error("Valor inválido na base.");
    const v=l.tipo==="Receita"?n:-n;
    if(norm(l.status)==="consolidado"){if(l.data<=now)opening+=v;continue;}
    if(!/^\d{4}-\d{2}-\d{2}$/.test(l.data||""))throw Error("Data inválida na base.");
    if(l.data<now)overdue.push({id:l.id,data:l.data,descricao:l.descricao,valor:n/100,tipo:l.tipo,categoria:l.categoria});
    if(l.data<=end)addFlow(l.data<now?now:l.data,v);
  }
  let base=opening,minimum=opening,firstNegative=opening<0?now:null,minimumDay=now;const days=[];
  for(let i=0;i<=dias;i++){
    const day=add(now,i),x=pending.get(day)||{receitas:0,despesas:0};base+=x.receitas-x.despesas;
    if(base<minimum){minimum=base;minimumDay=day;}if(base<0&&!firstNegative)firstNegative=day;
    days.push({data:day,receitas:x.receitas/100,despesas:x.despesas/100,saldo:base/100});
  }
  const result={inicio:now,fim:end,saldo_inicial:opening/100,saldo_final:base/100,menor_saldo:minimum/100,data_menor_saldo:minimumDay,primeiro_dia_negativo:firstNegative,necessidade_maxima_caixa:Math.max(0,-minimum)/100,vencidos:{quantidade:overdue.length,receber:overdue.filter(x=>x.tipo==="Receita").reduce((n,x)=>n+Math.round(x.valor*100),0)/100,pagar:overdue.filter(x=>x.tipo==="Despesa").reduce((n,x)=>n+Math.round(x.valor*100),0)/100,registros:overdue.sort((a,b)=>a.data.localeCompare(b.data)).slice(0,30)},dias:days,observacao:"Projeção do fluxo, não do saldo bancário. Pendências vencidas foram consideradas para hoje; não significa que serão recebidas/pagas. Não inclui despesas pagas no cartão."};
  if(cenarios.length){
    const changes=new Map();
    for(const c of cenarios){
      if(typeof c.data!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(c.data)||!Number.isFinite(Date.parse(c.data))||new Date(c.data).toISOString().slice(0,10)!==c.data||c.data<now||c.data>end||!["Receita","Despesa"].includes(c.tipo)||typeof c.valor!=="number"||!Number.isFinite(c.valor)||c.valor<=0||c.valor>100000000||Math.abs(c.valor-Math.round(c.valor*100)/100)>1e-9)throw Error("Cenário inválido; informe data dentro do horizonte, tipo e valor positivo.");
      const v=Math.round(c.valor*100)*(c.tipo==="Receita"?1:-1);changes.set(c.data,(changes.get(c.data)||0)+v);
    }
    let diff=0,low=opening,negative=opening<0?now:null;
    const sim=days.map(x=>{diff+=changes.get(x.data)||0;const s=Math.round(x.saldo*100)+diff;low=Math.min(low,s);if(s<0&&!negative)negative=x.data;return {data:x.data,saldo:s/100};});
    result.simulacao={saldo_final:sim.at(-1).saldo,menor_saldo:low/100,primeiro_dia_negativo:negative,impacto_final:diff/100,dias:sim,gravado:false};
  }
  return result;
}
export async function hoursPdf(url,id,fetcher=fetch){
  if(typeof id!=="string"&&!Number.isSafeInteger(id))throw Error("ID inválido.");
  if(!/^\d{1,16}$/.test(String(id))||!Number.isSafeInteger(Number(id))||Number(id)<=0)throw Error("ID inválido.");
  const d=await rpc(url,{funcao:"gerarPdfRelatorioHoras",args:Number(id)},fetcher);
  if(d.mimeType!=="application/pdf"||typeof d.base64!=="string"||d.base64.length<8||d.base64.length>4000000||!d.base64.startsWith("JVBERi0")||!/^[A-Za-z0-9+/]+={0,2}$/.test(d.base64))throw Error("PDF inválido ou excede o limite de entrega.");
  return {nome:String(d.nome||"relatorio.pdf").replace(/[^a-zA-Z0-9_.-]/g,"_").slice(0,160),mimeType:d.mimeType,base64:d.base64,totalHoras:d.totalHoras,valorTotal:d.valorTotal};
}
