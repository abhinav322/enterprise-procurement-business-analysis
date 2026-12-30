"""Build the demo database once, then give every test its own fresh copy."""
from pathlib import Path
import shutil
import subprocess
import sys

import pytest
from fastapi.testclient import TestClient

API_DIR = Path(__file__).resolve().parents[1]
ROOT = API_DIR.parents[1]
sys.path.insert(0, str(API_DIR))

import main  # noqa: E402


@pytest.fixture(scope="session")
def built_repo(tmp_path_factory):
    """Run the real setup script on a temporary copy, so the repo stays clean."""
    work = tmp_path_factory.mktemp("repo")
    for folder in ("06_Database_Design", "07_SQL_Business_Analysis", "09_System_Design"):
        shutil.copytree(ROOT / folder, work / folder, ignore=shutil.ignore_patterns("*.db"))
    subprocess.run(
        [sys.executable, str(work / "09_System_Design/api/setup_demo.py")],
        check=True, capture_output=True,
    )
    return work


@pytest.fixture
def client(built_repo, tmp_path, monkeypatch):
    database = tmp_path / "meridian_api.db"
    shutil.copyfile(built_repo / "09_System_Design/api/meridian_api.db", database)
    monkeypatch.setattr(main, "DATABASE", database)
    return TestClient(main.app)
