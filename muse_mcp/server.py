"""Servidor MCP remoto. Requer provedor OAuth externo e configuração explícita."""
import asyncio
import os
from urllib.parse import urlparse

import jwt
from jwt import PyJWKClient
from pydantic import AnyHttpUrl
from mcp.server.auth.provider import AccessToken, TokenVerifier
from mcp.server.auth.settings import AuthSettings
from mcp.server.fastmcp import FastMCP

from flow import Backend, Flow, today
from starlette.responses import JSONResponse


def require(name):
    value = os.environ.get(name, "").strip()
    if not value:
        raise RuntimeError("Configure " + name)
    return value


def https(name):
    value = require(name)
    parsed = urlparse(value)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
        raise RuntimeError("HTTPS obrigatório em " + name)
    return value


PUBLIC_DEMO = os.environ.get("MUSE_PUBLIC_DEMO") == "true"
ISSUER = None if PUBLIC_DEMO else https("MUSE_OAUTH_ISSUER")
RESOURCE = https("MUSE_RESOURCE_URL")
if urlparse(RESOURCE).path != "/mcp":
    raise RuntimeError("MUSE_RESOURCE_URL deve terminar em /mcp")
JWKS = None if PUBLIC_DEMO else PyJWKClient(https("MUSE_OAUTH_JWKS_URL"), timeout=10)
OWNER = "public-demo" if PUBLIC_DEMO else require("MUSE_OWNER_SUB")
CLIENT = None if PUBLIC_DEMO else require("MUSE_OAUTH_CLIENT_ID")
SCOPE = "fluxo"
class DemoBackend:
    """Dados artificiais, sem conexão com Apps Script."""
    def snapshot(self):
        return {"categorias":[{"nome":"DEMONSTRAÇÃO"}], "lancamentos":[
            {"id":1,"data":today().isoformat(),"descricao":"Receita fictícia","valor":100,"tipo":"Receita","status":"Consolidado"},
            {"id":2,"data":today().isoformat(),"descricao":"Despesa fictícia","valor":25,"tipo":"Despesa","status":"Em Aberto"}]}

    def create(self, item):
        raise PermissionError("Ambiente de demonstração não grava.")


DEMO = os.environ.get("MUSE_MODE", "demo") == "demo"
if not DEMO:
    # Fail closed until backend security and independent approval are implemented.
    raise RuntimeError("Acesso a dados reais bloqueado nesta versão de homologação.")
flow = Flow(DemoBackend(), require("MUSE_DB_PATH"), False)


class Verifier(TokenVerifier):
    async def verify_token(self, token: str):
        def verify():
            try:
                key = JWKS.get_signing_key_from_jwt(token).key
                claims = jwt.decode(token, key, algorithms=["RS256"], audience=RESOURCE, issuer=ISSUER,
                                    options={"require":["exp","iat","iss","aud","sub"]})
                client = claims.get("client_id") or claims.get("azp")
                scopes = claims.get("scope", "")
                if not isinstance(scopes, str) or claims["sub"] != OWNER or client != CLIENT or SCOPE not in scopes.split():
                    return None
                return AccessToken(token=token, client_id=client, scopes=scopes.split(),
                                   expires_at=int(claims["exp"]), resource=RESOURCE)
            except Exception:
                return None
        return await asyncio.to_thread(verify)


mcp = FastMCP("Fluxo de Caixa RF", host="0.0.0.0", port=int(os.environ.get("PORT","8000")),
              stateless_http=True, json_response=True,
              token_verifier=None if PUBLIC_DEMO else Verifier(),
              auth=None if PUBLIC_DEMO else AuthSettings(issuer_url=AnyHttpUrl(ISSUER),
                                resource_server_url=AnyHttpUrl(RESOURCE),
                                required_scopes=[SCOPE]))


@mcp.custom_route("/health", methods=["GET"])
async def health(request):
    return JSONResponse({"status":"ok","ambiente":"demo","gravacoes":False})


@mcp.tool()
def listar_categorias() -> list[str]:
    """Lista categorias já cadastradas; não invente categorias."""
    return flow.categories()


@mcp.tool()
def consultar_lancamentos(inicio: str, fim: str, tipo: str | None = None,
                         somente_pendentes: bool = False, descricao: str = "", limite: int = 50) -> dict:
    """Consulta receitas e despesas por vencimento (AAAA-MM-DD), categoria e status retornados."""
    return flow.search(inicio, fim, tipo, somente_pendentes, descricao, limite)


@mcp.tool()
def consultar_saldo(ate: str) -> dict:
    """Saldo consolidado até hoje e projeção até a data informada (AAAA-MM-DD), incluindo atrasados."""
    return flow.balance(ate)


def preparar_lancamento(descricao: str, valor: float, vencimento: str, tipo: str, categoria: str) -> dict:
    """Prepara receita ou despesa, sem gravar. Mostre todos os dados ao usuário e aguarde confirmação explícita em nova mensagem. Datas de hoje/passadas consolidam, futuras projetam."""
    return flow.prepare(OWNER, descricao, valor, vencimento, tipo, categoria)


def confirmar_lancamento(id_confirmacao: str, confirmado_pelo_usuario: bool) -> dict:
    """Grava somente após confirmação explícita do usuário, nunca no mesmo turno da preparação. Não tente de novo após resultado incerto. Não realiza transferências bancárias."""
    return flow.confirm(OWNER, id_confirmacao, confirmado_pelo_usuario)


if not PUBLIC_DEMO:
    mcp.tool()(preparar_lancamento)
    mcp.tool()(confirmar_lancamento)


if __name__ == "__main__":
    mcp.run(transport="streamable-http")
