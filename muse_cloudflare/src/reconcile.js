import { snapshot,categories } from "./flow.js";
const ids=/^[a-zA-Z0-9_-]{1,150}$/;
const cents=n=>Math.round(Number(n)*100);
const pick=(x,keys)=>Object.fromEntries(keys.map(k=>[k,x[k]??""]));
const mv=x=>pick(x,["idPluggy","conta","data","descricao","valor","statusBanco","statusConciliacao"]);
const target=x=>pick(x,["id","data","descricao","valor","tipo","categoria","status"]);
const norm=x=>String(x??"").normalize("NFKC").trim().toLowerCase();
const invalidStatus=x=>/pending|processing|scheduled|cancel|failed|reject|pendente/.test(norm(x));
export async function callBackend(url,funcao,args,fetcher=fetch){
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url))throw Error("Backend inválido.");
  if(!["obterConciliacaoBancoV59","obterLancamentosDisponiveisConciliacaoV601","conciliarMovimentoBancoV510","criarLancamentoBancoV510","confirmarTransferenciaBancoV510"].includes(funcao))throw Error("Operação não permitida.");
  let response;
  try{response=await fetcher(url,{method:"POST",redirect:"follow",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({funcao,args,retornarDados:false}),signal:AbortSignal.timeout(120000)});}catch(e){throw Error(`Backend: ${funcao}: ${["TimeoutError","AbortError"].includes(e?.name)?"tempo limite excedido":"falha de conexão"}.`);}
  if(!response.ok)throw Error(`Backend: ${funcao}: HTTP ${response.status}.`);
  let data;try{data=await response.json();}catch{throw Error(`Backend: ${funcao}: resposta não é JSON.`);}
  if(data?.erro){
    const raw=String(data.erro);
    const known=[[/função não permitida|função não encontrada/i,"função ausente ou não permitida na versão publicada"],[/categoria/i,"categoria inválida ou ausente"],[/prévia|aprovação/i,"prévia inválida ou desatualizada"],[/movimento|conciliad/i,"movimento indisponível ou já tratado"],[/fatura|ciclo/i,"revisão de fatura/ciclo necessária"],[/lock|tempo|timeout/i,"tempo limite ou bloqueio temporário"]];
    const reason=known.find(([re])=>re.test(raw))?.[1]||"erro interno do Apps Script (consulte o registro de execução)";
    throw Error(`Backend: ${funcao}: ${reason}.`);
  }
  return data;
}
export async function pending(url,fetcher=fetch){
  const d=await callBackend(url,"obterConciliacaoBancoV59",undefined,fetcher);
  if(d.modoConciliacao!=="MANUAL"||d.museAprovacaoVersao!==1||!Array.isArray(d.movimentos))throw Error("Backend manual ainda não publicado.");
  return d.movimentos;
}
export function listPending(rows,{limite=20,conta,descricao}={}){
  if(!Number.isInteger(limite)||limite<1||limite>50)throw Error("Limite inválido.");
  const selected=rows.filter(x=>(!conta||x.conta===conta)&&(!descricao||norm(x.descricao).includes(norm(descricao))));
  return {total:selected.length,truncado:selected.length>limite,movimentos:selected.slice(0,limite).map(x=>({...mv(x),categoriaPluggy:x.categoriaPluggy,sugestao:x.sugestao}))};
}
function clean(s,max=160){
  if(typeof s!=="string"||!s.trim()||s.trim().length>max||/^[=+@-]|[<>\x00-\x1f\x7f]/.test(s.trim()))throw Error("Texto inválido.");
  return s.trim();
}
export async function prepareReconciliation(url,input,fetcher=fetch){
  if(!ids.test(input.id_movimento||""))throw Error("ID de movimento inválido.");
  const rows=await pending(url,fetcher);
  const m=rows.find(x=>x.idPluggy===input.id_movimento);
  if(!m||m.statusConciliacao!=="NOVO"||invalidStatus(m.statusBanco)||!cents(m.valor))throw Error("Movimento inexistente, já tratado ou pendente no banco.");
  const action=input.acao;
  if(m.sugestao?.tipo==="TRANSFERENCIA_INTERNA"&&action!=="TRANSFERENCIA")throw Error("Use a ação TRANSFERENCIA para as duas pontas.");
  if(m.sugestao?.tipo==="PAGAMENTO_CARTAO")throw Error("Pagamento de fatura exige revisão na tela Banco nesta versão.");
  const revision={movimento:mv(m)};
  let funcao,args={idPluggy:m.idPluggy,lembrar:false},preview={acao:action,movimento:mv(m)};
  if(action==="CONCILIAR"){
    if(!ids.test(input.id_lancamento||""))throw Error("Informe o ID do lançamento.");
    const l=(await callBackend(url,"obterLancamentosDisponiveisConciliacaoV601",undefined,fetcher)).find(x=>String(x.id)===input.id_lancamento);
    if(!l||l.tipo!==(m.valor<0?"Despesa":"Receita"))throw Error("Lançamento indisponível ou tipo incompatível.");
    revision.lancamento=target(l);args.idLancamento=l.id;funcao="conciliarMovimentoBancoV510";
    preview={...preview,lancamento:target(l),valor_realizado:Math.abs(m.valor),diferenca:(Math.abs(cents(m.valor))-cents(l.valor))/100,nova_data:m.data,novo_status:"Consolidado"};
  }else if(action==="CRIAR"){
    if(["TRANSFERENCIA_INTERNA","PAGAMENTO_CARTAO"].includes(m.sugestao?.tipo))throw Error("Transferência/fatura: não criar despesa comum. Revise na tela Banco.");
    args.descricao=clean(input.descricao);const requested=clean(input.categoria);
    const cat=categories(await snapshot(url,fetcher)).find(c=>norm(c)===norm(requested));
    if(!cat)throw Error("Categoria não cadastrada.");
    args.categoria=cat;funcao="criarLancamentoBancoV510";
    preview={...preview,novo_lancamento:{descricao:args.descricao,categoria:cat,tipo:m.valor<0?"Despesa":"Receita",valor:Math.abs(m.valor),data:m.data,status:"Consolidado"}};
  }else if(action==="TRANSFERENCIA"){
    const par=m.sugestao?.tipo==="TRANSFERENCIA_INTERNA"?m.sugestao.par:null;
    if(!par||par.idPluggy!==input.id_par)throw Error("Par não corresponde à sugestão atual.");
    if(par.statusConciliacao!=="NOVO"||invalidStatus(par.statusBanco)||m.conta===par.conta||Math.sign(m.valor)===Math.sign(par.valor)||Math.abs(cents(m.valor)+cents(par.valor))>1)throw Error("Par inválido ou ainda pendente.");
    revision.par=mv(par);args.idPar=par.idPluggy;funcao="confirmarTransferenciaBancoV510";
    preview={...preview,par:mv(par),efeito:"Marcar ambas as pontas como transferência interna sem criar receita ou despesa."};
  }else throw Error("Ação inválida.");
  args.museRevisao=revision;
  return {funcao,args,preview};
}
export async function executeReconciliation(url,draft,fetcher=fetch){
  // Ensure the currently deployed backend honors the revision guard.
  await pending(url,fetcher);
  const result=await callBackend(url,draft.funcao,draft.args,fetcher);
  if(typeof result!=="string"||!/(conciliad|conciliação|transferência interna.*confirmada)/i.test(result))throw Error("Resultado incerto; verifique o fluxo.");
  return result;
}

// Pure read-only simulation: no draft, no confirmation ID and no financial write.
export async function diagnoseReconciliation(url,input,fetcher=fetch){
  const draft=await prepareReconciliation(url,input,fetcher);
  return {simulacao:true,gravado:false,confirmavel:false,previa:draft.preview,mensagem:"Simulação de leitura. Não autoriza nem executa a conciliação."};
}
