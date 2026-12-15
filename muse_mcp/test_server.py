import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from datetime import datetime, timezone, timedelta

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from starlette.testclient import TestClient


class ServerTest(unittest.TestCase):
    def test_demo_authentication(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ,{
            "MUSE_MODE":"demo","MUSE_ENABLE_WRITES":"true",
            "MUSE_OAUTH_ISSUER":"https://issuer.example",
            "MUSE_RESOURCE_URL":"https://mcp.example/mcp",
            "MUSE_OAUTH_JWKS_URL":"https://issuer.example/jwks",
            "MUSE_OWNER_SUB":"test-owner","MUSE_OAUTH_CLIENT_ID":"test-client",
            "MUSE_DB_PATH":str(Path(tmp)/"test.db")
        }):
            import server
            self.assertFalse(server.flow.enable_writes)
            self.assertEqual(server.flow.categories(),["DEMONSTRAÇÃO"])
            key=rsa.generate_private_key(public_exponent=65537,key_size=2048)
            now=datetime.now(timezone.utc)
            claims={"sub":"test-owner","client_id":"test-client","scope":"fluxo",
                    "iss":server.ISSUER,"aud":server.RESOURCE,"iat":now,"exp":now+timedelta(minutes=5)}
            with patch.object(server.JWKS,"get_signing_key_from_jwt",return_value=SimpleNamespace(key=key.public_key())):
                import asyncio
                verifier=server.Verifier()
                self.assertIsNotNone(asyncio.run(verifier.verify_token(jwt.encode(claims,key,algorithm="RS256"))))
                for wrong in [{"sub":"other"},{"scope":"other"},{"aud":"https://other.example"},{"client_id":"other"},{"exp":now-timedelta(seconds=1)}]:
                    token=jwt.encode({**claims,**wrong},key,algorithm="RS256")
                    self.assertIsNone(asyncio.run(verifier.verify_token(token)))
            with TestClient(server.mcp.streamable_http_app(),base_url="https://mcp.example") as client:
                self.assertEqual(client.get("/health").status_code,200)
                resp=client.post("/mcp",json={"jsonrpc":"2.0","id":1,"method":"tools/list"},headers={"Accept":"application/json, text/event-stream"})
                self.assertEqual(resp.status_code,401)


if __name__=="__main__":
    unittest.main()
