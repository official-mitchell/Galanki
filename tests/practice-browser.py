"""Run with python tests/practice-browser.py after npm ci (requires Playwright and Chromium)."""
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import time
import unittest
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
FIXTURE_PAGE = """
"use client";
import { StudyApp } from "@/components/StudyApp";
import { useParams } from "next/navigation";

async function source(id: string) {
  if (id === "waiting") return new Promise(() => {});
  if (id === "broken") throw new Error("Fixture unavailable");
  const card = { topic: "Moon orchard", question: "What wakes a glow pear?",
    answer: "A silver chime.", source: "Orchard keeper’s notebook" };
  const cards = id === "empty" ? [] : id === "malformed" ? [card, { ...card, answer: " " }] : [card];
  return { title: "The moon orchard", cards };
}

export default function Fixture() {
  const { id } = useParams<{ id: string }>();
  return <StudyApp source={source} lessonId={id} />;
}
"""


class PracticeBrowser(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Test injection through a private copy of the app, keeping fixture routes out of production.
        directory = tempfile.TemporaryDirectory()
        cls.addClassCleanup(directory.cleanup)
        app = Path(directory.name)
        for name in ["src", "public"]:
            shutil.copytree(ROOT / name, app / name)
        for name in ["package.json", "tsconfig.json", "next.config.ts", "next-env.d.ts"]:
            shutil.copy(ROOT / name, app / name)
        (app / "node_modules").symlink_to(ROOT / "node_modules")
        route = app / "src/app/fixture/[id]"
        route.mkdir(parents=True)
        (route / "page.tsx").write_text(FIXTURE_PAGE)
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        cls.base = f"http://127.0.0.1:{port}"
        server = subprocess.Popen(
            [ROOT / "node_modules/.bin/next", "dev", "--webpack", "-H", "127.0.0.1", "-p", str(port)],
            cwd=app, env={"PATH": os.environ["PATH"], "HOME": str(app), "NEXT_TELEMETRY_DISABLED": "1"},
        )
        cls.addClassCleanup(server.wait, 15)
        cls.addClassCleanup(server.terminate)
        for _ in range(100):
            if server.poll() is not None:
                raise RuntimeError("Next exited before serving the practice app")
            try:
                with urlopen(cls.base, timeout=15):
                    break
            except OSError:
                time.sleep(0.2)
        driver = sync_playwright().start()
        cls.addClassCleanup(driver.stop)
        cls.browser = driver.chromium.launch(executable_path=shutil.which("chromium"))
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.page = self.browser.new_page(service_workers="block")
        self.addCleanup(self.page.close)

    def test_states(self):
        for case, role, message in [
            ("waiting", "status", "Loading practice…"),
            ("empty", "status", "This lesson has no practice cards yet."),
            ("broken", "alert", "Unable to load this lesson."),
            ("malformed", "alert", "Unable to load this lesson."),
        ]:
            with self.subTest(case=case):
                self.page.goto(f"{self.base}/fixture/{case}")
                expect(self.page.get_by_role(role).filter(has_text=message)).to_be_visible()
                expect(self.page.get_by_text("What wakes a glow pear?")).to_have_count(0)
                self.page.get_by_role("button", name="Back to home").click()
                expect(self.page.get_by_text("Start a quick review")).to_be_visible()

    def test_injected_lesson(self):
        self.page.goto(self.base + "/fixture/orchard")
        expect(self.page.get_by_text("The moon orchard", exact=True)).to_be_visible()
        expect(self.page.get_by_text("What wakes a glow pear?")).to_be_visible()
        self.page.get_by_role("button", name="Reveal the answer").click()
        expect(self.page.get_by_text("A silver chime.")).to_be_visible()
        expect(self.page.get_by_text("Orchard keeper’s notebook")).to_be_visible()
        self.page.get_by_text("Got it", exact=True).click()
        self.page.get_by_role("status").get_by_role("button").click()
        expect(self.page.get_by_text("You opened 1 of 1 idea.", exact=False)).to_be_visible()
        self.page.get_by_text("Back to home").click()
        self.page.get_by_text("Start a quick review").click()
        expect(self.page.get_by_text("What can a service worker help a web app do?")).to_be_visible()

    def test_sample(self):
        self.page.goto(self.base)
        self.page.get_by_role("button", name="Continue studying this module").click()
        for topic in ["Progressive web apps", "The water cycle", "TypeScript"]:
            expect(self.page.get_by_text(topic, exact=True)).to_be_visible()
            self.page.get_by_role("button", name="Reveal the answer").click()
            self.page.get_by_text("Got it", exact=True).click()
            self.page.get_by_role("status").get_by_role("button").click()
        expect(self.page.get_by_text("You opened 3 of 3 sample ideas.", exact=False)).to_be_visible()


if __name__ == "__main__":
    unittest.main(verbosity=2)
