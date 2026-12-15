import { today } from "./flow.js";
export const normalize = x => String(x??"").normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
export function validate(input, now=today()){
  const descricao=String(input.descricao??"").normalize("NFKC").trim();
  if(!descricao||descricao.length>160||/^[=+@-]|[<>\x00-\x1f\x7f]/.test(descricao)) throw new Error("Descrição inválida.");
  const data=String(input.vencimento??"");
  if(!/^\d{4}-\d{2}-\d{2}$/.test(data)||!Number.isFinite(Date.parse(data))||new Date(data).toISOString().slice(0,10)!==data)throw new Error("Data inválida. Use AAAA-MM-DD.");
  const tipo=input.tipo;
  if(!["Receita","Despesa"].includes(tipo))throw new Error("Tipo inválido.");
  const valor=Number(input.valor),centavos=Math.round(valor*100);
  if(typeof input.valor!=="number"||!Number.isFinite(valor)||!Number.isSafeInteger(centavos)||centavos<=0||valor>100000000||Math.abs(valor-centavos/100)>1e-9)throw new Error("Valor positivo com até duas casas decimais.");
  const categoria=String(input.categoria??"").trim();
  if(!categoria||categoria.length>160||/^[=+@-]|[<>\x00-\x1f\x7f]/.test(categoria))throw new Error("Categoria inválida.");
  const status=data>now?"Projetado":"Consolidado";
  if(input.situacao!==status)throw new Error("A data "+data+" exige situação "+status+" pela regra atual. Para vencimento hoje ou passado ainda não liquidado, não use esta ferramenta.");
  return {data,descricao,valor:centavos/100,tipo,categoria,status};
}
export async function fingerprint(item){
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify([item.data,normalize(item.descricao),Math.round(item.valor*100),item.tipo,normalize(item.categoria)])));
  return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
export async function submit(url,item,fetcher=fetch){
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url))throw new Error("Backend inválido.");
  const {status,...dados}=item;
  // No automatic retry. A timeout or unexpected reply is an uncertain write.
  const res=await fetcher(url,{method:"POST",redirect:"follow",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({funcao:"salvarLancamentoManual",args:dados,retornarDados:false}),signal:AbortSignal.timeout(60000)});
  if(!res.ok)throw new Error("Resultado incerto.");
  const reply=await res.json();
  const expected=status==="Consolidado"?"Lançamento realizado e consolidado!":"Lançamento futuro salvo como Projetado!";
  if(reply!==expected)throw new Error("Resultado incerto.");
  return reply;
}
export function decision(row, now=Date.now()){
  if(!row)return "missing";
  if(row.state==="done")return "done";
  if(row.state==="sending"||row.state==="uncertain")return "uncertain";
  if(row.state!=="pending"||now>=row.created+900000)return "expired";
  return "ready";
}
