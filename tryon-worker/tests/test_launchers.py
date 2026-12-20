"""Regression tests for PowerShell 5.1 launcher venv discovery in tryon-worker."""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
from pathlib import Path

import pytest

WORKER_ROOT = Path(__file__).resolve().parent.parent
POWERSHELL_EXE = shutil.which("powershell.exe") or shutil.which("powershell")

pytestmark = pytest.mark.skipif(
    POWERSHELL_EXE is None,
    reason="powershell.exe is required to verify PowerShell 5.1 array behavior",
)


def _run_launcher_dry_run(
    script_name: str,
    host_venv_literal: str,
    tmp_path: Path,
    tryon_venv: str,
    create_local_dot_venv: bool = False,
) -> subprocess.CompletedProcess[str]:
    source_path = WORKER_ROOT / script_name
    text = source_path.read_text(encoding="utf-8")

    # Replace the hardcoded host venv path with an isolated non-existent path inside tmp_path
    # so single-match vs zero-match behavior is deterministic regardless of machine state.
    missing_host_venv = str(tmp_path / "missing_host_venv")
    assert host_venv_literal in text
    patched = text.replace(host_venv_literal, missing_host_venv)

    uvicorn_pattern = re.compile(r"^&\s+\$PythonExe\s+-m\s+uvicorn.*$", re.MULTILINE)
    assert uvicorn_pattern.search(patched), f"{script_name} must invoke uvicorn at end"
    probe_block = (
        "$Probe = [ordered]@{\n"
        "    isArray = ($Candidates -is [array])\n"
        "    count = $Candidates.Count\n"
        "    pythonExe = $PythonExe\n"
        "    provider = $env:TRYON_PROVIDER\n"
        "    hfOffline = $env:HF_HUB_OFFLINE\n"
        "    transformersOffline = $env:TRANSFORMERS_OFFLINE\n"
        "    hfHome = $env:HF_HOME\n"
        "    torchHome = $env:TORCH_HOME\n"
        "}\n"
        "Write-Output ('PROBE_JSON=' + ($Probe | ConvertTo-Json -Compress))"
    )
    patched = uvicorn_pattern.sub(lambda _m: probe_block, patched)

    work_dir = tmp_path / f"work_{script_name.replace('.', '_')}"
    work_dir.mkdir(parents=True, exist_ok=True)
    if create_local_dot_venv:
        dot_py = work_dir / ".venv" / "Scripts" / "python.exe"
        dot_py.parent.mkdir(parents=True, exist_ok=True)
        dot_py.write_text("", encoding="utf-8")

    launcher_copy = work_dir / script_name
    launcher_copy.write_text(patched, encoding="utf-8")

    env = os.environ.copy()
    env["TRYON_VENV"] = tryon_venv
    return subprocess.run(
        [POWERSHELL_EXE, "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(launcher_copy)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        env=env,
        timeout=20,
    )


def _extract_probe(stdout: str) -> dict[str, object]:
    for line in stdout.splitlines():
        if line.startswith("PROBE_JSON="):
            return json.loads(line[len("PROBE_JSON="):])
    raise AssertionError(f"PROBE_JSON line missing from output:\n{stdout}")


@pytest.mark.parametrize(
    ("script_name", "host_venv_literal", "expected_provider"),
    [
        ("run_mock.ps1", r"E:\tryon_local\worker_venv", "mock"),
        ("run_catvton.ps1", r"E:\tryon_local\catvton_venv", "local_catvton"),
    ],
)
def test_launcher_wraps_where_object_as_array_and_resolves_single_match(
    script_name: str,
    host_venv_literal: str,
    expected_provider: str,
    tmp_path: Path,
) -> None:
    script_text = (WORKER_ROOT / script_name).read_text(encoding="utf-8")
    assert "$Candidates = @(@(" in script_text, (
        f"{script_name} must wrap @(...) | Where-Object inside @(...) so PS 5.1 keeps single match as array"
    )

    single_venv = tmp_path / "env_single"
    expected_python = single_venv / "Scripts" / "python.exe"
    expected_python.parent.mkdir(parents=True, exist_ok=True)
    expected_python.write_text("", encoding="utf-8")

    proc = _run_launcher_dry_run(script_name, host_venv_literal, tmp_path, str(single_venv))
    assert proc.returncode == 0, f"{script_name} failed:\nSTDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}"

    probe = _extract_probe(proc.stdout)
    assert probe["isArray"] is True
    assert probe["count"] == 1
    assert probe["pythonExe"] == str(expected_python)
    assert not str(probe["pythonExe"]).startswith(str(single_venv)[0] + "\\Scripts"), (
        f"PowerShell single-element string indexing regression detected: {probe['pythonExe']}"
    )
    assert probe["provider"] == expected_provider
    if script_name == "run_catvton.ps1":
        assert probe["hfOffline"] == "1"
        assert probe["transformersOffline"] == "1"
        assert str(probe["hfHome"]).startswith(r"E:\tryon_local\cache")
        assert str(probe["torchHome"]).startswith(r"E:\tryon_local\cache")


def test_launcher_zero_match_fallbacks(tmp_path: Path) -> None:
    mock_proc = _run_launcher_dry_run("run_mock.ps1", r"E:\tryon_local\worker_venv", tmp_path, "")
    assert mock_proc.returncode == 0, mock_proc.stderr
    mock_probe = _extract_probe(mock_proc.stdout)
    assert mock_probe["isArray"] is True
    assert mock_probe["count"] == 0
    assert mock_probe["pythonExe"] == "python"
    assert mock_probe["provider"] == "mock"

    catvton_proc = _run_launcher_dry_run("run_catvton.ps1", r"E:\tryon_local\catvton_venv", tmp_path, "")
    assert catvton_proc.returncode != 0
