"""Build meridian_api.db from scratch with one command: python setup_demo.py

Runs the step 06 and step 07 build scripts, then copies the result here.
Running it again resets the demo data.
"""
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
SEED = ROOT / "06_Database_Design"
ANALYSIS = ROOT / "07_SQL_Business_Analysis"
TARGET = Path(__file__).resolve().parent / "meridian_api.db"


def main() -> None:
    subprocess.run([sys.executable, str(SEED / "06_build_and_check.py")], check=True)
    shutil.copyfile(SEED / "06_meridian_demo.db", ANALYSIS / "reference" / "06_meridian_demo.db")
    subprocess.run([sys.executable, str(ANALYSIS / "07_build_analysis_db.py")], check=True)
    shutil.copyfile(ANALYSIS / "07_meridian_analysis.db", TARGET)
    print(f"\nAPI database ready: {TARGET}")


if __name__ == "__main__":
    main()
