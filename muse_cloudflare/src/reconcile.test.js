import test from "node:test";
import assert from "node:assert/strict";
import { pending,listPending,prepareReconciliation,executeReconciliation } from "./reconcile.js";
const url="https://script.google.com/macros/s/test/exec";
const mov={idPluggy:"mov-1",conta:"PF",data:"2026-12-15",descricao:"Teste fictício",valor:-120,statusBanco:"POSTED",statusConciliacao:"NOVO",sugestao:{tipo:"MATCH"}};
const alvo={id:"123",data:"2026-12-18",descricao:"Conta teste",valor:100,tipo:"Despesa",categoria:"EMPRESA",status:"Projetado"};
function mock({rows=[mov],mode="MANUAL",calls=[]}={}){
  return async(_,opts)=>{
    const {funcao,args}=JSON.parse(opts.body);calls.push({funcao,args});
    if(funcao==="obterConciliacaoBancoV59")return Response.json({modoConciliacao:mode,museAprovacaoVersao:1,movimentos:rows});
    if(funcao==="obterLancamentosDisponiveisConciliacaoV601")return Response.json([alvo]);
    if(funcao==="obterDadosIniciais")return Response.json({categorias:[{nome:"EMPRESA"}],lancamentos:[]});
    if(funcao==="conciliarMovimentoBancoV510")return Response.json("Conciliação TESTE concluída: 1 banco ↔ 1 fluxo.");
    if(funcao==="confirmarTransferenciaBancoV510")return Response.json("Transferência interna PF ↔ PJ confirmada.");
    throw Error("Unexpected "+funcao);
  };
}
test("prévia não grava e mostra diferença e data efetiva",async()=>{
  const calls=[];const d=await prepareReconciliation(url,{acao:"CONCILIAR",id_movimento:"mov-1",id_lancamento:"123"},mock({calls}));
  assert.deepEqual(calls.map(x=>x.funcao),["obterConciliacaoBancoV59","obterLancamentosDisponiveisConciliacaoV601"]);
  assert.equal(d.preview.diferenca,20);assert.equal(d.preview.nova_data,mov.data);assert.equal(d.args.museRevisao.movimento.valor,-120);
  assert.equal(d.args.lembrar,false);
});
test("confirmação envia uma única operação com prévia fixa",async()=>{
  const d=await prepareReconciliation(url,{acao:"CONCILIAR",id_movimento:"mov-1",id_lancamento:"123"},mock());
  const calls=[];await executeReconciliation(url,d,mock({calls}));
  assert.deepEqual(calls.map(x=>x.funcao),["obterConciliacaoBancoV59","conciliarMovimentoBancoV510"]);
  assert.deepEqual(calls[1].args.museRevisao,d.args.museRevisao);
});
test("bloqueia backend antigo e movimento pendente",async()=>{
  await assert.rejects(()=>pending(url,mock({mode:"AUTO"})));
  await assert.rejects(()=>prepareReconciliation(url,{acao:"CONCILIAR",id_movimento:"mov-1",id_lancamento:"123"},mock({rows:[{...mov,statusBanco:"PENDING"}]})));
});
test("transferência não pode virar despesa; prévia mostra as duas pontas",async()=>{
  const par={...mov,idPluggy:"mov-2",conta:"PJ",valor:120};
  const rows=[{...mov,sugestao:{tipo:"TRANSFERENCIA_INTERNA",par}}];
  await assert.rejects(()=>prepareReconciliation(url,{acao:"CRIAR",id_movimento:"mov-1",descricao:"Teste",categoria:"EMPRESA"},mock({rows})));
  const draft=await prepareReconciliation(url,{acao:"TRANSFERENCIA",id_movimento:"mov-1",id_par:"mov-2"},mock({rows}));
  assert.equal(draft.preview.par.valor,120);
  assert.equal(draft.args.museRevisao.par.idPluggy,"mov-2");
  await executeReconciliation(url,draft,mock({rows}));
});
test("lista apenas pendências filtradas",()=>assert.equal(listPending([mov],{conta:"PJ"}).total,0));
