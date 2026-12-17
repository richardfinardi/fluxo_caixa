import test from "node:test";
import assert from "node:assert/strict";
import {approvalReady,verifyApprovalSecret,validId,approvalOrigin,confirmForm,reviewForm,validateChatApproval} from "./approval.js";
const secret="test-only-separate-approval-secret-12345";
const env={MUSE_APPROVAL_ENABLED:"true",MUSE_ENABLE_WRITES:"true",MUSE_APPROVAL_SECRET:secret,MUSE_TOKEN:"unrelated-test-token"};
test("approval fails closed without independent configuration",async()=>{
  assert.equal(approvalReady({}),false);
  assert.equal(approvalReady({...env,MUSE_APPROVAL_ENABLED:"false"}),false);
  assert.equal(approvalReady({...env,MUSE_TOKEN:secret}),false);
  assert.equal(await verifyApprovalSecret(secret,{}),false);
  assert.equal(await verifyApprovalSecret("incorrect-but-long-secret-value",env),false);
  assert.equal(await verifyApprovalSecret(secret,env),true);
});
test("approval only accepts same-origin form posts",()=>{
  const url="https://example.test/aprovar/id";
  const req=origin=>new Request(url,{method:"POST",headers:{"Origin":origin,"Content-Type":"application/x-www-form-urlencoded"},body:"acao=revisar"});
  assert.equal(approvalOrigin(req("https://example.test")),true);
  assert.equal(approvalOrigin(req("https://foreign.test")),false);
  assert.equal(approvalOrigin(new Request(url)),false);
});
test("review pages escape financial descriptions and disallow framing",async()=>{
  const id="2c646540-053b-4a16-985e-001122334455";
  assert.equal(validId(id),true);assert.equal(validId("../bad"),false);
  const response=confirmForm(id,"nonce",{descricao:"<script>alert(1)</script>"});
  const html=await response.text();
  assert.ok(html.includes("&lt;script&gt;"));assert.ok(!html.includes("<script>"));
  assert.equal(response.headers.get("Cache-Control"),"no-store");
  assert.match(response.headers.get("Content-Security-Policy"),/frame-ancestors 'none'/);
  assert.ok((await reviewForm(id).text()).includes('type="password"'));
});

test("confirmação no chat exige prévia exata, ID e autorização declarada",()=>{
  const id="2c646540-053b-4a16-985e-001122334455";
  const draft={funcao:"criarLancamentoBancoV510",preview:{acao:"CRIAR",novo_lancamento:{descricao:"Teste",valor:111.04}}};
  const row={id,payload:JSON.stringify(draft)};
  const input={id_confirmacao:id,confirmado_pelo_usuario:true,resumo_confirmado:JSON.stringify(draft.preview)};
  assert.equal(validateChatApproval(input,row).ok,true);
  assert.equal(validateChatApproval({...input,confirmado_pelo_usuario:false},row).status,400);
  assert.equal(validateChatApproval({...input,resumo_confirmado:"{}"},row).status,409);
  assert.equal(validateChatApproval(input,null).status,404);
  assert.equal(validateChatApproval(input,{...row,id:"outro"}).status,404);
  assert.equal(validateChatApproval(input,{...row,payload:JSON.stringify({...draft,funcao:"excluirLinha"})}).status,403);
});
