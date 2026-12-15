import test from "node:test";
import assert from "node:assert/strict";
import { balance, search, categories, snapshot } from "./flow.js";
const data={categorias:[{nome:"EMPRESA"}],lancamentos:[{id:1,data:"2026-12-15",descricao:"A",valor:100,tipo:"Receita",status:"Consolidado"},{id:2,data:"2026-12-16",descricao:"B",valor:25,tipo:"Despesa",status:"Projetado"},{id:3,data:"2026-12-14",descricao:"Cartão",valor:10,tipo:"Despesa",status:"Pago no cartão"},{id:4,data:"2026-12-14",descricao:"C",valor:5,tipo:"Despesa",status:"Em Aberto"}]};
test("saldo igual ao cockpit com vencidos e sem cartão",()=>{const b=balance(data,{ate:"2026-12-16"},"2026-12-15");assert.equal(b.saldo_real,100);assert.equal(b.saldo_projetado,70);});
test("busca e categorias",()=>{assert.deepEqual(categories(data),["EMPRESA"]);assert.equal(search(data,{inicio:"2026-12-01",fim:"2026-12-31",somente_pendentes:true},"2026-12-15").quantidade,2);});
test("data inválida",()=>assert.throws(()=>balance(data,{ate:"2026-02-30"},"2026-12-15")));
test("consulta somente função permitida",async()=>{const d=await snapshot("https://script.google.com/macros/s/test/exec",async(url,opts)=>{assert.deepEqual(JSON.parse(opts.body),{funcao:"obterDadosIniciais",args:{somenteConsultaMuse:true},retornarDados:false});return Response.json(data);});assert.deepEqual(d,data);});
