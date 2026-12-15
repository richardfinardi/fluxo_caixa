import test from "node:test";
import assert from "node:assert/strict";
import { timingSafeEqual,createHmac } from "node:crypto";
import { ready,verify,parseEvent,importExisting } from "./pluggy.js";
if(!crypto.subtle.timingSafeEqual)Object.defineProperty(crypto.subtle,"timingSafeEqual",{value:(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b))});
const token="a".repeat(64),env={PLUGGY_WEBHOOK_ENABLED:"true",PLUGGY_WEBHOOK_CLIENT_ID:"client-test",PLUGGY_WEBHOOK_TOKEN:token};
const raw=JSON.stringify({eventId:"event-test",clientId:"client-test",itemId:"item-test",event:"item/updated"});
test("fail closed",async()=>{assert.equal(ready({}),false);assert.equal(await verify(new Request("https://example.invalid/pluggy/webhook"),raw,env),false);});
test("header and URL capability",async()=>{assert.equal(await verify(new Request("https://example.invalid/pluggy/webhook",{headers:{"X-Webhook-Token":token}}),raw,env),true);assert.equal(await verify(new Request("https://example.invalid/pluggy/webhook/"+token),raw,env),true);});
test("HMAC required when configured",async()=>{const secret="whsec_"+"b".repeat(64),t=Math.floor(Date.now()/1000),h="t="+t+",v1="+createHmac("sha256",secret).update(t+"."+raw).digest("hex"),e={...env,PLUGGY_WEBHOOK_SIGNING_SECRET:secret};assert.equal(await verify(new Request("https://example.invalid/pluggy/webhook",{headers:{"X-Pluggy-Signature":h}}),raw,e),true);assert.equal(await verify(new Request("https://example.invalid/pluggy/webhook/"+token),raw,e),false);});
test("event client validation and minimal payload",()=>{assert.deepEqual(parseEvent(raw,"client-test"),{id:"event-test",type:"item/updated",import:true});assert.equal(parseEvent(raw,"wrong"),null);assert.deepEqual(parseEvent(raw.replace("item/updated","item/error"),"client-test"),{id:"event-test",type:"item/error",import:false});});
test("only existing import function, no retries",async()=>{let calls=0;const result=await importExisting("https://script.google.com/macros/s/test/exec",async(_,o)=>{calls++;assert.deepEqual(JSON.parse(o.body),{funcao:"importarTudoPluggyV513",args:{origem:"WEBHOOK_PLUGGY"},retornarDados:false});return Response.json({novosBanco:2,novosCartao:1,conciliadosAutomaticamente:1,errosCartao:[],errosConciliacao:[],notificacao:{status:"enviada"}});});assert.equal(calls,1);assert.equal(result.novosBanco,2);assert.equal(result.notificacao,"enviada");});

test("backend antigo não confirma push",async()=>{const r=await importExisting("https://script.google.com/macros/s/test/exec",async()=>Response.json({novosBanco:1,novosCartao:0}));assert.equal(r.notificacao,"backend_sem_confirmacao");});
test("falha de push não invalida importação",async()=>{const r=await importExisting("https://script.google.com/macros/s/test/exec",async()=>Response.json({novosBanco:1,novosCartao:0,notificacao:{status:"falha"}}));assert.equal(r.notificacao,"falha");assert.equal(r.erros,0);});
