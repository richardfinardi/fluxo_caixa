# Fluxo de Caixa RF / Muse - Cloudflare Workers Free

Versão 0.4.0: consultas e inclusão de receitas/despesas avulsas por MCP, com token, confirmação em duas etapas e registro persistente. O Worker utiliza exclusivamente obterDadosIniciais do backend já usado pelo aplicativo; o endpoint é localizado durante npm install a partir de index.html, sem imprimi-lo. Nenhum token no repositório.

## Configuração obrigatória
Worker fluxo-caixa-muse > Settings > Variables and secrets > Add > Secret.
Nome MUSE_TOKEN, valor aleatório de 32 bytes em hexadecimal (64 caracteres). Não utilizar token do GitHub ou Cloudflare. Registrar o mesmo valor no cliente MCP como Authorization: Bearer <token>. Sem segredo configurado, sem token ou com token inválido, /mcp retorna 401. /health é público e informa apenas a configuração, sem dados privados. Após o novo deploy, consultar /health e testar /mcp sem token (401), depois autenticar o Muse e comparar com o aplicativo.

## Deploy
Branch integracao-muse-mcp, root directory /muse_cloudflare, build npm install, deploy npx wrangler deploy. npm install executa postinstall para gerar src/backend.generated.js, ignorado no Git. CI: npm test, npm run build. A pasta não está na main. O plano Free tem limites de consumo; não contratar plano pago.

## Limitações
- Consultas reais: saldo consolidado e projeção por data, lançamentos por intervalo e filtros, categorias. Não é saldo bancário. A regra exclui despesas pagas no cartão e inclui pendências vencidas, como o cockpit padrão.
- O backend existente obterDadosIniciais pode realizar as sincronizações normais do aplicativo. O código legado doPost não valida identidade no método examinado; o token protege este Worker, não resolve a segurança do endpoint antigo. Revisar a proteção do backend separadamente.
- A reserva persistente no Durable Object bloqueia reenvio pelo mesmo ID e operações de conteúdo igual durante 24 horas; operações com resultado incerto permanecem bloqueadas até revisão. A idempotência não é transacional com o Apps Script legado. Não apague nem recrie a classe/namespace MuseLedger. Nenhum segredo ou dado financeiro real é usado no CI.

## Lançamentos v0.4.0
- MUSE_ENABLE_WRITES=true e binding MUSE_LEDGER configurados no wrangler. A migração cria Durable Object SQLite no plano Free; não requer D1 nem serviço pago. keep_vars preserva configurações de runtime.
- preparar_lancamento: descricao, valor positivo, vencimento ISO, tipo Receita/Despesa, categoria cadastrada, situacao Projetado (data futura) ou Consolidado (hoje/passado efetivamente recebido/pago). Não registra dinheiro no banco nem faz transferência.
- Apresente todos os campos ao usuário e aguarde confirmação explícita em nova mensagem. confirmar_lancamento recebe id_confirmacao e confirmado_pelo_usuario=true. O rascunho expira em 15 minutos. A confirmação é conversacional, não uma prova criptográfica de presença humana independente.
- Usa a função existente salvarLancamentoManual, sem modificar o Apps Script. Vencimentos de hoje/passados ainda em aberto não são suportados por essa função; não marque como consolidado por engano.
- Se ocorrer erro/timeout após reserva, não repetir. Verifique manualmente se o lançamento aparece no fluxo. Nunca simule um lançamento em produção para testar.
- /health informa gravacoes=true quando o token, binding e flag estão configurados. Isso não comprova gravação real; teste de ponta a ponta depende de um lançamento genuíno autorizado pelo proprietário.

## Pluggy webhook v0.4.1
Endpoint POST /pluggy/webhook. Configure PLUGGY_WEBHOOK_CLIENT_ID, PLUGGY_WEBHOOK_ENABLED=true e segredo separado. Preferência: PLUGGY_WEBHOOK_SIGNING_SECRET no formato whsec_ seguido de 64 hex (HMAC do corpo bruto e timestamp). Alternativa: PLUGGY_WEBHOOK_TOKEN aleatório de 64 hex, enviado no cabeçalho X-Webhook-Token; apenas se a interface não oferecer cabeçalho/assinatura, pode usar /pluggy/webhook/<token> como URL privada (não compartilhar URL, pode aparecer em logs). Não reutilizar MUSE_TOKEN nem trocar o client secret atual da Pluggy. Se configurar assinatura, não aceita fallback por token. O endpoint permanece fechado até configuração completa.
Aceita item/updated e eventos de mudança de transações; recomenda-se iniciar somente com item/updated e item/error, se o Passport permitir seleção. Eventos de erro/ação são registrados, não iniciam importação. Deduplicação por eventId, fila SQLite persistente, janela de agrupamento de 60 s; chama somente importarTudoPluggyV513 do backend existente, que usa as credenciais já configuradas e o lock do doPost. Não envia PATCH para sincronizar banco, não confia nos dados financeiros/URLs do webhook e não altera diretamente lançamentos. Exclusões recebidas disparam releitura, não remoção de registros locais. Mantém monitor de 30 min como contingência. Falhas/incerteza são registradas sem retry imediato; o monitor existente segue funcionando. GET /pluggy/status exige Bearer MUSE_TOKEN e mostra contadores e último processamento, sem payload financeiro. /health informa se o webhook está configurado. O push existente continua no monitor; a importação disparada pelo webhook ainda não envia push imediato e a rotina de monitor pode não notificar itens já importados. Validar entrega real, importação e notificação antes de considerar a automação completa.
