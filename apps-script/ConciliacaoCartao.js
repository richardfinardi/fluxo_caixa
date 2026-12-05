
/* V6.0.4 - Vinculo de compra do cartao com previsao existente.
 * O historico separado sobrevive a reimportacao dos movimentos Pluggy.
 */
function historicoConciliacaoCartaoV604_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName("ConciliacoesCartao") || ss.insertSheet("ConciliacoesCartao");
  garantirCabecalhos_(sh, ["IdPluggy","IdLancamento","AccountId","Cartao","DataCompra","DescricaoCompra","ValorCompra","DescricaoFluxo","ValorPrevisto","StatusAnterior","OverrideAnterior","CriadoEm"]);
  return sh;
}
function mapaConciliacaoCartaoV604_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("ConciliacoesCartao");
  var mapa = Object.create(null);
  if (sh && sh.getLastRow() > 1) {
    sh.getRange(2,1,sh.getLastRow()-1,12).getValues().forEach(function(r) {
      if (r[0]) mapa[String(r[0])] = {idLancamento:String(r[1]), descricao:String(r[7]), valorPrevisto:Number(r[8]), valorCompra:Number(r[6])};
    });
  }
  return mapa;
}
function compraConciliavelCartaoV604_(m) {
  var tipo = normalizarTextoConciliacao_(m.tipo);
  var status = normalizarTextoConciliacao_(m.statusPluggy);
  return !!m.idPluggy && !!m.data && isFinite(Number(m.valor)) && Math.abs(Number(m.valor)) > 0 &&
    (tipo === "DEBIT" || (tipo !== "CREDIT" && Number(m.valor) > 0)) &&
    ["PENDING","CANCELLED","CANCELED","FAILED","REVERSED","DECLINED"].indexOf(status) === -1;
}
function obterPrevisoesCartaoV604() {
  var mapa = mapaConciliacaoCartaoV604_();
  var usados = Object.create(null);
  Object.keys(mapa).forEach(function(k){ usados[mapa[k].idLancamento] = true; });
  return obterLancamentosDisponiveisConciliacaoV601().filter(function(l) {
    var st = normalizarTextoConciliacao_(l.status);
    return !usados[String(l.id)] && normalizarTextoConciliacao_(l.tipo) === "DESPESA" &&
      (st === "PROJETADO" || st === "EM ABERTO") && l.valor > 0;
  });
}
function conciliarCompraCartaoV604(dados) {
  garantirEstruturaV58_();
  dados = dados || {};
  var idMov = String(dados.idPluggy || "").trim();
  var idLanc = String(dados.idLancamento || "").trim();
  var mapa = mapaConciliacaoCartaoV604_();
  if (!idMov || !idLanc) throw new Error("Escolha a compra e a previsao.");
  if (mapa[idMov]) throw new Error("Compra ja conciliada.");
  var mov = lerMovimentosCartaoV513_().find(function(m){return m.idPluggy === idMov;});
  if (!mov || !compraConciliavelCartaoV604_(mov)) throw new Error("Compra indisponivel para conciliacao.");
  var previsao = obterPrevisoesCartaoV604().find(function(l){return String(l.id) === idLanc;});
  if (!previsao) throw new Error("Previsao indisponivel ou ja conciliada. Atualize a lista.");
  var compra = Math.round(Math.abs(Number(mov.valor))*100);
  var previsto = Math.round(Number(previsao.valor)*100);
  if (compra !== previsto && Number(mov.totalParcelas || 0) > 1) throw new Error("Para compras parceladas, selecione uma previsao com o valor desta parcela.");
  if (compra !== previsto && dados.confirmarDiferenca !== true) throw new Error("Confirme a diferenca de valores.");
  if (Number(dados.valorPrevistoCentavos) !== previsto || Number(dados.valorCompraCentavos) !== compra) throw new Error("Valores alterados. Abra a conciliacao novamente.");
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName("Lancamentos");
  var linha = encontrarLinhaPorId_(sh,idLanc,COL_LANC_ID);
  if (linha < 2) throw new Error("Previsao nao encontrada.");
  var r = sh.getRange(linha,1,1,18).getValues()[0];
  var hist = historicoConciliacaoCartaoV604_();
  hist.appendRow([idMov,idLanc,mov.accountId,mov.cartao,mov.data,mov.descricao,compra/100,previsao.descricao,previsto/100,r[5],r[11],new Date()]);
  var linhaHist = hist.getLastRow();
  try {
    var novo = r.slice(5,12);
    novo[0] = "Pago no cartao";
    novo[6] = "CARTAO";
    sh.getRange(linha,6,1,7).setValues([novo]);
  } catch(e) {
    hist.deleteRow(linhaHist);
    throw e;
  }
  return "Compra conciliada. O saldo bancario sera afetado apenas pela fatura.";
}
