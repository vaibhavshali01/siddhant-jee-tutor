"""Per-student study dashboard state.

Stored as one JSON document per user. Dates are ISO calendar dates so the
page can compute "today" in the browser.
"""

from __future__ import annotations

import copy
import re
from datetime import date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from syllabus_data import ADVANCED, MAIN

SUBJECTS = {
    "physics": "Physics",
    "phy": "Physics",
    "chemistry": "Chemistry",
    "chem": "Chemistry",
    "maths": "Maths",
    "math": "Maths",
    "mathematics": "Maths",
}
ACCENTS = {"indigo", "emerald", "rose", "amber"}
CAUSES = {"Concept", "Calculation", "Silly", "Time"}
TOPIC_STATUS = {"Learning", "Practice", "Done"}
PRIORITIES = {"High", "Medium", "Low"}
LEDGER_TYPES = {"Exam", "Mock", "Revision", "Admin"}
LOG_KINDS = {"study", "note", "checkin", "mock"}


def empty_state() -> dict[str, Any]:
    return {
        "exam": "2027-05-23",
        "accent": "amber",
        "calm": False,
        "goal": 90,
        "next_id": 1,
        "tasks": [],
        "log": [],
        "mistakes": [],
        "ledger": [],
        "topics": [],
        "backlogs": [],
        "lectures": [],
        "materials": [],
        "notes": [],
        "chapters": [],
        "allen_synced_at": "",
        "phone": "",
        "attempt_year": "",
        "coaching": "",
        "city": "",
        "focusLen": 25,
        "focusLeft": 25 * 60,
        "focusRun": False,
        "focusSubject": "Physics",
        "focusEnd": None,
    }


def _chapters_from(text: str, scope: str) -> list[dict[str, Any]]:
    subject = "Physics"
    found: list[dict[str, Any]] = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        key = line.lower().rstrip(":")
        if key in SUBJECTS and ":" not in line:
            subject = SUBJECTS[key]
            continue
        if ":" not in line:
            continue
        name, rest = line.split(":", 1)
        name = name.strip()
        subs = [part.strip() for part in re.split(r"[,;]", rest) if part.strip()]
        if name and subs:
            found.append({"subject": subject, "name": name, "scope": scope, "subs": subs})
    return found


def seed_chapters() -> list[dict[str, Any]]:
    merged: dict[tuple[str, str], dict[str, Any]] = {}
    order: list[tuple[str, str]] = []
    for block, scope in ((MAIN, "M"), (ADVANCED, "A")):
        for chapter in _chapters_from(block, scope):
            key = (chapter["subject"], chapter["name"].lower())
            current = merged.get(key)
            if current is None:
                merged[key] = {
                    "subject": chapter["subject"],
                    "name": chapter["name"],
                    "scope": scope,
                    "subs": list(chapter["subs"]),
                }
                order.append(key)
                continue
            if scope not in current["scope"]:
                current["scope"] += scope
            have = {item.lower() for item in current["subs"]}
            for sub in chapter["subs"]:
                if sub.lower() not in have:
                    current["subs"].append(sub)
                    have.add(sub.lower())
    chapters = []
    next_id = 1
    for key in order:
        chapter = merged[key]
        subs = []
        for name in chapter["subs"]:
            subs.append({"id": next_id, "name": name, "done": False})
            next_id += 1
        chapters.append(
            {
                "id": next_id,
                "subject": chapter["subject"],
                "name": chapter["name"],
                "scope": chapter["scope"],
                "practice": 0,
                "subtopics": subs,
            }
        )
        next_id += 1
    return chapters


def fresh_state() -> dict[str, Any]:
    state = empty_state()
    chapters = seed_chapters()
    state["chapters"] = chapters
    state["next_id"] = 1 + max((item["id"] for item in chapters), default=0)
    for chapter in chapters:
        state["next_id"] = max(state["next_id"], chapter["id"], *(sub["id"] for sub in chapter["subtopics"]))
    state["next_id"] += 1
    return state


def _clip(value: Any, limit: int) -> str:
    return str(value or "").strip()[:limit]


def _iso(value: Any, fallback: str) -> str:
    text = _clip(value, 10)
    try:
        return date.fromisoformat(text).isoformat()
    except ValueError:
        return fallback


def _items(value: Any, limit: int) -> list[Any]:
    if not isinstance(value, list):
        return []
    return value[:limit]


def _focus(raw: dict[str, Any]) -> dict[str, Any]:
    try:
        length = int(raw.get("focusLen") or 25)
    except (TypeError, ValueError):
        length = 25
    if length < 1 or length > 300:
        length = 25
    try:
        left = int(raw.get("focusLeft") if raw.get("focusLeft") is not None else length * 60)
    except (TypeError, ValueError):
        left = length * 60
    left = max(0, min(length * 60, left))
    subject = _clip(raw.get("focusSubject"), 20)
    if subject not in {"Physics", "Chemistry", "Maths"}:
        subject = "Physics"
    running = bool(raw.get("focusRun"))
    end = raw.get("focusEnd")
    end_ms = None
    if running and end is not None:
        try:
            end_ms = int(end)
        except (TypeError, ValueError):
            end_ms = None
        if end_ms is not None and not 0 <= end_ms <= 10**16:
            end_ms = None
    if not running:
        end_ms = None
    return {
        "focusLen": length,
        "focusLeft": left,
        "focusRun": running and end_ms is not None,
        "focusSubject": subject,
        "focusEnd": end_ms,
    }


def sanitize(raw: Any) -> dict[str, Any]:
    """Drop anything that is not part of the dashboard shape."""
    base = empty_state()
    if not isinstance(raw, dict):
        return fresh_state()
    base["exam"] = _iso(raw.get("exam"), "2027-05-23")
    accent = _clip(raw.get("accent"), 20).lower()
    base["accent"] = accent if accent in ACCENTS else "amber"
    base["calm"] = bool(raw.get("calm"))
    try:
        goal = int(raw.get("goal") or 90)
    except (TypeError, ValueError):
        goal = 90
    base["goal"] = goal if goal in {60, 90, 120, 180} else 90
    try:
        base["next_id"] = max(1, int(raw.get("next_id") or 1))
    except (TypeError, ValueError):
        base["next_id"] = 1
    base["allen_synced_at"] = _clip(raw.get("allen_synced_at"), 40)
    base["phone"] = _clip(raw.get("phone"), 40)
    year = _clip(raw.get("attempt_year"), 8)
    base["attempt_year"] = year if year in {"2027", "2028", "2029"} else ""
    base["coaching"] = _clip(raw.get("coaching"), 120)
    base["city"] = _clip(raw.get("city"), 80)
    base.update(_focus(raw))

    for task in _items(raw.get("tasks"), 200):
        if not isinstance(task, dict):
            continue
        text = _clip(task.get("text"), 240)
        if not text:
            continue
        base["tasks"].append(
            {
                "id": int(task.get("id") or 0),
                "text": text,
                "subject": _clip(task.get("subject"), 20) or "Physics",
                "done": bool(task.get("done")),
            }
        )
    for entry in _items(raw.get("log"), 800):
        if not isinstance(entry, dict):
            continue
        kind = _clip(entry.get("kind"), 20)
        if kind not in LOG_KINDS:
            kind = "note"
        try:
            minutes = max(0, min(600, int(entry.get("minutes") or 0)))
        except (TypeError, ValueError):
            minutes = 0
        base["log"].append(
            {
                "id": int(entry.get("id") or 0),
                "day": _iso(entry.get("day"), date.today().isoformat()),
                "time": _clip(entry.get("time"), 5) or "00:00",
                "kind": kind,
                "subject": _clip(entry.get("subject"), 20),
                "minutes": minutes,
                "text": _clip(entry.get("text"), 400),
            }
        )
    for mistake in _items(raw.get("mistakes"), 300):
        if not isinstance(mistake, dict) or not _clip(mistake.get("question"), 400):
            continue
        cause = _clip(mistake.get("cause"), 20)
        base["mistakes"].append(
            {
                "id": int(mistake.get("id") or 0),
                "subject": _clip(mistake.get("subject"), 20) or "Physics",
                "cause": cause if cause in CAUSES else "Concept",
                "question": _clip(mistake.get("question"), 400),
                "fix": _clip(mistake.get("fix"), 400),
                "revised": bool(mistake.get("revised")),
            }
        )
    for item in _items(raw.get("ledger"), 200):
        if not isinstance(item, dict) or not _clip(item.get("title"), 200):
            continue
        kind = _clip(item.get("type"), 20)
        repeat = item.get("repeat") if isinstance(item.get("repeat"), dict) else None
        clean_repeat = None
        if repeat:
            unit = _clip(repeat.get("unit"), 10)
            try:
                count = max(1, min(52, int(repeat.get("n") or 1)))
            except (TypeError, ValueError):
                count = 1
            if unit in {"day", "week", "month", "year"}:
                clean_repeat = {"n": count, "unit": unit}
        base["ledger"].append(
            {
                "id": int(item.get("id") or 0),
                "title": _clip(item.get("title"), 200),
                "type": kind if kind in LEDGER_TYPES else "Admin",
                "due": _iso(item.get("due"), date.today().isoformat()),
                "repeat": clean_repeat,
            }
        )
    for topic in _items(raw.get("topics"), 300):
        if not isinstance(topic, dict) or not _clip(topic.get("name"), 160):
            continue
        status = _clip(topic.get("status"), 20)
        base["topics"].append(
            {
                "id": int(topic.get("id") or 0),
                "subject": _clip(topic.get("subject"), 20) or "Physics",
                "name": _clip(topic.get("name"), 160),
                "status": status if status in TOPIC_STATUS else "Learning",
                "source": _clip(topic.get("source"), 20) or "Manual",
            }
        )
    for backlog in _items(raw.get("backlogs"), 200):
        if not isinstance(backlog, dict) or not _clip(backlog.get("name"), 160):
            continue
        priority = _clip(backlog.get("priority"), 10)
        base["backlogs"].append(
            {
                "id": int(backlog.get("id") or 0),
                "subject": _clip(backlog.get("subject"), 20) or "Physics",
                "name": _clip(backlog.get("name"), 160),
                "priority": priority if priority in PRIORITIES else "Medium",
                "why": _clip(backlog.get("why"), 40) or "Not understood",
                "due": _iso(backlog.get("due"), (date.today() + timedelta(days=7)).isoformat()),
            }
        )
    for lecture in _items(raw.get("lectures"), 400):
        if not isinstance(lecture, dict) or not _clip(lecture.get("title"), 160):
            continue
        try:
            watched = max(0, min(100, int(lecture.get("watched") or 0)))
            minutes = max(5, min(300, int(lecture.get("minutes") or 50)))
        except (TypeError, ValueError):
            watched, minutes = 0, 50
        url = _clip(lecture.get("url"), 400)
        if url and not url.startswith(("http://", "https://")):
            url = ""
        base["lectures"].append(
            {
                "id": int(lecture.get("id") or 0),
                "subject": _clip(lecture.get("subject"), 20) or "Physics",
                "chapter": _clip(lecture.get("chapter"), 160),
                "title": _clip(lecture.get("title"), 160),
                "minutes": minutes,
                "watched": watched,
                "url": url,
            }
        )
    for material in _items(raw.get("materials"), 200):
        if not isinstance(material, dict) or not _clip(material.get("title"), 160):
            continue
        url = _clip(material.get("url"), 400)
        if url and not url.startswith(("http://", "https://")):
            url = ""
        base["materials"].append(
            {
                "id": int(material.get("id") or 0),
                "subject": _clip(material.get("subject"), 20) or "Physics",
                "title": _clip(material.get("title"), 160),
                "note": _clip(material.get("note"), 240),
                "url": url,
            }
        )
    for note in _items(raw.get("notes"), 100):
        if not isinstance(note, dict) or not _clip(note.get("title"), 120):
            continue
        base["notes"].append(
            {
                "id": int(note.get("id") or 0),
                "title": _clip(note.get("title"), 120),
                "body": _clip(note.get("body"), 2000),
            }
        )
    seen_ids = set()
    for chapter in _items(raw.get("chapters"), 400):
        if not isinstance(chapter, dict) or not _clip(chapter.get("name"), 160):
            continue
        subs = []
        for sub in _items(chapter.get("subtopics"), 80):
            if not isinstance(sub, dict) or not _clip(sub.get("name"), 200):
                continue
            sid = int(sub.get("id") or 0)
            if sid in seen_ids:
                continue
            seen_ids.add(sid)
            subs.append({"id": sid, "name": _clip(sub.get("name"), 200), "done": bool(sub.get("done"))})
        try:
            practice = max(0, min(9999, int(chapter.get("practice") or 0)))
        except (TypeError, ValueError):
            practice = 0
        scope = _clip(chapter.get("scope"), 4)
        if scope not in {"M", "A", "MA", "AM"}:
            scope = "MA"
        if scope == "AM":
            scope = "MA"
        base["chapters"].append(
            {
                "id": int(chapter.get("id") or 0),
                "subject": _clip(chapter.get("subject"), 20) or "Physics",
                "name": _clip(chapter.get("name"), 160),
                "scope": scope,
                "practice": practice,
                "subtopics": subs,
            }
        )
    if not isinstance(raw.get("chapters"), list):
        seeded = fresh_state()
        for key in (
            "exam",
            "accent",
            "calm",
            "goal",
            "phone",
            "attempt_year",
            "coaching",
            "city",
            "focusLen",
            "focusLeft",
            "focusRun",
            "focusSubject",
            "focusEnd",
        ):
            seeded[key] = base[key]
        return seeded
    return base


_ACCENT_HEX = {
    "#4f46e5": "indigo",
    "#059669": "emerald",
    "#e11d48": "rose",
    "#d97706": "amber",
}
_KOLKATA = ZoneInfo("Asia/Kolkata")


def _is_own(raw: dict[str, Any]) -> bool:
    return isinstance(raw.get("chapters"), list) and isinstance(raw.get("tasks"), list)


def _is_spine(raw: dict[str, Any]) -> bool:
    """A backup from Sarthak2028/Your-Jee-Dashboard, before this app's field names."""
    if _is_own(raw):
        return False
    tasks = raw.get("tasks")
    return (
        isinstance(raw.get("syl"), list)
        or isinstance(raw.get("ch"), list)
        or isinstance(raw.get("vault"), list)
        or (isinstance(tasks, list) and any(isinstance(item, dict) and "t" in item for item in tasks))
    )


def _spine_subject(value: Any) -> str:
    return {"Physics": "Physics", "Chemistry": "Chemistry", "Maths": "Maths", "Mathematics": "Maths"}.get(
        _clip(value, 20), "Physics"
    )


def _spine_base(raw: dict[str, Any]) -> date:
    try:
        return datetime.fromtimestamp(int(raw.get("saved")) / 1000, _KOLKATA).date()
    except (TypeError, ValueError, OSError, OverflowError):
        return date.today()


def _shift(base: date, offset: Any) -> str:
    try:
        days = int(offset)
    except (TypeError, ValueError):
        days = 0
    return (base + timedelta(days=max(-4000, min(4000, days)))).isoformat()


def _spine_exam(value: Any, fallback: str) -> str:
    text = str(value or "").strip()
    if len(text) == 10:
        try:
            return date.fromisoformat(text).isoformat()
        except ValueError:
            return fallback
    if len(text) >= 10:
        try:
            parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
            if parsed.tzinfo is None:
                parsed = parsed.replace(tzinfo=_KOLKATA)
            return parsed.astimezone(_KOLKATA).date().isoformat()
        except ValueError:
            return fallback
    return fallback


def _new_ids():
    counter = {"n": 1}

    def alloc() -> int:
        counter["n"] += 1
        return counter["n"]

    return alloc


def _apply_percents(chapters: list[dict[str, Any]], rows: Any) -> None:
    if not isinstance(rows, list):
        return
    for item in rows:
        if not isinstance(item, dict):
            continue
        name = _clip(item.get("n"), 160).lower()
        subject = _spine_subject(item.get("s"))
        try:
            percent = max(0, min(100, int(item.get("p") or 0)))
        except (TypeError, ValueError):
            percent = 0
        for chapter in chapters:
            if chapter.get("subject") == subject and str(chapter.get("name", "")).lower() == name:
                subs = chapter.get("subtopics") or []
                need = round(len(subs) * percent / 100) if subs else 0
                for index, sub in enumerate(subs):
                    sub["done"] = index < need


def from_spine(raw: dict[str, Any], fallback_chapters: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    """Map a Spine · JEE Edition backup onto this app's dashboard document."""
    base_day = _spine_base(raw)
    alloc = _new_ids()
    state = empty_state()
    state["exam"] = _spine_exam(raw.get("exam"), state["exam"])
    accent = _clip(raw.get("acc") or raw.get("accent"), 20).lower()
    state["accent"] = _ACCENT_HEX.get(accent, accent if accent in ACCENTS else "amber")
    state["calm"] = bool(raw.get("calm"))
    try:
        goal = int(raw.get("goal") or 90)
    except (TypeError, ValueError):
        goal = 90
    state["goal"] = goal if goal in {60, 90, 120, 180} else 90
    state["allen_synced_at"] = _clip(raw.get("sync") or raw.get("allen_synced_at"), 40)

    for task in _items(raw.get("tasks"), 200):
        if not isinstance(task, dict):
            continue
        text = _clip(task.get("text") or task.get("t"), 240)
        if not text:
            continue
        state["tasks"].append(
            {
                "id": alloc(),
                "text": text,
                "subject": _spine_subject(task.get("subject") or task.get("s")),
                "done": bool(task.get("done")),
            }
        )
    for entry in _items(raw.get("log"), 800):
        if not isinstance(entry, dict):
            continue
        kind = _clip(entry.get("kind") or entry.get("k"), 20)
        if kind not in LOG_KINDS:
            kind = "note"
        try:
            minutes = max(0, min(600, int(entry.get("minutes") if entry.get("minutes") is not None else entry.get("min") or 0)))
        except (TypeError, ValueError):
            minutes = 0
        day = entry.get("day")
        if isinstance(day, str) and len(day) >= 10:
            day_iso = _iso(day, base_day.isoformat())
        else:
            day_iso = _shift(base_day, entry.get("d"))
        state["log"].append(
            {
                "id": alloc(),
                "day": day_iso,
                "time": _clip(entry.get("time"), 5) or "00:00",
                "kind": kind,
                "subject": _spine_subject(entry.get("subject") or entry.get("s")) if kind == "study" else _clip(entry.get("subject") or entry.get("s"), 20),
                "minutes": minutes,
                "text": _clip(entry.get("text") or entry.get("txt"), 400),
            }
        )
    for mistake in _items(raw.get("mistakes") or raw.get("mist"), 300):
        if not isinstance(mistake, dict):
            continue
        question = _clip(mistake.get("question") or mistake.get("q"), 400)
        if not question:
            continue
        cause = _clip(mistake.get("cause") or mistake.get("c"), 20)
        state["mistakes"].append(
            {
                "id": alloc(),
                "subject": _spine_subject(mistake.get("subject") or mistake.get("s")),
                "cause": cause if cause in CAUSES else "Concept",
                "question": question,
                "fix": _clip(mistake.get("fix") or mistake.get("f"), 400),
                "revised": bool(mistake.get("revised") if "revised" in mistake else mistake.get("rev")),
            }
        )
    for item in _items(raw.get("ledger") or raw.get("led"), 200):
        if not isinstance(item, dict):
            continue
        title = _clip(item.get("title") or item.get("t"), 200)
        if not title:
            continue
        kind = _clip(item.get("type") or item.get("ty"), 20)
        repeat = item.get("repeat") if isinstance(item.get("repeat"), dict) else item.get("rep") if isinstance(item.get("rep"), dict) else None
        clean_repeat = None
        if repeat:
            unit = _clip(repeat.get("unit") or repeat.get("u"), 10)
            try:
                count = max(1, min(52, int(repeat.get("n") or 1)))
            except (TypeError, ValueError):
                count = 1
            if unit in {"day", "week", "month", "year"}:
                clean_repeat = {"n": count, "unit": unit}
        due = item.get("due")
        if isinstance(due, str):
            due_iso = _iso(due, base_day.isoformat())
        else:
            due_iso = _shift(base_day, due)
        state["ledger"].append(
            {
                "id": alloc(),
                "title": title,
                "type": kind if kind in LEDGER_TYPES else "Admin",
                "due": due_iso,
                "repeat": clean_repeat,
            }
        )
    for topic in _items(raw.get("topics"), 300):
        if not isinstance(topic, dict):
            continue
        name = _clip(topic.get("name") or topic.get("n"), 160)
        if not name:
            continue
        status = _clip(topic.get("status") or topic.get("st"), 20)
        state["topics"].append(
            {
                "id": alloc(),
                "subject": _spine_subject(topic.get("subject") or topic.get("s")),
                "name": name,
                "status": status if status in TOPIC_STATUS else "Learning",
                "source": _clip(topic.get("source") or topic.get("src"), 20) or "Manual",
            }
        )
    for backlog in _items(raw.get("backlogs") or raw.get("back"), 200):
        if not isinstance(backlog, dict):
            continue
        name = _clip(backlog.get("name") or backlog.get("n"), 160)
        if not name:
            continue
        priority = _clip(backlog.get("priority") or backlog.get("pri"), 10)
        due = backlog.get("due")
        due_iso = _iso(due, base_day.isoformat()) if isinstance(due, str) else _shift(base_day, due)
        state["backlogs"].append(
            {
                "id": alloc(),
                "subject": _spine_subject(backlog.get("subject") or backlog.get("s")),
                "name": name,
                "priority": priority if priority in PRIORITIES else "Medium",
                "why": _clip(backlog.get("why"), 40) or "Not understood",
                "due": due_iso,
            }
        )
    for lecture in _items(raw.get("lectures") or raw.get("lec"), 400):
        if not isinstance(lecture, dict):
            continue
        title = _clip(lecture.get("title") or lecture.get("n"), 160)
        if not title:
            continue
        try:
            watched = max(0, min(100, int(lecture.get("watched") if lecture.get("watched") is not None else lecture.get("w") or 0)))
            minutes = max(5, min(300, int(lecture.get("minutes") if lecture.get("minutes") is not None else lecture.get("min") or 50)))
        except (TypeError, ValueError):
            watched, minutes = 0, 50
        url = _clip(lecture.get("url") or lecture.get("u"), 400)
        if url and not url.startswith(("http://", "https://")):
            url = ""
        state["lectures"].append(
            {
                "id": alloc(),
                "subject": _spine_subject(lecture.get("subject") or lecture.get("s")),
                "chapter": _clip(lecture.get("chapter") or lecture.get("ch"), 160),
                "title": title,
                "minutes": minutes,
                "watched": watched,
                "url": url,
            }
        )
    for material in _items(raw.get("materials") or raw.get("mat"), 200):
        if not isinstance(material, dict):
            continue
        title = _clip(material.get("title") or material.get("t"), 160)
        if not title:
            continue
        url = _clip(material.get("url") or material.get("u"), 400)
        if url and not url.startswith(("http://", "https://")):
            url = ""
        state["materials"].append(
            {
                "id": alloc(),
                "subject": _spine_subject(material.get("subject") or material.get("s")),
                "title": title,
                "note": _clip(material.get("note") or material.get("n"), 240),
                "url": url,
            }
        )
    notes = raw.get("notes") if isinstance(raw.get("notes"), list) else raw.get("vault")
    for note in _items(notes, 100):
        if not isinstance(note, dict):
            continue
        title = _clip(note.get("title") or note.get("t"), 120)
        if not title:
            continue
        state["notes"].append(
            {
                "id": alloc(),
                "title": title,
                "body": _clip(note.get("body") or note.get("d"), 2000),
            }
        )

    chapters: list[dict[str, Any]] = []
    syl = raw.get("syl")
    if isinstance(syl, list) and syl:
        for chapter in syl:
            if not isinstance(chapter, dict):
                continue
            name = _clip(chapter.get("n") or chapter.get("name"), 160)
            if not name:
                continue
            subs = []
            for sub in _items(chapter.get("subs") or chapter.get("subtopics"), 80):
                if not isinstance(sub, dict):
                    continue
                sub_name = _clip(sub.get("n") or sub.get("name"), 200)
                if not sub_name:
                    continue
                subs.append({"id": alloc(), "name": sub_name, "done": bool(sub.get("done"))})
            scope = _clip(chapter.get("ex") or chapter.get("scope"), 4)
            if scope not in {"M", "A", "MA", "AM"}:
                scope = "MA"
            chapters.append(
                {
                    "id": alloc(),
                    "subject": _spine_subject(chapter.get("s") or chapter.get("subject")),
                    "name": name,
                    "scope": "MA" if scope == "AM" else scope,
                    "practice": 0,
                    "subtopics": subs,
                }
            )
    if not chapters:
        chapters = copy.deepcopy(fallback_chapters or [])
        _apply_percents(chapters, raw.get("ch"))
    if not chapters:
        chapters = fresh_state()["chapters"]
    state["chapters"] = chapters

    timer = raw.get("T") if isinstance(raw.get("T"), dict) else {}
    if timer:
        state["focusLen"] = timer.get("len") or state["focusLen"]
        state["focusLeft"] = timer.get("left") if timer.get("left") is not None else state["focusLeft"]
        state["focusSubject"] = timer.get("s") or state["focusSubject"]
        state["focusRun"] = bool(timer.get("run"))
        state["focusEnd"] = timer.get("endAt")
    state["next_id"] = _max_stored_id(state) + 1
    return state


def _max_stored_id(state: dict[str, Any]) -> int:
    found = [0]
    for key in ("tasks", "log", "mistakes", "ledger", "topics", "backlogs", "lectures", "materials", "notes", "chapters"):
        for item in state.get(key) or []:
            if not isinstance(item, dict):
                continue
            try:
                found.append(int(item.get("id") or 0))
            except (TypeError, ValueError):
                pass
            for sub in item.get("subtopics") or []:
                if isinstance(sub, dict):
                    try:
                        found.append(int(sub.get("id") or 0))
                    except (TypeError, ValueError):
                        pass
    return max(found)


def accept_backup(raw: Any, current: dict[str, Any] | None = None) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise ValueError("backup")
    payload = raw.get("state") if isinstance(raw.get("state"), dict) else raw
    if not isinstance(payload, dict):
        raise ValueError("backup")
    if _is_own(payload):
        return sanitize(payload)
    if _is_spine(payload):
        fallback = (current or {}).get("chapters") if isinstance(current, dict) else None
        return sanitize(from_spine(payload, fallback if isinstance(fallback, list) else None))
    raise ValueError("backup")


def progress(chapter: dict[str, Any]) -> int:
    subs = chapter.get("subtopics") or []
    if not subs:
        return 0
    done = sum(1 for sub in subs if sub.get("done"))
    return round(100 * done / len(subs))


def record_tutor_work(state: dict[str, Any], subject: str, mode: str, text: str, when: datetime) -> dict[str, Any]:
    """Count a solved or drilled question toward today's log and a matching chapter."""
    if mode not in {"solve", "practice"}:
        return state
    mapped = {"Physics": "Physics", "Chemistry": "Chemistry", "Mathematics": "Maths", "Maths": "Maths"}.get(subject, "Physics")
    label = "worked solution" if mode == "solve" else "practice question"
    minutes = 10 if mode == "solve" else 5
    snippet = " ".join(str(text or "").split())[:140] or label
    state = sanitize(state)
    state["next_id"] = int(state["next_id"]) + 1
    state["log"].append(
        {
            "id": state["next_id"],
            "day": when.date().isoformat(),
            "time": when.strftime("%H:%M"),
            "kind": "study",
            "subject": mapped,
            "minutes": minutes,
            "text": f"Tutor · {label} · {snippet}",
        }
    )
    haystack = str(text or "").lower()
    best = None
    for chapter in state["chapters"]:
        if chapter["subject"] != mapped:
            continue
        name = chapter["name"].lower()
        if len(name) >= 5 and name in haystack and (best is None or len(name) > len(best["name"])):
            best = chapter
    if best is not None:
        best["practice"] = int(best.get("practice") or 0) + 1
    return state
