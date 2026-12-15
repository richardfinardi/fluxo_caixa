# Fluxo de Caixa RF / Muse - Cloudflare Workers Free

Versão 0.3.0: consultas reais por MCP. Não há ferramentas de gravação. O Worker utiliza exclusivamente obterDadosIniciais do backend já usado pelo aplicativo; o endpoint é localizado durante npm install a partir de index.html, sem imprimi-lo. Nenhum token no repositório.

## Configuração obrigatória
Worker fluxo-caixa-muse > Settings > Variables and secrets > Add > Secret.
Nome MUSE_TOKEN, valor aleatório de 32 bytes em hexadecimal (64 caracteres). Não utilizar token do GitHub ou Cloudflare. Registrar o mesmo valor no cliente MCP como Authorization: Bearer <token>. Sem segredo configurado, sem token ou com token inválido, /mcp retorna 401. /health é público e informa apenas a configuração, sem dados privados. Após o novo deploy, consultar /health e testar /mcp sem token (401), depois autenticar o Muse e comparar com o aplicativo.

## Deploy
Branch integracao-muse-mcp, root directory /muse_cloudflare, build npm install, deploy npx wrangler deploy. npm install executa postinstall para gerar src/backend.generated.js, ignorado no Git. CI: npm test, npm run build. A pasta não está na main. O plano Free tem limites de consumo; não contratar plano pago.

## Limitações
- Consultas reais: saldo consolidado e projeção por data, lançamentos por intervalo e filtros, categorias. Não é saldo bancário. A regra exclui despesas pagas no cartão e inclui pendências vencidas, como o cockpit padrão.
- O backend existente obterDadosIniciais pode realizar as sincronizações normais do aplicativo. O código legado doPost não valida identidade no método examinado; o token protege este Worker, não resolve a segurança do endpoint antigo. Revisar a proteção do backend separadamente.
- Não habilitar gravações sem idempotência persistente no backend, aprovação explícita e teste isolado. Nenhum segredo ou dado financeiro real é usado no CI.
