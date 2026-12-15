"""MCP demo only. No production credentials or network calls."""
from datetime import date
from decimal import Decimal, InvalidOperation
from mcp.server.fastmcp import FastMCP
import os

mcp = FastMCP("Fluxo de Caixa Demo", host="127.0.0.1", port=int(os.getenv("PORT","8000")), stateless_http=True, json_response=True)

def validar(data: str, descricao: str, valor: str, tipo: str, categoria: str) -> dict:
    if date.fromisoformat(data).isoformat() != data:
        raise ValueError("Data ISO obrigatória")
    descricao, categoria = descricao.strip(), categoria.strip()
    if not descricao or len(descricao)>200 or not categoria or len(categoria)>80:
        raise ValueError("Descrição ou categoria inválida")
    if descricao.startswith(("=", "+", "-", "@")) or categoria.startswith(("=", "+", "-", "@")):
        raise ValueError("Texto inválido")
    if tipo not in ("Receita", "Despesa"):
        raise ValueError("Tipo inválido")
    try:
        v = Decimal(valor)
        if not v.is_finite() or not 0 < v <= Decimal("100000000") or v != v.quantize(Decimal("0.01")):
            raise ValueError("Valor inválido")
    except InvalidOperation as exc:
        raise ValueError("Valor inválido") from exc
    return dict(data=data, descricao=descricao, valor=str(v.quantize(Decimal("0.01"))), tipo=tipo, categoria=categoria)

@mcp.tool()
def simular_lancamento(data: str, descricao: str, valor: str, tipo: str, categoria: str) -> dict:
    """Valida e apresenta uma prévia fictícia; nunca grava dados."""
    return {"ambiente":"demo","gravado":False,"previa":validar(data,descricao,valor,tipo,categoria)}

if __name__ == "__main__":
    mcp.run(transport="streamable-http")
