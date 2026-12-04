"""Thin client for `easyeda-pro invoke`. Finds the session and the document ids by itself."""
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

DEFAULT_EXE = r"C:\Users\skarneichik\AppData\Local\Programs\easyeda-pro\easyeda-pro.exe"

HEADER = """
const A = __ARGS__;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function openDoc(id, ms) {
  let cur = null;
  try { cur = await eda.dmt_SelectControl.getCurrentDocumentInfo(); } catch (e) {}
  if (!cur || !String(cur.uuid).includes(id)) { await eda.dmt_EditorControl.openDocument(id); await sleep(ms || 2000); }
}
"""


class EasyEdaError(RuntimeError):
    pass


def exe_path() -> str:
    for cand in (os.environ.get("EASYEDA_EXE"), shutil.which("easyeda-pro"), DEFAULT_EXE):
        if cand and Path(cand).exists():
            return cand
    raise EasyEdaError("easyeda-pro not found. Set EASYEDA_EXE.")


def _run(args: list[str], timeout: float) -> dict:
    p = subprocess.run([exe_path(), *args], capture_output=True, text=True, encoding="utf8",
                       errors="replace", timeout=timeout)
    out = p.stdout.strip()
    try:
        return json.loads(out[out.index("{"):])
    except ValueError:
        raise EasyEdaError(f"bad CLI output: {(out or p.stderr)[-400:]}")


def session_id() -> str:
    if os.environ.get("EASYEDA_SESSION"):
        return os.environ["EASYEDA_SESSION"]
    r = _run(["session", "list"], 30)
    alive = [s for s in r.get("value") or [] if s.get("status") == "alive"]
    if not alive:
        raise EasyEdaError("No live EasyEDA Pro session. Open the project first.")
    if len(alive) > 1:
        raise EasyEdaError("Several sessions are alive. Set EASYEDA_SESSION to one of: "
                           + ", ".join(s["sessionId"] for s in alive))
    return alive[0]["sessionId"]


def run_js(body: str, args: dict | None = None, timeout: int = 120, doc: str | None = None):
    """Run JS in the session. `doc` is 'sch' or 'pcb' and opens that document first."""
    ids = doc_ids() if doc else {}
    pre = HEADER.replace("__ARGS__", json.dumps({**(args or {}), **{k + "Id": v for k, v in ids.items()}}))
    if doc:
        pre += f"await openDoc(A.{doc}Id);\n"
    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf8") as f:
        f.write(pre + body)
        path = f.name
    try:
        r = _run(["invoke", "--session", session_id(), "--code-file", path, "--timeout", str(timeout * 1000)],
                 timeout + 30)
    finally:
        os.unlink(path)
    if not r.get("ok"):
        raise EasyEdaError(json.dumps(r.get("error") or r)[:600])
    v = r.get("value")
    if isinstance(v, str) and v[:1] in "{[":
        try:
            return json.loads(v)
        except ValueError:
            pass
    return v


_ids: dict | None = None
_DISCOVER = """
const p = await eda.dmt_Project.getCurrentProjectInfo();
const b = p.data.find(x => x.itemType === 'Board') || {};
return JSON.stringify({ project: p.friendlyName, projectId: p.uuid,
  sch: b.schematic && b.schematic.page && b.schematic.page[0].uuid, pcb: b.pcb && b.pcb.uuid });
"""


def doc_ids(refresh: bool = False) -> dict:
    global _ids
    if _ids is None or refresh:
        pre = HEADER.replace("__ARGS__", "{}")
        with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf8") as f:
            f.write(pre + _DISCOVER)
            path = f.name
        try:
            r = _run(["invoke", "--session", session_id(), "--code-file", path, "--timeout", "60000"], 90)
        finally:
            os.unlink(path)
        if not r.get("ok"):
            raise EasyEdaError(json.dumps(r.get("error") or r)[:400])
        _ids = json.loads(r["value"])
        if not _ids.get("sch") or not _ids.get("pcb"):
            raise EasyEdaError(f"Project has no schematic page or PCB: {_ids}")
    return {k: _ids[k] for k in ("sch", "pcb")}


def project_info() -> dict:
    doc_ids()
    return dict(_ids)
