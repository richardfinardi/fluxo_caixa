// V5.17 - Conciliacao conservadora de antecipacoes e correcao de datas.
// Nao cria lancamentos novos e nao inventa correspondencias em casos ambiguos.

function descricaoForteBancoV517_(mov, lanc) {
  var banco = normalizarTextoConciliacao_([mov.descricao, mov.descricaoOriginal].join(" "));
  var fluxo = normalizarTextoConciliacao_(lanc.descricao);
  if (!banco || !fluxo) return false;

  // O titulo de agenda costuma conter informacoes adicionais entre parenteses.
  var nome = fluxo.replace(/^FATURAMENTO\s*:\s*/, "").split(" (")[0]
    .replace(/\s*-\s*PARCELA\s+\d+\s*\/\s*\d+.*/, "").trim();
  var genericos = {
    FATURAMENTO: 1, PAGAMENTO: 1, RECEBIMENTO: 1, REFERENTE: 1,
    VISITA: 1, VISITAS: 1, SERVICO: 1, SERVICOS: 1, PARCELA: 1,
    TRANSFERENCIA: 1, CARTAO: 1, TARIFA: 1, MENSALIDADE: 1,
    DEBITO: 1, CREDITO: 1, CLIENTE: 1, COMPRA: 1
  };
  var tokensBanco = tokensRelevantesConciliacaoV59_(banco)
    .filter(function(t) { return !genericos[t]; });
  var tokensFluxo = tokensRelevantesConciliacaoV59_(nome)
    .filter(function(t) { return !genericos[t]; });
  var mapa = {};
  tokensBanco.forEach(function(t) { mapa[t] = true; });
  var comuns = tokensFluxo.filter(function(t) { return mapa[t]; });

  // Nome inteiro identificavel ou dois termos significativos em comum.
  if (nome.length >= 5 && banco.indexOf(nome) !== -1) return true;
  return comuns.length >= 2;
}

// Mantidas por compatibilidade com possíveis gatilhos antigos. A política
// atual é somente revisão manual; nenhuma destas rotinas modifica o fluxo.
function autoConciliarAntecipacoesV517_() {
  return {conciliados:0,pendentes:lerMovimentosBancoV59_().length,erros:[],modo:"MANUAL"};
}

function corrigirDatasAntecipadasV517_() {
  return {corrigidos:0,modo:"MANUAL"};
}
