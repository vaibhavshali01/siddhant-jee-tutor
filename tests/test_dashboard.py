"""Dashboard save, Spine backup import, and profile fields."""

import os
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

os.environ["DATABASE_PATH"] = str(Path(tempfile.mkdtemp()) / "dashboard.db")
os.environ["SECRET_KEY"] = "unit-test-secret"
os.environ["ADMIN_EMAIL"] = "owner@example.com"
os.environ["ADMIN_PASSWORD"] = "unit-test-password"
os.environ["ADMIN_NAME"] = "Owner"
os.environ["COOKIE_SECURE"] = "false"
os.environ["ADMIN_NOTIFY_URL"] = ""
os.environ["XAI_API_KEY"] = ""

from fastapi.testclient import TestClient  # noqa: E402

import app as app_module  # noqa: E402
from dashboard_state import accept_backup, fresh_state, sanitize  # noqa: E402
from model_client import study_ai_body  # noqa: E402


class SanitizeTests(unittest.TestCase):
    def test_profile_and_timer_round_trip(self):
        state = fresh_state()
        state["phone"] = "9876543210"
        state["attempt_year"] = "2027"
        state["coaching"] = "Allen"
        state["city"] = "Kota"
        state["focusLen"] = 50
        state["focusLeft"] = 1200
        state["focusRun"] = True
        state["focusSubject"] = "Chemistry"
        state["focusEnd"] = 1_900_000_000_000
        state["tasks"] = [{"id": 9, "text": "PYQs", "subject": "Physics", "done": False}]
        clean = sanitize(state)
        self.assertEqual(clean["phone"], "9876543210")
        self.assertEqual(clean["attempt_year"], "2027")
        self.assertEqual(clean["coaching"], "Allen")
        self.assertEqual(clean["city"], "Kota")
        self.assertEqual(clean["focusLen"], 50)
        self.assertTrue(clean["focusRun"])
        self.assertEqual(clean["focusSubject"], "Chemistry")
        self.assertEqual(clean["tasks"][0]["text"], "PYQs")
        self.assertGreater(len(clean["chapters"]), 10)

    def test_missing_chapters_reseed_keeps_profile(self):
        clean = sanitize({"phone": "999", "attempt_year": "2028", "exam": "2027-01-02"})
        self.assertGreater(len(clean["chapters"]), 10)
        self.assertEqual(clean["phone"], "999")
        self.assertEqual(clean["attempt_year"], "2028")
        self.assertEqual(clean["exam"], "2027-01-02")

    def test_spine_backup_maps_onto_this_app(self):
        saved = int(datetime(2026, 12, 6, tzinfo=ZoneInfo("Asia/Kolkata")).timestamp() * 1000)
        raw = {
            "saved": saved,
            "exam": "2027-05-22T18:30:00.000Z",
            "acc": "#059669",
            "calm": True,
            "goal": 120,
            "sync": "6 Dec, 10:00",
            "tasks": [{"id": 1, "t": "Rotational PYQs", "s": "Physics", "done": False}],
            "log": [{"id": 2, "d": 0, "time": "09:00", "k": "study", "s": "Physics", "min": 40, "txt": "Rotation"}],
            "mist": [{"id": 3, "s": "Maths", "c": "Silly", "q": "sign error", "f": "check the sign", "rev": False}],
            "led": [{"id": 4, "t": "AITS", "ty": "Mock", "due": 3, "rep": {"n": 2, "u": "week"}}],
            "topics": [{"id": 5, "s": "Physics", "n": "Rotational Motion", "st": "Practice", "src": "Allen"}],
            "back": [{"id": 6, "s": "Chemistry", "n": "Equilibrium", "pri": "High", "why": "Missed class", "due": 5}],
            "lec": [{"id": 7, "s": "Physics", "ch": "Rotational Motion", "n": "Lecture 3", "min": 52, "w": 25, "u": "https://allen.in"}],
            "mat": [{"id": 8, "s": "Physics", "t": "Module", "n": "pages 1-4", "u": "https://allen.in/x"}],
            "vault": [{"id": 9, "t": "Admit card", "d": "keep this"}],
            "syl": [{
                "s": "Physics",
                "n": "Rotational Motion",
                "ex": "A",
                "subs": [{"n": "Torque", "done": True}, {"n": "Moment of inertia", "done": False}],
            }],
            "T": {"left": 600, "len": 50, "run": False, "s": "Chemistry"},
        }
        clean = accept_backup(raw, fresh_state())
        self.assertEqual(clean["tasks"][0]["text"], "Rotational PYQs")
        self.assertEqual(clean["accent"], "emerald")
        self.assertEqual(clean["goal"], 120)
        self.assertTrue(clean["calm"])
        self.assertEqual(clean["log"][0]["day"], "2026-12-06")
        self.assertEqual(clean["log"][0]["minutes"], 40)
        self.assertEqual(clean["mistakes"][0]["cause"], "Silly")
        self.assertEqual(clean["ledger"][0]["type"], "Mock")
        self.assertEqual(clean["ledger"][0]["repeat"], {"n": 2, "unit": "week"})
        self.assertEqual(clean["topics"][0]["status"], "Practice")
        self.assertEqual(clean["topics"][0]["source"], "Allen")
        self.assertEqual(clean["backlogs"][0]["priority"], "High")
        self.assertEqual(clean["lectures"][0]["title"], "Lecture 3")
        self.assertEqual(clean["lectures"][0]["url"], "https://allen.in")
        self.assertEqual(clean["materials"][0]["note"], "pages 1-4")
        self.assertEqual(clean["notes"][0]["title"], "Admit card")
        chapter = next(item for item in clean["chapters"] if item["name"] == "Rotational Motion")
        self.assertEqual(chapter["scope"], "A")
        self.assertTrue(chapter["subtopics"][0]["done"])
        self.assertEqual(clean["focusSubject"], "Chemistry")
        self.assertEqual(clean["focusLen"], 50)
        self.assertFalse(clean["focusRun"])
        self.assertEqual(clean["exam"], "2027-05-23")

    def test_spine_percent_updates_existing_chapters(self):
        current = fresh_state()
        raw = {
            "saved": 0,
            "tasks": [{"t": "Keep me", "s": "Maths", "done": True}],
            "ch": [{"s": "Physics", "n": "Rotational Motion", "p": 50}],
        }
        clean = accept_backup(raw, current)
        self.assertEqual(clean["tasks"][0]["text"], "Keep me")
        self.assertTrue(clean["tasks"][0]["done"])
        chapter = next(item for item in clean["chapters"] if item["name"] == "Rotational Motion")
        done = sum(1 for sub in chapter["subtopics"] if sub["done"])
        self.assertGreater(done, 0)
        self.assertLess(done, len(chapter["subtopics"]))

    def test_rejects_unknown_backup(self):
        with self.assertRaises(ValueError):
            accept_backup({"hello": "world"})


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app_module.app)
        login = self.client.post("/api/login", json={"email": "owner@example.com", "password": "unit-test-password"})
        self.assertEqual(login.status_code, 200, login.text)
        me = self.client.get("/api/me")
        self.csrf = me.json()["csrf"]
        self.assertTrue(self.csrf)

    def test_task_saves_and_reloads(self):
        current = self.client.get("/api/dashboard")
        self.assertEqual(current.status_code, 200)
        state = current.json()["state"]
        state["tasks"] = [{"id": 9001, "text": "Revise electrostatics", "subject": "Physics", "done": False}]
        state["phone"] = "9000000000"
        state["attempt_year"] = "2028"
        saved = self.client.put(
            "/api/dashboard",
            json={"state": state},
            headers={"X-CSRF": self.csrf},
        )
        self.assertEqual(saved.status_code, 200, saved.text)
        again = self.client.get("/api/dashboard")
        loaded = again.json()["state"]
        self.assertEqual(loaded["tasks"][0]["text"], "Revise electrostatics")
        self.assertEqual(loaded["phone"], "9000000000")
        self.assertEqual(loaded["attempt_year"], "2028")
        self.assertGreater(len(loaded["chapters"]), 10)

    def test_profile_and_reset(self):
        updated = self.client.patch(
            "/api/profile",
            json={"class_year": "Dropper", "target": "JEE Advanced"},
            headers={"X-CSRF": self.csrf},
        )
        self.assertEqual(updated.status_code, 200, updated.text)
        self.assertEqual(updated.json()["class_year"], "Dropper")
        page = self.client.get("/dashboard")
        self.assertIn("dashboard.js", page.text)
        self.assertIn("Dropper", page.text)
        script = self.client.get("/static/dashboard.js")
        self.assertEqual(script.status_code, 200)
        self.assertIn('["profile", "Profile"]', script.text)
        self.assertIn("Weekly review", script.text)
        self.assertIn("Import into", script.text)
        reset = self.client.post("/api/dashboard/reset", headers={"X-CSRF": self.csrf})
        self.assertEqual(reset.status_code, 200, reset.text)
        self.assertEqual(reset.json()["state"]["tasks"], [])
        self.assertGreater(len(reset.json()["state"]["chapters"]), 10)

    def test_spine_import_endpoint(self):
        imported = self.client.post(
            "/api/dashboard/import",
            json={"state": {"tasks": [{"t": "From Spine", "s": "Chemistry", "done": False}], "vault": [{"t": "Scorecard", "d": "hidden"}]}},
            headers={"X-CSRF": self.csrf},
        )
        self.assertEqual(imported.status_code, 200, imported.text)
        state = imported.json()["state"]
        self.assertEqual(state["tasks"][0]["text"], "From Spine")
        self.assertEqual(state["notes"][0]["title"], "Scorecard")
        loaded = self.client.get("/api/dashboard").json()["state"]
        self.assertEqual(loaded["tasks"][0]["text"], "From Spine")

    def test_study_ai_uses_grok_not_gemini(self):
        missing = self.client.post(
            "/api/study-ai",
            json={"question": "", "subject": "Physics", "search": True},
            headers={"X-CSRF": self.csrf},
        )
        self.assertEqual(missing.status_code, 400)
        blocked = self.client.post(
            "/api/study-ai",
            json={
                "question": "Why does a pendulum's period ignore the mass?",
                "subject": "Not a subject",
                "search": True,
                "history": [{"role": "user", "content": "earlier"}],
            },
            headers={"X-CSRF": self.csrf},
        )
        self.assertEqual(blocked.status_code, 503)
        self.assertIn("XAI_API_KEY", blocked.text)
        self.assertNotIn("GEMINI", blocked.text)
        self.assertNotIn("gemini", blocked.text)
        body = study_ai_body(
            model="grok-4.7",
            messages=[{"role": "user", "content": "What is a newton?"}],
            search=True,
            conversation_key="unit",
        )
        quiet = study_ai_body(
            model="grok-4.7",
            messages=[{"role": "user", "content": "What is a newton?"}],
            search=False,
            conversation_key="unit",
        )
        self.assertFalse(body["stream"])
        self.assertFalse(body["store"])
        self.assertEqual(body["model"], "grok-4.7")
        self.assertIn("web_search", [item.get("type") for item in body.get("tools", [])])
        self.assertNotIn("web_search", [item.get("type") for item in quiet.get("tools", [])])
        self.assertNotIn("previous_response_id", body)
        script = self.client.get("/static/dashboard.js")
        self.assertIn("Study AI", script.text)
        self.assertIn("Finish and log", script.text)
        self.assertIn("Stay focused", script.text)

    def test_desk_still_opens(self):
        desk = self.client.get("/desk")
        self.assertEqual(desk.status_code, 200)
        self.assertIn("tutor.js", desk.text)
        chat = self.client.post(
            "/api/chat",
            data={"text": "What is a newton?", "subject": "Physics", "exam": "Main", "mode": "hint", "language": "English"},
            headers={"X-CSRF": self.csrf},
        )
        self.assertEqual(chat.status_code, 503)
        self.assertIn("XAI_API_KEY", chat.text)


if __name__ == "__main__":
    unittest.main()
