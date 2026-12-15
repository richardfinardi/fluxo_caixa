import tempfile
import unittest
from pathlib import Path
from datetime import timedelta
from flow import Flow, cents, today


class FakeBackend:
    def __init__(self):
        self.calls = 0
        self.fail = False

    def snapshot(self):
        return {"categorias":[{"nome":"EMPRESA"}],"lancamentos":[
            {"id":1,"data":today().isoformat(),"descricao":"Base","valor":100,"tipo":"Receita","status":"Consolidado"},
            {"id":2,"data":today().isoformat(),"descricao":"Pendente","valor":20,"tipo":"Despesa","status":"Em Aberto"},
            {"id":3,"data":today().isoformat(),"descricao":"Cartão","valor":10,"tipo":"Despesa","status":"Pago no cartão"}]}

    def create(self, item):
        self.calls += 1
        if self.fail:
            raise TimeoutError()
        return "Lançamento futuro salvo como Projetado!"


class FlowTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.backend = FakeBackend()
        self.db = str(Path(self.temp.name)/"drafts.db")
        self.flow = Flow(self.backend,self.db,True)
        self.due = (today()+timedelta(days=1)).isoformat()

    def prepare(self):
        return self.flow.prepare("owner","Teste fictício",12.34,self.due,"Receita","empresa")

    def test_confirmation_idempotent(self):
        draft = self.prepare()
        self.assertEqual(self.backend.calls,0)
        token = draft["id_confirmacao"]
        self.assertEqual(token,self.prepare()["id_confirmacao"])
        with self.assertRaises(ValueError):
            self.flow.confirm("owner",token,False)
        with self.assertRaises(ValueError):
            self.flow.confirm("other",token,True)
        self.assertTrue(self.flow.confirm("owner",token,True)["gravado"])
        restarted = Flow(self.backend,self.db,True)
        self.assertTrue(restarted.confirm("owner",token,True)["repeticao"])
        self.assertEqual(self.backend.calls,1)
        with self.assertRaises(ValueError):
            self.prepare()

    def test_timeout_no_retry(self):
        self.backend.fail = True
        token = self.prepare()["id_confirmacao"]
        with self.assertRaises(RuntimeError):
            self.flow.confirm("owner",token,True)
        with self.assertRaises(ValueError):
            self.flow.confirm("owner",token,True)
        with self.assertRaises(ValueError):
            self.prepare()
        self.assertEqual(self.backend.calls,1)

    def test_writes_off(self):
        token = self.prepare()["id_confirmacao"]
        with self.assertRaises(PermissionError):
            Flow(self.backend,self.db).confirm("owner",token,True)
        self.assertEqual(self.backend.calls,0)

    def test_validation(self):
        for bad in [0,-1,1.001,"nan","inf"]:
            with self.assertRaises(ValueError):
                cents(bad)
        for bad in ["=SUM(1,2)","<script>",""]:
            with self.assertRaises(ValueError):
                self.flow.prepare("owner",bad,1,self.due,"Receita","EMPRESA")
        with self.assertRaises(ValueError):
            self.flow.prepare("owner","Teste",1,"2026-02-30","Receita","EMPRESA")

    def test_balance(self):
        self.assertEqual(self.flow.balance(self.due)["saldo_projetado"],80)
        self.assertEqual(self.flow.balance(self.due)["saldo_real"],100)
        self.assertEqual(self.flow.search(today().isoformat(),self.due,pending_only=True)["quantidade"],1)


if __name__ == "__main__":
    unittest.main()
