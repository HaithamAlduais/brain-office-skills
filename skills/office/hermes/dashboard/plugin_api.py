"""The Office page's one route: GET /api/plugins/office/status, the office as office.mjs reads it (no network: the
settings, model-check.json and the dispatcher's own status.json). Run off the gateway's event loop."""
from __future__ import annotations

import asyncio
import json
import os
import shutil
import subprocess
from pathlib import Path

from fastapi import APIRouter

plugin_dir = Path(__file__).resolve().parent.parent
router = APIRouter()


def read_status() -> dict:
    node = shutil.which("node")
    if not node:
        return {"set": False, "why": "the office needs Node on this machine: node is not on PATH"}
    settings = os.environ.get("OFFICE_SETTINGS") or str(Path.home() / ".office" / "office.json")
    try:
        r = subprocess.run([node, str(plugin_dir / "office.mjs"), "status", "--json", "--settings", settings],
                           capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=20)
        return json.loads(r.stdout)
    except (subprocess.TimeoutExpired, json.JSONDecodeError) as e:
        return {"set": False, "why": f"the office's status did not answer: {type(e).__name__}"}


@router.get("/status")
async def status() -> dict:
    return await asyncio.to_thread(read_status)
