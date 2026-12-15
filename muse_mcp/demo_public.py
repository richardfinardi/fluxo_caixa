"""MCP público de homologação: dados inteiramente fictícios, sem integração real."""
import os
from mcp.server.fastmcp import FastMCP
from mcp.server.transport_security import TransportSecuritySettings
from starlette.responses import JSONResponse

# Railway encaminha o host público. Restringe hosts ao domínio configurado.
domain = os.environ["RAILWAY_PUBLIC_DOMAIN"]
mcp = FastMCP("Fluxo de Caixa RF - DEMONSTRAÇÃO", host="0.0.0.0",
              port=int(os.environ.get("PORT", "8000")), stateless_http=True,
              json_response=True,
              transport_security=TransportSecuritySettings(
                  enable_dns_rebinding_protection=True,
                  allowed_hosts=[domain, "localhost:*", "127.0.0.1:*"],
                  allowed_origins=["https://" + domain]))


@mcp.custom_route("/health", methods=["GET"])
async def health(request):
    return JSONResponse({"status":"ok","ambiente":"demo","gravacoes":False})


@mcp.tool()
def consultar_saldo_demo() -> dict:
    """Retorna apenas valores fictícios para verificar a conexão com o Muse."""
    return {"ambiente":"DEMONSTRAÇÃO","saldo_real_ficticio":100,
            "saldo_projetado_ficticio":75,"moeda":"BRL","dados_reais":False}


@mcp.tool()
def simular_lancamento_demo(descricao: str, valor: float, vencimento: str, tipo: str) -> dict:
    """Simula a interpretação de um lançamento. Não armazena, não grava nem acessa o banco."""
    return {"ambiente":"DEMONSTRAÇÃO","gravado":False,
            "mensagem":"Simulação recebida. Nenhum lançamento foi criado."}


if __name__ == "__main__":
    mcp.run(transport="streamable-http")
