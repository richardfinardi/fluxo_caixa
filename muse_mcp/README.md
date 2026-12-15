# Integração Muse / Fluxo de Caixa RF

Versão inicial, em branch isolada. O aplicativo e a implantação de produção não foram alterados.

## Operações MCP
- listar_categorias
- consultar_lancamentos (intervalo, tipo, pendências, descrição)
- consultar_saldo (consolidado e projetado)
- preparar_lancamento (sem gravação)
- confirmar_lancamento (receita ou despesa avulsa, somente após confirmação)

O adaptador usa os métodos existentes obterDadosIniciais e salvarLancamentoManual. A regra atual de status é preservada: data de hoje/passada = Consolidado; futura = Projetado. O saldo segue a lógica do cockpit, não é o saldo bancário do Pluggy. Não há PIX, transferência, exclusão ou alteração de lançamentos nesta versão. A consulta existente pode disparar a sincronização normal do Calendar e de horas.

## Teste sem acesso a dados reais
    cd muse_mcp
    python -m pip install -r requirements.txt
    python -m unittest -v test_flow

## Publicação (pendente)
Hospedar em serviço HTTPS com disco persistente e uma instância inicialmente. Configurar provedor OAuth com autorização por código + PKCE, discovery e cliente compatível com Muse. Tokens de acesso JWT RS256 precisam conter issuer, audience igual à URL MCP, subject do proprietário, client_id (ou azp), exp, iat e scope fluxo. Não usar tokens de ID. Validar o fluxo OAuth com o Muse antes de ativar acesso real.

Variáveis de ambiente, todas configuradas no host, nunca no Git:
- MUSE_OAUTH_ISSUER
- MUSE_OAUTH_JWKS_URL
- MUSE_RESOURCE_URL (HTTPS, termina em /mcp)
- MUSE_OWNER_SUB
- MUSE_OAUTH_CLIENT_ID
- FLUXO_API_URL (URL HTTPS do Apps Script)
- MUSE_DB_PATH (arquivo SQLite em volume privado e persistente)
- MUSE_ENABLE_WRITES (ausente ou false por padrão)
- PORT (opcional, 8000)

    python server.py

## Critérios antes de liberar dados financeiros reais
- Proteger o acesso direto ao Apps Script legado: o doPost atual possui allowlist, mas não foi identificada validação de identidade nesse método. A autenticação do MCP não resolve acesso direto ao backend.
- Testar descoberta OAuth, token incorreto/expirado, escopos, identidade, cliente e conexão real do Muse em ambiente de teste.
- Validar uma confirmação humana independente do modelo (por exemplo, aprovação via interface autenticada). O campo confirmado_pelo_usuario e instruções MCP são uma confirmação conversacional, não uma prova independente.
- Testar falhas de rede e concorrência. SQLite persiste o estado e evita repetir um ID de confirmação; operação incerta não é reenviada. A deduplicação por conteúdo é limitada (15 minutos, ou sem limite para estados incertos), não substitui idempotência transacional no Apps Script. Não recriar o banco de confirmação nem escalar réplicas com bancos separados.
- Validar o status de lançamentos de hoje/passados e a categoria com o proprietário.
- Só habilitar MUSE_ENABLE_WRITES=true após validar os itens acima. Não usar o banco de produção nos testes.

Referências: https://ajuda.omie.com.br/pt-BR/articles/18951525-conectando-o-omie-ao-muse-da-meta-mcp e https://atendimento.nuvemshop.com.br/pt_BR/conectores-de-ia/como-conectar-sua-loja-nuvemshop-ao-muse-o-agente-de-ia-da-meta .

## Homologação no Railway
Esta versão bloqueia modo real no servidor, independentemente de MUSE_ENABLE_WRITES. Não configure URL financeira real. Use branch integracao-muse-mcp, diretório raiz /muse_mcp, arquivo de configuração /muse_mcp/railway.toml, Dockerfile e uma única réplica. Gere domínio HTTPS e configure MUSE_RESOURCE_URL com /mcp. Configure provedor OAuth e os valores MUSE_OAUTH_ISSUER, MUSE_OAUTH_JWKS_URL, MUSE_OAUTH_CLIENT_ID e MUSE_OWNER_SUB; não inventar credenciais. Para persistência, monte volume privado em /data e valide permissão de escrita para UID 10001 (ou configure outro diretório persistente via MUSE_DB_PATH). O plano e eventual cobrança devem ser aprovados pelo proprietário.

/health não retorna informação financeira. A conexão MCP exige token válido. As consultas em homologação devolvem exclusivamente dados fictícios, e confirmar_lancamento recusa gravações. O modo real exige alteração de código após os critérios de segurança acima, e não pode ser ligado por variável de ambiente nesta versão.
