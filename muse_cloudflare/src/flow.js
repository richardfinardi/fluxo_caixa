export const today = () => new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const norm = x => String(x ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
const iso = x => {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(x)||!Number.isFinite(Date.parse(x))||new Date(x).toISOString().slice(0,10)!==x) throw new Error("Data inválida. Use AAAA-MM-DD.");
  return x;
};
const add = (d,n) => {const x=new Date(d+"T12:00:00Z");x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);};
export async function snapshot(url,fetcher=fetch) {
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url)) throw new Error("Backend não configurado.");
  const r=await fetcher(url,{method:"POST",redirect:"follow",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({funcao:"obterDadosIniciais",args:{somenteConsultaMuse:true},retornarDados:false}),signal:AbortSignal.timeout(60000)});
  if(!r.ok) throw new Error("Financeiro indisponível.");
  const data=await r.json();
  if(data.erro||!Array.isArray(data.lancamentos)||!Array.isArray(data.categorias)) throw new Error("Resposta inválida do financeiro.");
  return data;
}
export function categories(data){
  return [...new Set(data.categorias.map(c=>String(c.nome||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
}
export function search(data,{inicio,fim,tipo,descricao="",somente_pendentes=false,limite=50}={},now=today()){
  inicio=iso(inicio||now.slice(0,7)+"-01");fim=iso(fim||add(now,30));
  if(fim<inicio||(Date.parse(fim)-Date.parse(inicio))/86400000>366) throw new Error("Período máximo de 366 dias.");
  if(!Number.isInteger(limite)||limite<1||limite>100) throw new Error("Limite inválido.");
  const result=data.lancamentos.filter(l=>l.data>=inicio&&l.data<=fim&&(!tipo||l.tipo===tipo)&&(!descricao||norm(l.descricao).includes(norm(descricao)))&&(!somente_pendentes||!["consolidado","pago no cartao"].includes(norm(l.status))))
    .map(l=>({id:l.id,data:l.data,descricao:l.descricao,valor:l.valor,tipo:l.tipo,categoria:l.categoria,status:l.status})).sort((a,b)=>a.data.localeCompare(b.data)||String(a.id).localeCompare(String(b.id)));
  return {inicio,fim,quantidade:result.length,truncado:result.length>limite,lancamentos:result.slice(0,limite)};
}
export function balance(data,{ate}={},now=today()){
  ate=iso(ate||add(now,90));if(ate<now||(Date.parse(ate)-Date.parse(now))/86400000>366) throw new Error("Use uma data de hoje até 366 dias.");
  let real=0,pendente=0,receber=0,pagar=0;
  for(const l of data.lancamentos){
    if(!["Receita","Despesa"].includes(l.tipo)||!l.data) continue;
    const s=norm(l.status),n=Math.round(Number(l.valor)*100);
    if(!Number.isSafeInteger(n)) throw new Error("Valor inválido na base.");
    if(s==="pago no cartao") continue;
    const signed=l.tipo==="Receita"?n:-n;
    if(s==="consolidado"){if(l.data<=now)real+=signed;}
    else if(l.data<=ate){pendente+=signed;if(l.tipo==="Receita")receber+=n;else pagar+=n;}
  }
  return {data_atual:now,projecao_ate:ate,saldo_real:real/100,saldo_projetado:(real+pendente)/100,receitas_pendentes:receber/100,despesas_pendentes:pagar/100,moeda:"BRL",observacao:"Saldo do fluxo de caixa; não é o saldo bancário."};
}
