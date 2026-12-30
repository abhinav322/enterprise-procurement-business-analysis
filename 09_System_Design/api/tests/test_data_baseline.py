"""The published SQL and Power BI numbers must stay reproducible."""
import subprocess
import sys


def test_dataset_checks_pass_and_exports_are_unchanged(built_repo):
    folder = built_repo / "07_SQL_Business_Analysis"
    exports = folder / "powerbi_import"
    before = {f.name: f.read_text(encoding="utf-8-sig") for f in exports.glob("*.csv")}
    for script in ("07_run_analysis.py", "07_validate_dataset.py"):
        subprocess.run([sys.executable, str(folder / script)], check=True, capture_output=True)
    after = {f.name: f.read_text(encoding="utf-8-sig") for f in exports.glob("*.csv")}
    assert len(before) == 7
    assert after == before
