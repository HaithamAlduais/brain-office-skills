"""The office's Hermes plugin (skills/brain/hermes/__init__.py), against a stand-in of Hermes's plugin context: what
register() adds, the `hermes office` arguments, what `setup` and `undo` run, and `/office` in the chat.
Run: python3 -m unittest tests/hermes/plugin_test.py (from the repository's root; plugin.test.mjs runs it)."""
import argparse
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

plugin_dir = Path(__file__).resolve().parents[2] / "skills" / "brain" / "hermes"


def load_plugin():
    spec = importlib.util.spec_from_file_location("office_plugin", plugin_dir / "__init__.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class Ctx:
    """Hermes's PluginContext as far as the office uses it."""
    def __init__(self):
        self.cli, self.slash, self.hooks = {}, {}, {}

    def register_cli_command(self, name, help, setup_fn, handler_fn=None, description=""):
        self.cli[name] = (setup_fn, handler_fn)

    def register_command(self, name, handler, description="", args_hint="", argument_mode=None):
        self.slash[name] = handler

    def register_hook(self, name, fn):
        self.hooks[name] = fn


class Plugin(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix="office-plugin-")
        self.settings = Path(self.dir) / ".office" / "office.json"
        # the product's files on its test branch, as init reads them (--files-from stands for GitHub)
        self.product = Path(self.dir) / "product"
        self.product.mkdir()
        (self.product / "package.json").write_text(json.dumps({"scripts": {"test": "node test.mjs"}}))
        (self.product / "test.mjs").write_text("// the product's checks\n")
        self.checks = ["--checks", "npm test", "--files-from", str(self.product)]
        os.environ["OFFICE_SETTINGS"] = str(self.settings)
        os.environ["HERMES"] = "/the/hermes"
        self.p = load_plugin()
        self.ctx = Ctx()
        self.p.register(self.ctx)
        # the programs it would run are kept, not run: setup.sh and the timer never reach this machine here
        self.ran = []
        real = subprocess.run

        def fake(argv, *a, **k):
            if argv[0] == "bash":
                self.ran.append(argv)
                return subprocess.CompletedProcess(argv, 0, "", "")
            return real(argv, *a, **k)
        self.p.subprocess.run = fake

    def tearDown(self):
        import shutil
        shutil.rmtree(self.dir, ignore_errors=True)
        for k in ("OFFICE_SETTINGS", "HERMES"):
            os.environ.pop(k, None)

    def parse(self, *argv):
        parser = argparse.ArgumentParser(prog="hermes")
        sub = parser.add_subparsers()
        p = sub.add_parser("office")
        setup_fn, handler = self.ctx.cli["office"]
        setup_fn(p)
        args = parser.parse_args(["office", *argv])
        self.assertIs(args.func, handler)
        return args

    def run_cli(self, *argv):
        with self.assertRaises(SystemExit) as end:
            self.parse(*argv).func(self.parse(*argv))
        return end.exception.code

    def test_register_adds_the_command_and_the_chat_command_and_starts_nothing(self):
        self.assertEqual(sorted(self.ctx.cli), ["office"])
        self.assertEqual(sorted(self.ctx.slash), ["office"])
        self.assertEqual(sorted(self.ctx.hooks), ["pre_llm_call"])
        self.assertEqual(self.ran, [], "registering runs nothing")
        for argv in (["setup", "--repo", "o/r", "--lineup", "openrouter", "--checks", "npm test", "--own-account", "--dry-run"], ["status", "--json"], ["undo", "--dry-run"], ["lineups"]):
            self.parse(*argv)

    def test_setup_the_first_time_makes_the_settings_from_the_answers_then_runs_setup_sh(self):
        code = self.run_cli("setup", "--repo", "o/trial", "--lineup", "direct-keys", "--login", "a-login", "--test", "test", "--live", "main", *self.checks)
        self.assertEqual(code, 0)
        s = json.loads(self.settings.read_text())
        self.assertEqual([s["repos"][0]["repo"], s["officeLogin"], s["lineup"], s["roles"]["checker"]["model"]["provider"]], ["o/trial", "a-login", "direct-keys", "custom:kimi-api"])
        self.assertEqual(len(self.ran), 1)
        argv = self.ran[0]
        self.assertTrue(argv[1].endswith("setup.sh"))
        self.assertEqual(argv[2:6], ["--hermes", "/the/hermes", "--settings", str(self.settings)])
        # run again: the settings are kept, setup.sh runs again (and changes nothing: setup.test.mjs)
        text = self.settings.read_text()
        self.assertEqual(s["repos"][0]["checksFiles"], ["package.json", "test.mjs"], "the checks' own files, found")
        self.assertEqual(s["sharedLogin"], True, "no account of its own named: the stricter way")
        self.assertEqual(s["planOwner"], "a-login", "a personal plan works its owner's orders")
        self.assertEqual(self.run_cli("setup", "--repo", "o/other", "--lineup", "openrouter"), 0)
        self.assertEqual(self.settings.read_text(), text)
        self.assertEqual(len(self.ran), 2)

    def test_whose_orders_run_is_asked_and_kept(self):
        self.assertEqual(self.run_cli("setup", "--repo", "o/trial", "--lineup", "openrouter", "--login", "the-office", "--own-account", *self.checks), 2, "an account of its own, and no person named")
        self.assertFalse(self.settings.exists())
        self.assertEqual(self.run_cli("setup", "--repo", "o/trial", "--lineup", "openrouter", "--login", "the-office", "--own-account", "--plan-owner", "a-person", *self.checks), 0)
        self.assertEqual(json.loads(self.settings.read_text())["planOwner"], "a-person")

    def test_a_dry_run_writes_no_settings(self):
        self.assertEqual(self.run_cli("setup", "--repo", "o/trial", "--lineup", "openrouter", "--checks", "npm test", "--dry-run"), 0)
        self.assertFalse(self.settings.exists())
        self.assertIn("--dry-run", self.ran[0])

    def test_with_no_terminal_and_no_repository_it_asks_nothing_and_stops(self):
        self.assertEqual(self.run_cli("setup", "--lineup", "openrouter"), 2)
        self.assertEqual(self.run_cli("setup", "--repo", "o/trial", "--lineup", "openrouter"), 2, "no checks command: stops")
        self.assertEqual(self.ran, [])
        self.assertFalse(self.settings.exists())

    def test_undo_runs_setup_sh_undo_then_forgets_only_what_it_made(self):
        self.assertEqual(self.run_cli("setup", "--repo", "o/trial", "--lineup", "openrouter", "--login", "x", *self.checks), 0)
        self.assertEqual(self.run_cli("undo"), 0)
        self.assertIn("--undo", self.ran[-1])
        self.assertFalse(self.settings.exists(), "the settings as setup made them are taken off")

    def test_batch_and_clean_run_one_pass_now_and_are_refused_while_the_role_is_off(self):
        self.assertEqual(self.run_cli("setup", "--repo", "o/trial", "--lineup", "openrouter", "--login", "x", *self.checks), 0)
        self.assertEqual(self.run_cli("batch"), 2, "the settings name no hour for the merger: off")
        self.assertEqual(self.run_cli("clean"), 2)

    def test_office_in_the_chat_is_the_status_in_plain_words(self):
        self.assertRegex(self.ctx.slash["office"](""), r"^The office is not set up\. no settings at ")
        self.assertRegex(self.ctx.slash["office"]("status"), r"^The office is not set up")
        self.assertRegex(self.ctx.slash["office"]("anything else"), r"^usage: /office")
        self.run_cli("setup", "--repo", "o/trial", "--lineup", "openrouter", "--login", "x", *self.checks)
        self.assertRegex(self.ctx.slash["office"](""), r"(?m)^The office · o/trial · models: One OpenRouter key$")


if __name__ == "__main__":
    unittest.main()
