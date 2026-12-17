# Fluxo de Caixa RF / Muse - Cloudflare Workers Free

Versão 0.6.2: ferramentas MCP de consulta com autenticação Bearer. Ferramentas de gravação desativadas no código, independentemente das variáveis de ambiente. Nenhum token no repositório. A compatibilidade do Bearer com o Muse ainda requer homologação; OAuth 2.1/PKCE não está implementado.

## Configuração obrigatória
Worker fluxo-caixa-muse > Settings > Variables and secrets > Add > Secret.
Nome MUSE_TOKEN, valor aleatório de 32 bytes em hexadecimal (64 caracteres). Não utilizar token do GitHub ou Cloudflare. Registrar o mesmo valor no cliente MCP como Authorization: Bearer <token>. Sem segredo configurado, sem token ou com token inválido, /mcp retorna 401. /health é público e informa apenas a configuração, sem dados privados. Antes de publicar, revisar o acesso direto ao backend e usar ambiente isolado com dados fictícios. Consultar /health e testar /mcp sem token (401). A conexão ao Muse deve ser autorizada pelo proprietário, usando apenas o campo seguro de credenciais, nunca o chat. Referência de compatibilidade OAuth: https://api.omie.com.br/docs/mcp (implementação da Omie, não especificação oficial da Meta).

## Deploy
Branch integracao-muse-mcp, root directory /muse_cloudflare, build npm install, deploy npx wrangler deploy. npm install executa postinstall para gerar src/backend.generated.js, ignorado no Git. CI: npm test, npm run build. A pasta não está na main. O plano Free tem limites de consumo; não contratar plano pago.

## Limitações
- Consultas reais: saldo consolidado e projeção por data, lançamentos por intervalo e filtros, categorias. Não é saldo bancário. A regra exclui despesas pagas no cartão e inclui pendências vencidas, como o cockpit padrão.
- O backend existente obterDadosIniciais pode realizar as sincronizações normais do aplicativo. O código legado doPost não valida identidade no método examinado; o token protege este Worker, não resolve a segurança do endpoint antigo. Revisar a proteção do backend separadamente.
- A reserva persistente no Durable Object bloqueia reenvio pelo mesmo ID e operações de conteúdo igual durante 24 horas; operações com resultado incerto permanecem bloqueadas até revisão. A idempotência não é transacional com o Apps Script legado. Não apague nem recrie a classe/namespace MuseLedger. Nenhum segredo ou dado financeiro real é usado no CI.

## Diagnóstico de conciliação (0.6.2)
- `diagnosticar_conciliacao` usa somente consultas e exibe a prévia ou a classe de erro. Não persiste rascunho, não gera confirmação e não pode executar gravações. A categoria é obrigatória para simular CRIAR.
- O diagnóstico distingue falha de conexão, timeout, HTTP, JSON e erros conhecidos do Apps Script. Detalhes internos desconhecidos permanecem protegidos.

## Gravações bloqueadas (0.6.2)
- Não habilitar gravações por configuração nem publicar versões antigas para contornar o bloqueio.
- Antes de reativar: aprovação humana autenticada fora das ferramentas MCP, vinculada ao conteúdo exato e com validade limitada; idempotência persistente no backend sob lock, incluindo recuperação de resultado incerto; testes com backend simulado.
- `/health` deve informar `gravacoes:false`. Nenhum lançamento real deve ser criado para testar.
- O backend legado precisa de autenticação própria; proteger o Worker não protege chamadas diretas ao Apps Script.

## Pluggy webhook v0.4.1
Endpoint POST /pluggy/webhook. Configure PLUGGY_WEBHOOK_CLIENT_ID, PLUGGY_WEBHOOK_ENABLED=true e segredo separado. Preferência: PLUGGY_WEBHOOK_SIGNING_SECRET no formato whsec_ seguido de 64 hex (HMAC do corpo bruto e timestamp). Alternativa: PLUGGY_WEBHOOK_TOKEN aleatório de 64 hex, enviado no cabeçalho X-Webhook-Token; apenas se a interface não oferecer cabeçalho/assinatura, pode usar /pluggy/webhook/<token> como URL privada (não compartilhar URL, pode aparecer em logs). Não reutilizar MUSE_TOKEN nem trocar o client secret atual da Pluggy. Se configurar assinatura, não aceita fallback por token. O endpoint permanece fechado até configuração completa.
Aceita item/updated e eventos de mudança de transações; recomenda-se iniciar somente com item/updated e item/error, se o Passport permitir seleção. Eventos de erro/ação são registrados, não iniciam importação. Deduplicação por eventId, fila SQLite persistente, janela de agrupamento de 60 s; chama somente importarTudoPluggyV513 do backend existente, que usa as credenciais já configuradas e o lock do doPost. Não envia PATCH para sincronizar banco, não confia nos dados financeiros/URLs do webhook e não altera diretamente lançamentos. Exclusões recebidas disparam releitura, não remoção de registros locais. Mantém monitor de 30 min como contingência. Falhas/incerteza são registradas sem retry imediato; o monitor existente segue funcionando. GET /pluggy/status exige Bearer MUSE_TOKEN e mostra contadores e último processamento, sem payload financeiro. /health informa se o webhook está configurado. O push existente continua no monitor; a importação disparada pelo webhook ainda não envia push imediato e a rotina de monitor pode não notificar itens já importados. Validar entrega real, importação e notificação antes de considerar a automação completa.

## Candidato 0.6.3-rc.1 — branch isolada (não publicar sem homologação)
- Proposta limitada a CRIAR e CONCILIAR 1:1. O MCP prepara uma prévia e entrega um link; nenhuma ferramenta MCP confirma a operação.
- O proprietário revisa a prévia em página do Worker, usando um segredo independente, e confirma com ação explícita. O nonce de uso único expira em até cinco minutos; a prévia expira em 15 minutos. Mudanças de prévia invalidam a aprovação antiga. Tentativas de senha por prévia limitadas. O ledger mantém bloqueio em resultado incerto.
- Por padrão, indisponível. Em ambiente de homologação isolado, configure um segredo aleatório exclusivo de alta entropia (MUSE_APPROVAL_SECRET, 24–128 caracteres, diferente de MUSE_TOKEN), MUSE_APPROVAL_ENABLED=true e MUSE_ENABLE_WRITES=true. Nunca forneça o segredo ao Muse ou no chat. O endereço de aprovação atualmente é o host de produção conhecido; adaptar para homologação antes de qualquer teste externo.
- Revisar e testar integração do Durable Object, aprovação expirada/repetida, concorrência e proteção do Apps Script antes de publicar. O Apps Script legado ainda tem rotas de escrita sem autenticação própria; a aprovação no Worker não corrige isso. Nenhum teste com dados reais. Transferências, grupos, faturas, gestão e lançamento avulso continuam bloqueados.

## 0.6.4 — conciliação no chat
- Escopo: CRIAR e CONCILIAR individuais; lançamento contábil de movimento já ocorrido, sem pagamento ou transferência de dinheiro. Preparar persiste somente prévia. Confirmar é escrita sensível, deve ser classificada como tal no Muse; o cliente deve manter aprovação individual a cada uso (Allow once/Deny), nunca Always allow. O servidor não verifica independentemente se o cliente mostrou essa autorização; o parâmetro booleano não constitui prova de consentimento humano. Referência: https://platform.muse.ai/docs, seção 3.3.
- A aprovação é vinculada ao ID e ao resumo integral exato da prévia. Expiração, revalidação do backend sob lock e bloqueio de repetição/resultado incerto permanecem. O canal de link existente permanece para compatibilidade; não é necessário ao fluxo de chat. As variáveis existentes são mantidas; não criar outras. Demais ferramentas de gravação continuam indisponíveis. A configuração de permissões e a integração de ponta a ponta do cliente real ainda exigem verificação; não afirmar que o consentimento nativo foi homologado apenas por testes unitários.
