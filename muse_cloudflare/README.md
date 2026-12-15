# Muse - Cloudflare Workers (Free)
Homologação pública exclusivamente com dados fictícios. Não contém credenciais, acesso ao Google Apps Script, nem operações de gravação. Não usar como produção.

## Deploy no plano Workers Free
No painel Cloudflare existente, Workers & Pages > Create application > Import a repository. Autorize somente richardfinardi/fluxo_caixa. Escolha branch integracao-muse-mcp; nome do Worker fluxo-caixa-muse; diretório raiz muse_cloudflare; build command npm install; deploy command npx wrangler deploy. Não selecionar planos pagos. O painel fornece o domínio workers.dev; use /health para teste e /mcp para o cliente.

Build local/CI: npm install; npm run check; npm run build.
A documentação oficial do handler está em https://developers.cloudflare.com/agents/model-context-protocol/apis/handler-api/ . O Free tem limite de 100 mil requisições/dia e 10 ms de CPU por invocação; é necessário validar o consumo e compatibilidade em homologação. Não requer volume, KV, D1 ou Durable Object nessa etapa.

Antes de usar dados reais, implementar OAuth com autorização do proprietário, endpoint protegido no Apps Script e aprovação independente para gravações; teste de integração com Muse obrigatório. Não habilitar produção apenas alterando variáveis. Não disponibilizar tokens no GitHub.

## Primeiro deploy
A pasta muse_cloudflare existe somente na branch integracao-muse-mcp. Em Settings > Builds, selecione e salve essa branch como Production branch. Não repita um build antigo da main: ele falhará com root directory not found. Um novo push nesta branch dispara o build configurado, desde que a instalação GitHub esteja autorizada e builds estejam habilitados. Confirme a branch e o SHA do novo build antes de testar /health.
