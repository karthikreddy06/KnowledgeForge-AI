from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.app.core.browser_origin import BrowserOriginMiddleware


def test_browser_write_origin_policy():
    app = FastAPI()
    app.add_middleware(BrowserOriginMiddleware, allowed_origins=["http://127.0.0.1:5173"])

    @app.post("/write")
    def write():
        return {"accepted": True}

    with TestClient(app, base_url="http://127.0.0.1:8000") as client:
        assert client.post("/write").status_code == 200
        assert client.post("/write", headers={
            "origin": "http://127.0.0.1:8080", "sec-fetch-site": "same-origin",
        }).status_code == 200
        assert client.post("/write", headers={
            "origin": "http://127.0.0.1:5173", "sec-fetch-site": "same-site",
        }).status_code == 200
        for headers in (
            {"origin": "https://external.example", "sec-fetch-site": "cross-site"},
            {"origin": "http://127.0.0.1:5174", "sec-fetch-site": "same-site"},
            {"sec-fetch-site": "cross-site"},
            {"origin": "null"},
        ):
            assert client.post("/write", headers=headers).status_code == 403
