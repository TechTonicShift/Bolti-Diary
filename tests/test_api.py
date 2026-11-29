"""API and rules tests. Run with: BOLTI_DB=/tmp/bolti-test.db GEMINI_API_KEY= python -m pytest tests -q"""
import os, sys, tempfile
from pathlib import Path

os.environ["BOLTI_DB"] = str(Path(tempfile.mkdtemp()) / "test.db")
os.environ["GEMINI_API_KEY"] = ""
os.environ.pop("GOOGLE_API_KEY", None)
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from fastapi.testclient import TestClient  # noqa: E402
from app import rules  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app)
client.__enter__()


def login(uid, pin):
    r = client.post("/api/login", json={"user_id": uid, "pin": pin})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_rules():
    assert rules.evaluate({"systolic": 140, "diastolic": 95, "symptoms": ["swelling_feet"]})["level"] == "refer"
    assert rules.evaluate({"systolic": 110, "diastolic": 70, "symptoms": [], "denied_symptoms": ["bleeding"]})["level"] == "none"
    assert rules.evaluate({"symptoms": ["convulsions"]})["level"] == "refer"
    assert rules.evaluate({"hemoglobin": 6.5})["level"] == "refer"
    assert rules.evaluate({"hemoglobin": 9})["level"] == "watch"
    assert rules.evaluate({"muac_cm": 11})["level"] == "refer"
    assert rules.evaluate({"symptoms": ["headache"]})["level"] == "watch"
    assert rules.evaluate({"symptoms": ["bleeding"], "denied_symptoms": ["bleeding"]})["level"] == "none"


def test_health_and_ui_without_keys():
    assert client.get("/api/health").json()["ai"] is False
    r = client.get("/")
    assert r.status_code == 200 and "Bolti Diary" in r.text
    assert client.get("/.env").status_code == 404
    assert client.get("/../backend/app/main.py").status_code == 404


def test_auth_and_roles():
    assert client.get("/api/home").status_code == 401
    assert client.post("/api/login", json={"user_id": "w_asha", "pin": "0000"}).status_code == 401
    worker, sup = login("w_asha", "1111"), login("s_meera", "9999")
    assert client.get("/api/supervisor", headers=worker).status_code == 403
    assert client.get("/api/home", headers=sup).status_code == 403
    # a worker cannot read another worker's beneficiary
    assert client.get("/api/beneficiaries/b_shobha", headers=worker).status_code == 404
    assert client.get("/api/beneficiaries/b_shobha", headers=sup).status_code == 200


def test_save_visit_fills_registers_and_alerts_idempotently():
    h = login("w_asha", "1111")
    assert client.post("/api/extract", headers=h, json={"transcript": "x"}).status_code == 503  # no key -> client fallback
    body = {"client_id": "test-1", "transcript": "Sunita, 7 months, BP 140 by 95, swelling, iron 30",
            "fields": {"patient_name": "Sunita", "pregnancy_months": 7, "systolic": 140, "diastolic": 95,
                       "symptoms": ["swelling_feet"], "medicines": [{"name": "Iron (IFA) tablets", "quantity": 30}]}}
    v = client.post("/api/visits", headers=h, json=body).json()
    assert v["beneficiary_id"] == "b_sunita"  # matched "Sunita" to "Sunita Devi"
    assert set(v["registers"]) == {"home_visit", "anc", "medicine", "high_risk"}
    assert v["risk"]["level"] == "refer" and v["alert_id"]
    again = client.post("/api/visits", headers=h, json=body).json()
    assert again.get("duplicate") is True
    alerts = client.get("/api/alerts?status=active", headers=h).json()
    assert sum(a["beneficiary_id"] == "b_sunita" for a in alerts) == 1
    # client-supplied risk is ignored; the server re-evaluates
    body2 = {**body, "client_id": "test-2", "fields": {"patient_name": "Seema", "systolic": 170, "diastolic": 112}, "risk": {"level": "none"}}
    assert client.post("/api/visits", headers=h, json=body2).json()["risk"]["level"] == "refer"


def test_alert_lifecycle_and_csv():
    w, s = login("w_asha", "1111"), login("s_meera", "9999")
    a = client.get("/api/alerts?status=active", headers=w).json()[0]
    assert client.patch(f"/api/alerts/{a['id']}", headers=w, json={"status": "resolved"}).status_code == 403
    assert client.patch(f"/api/alerts/{a['id']}", headers=w, json={"status": "contacted", "note": "Called"}).json()["status"] == "contacted"
    r = client.patch(f"/api/alerts/{a['id']}", headers=s, json={"status": "resolved", "note": "Seen at PHC"}).json()
    assert r["status"] == "resolved" and len(r["history"]) >= 3
    csv = client.get("/api/registers/anc?format=csv", headers=w)
    assert csv.status_code == 200 and "Sunita Devi" in csv.text


def test_briefing_and_questions_fallback():
    h = login("w_asha", "1111")
    for lang in ("en", "hi", "mr"):
        b = client.get(f"/api/briefing?lang={lang}", headers=h).json()
        assert b["source"] == "rules" and b["text"]
    ans = client.post("/api/ask", headers=h, json={"question": "Who needs follow-up? only names", "lang": "en"}).json()
    assert "Seema" in ans["answer"]
    ans = client.post("/api/ask", headers=h, json={"question": "What was Rekha's BP?", "lang": "en"}).json()
    assert "128/84" in ans["answer"]
