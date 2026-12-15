import test from "node:test";
import assert from "node:assert/strict";
import {validate,fingerprint,submit,decision} from "./write.js";
const input={descricao:"Teste fictício",valor:12.34,vencimento:"2026-12-22",tipo:"Receita",categoria:"EMPRESA",situacao:"Projetado"};
const item=validate(input,"2026-12-15");
test("valida lançamento e bloqueia situação incompatível",()=>{
  assert.equal(item.status,"Projetado");
  for(const invalid of [{valor:-1},{valor:1.001},{descricao:"=SUM(1,2)"},{descricao:"<script>"},{vencimento:"2026-02-30"},{situacao:"Consolidado"}])assert.throws(()=>validate({...input,...invalid},"2026-12-15"));
});
test("mesmo conteúdo gera a mesma chave",async()=>assert.equal(await fingerprint(item),await fingerprint({...item,descricao:" teste FICTÍCIO "})));
test("envio usa somente função manual, uma vez",async()=>{
  let count=0;
  const r=await submit("https://script.google.com/macros/s/test/exec",item,async(url,opts)=>{
    count++;assert.equal(JSON.parse(opts.body).funcao,"salvarLancamentoManual");assert.equal(JSON.parse(opts.body).args.valor,12.34);return Response.json("Lançamento futuro salvo como Projetado!");
  });assert.equal(count,1);assert.match(r,/Projetado/);
});
test("falha incerta não repete",async()=>{let count=0;await assert.rejects(()=>submit("https://script.google.com/macros/s/test/exec",item,async()=>{count++;throw Error("timeout");}));assert.equal(count,1);});
test("estados persistentes impedem reenvio",()=>{
  assert.equal(decision({state:"sending",created:0},1),"uncertain");
  assert.equal(decision({state:"uncertain",created:0},1),"uncertain");
  assert.equal(decision({state:"done",created:0},1),"done");
  assert.equal(decision({state:"pending",created:0},900000),"expired");
  assert.equal(decision({state:"pending",created:0},1),"ready");
});
