"""Núcleo do conector Muse. Não inicia servidor nem escreve ao importar."""
import hashlib
import json
import sqlite3
import time
import unicodedata
import uuid
from contextlib import closing
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation
from zoneinfo import ZoneInfo

import httpx

TZ = ZoneInfo("America/Sao_Paulo")
SUCCESS = {"Lançamento realizado e consolidado!", "Lançamento futuro salvo como Projetado!"}


def today():
    return datetime.now(TZ).date()


def iso(value):
    if not isinstance(value, str) or date.fromisoformat(value).isoformat() != value:
        raise ValueError("Informe a data no formato AAAA-MM-DD.")
    return value


def normalize(value):
    return unicodedata.normalize("NFKC", str(value)).strip().casefold()


def cents(value):
    try:
        number = Decimal(str(value))
        if not number.is_finite() or number <= 0 or number > 100000000 or number != number.quantize(Decimal("0.01")):
            raise ValueError()
        return int(number * 100)
    except (InvalidOperation, ValueError, TypeError):
        raise ValueError("Valor positivo, com até duas casas decimais, obrigatório.") from None


class Backend:
    def __init__(self, url):
        if not url.startswith("https://script.google.com/macros/s/") or not url.endswith("/exec"):
            raise ValueError("URL do Apps Script inválida.")
        self.url = url

    def call(self, function, args=None):
        if function not in {"obterDadosIniciais", "salvarLancamentoManual"}:
            raise ValueError("Operação não permitida.")
        # Sem retry automático: uma falha de rede após gravação pode esconder sucesso.
        with httpx.Client(timeout=45, follow_redirects=True) as client:
            res = client.post(self.url, json={"funcao": function, "args": args, "retornarDados": False})
            res.raise_for_status()
            data = res.json()
        if isinstance(data, dict) and "erro" in data:
            raise RuntimeError("O backend retornou um erro; confira o fluxo.")
        return data

    def snapshot(self):
        data = self.call("obterDadosIniciais")
        if not isinstance(data, dict) or not isinstance(data.get("lancamentos"), list) or not isinstance(data.get("categorias"), list):
            raise RuntimeError("Resposta inesperada do fluxo de caixa.")
        return data

    def create(self, item):
        result = self.call("salvarLancamentoManual", item)
        if not isinstance(result, str) or result not in SUCCESS:
            raise RuntimeError("Não foi possível confirmar a gravação.")
        return result


class Flow:
    def __init__(self, backend, db_path, enable_writes=False):
        self.backend, self.db_path, self.enable_writes = backend, db_path, enable_writes
        with closing(self.connect()) as db, db:
            db.execute("""CREATE TABLE IF NOT EXISTS drafts (
                id TEXT PRIMARY KEY, owner TEXT NOT NULL, fingerprint TEXT NOT NULL,
                payload TEXT NOT NULL, created INTEGER NOT NULL, state TEXT NOT NULL,
                result TEXT
            )""")
            db.execute("CREATE INDEX IF NOT EXISTS draft_fp ON drafts(owner, fingerprint, created)")

    def connect(self):
        return sqlite3.connect(self.db_path, timeout=15, isolation_level=None)

    def categories(self):
        return sorted({str(x["nome"]) for x in self.backend.snapshot()["categorias"] if x.get("nome")})

    def search(self, start, end, kind=None, pending_only=False, query="", limit=50):
        start, end = iso(start), iso(end)
        if not start <= end or (date.fromisoformat(end)-date.fromisoformat(start)).days > 366:
            raise ValueError("Intervalo inválido ou superior a 366 dias.")
        if kind not in (None, "Receita", "Despesa"):
            raise ValueError("Tipo inválido.")
        if not 1 <= limit <= 100:
            raise ValueError("Limite entre 1 e 100.")
        rows = []
        for x in self.backend.snapshot()["lancamentos"]:
            if not start <= x.get("data", "") <= end or (kind and x.get("tipo") != kind):
                continue
            if pending_only and normalize(x.get("status")) not in {"projetado", "em aberto", "em_aberto"}:
                continue
            if query and normalize(query) not in normalize(x.get("descricao", "")):
                continue
            rows.append({k:x.get(k) for k in ("id", "data", "descricao", "valor", "tipo", "categoria", "status")})
        rows.sort(key=lambda x: (x["data"], str(x["id"])))
        return {"quantidade":len(rows), "lancamentos":rows[:limit], "truncado":len(rows)>limit}

    def balance(self, through):
        through = iso(through)
        now = today().isoformat()
        if through < now:
            raise ValueError("Informe hoje ou uma data futura.")
        actual = pending = 0
        for x in self.backend.snapshot()["lancamentos"]:
            status = normalize(x.get("status", "Projetado"))
            if status in {"pago no cartão", "pago no cartao"} or x.get("tipo") not in {"Receita","Despesa"}:
                continue
            v = int((Decimal(str(x.get("valor",0))) * 100).quantize(Decimal("1")))
            signed = v if x["tipo"] == "Receita" else -v
            if status == "consolidado":
                if x["data"] <= now: actual += signed
            elif x["data"] <= through:
                pending += signed
        return {"data":through,"saldo_real":actual/100,"saldo_projetado":(actual+pending)/100,"moeda":"BRL"}

    def prepare(self, owner, description, amount, due, kind, category):
        description = description.strip()
        if not description or len(description)>160 or description[0] in "=+@-" or any(c in description for c in "<>") or any(ord(c)<32 for c in description):
            raise ValueError("Descrição inválida.")
        due = iso(due)
        if kind not in {"Receita","Despesa"}:
            raise ValueError("Tipo inválido.")
        available = {normalize(c):c for c in self.categories()}
        if normalize(category) not in available:
            raise ValueError("Escolha uma categoria cadastrada.")
        value = cents(amount)
        item = {"descricao":description,"valor":value/100,"data":due,"tipo":kind,"categoria":available[normalize(category)]}
        fingerprint = hashlib.sha256(json.dumps([normalize(description),value,due,kind,normalize(category)],ensure_ascii=False).encode()).hexdigest()
        now = int(time.time())
        with closing(self.connect()) as db:
            db.execute("BEGIN IMMEDIATE")
            found = db.execute("SELECT id,state,created FROM drafts WHERE owner=? AND fingerprint=? AND (state IN ('sending','uncertain') OR created>?) ORDER BY created DESC LIMIT 1", (owner,fingerprint,now-900)).fetchone()
            if found:
                if found[1] != "pending":
                    raise ValueError("Lançamento igual já processado ou em verificação. Confira o fluxo antes de repetir.")
                token = found[0]
            else:
                token = uuid.uuid4().hex
                db.execute("INSERT INTO drafts VALUES(?,?,?,?,?,'pending',NULL)",(token,owner,fingerprint,json.dumps(item,ensure_ascii=False),now))
            db.commit()
        return {"id_confirmacao":token,"lancamento":item,"status_previsto":"Consolidado" if due<=today().isoformat() else "Projetado","gravado":False,"gravacao_habilitada":self.enable_writes,"mensagem":"Apresente os dados ao usuário e solicite confirmação explícita. A data de hoje ou anterior consolida o lançamento."}

    def confirm(self, owner, token, confirmed):
        if not self.enable_writes:
            raise PermissionError("Gravações desativadas neste ambiente.")
        if confirmed is not True:
            raise ValueError("Confirmação explícita obrigatória.")
        with closing(self.connect()) as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT payload,created,state,result FROM drafts WHERE id=? AND owner=?",(token,owner)).fetchone()
            if not row:
                raise ValueError("Confirmação não encontrada.")
            payload, created, state, result = row
            if state == "done":
                return {"gravado":True,"mensagem":result,"repeticao":True}
            if state != "pending" or int(time.time())-created>=900:
                raise ValueError("Confirmação expirada ou resultado incerto. Confira o fluxo, sem repetir.")
            db.execute("UPDATE drafts SET state='sending' WHERE id=?",(token,))
            db.commit()
        try:
            result = self.backend.create(json.loads(payload))
        except Exception:
            with closing(self.connect()) as db:
                db.execute("UPDATE drafts SET state='uncertain' WHERE id=?",(token,))
            raise RuntimeError("Resultado incerto. Confira o fluxo manualmente; não repita a operação.") from None
        with closing(self.connect()) as db:
            db.execute("UPDATE drafts SET state='done',result=? WHERE id=?",(result,token))
        return {"gravado":True,"mensagem":result,"repeticao":False}
