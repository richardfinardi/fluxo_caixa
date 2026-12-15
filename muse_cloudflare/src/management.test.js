import test from "node:test";
import assert from "node:assert/strict";
import { prepareManagement,executeManagement,consultManagement,indicators,forecast,hoursPdf } from "./management.js";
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

test("projeção inclui vencidos hoje, detecta caixa negativo e não duplica cartão",()=>{
  const data={lancamentos:[
    {id:1,data:"2026-12-10",tipo:"Receita",valor:100,status:"Consolidado"},
    {id:2,data:"2026-12-14",tipo:"Despesa",valor:30,status:"Em Aberto"},
    {id:3,data:"2026-12-16",tipo:"Despesa",valor:90,status:"Projetado"},
    {id:4,data:"2026-12-17",tipo:"Receita",valor:50,status:"Projetado"},
    {id:5,data:"2026-12-16",tipo:"Despesa",valor:200,status:"Pago no cartao"}]};
  const r=forecast(data,{dias:3,cenarios:[{data:"2026-12-16",tipo:"Receita",valor:25}]},"2026-12-15");
  assert.equal(r.saldo_inicial,100);assert.equal(r.saldo_final,30);assert.equal(r.menor_saldo,-20);assert.equal(r.primeiro_dia_negativo,"2026-12-16");assert.equal(r.vencidos.pagar,30);assert.equal(r.simulacao.saldo_final,55);assert.equal(r.simulacao.primeiro_dia_negativo,null);assert.equal(r.simulacao.gravado,false);
});
test("PDF retorna somente recurso validado",async()=>{
 const p=await hoursPdf(url,"123",async(_,o)=>{assert.equal(JSON.parse(o.body).funcao,"gerarPdfRelatorioHoras");return Response.json({nome:"Teste.pdf",mimeType:"application/pdf",base64:"JVBERi0xLjQ=",totalHoras:1,valorTotal:100});});
 assert.equal(p.nome,"Teste.pdf");await assert.rejects(()=>hoursPdf(url,"123",async()=>Response.json({mimeType:"text/html",base64:"AAAA"})));
});
test("novas ações não expõem plano de células ao cliente",async()=>{
 const req={acao:"RENOMEAR_CATEGORIA",dados:{id:123,nome:"Casa"}};
 const p=await prepareManagement(url,req,async()=>Response.json({...plan,funcao:"museAplicarComplementoV3",previa:{acao:req.acao},alteracoes:[{sheet:"Lancamentos",row:2,col:5}]}));
 assert.equal(p.alteracoes,undefined);
});
