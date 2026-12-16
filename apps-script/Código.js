// REDEPLOY V5.14.0 - token clasp renovado 2026-09-30
// DEPLOY V5.14.0 - 2026-09-30
// V5.15.0 - conciliação bancária N:N
var VERSAO_SISTEMA = "6.0.9";
var ESTRUTURA_CACHE_EXECUCAO_ = false;
var COL_LANC_ID = 8;
var COL_LANC_ORIGEM = 9;
var COL_LANC_CHAVE = 10;
var COL_LANC_DATA_CALCULADA = 11;
var COL_LANC_OVERRIDE = 12;
var FERIADOS_CACHE_EXECUCAO_ = null;
var ULTIMO_ID_EXECUCAO_ = 0;
var BLOQUEIO_CALENDAR_EXTERNAMENTE_ = false;

function doGet(e) {
  var dados = obterDadosIniciais();
  var output = ContentService.createTextOutput(JSON.stringify(dados));
  output.setMimeType(ContentService.MimeType.JSON);
  return output;
}

function doPost(e) {
  var saida = ContentService.createTextOutput().setMimeType(ContentService.MimeType.JSON);
  var lock = null;
  try {
    var payloadRaw = e && e.postData ? e.postData.contents : "{}";
    var dadosRecebidos = JSON.parse(payloadRaw || "{}");
    var nomeFuncao = String(dadosRecebidos.funcao || "");
    var argumentos = dadosRecebidos.args;
    var retornarDados = dadosRecebidos.retornarDados === true;

    var permitidas = {
      obterDadosIniciais: true,
      atualizarDatasLoteBackend: true,
      excluirLinha: true,
      excluirLancamentoAvancado: true,
      atualizarClienteBackend: true,
      salvarRegra: true,
      atualizarLancamentoAvancado: true,
      atualizarLancamentoBackend: true,
      salvarLancamentoManual: true,
      salvarContasRecorrentesMaster: true,
      salvarCategoria: true,
      salvarCondicaoPagamento: true,
      sincronizarCalendarBackend: true,
      faturamentoImediatoFila: true,
      liquidarLancamentoBackend: true,
      pagarLancamentoComCartaoV516: true,
      marcarEmAbertoBackend: true,
      enviarAlertasFaturamentoSite: true,
      importarMovimentosBanco15Dias: true,
      importarTudoPluggyV513: true,
      importarCartaoCreditoV513: true,
      obterCartaoCreditoV513: true,
      obterPrevisoesCartaoV604: true,
      conciliarCompraCartaoV604: true,
      calibrarSaldoPluggyV513: true,
      atualizarPluggyAgoraV512: true,
      obterConciliacaoBancoV59: true,
      obterLancamentosDisponiveisConciliacaoV601: true,
      conciliarMovimentoBancoV510: true,
      conciliarGrupoBancoV515: true,
      criarLancamentoBancoV510: true,
      ignorarMovimentoBancoV510: true,
      confirmarTransferenciaBancoV510: true,
      conciliarMovimentosBancoLoteV5101: true,
      processarMovimentosBancoLoteV5102: true,
      obterConfigPushV511: true,
      ativarMonitorPluggyV511: true,
      desativarMonitorPluggyV511: true,
      testarPushOneSignalV511: true,
      registrarSubscriptionV5112: true,
      obterRelatoriosHoras: true,
      salvarRelatorioHoras: true,
      salvarHoraRelatorio: true,
      excluirHoraRelatorio: true,
      sincronizarPrevisaoRelatorioHoras: true,
      gerarPdfRelatorioHoras: true,
      museAplicarComplementoV3: true
    };
    if (!permitidas[nomeFuncao]) throw new Error("Função não permitida: " + nomeFuncao);
    if (typeof this[nomeFuncao] !== "function") throw new Error("Função não encontrada: " + nomeFuncao);

    var somenteLeitura = nomeFuncao === "obterDadosIniciais" || nomeFuncao === "enviarAlertasFaturamentoSite" || nomeFuncao === "obterConciliacaoBancoV59" || nomeFuncao === "obterLancamentosDisponiveisConciliacaoV601" || nomeFuncao === "obterCartaoCreditoV513" || nomeFuncao === "obterPrevisoesCartaoV604" || nomeFuncao === "obterConfigPushV511" || nomeFuncao === "obterRelatoriosHoras" || nomeFuncao === "gerarPdfRelatorioHoras";
    if (!somenteLeitura) {
      lock = LockService.getScriptLock();
      lock.waitLock(30000);
      BLOQUEIO_CALENDAR_EXTERNAMENTE_ = true;
    }

    if (argumentos && argumentos.museRevisao) validarRevisaoMuseV1_(nomeFuncao, argumentos);
    if (nomeFuncao === "museAplicarComplementoV3" && !dadosRecebidos.museGestaoRevisao) throw new Error("Prévia obrigatória.");
    if (dadosRecebidos.museGestaoRevisao) {
      if (somenteLeitura || !lock) throw new Error("Operação de gestão inválida.");
      var revGestao = dadosRecebidos.museGestaoRevisao;
      var novoPlano = musePlanoGestaoV2_(revGestao.pedido);
      if (novoPlano.funcao !== nomeFuncao || JSON.stringify(novoPlano.args) !== JSON.stringify(argumentos) ||
          novoPlano.selo !== revGestao.selo) throw new Error("Dados ou efeitos mudaram; solicite nova aprovação.");
    }
    var resultado;
    if (Array.isArray(argumentos)) resultado = this[nomeFuncao].apply(null, argumentos);
    else if (argumentos !== null && argumentos !== undefined) resultado = this[nomeFuncao](argumentos);
    else resultado = this[nomeFuncao]();

    // V5.13.0: devolve o estado atualizado na MESMA chamada das gravações.
    // Isso elimina a segunda ida ao Apps Script que deixava a interface lenta após cada ação.
    if (retornarDados && !somenteLeitura) {
      resultado = { mensagem: resultado, dados: obterDadosIniciais() };
    }

    saida.setContent(JSON.stringify(resultado));
    return saida;
  } catch (erro) {
    saida.setContent(JSON.stringify({ erro: erro.toString(), detalhe: "Erro interno no doPost V5.13.0" }));
    return saida;
  } finally {
    BLOQUEIO_CALENDAR_EXTERNAMENTE_ = false;
    if (lock) {
      try { lock.releaseLock(); } catch (eLock) {}
    }
  }
}

function garantirCabecalhos_(sheet, cabecalhos) {
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, cabecalhos.length).setValues([cabecalhos]);
    return;
  }
  var atuais = sheet.getRange(1, 1, 1, cabecalhos.length).getValues()[0];
  var mudou = false;
  for (var c = 0; c < cabecalhos.length; c++) {
    if (!atuais[c]) { atuais[c] = cabecalhos[c]; mudou = true; }
  }
  if (mudou) sheet.getRange(1, 1, 1, cabecalhos.length).setValues([atuais]);
}

function gerarIdNumerico_() {
  var base = new Date().getTime() * 1000;
  ULTIMO_ID_EXECUCAO_ = Math.max(base, ULTIMO_ID_EXECUCAO_ + 1);
  return ULTIMO_ID_EXECUCAO_;
}

function isoData_(valor) {
  if (!valor) return "";
  var d = valor instanceof Date ? new Date(valor.getTime()) : new Date(String(valor).substring(0, 10) + "T12:00:00");
  if (isNaN(d.getTime())) return String(valor).substring(0, 10);
  return Utilities.formatDate(d, Session.getScriptTimeZone(), "yyyy-MM-dd");
}

function normalizarValorTerminoRecorrencia_(tipoTermino, valor) {
  var tipo = String(tipoTermino || "nunca").toLowerCase().trim();
  if (!valor) return "";
  if (tipo === "data") {
    var iso = isoData_(valor);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) throw new Error("Data de término inválida na recorrência: " + valor);
    return iso;
  }
  if (tipo === "ocorrencias") return String(Math.max(0, Number(valor) || 0));
  return "";
}

function normalizarChave_(texto) {
  return String(texto || "").toLowerCase().replace(/\s+/g, " ").trim();
}

function chaveRecorrenciaPorData_(idSerie, dataIso, frequencia) {
  if (String(frequencia || "").toLowerCase() === "mensal") return "REC|" + idSerie + "|M|" + dataIso.substring(0, 7);
  return "REC|" + idSerie + "|W|" + dataIso;
}

function garantirEstruturaV58_() {
  if (ESTRUTURA_CACHE_EXECUCAO_) return;

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var lanc = ss.getSheetByName("Lancamentos") || ss.insertSheet("Lancamentos");
  var regras = ss.getSheetByName("RegrasClientes") || ss.insertSheet("RegrasClientes");
  var cats = ss.getSheetByName("Categorias") || ss.insertSheet("Categorias");
  var cond = ss.getSheetByName("CondicoesPagamento") || ss.insertSheet("CondicoesPagamento");
  var rec = ss.getSheetByName("RecorrenciasConfig") || ss.insertSheet("RecorrenciasConfig");
  var exc = ss.getSheetByName("RecorrenciasExcecoes") || ss.insertSheet("RecorrenciasExcecoes");
  var fer = ss.getSheetByName("Feriados") || ss.insertSheet("Feriados");
  var log = ss.getSheetByName("LOG") || ss.insertSheet("LOG");
  var movCartao = ss.getSheetByName("MovimentosCartao") || ss.insertSheet("MovimentosCartao");
  var cartoes = ss.getSheetByName("Cartoes") || ss.insertSheet("Cartoes");
  var relHoras = ss.getSheetByName("RelatoriosHoras") || ss.insertSheet("RelatoriosHoras");
  var horasPrestadas = ss.getSheetByName("HorasPrestadas") || ss.insertSheet("HorasPrestadas");
  var movBanco = ss.getSheetByName("MovimentosBanco") || ss.insertSheet("MovimentosBanco");
  var concBanco = ss.getSheetByName("ConciliacoesBanco") || ss.insertSheet("ConciliacoesBanco");
  var concBancoItens = ss.getSheetByName("ConciliacaoBancoItens") || ss.insertSheet("ConciliacaoBancoItens");
  var pagCartaoFluxo = ss.getSheetByName("PagamentosCartaoFluxo") || ss.insertSheet("PagamentosCartaoFluxo");

  garantirCabecalhos_(movCartao, ["IdPluggy", "Conta", "Cartao", "AccountId", "Data", "Descricao", "DescricaoOriginal", "Valor", "Tipo", "CategoriaPluggy", "StatusPluggy", "ParcelaAtual", "TotalParcelas", "ValorTotalParcelado", "DataImportacao"]);
  garantirCabecalhos_(cartoes, ["Conta", "AccountId", "Nome", "Final", "SaldoFatura", "LimiteDisponivel", "LimiteTotal", "Vencimento", "Fechamento", "Bandeira", "Status", "AtualizadoEm"]);
  garantirCabecalhos_(relHoras, ["IdRelatorio", "Cliente", "PeriodoInicio", "PeriodoFim", "Vencimento", "ValorHora", "Categoria", "LancamentoId", "CriadoEm", "AtualizadoEm"]);
  garantirCabecalhos_(horasPrestadas, ["IdHora", "IdRelatorio", "Data", "HoraEntrada", "HoraSaida", "Observacao", "TotalHoras", "CriadoEm"]);
  garantirCabecalhos_(movBanco, ["IdPluggy", "Conta", "Data", "Descricao", "DescricaoOriginal", "Valor", "Tipo", "CategoriaPluggy", "StatusBanco", "AccountId", "StatusConciliacao", "IdLancamento", "DataImportacao", "IdConciliacao"]);
  garantirCabecalhos_(concBanco, ["IdConciliacao", "DataCriacao", "Status", "Tipo", "TotalBanco", "TotalFluxo", "Diferenca", "Observacao"]);
  garantirCabecalhos_(concBancoItens, ["IdConciliacao", "Origem", "IdOrigem", "ValorVinculado", "CriadoEm"]);
  garantirCabecalhos_(pagCartaoFluxo, ["IdLancamento", "DataPagamento", "AccountId", "Cartao", "Parcelas", "Valor", "CriadoEm"]);

  // Coluna K exclusiva da modalidade. A coluna J legada permanece intocada.
  if (regras.getMaxColumns() < 11) regras.insertColumnsAfter(regras.getMaxColumns(), 11 - regras.getMaxColumns());
  var campoModo = regras.getRange(1, 11);
  if (!campoModo.getValue()) campoModo.setValue("ModalidadeCobranca");
  else if (String(campoModo.getValue()) !== "ModalidadeCobranca") throw new Error("Coluna K de RegrasClientes ocupada; migração de modalidade interrompida.");
  var props = PropertiesService.getScriptProperties();
  var versaoEstrutura = props.getProperty("FLUXO_CAIXA_ESTRUTURA");
  var precisaMigrar = versaoEstrutura !== "5.10";

  if (!precisaMigrar) {
    ESTRUTURA_CACHE_EXECUCAO_ = true;
    return;
  }

  garantirCabecalhos_(lanc, ["Data", "Descricao", "Valor", "Tipo", "Categoria", "Status", "RecorrenciaId", "IdLancamento", "Origem", "ChaveOrigem", "DataCalculada", "OverrideManual", "ValorPrevisto", "ValorRealizado", "DiferencaBanco", "IdMovimentoBanco", "DataConciliacao", "DataPrevistaOriginal"]);
  garantirCabecalhos_(regras, ["Cliente", "ValorVisita", "Condicao", "NovoValor", "DataVigor", "PorHora", "IdCliente", "CondicaoFutura", "InicioCondicaoFutura"]);
  garantirCabecalhos_(cats, ["Nome", "IdCategoria"]);
  garantirCabecalhos_(cond, ["Nome", "Periodo", "DiaCorte", "MesDeslocamento", "DiaPagamento", "IdCondicao", "ModoPagamento"]);
  garantirCabecalhos_(rec, ["IdSerie", "Descricao", "Valor", "Tipo", "Categoria", "Frequencia", "DiaAlvo", "DataInicio", "TipoTermino", "ValorTermino"]);
  garantirCabecalhos_(exc, ["IdSerie", "ChaveOcorrencia", "DataOcorrencia", "Motivo", "CriadoEm"]);
  garantirCabecalhos_(fer, ["Data", "Descricao", "Ativo"]);
  garantirCabecalhos_(log, ["DataHora", "Acao", "Registro", "Detalhes"]);

  if (fer.getLastRow() === 1) {
    fer.getRange(2, 1, 8, 3).setValues([
      ["2026-02-16", "Carnaval", "SIM"],
      ["2026-02-17", "Carnaval", "SIM"],
      ["2026-04-03", "Sexta-feira Santa", "SIM"],
      ["2026-06-04", "Corpus Christi", "SIM"],
      ["2027-02-08", "Carnaval", "SIM"],
      ["2027-02-09", "Carnaval", "SIM"],
      ["2027-03-26", "Sexta-feira Santa", "SIM"],
      ["2027-05-27", "Corpus Christi", "SIM"]
    ]);
  }

  var recMap = {};
  if (rec.getLastRow() > 1) {
    var recDados = rec.getRange(2, 1, rec.getLastRow() - 1, 10).getValues();
    recDados.forEach(function(r) { if (r[0]) recMap[String(r[0])] = { frequencia: String(r[5] || "") }; });
  }

  // Migração única da V5.8: IDs/origem + correção dos status futuros do modelo antigo.
  if (lanc.getLastRow() > 1) {
    var n = lanc.getLastRow() - 1;
    var base = lanc.getRange(2, 1, n, 12).getValues();
    var mudou = false;
    var hojeIso = isoData_(new Date());

    for (var i = 0; i < base.length; i++) {
      var r = base[i];
      if (!r[0]) continue;

      var id = r[7];
      var origem = String(r[8] || "").trim();
      var chave = String(r[9] || "").trim();
      var dataCalc = r[10];
      var override = String(r[11] || "").trim();
      var eraLegado = !id && !origem && !chave;

      if (!id) { id = gerarIdNumerico_(); r[7] = id; mudou = true; }
      if (!origem) {
        if (r[6]) origem = "RECORRENCIA";
        else if (String(r[1] || "").indexOf("Faturamento:") === 0) origem = "CALENDAR";
        else origem = "MANUAL";
        r[8] = origem;
        mudou = true;
      }

      var dataIso = isoData_(r[0]);
      if (!chave) {
        if (origem === "RECORRENCIA" && r[6]) {
          var cfg = recMap[String(r[6])] || {};
          chave = chaveRecorrenciaPorData_(String(r[6]), dataIso, cfg.frequencia);
        } else if (origem === "CALENDAR") chave = "CAL|" + normalizarChave_(r[1]);
        else chave = "MAN|" + id;
        r[9] = chave;
        mudou = true;
      }

      if (!dataCalc && (origem === "CALENDAR" || origem === "RECORRENCIA")) {
        r[10] = dataIso;
        dataCalc = dataIso;
        mudou = true;
      }

      if (eraLegado && origem === "CALENDAR" && String(r[5] || "").toLowerCase() === "projetado" && !override) {
        r[11] = "DATA";
        mudou = true;
      }

      // Regra nova: futuro não pode entrar como realizado.
      // - recorrência/manual futura antiga -> Projetado
      // - faturamento futuro que já estava "Consolidado" no modelo antigo -> Em Aberto
      var status = String(r[5] || "Projetado").toLowerCase().trim();
      if (status === "consolidado") {
        if (origem === "CALENDAR" && dataIso >= hojeIso) { r[5] = "Em Aberto"; mudou = true; }
        else if (origem === "RECORRENCIA" && dataIso >= hojeIso) { r[5] = "Projetado"; mudou = true; }
        else if (origem === "MANUAL" && dataIso > hojeIso) { r[5] = "Projetado"; mudou = true; }
      }
    }
    if (mudou) lanc.getRange(2, 1, n, 12).setValues(base);
  }

  function preencherIds(sheet, colBase, colId) {
    if (sheet.getLastRow() <= 1) return;
    var qtd = sheet.getLastRow() - 1;
    var bases = sheet.getRange(2, colBase, qtd, 1).getValues();
    var ids = sheet.getRange(2, colId, qtd, 1).getValues();
    var alterou = false;
    for (var x = 0; x < qtd; x++) {
      if (bases[x][0] && !ids[x][0]) { ids[x][0] = gerarIdNumerico_(); alterou = true; }
    }
    if (alterou) sheet.getRange(2, colId, qtd, 1).setValues(ids);
  }
  preencherIds(regras, 1, 7);
  preencherIds(cats, 1, 2);
  preencherIds(cond, 1, 6);

  props.setProperty("FLUXO_CAIXA_ESTRUTURA", "5.10");
  ESTRUTURA_CACHE_EXECUCAO_ = true;
}

function encontrarLinhaPorId_(sheet, id, colunaId) {
  if (!sheet || sheet.getLastRow() <= 1) return -1;
  var alvo = String(id);
  var vals = sheet.getRange(2, colunaId, sheet.getLastRow() - 1, 1).getValues();
  for (var i = 0; i < vals.length; i++) if (String(vals[i][0]) === alvo) return i + 2;
  return -1;
}

function colunaIdPorAba_(aba) {
  if (aba === "Lancamentos") return 8;
  if (aba === "RegrasClientes") return 7;
  if (aba === "Categorias") return 2;
  if (aba === "CondicoesPagamento") return 6;
  if (aba === "RecorrenciasConfig") return 1;
  return 0;
}

function registrarLog_(acao, registro, detalhes) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName("LOG") || ss.insertSheet("LOG");
    garantirCabecalhos_(sh, ["DataHora", "Acao", "Registro", "Detalhes"]);
    sh.appendRow([new Date(), acao, String(registro || ""), String(detalhes || "")]);
  } catch (e) {}
}

function sincronizarPrevisoesHorasPendentesV514_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var shRel = ss.getSheetByName("RelatoriosHoras");
  if (!shRel || shRel.getLastRow() <= 1) return;

  var vals = shRel.getRange(2, 1, shRel.getLastRow() - 1, 10).getValues();
  vals.forEach(function(r) {
    var idRel = Number(r[0] || 0);
    var lancamentoId = Number(r[7] || 0);
    if (!idRel || lancamentoId) return;

    var itens = obterHorasDoRelatorioV514_(idRel);
    var totalHoras = itens.reduce(function(s, x) { return s + Number(x.totalHoras || 0); }, 0);
    if (totalHoras > 0) sincronizarPrevisaoRelatorioHoras(idRel);
  });
}

function obterDadosIniciais(opcoes) {
  if (opcoes && opcoes.museGestao === "PREPARAR") return musePlanoGestaoV2_(opcoes.pedido);
  if (opcoes && opcoes.museGestao === "CONSULTAR") return museConsultaGestaoV2_(opcoes);
  var apenasConsulta = !!(opcoes && opcoes.somenteConsultaMuse);
  if (!apenasConsulta) {
    garantirEstruturaV58_();
    if (!BLOQUEIO_CALENDAR_EXTERNAMENTE_) verificarCalendarAutomaticoV605_(false);
    sincronizarPrevisoesHorasPendentesV514_();
  }
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheetLancamentos = ss.getSheetByName("Lancamentos");
  var sheetRegras = ss.getSheetByName("RegrasClientes");
  var sheetCategorias = ss.getSheetByName("Categorias");
  var sheetCondicoes = ss.getSheetByName("CondicoesPagamento");
  var sheetRecConfig = ss.getSheetByName("RecorrenciasConfig");

  var lancamentos = [];
  var dataL = sheetLancamentos.getDataRange().getValues();
  for (var i = 1; i < dataL.length; i++) {
    if (dataL[i][0]) {
      lancamentos.push({
        id: Number(dataL[i][7]),
        data: isoData_(dataL[i][0]),
        descricao: dataL[i][1],
        valor: Number(dataL[i][2]),
        tipo: dataL[i][3],
        categoria: dataL[i][4] || "Sem Categoria",
        status: dataL[i][5] || "Projetado",
        recorrenciaId: dataL[i][6] ? String(dataL[i][6]) : "",
        origem: dataL[i][8] ? String(dataL[i][8]) : "",
        chaveOrigem: dataL[i][9] ? String(dataL[i][9]) : "",
        dataCalculada: dataL[i][10] ? isoData_(dataL[i][10]) : "",
        overrideManual: dataL[i][11] ? String(dataL[i][11]) : ""
      });
    }
  }

  var regras = [];
  var dataR = sheetRegras.getDataRange().getValues();
  for (var j = 1; j < dataR.length; j++) {
    if (dataR[j][0]) {
      regras.push({
        id: Number(dataR[j][6]),
        cliente: dataR[j][0],
        valorVisita: Number(dataR[j][1]),
        condicaoNome: dataR[j][2],
        novoValor: dataR[j][3] ? Number(dataR[j][3]) : "",
        dataVigor: dataR[j][4] ? isoData_(dataR[j][4]) : "",
        porHora: modalidadeClienteV606_(dataR[j][10], dataR[j][5]) === "HORA",
        modalidadeCobranca: modalidadeClienteV606_(dataR[j][10], dataR[j][5]),
        condicaoFutura: String(dataR[j][7] || "").trim(), inicioCondicaoFutura: dataR[j][8] ? isoData_(dataR[j][8]) : ""
      });
    }
  }

  var categorias = [];
  var dataC = sheetCategorias.getDataRange().getValues();
  for (var k = 1; k < dataC.length; k++) if (dataC[k][0]) categorias.push({ id: Number(dataC[k][1]), nome: dataC[k][0] });

  var condicoes = [];
  var dataCond = sheetCondicoes.getDataRange().getValues();
  for (var c = 1; c < dataCond.length; c++) {
    if (dataCond[c][0]) {
      condicoes.push({
        id: Number(dataCond[c][5]), nome: dataCond[c][0], periodo: dataCond[c][1], diaCorte: Number(dataCond[c][2]),
        mesDeslocamento: Number(dataCond[c][3]), diaPagamento: normalizarDiasPagamentoV607_(dataCond[c][4], dataCond[c][1], dataCond[c][6]),
        modoPagamento: String(dataCond[c][6] || "PADRAO").toUpperCase()
      });
    }
  }

  var recorrenciasConfig = [];
  var dataRec = sheetRecConfig.getDataRange().getValues();
  for (var r = 1; r < dataRec.length; r++) {
    if (dataRec[r][0]) {
      recorrenciasConfig.push({
        idSerie: String(dataRec[r][0]), descricao: dataRec[r][1], valor: Number(dataRec[r][2]), tipo: dataRec[r][3], categoria: dataRec[r][4],
        frequencia: dataRec[r][5], diaAlvo: Number(dataRec[r][6]), dataInicio: isoData_(dataRec[r][7]),
        tipoTermino: dataRec[r][8] ? String(dataRec[r][8]) : "nunca",
        valorTermino: normalizarValorTerminoRecorrencia_(dataRec[r][8] ? String(dataRec[r][8]) : "nunca", dataRec[r][9])
      });
    }
  }
  return { versao: VERSAO_SISTEMA, museGestaoVersao: 2, lancamentos: lancamentos, regras: regras, categorias: categorias, condicoes: condicoes, recorrenciasConfig: recorrenciasConfig, agendaSync: statusCalendarAutomaticoV605_() };
}

function hojeIso_() {
  return isoData_(new Date());
}

function statusInicialLancamentoManual_(dataIso) {
  return String(dataIso || "") <= hojeIso_() ? "Consolidado" : "Projetado";
}

// Compatibilidade com o botão "A Faturar": faturar NÃO significa receber.
// Na V5.8, o título passa para Em Aberto e só vira Consolidado quando o dinheiro entrar.
function faturamentoImediatoFila(idLancamento) {
  garantirEstruturaV58_();
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Lancamentos");
  var linha = encontrarLinhaPorId_(sheet, idLancamento, COL_LANC_ID);
  if (linha <= 1) throw new Error("Registro não encontrado.");
  var row = sheet.getRange(linha, 1, 1, 12).getValues()[0];
  row[5] = "Em Aberto";
  sheet.getRange(linha, 1, 1, 12).setValues([row]);
  registrarLog_("FATURAR", idLancamento, "Título marcado como Em Aberto");
  return "Faturado! Título agora está Em Aberto aguardando recebimento.";
}

function liquidarLancamentoBackend(idLancamento) {
  garantirEstruturaV58_();
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Lancamentos");
  var linha = encontrarLinhaPorId_(sheet, idLancamento, COL_LANC_ID);
  if (linha <= 1) throw new Error("Lançamento não encontrado.");

  var row = sheet.getRange(linha, 1, 1, 12).getValues()[0];
  var dataAnterior = row[0] ? isoData_(row[0]) : "";
  var tipo = String(row[3] || "");
  if (!row[10] && dataAnterior) row[10] = dataAnterior;
  row[0] = new Date(hojeIso_() + "T12:00:00");
  row[5] = "Consolidado";
  row[11] = "LIQUIDADO";
  sheet.getRange(linha, 1, 1, 12).setValues([row]);

  registrarLog_(tipo === "Receita" ? "RECEBER" : "PAGAR", idLancamento, "Liquidado em " + hojeIso_() + "; vencimento anterior=" + dataAnterior);
  return tipo === "Receita" ? "Recebimento consolidado!" : "Pagamento consolidado!";
}

function marcarEmAbertoBackend(idLancamento, novaData) {
  garantirEstruturaV58_();
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Lancamentos");
  var linha = encontrarLinhaPorId_(sheet, idLancamento, COL_LANC_ID);
  if (linha <= 1) throw new Error("Lançamento não encontrado.");

  var row = sheet.getRange(linha, 1, 1, 12).getValues()[0];
  var dataAnterior = row[0] ? isoData_(row[0]) : "";
  row[5] = "Em Aberto";

  var novaIso = String(novaData || "").trim();
  if (novaIso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(novaIso)) throw new Error("Nova data inválida.");
    if (!row[10] && dataAnterior) row[10] = dataAnterior;
    row[0] = new Date(novaIso + "T12:00:00");
    row[11] = "DATA";
  }

  sheet.getRange(linha, 1, 1, 12).setValues([row]);
  registrarLog_("MANTER_EM_ABERTO", idLancamento, novaIso ? ("Adiado de " + dataAnterior + " para " + novaIso) : ("Mantido no vencimento " + dataAnterior));
  return novaIso ? "Mantido em aberto e adiado para " + novaIso.split('-').reverse().join('/') + "." : "Mantido em aberto. Se não liquidar, continuará aparecendo nas pendências.";
}

// O Sheets em pt-BR pode transformar a lista "8,23" em número 8.23.
// Recupera apenas listas mensais padrão inequívocas; não altera outros ciclos.
function normalizarDiasPagamentoV607_(valor, periodo, modo, entradaNova) {
  var texto = valor === undefined || valor === null ? "0" : String(valor).trim();
  if (periodo !== "Mensal" || String(modo || "PADRAO").toUpperCase() !== "PADRAO") return texto;
  var m = texto.match(/^(\d{1,2})\.(\d{1,2})$/);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 31 &&
      Number(m[2]) >= 1 && Number(m[2]) <= 31 && Number(m[1]) !== Number(m[2])) {
    // Um decimal numérico de um dígito 1, 2 ou 3 pode ter perdido zero final.
    // Não adivinha se era dia 2 ou 20, por exemplo.
    if (typeof valor === "number" && m[2].length === 1 && /^[123]$/.test(m[2])) return texto;
    return m[1] + "," + m[2];
  }
  if (entradaNova && texto.indexOf(",") !== -1) return texto.split(",").map(function(d) {return d.trim();}).join(",");
  return texto;
}

function salvarCondicaoPagamento(dados) {
  garantirEstruturaV58_();
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("CondicoesPagamento");
  var id = gerarIdNumerico_();

  // Colunas A:F preservadas. Campo opt-in do pagamento antecipado somente na coluna G.
  var modo = String(dados.modoPagamento || "PADRAO").trim().toUpperCase();
  if (modo !== "PADRAO" && modo !== "ANTECIPADO") throw new Error("Modo de pagamento invalido.");
  var periodo = String(dados.periodo || "");
  var corte = Number(dados.diaCorte);
  var dia = normalizarDiasPagamentoV607_(dados.diaPagamento, periodo, modo, true);
  var desloc = Number(dados.mesDeslocamento);
  if (modo === "ANTECIPADO") {
    if (periodo !== "Semanal" && periodo !== "Mensal") throw new Error("Ciclo antecipado deve ser semanal ou mensal.");
    if (!Number.isInteger(desloc) || desloc < 0 || desloc > 24) throw new Error("Antecipacao adicional deve ser de 0 a 24 ciclos.");
    if (periodo === "Semanal" && (!Number.isInteger(corte) || corte < 0 || corte > 6 || !/^[0-6]$/.test(dia))) {
      throw new Error("Para semanal antecipado, escolha dias da semana validos.");
    }
    if (periodo === "Mensal" && (!Number.isInteger(corte) || corte < 1 || corte > 31 || !/^(?:[1-9]|[12][0-9]|3[01])$/.test(dia))) {
      throw new Error("Para mensal antecipado, informe fechamento e pagamento entre 1 e 31.");
    }
  }
  // Grava o dia de pagamento como texto ANTES de inserir a lista.
  // Evita coerção de "8,23" para 8.23 e perda de zeros (8,20 -> 8.2).
  var linha = sh.getLastRow() + 1;
  if (linha > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 1);
  sh.getRange(linha, 5).setNumberFormat("@");
  sh.getRange(linha, 1, 1, 7).setValues([[dados.nome, periodo, corte, desloc, dia, id, modo]]);
  registrarLog_("CRIAR_CONDICAO", id, dados.nome);
  return "Condição cadastrada!";
}

// Permite programar nova condicao sem mudar as visitas anteriores a data de inicio.
function normalizarCondicaoFutura_(dados) {
  var nome = String(dados.condicaoFutura || "").trim();
  var inicio = String(dados.inicioCondicaoFutura || "").trim();
  if (!nome && !inicio) return { nome: "", inicio: "" };
  if (!nome || !/^\d{4}-\d{2}-\d{2}$/.test(inicio)) {
    throw new Error("Selecione a condicao futura e a data de inicio (AAAA-MM-DD).");
  }
  var dt = new Date(inicio + "T12:00:00");
  if (isNaN(dt.getTime()) || isoData_(dt) !== inicio) throw new Error("Data da condicao futura invalida.");
  return { nome: nome, inicio: inicio };
}



function modalidadeClienteV606_(modo, porHora) {
  var m = String(modo || "").trim().toUpperCase();
  if (m === "FIXO_MENSAL" || m === "HORA" || m === "VISITA") return m;
  return String(porHora || "").trim().toUpperCase() === "SIM" ? "HORA" : "VISITA";
}

function modalidadeEnviadaV606_(dados, anterior) {
  if (Object.prototype.hasOwnProperty.call(dados, "modalidadeCobranca")) {
    var m = String(dados.modalidadeCobranca || "").trim().toUpperCase();
    if (["FIXO_MENSAL", "HORA", "VISITA"].indexOf(m) < 0) throw new Error("Modalidade de cobrança inválida.");
    return m;
  }
  // Clientes/API legados não perdem a modalidade fixa ao editar outros campos.
  if (anterior && modalidadeClienteV606_(anterior[10], anterior[5]) === "FIXO_MENSAL") return "FIXO_MENSAL";
  return modalidadeClienteV606_("", Object.prototype.hasOwnProperty.call(dados, "porHora") ? dados.porHora : anterior && anterior[5]);
}

function validarTermoFixoV606_(condicoes, nome) {
  var lista = condicoes.filter(function(c) {return normalizarChave_(c.nome) === normalizarChave_(nome);});
  if (lista.length !== 1 || lista[0].periodo !== "Mensal" || normalizarChave_(lista[0].modoPagamento) !== "padrao") {
    throw new Error("Valor fixo mensal exige um termo mensal padrão de faixa única: " + nome);
  }
  var c = lista[0], partes = String(c.diaPagamento || "").split(",");
  var dias = partes.map(function(x) {return Number(x.trim());});
  if (dias.some(function(d,i) {return !/^\d{1,2}$/.test(partes[i].trim()) || !Number.isInteger(d) || d < 1 || d > 31;}) ||
      new Set(dias).size !== dias.length || !Number.isInteger(Number(c.mesDeslocamento))) {
    throw new Error("Informe dias de pagamento distintos de 1 a 31 e deslocamento mensal inteiro: " + nome);
  }
  return { cond: c, dias: dias };
}

function validarClienteFixoV606_(dados, futuro, modo) {
  if (modo !== "FIXO_MENSAL") return;
  if (!Number.isFinite(Number(dados.valorVisita)) || Number(dados.valorVisita) <= 0 ||
      (dados.novoValor && (!Number.isFinite(Number(dados.novoValor)) || Number(dados.novoValor) <= 0))) {
    throw new Error("Informe um valor mensal positivo.");
  }
  var condicoes = carregarCondicoesRapido_();
  validarTermoFixoV606_(condicoes, dados.condicaoNome);
  if (futuro.nome) validarTermoFixoV606_(condicoes, futuro.nome);
}

// Uma cobrança por competência, condicionada à existência de pelo menos uma visita.
// Primeiro evento do mês define vigência de preço/termo. O valor é dividido em centavos.
function montarPlanoFixoMensalV606_(visitas, regra, condicoes) {
  if (!visitas.length) return [];
  var meses = {};
  visitas.forEach(function(v) {
    var mes = v.iso.substring(0,7);
    if (!meses[mes]) meses[mes] = [];
    meses[mes].push(v);
  });
  return Object.keys(meses).sort().map(function(mes) {
    var lista = meses[mes].slice().sort(function(a,b) {return a.data-b.data;});
    var v = lista[0], nome = regra.condicaoAtual;
    if (regra.condicaoFutura && regra.inicioFuturo && v.iso >= regra.inicioFuturo) nome = regra.condicaoFutura;
    var t = validarTermoFixoV606_(condicoes, nome);
    var valor = regra.valorVisita;
    if (regra.novoValor && regra.inicioValor && v.iso >= regra.inicioValor) valor = regra.novoValor;
    if (!Number.isFinite(Number(valor)) || Number(valor) <= 0) throw new Error("Valor mensal inválido: " + regra.nome);
    var centavos = Math.round(Number(valor)*100), n = t.dias.length;
    var quociente = Math.floor(centavos/n), resto = centavos % n;
    var ano = v.data.getFullYear(), m = v.data.getMonth();
    var base = v.cliente+"_"+ano+"_"+m;
    return {
      periodo: v.cliente+"|"+mes, visitas: lista,
      parcelas: t.dias.map(function(d,i) {
        var mesVenc = new Date(ano,m+Number(t.cond.mesDeslocamento),1,12);
        var dia = Math.min(d, new Date(mesVenc.getFullYear(),mesVenc.getMonth()+1,0).getDate());
        var venc = ajustarFinaisDeSemanaEFeriados(new Date(mesVenc.getFullYear(),mesVenc.getMonth(),dia,12));
        return {
          venc: venc, valor: (quociente+(i<resto?1:0))/100,
          chave: "CAL|M|"+base+"|"+(i+1)+"-"+n,
          desc: "Faturamento: "+regra.nome+" - Parcela "+(i+1)+"/"+n+" (Ref. "+lista.length+" visita(s) de "+mes.substring(5)+"/"+mes.substring(0,4)+"; fixo mensal)"
        };
      })
    };
  });
}

function salvarRegra(dados) {
  garantirEstruturaV58_();
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("RegrasClientes");
  var futura = normalizarCondicaoFutura_(dados);
  var modalidade = modalidadeEnviadaV606_(dados, null);
  validarClienteFixoV606_(dados, futura, modalidade);
  var id = gerarIdNumerico_();
  var linha = [
    dados.cliente, Number(dados.valorVisita), dados.condicaoNome,
    dados.novoValor ? Number(dados.novoValor) : "",
    dados.dataVigor ? new Date(dados.dataVigor + "T12:00:00") : "",
    modalidade === "HORA" ? "SIM" : "NÃO",
    id, futura.nome, futura.inicio, "", modalidade
  ];
  sh.appendRow(linha);
  try {
    var resumo = sincronizarCalendarBackendReal(dados.cliente);
    registrarLog_("CRIAR_CLIENTE",id,dados.cliente);
    return "Cliente cadastrado. "+resumo;
  } catch (erro) {
    // Nao deixa cadastro incompleto apos falha no Calendar.
    sh.deleteRow(sh.getLastRow());
    throw new Error("Cadastro desfeito: "+erro.message);
  }
}

/** Compatibilidade: revisoes de vigencia passam pela mesma conciliacao segura. */
function recalcularProjetadosVigenciaV2027_(cliente) {
  return sincronizarCalendarBackendReal(cliente);
}

function atualizarClienteBackend(dados) {
  garantirEstruturaV58_();
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("RegrasClientes");
  var linha = encontrarLinhaPorId_(sh,dados.id,7);
  if (linha <= 1) throw new Error("Cliente nao encontrado.");
  var anterior = sh.getRange(linha,1,1,11).getValues()[0];
  var enviouFuturo = Object.prototype.hasOwnProperty.call(dados,"condicaoFutura") ||
                     Object.prototype.hasOwnProperty.call(dados,"inicioCondicaoFutura");
  var futuro = enviouFuturo ? normalizarCondicaoFutura_(dados) :
    {nome:String(anterior[7]||""),inicio:anterior[8]?isoData_(anterior[8]):""};
  var modalidade = modalidadeEnviadaV606_(dados, anterior);
  validarClienteFixoV606_(dados, futuro, modalidade);
  var novo = [
    dados.cliente,Number(dados.valorVisita),dados.condicaoNome,
    dados.novoValor?Number(dados.novoValor):"",
    dados.dataVigor?new Date(dados.dataVigor+"T12:00:00"):"",
    modalidade === "HORA" ? "SIM" : "NÃO",
    anterior[6],futuro.nome,futuro.inicio,anterior[9],modalidade
  ];
  sh.getRange(linha,1,1,11).setValues([novo]);
  try {
    var resumo = sincronizarCalendarBackendReal(dados.cliente,String(anterior[0]||""));
    registrarLog_("ATUALIZAR_CLIENTE",dados.id,dados.cliente+"; "+resumo);
    return "Cliente atualizado. "+resumo;
  } catch (erro) {
    sh.getRange(linha,1,1,11).setValues([anterior]);
    registrarLog_("ERRO_ATUALIZAR_CLIENTE",dados.id,"Alteracao de cadastro revertida: "+erro.message);
    throw new Error("Alteracao desfeita; dados anteriores preservados. "+erro.message);
  }
}


function salvarCategoria(dados) {
  garantirEstruturaV58_();
  var id = gerarIdNumerico_();
  SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Categorias").appendRow([dados.nome, id]);
  registrarLog_("CRIAR_CATEGORIA", id, dados.nome);
  return "Categoria salva!";
}

function salvarLancamentoManual(dados) {
  garantirEstruturaV58_();
  var dataIso = String(dados.data || "");
  var dataAjustada = new Date(dataIso + "T12:00:00");
  var id = gerarIdNumerico_();
  var chave = "MAN|" + id;
  var status = statusInicialLancamentoManual_(dataIso);
  SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Lancamentos").appendRow([dataAjustada, dados.descricao, Number(dados.valor), dados.tipo, dados.categoria, status, "", id, "MANUAL", chave, "", ""]);
  registrarLog_("CRIAR_LANCAMENTO", id, dados.descricao + "; status=" + status);
  return status === "Consolidado" ? "Lançamento realizado e consolidado!" : "Lançamento futuro salvo como Projetado!";
}

function atualizarLancamentoBackend(dados) {
  garantirEstruturaV58_();
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Lancamentos");
  var linha = encontrarLinhaPorId_(sheet, dados.id, COL_LANC_ID);
  if (linha > 1) {
    var dataAjustada = new Date(dados.data + "T12:00:00");
    sheet.getRange(linha, 1, 1, 5).setValues([[dataAjustada, dados.descricao, Number(dados.valor), dados.tipo, dados.categoria]]);
    var origem = String(sheet.getRange(linha, COL_LANC_ORIGEM).getValue() || "");
    if (origem === "CALENDAR") sheet.getRange(linha, COL_LANC_OVERRIDE).setValue("TOTAL");
    registrarLog_("ATUALIZAR_LANCAMENTO", dados.id, dados.descricao);
    return "Atualizado!";
  }
  throw new Error("Lançamento não encontrado.");
}

function excluirLinha(aba, id) {
  garantirEstruturaV58_();
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(aba);
  if (!sheet) throw new Error("Aba não encontrada: " + aba);
  var colId = colunaIdPorAba_(aba);
  var linha = colId ? encontrarLinhaPorId_(sheet, id, colId) : Number(id);
  if (linha > 1) {
    if (aba === "CondicoesPagamento") {
      var nomeTermo = normalizarChave_(sheet.getRange(linha,1).getValue());
      var regrasVinculadas = carregarRegrasClientesRapido_().filter(function(r) {
        return normalizarChave_(r.condicaoNome)===nomeTermo || normalizarChave_(r.condicaoFutura)===nomeTermo;
      });
      if (regrasVinculadas.length) {
        throw new Error("Condicao em uso por cliente. Altere primeiro as vinculacoes para nao afetar vencimentos.");
      }
    }
    sheet.deleteRow(linha);
    registrarLog_("EXCLUIR_" + aba.toUpperCase(), id, "Registro excluído");
    return "Removido!";
  }
  throw new Error("Registro não encontrado.");
}

function salvarContasRecorrentesMaster(dados) {
  garantirEstruturaV58_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheetConfig = ss.getSheetByName("RecorrenciasConfig");
  var idSerie = "serie_" + new Date().getTime() + "_" + Math.floor(Math.random() * 1000);
  var dtInicio = new Date(dados.dataInicio + "T12:00:00");
  var tipoTermino = String(dados.tipoTermino || "nunca");
  var valorTerminoNormalizado = normalizarValorTerminoRecorrencia_(tipoTermino, dados.valorTermino);
  var valorTerminoPlanilha = valorTerminoNormalizado;
  if (tipoTermino === "data" && valorTerminoNormalizado) valorTerminoPlanilha = new Date(valorTerminoNormalizado + "T12:00:00");
  sheetConfig.appendRow([idSerie, dados.descricao, Number(dados.valor), dados.tipo, dados.categoria, dados.frequencia, Number(dados.diaAlvo), dtInicio, tipoTermino, valorTerminoPlanilha]);
  gerarParcelasRecorrencia_(idSerie, "");
  registrarLog_("CRIAR_RECORRENCIA", idSerie, dados.descricao);
  return "Conta recorrente configurada com sucesso!";
}

function obterRecorrenciaConfigPorId_(idSerie) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("RecorrenciasConfig");
  if (!sh || sh.getLastRow() <= 1) return null;
  var dados = sh.getRange(2, 1, sh.getLastRow() - 1, 10).getValues();
  for (var i = 0; i < dados.length; i++) {
    if (String(dados[i][0]) === String(idSerie)) {
      return {
        linha: i + 2, idSerie: String(dados[i][0]), descricao: dados[i][1], valor: Number(dados[i][2]), tipo: dados[i][3], categoria: dados[i][4],
        frequencia: String(dados[i][5] || "Mensal"), diaAlvo: Number(dados[i][6]), dataInicio: isoData_(dados[i][7]),
        tipoTermino: dados[i][8] ? String(dados[i][8]) : "nunca",
        valorTermino: normalizarValorTerminoRecorrencia_(dados[i][8] ? String(dados[i][8]) : "nunca", dados[i][9])
      };
    }
  }
  return null;
}

function diasNoMes_(ano, mesZero) { return new Date(ano, mesZero + 1, 0).getDate(); }

function montarOcorrenciasRecorrencia_(rec) {
  var inicio = new Date(rec.dataInicio + "T12:00:00");
  var hoje = new Date(); hoje.setHours(0,0,0,0);
  var horizontePadrao = new Date(hoje.getTime()); horizontePadrao.setDate(horizontePadrao.getDate() + 180);
  var terminoData = null;
  if (rec.tipoTermino === "data" && rec.valorTermino) {
    var terminoIso = normalizarValorTerminoRecorrencia_("data", rec.valorTermino);
    terminoData = new Date(terminoIso + "T23:59:59");
    if (isNaN(terminoData.getTime())) throw new Error("Data de término inválida na recorrência " + rec.idSerie + ": " + rec.valorTermino);
  }
  var maxOcorr = rec.tipoTermino === "ocorrencias" ? Math.max(0, Number(rec.valorTermino) || 0) : 0;
  var out = [];
  var contador = 0;
  var seguranca = 0;

  if (rec.frequencia === "Semanal") {
    var alvo = Number(rec.diaAlvo) % 7; // 1=Seg ... 7=Dom -> 0=Dom
    var cursor = new Date(inicio.getTime());
    var diff = (alvo - cursor.getDay() + 7) % 7;
    cursor.setDate(cursor.getDate() + diff);
    while (seguranca++ < 600) {
      var base = new Date(cursor.getTime());
      if (base.getTime() >= inicio.getTime()) contador++;
      if (maxOcorr && contador > maxOcorr) break;
      if (terminoData && base.getTime() > terminoData.getTime()) break;
      if (!terminoData && !maxOcorr && base.getTime() > horizontePadrao.getTime()) break;
      if (base.getTime() >= inicio.getTime()) {
        var ajustada = ajustarFinaisDeSemanaEFeriados(new Date(base.getTime()));
        var baseIso = isoData_(base);
        out.push({ data: ajustada, dataIso: isoData_(ajustada), dataBaseIso: baseIso, chave: "REC|" + rec.idSerie + "|W|" + baseIso, numero: contador });
      }
      cursor.setDate(cursor.getDate() + 7);
    }
  } else {
    var cursorMes = new Date(inicio.getFullYear(), inicio.getMonth(), 1, 12, 0, 0);
    while (seguranca++ < 600) {
      var ano = cursorMes.getFullYear(), mes = cursorMes.getMonth();
      var dia = Math.min(Math.max(1, Number(rec.diaAlvo) || 1), diasNoMes_(ano, mes));
      var baseM = new Date(ano, mes, dia, 12, 0, 0);
      if (baseM.getTime() >= inicio.getTime()) contador++;
      if (maxOcorr && contador > maxOcorr) break;
      if (terminoData && baseM.getTime() > terminoData.getTime()) break;
      if (!terminoData && !maxOcorr && baseM.getTime() > horizontePadrao.getTime()) break;
      if (baseM.getTime() >= inicio.getTime()) {
        var ajustadaM = ajustarFinaisDeSemanaEFeriados(new Date(baseM.getTime()));
        var periodo = ano + "-" + String(mes + 1).padStart(2, "0");
        out.push({ data: ajustadaM, dataIso: isoData_(ajustadaM), dataBaseIso: isoData_(baseM), chave: "REC|" + rec.idSerie + "|M|" + periodo, numero: contador });
      }
      cursorMes.setMonth(cursorMes.getMonth() + 1);
    }
  }
  return out;
}

function obterExcecoesRecorrencia_(idSerie) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("RecorrenciasExcecoes");
  var mapa = {};
  if (!sh || sh.getLastRow() <= 1) return mapa;
  var dados = sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues();
  for (var i = 0; i < dados.length; i++) {
    if (String(dados[i][0]) === String(idSerie)) {
      mapa[String(dados[i][1])] = true;
      if (dados[i][2]) mapa["DATE|" + isoData_(dados[i][2])] = true;
    }
  }
  return mapa;
}

function reconciliarParcelasRecorrencia_(idSerie) {
  var rec = obterRecorrenciaConfigPorId_(idSerie);
  if (!rec) return 0;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName("Lancamentos");
  if (!sh || sh.getLastRow() <= 1) return 0;

  var validas = {};
  montarOcorrenciasRecorrencia_(rec).forEach(function(o) { validas[o.chave] = true; });
  var hojeIso = hojeIso_();
  var dados = sh.getDataRange().getValues();
  var vistos = {};
  var finais = [dados[0].slice(0, 18)];
  var removidos = 0;

  for (var i = 1; i < dados.length; i++) {
    var row = dados[i].slice(0, 18);
    while (row.length < 18) row.push("");
    if (String(row[6] || "") !== String(idSerie)) { finais.push(row); continue; }

    var origem = String(row[8] || "");
    var dataIso = row[0] ? isoData_(row[0]) : "";
    var statusRow = String(row[5] || "").toLowerCase().trim();
    if ((origem && origem !== "RECORRENCIA") || !dataIso || dataIso < hojeIso || String(row[11] || "").trim() || statusRow === "consolidado" || statusRow === "em aberto") {
      finais.push(row); continue;
    }

    var chave = String(row[9] || "").trim();
    if (!chave) {
      var baseIso = row[10] ? isoData_(row[10]) : dataIso;
      chave = chaveRecorrenciaPorData_(idSerie, baseIso, rec.frequencia);
      row[8] = "RECORRENCIA";
      row[9] = chave;
      row[10] = baseIso;
    }

    if (!validas[chave] || vistos[chave]) { removidos++; continue; }
    vistos[chave] = true;
    finais.push(row);
  }

  if (removidos) {
    var limpar = Math.max(sh.getLastRow(), finais.length);
    sh.getRange(1, 1, limpar, 18).clearContent();
    sh.getRange(1, 1, finais.length, 18).setValues(finais);
    registrarLog_("RECONCILIAR_RECORRENCIA", idSerie, removidos + " parcela(s) futura(s) inválida(s)/duplicada(s) removida(s)");
  }
  return removidos;
}

function gerarParcelasRecorrencia_(idSerie, dataMinimaIso) {
  garantirEstruturaV58_();
  var rec = obterRecorrenciaConfigPorId_(idSerie);
  if (!rec) return 0;
  reconciliarParcelasRecorrencia_(idSerie);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName("Lancamentos");
  var dados = sh.getDataRange().getValues();
  var existentesChave = {};
  var existentesData = {};
  for (var i = 1; i < dados.length; i++) {
    if (String(dados[i][6] || "") !== String(idSerie)) continue;
    var chave = String(dados[i][9] || "");
    var dataIso = dados[i][0] ? isoData_(dados[i][0]) : "";
    if (chave) existentesChave[chave] = i + 1;
    if (dataIso) existentesData[dataIso] = i + 1;
  }
  var excecoes = obterExcecoesRecorrencia_(idSerie);
  var ocorrencias = montarOcorrenciasRecorrencia_(rec);
  var hoje = new Date(); hoje.setHours(0,0,0,0);
  var minDate = dataMinimaIso ? new Date(dataMinimaIso + "T00:00:00") : hoje;
  var inserir = [];
  var status = "Projetado";

  ocorrencias.forEach(function(o) {
    var d0 = new Date(o.data.getFullYear(), o.data.getMonth(), o.data.getDate());
    if (d0.getTime() < hoje.getTime() || d0.getTime() < minDate.getTime()) return;
    if (excecoes[o.chave] || excecoes["DATE|" + o.dataIso]) return;
    if (existentesChave[o.chave]) return;
    if (existentesData[o.dataIso]) {
      var linhaLegada = existentesData[o.dataIso];
      if (!sh.getRange(linhaLegada, COL_LANC_CHAVE).getValue()) sh.getRange(linhaLegada, COL_LANC_CHAVE).setValue(o.chave);
      sh.getRange(linhaLegada, COL_LANC_ORIGEM).setValue("RECORRENCIA");
      sh.getRange(linhaLegada, COL_LANC_DATA_CALCULADA).setValue(o.dataBaseIso);
      return;
    }
    var id = gerarIdNumerico_();
    inserir.push([o.data, rec.descricao, rec.valor, rec.tipo, rec.categoria, status, rec.idSerie, id, "RECORRENCIA", o.chave, o.dataBaseIso, "", "", "", "", "", "", ""]);
    existentesChave[o.chave] = true;
    existentesData[o.dataIso] = true;
  });

  if (inserir.length) sh.getRange(sh.getLastRow() + 1, 1, inserir.length, 18).setValues(inserir);
  return inserir.length;
}

function gerarParcelasRecorrentesGerais() {
  garantirEstruturaV58_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var shCfg = ss.getSheetByName("RecorrenciasConfig");
  var shLanc = ss.getSheetByName("Lancamentos");
  if (!shCfg || shCfg.getLastRow() <= 1) return 0;

  var cfgRows = shCfg.getRange(2, 1, shCfg.getLastRow() - 1, 10).getValues();
  var configs = {};
  var ordemIds = [];
  cfgRows.forEach(function(r) {
    if (!r[0]) return;
    var id = String(r[0]);
    configs[id] = {
      idSerie: id, descricao: r[1], valor: Number(r[2]), tipo: r[3], categoria: r[4], frequencia: String(r[5] || "Mensal"),
      diaAlvo: Number(r[6]), dataInicio: isoData_(r[7]), tipoTermino: r[8] ? String(r[8]) : "nunca",
      valorTermino: normalizarValorTerminoRecorrencia_(r[8] ? String(r[8]) : "nunca", r[9])
    };
    ordemIds.push(id);
  });

  var excecoesPorSerie = {};
  var shExc = ss.getSheetByName("RecorrenciasExcecoes");
  if (shExc && shExc.getLastRow() > 1) {
    shExc.getRange(2, 1, shExc.getLastRow() - 1, 5).getValues().forEach(function(r) {
      var id = String(r[0] || "");
      if (!id) return;
      if (!excecoesPorSerie[id]) excecoesPorSerie[id] = {};
      if (r[1]) excecoesPorSerie[id][String(r[1])] = true;
      if (r[2]) excecoesPorSerie[id]["DATE|" + isoData_(r[2])] = true;
    });
  }

  var ocorrenciasPorSerie = {};
  var validasPorSerie = {};
  ordemIds.forEach(function(id) {
    var ocorr = montarOcorrenciasRecorrencia_(configs[id]);
    ocorrenciasPorSerie[id] = ocorr;
    var mapa = {};
    ocorr.forEach(function(o) { mapa[o.chave] = true; });
    validasPorSerie[id] = mapa;
  });

  var dados = shLanc.getDataRange().getValues();
  var finais = [dados[0].slice(0, 18)];
  var existentes = {};
  var hojeIso = hojeIso_();
  var removidos = 0;

  for (var i = 1; i < dados.length; i++) {
    var row = dados[i].slice(0, 18);
    while (row.length < 18) row.push("");
    var recId = String(row[6] || "");
    var cfg = configs[recId];
    if (!cfg) { finais.push(row); continue; }

    var dataIso = row[0] ? isoData_(row[0]) : "";
    var chave = String(row[9] || "").trim();
    if (!chave && dataIso) {
      var baseIso = row[10] ? isoData_(row[10]) : dataIso;
      chave = chaveRecorrenciaPorData_(recId, baseIso, cfg.frequencia);
      row[8] = "RECORRENCIA";
      row[9] = chave;
      row[10] = baseIso;
    }

    if (!existentes[recId]) existentes[recId] = {};
    var override = String(row[11] || "").trim();
    var statusAtual = String(row[5] || "").toLowerCase().trim();
    var confirmado = statusAtual === "consolidado" || statusAtual === "em aberto";
    var deveValidar = dataIso && dataIso >= hojeIso && !override && !confirmado;
    if (deveValidar && (!validasPorSerie[recId][chave] || existentes[recId][chave])) {
      removidos++;
      continue;
    }
    if (chave) existentes[recId][chave] = true;
    finais.push(row);
  }

  var inserir = [];
  ordemIds.forEach(function(id) {
    var cfg = configs[id];
    var exc = excecoesPorSerie[id] || {};
    if (!existentes[id]) existentes[id] = {};
    (ocorrenciasPorSerie[id] || []).forEach(function(o) {
      if (o.dataIso < hojeIso) return;
      if (exc[o.chave] || exc["DATE|" + o.dataIso] || existentes[id][o.chave]) return;
      var novoId = gerarIdNumerico_();
      inserir.push([o.data, cfg.descricao, cfg.valor, cfg.tipo, cfg.categoria, "Projetado", cfg.idSerie, novoId, "RECORRENCIA", o.chave, o.dataBaseIso, "", "", "", "", "", "", ""]);
      existentes[id][o.chave] = true;
    });
  });

  if (removidos) {
    inserir.forEach(function(r) { finais.push(r); });
    var limpar = Math.max(shLanc.getLastRow(), finais.length);
    shLanc.getRange(1, 1, limpar, 18).clearContent();
    shLanc.getRange(1, 1, finais.length, 18).setValues(finais);
  } else if (inserir.length) {
    shLanc.getRange(shLanc.getLastRow() + 1, 1, inserir.length, 18).setValues(inserir);
  }

  if (removidos) registrarLog_("RECONCILIAR_RECORRENCIAS", "GERAL", removidos + " inválida(s)/duplicada(s) removida(s)");
  return inserir.length;
}

function excluirLancamentoAvancado(idLancamento, modo, recorrenciaId, dataCorte) {
  garantirEstruturaV58_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName("Lancamentos");

  if (modo === "unico") {
    var linha = encontrarLinhaPorId_(sh, idLancamento, COL_LANC_ID);
    if (linha <= 1) throw new Error("Lançamento não encontrado.");
    var row = sh.getRange(linha, 1, 1, 12).getValues()[0];
    var recId = String(row[6] || "");
    var chave = String(row[9] || "");
    if (recId && chave) ss.getSheetByName("RecorrenciasExcecoes").appendRow([recId, chave, isoData_(row[0]), "Exclusão individual", new Date()]);
    sh.deleteRow(linha);
    registrarLog_("EXCLUIR_PARCELA", idLancamento, recId || "Lançamento normal");
    return "Parcela removida!";
  }

  if (modo === "posteriores") {
    var recIdFinal = String(recorrenciaId || "").trim();
    var corte = dataCorte ? isoData_(dataCorte) : "";
    var linhaAlvo = encontrarLinhaPorId_(sh, idLancamento, COL_LANC_ID);
    if (linhaAlvo > 1) {
      var alvo = sh.getRange(linhaAlvo, 1, 1, 12).getValues()[0];
      if (!recIdFinal) recIdFinal = String(alvo[6] || "").trim();
      if (!corte) corte = isoData_(alvo[0]);
    }
    if (!recIdFinal) throw new Error("Não foi possível identificar a recorrência a cancelar.");
    if (!corte || !/^\d{4}-\d{2}-\d{2}$/.test(corte)) corte = "2000-01-01";

    var dados = sh.getDataRange().getValues();
    var finais = [dados[0].slice(0, 18)];
    var removidos = 0;
    for (var i = 1; i < dados.length; i++) {
      var rowL = dados[i].slice(0, 18);
      var checkId = String(rowL[6] || "").trim();
      var dataLinha = rowL[0] ? isoData_(rowL[0]) : "";
      if (checkId === recIdFinal && dataLinha && dataLinha >= corte) { removidos++; continue; }
      finais.push(rowL);
    }
    if (removidos) {
      var limpar = Math.max(sh.getLastRow(), finais.length);
      sh.getRange(1, 1, limpar, 18).clearContent();
      sh.getRange(1, 1, finais.length, 18).setValues(finais);
    }

    var config = ss.getSheetByName("RecorrenciasConfig");
    var linhaCfg = encontrarLinhaPorId_(config, recIdFinal, 1);
    if (linhaCfg > 1) config.deleteRow(linhaCfg);

    var exc = ss.getSheetByName("RecorrenciasExcecoes");
    if (exc && exc.getLastRow() > 1) {
      var dExc = exc.getDataRange().getValues();
      var fExc = [dExc[0]];
      var remExc = 0;
      for (var e = 1; e < dExc.length; e++) {
        if (String(dExc[e][0] || "").trim() === recIdFinal) { remExc++; continue; }
        fExc.push(dExc[e]);
      }
      if (remExc) {
        exc.getRange(1, 1, exc.getLastRow(), 5).clearContent();
        exc.getRange(1, 1, fExc.length, 5).setValues(fExc);
      }
    }

    registrarLog_("CANCELAR_RECORRENCIA", recIdFinal, "Corte=" + corte + "; removidas=" + removidos);
    return removidos ? ("Recorrência futura cancelada! " + removidos + " parcela(s) removida(s).") : ("Recorrência cancelada. Nenhuma parcela futura encontrada a partir de " + corte + ".");
  }
  throw new Error("Modo de exclusão inválido.");
}

function limparExcecoesFuturasRecorrencia_(idSerie, dataCorte) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("RecorrenciasExcecoes");
  if (!sh || sh.getLastRow() <= 1) return;
  var dados = sh.getDataRange().getValues();
  var finais = [dados[0]];
  var removidos = 0;
  for (var i = 1; i < dados.length; i++) {
    var mesmaSerie = String(dados[i][0]) === String(idSerie);
    var dataExc = dados[i][2] ? isoData_(dados[i][2]) : "";
    if (mesmaSerie && dataExc && dataExc >= dataCorte) { removidos++; continue; }
    finais.push(dados[i]);
  }
  if (removidos) {
    sh.getRange(1, 1, sh.getLastRow(), 5).clearContent();
    sh.getRange(1, 1, finais.length, 5).setValues(finais);
  }
}

function atualizarLancamentoAvancado(dados, tipoEdicao) {
  garantirEstruturaV58_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName("Lancamentos");
  var recId = String(dados.recorrenciaId || "").trim();
  var linhaAlvo = encontrarLinhaPorId_(sh, dados.id, COL_LANC_ID);
  if (linhaAlvo <= 1) throw new Error("Lançamento não encontrado.");
  var dataNova = new Date(dados.data + "T12:00:00");

  if (tipoEdicao === "unico") {
    sh.getRange(linhaAlvo, 1, 1, 5).setValues([[dataNova, dados.descricao, Number(dados.valor), dados.tipo, dados.categoria]]);
    sh.getRange(linhaAlvo, COL_LANC_OVERRIDE).setValue("TOTAL");
    registrarLog_("ATUALIZAR_PARCELA", dados.id, dados.descricao);
    return "Parcela atualizada com sucesso!";
  }

  if (tipoEdicao === "posteriores" && recId) {
    var cfg = obterRecorrenciaConfigPorId_(recId);
    if (!cfg) throw new Error("Configuração da recorrência não encontrada.");
    var shCfg = ss.getSheetByName("RecorrenciasConfig");
    var diaAlvoNovo = cfg.diaAlvo;
    if (dados.data && dados.dataOriginalCorte && dados.data !== dados.dataOriginalCorte) {
      if (cfg.frequencia === "Semanal") {
        var jsDay = dataNova.getDay();
        diaAlvoNovo = jsDay === 0 ? 7 : jsDay;
      } else diaAlvoNovo = dataNova.getDate();
    }
    shCfg.getRange(cfg.linha, 2, 1, 6).setValues([[dados.descricao, Number(dados.valor), dados.tipo, dados.categoria, cfg.frequencia, Number(diaAlvoNovo)]]);

    var corteOriginal = dados.dataOriginalCorte || dados.data;
    var dadosLanc = sh.getDataRange().getValues();
    var finaisLanc = [dadosLanc[0].slice(0, 18)];
    var removidos = 0;
    for (var i = 1; i < dadosLanc.length; i++) {
      var rowLanc = dadosLanc[i].slice(0, 18);
      var mesmoRec = String(rowLanc[6] || "") === recId;
      var idRow = String(rowLanc[7] || "");
      var dataRow = rowLanc[0] ? isoData_(rowLanc[0]) : "";
      if (mesmoRec && (idRow === String(dados.id) || dataRow >= corteOriginal)) { removidos++; continue; }
      finaisLanc.push(rowLanc);
    }
    if (removidos) {
      var limparLanc = Math.max(sh.getLastRow(), finaisLanc.length);
      sh.getRange(1, 1, limparLanc, 18).clearContent();
      sh.getRange(1, 1, finaisLanc.length, 18).setValues(finaisLanc);
    }
    var minGeracao = dados.data < corteOriginal ? dados.data : corteOriginal;
    limparExcecoesFuturasRecorrencia_(recId, minGeracao);
    var criados = gerarParcelasRecorrencia_(recId, minGeracao);
    registrarLog_("ATUALIZAR_RECORRENCIA", recId, "Removidos=" + removidos + "; recriados=" + criados);
    return "Série atualizada com sucesso! " + criados + " parcela(s) futura(s) recalculada(s).";
  }
  throw new Error("Tipo de edição inválido.");
}

// 🔒 V5.8: sincronização preserva ajustes manuais, Em Aberto e títulos vencidos.
function sincronizarCalendarBackend() {
  // V5.12.3: agenda e recorrências são independentes.
  // A sincronização da agenda NÃO recria, remove ou recalcula recorrências.
  var resumo = sincronizarCalendarBackendReal();
  var final = resumo + " | Recorrências preservadas";
  registrarLog_("SINCRONIZAR_CALENDAR", "CALENDAR", final);
  return final;
}



/** V6.0.5: Calendar é a fonte das visitas; o reconciliador existente continua
 * sendo o único responsável pelas alterações financeiras e pelo backup. */
function statusCalendarAutomaticoV605_() {
  var p = PropertiesService.getScriptProperties();
  return {
    ultimaSync: p.getProperty("CAL605_ULTIMA_SYNC") || "",
    erro: p.getProperty("CAL605_ERRO") || "",
    gatilhosAtivos: p.getProperty("CAL605_GATILHOS_OK") === "SIM",
    erroGatilhos: p.getProperty("CAL605_ERRO_GATILHOS") || ""
  };
}

function instalarGatilhosCalendarV605_(calendar, props) {
  // Revalida diariamente, sem recriar gatilhos já instalados nem tocar no Pluggy.
  var hoje = isoData_(new Date());
  if (props.getProperty("CAL605_GATILHOS_DIA") === hoje) return;
  props.setProperty("CAL605_GATILHOS_DIA", hoje);
  try {
    var handler = "sincronizarCalendarAutomaticamenteV605";
    var ts = ScriptApp.getProjectTriggers().filter(function(t) {
      return t.getHandlerFunction() === handler;
    });
    if (!ts.some(function(t) { return t.getEventType() === ScriptApp.EventType.ON_EVENT_UPDATED; })) {
      ScriptApp.newTrigger(handler).forUserCalendar(calendar.getId()).onEventUpdated().create();
    }
    if (!ts.some(function(t) { return t.getEventType() === ScriptApp.EventType.CLOCK; })) {
      ScriptApp.newTrigger(handler).timeBased().everyMinutes(15).create();
    }
    props.setProperty("CAL605_GATILHOS_OK", "SIM");
    props.deleteProperty("CAL605_ERRO_GATILHOS");
  } catch (err) {
    props.setProperty("CAL605_GATILHOS_OK", "NAO");
    props.setProperty("CAL605_ERRO_GATILHOS", String(err));
    registrarLog_("CALENDAR_GATILHOS_ERRO", "CALENDAR", String(err));
  }
}

function sincronizarCalendarAutomaticamenteV605() {
  verificarCalendarAutomaticoV605_(true);
}

function verificarCalendarAutomaticoV605_(forcar) {
  var props = PropertiesService.getScriptProperties();
  var agora = Date.now();
  // Requisições da interface não consultam a agenda mais de uma vez a cada 15s.
  // O evento do Google e o gatilho de contingência ignoram esse intervalo.
  if (!forcar && agora - Number(props.getProperty("CAL605_ULTIMA_CHECAGEM") || 0) < 15000) return;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return; // próxima leitura/gatilho tenta novamente
  var anterior = BLOQUEIO_CALENDAR_EXTERNAMENTE_;
  BLOQUEIO_CALENDAR_EXTERNAMENTE_ = true;
  try {
    if (!forcar && Date.now() - Number(props.getProperty("CAL605_ULTIMA_CHECAGEM") || 0) < 15000) return;
    props.setProperty("CAL605_ULTIMA_CHECAGEM", String(Date.now()));
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) {
      var id = props.getProperty("CAL605_PLANILHA");
      if (!id) throw new Error("Planilha do fluxo não identificada.");
      ss = SpreadsheetApp.openById(id);
      SpreadsheetApp.setActiveSpreadsheet(ss);
    }
    props.setProperty("CAL605_PLANILHA", ss.getId());
    var calendar = CalendarApp.getDefaultCalendar();
    instalarGatilhosCalendarV605_(calendar, props);
    var hoje = new Date(); hoje.setHours(0,0,0,0);
    var inicio = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
    var fim = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 210);
    var eventos = calendar.getEvents(inicio, fim);
    if (!eventos) throw new Error("Falha ao ler o Google Calendar.");
    // Só dados usados pelo motor de visitas entram na assinatura.
    // A ordenação torna a assinatura independente da ordem retornada pelo Google.
    var assinatura = eventos.map(function(ev) {
      return JSON.stringify([normalizarChave_(ev.getTitle()), ev.getStartTime().getTime(), ev.getEndTime().getTime()]);
    }).sort();
    var hash = Utilities.base64EncodeWebSafe(Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256, JSON.stringify([isoData_(inicio), assinatura])));
    if (hash === props.getProperty("CAL605_HASH") && !props.getProperty("CAL605_ERRO")) return;
    sincronizarCalendarBackendReal(null, null, eventos);
    // Só confirma a assinatura após a reconciliação terminar com sucesso.
    props.setProperty("CAL605_HASH", hash);
    props.setProperty("CAL605_ULTIMA_SYNC", new Date().toISOString());
    props.deleteProperty("CAL605_ERRO");
  } catch (err) {
    var msg = String(err);
    if (props.getProperty("CAL605_ERRO") !== msg) {
      registrarLog_("CALENDAR_AUTO_ERRO", "CALENDAR", msg);
    }
    props.setProperty("CAL605_ERRO", msg);
  } finally {
    BLOQUEIO_CALENDAR_EXTERNAMENTE_ = anterior;
    lock.releaseLock();
  }
}

function carregarRegrasClientesRapido_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("RegrasClientes");
  var out = [];
  if (!sh || sh.getLastRow() <= 1) return out;
  var dados = sh.getRange(2, 1, sh.getLastRow() - 1, 11).getValues();
  dados.forEach(function(r) {
    if (!r[0]) return;
    out.push({
      cliente: r[0], valorVisita: Number(r[1]), condicaoNome: r[2], novoValor: r[3] ? Number(r[3]) : "",
      dataVigor: r[4] ? isoData_(r[4]) : "", porHora: modalidadeClienteV606_(r[10], r[5]) === "HORA",
      modalidadeCobranca: modalidadeClienteV606_(r[10], r[5]),
      condicaoFutura: String(r[7] || "").trim(), inicioCondicaoFutura: r[8] ? isoData_(r[8]) : ""
    });
  });
  return out;
}

function carregarCondicoesRapido_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("CondicoesPagamento");
  var out = [];
  if (!sh || sh.getLastRow() <= 1) return out;
  var dados = sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues();
  dados.forEach(function(r) {
    if (!r[0]) return;
    out.push({ nome: r[0], periodo: r[1], diaCorte: Number(r[2]), mesDeslocamento: Number(r[3]), diaPagamento: normalizarDiasPagamentoV607_(r[4], r[1], r[6]), modoPagamento: String(r[6] || "PADRAO").toUpperCase() });
  });
  return out;
}


/**
 * Concilia SOMENTE titulos projetados do Calendar. Titulos faturados, recebidos,
 * conciliados ou com qualquer ajuste manual sao intocaveis.
 * clienteFiltro e nomeAnterior permitem revisao pontual da regra, sem afetar outros clientes.
 */
function sincronizarCalendarBackendReal(clienteFiltro, nomeAnterior, eventosLidos) {
  garantirEstruturaV58_();
  var lock = BLOQUEIO_CALENDAR_EXTERNAMENTE_ ? null : LockService.getScriptLock();
  if (lock && !lock.tryLock(25000)) throw new Error("Outra sincronizacao esta em andamento. Tente novamente.");
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName("Lancamentos");
    var regras = carregarRegrasClientesRapido_();
    var condicoes = carregarCondicoesRapido_();
    var filtro = normalizarChave_(clienteFiltro || "");
    var nomeAnteriorKey = normalizarChave_(nomeAnterior || "");
    var hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    var hojeIsoStr = isoData_(hoje);
    var inicio = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
    var fim = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 210);
    var regrasPorNome = {}, aliases = {}, visitados = {}, visitasPorCliente = {};
    regras.forEach(function(r) {
      var key = normalizarChave_(r.cliente);
      if (filtro && key !== filtro) return;
      if (regrasPorNome[key]) throw new Error("Cliente duplicado no cadastro: " + r.cliente);
      regrasPorNome[key] = {
        nome: r.cliente, valorVisita: r.valorVisita, condicaoAtual: r.condicaoNome,
        condicaoFutura: r.condicaoFutura || "", inicioFuturo: r.inicioCondicaoFutura || "",
        novoValor: r.novoValor, inicioValor: r.dataVigor || "", porHora: r.porHora, modalidadeCobranca: r.modalidadeCobranca
      };
      aliases[key] = key;
      visitasPorCliente[key] = [];
    });
    if (filtro && !regrasPorNome[filtro]) throw new Error("Cliente nao localizado ao sincronizar: " + clienteFiltro);
    if (filtro && nomeAnteriorKey && nomeAnteriorKey !== filtro) aliases[nomeAnteriorKey] = filtro;

    var eventos = eventosLidos || CalendarApp.getDefaultCalendar().getEvents(inicio, fim);
    if (!eventos) throw new Error("Falha ao ler o Google Calendar.");
    var aliasesOrdenados = Object.keys(aliases).sort(function(a, b) { return b.length - a.length; });
    eventos.forEach(function(ev) {
      var titulo = normalizarChave_(ev.getTitle());
      var chaveAlias = aliasesOrdenados.filter(function(k) { return titulo.indexOf(k) !== -1; })[0];
      if (!chaveAlias) return;
      var cliente = aliases[chaveAlias], c = regrasPorNome[cliente];
      var dv = new Date(ev.getStartTime()), df = new Date(ev.getEndTime());
      var iso = isoData_(dv), unica = cliente + "|" + iso;
      if (!c.porHora && visitados[unica]) return;
      if (!c.porHora) visitados[unica] = true;
      var horas = (df.getTime() - dv.getTime()) / 3600000;
      if (horas <= 0) horas = 1;
      visitasPorCliente[cliente].push({ cliente: cliente, data: dv, iso: iso, horas: c.porHora ? horas : 1 });
    });
    var visitas = [];
    Object.keys(visitasPorCliente).forEach(function(k) {
      visitasPorCliente[k].forEach(function(v) { visitas.push(v); });
    });
    var entrada = sh.getDataRange().getValues(), largura = 18;
    if (!entrada.length) throw new Error("Aba Lancamentos sem cabecalho.");
    var cabecalho = entrada[0].slice(0, largura);
    while (cabecalho.length < largura) cabecalho.push("");

    function clienteDaLinha(row) {
      var origemLinha = String(row[8] || "").trim();
      if (origemLinha && origemLinha !== "CALENDAR") return "";
      if (!origemLinha && !/^Faturamento:\s*/i.test(String(row[1] || ""))) return "";
      var d = normalizarChave_(String(row[1] || "").replace(/^Faturamento:\s*/i, ""));
      var nomes = Object.keys(aliases).sort(function(a,b) {return b.length - a.length;});
      for (var n = 0; n < nomes.length; n++) {
        var k = nomes[n];
        if (d.indexOf(k + " (") === 0 || d.indexOf(k + " -") === 0 || d === k) return aliases[k];
      }
      return "";
    }
    function periodosLinha(row, cliente, datasExatas) {
      var desc = String(row[1] || ""), encontrados = {}, out = [];
      var mensal = desc.match(/\b(?:de|do)\s+(\d{1,2})\/(\d{4})\b/i);
      if (!datasExatas && mensal && /visita/i.test(desc)) {
        var mm = String(Number(mensal[1])).padStart(2,"0");
        encontrados[cliente+"|"+mensal[2]+"-"+mm] = true;
      }
      // Extrair datas apenas da referencia da visita: "Parcela 1/2" nao e data.
      // Anteriormente 1/2 e 2/2 eram lidos como visitas de fevereiro,
      // congelando TODOS os projetados antigos quando um mes ja estava faturado.
      var inicioRef = desc.search(/\bRef\./i);
      var apenasReferencias = inicioRef >= 0 ? desc.substring(inicioRef) : "";
      var refs = apenasReferencias.match(/\b\d{1,2}\/\d{1,2}(?![\d/])/g) || [];
      refs.forEach(function(ref) {
        var p = ref.split("/"), dia = Number(p[0]), mes = Number(p[1]);
        var possibilidades = (visitasPorCliente[cliente] || []).filter(function(v) {
          return v.data.getDate() === dia && v.data.getMonth()+1 === mes;
        });
        var dataVenc = row[0] instanceof Date ? row[0] : hoje;
        var dtVenc = dataVenc.getTime();
        if (possibilidades.length) {
          possibilidades.sort(function(a,b) {
            return Math.abs(a.data.getTime()-dtVenc)-Math.abs(b.data.getTime()-dtVenc);
          });
          encontrados[cliente+"|"+(datasExatas ? possibilidades[0].iso : possibilidades[0].iso.substring(0,7))] = true;
        } else {
          // Um titulo ja faturado pode se referir a visita removida do Calendar:
          // infere o ano pela proximidade do vencimento e continua protegendo o mes.
          var anos = [dataVenc.getFullYear()-1,dataVenc.getFullYear(),dataVenc.getFullYear()+1];
          var candidatas = anos.map(function(ano) {return new Date(ano,mes-1,dia,12);})
            .filter(function(dt) {return dt.getMonth()===mes-1 && dt.getDate()===dia;});
          candidatas.sort(function(a,b) {
            return Math.abs(a.getTime()-dtVenc)-Math.abs(b.getTime()-dtVenc);
          });
          if (candidatas.length) {
            var isoRef = isoData_(candidatas[0]);
            encontrados[cliente+"|"+(datasExatas ? isoRef : isoRef.substring(0,7))] = true;
          }
        }
      });
      var antiga = String(row[9] || "").match(/^CAL\|M\|.+_(20\d{2})_(\d{1,2})(?:\||$)/);
      if (!datasExatas && antiga) encontrados[cliente+"|"+antiga[1]+"-"+String(Number(antiga[2])+1).padStart(2,"0")] = true;
      Object.keys(encontrados).forEach(function(k) { out.push(k); });
      return out;
    }
    // Ausencia total de eventos nao pode destruir previsoes por falha de calendario.
    if (visitas.length === 0) {
      var existentes = entrada.slice(1).some(function(r) {
        var cliente = clienteDaLinha(r);
        return cliente && regrasPorNome[cliente].modalidadeCobranca !== "FIXO_MENSAL" && normalizarChave_(r[5]) === "projetado" && isoData_(r[0]) >= hojeIsoStr;
      });
      if (existentes) throw new Error("Nenhuma visita encontrada para os clientes envolvidos. Lancamentos preservados; confira o Calendar.");
    }

    function selecionarCondicao(nome, dataVisita) {
      var possiveis = condicoes.filter(function(c) {
        return normalizarChave_(c.nome) === normalizarChave_(nome);
      }).sort(function(a,b) {return a.diaCorte-b.diaCorte;});
      if (!possiveis.length) throw new Error("Condicao de pagamento inexistente: " + nome);
      if (possiveis.length === 1) return possiveis[0];
      for (var i=0; i<possiveis.length; i++) {
        if (dataVisita.getDate() <= possiveis[i].diaCorte) return possiveis[i];
      }
      return possiveis[possiveis.length-1];
    }

    // Preserva os titulos confirmados. Em meses futuros, um titulo normal
    // protege somente as visitas que ele ja cobre, nao todas as visitas do mes.
    // Parcelas mensais e referencias ambiguas continuam com protecao integral.
    var planosFixos = {}, chavesFixas = {}, chavesFixasProtegidas = {};
    Object.keys(regrasPorNome).forEach(function(k) {
      if (regrasPorNome[k].modalidadeCobranca !== "FIXO_MENSAL") return;
      montarPlanoFixoMensalV606_(visitasPorCliente[k], regrasPorNome[k], condicoes).forEach(function(p) {
        planosFixos[p.periodo] = p;
        p.parcelas.forEach(function(parcela) {chavesFixas[parcela.chave] = true;});
      });
    });
    function mesFixoCompleto(periodo) {
      var mes = periodo.substring(periodo.lastIndexOf("|")+1);
      return mes >= isoData_(inicio).substring(0,7) && mes < isoData_(fim).substring(0,7);
    }
    var congelados = {}, visitasProtegidas = {}, protegidos = 0;
    entrada.slice(1).forEach(function(row) {
      var cliente = clienteDaLinha(row);
      if (!cliente) return;
      var status = normalizarChave_(row[5]), override = String(row[11]||"").trim();
      var dataAtual = isoData_(row[0]), calculada = row[10] ? isoData_(row[10]) : "";
      var editado = !!override || !!(calculada && dataAtual !== calculada);
      var bancario = !!row[15] || !!row[16] || !!row[13];
      if (status === "projetado" && !editado && !bancario) return;
      var periodos = periodosLinha(row,cliente);
      var datas = periodosLinha(row,cliente,true);
      var parcela = /^CAL\|M\|/.test(String(row[9]||"")) || /\bParcela\s+\d+\//i.test(String(row[1]||""));
      if (regrasPorNome[cliente].modalidadeCobranca === "FIXO_MENSAL") {
        var chaveProtegida = String(row[9] || "");
        if (chavesFixas[chaveProtegida]) chavesFixasProtegidas[chaveProtegida] = true;
        else periodos.forEach(function(p) {
          // Com visitas, uma cobrança legada incompatível exige preservar o mês.
          // Sem visitas em mês integralmente lido, somente o próprio título confirmado fica.
          if (planosFixos[p] || !mesFixoCompleto(p)) congelados[p] = true;
        });
        protegidos++;
        return;
      }
      var futuro = periodos.length && periodos.every(function(p) {
        return p.substring(p.indexOf("|")+1) > hojeIsoStr.substring(0,7);
      });
      if (!parcela && futuro && datas.length && !regrasPorNome[cliente].porHora) {
        datas.forEach(function(d) {visitasProtegidas[d] = true;});
      } else {
        periodos.forEach(function(p) {congelados[p] = true;});
      }
      protegidos++;
    });

    var consolidado = {}, parcelas = {}, parcelasPorMes = {};
    function adicionarConsolidado(chave, v, valor, venc, cond, porHora) {
      if (!consolidado[chave]) consolidado[chave] = {
        cliente: v.cliente, nome: regrasPorNome[v.cliente].nome,
        venc: venc, valor: 0, visitas: [], porHora: porHora
      };
      consolidado[chave].valor += valor;
      consolidado[chave].visitas.push(v);
    }
    visitas.forEach(function(v) {
      var c = regrasPorNome[v.cliente];
      if (c.modalidadeCobranca === "FIXO_MENSAL") return;
      var nome = c.condicaoAtual;
      if (c.condicaoFutura && c.inicioFuturo && v.iso >= c.inicioFuturo) nome = c.condicaoFutura;
      var cond = selecionarCondicao(nome, v.data);
      var valor = c.valorVisita;
      if (c.novoValor && c.inicioValor && v.iso >= c.inicioValor) valor = c.novoValor;
      if (c.porHora) valor *= v.horas;
      var dias = String(cond.diaPagamento || "").trim();
      // Se uma visita ja pertence a titulo protegido, nao a cobre novamente.
      if (visitasProtegidas[v.cliente+"|"+v.iso]) {
        // Na mudanca para parcelas, manter protecao do mes evita dupla cobranca.
        if (dias.indexOf(",") !== -1) congelados[v.cliente+"|"+v.iso.substring(0,7)] = true;
        return;
      }
      if (dias.indexOf(",") !== -1) {
        if (normalizarChave_(cond.modoPagamento) === "antecipado") throw new Error("Pagamento antecipado nao aceita multiplos dias: " + cond.nome);
        var numeros = dias.split(",").map(function(d) {return Number(d.trim());});
        if (numeros.some(function(d) {return !Number.isInteger(d)||d<1||d>31;})) throw new Error("Dias invalidos para " + cond.nome);
        var base = v.cliente+"_"+v.data.getFullYear()+"_"+v.data.getMonth();
        var assinatura = normalizarChave_(cond.nome)+"|"+cond.mesDeslocamento+"|"+dias+"|"+cond.modoPagamento;
        var identificador = base+"|"+assinatura;
        if (!parcelas[identificador]) {
          parcelas[identificador] = {
            base: base, assinatura: assinatura, cliente: v.cliente, nome: c.nome,
            ano: v.data.getFullYear(), mes: v.data.getMonth(),
            desloc: Number(cond.mesDeslocamento)||0, dias: numeros, visitas: [], valor: 0
          };
          parcelasPorMes[base] = (parcelasPorMes[base]||0)+1;
        }
        parcelas[identificador].valor += valor;
        parcelas[identificador].visitas.push(v);
      } else {
        var venc = rodarMotorCalculo(v.data, cond), vencIso = isoData_(venc);
        if (vencIso < hojeIsoStr && normalizarChave_(cond.modoPagamento) !== "antecipado") return;
        var chave = v.cliente+"_"+vencIso;
        if (normalizarChave_(cond.modoPagamento) === "antecipado") {
          chave += "_ADV_"+normalizarChave_(cond.nome);
        }
        adicionarConsolidado(chave, v, valor, venc, cond, c.porHora);
      }
    });

    var gerados = {}, geradosPorDescricao = {}, periodosGerados = {}, mesComPlano = {};
    function indexarDescricao(desc, chave) {
      var normal = normalizarChave_(desc.replace(/^Faturamento:\s*/i, ""));
      if (!Object.prototype.hasOwnProperty.call(geradosPorDescricao, normal)) geradosPorDescricao[normal] = chave;
      else if (geradosPorDescricao[normal] !== chave) geradosPorDescricao[normal] = null;
    }
    function adicionar(venc, desc, valor, chave, listaVisitas) {
      if (gerados[chave]) throw new Error("Chave de Calendar repetida: " + chave);
      gerados[chave] = [venc, desc, valor, "Receita", "Visitas Técnicas", "Projetado", "", "", "CALENDAR", chave, isoData_(venc), "", "", "", "", "", "", ""];
      periodosGerados[chave] = {};
      listaVisitas.forEach(function(v) {
        var periodo = v.cliente+"|"+v.iso.substring(0,7);
        periodosGerados[chave][periodo] = true;
        mesComPlano[periodo] = true;
      });
      indexarDescricao(desc, chave);
    }
    Object.keys(consolidado).forEach(function(k) {
      var fat = consolidado[k];
      fat.visitas.sort(function(a,b){return a.data-b.data;});
      var ref;
      if (fat.porHora) ref = "Ref. "+fat.visitas.map(function(v) {return v.horas+"h dia "+Utilities.formatDate(v.data,Session.getScriptTimeZone(),"dd/MM");}).join(" e ");
      else if (fat.visitas.length === 1) ref = "Ref. visita do dia "+Utilities.formatDate(fat.visitas[0].data,Session.getScriptTimeZone(),"dd/MM");
      else ref = "Ref. visitas dos dias "+fat.visitas.map(function(v) {return Utilities.formatDate(v.data,Session.getScriptTimeZone(),"dd/MM");}).join(" e ");
      adicionar(fat.venc,"Faturamento: "+fat.nome+" ("+ref+")",fat.valor,"CAL|N|"+k,fat.visitas);
    });
    Object.keys(parcelas).forEach(function(k) {
      var item = parcelas[k], total = item.dias.length;
      item.visitas.sort(function(a,b) {return a.data-b.data;});
      var ref = "Ref. "+item.visitas.length+" visita(s) de "+String(item.mes+1).padStart(2,"0")+"/"+item.ano;
      var base = parcelasPorMes[item.base] === 1 ? item.base : item.base+"|"+item.assinatura;
      for (var i=0; i<total; i++) {
        var venc = ajustarFinaisDeSemanaEFeriados(new Date(item.ano,item.mes+item.desloc,item.dias[i],12));
        if (isoData_(venc) < hojeIsoStr) continue;
        adicionar(venc,"Faturamento: "+item.nome+" - Parcela "+(i+1)+"/"+total+" ("+ref+")",item.valor/total,
          "CAL|M|"+base+"|"+(i+1)+"-"+total,item.visitas);
      }
    });

    Object.keys(planosFixos).forEach(function(periodo) {
      var plano = planosFixos[periodo];
      plano.parcelas.forEach(function(p) {
        // Parcelas já confirmadas mantêm seu ID, valor, vencimento e status.
        if (!chavesFixasProtegidas[p.chave]) adicionar(p.venc, p.desc, p.valor, p.chave, plano.visitas);
      });
    });

    var finais = [cabecalho], usados = {}, novos = 0, atualizados = 0, removidos = 0, pendentes = 0, preservados = 0;
    entrada.slice(1).forEach(function(raw) {
      var row = raw.slice(0,largura);
      while (row.length < largura) row.push("");
      if (!row[0]) {finais.push(row); return;}
      var cliente = clienteDaLinha(row);
      if (!cliente) {finais.push(row); return;}
      var periodos = periodosLinha(row,cliente);
      var status = normalizarChave_(row[5]), override = String(row[11]||"").trim();
      var dataAtual = isoData_(row[0]), calculada = row[10] ? isoData_(row[10]) : "";
      var protegido = status !== "projetado" || !!override || !!row[15] || !!row[16] || !!row[13] ||
        !!(calculada && dataAtual !== calculada);
      var congelado = periodos.some(function(p) {return !!congelados[p];});
      if (protegido || congelado) {
        finais.push(row); preservados++;
        return;
      }
      var chave = String(row[9]||"");
      if (regrasPorNome[cliente].modalidadeCobranca === "FIXO_MENSAL") {
        // Não mantém projeção sem visita no mês lido integralmente, nem duplica parcela confirmada.
        if (chavesFixasProtegidas[chave] || (periodos.length && periodos.every(function(p) {return mesFixoCompleto(p) && !planosFixos[p];}))) {
          removidos++; return;
        }
        // Uma leitura parcial do último mês não comprova ausência de visitas.
        if (periodos.some(function(p) {return !mesFixoCompleto(p) && !planosFixos[p];})) {finais.push(row); preservados++; return;}
      }
      var novo = chave && gerados[chave] ? chave : geradosPorDescricao[normalizarChave_(String(row[1]||"").replace(/^Faturamento:\s*/i,""))];
      if (novo && !usados[novo]) {
        var atualizar = gerados[novo].slice();
        atualizar[7] = row[7] || gerarIdNumerico_();
        usados[novo] = true;
        finais.push(atualizar);
        if (String(atualizar[0]) !== String(row[0]) || String(atualizar[1]) !== String(row[1]) ||
            Number(atualizar[2]) !== Number(row[2]) || String(atualizar[9]) !== String(row[9])) atualizados++;
        return;
      }
      // Nunca apaga vencimento antigo sem referencia identificavel dentro do horizonte lido.
      var intervalo = periodos.some(function(p) {return p.substring(p.indexOf("|")+1)>=""+isoData_(inicio).substring(0,7) &&
        p.substring(p.indexOf("|")+1)<=isoData_(fim).substring(0,7);});
      if (dataAtual <= hojeIsoStr && !periodos.some(function(p) {return mesComPlano[p] || planosFixos[p];})) {
        finais.push(row); pendentes++; return;
      }
      if (!periodos.length || !intervalo) {
        finais.push(row); preservados++; return;
      }
      removidos++;
    });
    Object.keys(gerados).forEach(function(chave) {
      if (usados[chave]) return;
      if (Object.keys(periodosGerados[chave]).some(function(p) {return congelados[p];})) return;
      var r = gerados[chave].slice();
      r[7] = gerarIdNumerico_();
      finais.push(r);
      novos++;
    });

    // Caso uma referencia protegida nao tenha sido mapeada ao mes por ausencia
    // de eventos, nao permite gerar uma nova cobranca para esse mesmo cliente.
    var desconhecidosProtegidos = entrada.slice(1).some(function(row) {
      var cliente = clienteDaLinha(row);
      if (!cliente) return false;
      var status = normalizarChave_(row[5]), override = String(row[11]||"");
      var venc = isoData_(row[0]);
      return venc >= isoData_(inicio) && venc <= isoData_(fim) &&
        (status !== "projetado" || override || row[15] || row[16]) &&
        periodosLinha(row,cliente).length === 0 &&
        Object.keys(periodosGerados).some(function(k) {return k.indexOf("CAL|") === 0 && gerados[k][1].toLowerCase().indexOf(cliente) !== -1;});
    });
    if (desconhecidosProtegidos) {
      throw new Error("Existe titulo confirmado sem referencia de visita identificavel. Nenhuma alteracao realizada; revise o historico.");
    }

    var mudou = finais.length !== entrada.length;
    if (!mudou) {
      for (var i=0;i<finais.length && !mudou;i++) {
        for (var j=0;j<largura;j++) {
          if (String(finais[i][j]===undefined?"":finais[i][j]) !== String(entrada[i][j]===undefined?"":entrada[i][j])) {mudou=true;break;}
        }
      }
    }
    if (mudou) {
      // Backup integral ANTES da primeira escrita. Se a gravacao falhar, tenta rollback.
      var bkp = sh.copyTo(ss);
      bkp.setName("BKP_CAL_"+Utilities.formatDate(new Date(),Session.getScriptTimeZone(),"yyyyMMdd_HHmmss")+"_"+Math.floor(Math.random()*10000));
      try {
        var nLinhas = Math.max(sh.getLastRow(),finais.length);
        sh.getRange(1,1,nLinhas,largura).clearContent();
        sh.getRange(1,1,finais.length,largura).setValues(finais);
      } catch (erro) {
        try {
          sh.getRange(1,1,Math.max(sh.getLastRow(),entrada.length),largura).clearContent();
          sh.getRange(1,1,entrada.length,largura).setValues(entrada.map(function(r) {
            var linha = r.slice(0,largura);while(linha.length<largura)linha.push("");return linha;
          }));
        } catch (falhaRollback) {}
        throw new Error("Falha na escrita. Backup: "+bkp.getName()+". Detalhe: "+erro);
      }
      // Mantem as tres ultimas copias do Calendar, sem afetar nenhum outro backup.
      try {
        var backups = ss.getSheets().filter(function(s) {return /^BKP_CAL_\d{8}_\d{6}_\d{1,4}$/.test(s.getName());})
          .sort(function(a,b) {return b.getName().localeCompare(a.getName());});
        backups.slice(3).forEach(function(s) {ss.deleteSheet(s);});
      } catch (eBkp) {}
    }
    var resultado = "Sincronizado! Novos: "+novos+" | Atualizados: "+atualizados+
      " | Projetados substituidos: "+removidos+" | Faturados/ajustados preservados: "+preservados+
      " | Vencidos pendentes: "+pendentes+" | Recorrencias intactas";
    registrarLog_("RECONCILIAR_CALENDAR_SEGURO", filtro||"TODOS",resultado);
    return resultado;
  } finally {
    if (lock) lock.releaseLock();
  }
}


function criarDataComAno(textoDiaMes, ano) {
  var partes = textoDiaMes.split('/');
  return new Date(ano, Number(partes[1]) - 1, Number(partes[0]), 12, 0, 0);
}

// Motor antecipado independente: condicoes antigas SEMPRE continuam no algoritmo legado.
function calcularVencimentoAntecipado_(dataVisita, c) {
  var visita = new Date(dataVisita.getFullYear(), dataVisita.getMonth(), dataVisita.getDate(), 12);
  var ciclos = Number(c.mesDeslocamento) || 0;
  var diaPagamento = Number(c.diaPagamento);
  var dataVencimento;

  if (c.periodo === "Semanal") {
    // Fechamento 0=domingo ... 6=sabado. Proximo dia e inicio do ciclo de servicos.
    var diaInicio = (Number(c.diaCorte) + 1) % 7;
    var diffInicio = (visita.getDay() - diaInicio + 7) % 7;
    var inicioSemana = new Date(visita.getFullYear(), visita.getMonth(), visita.getDate() - diffInicio, 12);
    var diffPagamento = (inicioSemana.getDay() - diaPagamento + 7) % 7;
    dataVencimento = new Date(inicioSemana.getFullYear(), inicioSemana.getMonth(), inicioSemana.getDate() - diffPagamento - 7 * ciclos, 12);
  } else if (c.periodo === "Mensal") {
    // O DiaCorte escolhe o dia de pagamento do termo (ex.: 01-16 => dia 05,
    // 17-31 => dia 20). A referencia e SEMPRE o mes da visita: 0 ciclos
    // = mesmo mes; ciclos adicionais deslocam para meses anteriores.
    // Nao antecipar automaticamente um mes so porque o dia de pagamento
    // e anterior ao inicio do ciclo ou ao dia da visita.
    var anoRef = visita.getFullYear();
    var mesRef = visita.getMonth() - ciclos;
    var diaSeguro = Math.min(diaPagamento, new Date(anoRef, mesRef + 1, 0).getDate());
    dataVencimento = new Date(anoRef, mesRef, diaSeguro, 12);
  } else {
    throw new Error("Ciclo antecipado nao suportado: " + c.periodo);
  }
  return ajustarFinaisDeSemanaEFeriados(dataVencimento);
}

function rodarMotorCalculo(dataVisita, c) {
  if (String(c.modoPagamento || "PADRAO").toUpperCase() === "ANTECIPADO") {
    return calcularVencimentoAntecipado_(dataVisita, c);
  }
  var data = new Date(dataVisita.getTime());
  var diaPag = Number(c.diaPagamento) || 0;

  if (c.periodo === "Semanal") { 
    var diff = diaPag - data.getDay(); if (diff <= 0) diff += 7; data.setDate(data.getDate() + diff); 
  } else if (c.periodo === "Mensal") { 
    if (diaPag === 0) return ajustarFinaisDeSemanaEFeriados(data); 
    data = new Date(data.getFullYear(), data.getMonth() + c.mesDeslocamento, diaPag); 
  } else if (c.periodo === "Antecipado") { 
    data.setDate(data.getDate() - diaPag); 
  }
  return ajustarFinaisDeSemanaEFeriados(data);
}

function obterFeriadosConfigurados_() {
  if (FERIADOS_CACHE_EXECUCAO_) return FERIADOS_CACHE_EXECUCAO_;
  var mapa = {};
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName("Feriados");
  if (sh && sh.getLastRow() > 1) {
    var dados = sh.getRange(2,1,sh.getLastRow()-1,3).getValues();
    dados.forEach(function(r){
      var ativo = String(r[2] === "" ? "SIM" : r[2]).toUpperCase();
      if (r[0] && ativo !== "NÃO" && ativo !== "NAO" && ativo !== "0") mapa[isoData_(r[0])] = true;
    });
  }
  FERIADOS_CACHE_EXECUCAO_ = mapa;
  return mapa;
}

function ajustarFinaisDeSemanaEFeriados(dataAlvo) {
  var d = new Date(dataAlvo.getTime());
  var loop = 0, feriados = obterFeriadosConfigurados_();
  var fixos = ["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"];
  while (loop < 12) {
    var ds = d.getDay();
    var fF = Utilities.formatDate(d, Session.getScriptTimeZone(), "MM-dd");
    var fM = isoData_(d);
    if (ds === 6) d.setDate(d.getDate() - 1);
    else if (ds === 0) d.setDate(d.getDate() - 2);
    else if (fixos.indexOf(fF) !== -1 || feriados[fM]) d.setDate(d.getDate() - 1);
    else break;
    loop++;
  }
  return d;
}

function atualizarDatasLoteBackend(listaAlteracoes) {
  garantirEstruturaV58_();
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Lancamentos");
  if (!sheet || sheet.getLastRow() <= 1) return "Nenhum lançamento para alterar.";

  var dados = sheet.getRange(2, 1, sheet.getLastRow() - 1, 12).getValues();
  var mapaIds = {};
  for (var i = 0; i < dados.length; i++) if (dados[i][7]) mapaIds[String(dados[i][7])] = i;

  var totalAlterado = 0, naoEncontrados = 0;
  (listaAlteracoes || []).forEach(function(alteracao) {
    var idx = mapaIds[String(alteracao.id)];
    if (idx === undefined) { naoEncontrados++; return; }
    var novaIso = String(alteracao.novaData || "");
    dados[idx][0] = new Date(novaIso + "T12:00:00");
    var origem = String(dados[idx][8] || "");
    if (origem === "CALENDAR" || origem === "RECORRENCIA") dados[idx][11] = "DATA";
    totalAlterado++;
  });

  if (totalAlterado) sheet.getRange(2, 1, dados.length, 12).setValues(dados);
  registrarLog_("EFETIVAR_SIMULACAO", totalAlterado, naoEncontrados ? (naoEncontrados + " não encontrado(s)") : "Datas preservadas contra sincronização");
  return "🔒 " + totalAlterado + " lançamento(s) alterado(s) e fixados. " + (naoEncontrados ? naoEncontrados + " não encontrado(s)." : "");
}

function enviarAlertasFaturamentoSite() {
  var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Lancamentos");
  if (!aba) return "Erro: Aba 'Lancamentos' não encontrada.";
  
  var dadosTexto = aba.getDataRange().getDisplayValues();
  var dadosRaw = aba.getDataRange().getValues();
  
  var hoje = new Date();
  hoje.setHours(0, 0, 0, 0);

  var limite15Dias = new Date(hoje.getTime());
  limite15Dias.setDate(limite15Dias.getDate() + 15);

  var clientesGatilho = {};

  for (var i = 1; i < dadosTexto.length; i++) {
    var dataTexto = String(dadosTexto[i][0]).trim();
    var desc = String(dadosTexto[i][1] || "").trim();
    var tipo = String(dadosTexto[i][3] || "").toLowerCase();
    var status = String(dadosTexto[i][5] || "").toLowerCase();

    if (!tipo.includes("receita") || status.includes("consolidado")) continue;

    var dataVenc = parseDataPersonalizada(dataTexto, dadosRaw[i][0]);
    if (!dataVenc) continue;

    dataVenc.setHours(0, 0, 0, 0);

    if (dataVenc.getTime() >= hoje.getTime() && dataVenc.getTime() <= limite15Dias.getTime()) {
      var cliente = extrairCliente(desc);
      var chaveMesAno = dataVenc.getMonth() + "_" + dataVenc.getFullYear();

      if (!clientesGatilho[cliente]) {
        clientesGatilho[cliente] = [];
      }
      if (clientesGatilho[cliente].indexOf(chaveMesAno) === -1) {
        clientesGatilho[cliente].push(chaveMesAno);
      }
    }
  }

  if (Object.keys(clientesGatilho).length === 0) {
    return "Nenhum título a vencer encontrado nos próximos 15 dias.";
  }

  var agrupado = {};
  var totalPendentes = 0;

  for (var i = 1; i < dadosTexto.length; i++) {
    var dataTexto = String(dadosTexto[i][0]).trim();
    var desc = String(dadosTexto[i][1] || "").trim();
    var valorNum = Number(dadosRaw[i][2] || 0);
    var tipo = String(dadosTexto[i][3] || "").toLowerCase();
    var status = String(dadosTexto[i][5] || "").toLowerCase();

    if (!tipo.includes("receita") || status.includes("consolidado")) continue;

    var dataVenc = parseDataPersonalizada(dataTexto, dadosRaw[i][0]);
    if (!dataVenc) continue;

    var cliente = extrairCliente(desc);
    var chaveMesAno = dataVenc.getMonth() + "_" + dataVenc.getFullYear();

    if (clientesGatilho[cliente] && clientesGatilho[cliente].indexOf(chaveMesAno) !== -1) {
      if (!agrupado[cliente]) {
        agrupado[cliente] = [];
      }

      agrupado[cliente].push({
        venc: dataVenc,
        valor: valorNum,
        obs: desc
      });
    }
  }

  var html = `
  <html>
    <body style="font-family: Arial, sans-serif; color: #333; margin: 20px;">
      <h2 style="color: #222; font-size: 20px; font-weight: bold; margin-bottom: 25px;">
        📋 Aviso Financeiro - Títulos a Vencer
      </h2>
  `;

  for (var cliente in agrupado) {
    var itens = agrupado[cliente];
    itens.sort(function(a, b) { return a.venc - b.venc; });

    html += `
      <div style="background-color: #f2f2f2; padding: 10px 15px; font-weight: bold; font-size: 14px; color: #111; margin-top: 20px; border: 1px solid #e0e0e0; border-bottom: none; text-transform: uppercase;">
        ${cliente}
      </div>

      <table border="0" cellpadding="8" cellspacing="0" style="border-collapse: collapse; width: 100%; border: 1px solid #e0e0e0; margin-bottom: 25px; font-size: 13px;">
        <thead>
          <tr style="background-color: #eaeaea; color: #222; text-align: left;">
            <th style="width: 20%; font-weight: bold; text-align: center;">Vencimento</th>
            <th style="width: 25%; font-weight: bold; text-align: right; padding-right: 20px;">Valor</th>
            <th style="width: 55%; font-weight: bold;">Observação</th>
          </tr>
        </thead>
        <tbody>
    `;

    itens.forEach(function(item) {
      totalPendentes++;
      var dtBrItem = Utilities.formatDate(item.venc, Session.getScriptTimeZone(), "dd/MM/yyyy");
      var valBr = item.valor.toFixed(2).replace(".", ",").replace(/(\d)(?=(\d{3})+(?!\d))/g, "$1.");
      
      html += `
        <tr style="border-top: 1px solid #eee;">
          <td style="text-align: center;">${dtBrItem}</td>
          <td style="text-align: right; padding-right: 20px;">R$ ${valBr}</td>
          <td>${item.obs}</td>
        </tr>
      `;
    });

    html += `
        </tbody>
      </table>
    `;
  }

  html += `
      <br>
      <div style="font-size: 11px; color: #666; margin-top: 10px;">
        E-mail gerado automaticamente pela planilha Financeiro.
      </div>
    </body>
  </html>
  `;

  MailApp.sendEmail({
    to: "richard@consultoriarf.net",
    subject: "📋 Aviso Financeiro - Títulos a Vencer",
    htmlBody: html
  });

  return "E-mail enviado com sucesso contendo " + totalPendentes + " título(s)!";
}

function extrairCliente(desc) {
  var limpo = desc.replace(/^Faturamento:\s*/i, "").trim();
  if (limpo.includes("(")) {
    limpo = limpo.split("(")[0].trim();
  }
  return limpo || desc;
}

function parseDataPersonalizada(dataTexto, dataObjRaw) {
  var apenasData = dataTexto.split(" ")[0];
  if (apenasData.includes("/")) {
    var p = apenasData.split("/");
    return new Date(Number(p[2]), Number(p[1]) - 1, Number(p[0]));
  } else if (apenasData.includes("-")) {
    var p = apenasData.split("-");
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  } else if (dataObjRaw instanceof Date) {
    return new Date(dataObjRaw.getTime());
  }
  return null;
}

function idString(val) {
  return val ? val.toString() : "";
}

function testarPluggyAuth() {
  const props = PropertiesService.getScriptProperties();

  const clientId = props.getProperty('PLUGGY_CLIENT_ID');
  const clientSecret = props.getProperty('PLUGGY_CLIENT_SECRET');

  if (!clientId || !clientSecret) {
    throw new Error('PLUGGY_CLIENT_ID ou PLUGGY_CLIENT_SECRET não encontrados.');
  }

  const resposta = UrlFetchApp.fetch('https://api.pluggy.ai/auth', {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      clientId: clientId,
      clientSecret: clientSecret
    }),
    muteHttpExceptions: true
  });

  const status = resposta.getResponseCode();
  const texto = resposta.getContentText();

  Logger.log('STATUS: ' + status);

  if (status !== 200) {
    Logger.log(texto);
    throw new Error('Erro ao autenticar na Pluggy. HTTP ' + status);
  }

  const dados = JSON.parse(texto);

  Logger.log('✅ AUTENTICAÇÃO PLUGGY FUNCIONOU');
  Logger.log('API Key recebida: SIM');
}

function testarPluggyConta() {
  const props = PropertiesService.getScriptProperties();

  const clientId = props.getProperty('PLUGGY_CLIENT_ID');
  const clientSecret = props.getProperty('PLUGGY_CLIENT_SECRET');
  const itemId = props.getProperty('PLUGGY_ITEM_ID');

  // 1. Autentica
  const authResp = UrlFetchApp.fetch('https://api.pluggy.ai/auth', {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      clientId: clientId,
      clientSecret: clientSecret
    })
  });

  const apiKey = JSON.parse(authResp.getContentText()).apiKey;

  // 2. Busca somente contas bancárias
  const url =
    'https://api.pluggy.ai/accounts?itemId=' +
    encodeURIComponent(itemId) +
    '&type=BANK';

  const resp = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: {
      'X-API-KEY': apiKey
    },
    muteHttpExceptions: true
  });

  Logger.log('STATUS: ' + resp.getResponseCode());

  if (resp.getResponseCode() !== 200) {
    Logger.log(resp.getContentText());
    throw new Error('Erro ao buscar contas.');
  }

  const dados = JSON.parse(resp.getContentText());

  Logger.log('✅ CONTAS ENCONTRADAS: ' + dados.results.length);

  dados.results.forEach(function(conta) {
    Logger.log('Nome: ' + conta.name);
    Logger.log('Tipo: ' + conta.type);
    Logger.log('Saldo: ' + conta.balance);
    Logger.log('ACCOUNT ID: ' + conta.id);
  });
}

function testarPluggyTransacoes() {
  const props = PropertiesService.getScriptProperties();

  const clientId = props.getProperty('PLUGGY_CLIENT_ID');
  const clientSecret = props.getProperty('PLUGGY_CLIENT_SECRET');
  const itemId = props.getProperty('PLUGGY_ITEM_ID');

  // 1. Autentica
  const authResp = UrlFetchApp.fetch('https://api.pluggy.ai/auth', {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      clientId: clientId,
      clientSecret: clientSecret
    })
  });

  const apiKey = JSON.parse(authResp.getContentText()).apiKey;

  // 2. Busca a conta bancária
  const contaResp = UrlFetchApp.fetch(
    'https://api.pluggy.ai/accounts?itemId=' +
      encodeURIComponent(itemId) +
      '&type=BANK',
    {
      method: 'get',
      headers: {
        'X-API-KEY': apiKey
      }
    }
  );

  const contas = JSON.parse(contaResp.getContentText()).results;

  if (!contas || contas.length === 0) {
    throw new Error('Nenhuma conta bancária encontrada.');
  }

  const accountId = contas[0].id;

  // 3. Busca transações dos últimos 7 dias
  const hoje = new Date();
  const seteDiasAtras = new Date();
  seteDiasAtras.setDate(hoje.getDate() - 7);

  const dataFrom = Utilities.formatDate(
    seteDiasAtras,
    Session.getScriptTimeZone(),
    'yyyy-MM-dd'
  );

  const dataTo = Utilities.formatDate(
    hoje,
    Session.getScriptTimeZone(),
    'yyyy-MM-dd'
  );

  const url =
    'https://api.pluggy.ai/v2/transactions' +
    '?accountId=' + encodeURIComponent(accountId) +
    '&dateFrom=' + encodeURIComponent(dataFrom) +
    '&dateTo=' + encodeURIComponent(dataTo);

  const resp = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: {
      'X-API-KEY': apiKey
    },
    muteHttpExceptions: true
  });

  Logger.log('STATUS: ' + resp.getResponseCode());

  if (resp.getResponseCode() !== 200) {
    Logger.log(resp.getContentText());
    throw new Error('Erro ao buscar transações.');
  }

  const dados = JSON.parse(resp.getContentText());

  Logger.log('✅ TRANSAÇÕES ENCONTRADAS: ' + dados.results.length);

  dados.results.slice(0, 10).forEach(function(t) {
    Logger.log(
      t.date +
      ' | ' +
      t.type +
      ' | R$ ' +
      t.amount +
      ' | ' +
      t.description
    );
  });
}

function testarPluggyDuasContas() {
  const props = PropertiesService.getScriptProperties();

  const clientId = props.getProperty('PLUGGY_CLIENT_ID');
  const clientSecret = props.getProperty('PLUGGY_CLIENT_SECRET');

  const itens = [
    { nome: 'PF', itemId: props.getProperty('PLUGGY_ITEM_ID_PF') },
    { nome: 'PJ', itemId: props.getProperty('PLUGGY_ITEM_ID_PJ') }
  ];

  // Autentica uma única vez
  const authResp = UrlFetchApp.fetch('https://api.pluggy.ai/auth', {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      clientId: clientId,
      clientSecret: clientSecret
    })
  });

  const apiKey = JSON.parse(authResp.getContentText()).apiKey;

  itens.forEach(function(item) {

    if (!item.itemId) {
      Logger.log('❌ ' + item.nome + ': ITEM ID não configurado');
      return;
    }

    const url =
      'https://api.pluggy.ai/accounts?itemId=' +
      encodeURIComponent(item.itemId) +
      '&type=BANK';

    const resp = UrlFetchApp.fetch(url, {
      method: 'get',
      headers: {
        'X-API-KEY': apiKey
      },
      muteHttpExceptions: true
    });

    if (resp.getResponseCode() !== 200) {
      Logger.log('❌ ' + item.nome + ': erro HTTP ' + resp.getResponseCode());
      return;
    }

    const dados = JSON.parse(resp.getContentText());

    Logger.log('========================');
    Logger.log('CONTA ' + item.nome);
    Logger.log('Contas encontradas: ' + dados.results.length);

    dados.results.forEach(function(conta) {
      Logger.log('Nome: ' + conta.name);
      Logger.log('Tipo: ' + conta.type);
      Logger.log('Saldo: R$ ' + conta.balance);
    });
  });
}

function importarMovimentosBanco15Dias(detalhesNovos) {
  garantirEstruturaV58_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('MovimentosBanco');

  if (!sheet) {
    throw new Error("A aba 'MovimentosBanco' não existe.");
  }

  const props = PropertiesService.getScriptProperties();

  const clientId = props.getProperty('PLUGGY_CLIENT_ID');
  const clientSecret = props.getProperty('PLUGGY_CLIENT_SECRET');

  const itens = [
    { conta: 'PF', itemId: props.getProperty('PLUGGY_ITEM_ID_PF') },
    { conta: 'PJ', itemId: props.getProperty('PLUGGY_ITEM_ID_PJ') }
  ];

  // =========================
  // CABEÇALHO
  // =========================
  const cabecalho = [
    'IdPluggy',
    'Conta',
    'Data',
    'Descricao',
    'DescricaoOriginal',
    'Valor',
    'Tipo',
    'CategoriaPluggy',
    'StatusBanco',
    'AccountId',
    'StatusConciliacao',
    'IdLancamento',
    'DataImportacao',
    'IdConciliacao'
  ];

  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, cabecalho.length).setValues([cabecalho]);
    sheet.setFrozenRows(1);
  }

  // =========================
  // IDs JÁ IMPORTADOS
  // =========================
  const idsExistentes = new Set();
  const linhasExistentes = {};

  if (sheet.getLastRow() > 1) {
    const registros = sheet.getRange(2, 1, sheet.getLastRow() - 1, 14).getValues();
    registros.forEach(function(reg, i) {
      if (!reg[0]) return;
      var id = String(reg[0]);
      idsExistentes.add(id);
      linhasExistentes[id] = { linha: i + 2, dados: reg };
    });
  }

  // =========================
  // AUTENTICAÇÃO
  // =========================
  const authResp = UrlFetchApp.fetch('https://api.pluggy.ai/auth', {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      clientId: clientId,
      clientSecret: clientSecret
    })
  });

  const apiKey = JSON.parse(authResp.getContentText()).apiKey;

  // =========================
  // PERÍODO: ÚLTIMOS 30 DIAS (inclui liquidacoes importadas com atraso)
  // =========================
  const hoje = new Date();

  const dataInicial = new Date();
  dataInicial.setDate(hoje.getDate() - 30);

  const dateFrom = Utilities.formatDate(
    dataInicial,
    Session.getScriptTimeZone(),
    'yyyy-MM-dd'
  );

  const dateTo = Utilities.formatDate(
    hoje,
    Session.getScriptTimeZone(),
    'yyyy-MM-dd'
  );

  const novasLinhas = [];
  let atualizadosBanco = 0;

  // =========================
  // PF + PJ
  // =========================
  itens.forEach(function(item) {

    if (!item.itemId) return;

    // Descobre a conta BANK
    const contasResp = UrlFetchApp.fetch(
      'https://api.pluggy.ai/accounts?itemId=' +
        encodeURIComponent(item.itemId) +
        '&type=BANK',
      {
        method: 'get',
        headers: {
          'X-API-KEY': apiKey
        }
      }
    );

    const contas = JSON.parse(contasResp.getContentText()).results || [];

    contas.forEach(function(conta) {

      let url =
        'https://api.pluggy.ai/v2/transactions' +
        '?accountId=' + encodeURIComponent(conta.id) +
        '&dateFrom=' + encodeURIComponent(dateFrom) +
        '&dateTo=' + encodeURIComponent(dateTo);

      // Paginação por cursor
      while (url) {

        const resp = UrlFetchApp.fetch(url, {
          method: 'get',
          headers: {
            'X-API-KEY': apiKey
          }
        });

        const dados = JSON.parse(resp.getContentText());
        const transacoes = dados.results || [];

        transacoes.forEach(function(t) {

          if (idsExistentes.has(String(t.id))) {
            var existente = linhasExistentes[String(t.id)];
            // Importacoes anteriores podem conter transacoes ainda PENDING.
            // Atualiza somente movimentos NOVOS, sem tocar em conciliacoes realizadas.
            if (existente && String(existente.dados[10] || "NOVO").trim().toUpperCase() === "NOVO") {
              var anterior = existente.dados;
              var novaData = new Date(t.date);
              var dadosAtualizados = [
                item.conta,
                novaData,
                t.description || "",
                t.descriptionRaw || "",
                Number(t.amount || 0),
                t.type || "",
                t.category || "",
                t.status || "",
                conta.id
              ];
              var mudou = String(anterior[1] || "") !== String(dadosAtualizados[0]) ||
                isoData_(anterior[2]) !== isoData_(novaData) ||
                String(anterior[3] || "") !== String(dadosAtualizados[2]) ||
                String(anterior[4] || "") !== String(dadosAtualizados[3]) ||
                Number(anterior[5] || 0) !== Number(dadosAtualizados[4]) ||
                String(anterior[6] || "") !== String(dadosAtualizados[5]) ||
                String(anterior[7] || "") !== String(dadosAtualizados[6]) ||
                String(anterior[8] || "") !== String(dadosAtualizados[7]) ||
                String(anterior[9] || "") !== String(dadosAtualizados[8]);
              if (mudou) {
                sheet.getRange(existente.linha, 2, 1, 9).setValues([dadosAtualizados]);
                existente.dados.splice(1, 9, ...dadosAtualizados);
                atualizadosBanco++;
              }
            }
            return;
          }

          novasLinhas.push([
            t.id,
            item.conta,
            new Date(t.date),
            t.description || '',
            t.descriptionRaw || '',
            Number(t.amount || 0),
            t.type || '',
            t.category || '',
            t.status || '',
            conta.id,
            'NOVO',
            '',
            new Date(),
            ''
          ]);

          idsExistentes.add(String(t.id));
        });

        if (dados.next) {
          url = 'https://api.pluggy.ai/v2/transactions' + dados.next;
        } else {
          url = null;
        }
      }
    });
  });

  // =========================
  // GRAVAÇÃO EM LOTE
  // =========================
  if (novasLinhas.length > 0) {
    sheet
      .getRange(
        sheet.getLastRow() + 1,
        1,
        novasLinhas.length,
        cabecalho.length
      )
      .setValues(novasLinhas);
  }

  if (Array.isArray(detalhesNovos)) novasLinhas.forEach(function(r) {
    detalhesNovos.push({conta:String(r[1]),data:isoData_(r[2]),descricao:String(r[3]),valor:Number(r[5]),origem:"Banco"});
  });
  Logger.log('✅ IMPORTAÇÃO CONCLUÍDA');
  Logger.log('Novos movimentos: ' + novasLinhas.length);
  Logger.log('Movimentos existentes revisados: ' + atualizadosBanco);
  Logger.log('Período: ' + dateFrom + ' até ' + dateTo);
  return 'Banco atualizado: ' + novasLinhas.length + ' novo(s) movimento(s), ' +
    atualizadosBanco + ' revisado(s).';
}



/* =========================
   V5.13 - CARTÃO + CONFERÊNCIA DE SALDO
   ========================= */

function listarContasPluggyV513_(apiKey, itemId, tipo) {
  var url = "https://api.pluggy.ai/accounts?itemId=" + encodeURIComponent(itemId);
  if (tipo) url += "&type=" + encodeURIComponent(tipo);

  var resp = UrlFetchApp.fetch(url, {
    method: "get",
    headers: { "X-API-KEY": apiKey },
    muteHttpExceptions: true
  });

  var code = resp.getResponseCode();
  if (code < 200 || code >= 300) {
    throw new Error("Erro ao buscar contas Pluggy. HTTP " + code);
  }

  return JSON.parse(resp.getContentText() || "{}").results || [];
}

function upsertMovimentosCartaoV513_(linhas, detalhesNovos) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("MovimentosCartao");
  var headers = ["IdPluggy", "Conta", "Cartao", "AccountId", "Data", "Descricao", "DescricaoOriginal", "Valor", "Tipo", "CategoriaPluggy", "StatusPluggy", "ParcelaAtual", "TotalParcelas", "ValorTotalParcelado", "DataImportacao"];
  garantirCabecalhos_(sh, headers);

  var atuais = sh.getLastRow() > 1
    ? sh.getRange(2, 1, sh.getLastRow() - 1, headers.length).getValues()
    : [];
  var mapa = {};
  atuais.forEach(function(r, idx) {
    if (r[0]) mapa[String(r[0])] = idx;
  });

  var novos = 0;
  linhas.forEach(function(linha) {
    var id = String(linha[0] || "");
    if (!id) return;

    if (mapa[id] !== undefined) {
      atuais[mapa[id]] = linha;
    } else {
      mapa[id] = atuais.length;
      atuais.push(linha);
      novos++;
      if (Array.isArray(detalhesNovos)) detalhesNovos.push({conta:String(linha[1]),data:isoData_(linha[4]),descricao:String(linha[5]),valor:Number(linha[7]),origem:"Cartão"});
    }
  });

  if (atuais.length) {
    sh.getRange(2, 1, atuais.length, headers.length).setValues(atuais);
  }

  return novos;
}

function gravarCartoesV513_(cartoes) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Cartoes");
  var headers = ["Conta", "AccountId", "Nome", "Final", "SaldoFatura", "LimiteDisponivel", "LimiteTotal", "Vencimento", "Fechamento", "Bandeira", "Status", "AtualizadoEm"];
  garantirCabecalhos_(sh, headers);

  if (sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, headers.length).clearContent();
  }
  if (!cartoes.length) return;

  var agora = new Date();
  var rows = cartoes.map(function(c) {
    return [
      c.conta,
      c.accountId,
      c.nome,
      c.final,
      c.saldoFatura,
      c.limiteDisponivel === null ? "" : c.limiteDisponivel,
      c.limiteTotal === null ? "" : c.limiteTotal,
      c.vencimento,
      c.fechamento,
      c.bandeira,
      c.status,
      agora
    ];
  });

  sh.getRange(2, 1, rows.length, headers.length).setValues(rows);
}


function adicionarMesIsoV513_(iso, qtdMeses) {
  var p = String(iso || "").substring(0, 10).split("-");
  if (p.length !== 3) return "";

  var ano = Number(p[0]);
  var mes = Number(p[1]);
  var dia = Number(p[2]);
  if (!ano || !mes || !dia) return "";

  var base = new Date(ano, mes - 1 + Number(qtdMeses || 0), 1, 12, 0, 0);
  var ultimoDia = new Date(base.getFullYear(), base.getMonth() + 1, 0, 12, 0, 0).getDate();
  base.setDate(Math.min(dia, ultimoDia));

  return Utilities.formatDate(base, Session.getScriptTimeZone(), "yyyy-MM-dd");
}

function pagarLancamentoComCartaoV516(dados) {
  garantirEstruturaV58_();
  dados = dados || {};
  var id = Number(dados.idLancamento || 0);
  if (!id) throw new Error("Lancamento invalido.");

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName("Lancamentos");
  var linha = encontrarLinhaPorId_(sh, id, COL_LANC_ID);
  if (linha < 2) throw new Error("Lancamento nao encontrado.");

  var r = sh.getRange(linha, 1, 1, 18).getValues()[0];
  if (String(r[3] || "").toLowerCase() !== "despesa") throw new Error("Pagamento via cartao so vale para despesas.");
  if (String(r[5] || "").toLowerCase().trim() === "consolidado") throw new Error("Lancamento ja consolidado no caixa.");

  var accountId = String(dados.accountId || "").trim();
  var nomeCartao = String(dados.cartao || "Cartao de credito").trim();
  var parcelas = Math.max(1, Number(dados.parcelas || 1));
  var dataPagamento = String(dados.dataPagamento || hojeIso_()).substring(0, 10);

  sh.getRange(linha, 6).setValue("Pago no cartao");
  sh.getRange(linha, 12).setValue("CARTAO");

  var hist = ss.getSheetByName("PagamentosCartaoFluxo");
  hist.appendRow([id, new Date(dataPagamento + "T12:00:00"), accountId, nomeCartao, parcelas, Number(r[2] || 0), new Date()]);
  registrarLog_("PAGO_CARTAO", id, nomeCartao + " | " + dataPagamento + " | " + parcelas + "x");
  return "Despesa quitada via cartao. O caixa ocorrera somente no pagamento da fatura.";
}

function movimentoEhPagamentoCartaoV513_(linha) {
  var tipo = normalizarTextoConciliacao_(linha[8]);
  var descricao = normalizarTextoConciliacao_([linha[5], linha[6], linha[9]].join(" "));

  return tipo === "CREDIT" && (
    descricao.indexOf("CREDIT CARD PAYMENT") !== -1 ||
    descricao.indexOf("PAGAMENTO RECEBIDO") !== -1 ||
    descricao.indexOf("PAGAMENTO DE FATURA") !== -1 ||
    descricao.indexOf("PAGAMENTO FATURA") !== -1
  );
}

function ajustarVencimentoCartaoV513_(vencimentoRaw, accountId, saldoFatura, movimentos) {
  var venc = String(vencimentoRaw || "").substring(0, 10);
  var hoje = hojeIso_();

  if (!venc || venc > hoje) return venc;
  if (Number(saldoFatura || 0) <= 0.005) return venc;

  // O Meu Pluggy pode manter o vencimento da fatura já paga.
  // Só avançamos o ciclo quando existe evidência de pagamento do cartão.
  var limiteInicio = new Date(venc + "T12:00:00");
  limiteInicio.setDate(limiteInicio.getDate() - 15);
  var inicioIso = Utilities.formatDate(limiteInicio, Session.getScriptTimeZone(), "yyyy-MM-dd");

  var houvePagamento = (movimentos || []).some(function(linha) {
    if (String(linha[3] || "") !== String(accountId || "")) return false;
    var data = linha[4] ? isoData_(linha[4]) : "";
    return data >= inicioIso && data <= hoje && movimentoEhPagamentoCartaoV513_(linha);
  });

  if (!houvePagamento) return venc;

  while (venc <= hoje) {
    venc = adicionarMesIsoV513_(venc, 1);
    if (!venc) break;
  }

  return venc;
}

function sincronizarProjecaoFaturaV513_(cartoes) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName("Lancamentos");
  if (!sh) return [];

  var categoria = garantirCategoriaCartaoV513_();
  var resultados = [];

  (cartoes || []).forEach(function(cartao) {
    var accountId = String(cartao.accountId || "");
    var vencimento = String(cartao.vencimento || "").substring(0, 10);
    var saldo = Math.max(0, Number(cartao.saldoFatura || 0));

    if (!accountId) return;

    var prefixo = "CARTAO|" + accountId + "|";
    var candidatos = [];

    if (sh.getLastRow() > 1) {
      var dados = sh.getRange(2, 1, sh.getLastRow() - 1, 18).getValues();
      for (var i = 0; i < dados.length; i++) {
        var origem = String(dados[i][8] || "");
        var chave = String(dados[i][9] || "");
        var status = normalizarTextoConciliacao_(dados[i][5]);

        if (
          origem === "CARTAO_PLUGGY" &&
          chave.indexOf(prefixo) === 0 &&
          status !== "CONSOLIDADO"
        ) {
          candidatos.push({
            linha: i + 2,
            id: String(dados[i][7] || "")
          });
        }
      }
    }

    // Sem saldo: remove apenas a projeção automática ainda não consolidada.
    if (!vencimento || saldo <= 0.005) {
      candidatos.sort(function(a,b){ return b.linha - a.linha; }).forEach(function(x) {
        sh.deleteRow(x.linha);
      });
      resultados.push({ accountId: accountId, removida: true, saldo: saldo });
      return;
    }

    var chave = prefixo + vencimento;
    var descricao = "FATURA CARTÃO " + String(cartao.nome || "").trim();
    var statusNovo = vencimento <= hojeIso_() ? "Em Aberto" : "Projetado";

    var idLancamento = candidatos.length && candidatos[0].id
      ? candidatos[0].id
      : gerarIdNumerico_();

    var linhaNova = [
      new Date(vencimento + "T12:00:00"),
      descricao,
      saldo,
      "Despesa",
      categoria,
      statusNovo,
      "",
      idLancamento,
      "CARTAO_PLUGGY",
      chave,
      vencimento,
      "AUTO",
      saldo,
      "",
      "",
      "",
      "",
      vencimento
    ];

    if (candidatos.length) {
      var principal = candidatos[0].linha;
      sh.getRange(principal, 1, 1, 18).setValues([linhaNova]);

      candidatos.slice(1)
        .sort(function(a,b){ return b.linha - a.linha; })
        .forEach(function(x) {
          // Recalcula a linha apenas se ela estiver depois da principal.
          // Como removemos de baixo para cima, a principal permanece válida.
          sh.deleteRow(x.linha);
        });
    } else {
      sh.getRange(sh.getLastRow() + 1, 1, 1, 18).setValues([linhaNova]);
    }

    resultados.push({
      accountId: accountId,
      vencimento: vencimento,
      saldo: saldo,
      status: statusNovo,
      chave: chave
    });
  });

  return resultados;
}


function importarCartaoCreditoV513(detalhesNovos) {
  garantirEstruturaV58_();

  var props = PropertiesService.getScriptProperties();
  var itens = [
    { conta: "PF", itemId: String(props.getProperty("PLUGGY_ITEM_ID_PF") || "").trim() },
    { conta: "PJ", itemId: String(props.getProperty("PLUGGY_ITEM_ID_PJ") || "").trim() }
  ].filter(function(x) { return !!x.itemId; });

  var apiKey = obterApiKeyPluggyV512_();
  var agora = new Date();
  var de = new Date();
  de.setDate(de.getDate() - 120);

  var dateFrom = Utilities.formatDate(de, Session.getScriptTimeZone(), "yyyy-MM-dd");
  var dateTo = Utilities.formatDate(agora, Session.getScriptTimeZone(), "yyyy-MM-dd");

  var cartoes = [];
  var movimentos = [];
  var erros = [];

  itens.forEach(function(item) {
    try {
      var contas = listarContasPluggyV513_(apiKey, item.itemId, "CREDIT");

      contas.forEach(function(conta) {
        var cd = conta.creditData || {};
        var nome = String(conta.name || conta.marketingName || "Cartão");

        cartoes.push({
          conta: item.conta,
          accountId: String(conta.id || ""),
          nome: nome,
          final: String(conta.number || ""),
          saldoFatura: Number(conta.balance || 0),
          limiteDisponivel: cd.availableCreditLimit === undefined || cd.availableCreditLimit === null ? null : Number(cd.availableCreditLimit),
          limiteTotal: cd.creditLimit === undefined || cd.creditLimit === null ? null : Number(cd.creditLimit),
          vencimento: cd.balanceDueDate ? isoData_(cd.balanceDueDate) : "",
          fechamento: cd.balanceCloseDate ? isoData_(cd.balanceCloseDate) : "",
          bandeira: String(cd.brand || ""),
          status: String(cd.status || "")
        });

        var url =
          "https://api.pluggy.ai/v2/transactions" +
          "?accountId=" + encodeURIComponent(conta.id) +
          "&dateFrom=" + encodeURIComponent(dateFrom) +
          "&dateTo=" + encodeURIComponent(dateTo);

        while (url) {
          var resp = UrlFetchApp.fetch(url, {
            method: "get",
            headers: { "X-API-KEY": apiKey },
            muteHttpExceptions: true
          });

          var code = resp.getResponseCode();
          if (code < 200 || code >= 300) {
            throw new Error("Transações do cartão " + nome + ": HTTP " + code);
          }

          var dados = JSON.parse(resp.getContentText() || "{}");
          (dados.results || []).forEach(function(t) {
            var meta = t.creditCardMetadata || {};
            movimentos.push([
              String(t.id || ""),
              item.conta,
              nome,
              String(conta.id || ""),
              t.date ? new Date(t.date) : "",
              String(t.description || ""),
              String(t.descriptionRaw || ""),
              Number(t.amount || 0),
              String(t.type || ""),
              String(t.category || ""),
              String(t.status || ""),
              Number(meta.installmentNumber || 0),
              Number(meta.totalInstallments || 0),
              Number(meta.totalAmount || 0),
              agora
            ]);
          });

          url = dados.next ? ("https://api.pluggy.ai/v2/transactions" + dados.next) : null;
        }
      });
    } catch (e) {
      erros.push(item.conta + ": " + (e && e.message ? e.message : String(e)));
    }
  });

  cartoes.forEach(function(cartao) {
    cartao.vencimento = ajustarVencimentoCartaoV513_(
      cartao.vencimento,
      cartao.accountId,
      cartao.saldoFatura,
      movimentos
    );
  });

  gravarCartoesV513_(cartoes);
  var novos = upsertMovimentosCartaoV513_(movimentos, detalhesNovos);
  // Importar extrato/cartão não autoriza criar, alterar ou excluir lançamentos.
  var projecoes = [];

  registrarLog_(
    "CARTAO_IMPORTADO",
    "",
    novos + " novo(s); cartões=" + cartoes.length + "; projeções=" + projecoes.length + (erros.length ? "; erros=" + erros.join(" | ") : "")
  );

  return {
    novos: novos,
    cartoes: cartoes.length,
    erros: erros,
    projecoes: projecoes,
    mensagem: cartoes.length
      ? ("Cartão atualizado: " + novos + " nova(s) transação(ões) • fatura aguarda revisão manual.")
      : ("Nenhum cartão encontrado." + (erros.length ? " " + erros.join(" | ") : ""))
  };
}

function lerCartoesV513_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Cartoes");
  if (!sh || sh.getLastRow() <= 1) return [];

  return sh.getRange(2, 1, sh.getLastRow() - 1, 12).getValues()
    .filter(function(r) { return !!r[1]; })
    .map(function(r) {
      return {
        conta: String(r[0] || ""),
        accountId: String(r[1] || ""),
        nome: String(r[2] || ""),
        final: String(r[3] || ""),
        saldoFatura: Number(r[4] || 0),
        limiteDisponivel: r[5] === "" ? null : Number(r[5]),
        limiteTotal: r[6] === "" ? null : Number(r[6]),
        vencimento: r[7] ? isoData_(r[7]) : "",
        fechamento: r[8] ? isoData_(r[8]) : "",
        bandeira: String(r[9] || ""),
        status: String(r[10] || ""),
        atualizadoEm: r[11] instanceof Date ? r[11].toISOString() : String(r[11] || "")
      };
    });
}

function lerMovimentosCartaoV513_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("MovimentosCartao");
  if (!sh || sh.getLastRow() <= 1) return [];

  return sh.getRange(2, 1, sh.getLastRow() - 1, 15).getValues()
    .filter(function(r) { return !!r[0]; })
    .map(function(r) {
      return {
        idPluggy: String(r[0] || ""),
        conta: String(r[1] || ""),
        cartao: String(r[2] || ""),
        accountId: String(r[3] || ""),
        data: r[4] ? isoData_(r[4]) : "",
        descricao: String(r[5] || ""),
        descricaoOriginal: String(r[6] || ""),
        valor: Number(r[7] || 0),
        tipo: String(r[8] || ""),
        categoriaPluggy: String(r[9] || ""),
        statusPluggy: String(r[10] || ""),
        parcelaAtual: Number(r[11] || 0),
        totalParcelas: Number(r[12] || 0),
        valorTotalParcelado: Number(r[13] || 0)
      };
    })
    .sort(function(a, b) {
      if (a.data === b.data) return Math.abs(b.valor) - Math.abs(a.valor);
      return a.data < b.data ? 1 : -1;
    });
}

function obterCartaoCreditoV513() {
  garantirEstruturaV58_();

  var cartoes = lerCartoesV513_();
  var movimentos = lerMovimentosCartaoV513_();
  var mapaCartao = mapaConciliacaoCartaoV604_();
  movimentos.forEach(function(m) { m.conciliacao = mapaCartao[m.idPluggy] || null; m.podeConciliar = compraConciliavelCartaoV604_(m) && !m.conciliacao; });
  var ciclosCompras = ciclosComprasCartaoV608_(movimentos);
  movimentos.forEach(function(m) { m.vencimentoProjetado = m.tipo === "DEBIT" && m.valor > 0 ? vencimentoCompraCartaoV608_(m.data) : null; });
  var hoje = hojeIso_();
  var d30 = new Date();
  d30.setDate(d30.getDate() - 30);
  var de30 = Utilities.formatDate(d30, Session.getScriptTimeZone(), "yyyy-MM-dd");

  var compras30 = 0;
  var pagamentos30 = 0;
  var pendentes = 0;

  movimentos.forEach(function(m) {
    var tipo = normalizarTextoConciliacao_(m.tipo);
    var compra = tipo === "DEBIT" || (tipo !== "CREDIT" && m.valor > 0);
    var pagamento = tipo === "CREDIT" || (tipo !== "DEBIT" && m.valor < 0);

    if (m.data >= de30 && m.data <= hoje) {
      if (compra) compras30 += Math.abs(m.valor);
      else if (pagamento) pagamentos30 += Math.abs(m.valor);
    }

    if (normalizarTextoConciliacao_(m.statusPluggy) === "PENDING") pendentes++;
  });

  return {
    versao: VERSAO_SISTEMA,
    cartoes: cartoes,
    movimentos: movimentos.slice(0, 300),
    ciclosCompras: ciclosCompras,
    faturasProjetadas: previsoesFaturaAbertasV609_(),
    resumo: {
      faturaAtual: Number(cartoes.reduce(function(s, x) { return s + Math.max(0, Number(x.saldoFatura || 0)); }, 0).toFixed(2)),
      limiteDisponivel: Number(cartoes.reduce(function(s, x) { return s + Math.max(0, Number(x.limiteDisponivel || 0)); }, 0).toFixed(2)),
      compras30: Number(compras30.toFixed(2)),
      pagamentos30: Number(pagamentos30.toFixed(2)),
      pendentes: pendentes,
      vencimento: cartoes.map(function(x) { return x.vencimento; }).filter(Boolean).sort()[0] || ""
    }
  };
}

function saldoRealAppV513_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Lancamentos");
  if (!sh || sh.getLastRow() <= 1) return 0;

  var hoje = hojeIso_();
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues();
  var total = 0;

  rows.forEach(function(r) {
    if (!r[0]) return;
    if (normalizarTextoConciliacao_(r[5]) !== "CONSOLIDADO") return;
    if (isoData_(r[0]) > hoje) return;

    var valor = Number(r[2] || 0);
    total += normalizarTextoConciliacao_(r[3]) === "RECEITA" ? valor : -valor;
  });

  return Number(total.toFixed(2));
}

function saldoBancoPluggyV513_() {
  var props = PropertiesService.getScriptProperties();
  var itens = [
    { conta: "PF", itemId: String(props.getProperty("PLUGGY_ITEM_ID_PF") || "").trim() },
    { conta: "PJ", itemId: String(props.getProperty("PLUGGY_ITEM_ID_PJ") || "").trim() }
  ].filter(function(x) { return !!x.itemId; });

  var apiKey = obterApiKeyPluggyV512_();
  var contas = [];

  itens.forEach(function(item) {
    listarContasPluggyV513_(apiKey, item.itemId, "BANK").forEach(function(conta) {
      contas.push({
        conta: item.conta,
        accountId: String(conta.id || ""),
        nome: String(conta.name || ""),
        saldo: Number(conta.balance || 0)
      });
    });
  });

  return {
    contas: contas,
    total: Number(contas.reduce(function(s, x) { return s + Number(x.saldo || 0); }, 0).toFixed(2))
  };
}

function obterSaudeSaldosV513_() {
  try {
    var props = PropertiesService.getScriptProperties();
    var banco = saldoBancoPluggyV513_();
    var app = saldoRealAppV513_();

    var baseTxt = props.getProperty("SALDO_PLUGGY_BASE_OFFSET_V513");
    var calibrado = baseTxt !== null && baseTxt !== "";
    var base = calibrado ? Number(baseTxt || 0) : 0;
    var appAjustado = Number((app + base).toFixed(2));
    var diferenca = Number((banco.total - appAjustado).toFixed(2));

    return {
      calibrado: calibrado,
      banco: banco.total,
      app: app,
      base: Number(base.toFixed(2)),
      appAjustado: appAjustado,
      diferenca: diferenca,
      ok: calibrado && Math.abs(diferenca) <= 0.50,
      contas: banco.contas,
      calibradoEm: String(props.getProperty("SALDO_PLUGGY_BASE_EM_V513") || "")
    };
  } catch (e) {
    return { erro: e && e.message ? e.message : String(e) };
  }
}

function calibrarSaldoPluggyV513() {
  var props = PropertiesService.getScriptProperties();
  var banco = saldoBancoPluggyV513_();
  var app = saldoRealAppV513_();
  var offset = Number((banco.total - app).toFixed(2));

  props.setProperty("SALDO_PLUGGY_BASE_OFFSET_V513", String(offset));
  props.setProperty("SALDO_PLUGGY_BASE_EM_V513", new Date().toISOString());

  registrarLog_("SALDO_CALIBRADO", "", "banco=" + banco.total + " | app=" + app + " | base=" + offset);

  return {
    mensagem: "Referência de saldo salva.",
    saude: obterSaudeSaldosV513_()
  };
}

function importarTudoPluggyV513(opcoes) {
  var detalhesNovos = [];
  var msgBanco = importarMovimentosBanco15Dias(detalhesNovos);
  // Política do proprietário: importar dados brutos apenas, sem conciliação,
  // correção de datas ou projeção de fatura automática em nenhum caminho Pluggy.
  var datas = {corrigidos:0};
  var auto = {conciliados:0,pendentes:lerMovimentosBancoV59_().length,erros:[]};
  var cartao = importarCartaoCreditoV513(detalhesNovos);
  var m = String(msgBanco || "").match(/(\d+)\s+novo/i);
  var novosBanco = m ? Number(m[1] || 0) : 0;

  var resultado = {
    modoConciliacao: "MANUAL",
    novosBanco: novosBanco,
    novosCartao: Number(cartao.novos || 0),
    cartoes: Number(cartao.cartoes || 0),
    errosCartao: cartao.erros || [],
    conciliadosAutomaticamente: Number(auto.conciliados || 0),
    datasCorrigidas: Number(datas.corrigidos || 0),
    pendentesBanco: Number(auto.pendentes || 0),
    errosConciliacao: auto.erros || [],
    mensagem: "Pluggy: " + novosBanco + " novo(s) banco, " +
      Number(cartao.novos || 0) + " cartao. " +
      "nenhuma conciliação automática, " +
      Number(auto.pendentes || 0) + " pendente(s) para conferir." +
      ((auto.erros || []).length ? " ATENCAO: " + auto.erros.length + " erro(s) de conciliacao." : "")
  };

  // Webhook: avisa somente sobre movimentos efetivamente novos, sob o lock
  // do doPost. Chamadas do monitor e importações manuais ficam inalteradas.
  if (opcoes && opcoes.origem === "WEBHOOK_PLUGGY") {
    resultado.notificacao = { status: "sem_movimentos" };
    var total = resultado.novosBanco + resultado.novosCartao;
    if (total > 0) {
      try {
        var push = enviarPushOneSignalV511_(
          "🏦 Movimentos para conferir",
          resumoNovosPluggyManual_(detalhesNovos, total),
          { tipo: "NOVOS_MOVIMENTOS", origem: "WEBHOOK_PLUGGY",
            quantidade: total, banco: resultado.novosBanco,
            cartao: resultado.novosCartao }
        );
        resultado.notificacao = { status: push && push.enviado ? "enviada" : "falha" };
      } catch (ePush) {
        // Falha no push nunca transforma uma importação concluída em erro.
        resultado.notificacao = { status: "falha" };
      }
    }
  }
  // Somente para o monitor interno: detalhes não são necessários na resposta pública.
  if (opcoes && opcoes.origem === "MONITOR_PLUGGY") resultado.detalhesNovos = detalhesNovos;
  return resultado;
}

function resumoNovosPluggyManual_(detalhes, total) {
  var itens = (detalhes || []).slice(0, 3).map(function(x) {
    var d = String(x.descricao || "Sem descrição").replace(/[\x00-\x1f\x7f]/g, " ").slice(0, 55);
    var v = Number(x.valor || 0);
    return x.conta + " " + x.origem + " " + (v < 0 ? "-" : "+") + "R$ " +
      Math.abs(v).toFixed(2).replace(".", ",") + " " + d + " (" + x.data + ")";
  });
  if (total > itens.length) itens.push("+" + (total-itens.length) + " movimento(s)");
  itens.push("Aguardam revisão; nada conciliado.");
  return itens.join("\n");
}

function parecePagamentoCartaoV513_(mov) {
  if (!mov || naturezaMovimentoBancoV59_(mov) !== "DEBIT") return false;
  var txt = textoBancoConciliacaoV59_(mov);
  return (
    txt.indexOf("PAGAMENTO DE FATURA") !== -1 ||
    txt.indexOf("PAGAMENTO FATURA") !== -1 ||
    txt.indexOf("PAGAMENTO CARTAO") !== -1
  );
}

function garantirCategoriaCartaoV513_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Categorias");
  if (!sh) return "CARTÃO";

  if (sh.getLastRow() > 1) {
    var vals = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
    for (var i = 0; i < vals.length; i++) {
      if (normalizarTextoConciliacao_(vals[i][0]) === "CARTAO") return String(vals[i][0] || "CARTÃO");
    }
  }

  sh.appendRow(["CARTÃO", gerarIdNumerico_()]);
  return "CARTÃO";
}

function registrarPagamentoCartaoV513(dados) {
  dados = dados || {};
  var mov = encontrarMovimentoBancoLinhaV510_(dados.idPluggy);
  validarMovimentoNovoV510_(mov);

  var abertas = previsoesFaturaAbertasV609_();
  if (abertas.length) {
    if (!dados.idLancamento) throw new Error("Selecione explicitamente a fatura/ciclo correspondente antes de conciliar o pagamento.");
    return conciliarGrupoBancoV515({banco:[{idPluggy:mov.idPluggy}],fluxo:[{idLancamento:dados.idLancamento}],observacao:"Pagamento de fatura confirmado"});
  }
  return criarLancamentoBancoV510({
    idPluggy: mov.idPluggy,
    descricao: "PAGAMENTO CARTÃO",
    categoria: garantirCategoriaCartaoV513_(),
    lembrar: true,
    padraoBanco: "PAGAMENTO DE FATURA"
  });
}


// =========================
// V5.10.3 - CONCILIAÇÃO BANCÁRIA
// =========================

function normalizarTextoConciliacao_(texto) {
  var s = String(texto || "").toUpperCase();
  try {
    s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  } catch (e) {}
  return s.replace(/[^A-Z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}

function naturezaMovimentoBancoV59_(mov) {
  var valor = Number(mov.valor || 0);
  if (valor < 0) return "DEBIT";
  if (valor > 0) return "CREDIT";
  var tipo = normalizarTextoConciliacao_(mov.tipo);
  return tipo.indexOf("DEBIT") !== -1 ? "DEBIT" : "CREDIT";
}

function diferencaDiasConciliacaoV59_(dataA, dataB) {
  if (!dataA || !dataB) return 9999;
  var a = new Date(String(dataA).substring(0, 10) + "T12:00:00");
  var b = new Date(String(dataB).substring(0, 10) + "T12:00:00");
  if (isNaN(a.getTime()) || isNaN(b.getTime())) return 9999;
  return Math.abs(Math.round((a.getTime() - b.getTime()) / 86400000));
}

function lerMovimentosBancoV59_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("MovimentosBanco");
  if (!sheet || sheet.getLastRow() <= 1) return [];

  var dados = sheet.getRange(2, 1, sheet.getLastRow() - 1, 13).getValues();
  return dados.map(function(r) {
    return {
      idPluggy: String(r[0] || ""),
      conta: String(r[1] || "").trim().toUpperCase(),
      data: isoData_(r[2]),
      descricao: String(r[3] || ""),
      descricaoOriginal: String(r[4] || ""),
      valor: Number(r[5] || 0),
      tipo: String(r[6] || ""),
      categoriaPluggy: String(r[7] || ""),
      statusBanco: String(r[8] || ""),
      accountId: String(r[9] || ""),
      statusConciliacao: String(r[10] || "NOVO").trim().toUpperCase(),
      idLancamento: String(r[11] || "")
    };
  }).filter(function(m) {
    return m.statusConciliacao === "NOVO";
  });
}

function lerRegrasConciliacaoV59_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("RegrasConciliacao");
  if (!sheet || sheet.getLastRow() <= 1) return [];

  var dados = sheet.getRange(2, 1, sheet.getLastRow() - 1, 9).getValues();
  return dados.map(function(r) {
    return {
      idRegra: String(r[0] || ""),
      conta: String(r[1] || "").trim().toUpperCase(),
      padraoBanco: String(r[2] || ""),
      descricaoFluxo: String(r[3] || ""),
      tipo: String(r[4] || ""),
      categoria: String(r[5] || ""),
      acao: String(r[6] || ""),
      automatico: String(r[7] || ""),
      ativo: String(r[8] || "")
    };
  }).filter(function(regra) {
    var ativo = normalizarTextoConciliacao_(regra.ativo);
    return ativo === "SIM" || ativo === "TRUE" || ativo === "1";
  });
}

function lerLancamentosConciliacaoV59_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Lancamentos");
  if (!sheet || sheet.getLastRow() <= 1) return [];

  var dados = sheet.getRange(2, 1, sheet.getLastRow() - 1, 12).getValues();
  return dados.map(function(r) {
    return {
      data: isoData_(r[0]),
      descricao: String(r[1] || ""),
      valor: Math.abs(Number(r[2] || 0)),
      tipo: String(r[3] || ""),
      categoria: String(r[4] || ""),
      status: String(r[5] || "Projetado"),
      recorrenciaId: String(r[6] || ""),
      idLancamento: String(r[7] || ""),
      origem: String(r[8] || ""),
      chaveOrigem: String(r[9] || "")
    };
  }).filter(function(l) {
    return l.idLancamento || l.descricao;
  });
}

function lerClientesConciliacaoV59_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("RegrasClientes");
  if (!sheet || sheet.getLastRow() <= 1) return [];

  var dados = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
  var vistos = {};
  var clientes = [];
  dados.forEach(function(r) {
    var nome = String(r[0] || "").trim();
    var norm = normalizarTextoConciliacao_(nome);
    if (!nome || !norm || vistos[norm]) return;
    vistos[norm] = true;
    clientes.push({ nome: nome, norm: norm });
  });
  return clientes;
}

function textoBancoConciliacaoV59_(mov) {
  return normalizarTextoConciliacao_(
    [mov.descricao, mov.descricaoOriginal, mov.categoriaPluggy].join(" ")
  );
}

function pareceTransferenciaBancoV59_(mov) {
  var txt = textoBancoConciliacaoV59_(mov);
  return (
    txt.indexOf("TRANSFER") !== -1 ||
    txt.indexOf("PIX") !== -1 ||
    txt.indexOf("SAME PERSON") !== -1 ||
    txt.indexOf("MESMA PESSOA") !== -1 ||
    txt.indexOf("TED") !== -1
  );
}

function detectarTransferenciasInternasV59_(movimentos) {
  var paresPorId = {};
  var usados = {};
  var pares = 0;

  for (var i = 0; i < movimentos.length; i++) {
    var a = movimentos[i];
    if (usados[a.idPluggy]) continue;

    for (var j = i + 1; j < movimentos.length; j++) {
      var b = movimentos[j];
      if (usados[b.idPluggy]) continue;
      if (!a.conta || !b.conta || a.conta === b.conta) continue;
      if (a.valor === 0 || b.valor === 0 || (a.valor > 0) === (b.valor > 0)) continue;
      if (Math.abs(Math.abs(a.valor) - Math.abs(b.valor)) > 0.01) continue;
      if (diferencaDiasConciliacaoV59_(a.data, b.data) > 1) continue;
      if (!pareceTransferenciaBancoV59_(a) || !pareceTransferenciaBancoV59_(b)) continue;

      usados[a.idPluggy] = true;
      usados[b.idPluggy] = true;
      pares++;

      paresPorId[a.idPluggy] = {
        idPluggy: b.idPluggy,
        conta: b.conta,
        data: b.data,
        valor: b.valor,
        descricao: b.descricao,
        statusBanco: b.statusBanco,
        statusConciliacao: b.statusConciliacao
      };
      paresPorId[b.idPluggy] = {
        idPluggy: a.idPluggy,
        conta: a.conta,
        data: a.data,
        valor: a.valor,
        descricao: a.descricao,
        statusBanco: a.statusBanco,
        statusConciliacao: a.statusConciliacao
      };
      break;
    }
  }

  return { paresPorId: paresPorId, quantidadePares: pares };
}

function encontrarRegraConciliacaoV59_(mov, regras) {
  var txt = textoBancoConciliacaoV59_(mov);
  for (var i = 0; i < regras.length; i++) {
    var regra = regras[i];
    if (regra.conta && regra.conta !== "TODOS" && regra.conta !== mov.conta) continue;
    var tipoRegra = normalizarTextoConciliacao_(regra.tipo);
    var tipoMov = naturezaMovimentoBancoV59_(mov) === "DEBIT" ? "DESPESA" : "RECEITA";
    if (tipoRegra && tipoRegra !== tipoMov) continue;
    var padrao = normalizarTextoConciliacao_(regra.padraoBanco);
    if (padrao && txt.indexOf(padrao) !== -1) return regra;
  }
  return null;
}

function encontrarClienteConciliacaoV59_(mov, clientes) {
  if (mov.conta !== "PJ" || naturezaMovimentoBancoV59_(mov) !== "CREDIT") return null;
  var txt = textoBancoConciliacaoV59_(mov);
  for (var i = 0; i < clientes.length; i++) {
    if (clientes[i].norm && txt.indexOf(clientes[i].norm) !== -1) return clientes[i];
  }
  return null;
}

function tokensRelevantesConciliacaoV59_(texto) {
  var stop = {
    PAGAMENTO:1, RECEBIDO:1, RECEBIDA:1, EFETUADO:1, EFETUADA:1,
    ENVIADO:1, ENVIADA:1, TRANSFERENCIA:1, TRANSFER:1, PIX:1,
    BOLETO:1, BRASIL:1, LTDA:1, EIRELI:1, ME:1, SA:1, VIA:1,
    BANCO:1, NUBANK:1, CONTA:1, DEBITO:1, CREDITO:1
  };
  var norm = normalizarTextoConciliacao_(texto);
  if (!norm) return [];
  var partes = norm.split(" ");
  var vistos = {};
  var out = [];
  partes.forEach(function(t) {
    if (t.length < 4 || stop[t] || vistos[t]) return;
    vistos[t] = true;
    out.push(t);
  });
  return out;
}

function pontuarLancamentoConciliacaoV59_(mov, lanc, alvoDescricao) {
  var tipoEsperado = naturezaMovimentoBancoV59_(mov) === "DEBIT" ? "DESPESA" : "RECEITA";
  if (normalizarTextoConciliacao_(lanc.tipo) !== tipoEsperado) return null;

  var descLanc = normalizarTextoConciliacao_(lanc.descricao);
  var alvo = normalizarTextoConciliacao_(alvoDescricao);
  var textoBanco = [mov.descricao, mov.descricaoOriginal].join(" ");
  var bancoAbs = Math.abs(Number(mov.valor || 0));
  var valorLanc = Number(lanc.valor || 0);
  var diff = Math.abs(bancoAbs - valorLanc);
  var perc = valorLanc > 0 ? diff / valorLanc : 1;
  var dias = diferencaDiasConciliacaoV59_(mov.data, lanc.data);
  var statusNorm = normalizarTextoConciliacao_(lanc.status);
  if (statusNorm === "PAGO NO CARTAO") return null;
  var consolidado = statusNorm === "CONSOLIDADO";
  var lancFuturo = String(lanc.data || "") > String(mov.data || "");
  var sinalDescricao = false;
  var matchExatoDataValor = !consolidado && dias === 0 && diff <= 0.01;
  var score = 0;
  var criterio = "";

  // Quando existe regra/alias (ex.: MILA -> GAUDI), a descrição-alvo é obrigatória.
  if (alvo) {
    if (descLanc && (descLanc.indexOf(alvo) !== -1 || alvo.indexOf(descLanc) !== -1)) {
      sinalDescricao = true;
      score += 60;
      criterio = "Regra/alias + valor + data";
    } else {
      return null;
    }
  } else {
    var tokensBanco = tokensRelevantesConciliacaoV59_(textoBanco);
    var tokensLanc = tokensRelevantesConciliacaoV59_(lanc.descricao);
    var mapa = {};
    tokensLanc.forEach(function(t) { mapa[t] = true; });
    var comuns = tokensBanco.filter(function(t) { return mapa[t]; });

    if (comuns.length > 0) {
      sinalDescricao = true;
      score += 30 + Math.min(18, comuns.length * 6);
      criterio = "Descrição + valor + data";
    }

    // Regra forte para casos como MINISTÉRIO DA FAZENDA x INSS:
    // mesmo tipo + lançamento ainda aberto + MESMA DATA + MESMO VALOR.
    if (!sinalDescricao && matchExatoDataValor) {
      score += 80;
      criterio = "Valor e data exatos";
    }

    if (!sinalDescricao && !matchExatoDataValor) return null;
  }

  // Guard rails contra falsos positivos históricos.
  if (consolidado) {
    // V5.12: histórico consolidado exige evidência praticamente exata.
    // Evita falsos positivos como COVABRA de dias/valores diferentes.
    // Quando houver dúvida, o usuário usa o vínculo manual.
    if (!sinalDescricao || dias !== 0) return null;
    if (diff > 0.01) return null;
  } else if (alvo) {
    // Regra/alias pode localizar conta vencida, mas não deve pular para parcela futura distante.
    if (lancFuturo && dias > 7) return null;
    if (!lancFuturo && dias > 120) return null;
  } else if (sinalDescricao) {
    // Match genérico por nome só vale perto da data bancária.
    if (dias > 10) return null;
  } else {
    // Sem descrição, só aceitamos a combinação inequívoca de data + valor exatos.
    if (!matchExatoDataValor) return null;
  }

  if (diff <= 0.01) score += 36;
  else if (diff <= 5) score += 28;
  else if (perc <= 0.03) score += 22;
  else if (perc <= 0.10) score += 14;
  else if (perc <= 0.20) score += 6;
  else if (!alvo) return null;

  if (dias === 0) score += 30;
  else if (dias <= 2) score += 20;
  else if (dias <= 5) score += 12;
  else if (dias <= 10) score += 6;

  if (!consolidado) {
    score += 12;
    if (!lancFuturo) score += 5; // prioriza conta vencida/em aberto antes de futura
  }

  return {
    score: score,
    dias: dias,
    diferenca: Number((bancoAbs - valorLanc).toFixed(2)),
    criterio: criterio,
    lancamento: lanc
  };
}

function encontrarLancamentoConciliacaoV59_(mov, lancamentos, alvoDescricao) {
  var candidatos = [];

  for (var i = 0; i < lancamentos.length; i++) {
    var p = pontuarLancamentoConciliacaoV59_(mov, lancamentos[i], alvoDescricao || "");
    if (p) candidatos.push(p);
  }

  candidatos.sort(function(a, b) {
    if (b.score !== a.score) return b.score - a.score;
    return a.dias - b.dias;
  });

  if (!candidatos.length || candidatos[0].score < 60) return null;

  // Se o match veio APENAS de valor+data e houver empate real, não chutamos.
  if (
    candidatos.length > 1 &&
    candidatos[0].criterio === "Valor e data exatos" &&
    candidatos[1].criterio === "Valor e data exatos" &&
    candidatos[0].score === candidatos[1].score &&
    candidatos[0].dias === candidatos[1].dias
  ) {
    return null;
  }

  var melhor = candidatos[0];
  var l = melhor.lancamento;

  return {
    idLancamento: l.idLancamento,
    descricao: l.descricao,
    data: l.data,
    valor: Number(l.valor || 0),
    categoria: l.categoria || "",
    status: l.status || "",
    tipo: l.tipo || "",
    diferenca: melhor.diferenca,
    diasDistancia: melhor.dias,
    score: melhor.score,
    criterio: melhor.criterio
  };
}


function encontrarMovimentoBancoLinhaV510_(idPluggy) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("MovimentosBanco");
  if (!sh || sh.getLastRow() <= 1) throw new Error("MovimentosBanco não encontrada ou vazia.");

  var alvo = String(idPluggy || "").trim();
  if (!alvo) throw new Error("IdPluggy não informado.");

  var dados = sh.getRange(2, 1, sh.getLastRow() - 1, 13).getValues();
  for (var i = 0; i < dados.length; i++) {
    if (String(dados[i][0] || "") === alvo) {
      return {
        sheet: sh,
        linha: i + 2,
        idPluggy: alvo,
        conta: String(dados[i][1] || "").trim().toUpperCase(),
        data: isoData_(dados[i][2]),
        descricao: String(dados[i][3] || ""),
        descricaoOriginal: String(dados[i][4] || ""),
        valor: Number(dados[i][5] || 0),
        tipo: String(dados[i][6] || ""),
        categoriaPluggy: String(dados[i][7] || ""),
        statusBanco: String(dados[i][8] || ""),
        accountId: String(dados[i][9] || ""),
        statusConciliacao: String(dados[i][10] || "NOVO").trim().toUpperCase(),
        idLancamento: String(dados[i][11] || "")
      };
    }
  }
  throw new Error("Movimento bancário não encontrado: " + alvo);
}

function validarMovimentoNovoV510_(mov) {
  if (!mov || mov.statusConciliacao !== "NOVO") {
    throw new Error("Este movimento já foi tratado. Atualize a tela Banco.");
  }
}

function marcarMovimentoBancoV510_(mov, status, idLancamento, idConciliacao) {
  mov.sheet.getRange(mov.linha, 11).setValue(String(status || ""));
  mov.sheet.getRange(mov.linha, 12).setValue(idLancamento ? String(idLancamento) : "");
  if (idConciliacao !== undefined) mov.sheet.getRange(mov.linha, 14).setValue(idConciliacao ? String(idConciliacao) : "");
}

function tipoFluxoDoMovimentoV510_(mov) {
  return Number(mov.valor || 0) < 0 ? "Despesa" : "Receita";
}

function salvarRegraAprendidaBancoV510_(mov, dados, tipoFluxo) {
  if (!dados || dados.lembrar !== true) return;

  var padrao = String(dados.padraoBanco || "").trim();
  var descricaoFluxo = String(dados.descricao || "").trim();
  var categoria = String(dados.categoria || "").trim();
  if (!padrao || !descricaoFluxo || !categoria) return;

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName("RegrasConciliacao") || ss.insertSheet("RegrasConciliacao");
  garantirCabecalhos_(sh, ["IdRegra", "Conta", "PadraoBanco", "DescricaoFluxo", "Tipo", "Categoria", "Acao", "Automatico", "Ativo"]);

  var conta = String(mov.conta || "TODOS").toUpperCase();
  var padraoNorm = normalizarTextoConciliacao_(padrao);
  var tipoNorm = normalizarTextoConciliacao_(tipoFluxo);

  if (sh.getLastRow() > 1) {
    var existentes = sh.getRange(2, 1, sh.getLastRow() - 1, 9).getValues();
    for (var i = 0; i < existentes.length; i++) {
      var contaExist = String(existentes[i][1] || "").trim().toUpperCase();
      var padraoExist = normalizarTextoConciliacao_(existentes[i][2]);
      var tipoExist = normalizarTextoConciliacao_(existentes[i][4]);
      if (contaExist === conta && padraoExist === padraoNorm && tipoExist === tipoNorm) {
        sh.getRange(i + 2, 4).setValue(descricaoFluxo);
        sh.getRange(i + 2, 6).setValue(categoria);
        sh.getRange(i + 2, 7).setValue("CRIAR");
        sh.getRange(i + 2, 8).setValue("NAO");
        sh.getRange(i + 2, 9).setValue("SIM");
        return;
      }
    }
  }

  sh.appendRow([
    "REG-" + new Date().getTime(),
    conta,
    padrao,
    descricaoFluxo,
    tipoFluxo,
    categoria,
    "CRIAR",
    "NAO",
    "SIM"
  ]);
}

// V6.0.1: Lancamentos sempre atualizados, sem depender do cache ou do filtro do painel.
function obterLancamentosDisponiveisConciliacaoV601() {
  garantirEstruturaV58_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName("Lancamentos");
  if (!sh || sh.getLastRow() < 2) return [];
  var ocupados = {};
  var shItens = ss.getSheetByName("ConciliacaoBancoItens");
  if (shItens && shItens.getLastRow() > 1) {
    shItens.getRange(2, 1, shItens.getLastRow() - 1, 5).getValues().forEach(function(r) {
      if (normalizarTextoConciliacao_(r[1]) === "FLUXO" && r[2]) {
        ocupados[String(r[2])] = true;
      }
    });
  }
  var linhas = sh.getRange(2, 1, sh.getLastRow() - 1, 18).getValues();
  return linhas.map(function(r) {
    var id = String(r[7] || "").trim();
    if (!id || ocupados[id] || String(r[15] || "").trim()) return null;
    var status = String(r[5] || "Projetado").trim();
    var origem = String(r[8] || "");
    // Compras quitadas pelo cartao nao podem diminuir o saldo bancario de novo.
    if (normalizarTextoConciliacao_(status) === "PAGO NO CARTAO" || origem === "CARTAO_PLUGGY") return null;
    return {
      id: id, data: isoData_(r[0]), descricao: String(r[1] || ""),
      valor: Math.abs(Number(r[2] || 0)), tipo: String(r[3] || ""),
      categoria: String(r[4] || "Sem Categoria"), status: status
    };
  }).filter(function(l) { return !!l; });
}

function idConciliacaoBancoV515_() {
  return "CONC-" + new Date().getTime() + "-" + String(Math.floor(Math.random() * 900) + 100);
}

function ratearValorConciliacaoV602_(valores, totalBanco) {
  var centavos = valores.map(function(v) {
    var n = Math.round(Number(v) * 100);
    if (!Number.isSafeInteger(n) || n < 0) throw new Error("Valor do fluxo inválido.");
    return n;
  });
  var alvo = Math.round(Number(totalBanco) * 100);
  var total = centavos.reduce(function(a,b) { return a+b; }, 0);
  if (!Number.isSafeInteger(alvo) || alvo < 0 || !Number.isSafeInteger(total) || total <= 0)
    throw new Error("Não é possível ratear sobre um total previsto zerado ou inválido.");
  var acumulado = 0;
  var distribuido = 0;
  return centavos.map(function(v, i) {
    acumulado += v;
    var limite = i === centavos.length - 1 ? alvo : Math.round(alvo * (acumulado / total));
    var atual = limite - distribuido;
    distribuido = limite;
    return atual / 100;
  });
}

function conciliarGrupoBancoV515(dados) {
  garantirEstruturaV58_();
  dados = dados || {};

  var bancoReq = Array.isArray(dados.banco) ? dados.banco : [];
  var fluxoReq = Array.isArray(dados.fluxo) ? dados.fluxo : [];
  if (!bancoReq.length) throw new Error("Selecione pelo menos um movimento do banco.");
  if (!fluxoReq.length) throw new Error("Selecione pelo menos um lançamento do fluxo.");

  var vistosBanco = {};
  var vistosFluxo = {};
  var movimentos = [];
  var lancamentos = [];
  var tipoEsperado = "";

  bancoReq.forEach(function(item) {
    var idPluggy = String((item && (item.idPluggy || item.id)) || "").trim();
    if (!idPluggy) throw new Error("Movimento bancário sem identificador.");
    if (vistosBanco[idPluggy]) throw new Error("Movimento bancário repetido no grupo: " + idPluggy);
    vistosBanco[idPluggy] = true;

    var mov = encontrarMovimentoBancoLinhaV510_(idPluggy);
    validarMovimentoNovoV510_(mov);

    var tipo = tipoFluxoDoMovimentoV510_(mov);
    if (!tipoEsperado) tipoEsperado = tipo;
    if (normalizarTextoConciliacao_(tipo) !== normalizarTextoConciliacao_(tipoEsperado)) {
      throw new Error("Não é possível misturar entradas e saídas na mesma conciliação.");
    }

    movimentos.push({
      mov: mov,
      valor: Math.abs(Number(mov.valor || 0))
    });
  });

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var shLanc = ss.getSheetByName("Lancamentos");
  var shConc = ss.getSheetByName("ConciliacoesBanco");
  var shItens = ss.getSheetByName("ConciliacaoBancoItens");

  var vinculadosFluxo = {};
  if (shItens && shItens.getLastRow() > 1) {
    var hist = shItens.getRange(2, 1, shItens.getLastRow() - 1, 5).getValues();
    hist.forEach(function(r) {
      if (normalizarTextoConciliacao_(r[1]) === "FLUXO" && r[2]) {
        vinculadosFluxo[String(r[2])] = true;
      }
    });
  }

  fluxoReq.forEach(function(item) {
    var idLancamento = String((item && (item.idLancamento || item.id)) || "").trim();
    if (!idLancamento) throw new Error("Lançamento do fluxo sem identificador.");
    if (vistosFluxo[idLancamento]) throw new Error("Lançamento repetido no grupo: " + idLancamento);
    vistosFluxo[idLancamento] = true;
    if (vinculadosFluxo[idLancamento]) {
      throw new Error("O lançamento " + idLancamento + " já participa de outra conciliação bancária.");
    }

    var linhaLanc = encontrarLinhaPorId_(shLanc, idLancamento, COL_LANC_ID);
    if (linhaLanc < 2) throw new Error("Lançamento não encontrado: " + idLancamento);

    var linha = shLanc.getRange(linhaLanc, 1, 1, 18).getValues()[0];
    var tipoLanc = String(linha[3] || "").trim();
    if (normalizarTextoConciliacao_(tipoLanc) !== normalizarTextoConciliacao_(tipoEsperado)) {
      throw new Error("Há lançamento do fluxo com tipo incompatível com o grupo bancário.");
    }

    if (normalizarTextoConciliacao_(linha[5]) === "PAGO NO CARTAO") throw new Error("Despesa ja paga no cartao; concilie a fatura, nao a compra.");
    if (String(linha[15] || "").trim()) {
      throw new Error("O lançamento " + idLancamento + " já possui vínculo bancário.");
    }

    lancamentos.push({
      idLancamento: idLancamento,
      linhaLanc: linhaLanc,
      linha: linha,
      valor: Math.abs(Number(linha[2] || 0))
    });
  });

  // Pagamento de fatura não é rateio de despesa: preserva o saldo a vencer.
  var faturas = lancamentos.filter(function(x){return ehPrevisaoFaturaV609_(x.linha);});
  var saldoFaturaRestante = 0, faturaParcial = null;
  if (faturas.length) {
    if (movimentos.length !== 1 || lancamentos.length !== 1 || !parecePagamentoCartaoV513_(movimentos[0].mov))
      throw new Error("Selecione um pagamento de cartão e uma única previsão da fatura correta.");
    var alvo = faturas[0];
    validarFaturaSelecionadaV609_(alvo.linha, movimentos[0].mov);
    var calc = calcularBaixaFaturaV609_(alvo.valor,movimentos[0].valor);
    saldoFaturaRestante = calc.restante;
    if (saldoFaturaRestante > 0) {
      faturaParcial = {original:alvo.linha.slice(), alvo:alvo, restante:saldoFaturaRestante, pago:calc.pago};
      // O lançamento consolidado será somente o valor efetivamente pago.
      alvo.valor = calc.pago;
      alvo.linha[2] = calc.pago;
      alvo.linha[12] = calc.pago;
      alvo.linha[9] = String(alvo.linha[9]) + "|PAGO|" + movimentos[0].mov.idPluggy;
    }
  } else if (movimentos.some(function(x){return parecePagamentoCartaoV513_(x.mov);}) && previsoesFaturaAbertasV609_().length) {
    throw new Error("Pagamento de cartão deve ser conciliado com uma previsão de fatura existente.");
  }
  var totalBanco = movimentos.reduce(function(s, x) { return s + x.valor; }, 0);
  var totalFluxo = lancamentos.reduce(function(s, x) { return s + x.valor; }, 0);
  totalBanco = Number(totalBanco.toFixed(2));
  totalFluxo = Number(totalFluxo.toFixed(2));
  var diferenca = Number((totalBanco - totalFluxo).toFixed(2));
  // A conciliacao 1:1 anterior continua ajustando apenas seu proprio lancamento.
  var ajusteUnitario = dados.ajustarValorRealizado === true &&
    movimentos.length === 1 && lancamentos.length === 1;

  // Ajuste manual confirmado: preserva o previsto e rateia o realizado pelo banco.
  // O modo complementar anterior permanece disponível para valores não previstos.
  var ajusteGrupo = !ajusteUnitario && diferenca !== 0 &&
    (dados.ratearDiferenca === true || Math.abs(diferenca) <= 0.01);
  var valoresRateados = ajusteGrupo ? ratearValorConciliacaoV602_(lancamentos.map(function(x) { return x.valor; }), totalBanco) : null;
  var complementar = null;
  if (Math.abs(diferenca) > 0.01 && !ajusteUnitario && !ajusteGrupo) {
    if (diferenca < 0) {
      throw new Error("O fluxo excede o banco em R$ " + Math.abs(diferenca).toFixed(2) +
        ". Revise os itens; um complemento negativo nao e permitido.");
    }
    var complementoReq = dados.lancamentoDiferenca || {};
    var descComplemento = String(complementoReq.descricao || "").trim();
    var categoriaComplemento = String(complementoReq.categoria || "").trim();
    if (!descComplemento || !categoriaComplemento) {
      throw new Error("Informe descricao e categoria para registrar a diferenca de R$ " + diferenca.toFixed(2) + ".");
    }
    var shCategorias = ss.getSheetByName("Categorias");
    var categoriasValidas = shCategorias && shCategorias.getLastRow() > 1
      ? shCategorias.getRange(2, 1, shCategorias.getLastRow() - 1, 1).getValues().map(function(r) { return String(r[0] || "").trim(); })
      : [];
    if (categoriasValidas.indexOf(categoriaComplemento) === -1) {
      throw new Error("Categoria do complemento nao encontrada; recarregue os dados.");
    }
    complementar = { descricao: descComplemento, categoria: categoriaComplemento, valor: diferenca };
  }

  var idConciliacao = idConciliacaoBancoV515_();
  var agora = new Date();
  // O caixa deve reconhecer o dia em que o dinheiro entrou/saiu, e nao o vencimento.
  // Na conciliacao N:N, considera-se a ultima data de liquidacao do grupo.
  var dataEfetivaBanco = movimentos.reduce(function(ultima, item) {
    var dataMov = String(item.mov.data || "");
    return dataMov > ultima ? dataMov : ultima;
  }, "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataEfetivaBanco)) {
    throw new Error("Data bancaria invalida; conciliacao nao realizada.");
  }
  var observacao = String(dados.observacao || "Conciliação bancária N:N").trim();
  if (ajusteGrupo) observacao += " | Rateio proporcional: previsto R$ " + totalFluxo.toFixed(2) +
    " | realizado R$ " + totalBanco.toFixed(2) + " | diferença R$ " + diferenca.toFixed(2);

  // Completa o grupo com a parte que saiu/entrou do banco mas nao estava prevista.
  if (complementar) {
    var idExtra = gerarIdNumerico_();
    var linhaExtra = [
      new Date(dataEfetivaBanco + "T12:00:00"),
      complementar.descricao, complementar.valor, tipoEsperado, complementar.categoria,
      "Em Aberto", "", idExtra, "BANCO_DIFERENCA", "CONC_DIFF|" + idConciliacao,
      "", "BANCO", complementar.valor, "", "", "", "", ""
    ];
    shLanc.appendRow(linhaExtra);
    lancamentos.push({
      idLancamento: String(idExtra), linhaLanc: shLanc.getLastRow(),
      linha: linhaExtra, valor: complementar.valor
    });
    observacao += " | Complemento: " + complementar.descricao +
      " | R$ " + complementar.valor.toFixed(2);
  }

  if (faturaParcial) {
    // Mantém o mesmo ciclo aberto com novo ID; a parcela paga guarda sua
    // data original e seu próprio vínculo bancário, sem duplicar a saída.
    var restante = faturaParcial.original.slice();
    restante[2] = faturaParcial.restante;
    restante[7] = gerarIdNumerico_();
    restante[12] = faturaParcial.restante;
    restante[13] = ""; restante[14] = ""; restante[15] = ""; restante[16] = "";
    shLanc.appendRow(restante);
    observacao += " | Fatura parcial: pago R$ " + faturaParcial.pago.toFixed(2) +
      "; saldo R$ " + faturaParcial.restante.toFixed(2);
  }
  shConc.appendRow([
    idConciliacao,
    agora,
    "CONCILIADO",
    tipoEsperado,
    totalBanco,
    Number((totalFluxo + (complementar ? complementar.valor : 0)).toFixed(2)),
    complementar ? 0 : ((ajusteUnitario || ajusteGrupo) ? diferenca : 0),
    observacao
  ]);

  var itens = [];
  movimentos.forEach(function(x) {
    itens.push([idConciliacao, "BANCO", x.mov.idPluggy, x.valor, agora]);
  });
  lancamentos.forEach(function(x) {
    itens.push([idConciliacao, "FLUXO", x.idLancamento, x.valor, agora]);
  });
  if (itens.length) {
    shItens.getRange(shItens.getLastRow() + 1, 1, itens.length, 5).setValues(itens);
  }

  lancamentos.forEach(function(x, indice) {
    var linha = x.linha;
    var dataOriginal = isoData_(linha[0]);

    if (linha[12] === "" || linha[12] === null) linha[12] = x.valor;
    var valorRealizado = ajusteUnitario ? totalBanco : (ajusteGrupo ? valoresRateados[indice] : x.valor);
    linha[13] = valorRealizado;
    linha[14] = (ajusteUnitario || ajusteGrupo) ? Number((valorRealizado - x.valor).toFixed(2)) : 0;
    // Valor alimenta o caixa; ValorPrevisto (coluna 13) preserva a previsao original.
    if (ajusteUnitario || ajusteGrupo) linha[2] = valorRealizado;
    linha[15] = movimentos.length === 1
      ? movimentos[0].mov.idPluggy
      : "GRUPO:" + idConciliacao;
    linha[16] = agora;
    if (!linha[17] && dataOriginal) linha[17] = dataOriginal;
    linha[0] = new Date(dataEfetivaBanco + "T12:00:00");
    linha[5] = "Consolidado";

    shLanc.getRange(x.linhaLanc, 1, 1, 18).setValues([linha]);
  });

  movimentos.forEach(function(x) {
    var idLancCompat = lancamentos.length === 1 ? lancamentos[0].idLancamento : "";
    marcarMovimentoBancoV510_(x.mov, "CONCILIADO", idLancCompat, idConciliacao);
  });

  registrarLog_(
    "BANCO_CONCILIACAO_NN",
    idConciliacao,
    movimentos.length + " banco x " + lancamentos.length + " fluxo | total=" + totalBanco
  );
  if (complementar) {
    registrarLog_("BANCO_DIFERENCA_NN", idConciliacao,
      "Complemento R$ " + complementar.valor.toFixed(2) +
      " | descricao=" + complementar.descricao + " | categoria=" + complementar.categoria);
  }
  if (ajusteGrupo) {
    registrarLog_("BANCO_AJUSTE_VALOR_NN", idConciliacao,
      "Rateio | previsto=" + totalFluxo.toFixed(2) + " | realizado=" + totalBanco.toFixed(2) +
      " | diferenca=" + diferenca.toFixed(2));
  }
  if (ajusteUnitario && Math.abs(diferenca) > 0.01) {
    registrarLog_("BANCO_AJUSTE_VALOR_1A1", idConciliacao,
      "Lançamento " + lancamentos[0].idLancamento +
      " | previsto=" + totalFluxo.toFixed(2) +
      " | realizado=" + totalBanco.toFixed(2) +
      " | diferenca=" + diferenca.toFixed(2));
  }

  return "Conciliação " + idConciliacao + " concluída: " +
    movimentos.length + " banco ↔ " + lancamentos.length + " fluxo." +
    (complementar ? " Complemento de R$ " + complementar.valor.toFixed(2) + " criado e conciliado." : "") +
    (ajusteGrupo ? " Diferença de R$ " + diferenca.toFixed(2) + " rateada; total realizado R$ " + totalBanco.toFixed(2) + "." : "") +
    (faturaParcial ? " Saldo da fatura mantido em R$ " + saldoFaturaRestante.toFixed(2) + "." : "");
}

function conciliarMovimentoBancoV510(dados) {
  garantirEstruturaV58_();
  dados = dados || {};

  var mov = encontrarMovimentoBancoLinhaV510_(dados.idPluggy);
  validarMovimentoNovoV510_(mov);

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var shLanc = ss.getSheetByName("Lancamentos");
  var linhaLanc = encontrarLinhaPorId_(shLanc, dados.idLancamento, COL_LANC_ID);
  if (linhaLanc < 2) throw new Error("Lançamento sugerido não foi encontrado.");

  var linha = shLanc.getRange(linhaLanc, 1, 1, 18).getValues()[0];
  var tipoEsperado = tipoFluxoDoMovimentoV510_(mov);
  var tipoLanc = String(linha[3] || "").trim();
  if (normalizarTextoConciliacao_(tipoLanc) !== normalizarTextoConciliacao_(tipoEsperado)) {
    throw new Error("Tipo incompatível entre banco e lançamento.");
  }

  var mensagem = conciliarGrupoBancoV515({
    banco: [{ idPluggy: mov.idPluggy }],
    fluxo: [{ idLancamento: dados.idLancamento }],
    observacao: "Conciliação 1:1",
    ajustarValorRealizado: true
  });

  if (dados.lembrar === true) {
    salvarRegraAprendidaBancoV510_(mov, {
      lembrar: true,
      padraoBanco: dados.padraoBanco,
      descricao: String(linha[1] || ""),
      categoria: String(linha[4] || "")
    }, tipoEsperado);
  }

  return mensagem;
}

function criarLancamentoBancoV510(dados) {
  garantirEstruturaV58_();
  dados = dados || {};

  var mov = encontrarMovimentoBancoLinhaV510_(dados.idPluggy);
  validarMovimentoNovoV510_(mov);

  if (parecePagamentoCartaoV513_(mov) && previsoesFaturaAbertasV609_().length) {
    throw new Error("Há previsão de fatura em aberto. Selecione o ciclo e concilie o pagamento em vez de criar outra despesa.");
  }
  var descricao = String(dados.descricao || "").trim();
  var categoria = String(dados.categoria || "").trim();
  if (!descricao) throw new Error("Informe a descrição do lançamento.");
  if (!categoria) throw new Error("Escolha a categoria.");

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var shLanc = ss.getSheetByName("Lancamentos");
  var chave = "BANCO|" + mov.idPluggy;

  if (shLanc.getLastRow() > 1) {
    var chaves = shLanc.getRange(2, COL_LANC_CHAVE, shLanc.getLastRow() - 1, 1).getValues();
    for (var i = 0; i < chaves.length; i++) {
      if (String(chaves[i][0] || "") === chave) {
        throw new Error("Este movimento já possui lançamento criado no fluxo.");
      }
    }
  }

  var id = gerarIdNumerico_();
  var valorBanco = Math.abs(Number(mov.valor || 0));
  var tipoFluxo = tipoFluxoDoMovimentoV510_(mov);
  var linhaCriada = shLanc.getLastRow() + 1;

  shLanc.appendRow([
    new Date(mov.data + "T12:00:00"),
    descricao,
    valorBanco,
    tipoFluxo,
    categoria,
    "Em Aberto",
    "",
    id,
    "BANCO",
    chave,
    "",
    "BANCO",
    valorBanco,
    "",
    "",
    "",
    "",
    ""
  ]);

  try {
    conciliarGrupoBancoV515({
      banco: [{ idPluggy: mov.idPluggy }],
      fluxo: [{ idLancamento: id }],
      observacao: "Lançamento criado a partir do banco"
    });
  } catch (e) {
    var atual = shLanc.getRange(linhaCriada, COL_LANC_ID).getValue();
    if (String(atual || "") === String(id)) shLanc.deleteRow(linhaCriada);
    throw e;
  }

  salvarRegraAprendidaBancoV510_(mov, dados, tipoFluxo);
  registrarLog_("BANCO_NOVO_LANCAMENTO", id, mov.idPluggy + " | " + descricao + " | " + valorBanco);

  return tipoFluxo + " criada e conciliada: " + descricao;
}

function ignorarMovimentoBancoV510(idPluggy) {
  var mov = encontrarMovimentoBancoLinhaV510_(idPluggy);
  validarMovimentoNovoV510_(mov);
  marcarMovimentoBancoV510_(mov, "IGNORADO", "");
  registrarLog_("BANCO_IGNORADO", mov.idPluggy, mov.conta + " | " + mov.descricao);
  return "Movimento ignorado.";
}

function confirmarTransferenciaBancoV510(dados) {
  dados = dados || {};
  var a = encontrarMovimentoBancoLinhaV510_(dados.idPluggy);
  var b = encontrarMovimentoBancoLinhaV510_(dados.idPar);

  validarMovimentoNovoV510_(a);
  validarMovimentoNovoV510_(b);

  if (!a.conta || !b.conta || a.conta === b.conta) {
    throw new Error("As duas pontas precisam ser PF e PJ.");
  }
  if ((a.valor > 0) === (b.valor > 0)) {
    throw new Error("As duas pontas precisam ter sinais opostos.");
  }
  if (Math.abs(Math.abs(a.valor) - Math.abs(b.valor)) > 0.01) {
    throw new Error("Os valores da transferência não conferem.");
  }
  if (diferencaDiasConciliacaoV59_(a.data, b.data) > 1) {
    throw new Error("As datas estão distantes demais para transferência interna.");
  }

  marcarMovimentoBancoV510_(a, "TRANSFERENCIA_INTERNA", "");
  marcarMovimentoBancoV510_(b, "TRANSFERENCIA_INTERNA", "");

  registrarLog_("BANCO_TRANSFERENCIA_INTERNA", a.idPluggy, a.conta + " <-> " + b.conta + " | " + Math.abs(a.valor));
  return "Transferência interna PF ↔ PJ confirmada.";
}



function conciliarMovimentosBancoLoteV5101(dados) {
  dados = dados || {};
  var itens = Array.isArray(dados.itens) ? dados.itens : [];
  if (!itens.length) throw new Error("Nenhum movimento confirmado para conciliar.");

  var processados = [];
  var falhas = [];

  itens.forEach(function(item) {
    try {
      var mensagem = conciliarMovimentoBancoV510({
        idPluggy: item.idPluggy,
        idLancamento: item.idLancamento
      });
      processados.push({
        idPluggy: String(item.idPluggy || ""),
        mensagem: mensagem
      });
    } catch (e) {
      falhas.push({
        idPluggy: String(item.idPluggy || ""),
        erro: e && e.message ? e.message : String(e)
      });
    }
  });

  return {
    processados: processados.length,
    erros: falhas.length,
    detalhes: processados,
    falhas: falhas
  };
}



function processarMovimentosBancoLoteV5102(dados) {
  dados = dados || {};
  var itens = Array.isArray(dados.itens) ? dados.itens : [];
  if (!itens.length) throw new Error("Nenhum movimento confirmado para processar.");

  var processados = [];
  var falhas = [];

  itens.forEach(function(item) {
    try {
      var acao = String(item.acao || "").trim().toUpperCase();
      var mensagem = "";

      if (acao === "CONCILIAR") {
        mensagem = conciliarMovimentoBancoV510({
          idPluggy: item.idPluggy,
          idLancamento: item.idLancamento,
          lembrar: item.lembrar === true,
          padraoBanco: item.padraoBanco
        });
      } else if (acao === "TRANSFERENCIA") {
        mensagem = confirmarTransferenciaBancoV510({
          idPluggy: item.idPluggy,
          idPar: item.idPar
        });
      } else if (acao === "CRIAR") {
        mensagem = criarLancamentoBancoV510({
          idPluggy: item.idPluggy,
          descricao: item.descricao,
          categoria: item.categoria,
          lembrar: item.lembrar === true,
          padraoBanco: item.padraoBanco
        });
      } else if (acao === "PAGAMENTO_CARTAO") {
        mensagem = registrarPagamentoCartaoV513({ idPluggy: item.idPluggy });
      } else {
        throw new Error("Ação não reconhecida: " + acao);
      }

      processados.push({
        idPluggy: String(item.idPluggy || ""),
        acao: acao,
        mensagem: mensagem
      });
    } catch (e) {
      falhas.push({
        idPluggy: String(item.idPluggy || ""),
        acao: String(item.acao || ""),
        erro: e && e.message ? e.message : String(e)
      });
    }
  });

  return {
    processados: processados.length,
    erros: falhas.length,
    detalhes: processados,
    falhas: falhas
  };
}



function obterStatusPluggyV5103_() {
  var props = PropertiesService.getScriptProperties();
  var clientId = props.getProperty("PLUGGY_CLIENT_ID");
  var clientSecret = props.getProperty("PLUGGY_CLIENT_SECRET");
  var itens = [
    { conta: "PF", itemId: props.getProperty("PLUGGY_ITEM_ID_PF") },
    { conta: "PJ", itemId: props.getProperty("PLUGGY_ITEM_ID_PJ") }
  ];

  if (!clientId || !clientSecret) {
    return {
      erro: "Credenciais Pluggy não configuradas.",
      itens: []
    };
  }

  var authResp = UrlFetchApp.fetch("https://api.pluggy.ai/auth", {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({
      clientId: clientId,
      clientSecret: clientSecret
    }),
    muteHttpExceptions: true
  });

  if (authResp.getResponseCode() < 200 || authResp.getResponseCode() >= 300) {
    return {
      erro: "Falha ao consultar autenticação Pluggy.",
      itens: []
    };
  }

  var auth = JSON.parse(authResp.getContentText() || "{}");
  var apiKey = auth.apiKey;
  if (!apiKey) {
    return {
      erro: "Pluggy não devolveu apiKey.",
      itens: []
    };
  }

  var saida = [];

  itens.forEach(function(item) {
    if (!item.itemId) return;

    try {
      var resp = UrlFetchApp.fetch(
        "https://api.pluggy.ai/items/" + encodeURIComponent(item.itemId),
        {
          method: "get",
          headers: { "X-API-KEY": apiKey },
          muteHttpExceptions: true
        }
      );

      var code = resp.getResponseCode();
      if (code < 200 || code >= 300) {
        saida.push({
          conta: item.conta,
          erro: "HTTP " + code
        });
        return;
      }

      var dados = JSON.parse(resp.getContentText() || "{}");
      var ultima = dados.lastUpdatedAt || "";
      var proxima = dados.nextAutoSyncAt || "";
      var proximaEstimada = false;

      // No conector MeuPluggy, o item proxy normalmente retorna
      // nextAutoSyncAt = null. Nesse caso usamos lastUpdatedAt + 24h30
      // apenas como estimativa visual.
      if (!proxima && ultima) {
        var dt = new Date(ultima);
        if (!isNaN(dt.getTime())) {
          proxima = new Date(dt.getTime() + (24 * 60 + 30) * 60 * 1000).toISOString();
          proximaEstimada = true;
        }
      }

      saida.push({
        conta: item.conta,
        status: String(dados.status || ""),
        executionStatus: String(dados.executionStatus || ""),
        lastUpdatedAt: ultima,
        nextAutoSyncAt: proxima,
        proximaEstimada: proximaEstimada,
        consentExpiresAt: dados.consentExpiresAt || "",
        codigoErro: String((dados.error || {}).code || "")
      });
    } catch (e) {
      saida.push({
        conta: item.conta,
        erro: e && e.message ? e.message : String(e)
      });
    }
  });

  var agoraMs = Date.now();
  saida.forEach(function(x) { diagnosticarItemPluggyV601_(x, agoraMs); });
  var timestamps = saida
    .map(function(x) {
      var t = x.lastUpdatedAt ? new Date(x.lastUpdatedAt).getTime() : NaN;
      return isNaN(t) ? null : t;
    })
    .filter(function(t) { return t !== null; });

  var referencia = "";
  var idadeHoras = null;
  var proximaEsperada = "";

  if (timestamps.length) {
    // V5.10.4:
    // próxima provável = sincronização MAIS RECENTE entre PF/PJ
    // + 24 horas + 30 minutos de margem.
    var maxTs = Math.max.apply(null, timestamps);
    referencia = new Date(maxTs).toISOString();
    idadeHoras = Math.max(0, (new Date().getTime() - maxTs) / 3600000);
    proximaEsperada = new Date(maxTs + (24 * 60 + 30) * 60 * 1000).toISOString();
  }

  var previsoes = saida.map(function(x) { return x.nextAutoSyncAt ? Date.parse(x.nextAutoSyncAt) : NaN; }).filter(function(t) { return isFinite(t); });
  return {
    itens: saida,
    referenciaAtualizacao: referencia,
    idadeHoras: idadeHoras,
    proximaEsperadaAt: previsoes.length ? new Date(Math.min.apply(null, previsoes)).toISOString() : "",
    stale24h: saida.some(function(x) { return x.atrasado; }),
    temProblema: saida.some(function(x) { return !!x.alerta; }),
    consultadoEm: new Date(agoraMs).toISOString()
  };
}




function diagnosticarItemPluggyV601_(x, agora) {
  var ultima = Date.parse(x.lastUpdatedAt || "");
  var prevista = Date.parse(x.nextAutoSyncAt || "");
  var vence = Date.parse(x.consentExpiresAt || "");
  var st = String(x.status || "").toUpperCase();
  var exec = String(x.executionStatus || "").toUpperCase();
  var erro = String(x.codigoErro || "").toUpperCase();
  x.idadeHoras = isFinite(ultima) ? Math.max(0, (agora - ultima) / 3600000) : null;
  x.atrasoMinutos = isFinite(prevista) ? Math.max(0, Math.floor((agora - prevista) / 60000)) : null;
  x.atrasado = isFinite(prevista) && agora >= prevista;
  x.alerta = "";
  x.diagnostico = "Sem alerta";
  if (x.erro) {
    x.alerta = "CONSULTA";
    x.diagnostico = "Falha ao consultar a Pluggy";
  } else if ((isFinite(vence) && agora >= vence) || [exec, erro].some(function(c) { return c === "USER_AUTHORIZATION_EXPIRED" || c === "CONSENT_EXPIRED"; })) {
    x.alerta = "AUTORIZACAO";
    x.diagnostico = "Autorização vencida. Renove a conexão.";
  } else if (st === "LOGIN_ERROR" || st === "WAITING_USER_INPUT" || st === "WAITING_USER_ACTION" || exec === "USER_AUTHORIZATION_PENDING") {
    x.alerta = "INTERACAO";
    x.diagnostico = "Conexão requer ação do usuário. Confira no Meu Pluggy.";
  } else if (st === "OUTDATED" || exec === "ERROR" || exec === "CONNECTION_ERROR" || exec === "SITE_NOT_AVAILABLE") {
    x.alerta = "CONEXAO";
    x.diagnostico = "Falha de sincronização na Pluggy ou no banco.";
  } else if (st === "UPDATING" && (!x.atrasado || x.atrasoMinutos < 120)) {
    x.diagnostico = "Sincronização em andamento.";
  } else if (x.atrasado) {
    x.alerta = "ATRASO";
    x.diagnostico = x.proximaEstimada ? "Janela estimada ultrapassada. Confira o Meu Pluggy." : "Horário de sincronização informado ultrapassado.";
  } else if (!isFinite(ultima)) {
    x.alerta = "SEM_DATA";
    x.diagnostico = "Pluggy não informou a última sincronização.";
  } else if (exec === "PARTIAL_SUCCESS" || st === "PARTIAL_SUCCESS") {
    x.alerta = "PARCIAL";
    x.diagnostico = "Sincronização parcial. Alguns dados podem estar faltando.";
  }
  return x;
}

function notificarDiagnosticoPluggyV601_(status, props) {
  (status.itens || []).forEach(function(x) {
    var prop = "MONITOR_PLUGGY_ALERTA_V601_" + x.conta;
    if (!x.alerta) {
      props.deleteProperty(prop);
      return;
    }
    var chave = [x.alerta, x.alerta === "ATRASO" ? x.lastUpdatedAt : "", x.alerta === "AUTORIZACAO" ? x.consentExpiresAt : "", x.codigoErro || ""].join("|");
    if (props.getProperty(prop) === chave) return;
    var corpo = x.diagnostico;
    var dt = Date.parse(x.lastUpdatedAt || "");
    if (isFinite(dt)) corpo += " Última: " + Utilities.formatDate(new Date(dt), "America/Sao_Paulo", "dd/MM HH:mm") + ".";
    if (x.atrasado && x.atrasoMinutos !== null) corpo += " Atraso: " + Math.floor(x.atrasoMinutos / 60) + "h" + ("0" + x.atrasoMinutos % 60).slice(-2) + ".";
    if (x.codigoErro || x.executionStatus || x.erro) corpo += " (" + String(x.codigoErro || x.executionStatus || x.erro).slice(0, 100) + ")";
    var push = enviarPushOneSignalV511_("⚠️ Pluggy " + x.conta + ": " + (x.alerta === "ATRASO" ? "atraso" : "verificar conexão"), corpo, { tipo: "PLUGGY_DIAGNOSTICO", conta: x.conta, motivo: x.alerta });
    if (push && push.enviado) props.setProperty(prop, chave);
  });
}

// =========================
// V5.12 - SINCRONIZAÇÃO MANUAL PLUGGY
// =========================

function obterApiKeyPluggyV512_() {
  var props = PropertiesService.getScriptProperties();
  var clientId = String(props.getProperty("PLUGGY_CLIENT_ID") || "").trim();
  var clientSecret = String(props.getProperty("PLUGGY_CLIENT_SECRET") || "").trim();

  if (!clientId || !clientSecret) {
    throw new Error("Credenciais Pluggy não configuradas.");
  }

  var resp = UrlFetchApp.fetch("https://api.pluggy.ai/auth", {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({
      clientId: clientId,
      clientSecret: clientSecret
    }),
    muteHttpExceptions: true
  });

  var code = resp.getResponseCode();
  var txt = resp.getContentText() || "";
  if (code < 200 || code >= 300) {
    throw new Error("Falha ao autenticar na Pluggy. HTTP " + code);
  }

  var json = JSON.parse(txt || "{}");
  if (!json.apiKey) throw new Error("Pluggy não devolveu apiKey.");
  return json.apiKey;
}

function consultarItemPluggyV512_(apiKey, itemId) {
  var resp = UrlFetchApp.fetch(
    "https://api.pluggy.ai/items/" + encodeURIComponent(itemId),
    {
      method: "get",
      headers: { "X-API-KEY": apiKey },
      muteHttpExceptions: true
    }
  );

  var code = resp.getResponseCode();
  var txt = resp.getContentText() || "";
  if (code < 200 || code >= 300) {
    return { ok: false, http: code, erro: txt || ("HTTP " + code) };
  }

  var json = JSON.parse(txt || "{}");
  return {
    ok: true,
    status: String(json.status || ""),
    executionStatus: String(json.executionStatus || ""),
    lastUpdatedAt: String(json.lastUpdatedAt || json.updatedAt || ""),
    error: json.error || null,
    raw: json
  };
}

function erroPluggyV512_(texto) {
  var json = {};
  try { json = JSON.parse(String(texto || "{}")); } catch (e) {}

  var codigo = String(
    json.codeDescription ||
    json.code ||
    (json.error && (json.error.codeDescription || json.error.code)) ||
    ""
  );

  var mensagem = String(
    json.message ||
    (json.error && json.error.message) ||
    texto ||
    ""
  );

  return {
    codigo: codigo,
    mensagem: mensagem
  };
}

function atualizarPluggyAgoraV512() {
  var props = PropertiesService.getScriptProperties();
  var itens = [
    { conta: "PF", itemId: String(props.getProperty("PLUGGY_ITEM_ID_PF") || "").trim() },
    { conta: "PJ", itemId: String(props.getProperty("PLUGGY_ITEM_ID_PJ") || "").trim() }
  ].filter(function(x) { return !!x.itemId; });

  if (!itens.length) throw new Error("Nenhum Item PF/PJ configurado na Pluggy.");

  var apiKey = obterApiKeyPluggyV512_();
  var resultados = [];
  var pendentes = [];

  itens.forEach(function(item) {
    var antes = consultarItemPluggyV512_(apiKey, item.itemId);
    var ultimaAntes = antes.ok ? String(antes.lastUpdatedAt || "") : "";

    var resp = UrlFetchApp.fetch(
      "https://api.pluggy.ai/items/" + encodeURIComponent(item.itemId),
      {
        method: "patch",
        contentType: "application/json",
        headers: { "X-API-KEY": apiKey },
        payload: "{}",
        muteHttpExceptions: true
      }
    );

    var http = resp.getResponseCode();
    var txt = resp.getContentText() || "";
    var erro = erroPluggyV512_(txt);
    var codigo = normalizarTextoConciliacao_(erro.codigo);

    if (http >= 200 && http < 300) {
      var registro = {
        conta: item.conta,
        itemId: item.itemId,
        solicitado: true,
        concluido: false,
        ultimaAntes: ultimaAntes,
        http: http,
        mensagem: "Sincronização solicitada."
      };
      resultados.push(registro);
      pendentes.push(registro);
      return;
    }

    if (
      codigo.indexOf("ITEM ALREADY UPDATING") !== -1 ||
      codigo.indexOf("ITEM IS ALREADY UPDATING") !== -1 ||
      normalizarTextoConciliacao_(erro.mensagem).indexOf("ALREADY UPDATING") !== -1
    ) {
      var atualizando = {
        conta: item.conta,
        itemId: item.itemId,
        solicitado: false,
        jaAtualizando: true,
        concluido: false,
        ultimaAntes: ultimaAntes,
        http: http,
        mensagem: "Já havia uma sincronização em andamento."
      };
      resultados.push(atualizando);
      pendentes.push(atualizando);
      return;
    }

    if (
      http === 409 ||
      codigo.indexOf("CLIENT IS UPDATING BEFORE ALLOWED FREQUENCY") !== -1
    ) {
      resultados.push({
        conta: item.conta,
        itemId: item.itemId,
        solicitado: false,
        concluido: false,
        limite: true,
        http: http,
        codigo: erro.codigo || "",
        mensagem: erro.mensagem || "A Pluggy ainda não liberou uma nova atualização por API para este Item."
      });
      return;
    }

    resultados.push({
      conta: item.conta,
      itemId: item.itemId,
      solicitado: false,
      concluido: false,
      erro: true,
      http: http,
      codigo: erro.codigo || "",
      mensagem: erro.mensagem || ("Falha ao atualizar Item. HTTP " + http)
    });
  });

  // Espera até ~50 s para tentar entregar a atualização completa na mesma ação.
  // Se demorar mais, o monitor automático continuará acompanhando normalmente.
  var limiteTempo = new Date().getTime() + 50000;

  while (pendentes.some(function(x) { return !x.concluido; }) && new Date().getTime() < limiteTempo) {
    Utilities.sleep(3500);

    pendentes.forEach(function(item) {
      if (item.concluido) return;

      var atual = consultarItemPluggyV512_(apiKey, item.itemId);
      if (!atual.ok) return;

      item.status = atual.status;
      item.executionStatus = atual.executionStatus;
      item.lastUpdatedAt = atual.lastUpdatedAt;

      var mudou = !!atual.lastUpdatedAt && atual.lastUpdatedAt !== item.ultimaAntes;
      var exec = normalizarTextoConciliacao_(atual.executionStatus);
      var st = normalizarTextoConciliacao_(atual.status);
      var terminou = exec === "SUCCESS" || st === "UPDATED" || st === "PARTIAL SUCCESS";

      if (mudou && terminou) {
        item.concluido = true;
        item.mensagem = "Sincronização concluída.";
      }
    });
  }

  var importacao = importarTudoPluggyV513();
  var novos = Number(importacao.novosBanco || 0);
  var conciliados = Number(importacao.conciliadosAutomaticamente || 0);

  resultados.forEach(function(x) {
    var cod = normalizarTextoConciliacao_(x.codigo || "");
    if (
      cod === "SANDBOX CLIENT ITEM UPDATE NOT ALLOWED" ||
      cod === "CLIENT HAS ITEM UPDATES DISABLED" ||
      cod === "PARAMETERS NOT PROVIDED" ||
      cod === "CONNECTOR REQUIRED PARAMETER VALIDATION ERROR"
    ) {
      x.requerInteracao = true;
    }
  });

  var concluidos = resultados.filter(function(x) { return x.concluido; }).length;
  var limites = resultados.filter(function(x) { return x.limite; }).length;
  var requerInteracao = resultados.filter(function(x) { return x.requerInteracao; }).length;
  var erros = resultados.filter(function(x) { return x.erro && !x.requerInteracao; }).length;
  var aguardando = resultados.filter(function(x) {
    return (x.solicitado || x.jaAtualizando) && !x.concluido;
  }).length;

  var partes = [];
  if (concluidos) partes.push(concluidos + " conta(s) sincronizada(s)");
  if (aguardando) partes.push(aguardando + " ainda sincronizando");
  if (limites) partes.push(limites + " no limite de frequência da Pluggy");
  if (requerInteracao) partes.push(requerInteracao + " exigem atualização interativa");
  if (erros) partes.push(erros + " com erro");
  partes.push(novos + " movimento(s) novo(s) importado(s)");
  if (conciliados) partes.push(conciliados + " conciliado(s) no fluxo");

  return {
    ok: erros === 0,
    mensagem: partes.join(" • "),
    novos: novos,
    itens: resultados,
    statusPluggy: obterStatusPluggyV5103_()
  };
}


// =========================
// V5.11 - MONITOR AUTOMÁTICO PLUGGY + PUSH
// =========================

function obterStatusMonitorPluggyV511_() {
  var props = PropertiesService.getScriptProperties();
  var triggers = ScriptApp.getProjectTriggers();
  var ativo = triggers.some(function(t) {
    return t.getHandlerFunction() === "monitorarPluggyAutomaticamenteV511";
  });

  return {
    ativo: ativo,
    ultimaExecucao: props.getProperty("MONITOR_PLUGGY_ULTIMA_EXECUCAO") || "",
    ultimaSyncDetectada: props.getProperty("MONITOR_PLUGGY_ULTIMA_SYNC") || "",
    ultimosNovos: Number(props.getProperty("MONITOR_PLUGGY_ULTIMOS_NOVOS") || 0),
    ultimoErro: props.getProperty("MONITOR_PLUGGY_ULTIMO_ERRO") || ""
  };
}

function registrarSubscriptionV5112(subscriptionId) {
  var subId = String(subscriptionId || "").trim();
  if (!subId) throw new Error("Subscription ID não informado.");

  var props = PropertiesService.getScriptProperties();
  props.setProperty("ONESIGNAL_SUBSCRIPTION_ID", subId);
  props.setProperty("ONESIGNAL_SUBSCRIPTION_ATUALIZADA_EM", new Date().toISOString());

  return "Subscription do aparelho registrada.";
}

function obterConfigPushV511() {
  var props = PropertiesService.getScriptProperties();
  var appId = String(props.getProperty("ONESIGNAL_APP_ID") || "").trim();
  var restKey = String(props.getProperty("ONESIGNAL_REST_API_KEY") || "").trim();
  var externalId = String(props.getProperty("ONESIGNAL_EXTERNAL_ID") || "fluxo-caixa-owner").trim();
  var subscriptionSalva = String(props.getProperty("ONESIGNAL_SUBSCRIPTION_ID") || "").trim();

  return {
    configurado: !!(appId && restKey),
    appId: appId,
    externalId: externalId,
    subscriptionRegistrada: !!subscriptionSalva,
    monitor: obterStatusMonitorPluggyV511_()
  };
}

function enviarPushOneSignalV511_(titulo, corpo, dados) {
  var props = PropertiesService.getScriptProperties();
  var appId = String(props.getProperty("ONESIGNAL_APP_ID") || "").trim();
  var restKey = String(props.getProperty("ONESIGNAL_REST_API_KEY") || "").trim();
  var externalId = String(props.getProperty("ONESIGNAL_EXTERNAL_ID") || "fluxo-caixa-owner").trim();

  if (!appId || !restKey || !externalId) {
    return { enviado: false, motivo: "OneSignal não configurado." };
  }

  var payload = {
    app_id: appId,
    target_channel: "push",
    include_aliases: {
      external_id: [externalId]
    },
    headings: {
      en: String(titulo || "Fluxo de Caixa"),
      pt: String(titulo || "Fluxo de Caixa")
    },
    contents: {
      en: String(corpo || ""),
      pt: String(corpo || "")
    },
    data: dados || {},
    idempotency_key: Utilities.getUuid()
  };

  var resp = UrlFetchApp.fetch("https://api.onesignal.com/notifications", {
    method: "post",
    contentType: "application/json",
    headers: {
      Authorization: "Key " + restKey
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  var code = resp.getResponseCode();
  var texto = resp.getContentText() || "";
  var json = {};

  try {
    json = JSON.parse(texto);
  } catch (e) {}

  var semDestinatario =
    json &&
    json.recipients !== undefined &&
    Number(json.recipients || 0) <= 0;

  if (code < 200 || code >= 300 || !json.id || semDestinatario) {
    return {
      enviado: false,
      http: code,
      recipients: json.recipients,
      erro: json.errors || (semDestinatario ? "Nenhuma assinatura ativa vinculada ao external_id." : texto) || "OneSignal não criou a notificação."
    };
  }

  return {
    enviado: true,
    id: json.id,
    recipients: json.recipients
  };
}

function testarPushOneSignalV511() {
  var r = enviarPushOneSignalV511_(
    "🏦 Fluxo de Caixa",
    "Teste com o app fechado: push recebido com sucesso.",
    { tipo: "TESTE_PUSH_FECHADO" }
  );

  if (!r.enviado) {
    throw new Error("Push não enviado: " + JSON.stringify(r.erro || r.motivo || r));
  }

  return "Notificação de teste enviada para o external_id do Fluxo de Caixa.";
}

function quantidadeNovosDaMensagemImportacaoV511_(msg) {
  var m = String(msg || "").match(/(\d+)\s+novo/i);
  return m ? Number(m[1] || 0) : 0;
}

function ativarMonitorPluggyV511() {
  var triggers = ScriptApp.getProjectTriggers();

  triggers.forEach(function(t) {
    if (t.getHandlerFunction() === "monitorarPluggyAutomaticamenteV511") {
      ScriptApp.deleteTrigger(t);
    }
  });

  ScriptApp
    .newTrigger("monitorarPluggyAutomaticamenteV511")
    .timeBased()
    .everyMinutes(30)
    .create();

  var props = PropertiesService.getScriptProperties();
  var status = obterStatusPluggyV5103_();

  if (status && status.referenciaAtualizacao) {
    props.setProperty("MONITOR_PLUGGY_ULTIMA_SYNC", String(status.referenciaAtualizacao));
  }

  props.setProperty("MONITOR_PLUGGY_ULTIMA_EXECUCAO", new Date().toISOString());
  props.setProperty("MONITOR_PLUGGY_ULTIMO_ERRO", "");

  // Faz uma importação imediatamente ao ativar, mas não dispara push inicial.
  var imp = importarTudoPluggyV513();
  var novos = Number(imp.novosBanco || 0) + Number(imp.novosCartao || 0);
  props.setProperty("MONITOR_PLUGGY_ULTIMOS_NOVOS", String(novos));

  return "Monitor automático ativado: verificação a cada 30 minutos. " + imp.mensagem;
}

function desativarMonitorPluggyV511() {
  var triggers = ScriptApp.getProjectTriggers();
  var removidos = 0;

  triggers.forEach(function(t) {
    if (t.getHandlerFunction() === "monitorarPluggyAutomaticamenteV511") {
      ScriptApp.deleteTrigger(t);
      removidos++;
    }
  });

  return removidos
    ? "Monitor automático desativado."
    : "O monitor automático já estava desativado.";
}

function monitorarPluggyAutomaticamenteV511() {
  var lock = LockService.getScriptLock();

  if (!lock.tryLock(10000)) {
    return "Monitor ignorado: outra execução está em andamento.";
  }

  var props = PropertiesService.getScriptProperties();

  try {
    var agoraIso = new Date().toISOString();
    props.setProperty("MONITOR_PLUGGY_ULTIMA_EXECUCAO", agoraIso);

    var status = obterStatusPluggyV5103_();

    if (!status || status.erro) {
      var erroStatus = status && status.erro ? String(status.erro) : "Status Pluggy indisponível.";
      props.setProperty("MONITOR_PLUGGY_ULTIMO_ERRO", erroStatus);
      return "Monitor: " + erroStatus;
    }

    try { notificarDiagnosticoPluggyV601_(status, props); } catch (pushErro) { Logger.log("Falha push Pluggy: " + pushErro.message); }
    var syncAtual = String(status.referenciaAtualizacao || "");
    // Monitorar PF e PJ individualmente: max(lastUpdatedAt) deixava atualizacoes
    // da conta mais antiga invisiveis se a outra ja tinha atualizado depois.
    var chaveAtual = (status.itens || [])
      .filter(function(x) { return x.conta && x.lastUpdatedAt && !x.erro; })
      .map(function(x) { return x.conta + "@" + x.lastUpdatedAt; })
      .sort()
      .join("|");
    var chaveAnterior = String(props.getProperty("MONITOR_PLUGGY_ULTIMA_SYNC_CHAVE_V517") || "");
    var mudouSync = !!chaveAtual && chaveAtual !== chaveAnterior;
    // Reconsulta os movimentos disponíveis mesmo se o proxy não mudou a data.
    // Não solicita PATCH bancário, que não é suportado no Meu Pluggy.
    var ultimaBusca = Date.parse(props.getProperty("MONITOR_PLUGGY_ULTIMA_BUSCA_V601") || "");
    var podeConsultar = !!chaveAtual && !(status.itens || []).some(function(x) {
      return x.erro || x.alerta === "AUTORIZACAO" || x.alerta === "INTERACAO";
    });
    var buscaPeriodica = podeConsultar && (!isFinite(ultimaBusca) || Date.now() - ultimaBusca >= 2 * 3600000);

    if (mudouSync || buscaPeriodica) {
      var imp = importarTudoPluggyV513({origem:"MONITOR_PLUGGY"});
      var novosBanco = Number(imp.novosBanco || 0);
      var novosCartao = Number(imp.novosCartao || 0);
      var novos = novosBanco + novosCartao;

      props.setProperty("MONITOR_PLUGGY_ULTIMA_SYNC", syncAtual);
      if (!(imp.errosCartao || []).length) {
        props.setProperty("MONITOR_PLUGGY_ULTIMA_SYNC_CHAVE_V517", chaveAtual);
        props.setProperty("MONITOR_PLUGGY_ULTIMA_BUSCA_V601", new Date().toISOString());
      }
      props.setProperty("MONITOR_PLUGGY_ULTIMOS_NOVOS", String(novos));
      props.setProperty("MONITOR_PLUGGY_ULTIMO_ERRO", "");
      props.deleteProperty("MONITOR_PLUGGY_ULTIMO_ALERTA_ATRASO");

      if (novos > 0) {
        enviarPushOneSignalV511_(
          "🏦 Movimentos para conferir",
          resumoNovosPluggyManual_(imp.detalhesNovos, novos),
          {
            tipo: "NOVOS_MOVIMENTOS",
            quantidade: novos,
            banco: novosBanco,
            cartao: novosCartao,
            sync: syncAtual
          }
        );
      }

      return "Monitor: " + (mudouSync ? "sincronização nova detectada. " : "busca periódica. ") + imp.mensagem;
    }

    props.setProperty("MONITOR_PLUGGY_ULTIMO_ERRO", "");
    return "Monitor: nenhuma nova sincronização.";
  } catch (e) {
    var msgErro = e && e.message ? e.message : String(e);
    props.setProperty("MONITOR_PLUGGY_ULTIMO_ERRO", msgErro);
    throw e;
  } finally {
    try {
      lock.releaseLock();
    } catch (eLock) {}
  }
}


function obterConciliacaoBancoV59() {
  var movimentos = lerMovimentosBancoV59_();
  var regras = lerRegrasConciliacaoV59_();
  var lancamentos = lerLancamentosConciliacaoV59_();
  var clientes = lerClientesConciliacaoV59_();
  var transf = detectarTransferenciasInternasV59_(movimentos);

  var sugestoes = 0;

  movimentos.forEach(function(mov) {
    mov.natureza = naturezaMovimentoBancoV59_(mov);
    var par = transf.paresPorId[mov.idPluggy];

    if (par) {
      mov.sugestao = {
        tipo: "TRANSFERENCIA_INTERNA",
        titulo: "Transferência interna PF ↔ PJ",
        detalhe: "Par encontrado na conta " + par.conta + " em " + par.data + ".",
        par: par
      };
      return;
    }

    if (parecePagamentoCartaoV513_(mov)) {
      mov.sugestao = {
        tipo: "PAGAMENTO_CARTAO",
        titulo: "Pagamento / antecipação de cartão",
        detalhe: "Saída real da conta. As compras do cartão ficam só no módulo Cartão, sem duplicar a despesa."
      };
      sugestoes++;
      return;
    }

    var regra = encontrarRegraConciliacaoV59_(mov, regras);
    var cliente = encontrarClienteConciliacaoV59_(mov, clientes);
    var candidato = null;

    if (regra) {
      candidato = encontrarLancamentoConciliacaoV59_(mov, lancamentos, regra.descricaoFluxo);
      mov.sugestao = {
        tipo: "REGRA",
        titulo: "Regra encontrada: " + (regra.descricaoFluxo || regra.padraoBanco),
        detalhe: candidato ? "Lançamento compatível encontrado." : "Regra ativa encontrada, mas sem lançamento compatível.",
        regra: {
          idRegra: regra.idRegra,
          padraoBanco: regra.padraoBanco,
          descricaoFluxo: regra.descricaoFluxo,
          categoria: regra.categoria
        },
        candidato: candidato
      };
      if (candidato) sugestoes++;
      return;
    }

    if (cliente) {
      candidato = encontrarLancamentoConciliacaoV59_(mov, lancamentos, cliente.nome);
      mov.sugestao = {
        tipo: "CLIENTE",
        titulo: "Cliente reconhecido: " + cliente.nome,
        detalhe: candidato ? "Receita correspondente encontrada." : "Cliente reconhecido, mas sem lançamento compatível.",
        candidato: candidato
      };
      if (candidato) sugestoes++;
      return;
    }

    candidato = encontrarLancamentoConciliacaoV59_(mov, lancamentos, "");
    if (candidato) {
      mov.sugestao = {
        tipo: "MATCH",
        titulo: normalizarTextoConciliacao_(candidato.status) === "CONSOLIDADO"
          ? "Possível correspondência já consolidada"
          : "Possível lançamento correspondente",
        detalhe: "Correspondência por descrição, valor e proximidade de data.",
        candidato: candidato
      };
      sugestoes++;
      return;
    }

    if (mov.natureza === "DEBIT") {
      mov.sugestao = {
        tipo: "NOVA_DESPESA",
        titulo: "Nova despesa provável",
        detalhe: mov.categoriaPluggy
          ? "Categoria Pluggy sugerida: " + mov.categoriaPluggy
          : "Sem categoria sugerida pela Pluggy."
      };
    } else {
      mov.sugestao = {
        tipo: "ENTRADA_NAO_IDENTIFICADA",
        titulo: "Entrada não identificada",
        detalhe: "Nenhuma regra, cliente ou lançamento correspondente foi encontrado."
      };
    }
  });

  var movimentosExibicao = movimentos.filter(function(mov) {
    if (
      mov.sugestao &&
      mov.sugestao.tipo === "TRANSFERENCIA_INTERNA" &&
      Number(mov.valor || 0) > 0
    ) return false;
    return true;
  });

  movimentosExibicao.sort(function(a, b) {
    if (a.data === b.data) return Math.abs(b.valor) - Math.abs(a.valor);
    return a.data < b.data ? 1 : -1;
  });

  return {
    versao: "5.13.0",
    modoConciliacao: "MANUAL",
    museAprovacaoVersao: 1,
    statusPluggy: obterStatusPluggyV5103_(),
    saudeSaldo: obterSaudeSaldosV513_(),
    resumo: {
      total: movimentosExibicao.length,
      sugestoes: sugestoes,
      transferencias: transf.quantidadePares
    },
    movimentos: movimentosExibicao
  };
}

function prepararRegrasConciliacao() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('RegrasConciliacao');

  if (!sheet) {
    throw new Error("A aba 'RegrasConciliacao' não existe.");
  }

  const cabecalho = [
    'IdRegra',
    'Conta',
    'PadraoBanco',
    'DescricaoFluxo',
    'Tipo',
    'Categoria',
    'Acao',
    'Automatico',
    'Ativo'
  ];

  sheet.clear();

  sheet
    .getRange(1, 1, 1, cabecalho.length)
    .setValues([cabecalho]);

  sheet.setFrozenRows(1);

  Logger.log('✅ Estrutura RegrasConciliacao criada.');
}

// =========================================================
// V5.14.0 - RELATÓRIO DE HORAS / PREVISÃO / PDF
// =========================================================
function formatarDataBrHorasV514_(iso) {
  iso = String(iso || "");
  if (!iso) return "";
  var p = iso.substring(0, 10).split("-");
  return p.length === 3 ? p[2] + "/" + p[1] + "/" + p[0] : iso;
}

function formatarDataCurtaHorasV514_(iso) {
  iso = String(iso || "");
  if (!iso) return "";
  var p = iso.substring(0, 10).split("-");
  return p.length === 3 ? p[2] + "/" + p[1] : iso;
}

function formatarNumeroBrHorasV514_(valor) {
  var n = Number(valor || 0);
  var partes = n.toFixed(2).split(".");
  partes[0] = partes[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return partes[0] + "," + partes[1];
}

function nomeArquivoHorasV514_(texto) {
  return String(texto || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function horasEntreV514_(entrada, saida) {
  var pe = String(entrada || "").split(":");
  var ps = String(saida || "").split(":");
  if (pe.length < 2 || ps.length < 2) throw new Error("Informe hora de entrada e saída no formato HH:MM.");
  var minE = Number(pe[0]) * 60 + Number(pe[1]);
  var minS = Number(ps[0]) * 60 + Number(ps[1]);
  if (!isFinite(minE) || !isFinite(minS)) throw new Error("Horário inválido.");
  if (minS <= minE) throw new Error("A hora de saída deve ser maior que a hora de entrada.");
  return Math.round(((minS - minE) / 60) * 100) / 100;
}

function obterRelatorioHorasPorIdV514_(idRelatorio) {
  garantirEstruturaV58_();
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("RelatoriosHoras");
  var linha = encontrarLinhaPorId_(sh, idRelatorio, 1);
  if (linha <= 1) throw new Error("Relatório de horas não encontrado.");
  var r = sh.getRange(linha, 1, 1, 10).getValues()[0];
  return {
    linha: linha,
    id: Number(r[0]),
    cliente: String(r[1] || ""),
    periodoInicio: isoData_(r[2]),
    periodoFim: isoData_(r[3]),
    vencimento: isoData_(r[4]),
    valorHora: Number(r[5] || 0),
    categoria: String(r[6] || "Consultoria"),
    lancamentoId: r[7] ? Number(r[7]) : 0
  };
}

function formatarHoraV514_(valor) {
  if (valor === null || valor === undefined || valor === "") return "";
  if (Object.prototype.toString.call(valor) === "[object Date]" && !isNaN(valor.getTime())) {
    return Utilities.formatDate(valor, Session.getScriptTimeZone() || "America/Sao_Paulo", "HH:mm");
  }
  var s = String(valor).trim();
  var m = s.match(/\b(\d{1,2}):(\d{2})\b/);
  if (m) return String(m[1]).padStart(2, "0") + ":" + m[2];
  return s;
}

function obterHorasDoRelatorioV514_(idRelatorio) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("HorasPrestadas");
  if (!sh || sh.getLastRow() <= 1) return [];
  var vals = sh.getRange(2, 1, sh.getLastRow() - 1, 8).getValues();
  var idAlvo = String(idRelatorio);
  var lista = [];
  vals.forEach(function(r) {
    if (String(r[1]) !== idAlvo) return;
    lista.push({
      id: Number(r[0]),
      idRelatorio: Number(r[1]),
      data: isoData_(r[2]),
      horaEntrada: formatarHoraV514_(r[3]),
      horaSaida: formatarHoraV514_(r[4]),
      observacao: String(r[5] || ""),
      totalHoras: Number(r[6] || 0)
    });
  });
  lista.sort(function(a, b) {
    if (a.data !== b.data) return a.data < b.data ? -1 : 1;
    return a.horaEntrada < b.horaEntrada ? -1 : (a.horaEntrada > b.horaEntrada ? 1 : 0);
  });
  return lista;
}

function obterRelatoriosHoras() {
  garantirEstruturaV58_();
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("RelatoriosHoras");
  if (!sh || sh.getLastRow() <= 1) return { relatorios: [] };

  var vals = sh.getRange(2, 1, sh.getLastRow() - 1, 10).getValues();
  var relatorios = [];
  vals.forEach(function(r) {
    if (!r[0]) return;
    var id = Number(r[0]);
    var itens = obterHorasDoRelatorioV514_(id);
    var totalHoras = itens.reduce(function(s, x) { return s + Number(x.totalHoras || 0); }, 0);
    var valorHora = Number(r[5] || 0);
    relatorios.push({
      id: id,
      cliente: String(r[1] || ""),
      periodoInicio: isoData_(r[2]),
      periodoFim: isoData_(r[3]),
      vencimento: isoData_(r[4]),
      valorHora: valorHora,
      categoria: String(r[6] || "Consultoria"),
      lancamentoId: r[7] ? Number(r[7]) : 0,
      totalHoras: Math.round(totalHoras * 100) / 100,
      valorTotal: Math.round(totalHoras * valorHora * 100) / 100,
      horas: itens
    });
  });

  relatorios.sort(function(a, b) {
    if (a.periodoInicio !== b.periodoInicio) return a.periodoInicio < b.periodoInicio ? 1 : -1;
    return b.id - a.id;
  });
  return { relatorios: relatorios };
}

function salvarRelatorioHoras(dados) {
  garantirEstruturaV58_();
  dados = dados || {};
  var cliente = String(dados.cliente || "").trim();
  var inicio = String(dados.periodoInicio || "").substring(0, 10);
  var fim = String(dados.periodoFim || "").substring(0, 10);
  var venc = String(dados.vencimento || "").substring(0, 10);
  var valorHora = Number(dados.valorHora || 0);
  var categoria = String(dados.categoria || "Consultoria").trim() || "Consultoria";

  if (!cliente) throw new Error("Informe o cliente.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio) || !/^\d{4}-\d{2}-\d{2}$/.test(fim) || !/^\d{4}-\d{2}-\d{2}$/.test(venc)) {
    throw new Error("Informe início, fim do período e vencimento.");
  }
  if (fim < inicio) throw new Error("O fim do período não pode ser anterior ao início.");
  if (valorHora <= 0) throw new Error("Informe um valor/hora maior que zero.");

  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("RelatoriosHoras");
  var agora = new Date();
  var id = Number(dados.id || 0);
  if (id) {
    var linha = encontrarLinhaPorId_(sh, id, 1);
    if (linha <= 1) throw new Error("Relatório não encontrado.");
    var lancamentoId = sh.getRange(linha, 8).getValue();
    var criadoEm = sh.getRange(linha, 9).getValue() || agora;
    sh.getRange(linha, 1, 1, 10).setValues([[
      id, cliente, new Date(inicio + "T12:00:00"), new Date(fim + "T12:00:00"),
      new Date(venc + "T12:00:00"), valorHora, categoria, lancamentoId, criadoEm, agora
    ]]);
    var horasExistentes = obterHorasDoRelatorioV514_(id);
    if (horasExistentes.length) sincronizarPrevisaoRelatorioHoras(id);
    registrarLog_("ATUALIZAR_RELATORIO_HORAS", id, cliente + " | " + inicio + " a " + fim);
    return "Período atualizado!";
  }

  id = gerarIdNumerico_();
  sh.appendRow([
    id, cliente, new Date(inicio + "T12:00:00"), new Date(fim + "T12:00:00"),
    new Date(venc + "T12:00:00"), valorHora, categoria, "", agora, agora
  ]);
  registrarLog_("CRIAR_RELATORIO_HORAS", id, cliente + " | " + inicio + " a " + fim);
  return "Período de horas criado!";
}

function salvarHoraRelatorio(dados) {
  garantirEstruturaV58_();
  dados = dados || {};
  var idRel = Number(dados.idRelatorio || 0);
  var rel = obterRelatorioHorasPorIdV514_(idRel);
  var data = String(dados.data || "").substring(0, 10);
  var entrada = String(dados.horaEntrada || "").trim();
  var saida = String(dados.horaSaida || "").trim();
  var obs = String(dados.observacao || "").trim();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new Error("Informe a data do serviço.");
  if (data < rel.periodoInicio || data > rel.periodoFim) {
    throw new Error("A data deve estar dentro do período " + formatarDataBrHorasV514_(rel.periodoInicio) + " a " + formatarDataBrHorasV514_(rel.periodoFim) + ".");
  }
  var total = horasEntreV514_(entrada, saida);
  var idHora = gerarIdNumerico_();
  SpreadsheetApp.getActiveSpreadsheet().getSheetByName("HorasPrestadas").appendRow([
    idHora, idRel, new Date(data + "T12:00:00"), entrada, saida, obs, total, new Date()
  ]);
  registrarLog_("CRIAR_HORA", idHora, rel.cliente + " | " + data + " | " + total + "h");
  sincronizarPrevisaoRelatorioHoras(idRel);
  return "Hora adicionada e previsão atualizada automaticamente!";
}

function excluirHoraRelatorio(idHora) {
  garantirEstruturaV58_();
  idHora = Number(idHora || 0);
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("HorasPrestadas");
  var linha = encontrarLinhaPorId_(sh, idHora, 1);
  if (linha <= 1) throw new Error("Apontamento não encontrado.");
  var idRel = Number(sh.getRange(linha, 2).getValue() || 0);
  sh.deleteRow(linha);
  registrarLog_("EXCLUIR_HORA", idHora, "Relatório " + idRel);
  var rel = obterRelatorioHorasPorIdV514_(idRel);
  if (rel.lancamentoId) sincronizarPrevisaoRelatorioHoras(idRel);
  return "Apontamento removido!";
}

function sincronizarPrevisaoRelatorioHoras(idRelatorio) {
  garantirEstruturaV58_();
  var rel = obterRelatorioHorasPorIdV514_(Number(idRelatorio || 0));
  var itens = obterHorasDoRelatorioV514_(rel.id);
  var totalHoras = itens.reduce(function(s, x) { return s + Number(x.totalHoras || 0); }, 0);
  totalHoras = Math.round(totalHoras * 100) / 100;
  var valorTotal = Math.round(totalHoras * rel.valorHora * 100) / 100;

  if (!rel.lancamentoId && valorTotal <= 0) {
    throw new Error("Inclua pelo menos um apontamento antes de lançar a previsão.");
  }

  var shLanc = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Lancamentos");
  var idLanc = Number(rel.lancamentoId || 0);
  var linhaLanc = idLanc ? encontrarLinhaPorId_(shLanc, idLanc, COL_LANC_ID) : -1;
  var descricao = "HORAS " + rel.cliente + " - " + formatarDataCurtaHorasV514_(rel.periodoInicio) + " A " + formatarDataCurtaHorasV514_(rel.periodoFim);
  var dataVenc = new Date(rel.vencimento + "T12:00:00");
  var chave = "HORAS|" + rel.id;

  if (linhaLanc > 1) {
    shLanc.getRange(linhaLanc, 1, 1, 6).setValues([[
      dataVenc, descricao, valorTotal, "Receita", rel.categoria || "Consultoria", "Projetado"
    ]]);
    shLanc.getRange(linhaLanc, COL_LANC_ORIGEM).setValue("HORAS");
    shLanc.getRange(linhaLanc, COL_LANC_CHAVE).setValue(chave);
  } else {
    idLanc = gerarIdNumerico_();
    shLanc.appendRow([
      dataVenc, descricao, valorTotal, "Receita", rel.categoria || "Consultoria", "Projetado",
      "", idLanc, "HORAS", chave, "", ""
    ]);
    SpreadsheetApp.getActiveSpreadsheet().getSheetByName("RelatoriosHoras").getRange(rel.linha, 8).setValue(idLanc);
  }

  registrarLog_("SINCRONIZAR_PREVISAO_HORAS", rel.id, descricao + " | R$ " + valorTotal);
  return "Previsão sincronizada no fluxo: R$ " + formatarNumeroBrHorasV514_(valorTotal) + ".";
}

function gerarPdfRelatorioHoras(idRelatorio) {
  garantirEstruturaV58_();
  var rel = obterRelatorioHorasPorIdV514_(Number(idRelatorio || 0));
  var itens = obterHorasDoRelatorioV514_(rel.id);
  if (!itens.length) throw new Error("O relatório ainda não possui horas lançadas.");

  var totalHoras = itens.reduce(function(s, x) { return s + Number(x.totalHoras || 0); }, 0);
  totalHoras = Math.round(totalHoras * 100) / 100;
  var valorTotal = Math.round(totalHoras * rel.valorHora * 100) / 100;

  var doc = DocumentApp.create("TMP_RELATORIO_HORAS_" + rel.id);
  var body = doc.getBody();
  body.setMarginTop(28).setMarginBottom(28).setMarginLeft(28).setMarginRight(28);

  var cab = body.appendTable([[
    "CONSULTORIA.RF",
    "RELATÓRIO DE HORAS\n" + rel.cliente,
    "Período:\n" + formatarDataCurtaHorasV514_(rel.periodoInicio) + " a " + formatarDataCurtaHorasV514_(rel.periodoFim)
  ]]);
  cab.setBorderWidth(1);
  for (var hc = 0; hc < 3; hc++) cab.getCell(0, hc).getChild(0).asParagraph().setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  cab.getCell(0, 0).editAsText().setBold(true).setFontSize(12);
  cab.getCell(0, 1).editAsText().setBold(true).setFontSize(10);
  cab.getCell(0, 2).editAsText().setFontSize(9);

  body.appendParagraph("");
  var linhas = [["DATA", "HR ENT.", "HR SAÍDA", "OBS", "TOTAL"]];
  itens.forEach(function(x) {
    linhas.push([
      formatarDataCurtaHorasV514_(x.data), x.horaEntrada, x.horaSaida, x.observacao,
      formatarNumeroBrHorasV514_(x.totalHoras)
    ]);
  });
  linhas.push(["", "", "", "TOTAL", formatarNumeroBrHorasV514_(totalHoras)]);

  var tabela = body.appendTable(linhas);
  tabela.setBorderWidth(1);
  for (var tc = 0; tc < 5; tc++) tabela.getCell(0, tc).editAsText().setBold(true).setFontSize(8);
  for (var tr = 1; tr < tabela.getNumRows(); tr++) {
    for (var tcc = 0; tcc < 5; tcc++) tabela.getCell(tr, tcc).editAsText().setFontSize(8);
  }
  tabela.getCell(tabela.getNumRows() - 1, 3).editAsText().setBold(true);
  tabela.getCell(tabela.getNumRows() - 1, 4).editAsText().setBold(true);

  body.appendParagraph("");
  var resumo = body.appendTable([
    ["Valor/hora", "R$ " + formatarNumeroBrHorasV514_(rel.valorHora)],
    ["Vencimento", formatarDataBrHorasV514_(rel.vencimento)],
    ["VALOR TOTAL", "R$ " + formatarNumeroBrHorasV514_(valorTotal)]
  ]);
  resumo.setBorderWidth(1);
  resumo.getCell(2, 0).editAsText().setBold(true);
  resumo.getCell(2, 1).editAsText().setBold(true);

  body.appendParagraph("");
  body.appendParagraph(
    "Segue relatório de horas da prestação de serviço, referente ao período de " +
    formatarDataCurtaHorasV514_(rel.periodoInicio) + " a " + formatarDataCurtaHorasV514_(rel.periodoFim) +
    ", no valor de R$ " + formatarNumeroBrHorasV514_(valorTotal) +
    ", a ser pago através de boleto bancário."
  ).setFontSize(9);

  doc.saveAndClose();

  var arquivoDoc = DriveApp.getFileById(doc.getId());
  var nomePdf = "Relatorio_Horas_" + nomeArquivoHorasV514_(rel.cliente) + "_" +
    rel.periodoInicio.replace(/-/g, "") + "_" + rel.periodoFim.replace(/-/g, "") + ".pdf";
  var pdf = arquivoDoc.getAs(MimeType.PDF).setName(nomePdf);
  arquivoDoc.setTrashed(true);

  return {
    nome: nomePdf,
    mimeType: "application/pdf",
    base64: Utilities.base64Encode(pdf.getBytes()),
    totalHoras: totalHoras,
    valorTotal: valorTotal
  };
}


/* Revalidação da prévia Muse dentro do lock já mantido por doPost.
   Chamadas manuais da interface anterior continuam válidas. */
function validarRevisaoMuseV1_(funcao, args) {
  var permitido = ["conciliarMovimentoBancoV510","criarLancamentoBancoV510","confirmarTransferenciaBancoV510"];
  if (permitido.indexOf(funcao) === -1) throw new Error("Operação Muse inválida.");
  var rev = args.museRevisao;
  if (!rev || !rev.movimento || String(rev.movimento.idPluggy) !== String(args.idPluggy)) throw new Error("Prévia inválida.");
  function confereMovimento(esperado, id) {
    var atual = encontrarMovimentoBancoLinhaV510_(id);
    validarMovimentoNovoV510_(atual);
    ["idPluggy","conta","data","descricao","statusBanco","statusConciliacao"].forEach(function(k) {
      if (String(atual[k] || "") !== String(esperado[k] || "")) throw new Error("Movimento mudou; solicite nova aprovação.");
    });
    if (Math.round(Number(atual.valor)*100) !== Math.round(Number(esperado.valor)*100)) throw new Error("Valor bancário mudou; solicite nova aprovação.");
    if (/PENDING|PROCESSING|SCHEDULED|CANCEL|FAILED|REJECT|PENDENTE/.test(normalizarTextoConciliacao_(atual.statusBanco))) throw new Error("Movimento bancário ainda pendente ou inválido.");
    return atual;
  }
  var mov=confereMovimento(rev.movimento,args.idPluggy);
  if (funcao === "confirmarTransferenciaBancoV510") {
    if (!rev.par || String(rev.par.idPluggy)!==String(args.idPar)) throw new Error("Prévia da transferência inválida.");
    confereMovimento(rev.par,args.idPar);
  }
  if (funcao === "conciliarMovimentoBancoV510") {
    var alvo=obterLancamentosDisponiveisConciliacaoV601().filter(function(x){return String(x.id)===String(args.idLancamento);})[0];
    if (!alvo || !rev.lancamento || String(rev.lancamento.id)!==String(args.idLancamento)) throw new Error("Lançamento indisponível; solicite nova aprovação.");
    ["id","data","descricao","tipo","categoria","status"].forEach(function(k) {
      if (String(alvo[k] || "")!==String(rev.lancamento[k] || "")) throw new Error("Lançamento mudou; solicite nova aprovação.");
    });
    if(Math.round(Number(alvo.valor)*100)!==Math.round(Number(rev.lancamento.valor)*100))throw new Error("Valor do lançamento mudou; solicite nova aprovação.");
  }
  if (funcao === "criarLancamentoBancoV510") {
    var sh=SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Categorias");
    var cats=sh && sh.getLastRow()>1 ? sh.getRange(2,1,sh.getLastRow()-1,1).getValues() : [];
    if (!cats.some(function(x){return String(x[0]||"").trim()===args.categoria;})) throw new Error("Categoria mudou; solicite nova aprovação.");
  }
  args.lembrar=false;
}

/* Muse 0.5: prepara as operações existentes sem escrever. O backend recalcula
   o plano sob o lock de doPost antes de aplicar a confirmação. */
function museGestaoHashV2_(x) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(x), Utilities.Charset.UTF_8));
}
function museConsultaGestaoV2_(opcoes) {
  var sec = String(opcoes.secao || "");
  var d;
  if (sec === "BANCO") {
    var b = saldoBancoPluggyV513_();
    return {museGestaoVersao:2,contas:b.contas.map(function(c){return {conta:c.conta,nome:c.nome,saldo:c.saldo};}),total:b.total,observacao:"Últimos dados disponibilizados pela Pluggy, não força sincronização."};
  }
  if (sec === "CARTOES") {
    var c = obterCartaoCreditoV513();
    return {museGestaoVersao:2,cartoes:c.cartoes.map(function(x){return {conta:x.conta,accountId:x.accountId,nome:x.nome,saldoFatura:x.saldoFatura,limiteDisponivel:x.limiteDisponivel,limiteTotal:x.limiteTotal,vencimento:x.vencimento,fechamento:x.fechamento,atualizadoEm:x.atualizadoEm};}),resumo:c.resumo,movimentos:c.movimentos,ciclosCompras:c.ciclosCompras,faturasProjetadas:c.faturasProjetadas};
  }
  if (sec === "PREVISOES_CARTAO") return {museGestaoVersao:2,registros:obterPrevisoesCartaoV604()};
  if (sec === "HORAS") return {museGestaoVersao:2,registros:obterRelatoriosHoras().relatorios};
  if (sec === "REGRAS_BANCO") return {museGestaoVersao:2,registros:lerRegrasConciliacaoV59_()};
  if (sec === "LANCAMENTOS_CONCILIAVEIS") return {museGestaoVersao:2,registros:obterLancamentosDisponiveisConciliacaoV601()};
  d=obterDadosIniciais({somenteConsultaMuse:true});
  var map={CLIENTES:"regras",CATEGORIAS:"categorias",CONDICOES:"condicoes",RECORRENCIAS:"recorrenciasConfig"};
  if (!Object.prototype.hasOwnProperty.call(map,sec)) throw new Error("Consulta inválida.");
  return {museGestaoVersao:2,registros:d[map[sec]]};
}
function musePlanoGestaoV2_(pedido) {
  pedido=pedido||{};
  var a=String(pedido.acao||""), p=pedido.dados||{}, d=obterDadosIniciais({somenteConsultaMuse:true});
  var ss=SpreadsheetApp.getActiveSpreadsheet(), fn,args,antes=null,depois=null,efeito="",estado=null, chave="";
  function err(m){throw new Error(m);}
  function txt(v,lim){if(typeof v!=="string"||!v.trim()||v.trim().length>(lim||160)||/^[=+@-]|[<>\x00-\x1f\x7f]/.test(v.trim()))err("Texto obrigatório ou inválido.");return v.trim();}
  function date(v){if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v)||isoData_(new Date(v+"T12:00:00"))!==v)err("Data inválida (AAAA-MM-DD).");return v;}
  function money(v){if(typeof v!=="number"||!Number.isFinite(v)||v<=0||v>100000000||Math.abs(v-Math.round(v*100)/100)>1e-9)err("Valor positivo com até 2 decimais.");return v;}
  function integer(v,min,max){if(!Number.isInteger(v)||v<min||v>max)err("Número inteiro fora do intervalo.");return v;}
  function norm(x){return normalizarTextoConciliacao_(x);}
  function en(v,arr){if(arr.indexOf(v)<0)err("Opção inválida: "+v);return v;}
  function find(arr,id,key){if(typeof id!=="string"&&!Number.isSafeInteger(id))err("Informe ID exato.");var r=arr.filter(function(x){return String(x[key||"id"])===String(id);});if(r.length!==1)err("Registro inexistente ou ambíguo.");return r[0];}
  function cat(v){var t=txt(v);var c=d.categorias.filter(function(x){return norm(x.nome)===norm(t);});if(c.length!==1)err("Categoria inexistente ou ambígua.");return c[0].nome;}
  function sameName(arr,key,value,except){return arr.some(function(x){return String(x.id)!==String(except||"")&&norm(x[key])===norm(value);});}
  function lanc(id,allowConsolidado){
    var l=find(d.lancamentos,id);
    var sh=ss.getSheetByName("Lancamentos"),row=encontrarLinhaPorId_(sh,l.id,COL_LANC_ID);
    var r=sh.getRange(row,1,1,18).getValues()[0];
    var st=norm(l.status);
    if(r[15]||st==="PAGO NO CARTAO"||(!allowConsolidado&&st==="CONSOLIDADO")||["HORAS","CARTAO_PLUGGY","BANCO","BANCO_DIFERENCA"].indexOf(l.origem)>=0)err("Lançamento vinculado/liquidado ou de módulo especial; use o procedimento específico.");
    return {l:l,row:r};
  }
  function clock(v){if(typeof v!=="string"||!/^([01]\d|2[0-3]):[0-5]\d$/.test(v))err("Hora inválida HH:MM.");return v;}
  function report(id){
    var r=find(obterRelatoriosHoras().relatorios,id);
    if(r.lancamentoId){var sh=ss.getSheetByName("Lancamentos");var n=encontrarLinhaPorId_(sh,r.lancamentoId,COL_LANC_ID);if(n<2)err("Previsão de horas ausente.");var row=sh.getRange(n,1,1,18).getValues()[0];if(row[15]||["CONSOLIDADO","PAGO NO CARTAO"].indexOf(norm(row[5]))>=0)err("Relatório possui previsão liquidada/vinculada.");return {rel:r,linha:row};}
    return {rel:r,linha:null};
  }
  if(["EDITAR_LANCAMENTO","ADIAR","BAIXAR","EXCLUIR_LANCAMENTO","MARCAR_EM_ABERTO"].indexOf(a)>=0){
    var v=lanc(p.id,false),l=v.l;antes=l;estado=v.row;chave="lanc:"+l.id;
    if(a==="EDITAR_LANCAMENTO"){
      var n={id:l.id,data:p.data===undefined?l.data:date(p.data),descricao:p.descricao===undefined?l.descricao:txt(p.descricao),valor:p.valor===undefined?l.valor:money(p.valor),tipo:p.tipo===undefined?l.tipo:en(p.tipo,["Receita","Despesa"]),categoria:p.categoria===undefined?l.categoria:cat(p.categoria),recorrenciaId:l.recorrenciaId};
      fn=l.recorrenciaId?"atualizarLancamentoAvancado":"atualizarLancamentoBackend";args=l.recorrenciaId?[n,"unico"]:n;depois=n;efeito="Altera somente este lançamento; mantém o status atual.";
    }else if(a==="ADIAR"||a==="MARCAR_EM_ABERTO"){
      var nova=a==="ADIAR"?date(p.data):"";fn="marcarEmAbertoBackend";args=[l.id,nova];depois={data:nova||l.data,status:"Em Aberto"};efeito="Mantém em aberto sem registrar pagamento.";
    }else if(a==="BAIXAR"){
      fn="liquidarLancamentoBackend";args=l.id;depois={data:hojeIso_(),status:"Consolidado",valor:l.valor};efeito="Registra baixa contábil hoje; não movimenta dinheiro. Confirme que o valor já foi pago/recebido.";
    }else{
      if(l.origem==="CALENDAR")err("Exclusão de título da agenda deve ser tratada na origem; não excluir pelo Muse.");
      fn="excluirLancamentoAvancado";args=[l.id,"unico",l.recorrenciaId||"",l.data];efeito="Exclui permanentemente apenas este lançamento.";
    }
  }else if(["RENOMEAR_CATEGORIA","EDITAR_RECORRENCIA","CRIAR_REGRA_BANCO","DESATIVAR_REGRA_BANCO"].indexOf(a)>=0){
    return musePlanoComplementoV3_(pedido,d);
  }else if(a==="CRIAR_CATEGORIA"){
    var nome=txt(p.nome);if(sameName(d.categorias,"nome",nome))err("Categoria já existe.");fn="salvarCategoria";args={nome:nome};depois=args;chave="categoria:"+norm(nome);estado=d.categorias;efeito="Cria categoria.";
  }else if(a==="EXCLUIR_CATEGORIA"){
    var c=find(d.categorias,p.id);if(d.lancamentos.some(function(l){return norm(l.categoria)===norm(c.nome);})||d.recorrenciasConfig.some(function(r){return norm(r.categoria)===norm(c.nome);})||obterRelatoriosHoras().relatorios.some(function(r){return norm(r.categoria)===norm(c.nome);})||lerRegrasConciliacaoV59_().some(function(r){return norm(r.categoria)===norm(c.nome);}))err("Categoria em uso.");
    fn="excluirLinha";args=["Categorias",c.id];antes=c;estado=c;chave="categoria:"+norm(c.nome);efeito="Exclui categoria sem uso identificado.";
  }else if(a==="CRIAR_RECORRENCIA"){
    var freq=en(p.frequencia,["Semanal","Mensal"]),term=en(p.tipoTermino,["nunca","data","ocorrencias"]);
    var ini=date(p.dataInicio),vt=term==="data"?date(p.valorTermino):term==="ocorrencias"?integer(p.valorTermino,1,120):"";
    if(ini<hojeIso_()||(term==="data"&&vt<ini))err("Início futuro/hoje e término válido obrigatórios.");
    args={descricao:txt(p.descricao),valor:money(p.valor),tipo:en(p.tipo,["Receita","Despesa"]),categoria:cat(p.categoria),frequencia:freq,diaAlvo:integer(p.diaAlvo,1,freq==="Semanal"?7:31),dataInicio:ini,tipoTermino:term,valorTermino:vt};
    if(d.recorrenciasConfig.some(function(r){return norm(r.descricao)===norm(args.descricao)&&r.tipo===args.tipo;}))err("Já existe recorrência com esta descrição e tipo.");
    fn="salvarContasRecorrentesMaster";depois=args;estado=d.recorrenciasConfig;chave="rec:"+norm(args.descricao);efeito="Cria série e suas previsões conforme calendário do app (sem término: horizonte de 180 dias).";
  }else if(a==="CANCELAR_RECORRENCIA"){
    var rec=find(d.recorrenciasConfig,p.id,"idSerie"),corte=date(p.data);if(corte<hojeIso_())err("Corte não pode ser passado.");
    var parcelas=d.lancamentos.filter(function(l){return l.recorrenciaId===rec.idSerie&&l.data>=corte;});
    if(!parcelas.length)err("Nenhuma parcela futura para cancelar.");
    parcelas.forEach(function(l){lanc(l.id,false);});
    fn="excluirLancamentoAvancado";args=[parcelas[0].id,"posteriores",rec.idSerie,corte];antes={recorrencia:rec,parcelas:parcelas};estado=antes;chave="rec:"+norm(rec.descricao);efeito="Cancela a série, remove as parcelas a partir do corte e exclui a configuração da recorrência.";
  }else if(a==="CRIAR_CLIENTE"||a==="EDITAR_CLIENTE"){
    var cl=a==="EDITAR_CLIENTE"?find(d.regras,p.id):null;
    var get=function(k){return p[k]!==undefined?p[k]:cl?cl[k]:undefined;};
    var cliente=txt(get("cliente"));if(sameName(d.regras,"cliente",cliente,cl&&cl.id))err("Nome de cliente já cadastrado.");
    var cond=txt(get("condicaoNome"));if(!d.condicoes.some(function(c){return c.nome===cond;}))err("Condição de pagamento inexistente.");
    var nv=get("novoValor"),dv=get("dataVigor"),cf=get("condicaoFutura"),ic=get("inicioCondicaoFutura");
    if(!!nv!==!!dv||!!cf!==!!ic)err("Informe valor/condição futura junto com a vigência.");
    if(cf&&!d.condicoes.some(function(c){return c.nome===cf;}))err("Condição futura inexistente.");
    args={cliente:cliente,valorVisita:money(get("valorVisita")),condicaoNome:cond,modalidadeCobranca:en(get("modalidadeCobranca"),["VISITA","HORA","FIXO_MENSAL"]),novoValor:nv?money(nv):"",dataVigor:dv?date(dv):"",condicaoFutura:cf?txt(cf):"",inicioCondicaoFutura:ic?date(ic):""};
    if(cl)args.id=cl.id;
    validarClienteFixoV606_(args,normalizarCondicaoFutura_(args),args.modalidadeCobranca);
    fn=cl?"atualizarClienteBackend":"salvarRegra";antes=cl;depois=args;estado={clientes:d.regras,condicoes:d.condicoes,agenda:d.lancamentos.filter(function(l){return l.origem==="CALENDAR";})};chave="cliente:"+norm(cl?cl.cliente:cliente);efeito="Salva cadastro e recalcula previsões vinculadas ao calendário pelo procedimento existente.";
  }else if(a==="CRIAR_CONDICAO"){
    var nomeC=txt(p.nome),per=en(p.periodo,["Semanal","Mensal","Diario","Diário"]);
    if(sameName(d.condicoes,"nome",nomeC))err("Condição já existe.");
    var modo=en(p.modoPagamento,["PADRAO","ANTECIPADO"]),dia=String(p.diaPagamento||"");
    if(!/^\d{1,2}(,\d{1,2})?$/.test(dia))err("Dia de pagamento inválido.");
    if(per==="Semanal"&&!/^[0-6]$/.test(dia))err("Semanal: 0=domingo a 6=sábado.");
    if(per==="Mensal"&&dia.split(",").some(function(x){return Number(x)<1||Number(x)>31;}))err("Mensal: dias 1 a 31.");
    args={nome:nomeC,periodo:per,diaCorte:integer(p.diaCorte,per==="Semanal"?0:1,per==="Semanal"?6:31),mesDeslocamento:integer(p.mesDeslocamento,0,24),diaPagamento:dia,modoPagamento:modo};fn="salvarCondicaoPagamento";depois=args;estado=d.condicoes;chave="condicao:"+norm(nomeC);efeito="Cria condição de pagamento; não modifica clientes existentes.";
  }else if(a==="CRIAR_RELATORIO_HORAS"||a==="EDITAR_RELATORIO_HORAS"){
    var rr=a==="EDITAR_RELATORIO_HORAS"?report(p.id):null,old=rr&&rr.rel;
    var g=function(k){return p[k]!==undefined?p[k]:old?old[k]:undefined;};
    var clienteH=txt(g("cliente"));if(!d.regras.some(function(c){return c.cliente===clienteH;}))err("Cliente não cadastrado.");
    args={cliente:clienteH,periodoInicio:date(g("periodoInicio")),periodoFim:date(g("periodoFim")),vencimento:date(g("vencimento")),valorHora:money(g("valorHora")),categoria:cat(g("categoria"))};
    if(args.periodoFim<args.periodoInicio)err("Período inválido.");
    if(old){if(old.horas.some(function(h){return h.data<args.periodoInicio||h.data>args.periodoFim;}))err("Período excluiria horas existentes.");args.id=old.id;}
    if(obterRelatoriosHoras().relatorios.some(function(r){return String(r.id)!==String(args.id||"")&&r.cliente===clienteH&&r.periodoInicio===args.periodoInicio&&r.periodoFim===args.periodoFim;}))err("Já existe relatório para cliente/período.");
    fn="salvarRelatorioHoras";antes=old;depois=args;estado=rr||obterRelatoriosHoras().relatorios;chave="rel:"+String(old?old.id:clienteH+"|"+args.periodoInicio);efeito="Salva relatório e, se já houver horas, recalcula a receita prevista.";
  }else if(a==="ADICIONAR_HORAS"||a==="EXCLUIR_HORAS"){
    var re=report(p.id),rel=re.rel;antes=rel;estado=re;chave="rel:"+rel.id;
    if(a==="ADICIONAR_HORAS"){
      var dt=date(p.data),ent=clock(p.horaEntrada),sai=clock(p.horaSaida),h=horasEntreV514_(ent,sai);
      if(dt<rel.periodoInicio||dt>rel.periodoFim||rel.horas.some(function(x){return x.data===dt&&ent<x.horaSaida&&sai>x.horaEntrada;}))err("Data fora do relatório ou intervalo sobreposto.");
      args={idRelatorio:rel.id,data:dt,horaEntrada:ent,horaSaida:sai,observacao:p.observacao?txt(p.observacao,300):""};fn="salvarHoraRelatorio";depois={hora:args,totalHoras:Math.round((rel.totalHoras+h)*100)/100,valorPrevisto:Math.round((rel.totalHoras+h)*rel.valorHora*100)/100};
    }else{
      var hora=find(rel.horas,p.idHora);args=hora.id;fn="excluirHoraRelatorio";depois={horaRemovida:hora,totalHoras:Math.round((rel.totalHoras-hora.totalHoras)*100)/100,valorPrevisto:Math.round((rel.totalHoras-hora.totalHoras)*rel.valorHora*100)/100};
    }
    efeito="Altera apontamentos e recalcula a previsão de receita vinculada.";
  }else if(a==="CONCILIAR_GRUPO"||a==="PAGAMENTO_FATURA"){
    var mids=a==="PAGAMENTO_FATURA"?[p.id_movimento]:p.ids_movimentos,lids=a==="PAGAMENTO_FATURA"?(p.id?[p.id]:[]):p.ids_lancamentos;
    if(!Array.isArray(mids)||!mids.length||mids.length>20||!Array.isArray(lids)||lids.length>20||new Set(mids.map(String)).size!==mids.length||new Set(lids.map(String)).size!==lids.length)err("Informe IDs únicos dos movimentos e lançamentos (até 20 de cada).");
    var pend=lerMovimentosBancoV59_(),transf=detectarTransferenciasInternasV59_(pend).paresPorId;
    var ms=mids.map(function(id){
      var m=encontrarMovimentoBancoLinhaV510_(txt(id));validarMovimentoNovoV510_(m);
      if(!m.valor||/PENDING|PROCESSING|SCHEDULED|CANCEL|FAILED|REJECT|PENDENTE/.test(norm(m.statusBanco))||transf[m.idPluggy])err("Movimento não liquidado ou transferência interna.");
      if(parecePagamentoCartaoV513_(m)!==(a==="PAGAMENTO_FATURA"))err("Use o procedimento específico para pagamento de fatura.");
      return {idPluggy:m.idPluggy,conta:m.conta,data:m.data,descricao:m.descricao,valor:m.valor,statusBanco:m.statusBanco,statusConciliacao:m.statusConciliacao};
    });
    var tipoG=ms[0].valor<0?"Despesa":"Receita";
    if(ms.some(function(m){return (m.valor<0?"Despesa":"Receita")!==tipoG;}))err("Não misture entradas e saídas.");
    var totalB=ms.reduce(function(sum,m){return sum+Math.round(Math.abs(m.valor)*100);},0);
    var disponiveis=obterLancamentosDisponiveisConciliacaoV601();
    var ls=lids.map(function(id){
      if(a==="PAGAMENTO_FATURA"){
        var l=find(d.lancamentos,id),sh=ss.getSheetByName("Lancamentos"),r=sh.getRange(encontrarLinhaPorId_(sh,l.id,COL_LANC_ID),1,1,18).getValues()[0];
        if(r[15]||norm(l.status)==="CONSOLIDADO"||norm(l.status)==="PAGO NO CARTAO"||l.tipo!=="Despesa"||!(l.origem==="CARTAO_PLUGGY"||norm(l.descricao).indexOf("FATURA CARTAO")===0))err("Selecione previsão de fatura não conciliada.");
        return {id:l.id,data:l.data,descricao:l.descricao,valor:l.valor,tipo:l.tipo,categoria:l.categoria,status:l.status};
      }
      var t=find(disponiveis,id);if(t.tipo!==tipoG||t.valor<=0)err("Lançamento incompatível.");return t;
    });
    chave="grupo:"+mids.map(String).sort().join("|");
    if(!ls.length){
      if(a!=="PAGAMENTO_FATURA")err("Selecione pelo menos um lançamento.");
      var abertas=d.lancamentos.filter(function(l){return (l.origem==="CARTAO_PLUGGY"||norm(l.descricao).indexOf("FATURA CARTAO")===0)&&["PROJETADO","EM ABERTO"].indexOf(norm(l.status))>=0;});
      if(abertas.length)err("Há previsões de fatura; selecione a correspondente antes de criar outra.");
      fn="criarLancamentoBancoV510";args={idPluggy:ms[0].idPluggy,descricao:"PAGAMENTO CARTÃO",categoria:cat("CARTÃO"),lembrar:false};
      antes={movimentos:ms};depois={novoLancamento:{descricao:args.descricao,categoria:args.categoria,valor:totalB/100,tipo:"Despesa",data:ms[0].data,status:"Consolidado"}};estado={movimentos:ms,abertas:abertas};efeito="Registra somente o pagamento já efetivado da fatura; não paga o banco.";
    }else if(a==="PAGAMENTO_FATURA"){
      var shF=ss.getSheetByName("Lancamentos"), rowF=shF.getRange(encontrarLinhaPorId_(shF,ls[0].id,COL_LANC_ID),1,1,18).getValues()[0];
      validarFaturaSelecionadaV609_(rowF,ms[0]);
      var baixa=calcularBaixaFaturaV609_(ls[0].valor,totalB/100);
      fn="conciliarGrupoBancoV515";args={banco:[{idPluggy:ms[0].idPluggy}],fluxo:[{idLancamento:ls[0].id}],observacao:"Pagamento de fatura confirmado via Muse"};
      antes={movimento:ms[0],fatura:ls[0]};depois={dataPagamento:ms[0].data,vencimentoOriginal:ls[0].data,valorPago:baixa.pago,saldoRestante:baixa.restante,statusFatura:baixa.restante>0?"Parcial":"Quitada"};estado={antes:antes,linha:rowF};efeito="Registra somente o pagamento já efetivado; mantém a previsão residual no mesmo vencimento.";
    }else{
      var totalL=ls.reduce(function(sum,l){return sum+Math.round(Number(l.valor)*100);},0),dif=totalB-totalL;
      if(dif!==0&&p.ratearDiferenca!==true)err("Valores divergem; solicite confirmação do usuário para rateio e prepare novamente com ratearDiferenca=true.");
      var rateio=dif===0?ls.map(function(l){return l.valor;}):ratearValorConciliacaoV602_(ls.map(function(l){return l.valor;}),totalB/100);
      var ultima=ms.map(function(m){return m.data;}).sort().pop();
      fn="conciliarGrupoBancoV515";args={banco:ms.map(function(m){return {idPluggy:m.idPluggy};}),fluxo:ls.map(function(l){return {idLancamento:l.id};}),ratearDiferenca:dif!==0,observacao:"Conciliação confirmada via Muse"};
      antes={movimentos:ms,lancamentos:ls,totalBanco:totalB/100,totalPrevisto:totalL/100};depois={data:ultima,status:"Consolidado",diferenca:dif/100,realizado:ls.map(function(l,i){return {id:l.id,descricao:l.descricao,previsto:l.valor,realizado:rateio[i]};})};estado=antes;efeito="Concilia o grupo, preserva os valores previstos e grava realizados; não movimenta dinheiro.";
    }
  }else if(a==="REGISTRAR_PAGAMENTO_CARTAO"){
    var v=lanc(p.id,false),l=v.l;if(l.tipo!=="Despesa")err("Somente despesa.");
    var card=find(lerCartoesV513_(),p.accountId,"accountId"),dt=date(p.data),n=integer(p.parcelas,1,48);
    if(dt>hojeIso_())err("Registre somente pagamento já efetivado.");
    fn="pagarLancamentoComCartaoV516";args={idLancamento:l.id,accountId:card.accountId,cartao:card.nome,parcelas:n,dataPagamento:dt};antes=l;depois={status:"Pago no cartao",cartao:card.nome,conta:card.conta,data:dt,parcelas:n};estado={linha:v.row,cartao:card.accountId};chave="lanc:"+l.id;efeito="Marca despesa paga no cartão, sem nova saída bancária. Não realiza pagamento.";
  }else if(a==="IGNORAR_MOVIMENTO"){
    var m=encontrarMovimentoBancoLinhaV510_(txt(p.id_movimento));validarMovimentoNovoV510_(m);antes={idPluggy:m.idPluggy,conta:m.conta,data:m.data,descricao:m.descricao,valor:m.valor,statusBanco:m.statusBanco,statusConciliacao:m.statusConciliacao};estado=antes;fn="ignorarMovimentoBancoV510";args=m.idPluggy;chave="banco:"+m.idPluggy;efeito="Marca movimento ignorado; não cria lançamento.";
  }else if(a==="CONCILIAR_COMPRA_CARTAO"){
    var mov=lerMovimentosCartaoV513_().filter(function(x){return x.idPluggy===p.id_movimento;})[0];
    if(!mov||!compraConciliavelCartaoV604_(mov)||mapaConciliacaoCartaoV604_()[mov.idPluggy])err("Compra indisponível.");
    var alvo=find(obterPrevisoesCartaoV604(),p.id);var cb=Math.round(Math.abs(mov.valor)*100),cp=Math.round(alvo.valor*100);
    if(cb!==cp&&Number(mov.totalParcelas)>1)err("Compra parcelada exige valor da parcela.");
    fn="conciliarCompraCartaoV604";args={idPluggy:mov.idPluggy,idLancamento:String(alvo.id),valorPrevistoCentavos:cp,valorCompraCentavos:cb,confirmarDiferenca:cb!==cp};antes={compra:mov,previsao:alvo};depois={status:"Pago no cartao",diferenca:(cb-cp)/100};estado=antes;chave="cartao:"+mov.idPluggy;efeito="Vincula compra à previsão; não lança saída bancária.";
  }else err("Ação não disponível.");
  var previa={acao:a,antes:antes,depois:depois,efeito:efeito};
  return {museGestaoVersao:2,funcao:fn,args:args,chave:chave,previa:previa,selo:museGestaoHashV2_([a,args,estado,previa])};
}

/* Complementos de gestão: plano restrito, confirmação e revalidação pelo
   doPost. Não modifica lançamentos liquidados em edição de recorrência. */
function musePlanoComplementoV3_(pedido,d) {
  var a=pedido.acao,p=pedido.dados||{},ss=SpreadsheetApp.getActiveSpreadsheet();
  var antes=null,depois=null,efeito="",chave="",dados=[],estado=[];
  function fail(m){throw new Error(m);}
  function norm(v){return normalizarTextoConciliacao_(v);}
  function txt(v){if(typeof v!=="string"||!v.trim()||v.trim().length>160||/^[=+@-]|[<>\x00-\x1f\x7f]/.test(v.trim()))fail("Texto inválido.");return v.trim();}
  function find(xs,id,k){var r=xs.filter(function(x){return String(x[k||"id"])===String(id);});if(r.length!==1)fail("Registro inexistente ou ambíguo.");return r[0];}
  function cat(v){var r=d.categorias.filter(function(x){return norm(x.nome)===norm(txt(v));});if(r.length!==1)fail("Categoria inexistente ou ambígua.");return r[0].nome;}
  function rows(sheet,n){var sh=ss.getSheetByName(sheet);return sh&&sh.getLastRow()>1?sh.getRange(2,1,sh.getLastRow()-1,n).getValues():[];}
  function add(sheet,row,col,old,val){dados.push({sheet:sheet,row:row,col:col,old:old,val:val});}
  if(a==="RENOMEAR_CATEGORIA"){
    var c=find(d.categorias,p.id),novo=txt(p.nome);
    if(["CARTAO","CONSULTORIA","EMPRESA","IMPOSTOS","SEM CATEGORIA"].indexOf(norm(c.nome))>=0)fail("Categoria de sistema protegida.");
    if(d.categorias.some(function(x){return String(x.id)!==String(c.id)&&norm(x.nome)===norm(novo);}))fail("Nome já utilizado.");
    if(novo===c.nome)fail("Nenhuma alteração.");
    var specs=[["Categorias",1,2],["Lancamentos",5,18],["RecorrenciasConfig",5,10],["RelatoriosHoras",7,10],["RegrasConciliacao",6,9]];
    var cont={};
    specs.forEach(function(spec){
      rows(spec[0],spec[2]).forEach(function(r,i){
        if(norm(r[spec[1]-1])===norm(c.nome)){
          add(spec[0],i+2,spec[1],r[spec[1]-1],novo);cont[spec[0]]=(cont[spec[0]]||0)+1;estado.push([spec[0],i+2,r]);
        }
      });
    });
    if(cont.Categorias!==1)fail("Cadastro de categoria ambíguo.");
    antes={categoria:c.nome,id:c.id};depois={categoria:novo,registros_afetados:cont};efeito="Renomeia categoria e suas referências nos cinco cadastros conhecidos, inclusive histórico. Não altera valores ou datas.";chave="categoria:"+norm(c.nome);
  }else if(a==="EDITAR_RECORRENCIA"){
    var rec=find(d.recorrenciasConfig,p.id,"idSerie");
    var n={descricao:p.descricao===undefined?rec.descricao:txt(p.descricao),valor:p.valor===undefined?rec.valor:p.valor,categoria:p.categoria===undefined?rec.categoria:cat(p.categoria)};
    if(typeof n.valor!=="number"||!Number.isFinite(n.valor)||n.valor<=0||n.valor>100000000||Math.abs(n.valor-Math.round(n.valor*100)/100)>1e-9)fail("Valor inválido.");
    if(p.data!==undefined||p.dataInicio!==undefined||p.diaAlvo!==undefined||p.frequencia!==undefined||p.tipo!==undefined||p.tipoTermino!==undefined||p.valorTermino!==undefined)fail("Esta edição mantém frequência, calendário, tipo e término; para alterar esses campos use o app.");
    var conf=rows("RecorrenciasConfig",10),idx=conf.findIndex(function(r){return String(r[0])===String(rec.idSerie);});
    if(idx<0)fail("Série não encontrada.");
    [[2,n.descricao],[3,n.valor],[5,n.categoria]].forEach(function(v){if(conf[idx][v[0]-1]!==v[1])add("RecorrenciasConfig",idx+2,v[0],conf[idx][v[0]-1],v[1]);});
    estado.push(conf[idx]);var afetadas=[],preservadas=0;
    rows("Lancamentos",18).forEach(function(r,i){
      if(String(r[6])!==String(rec.idSerie))return;
      var dt=isoData_(r[0]);
      if(dt<hojeIso_()||norm(r[5])!=="PROJETADO"||r[11]||r[15]||r[8]!=="RECORRENCIA"){preservadas++;return;}
      estado.push(r);afetadas.push({id:String(r[7]),data:dt,descricao:r[1],valor:r[2],categoria:r[4]});
      [[2,n.descricao],[3,n.valor],[5,n.categoria]].forEach(function(v){if(r[v[0]-1]!==v[1])add("Lancamentos",i+2,v[0],r[v[0]-1],v[1]);});
    });
    if(!dados.length)fail("Nenhuma alteração.");
    antes={recorrencia:rec,parcelas:afetadas};depois={descricao:n.descricao,valor:n.valor,categoria:n.categoria,parcelas_afetadas:afetadas.length,parcelas_preservadas:preservadas};efeito="Edita configuração e parcelas projetadas de hoje em diante sem ajuste manual ou vínculo. Preserva datas, tipo, frequência, histórico e parcelas ajustadas.";chave="rec:"+norm(rec.descricao);
  }else if(a==="CRIAR_REGRA_BANCO"){
    var conta=String(p.conta||"");if(["PF","PJ"].indexOf(conta)<0)fail("Conta PF ou PJ obrigatória.");
    var padrao=txt(p.padraoBanco),desc=txt(p.descricao),categoria=cat(p.categoria),tipo=p.tipo;
    if(norm(padrao).length<5||["Receita","Despesa"].indexOf(tipo)<0)fail("Padrão específico (mínimo 5 caracteres) e tipo obrigatórios.");
    var regras=rows("RegrasConciliacao",9);
    if(regras.some(function(r){return norm(r[1])===conta&&norm(r[2])===norm(padrao)&&norm(r[4])===norm(tipo);}))fail("Regra já existe; revise a regra atual.");
    depois={conta:conta,padraoBanco:padrao,descricao:desc,categoria:categoria,tipo:tipo,automatico:"NAO",ativo:"SIM"};
    estado=regras;chave="regra:"+conta+":"+norm(padrao)+":"+tipo;efeito="Cria apenas sugestão de classificação, nunca conciliação automática.";
  }else if(a==="DESATIVAR_REGRA_BANCO"){
    var rr=rows("RegrasConciliacao",9),ri=rr.findIndex(function(r){return String(r[0])===String(p.id);});
    if(ri<0||["SIM","TRUE","1"].indexOf(norm(rr[ri][8]))<0)fail("Regra ativa não encontrada.");
    var x=rr[ri];antes={id:x[0],conta:x[1],padraoBanco:x[2],descricao:x[3],tipo:x[4],categoria:x[5]};depois={ativo:"NAO"};estado=[x];add("RegrasConciliacao",ri+2,9,x[8],"NAO");chave="regra:"+x[1]+":"+norm(x[2])+":"+x[4];efeito="Desativa sugestão futura, sem modificar lançamentos existentes.";
  }else fail("Ação inválida.");
  // Sem fórmulas ou células já alteradas: falha fechada.
  var porAba={};dados.forEach(function(x){(porAba[x.sheet]||(porAba[x.sheet]=[])).push(x);});
  Object.keys(porAba).forEach(function(k){
    var sh=ss.getSheetByName(k),ls=porAba[k];var first=Math.min.apply(null,ls.map(function(x){return x.row;})),last=Math.max.apply(null,ls.map(function(x){return x.row;})),min=Math.min.apply(null,ls.map(function(x){return x.col;})),max=Math.max.apply(null,ls.map(function(x){return x.col;}));
    var fs=sh.getRange(first,min,last-first+1,max-min+1).getFormulas();
    if(ls.some(function(x){return !!fs[x.row-first][x.col-min];}))fail("Há fórmula em célula afetada; revisão manual obrigatória.");
  });
  var previa={acao:a,antes:antes,depois:depois,efeito:efeito};
  var args={pedido:pedido};
  return {museGestaoVersao:2,funcao:"museAplicarComplementoV3",args:args,chave:chave,previa:previa,selo:museGestaoHashV2_([args,estado,dados,previa]) ,alteracoes:dados};
}
function museAplicarComplementoV3(args) {
  var plano=musePlanoComplementoV3_(args.pedido,obterDadosIniciais({somenteConsultaMuse:true})),ss=SpreadsheetApp.getActiveSpreadsheet();
  if(args.pedido.acao==="CRIAR_REGRA_BANCO"){
    var d=plano.previa.depois;
    salvarRegraAprendidaBancoV510_({conta:d.conta},{lembrar:true,padraoBanco:d.padraoBanco,descricao:d.descricao,categoria:d.categoria},d.tipo);
  }else{
    var grupos={};plano.alteracoes.forEach(function(x){var key=JSON.stringify([x.sheet,x.val]);(grupos[key]||(grupos[key]=[])).push(x);});
    var aplicados=[];
    function a1(x){var col=x.col,str="";while(col){col--;str=String.fromCharCode(65+col%26)+str;col=Math.floor(col/26);}return str+x.row;}
    try{
      Object.keys(grupos).forEach(function(k){var g=grupos[k],sh=ss.getSheetByName(g[0].sheet);aplicados=aplicados.concat(g);sh.getRangeList(g.map(a1)).setValue(g[0].val);});
      SpreadsheetApp.flush();
    }catch(e){
      // Best-effort rollback; uncertain outcome remains blocked by the MCP ledger.
      aplicados.forEach(function(x){try{ss.getSheetByName(x.sheet).getRange(x.row,x.col).setValue(x.old);}catch(ignored){}});
      throw new Error("Falha ao atualizar; confira o aplicativo antes de repetir.");
    }
  }
  registrarLog_("MUSE_"+args.pedido.acao,plano.chave,JSON.stringify(plano.previa.depois));
  return "Operação confirmada: "+args.pedido.acao+".";
}

/* Ciclos de compras: dia 10 inclusive; dia 11 pertence ao próximo mês.
   Dia 20 é o vencimento e a data de projeção do caixa.
   Não confundir compras do ciclo com saldo a pagar; pagamentos antecipados
   e créditos devem ser alocados à fatura correta antes de gravar previsão. */
function vencimentoCompraCartaoV608_(data) {
  var m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(data||""));
  if(!m)return null;
  var ano=Number(m[1]),mes=Number(m[2]),dia=Number(m[3]);
  if(mes<1||mes>12||dia<1||dia>new Date(Date.UTC(ano,mes,0)).getUTCDate())return null;
  if(dia>=11){mes++;if(mes===13){mes=1;ano++;}}
  return String(ano).padStart(4,"0")+"-"+String(mes).padStart(2,"0")+"-20";
}
function ciclosComprasCartaoV608_(movimentos) {
  var grupos={},vistos={};
  (movimentos||[]).forEach(function(m){
    if(!m.idPluggy||vistos[m.idPluggy]||!m.accountId||normalizarTextoConciliacao_(m.tipo)!=="DEBIT"||!(Number(m.valor)>0))return;
    vistos[m.idPluggy]=true;
    var status=normalizarTextoConciliacao_(m.statusPluggy);
    if(/CANCEL|FAIL|REJECT|DECLIN|VOID/.test(status))return;
    var data=vencimentoCompraCartaoV608_(m.data);if(!data)return;
    var key=JSON.stringify([m.accountId,data]);
    var g=grupos[key]||(grupos[key]={accountId:m.accountId,conta:m.conta,cartao:m.cartao,projecao:data,centavos:0,pendentes:0,quantidade:0});
    var cents=Math.round(Number(m.valor)*100);
    g.centavos+=cents;g.quantidade++;
    if(status==="PENDING")g.pendentes+=cents;
  });
  return Object.keys(grupos).map(function(key){var g=grupos[key];return {accountId:g.accountId,conta:g.conta,cartao:g.cartao,projecao:g.projecao,comprasBrutas:g.centavos/100,comprasPendentes:g.pendentes/100,quantidade:g.quantidade,observacao:"Compras brutas importadas; não representam saldo a pagar. Créditos, pagamentos, estornos e parcelas futuras exigem revisão separada."};}).sort(function(a,b){return a.projecao.localeCompare(b.projecao)||a.accountId.localeCompare(b.accountId);});
}

/* V6.0.9: a data da compra define o ciclo; o pagamento depende do ciclo
   selecionado e confirmado, não da data em que o dinheiro saiu. */
function ehPrevisaoFaturaV609_(r) {
  var st=normalizarTextoConciliacao_(r[5]);
  return (st==="PROJETADO"||st==="EM ABERTO") &&
    (String(r[8])==="CARTAO_PLUGGY"||normalizarTextoConciliacao_(r[1]).indexOf("FATURA CARTAO")===0);
}
function previsoesFaturaAbertasV609_() {
  var sh=SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Lancamentos");
  if(!sh||sh.getLastRow()<2)return [];
  return sh.getRange(2,1,sh.getLastRow()-1,18).getValues().filter(ehPrevisaoFaturaV609_).map(function(r){
    return {id:String(r[7]),accountId:String(r[9]||"").split("|")[1]||"",descricao:String(r[1]),vencimento:isoData_(r[0]),saldo:Number(r[2]),status:String(r[5])};
  });
}
function validarFaturaSelecionadaV609_(r,m) {
  if(!ehPrevisaoFaturaV609_(r)||r[15]||normalizarTextoConciliacao_(r[3])!=="DESPESA")throw new Error("Fatura não está aberta ou já está vinculada.");
  var key=String(r[9]||"").split("|"), cards=lerCartoesV513_();
  if(key[0]!=="CARTAO"||!key[1]||key.length!==3)throw new Error("Fatura sem identificação inequívoca do cartão e do ciclo.");
  if(!cards.some(function(x){return x.accountId===key[1]&&String(x.conta).toUpperCase()===String(m.conta).toUpperCase();}))throw new Error("Cartão e conta do pagamento incompatíveis.");
  var venc=isoData_(r[0]);
  if(venc!==key[2]||!/^\d{4}-\d{2}-(20|21)$/.test(venc))throw new Error("Ciclo de fatura inválido.");
  if(previsoesFaturaAbertasV609_().filter(function(x){return x.accountId===key[1]&&x.vencimento.substring(0,7)===venc.substring(0,7);}).length!==1)throw new Error("Previsão do ciclo duplicada; revise antes de conciliar.");
}
function calcularBaixaFaturaV609_(previsto,pago) {
  var p=Math.round(Number(previsto)*100),v=Math.round(Number(pago)*100);
  if(!Number.isSafeInteger(p)||!Number.isSafeInteger(v)||p<=0||v<=0||v>p)throw new Error("Pagamento inválido ou acima da previsão; revise o saldo do ciclo antes de conciliar.");
  return {pago:v/100,restante:(p-v)/100};
}
