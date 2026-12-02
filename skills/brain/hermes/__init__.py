"""The office in Hermes, as a Hermes plugin (Hermes 0.23.1's plugin system).

Installed with ``hermes plugins install HaithamAlduais/brain-office-skills/skills/brain/hermes --enable``, it adds:

* ``hermes office setup | status | batch | clean | undo | lineups`` - the one command that sets the office up on this Hermes home
  (``register_cli_command``: it runs in the person's own terminal, so it may ask what only a person can answer);
* ``/office`` in Hermes's chat - the office in plain words (``register_command``);
* the Brain's page on a chat's first turn, when the chat's folder has a Brain (``pre_llm_call``): what to read first;
* an Office page in the dashboard and the desktop app (``dashboard/`` and ``desktop/``), from the same words.

The work is done by the office's own programs beside this file (``setup.sh``, ``office.mjs``, ``dispatch.mjs``),
called as programs: Hermes 0.23.1 gives a plugin no way to make profiles or units of its own. Registering starts
nothing: no process, no timer, no network.
"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path
import argparse

plugin_dir = Path(__file__).resolve().parent


def settings_file() -> Path:
    return Path(os.environ.get("OFFICE_SETTINGS") or Path.home() / ".office" / "office.json")


def _hermes() -> str:
    """The Hermes program this command runs under (the same one the office's setup then calls)."""
    return os.environ.get("HERMES") or shutil.which("hermes") or "hermes"


def office_mjs(*args: str, timeout: int = 20) -> subprocess.CompletedProcess:
    node = shutil.which("node")
    if not node:
        return subprocess.CompletedProcess(args, 3, "", "the office needs Node on this machine: node is not on PATH")
    return subprocess.run([node, str(plugin_dir / "office.mjs"), *args, "--settings", str(settings_file())],
                          capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout)


def status_words() -> str:
    try:
        r = office_mjs("status")
    except subprocess.TimeoutExpired:
        return "The office's status did not answer in 20 s."
    return (r.stdout or r.stderr).strip()


# -- hermes office ... -------------------------------------------------------------------------------------------
def _ask(question: str, default: str | None = None) -> str:
    """A question for the person, in their terminal; with no terminal, the default (or nothing)."""
    if not sys.stdin.isatty():
        return default or ""
    try:
        got = input(f"{question}{f' [{default}]' if default else ''}: ").strip()
    except EOFError:  # (a «terminal» that gives nothing, as Windows's NUL does)
        return default or ""
    return got or (default or "")


def _lineups() -> list[tuple[str, str]]:
    import json
    r = office_mjs("lineups", "--json")
    if r.returncode != 0:
        raise SystemExit(f"✗ {r.stderr.strip()}")
    return [(k, v["title"]) for k, v in json.loads(r.stdout).items()]


def _setup(args) -> int:
    first = not settings_file().exists()
    if first:
        repo = args.repo or _ask("Your product's GitHub repository (owner/name)")
        if not repo:
            print("✗ the product's repository is needed: hermes office setup --repo <owner/name>")
            return 2
        test = args.test or _ask("Its test branch (the office merges only into it)", "test")
        live = args.live or _ask("Its live branch (never touched by the office)", "main")
        checks = args.checks or _ask("The command that runs its checks (the checker runs it; the office finds the files that define it)")
        if not checks:
            print("✗ the checks command is needed: hermes office setup --checks \"<the command>\" (without it nothing checks a build)")
            return 2
        # the checks' own files, found on the test branch: shown, and kept or edited by the person
        import json
        found = office_mjs("find-checks", "--repo", repo, "--test", test, "--checks", checks, *(["--files-from", args.files_from] if args.files_from else []), timeout=120)
        if found.returncode != 0:
            print((found.stdout + found.stderr).strip())
            return found.returncode
        files = json.loads(found.stdout or "[]")
        if args.checks_files:
            files = sorted(set(files) | {x.strip() for x in args.checks_files.split(",") if x.strip()})
        print("The files that define the checks (guarded; the checker runs the test branch's copies):")
        print("  " + (", ".join(files) or "(none found)"))
        edited = _ask("Press Enter to keep these, or type the whole list, a,b")
        if edited:
            files = sorted({x.strip() for x in edited.split(",") if x.strip()})
        db = "no" if args.no_database else _ask("Does the product keep a database? (yes/no: a build that changes it is never merged by the office)", "yes")
        no_db = db.strip().lower() == "no"  # the whole word: anything else keeps the database stop
        own = args.own_account or _ask("Is the GitHub login this machine's gh holds an account of the office's own, that no person uses? (yes/no)", "no").lower().startswith("y")
        owner = args.plan_owner or ("" if args.shared_key else _ask("Whose orders run on it? The GitHub login of the plan's or key's owner (Enter: the login gh holds here). «all» only on a key that bills by use", ""))
        shared = args.shared_key or owner.strip().lower() == "all"
        lineup = args.lineup
        if not lineup:
            ups = _lineups()
            print("The models the roles run on: pick one (you can change any role's line later in the settings)")
            for i, (name, title) in enumerate(ups, 1):
                print(f"  {i}. {title}  ({name})")
            pick = _ask("Which", "1")
            lineup = ups[int(pick) - 1][0] if pick.isdigit() and 1 <= int(pick) <= len(ups) else pick
        if args.dry_run:
            print(f"would make: {settings_file()} from the line-up «{lineup}» for {repo} (test {test}, live {live}; its answers are checked for a key's shape when it runs)")
        else:
            made = office_mjs("init", "--repo", repo, "--test", test, "--live", live, "--lineup", lineup, "--hermes", _hermes(), "--checks", checks,
                              "--checks-files-only", ",".join(files), *(["--own-account"] if own else []), *(["--shared-key"] if shared else ["--plan-owner", owner] if owner else []), *(["--no-database"] if no_db else []),
                              *(["--database-files", args.database_files] if args.database_files else []),
                              *(["--login", args.login] if args.login else []), *(["--files-from", args.files_from] if args.files_from else []), timeout=120)
            print((made.stdout + made.stderr).strip())
            if made.returncode != 0:
                return made.returncode
    argv = ["bash", str(plugin_dir / "setup.sh"), "--hermes", _hermes(), "--settings", str(settings_file())]
    argv += ["--dry-run"] if args.dry_run else []
    argv += ["--no-prove"] if args.no_prove else []
    argv += ["--image", args.image] if args.image else []
    return subprocess.run(argv).returncode


def _undo(args) -> int:
    argv = ["bash", str(plugin_dir / "setup.sh"), "--undo", "--hermes", _hermes(), "--settings", str(settings_file())]
    code = subprocess.run(argv + (["--dry-run"] if args.dry_run else [])).returncode
    if code != 0:  # setup.sh's undo refused (its record does not read, a profile it cannot remove): nothing else is taken off
        return code
    r = office_mjs("forget", *(["--dry-run"] if args.dry_run else []))
    print((r.stdout + r.stderr).strip())
    return r.returncode


def _cli(args) -> None:
    for stream in (sys.stdout, sys.stderr):  # a console that cannot show «✗» shows «?» instead of failing
        try:
            stream.reconfigure(errors="replace")
        except (AttributeError, ValueError):
            pass
    cmd = getattr(args, "office_cmd", None)
    if cmd == "setup":
        sys.exit(_setup(args))
    if cmd == "undo":
        sys.exit(_undo(args))
    if cmd in ("batch", "clean"):  # one pass of the dispatcher that takes the role's daily hour as come
        node = shutil.which("node")
        if not node:
            print("✗ the office needs Node on this machine: node is not on PATH")
            sys.exit(3)
        sys.exit(subprocess.run([node, str(plugin_dir / "dispatch.mjs"), "--settings", str(settings_file()), "--now", "merger" if cmd == "batch" else "cleaner"]).returncode)
    if cmd == "lineups":
        r = office_mjs("lineups")
        print((r.stdout or r.stderr).strip())
        sys.exit(r.returncode)
    if cmd == "status" or cmd is None:
        r = office_mjs("status", *(["--json"] if getattr(args, "json", False) else []))
        print((r.stdout or r.stderr).strip())
        sys.exit(r.returncode)


def _setup_parser(sub) -> None:
    s = sub.add_subparsers(dest="office_cmd")
    p = s.add_parser("setup", help="set the office up on this Hermes home (run again: it changes nothing)")
    p.add_argument("--repo", help="the product's GitHub repository, owner/name")
    p.add_argument("--test", help="its test branch (default: test)")
    p.add_argument("--live", help="its live branch (default: main)")
    p.add_argument("--lineup", help="the models: one of «hermes office lineups»")
    p.add_argument("--checks", help="the command that runs the product's checks (the checker runs it)")
    p.add_argument("--checks-files", help="more files that define the checks, a,b (the office finds the command's own)")
    p.add_argument("--no-database", action="store_true", help="the product keeps no database (else a build that changes one waits for a person)")
    p.add_argument("--database-files", help="more places the product's database changes live, a,b")
    p.add_argument("--own-account", action="store_true", help="the GitHub login gh holds here is an account of the office's own, no person's")
    p.add_argument("--plan-owner", help="the GitHub login whose orders run: the plan's or key's owner (default: the one gh holds, when it is a person's)")
    p.add_argument("--shared-key", action="store_true", help="everybody's orders run: only on a key that bills by use, with a monthly limit")
    p.add_argument("--files-from", help=argparse.SUPPRESS)
    p.add_argument("--login", help="the GitHub login the office writes as (default: the one gh holds)")
    p.add_argument("--image", help="the roles' Docker image (default: Hermes's own)")
    p.add_argument("--dry-run", action="store_true", help="say what it would do, write nothing, call no model")
    p.add_argument("--no-prove", action="store_true", help="leave out the probes (no task starts for a role not proven)")
    st = s.add_parser("status", help="the office in plain words")
    st.add_argument("--json", action="store_true")
    u = s.add_parser("undo", help="take off all the setup made, and nothing else")
    u.add_argument("--dry-run", action="store_true")
    s.add_parser("batch", help="land what the checker passed together now, not at its daily hour (the merger must be on)")
    s.add_parser("clean", help="clean what landed now, not at its daily hour (the cleaner must be on)")
    s.add_parser("lineups", help="the ready line-ups of models")
    sub.set_defaults(func=_cli)


# -- /office in the chat -------------------------------------------------------------------------------------------
def _slash(raw_args: str = "", **_ctx) -> str:
    words = raw_args.strip()
    if words in ("", "status"):
        return status_words()
    return "usage: /office [status] (to set it up, run «hermes office setup» in a terminal)"


# -- the Brain on a chat's first turn ------------------------------------------------------------------------------
def first_turn(is_first_turn: bool = False, **kwargs):
    """The session-start page of the chat's folder, once. Nothing in a folder with no Brain, nothing for a sub-agent,
    and nothing at all when it fails: a chat starts without the page rather than with a fault."""
    if not is_first_turn or kwargs.get("is_subagent"):
        return None
    try:
        page = subprocess.run(["node", str(plugin_dir / "start.mjs"), "--dir", str(Path.cwd())],
                              capture_output=True, text=True, encoding="utf-8", timeout=10).stdout.strip()
    except (OSError, subprocess.SubprocessError, ValueError):
        return None
    return {"context": page} if page.startswith("This project has a Brain.") else None


def register(ctx) -> None:
    ctx.register_cli_command(name="office", help="the office: its agent roles on Hermes's board, fed from GitHub issues",
                             setup_fn=_setup_parser, handler_fn=_cli,
                             description="hermes office setup | status | batch | clean | undo | lineups")
    ctx.register_hook("pre_llm_call", first_turn)
    ctx.register_command("office", handler=_slash, description="the office in plain words", args_hint="[status]")
