import test from "node:test";
import assert from "node:assert/strict";
import { prepareManagement,executeManagement,consultManagement,indicators } from "./management.js";
const url="https://script.google.com/macros/s/test/exec";
const pedido={acao:"ADIAR",dados:{id:"123",data:"2026-12-22"}};
const plan={museGestaoVersao:2,funcao:"marcarEmAbertoBackend",args:[123,"2026-12-22"],chave:"lanc:123",selo:"test-seal",previa:{acao:"ADIAR",antes:{id:123},depois:{data:"2026-12-22"}}};
test("preparar apenas consulta e confirmar revalida antes de enviar",async()=>{
  const calls=[];const mock=async(_,o)=>{const b=JSON.parse(o.body);calls.push(b);return Response.json(b.funcao==="obterDadosIniciais"?plan:"Mantido em aberto.");};
  const draft=await prepareManagement(url,pedido,mock);
  assert.equal(calls.length,1);assert.equal(calls[0].funcao,"obterDadosIniciais");
  await executeManagement(url,draft,mock);
  assert.deepEqual(calls.map(b=>b.funcao),["obterDadosIniciais","obterDadosIniciais","marcarEmAbertoBackend"]);
  assert.equal(calls[2].museGestaoRevisao.selo,"test-seal");
});
test("mudança de plano impede escrita",async()=>{
  let calls=0;await assert.rejects(()=>executeManagement(url,{...plan,pedido},async()=>{calls++;return Response.json({...plan,selo:"alterado"});}));
  assert.equal(calls,1);
});
test("backend antigo e ação não autorizada falham",async()=>{
  await assert.rejects(()=>prepareManagement(url,pedido,async()=>Response.json({lancamentos:[]})));
  await assert.rejects(()=>prepareManagement(url,{acao:"EXECUTAR_SQL",dados:{}},async()=>{throw Error("não chamar");}));
});
test("cadastros alfabéticos e paginação",async()=>{
  const d=await consultManagement(url,{secao:"CATEGORIAS",limite:2},async()=>Response.json({museGestaoVersao:2,registros:[{nome:"Zebra"},{nome:"Água"},{nome:"Banco"}]}));
  assert.deepEqual(d.registros.map(x=>x.nome),["Água","Banco"]);assert.equal(d.proximo_offset,2);
});
test("indicadores não duplicam despesa paga no cartão",()=>{
  const d=indicators({lancamentos:[{data:"2026-12-01",tipo:"Receita",valor:100,status:"Consolidado",categoria:"EMPRESA"},{data:"2026-12-02",tipo:"Despesa",valor:30,status:"Consolidado",categoria:"CASA"},{data:"2026-12-03",tipo:"Despesa",valor:40,status:"Pago no cartao",categoria:"CASA"},{data:"2026-12-04",tipo:"Despesa",valor:15,status:"Projetado",categoria:"CASA"}]},{inicio:"2026-12-01",fim:"2026-12-31",situacao:"REALIZADO"});
  assert.equal(d.receitas,100);assert.equal(d.despesas,30);assert.equal(d.resultado,70);
});
