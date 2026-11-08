# Development handoff: ThinkPad to HP Omen

- Handoff date: 2026-11-08
- Repository: <https://github.com/Mazin7d4/insilcision> (private)
- Development branch: `main`
- Project version: `0.1.0`
- Completed milestone: M0 — repository, licensing audit, CLI, reproducible core environment
- Next milestone: M1 — execute a real upstream surgical simulation
- Current evidence level: Level 1, software verification only

This handoff deliberately stops before M1. No SOFA runtime, simulator scene, or surgical interaction was
installed or executed on the ThinkPad. M1 is reserved for the HP Omen.

## 1. Completed work

M0 provides:

- A `src`-layout Python package with the `insilcision` console entry point.
- Operational `--help`, `doctor`, `status`, and `upstream audit` commands.
- A frozen `uv.lock`, Ruff and pytest configuration, and executable GitHub Actions CI.
- A permanent README containing the complete Systems A–J scope, scientific boundaries, milestone tracker,
  acceptance criteria, blockers, and evidence-based completion calculation.
- A pinned upstream manifest and third-party/license audit.
- ADR 0001 selecting SOFA + SofaPython3 as the primary backend and SOFA_ENV as the first task layer.
- Tests for the CLI, permanent README scope, and absence of ThinkPad-specific absolute paths.
- Git exclusions for virtual environments, caches, secrets, downloaded data, simulator compliance matrices,
  logs, build products, and generated research artifacts.

M0 is 100% complete at weight 10, so full-project completion is 10%. This is not a claim of simulation,
experimental, biological, or clinical validation.

## 2. Repository hygiene at handoff

The complete Git history and working tree were inspected before publication:

- No untracked files or tracked ignored files were present before handoff edits.
- No tracked `.env`, virtual environment, cache, downloaded dataset, database, key, certificate, or generated
  simulator artifact was found.
- No Git object exceeded 1 MiB; the pre-handoff object database was approximately 42 KiB.
- History-wide high-confidence patterns for AWS, GitHub, OpenAI, Google, Slack, private-key material, and the
  ThinkPad user/workspace paths produced zero findings.
- No absolute ThinkPad path is required at runtime. Code uses the current working directory, `Path`, standard
  environment variables, or user-selected paths.
- The repository is private. No third-party dataset, binary, source tree, model weight, or generated output is
  committed.

This was a targeted automated audit, not a guarantee that every possible secret format can be recognized.
Continue to review staged changes before every push.

## 3. Exact core dependency set

The lockfile is authoritative. The verified environment used `uv 0.11.29`, CPython 3.11.9, and these resolved
runtime/development packages:

| Package | Version | Role |
|---|---:|---|
| insilcision | 0.1.0 | Local package |
| pydantic | 2.14.3 | Validated configuration foundation |
| pydantic-core | 2.50.4 | Pydantic runtime |
| annotated-types | 0.8.0 | Pydantic dependency |
| typing-extensions | 4.16.0 | Typing compatibility |
| typing-inspection | 0.4.5 | Pydantic dependency |
| typer | 0.28.0 | CLI |
| annotated-doc | 0.0.5 | Typer dependency |
| colorama | 0.4.6 | Windows terminal support |
| rich | 15.0.0 | CLI rendering |
| markdown-it-py | 4.2.0 | Rich dependency |
| mdurl | 0.1.2 | Markdown dependency |
| pygments | 2.21.0 | Terminal highlighting |
| shellingham | 1.5.4 | Shell detection |
| pytest | 9.2.0 | Tests |
| iniconfig | 2.3.1 | Pytest dependency |
| packaging | 26.3 | Pytest dependency |
| pluggy | 1.7.0 | Pytest dependency |
| ruff | 0.17.4 | Linting and formatting |

Run `uv tree --frozen` after cloning to verify the resolved graph. Build dependencies are isolated by the
PEP 517 frontend and should not be treated as runtime packages.

## 4. Current blockers and open decisions

- M1 has not started: `Sofa`, `SofaRuntime`, and `sofa_env` have never been imported by InSilcision.
- SOFA_ENV commit `85bf7e05dd088b824794dda0046679df13b13e6e` documents Python 3.10.15 and its installer downloads
  SOFA v24.06.00. Its setup code should not be allowed to choose or mutate the InSilcision core environment.
- SOFA v24.06.00 Linux binaries were built against Python 3.10.10 and pybind11 2.9.1. The official Linux ZIP
  SHA-256 is `9d515e2f25f657c744821be8a5361e22803c18947b33af7a0b357c259202236a`.
- Current SOFA v26.06.00 uses Python 3.12 by default, also publishes a Python 3.10 Linux build, and is not yet
  compatibility-verified with the pinned SOFA_ENV task.
- SOFA_ENV precision cutting uses `SofaCarving` element removal. It is an integration target, not a validated
  force-dependent cutting or fracture model.
- The SOFA Tearing plugin documents tetrahedral volume tearing as work in progress. M6 remains blocked on a
  defensible topology/calibration method and independent measurements.
- The final public license for original InSilcision code is still undecided. The current `LICENSE` notice is
  intentionally not an open-source grant, despite the long-term open-source objective.
- Allen Mouse CCFv3 terms, exact data release, checksums, coordinate mapping, and redistribution policy remain
  open for M3.

## 5. Preferred HP Omen host

### Windows and WSL2

Use Windows 11 with virtualization enabled and an up-to-date WSL kernel. In an elevated PowerShell:

```powershell
wsl --install -d Ubuntu-24.04
wsl --update
wsl --set-default-version 2
wsl --list --verbose
```

Ubuntu 24.04 LTS is the preferred general development distribution because current SOFA documentation says
it supports the latest Ubuntu LTS. If the pinned SOFA v24.06 binary proves incompatible despite its older
glibc-compatible build, create a separate Ubuntu 22.04 WSL distribution as the controlled compatibility
fallback; do not silently change SOFA, Python, and Ubuntu simultaneously.

Keep repositories in the WSL filesystem, for example `~/src/insilcision`, not under `/mnt/c`, to avoid slow
cross-filesystem metadata operations and Windows/Linux permission differences.

### NVIDIA GPU

Install the current NVIDIA production or Studio driver on Windows and verify `nvidia-smi` in both PowerShell
and WSL. WSL receives its CUDA driver interface from the Windows driver. Do **not** install an NVIDIA Linux
display driver, `cuda-drivers`, or `nvidia-open` inside WSL.

M1's CPU SOFA_ENV baseline does not require CUDA. Install a Linux CUDA toolkit only when a measured later
requirement (for example SofaCUDA, Isaac, or policy training) justifies it; install a toolkit-only package,
not a Linux driver. Record GPU model, VRAM, Windows driver, WSL kernel, CUDA runtime, and `nvidia-smi` output
in the first Omen experiment metadata.

## 6. Clone and verify the core on the Omen

Inside Ubuntu WSL:

```bash
sudo apt update
sudo apt install -y git curl build-essential libopengl0

# Install GitHub CLI and uv from their official instructions, then authenticate.
gh auth login
mkdir -p "$HOME/src"
gh repo clone Mazin7d4/insilcision "$HOME/src/insilcision"
cd "$HOME/src/insilcision"

uv python install 3.11
uv sync --frozen --dev --python 3.11
uv run ruff check .
uv run ruff format --check .
uv run pytest
uv run insilcision doctor --core-only
uv run insilcision status
```

Expected core result: all checks pass, the core doctor exits 0, and the full doctor still exits 2 until the
separate simulator environment is intentionally activated.

## 7. M1 simulator compatibility plan — execute only on the Omen

Keep the simulator out of `.venv`. Use a sibling environment and installation directory selected through
environment variables; examples below use `$HOME` and contain no machine-specific absolute path.

### Phase A: reproduce the upstream-intended stack

1. Create a Python 3.10.15 environment (SOFA_ENV's documented version), preferably with `pyenv` so the exact
   patch version is explicit.
2. Install `numpy`, `scipy`, and `pybind11==2.9.1`, matching the SOFA v24.06 release requirements.
3. Download `SOFA_v24.06.00_Linux.zip` from the official release and verify SHA-256
   `9d515e2f25f657c744821be8a5361e22803c18947b33af7a0b357c259202236a` before extraction.
4. Clone SOFA_ENV and checkout exactly `85bf7e05dd088b824794dda0046679df13b13e6e`.
5. Set `SOFA_ROOT`, `SOFAPYTHON3_ROOT`, `PATH`, `PYTHONPATH`, and `LD_LIBRARY_PATH` relative to the selected
   extraction directory. Do not commit those local values.
6. Install SOFA_ENV with `SKIP_SOFA=1` so its setup script cannot download or replace the audited SOFA build.
7. Prove imports and run the upstream controllable-object example before touching InSilcision adapters.
8. Run the precision-cutting scene headlessly, record exact versions/logs, and capture a real reset/action/
   step/state/metric trace. That evidence is the first M1 acceptance artifact.

Illustrative environment setup after extracting SOFA (adjust only the user-selected root):

```bash
export SOFA_ROOT="$HOME/opt/SOFA_v24.06.00_Linux"
export SOFAPYTHON3_ROOT="$SOFA_ROOT/plugins/SofaPython3"
export PATH="$SOFA_ROOT/bin:$PATH"
export PYTHONPATH="$SOFAPYTHON3_ROOT/lib/python3/site-packages${PYTHONPATH:+:$PYTHONPATH}"
export LD_LIBRARY_PATH="$SOFA_ROOT/lib:$SOFA_ROOT/bin:$SOFAPYTHON3_ROOT/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"

python -c "import Sofa, SofaRuntime; print('SOFA imports verified')"
SKIP_SOFA=1 python -m pip install -e "$HOME/src/sofa_env"
```

The exact extracted directory name must be observed, not assumed. If imports fail, capture the loader error,
Python ABI, `ldd` results, and plugin paths before changing versions.

### Phase B: current-version compatibility experiment

Only after Phase A succeeds, evaluate SOFA v26.06.00 with its published Linux Python 3.10 build against the
same pinned SOFA_ENV commit. Change one variable at a time, preserve the v24.06 baseline, and compare scene
initialization, plugin loading, determinism, observations, actions, topology metrics, and solver diagnostics.
Adopt v26.06 only if the evidence is at least equivalent and the dependency/license record is updated.

## 8. Definition of the next handoff point

M1 is complete only when the HP Omen can execute a pinned real upstream surgical task, move a virtual
instrument, advance SOFA physics, produce supported tissue interaction, extract real state/metrics, and save
reproducible artifacts. Passing unit tests or importing SOFA alone is not M1 completion.

Before committing M1, update the README milestone evidence, overall completion calculation, blockers,
THIRD_PARTY records, exact machine/runtime metadata, and reproduction commands.

