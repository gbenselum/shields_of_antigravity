#!/usr/bin/env python3
"""S.H.I.E.L.D. — Strategic Homeland Intervention, Enforcement and Logistics Division
MCP App server for monitoring Antigravity agents and conversations in real time.
"""

import argparse
import base64
import json
import logging
import mimetypes
import os
import re
import shutil
import socket
import sqlite3
import ssl
import subprocess
import sys
import threading
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

PLUGIN_ROOT = Path(__file__).resolve().parent.parent
APP_URI = "ui://shield/app.html"
DEFAULT_HTML_PATH = PLUGIN_ROOT / "ui" / "dist" / "app.html"
BRAIN_DIR = Path(os.environ.get("ANTIGRAVITY_BRAIN_DIR", str(Path.home() / ".gemini" / "antigravity" / "brain")))
APP_DATA_DIR = BRAIN_DIR.parent
DATA_DIR = Path(os.environ.get("SHIELD_DATA_DIR", str(Path.home() / ".config" / "shield")))
LOG_PATH = Path(os.environ.get("SHIELD_LOG_PATH", str(PLUGIN_ROOT / "shield.log")))

DEFAULT_PREFS: Dict[str, Any] = {
    "viewMode": "auto",
    "bossMode": False,
    "autoRefresh": True,
    "defaultFilter": "ALL",
    "defaultRoleFilter": "ALL",
    "costWindow": "24h",
}
_PREFS_LOCK = threading.Lock()
_LOCAL_HOSTNAME = socket.gethostname() or "localhost"


def _classify_host_info(env_id: str, has_local_brain: bool) -> Dict[str, str]:
    raw_env = (env_id or "").strip()
    low = raw_env.lower()
    is_ssh_env = "ssh" in low or (has_local_brain and not raw_env and bool(os.environ.get("SSH_CONNECTION")))
    if is_ssh_env:
        host_lbl = _LOCAL_HOSTNAME
        if raw_env:
            cleaned = re.sub(r"^ssh://", "", raw_env, flags=re.IGNORECASE)
            cleaned = re.sub(r"^ssh[:\s]+", "", cleaned, flags=re.IGNORECASE)
            cleaned = cleaned.split("/")[-1].split("@")[-1].strip()
            if cleaned:
                host_lbl = cleaned
        return {"kind": "ssh", "label": f"SSH · {host_lbl}", "environmentId": raw_env or "ssh"}

    is_local_env = not raw_env or any(tok in low for tok in ("local", "default", _LOCAL_HOSTNAME.lower()))
    if not has_local_brain or not is_local_env:
        kind = "cloud" if ("cloud" in low or "sandbox" in low) else "remote_control"
        lbl = raw_env if raw_env and not low.startswith("local") else ("Cloud" if kind == "cloud" else "Remote")
        return {"kind": kind, "label": lbl[:28], "environmentId": raw_env}

    return {"kind": "local", "label": _LOCAL_HOSTNAME, "environmentId": raw_env or "local"}


def _prefs_path() -> Path:
    return DATA_DIR / "prefs.json"


def _load_prefs() -> Dict[str, Any]:
    prefs = dict(DEFAULT_PREFS)
    p = _prefs_path()
    try:
        if p.is_file():
            raw = json.loads(p.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                for k in DEFAULT_PREFS:
                    if k in raw:
                        prefs[k] = raw[k]
    except Exception as exc:
        logger.warning("Failed to load prefs from %s: %s", p, exc)
    return prefs


def _save_prefs(patch: Dict[str, Any]) -> Dict[str, Any]:
    with _PREFS_LOCK:
        current = _load_prefs()
        for k, v in patch.items():
            if k in DEFAULT_PREFS:
                current[k] = v
        p = _prefs_path()
        try:
            p.parent.mkdir(parents=True, exist_ok=True)
            tmp = p.with_suffix(".tmp")
            tmp.write_text(json.dumps(current, indent=2), encoding="utf-8")
            os.replace(tmp, p)
        except Exception as exc:
            logger.warning("Failed to save prefs to %s: %s", p, exc)
        return current

logger = logging.getLogger("shield")
logger.setLevel(logging.INFO)
_fmt = logging.Formatter("%(asctime)s [%(levelname)s] %(message)s")
_stderr_handler = logging.StreamHandler(sys.stderr)
_stderr_handler.setFormatter(_fmt)
logger.addHandler(_stderr_handler)
try:
    _file_handler = logging.FileHandler(LOG_PATH, encoding="utf-8")
    _file_handler.setFormatter(_fmt)
    logger.addHandler(_file_handler)
except Exception as _log_exc:
    sys.stderr.write(f"[shield] Could not open log file {LOG_PATH}: {_log_exc}\n")

IGNORED_PATH_PARTS = {
    ".gemini", "antigravity", "brain", "scratch", ".system_generated",
    "tmp", "var", "usr", "opt", "Library", "Applications", "System",
}


def _strip_quotes(val: Any) -> str:
    if not isinstance(val, str):
        return ""
    s = val.strip()
    if len(s) >= 2 and ((s[0] == '"' and s[-1] == '"') or (s[0] == "'" and s[-1] == "'")):
        try:
            return json.loads(s)
        except Exception:
            return s[1:-1]
    return s


def _clean_user_prompt(text: str) -> str:
    if not text:
        return ""
    m = re.search(r"<USER_REQUEST>\s*(.*?)\s*</USER_REQUEST>", text, re.DOTALL)
    if m:
        text = m.group(1)
    text = re.sub(r"\s+", " ", text).strip()
    return text[:180]


def _extract_project_from_path(raw_path: str) -> Optional[str]:
    p = _strip_quotes(raw_path)
    if not p or not p.startswith("/"):
        return None
    parts = [seg for seg in p.split("/") if seg]
    if not parts:
        return None
    # Skip system / .gemini internal paths unless inside scratch/<project>
    if ".gemini" in parts:
        try:
            idx = parts.index("scratch")
            if idx + 1 < len(parts):
                return parts[idx + 1]
        except ValueError:
            pass
        try:
            idx = parts.index("plugins")
            if idx + 1 < len(parts):
                return f"plugin:{parts[idx + 1]}"
        except ValueError:
            pass
        return None

    # Mounted macOS volumes: /Volumes/<volume>/<project>/... or /Volumes/<volume>/Projects/<project>/...
    if len(parts) >= 3 and parts[0] == "Volumes":
        if len(parts) >= 4 and parts[2] in ("Projects", "Code", "Developer", "Workspace", "Work", "src", "repos", "dev"):
            return parts[3]
        if parts[2] not in IGNORED_PATH_PARTS and not parts[2].startswith("."):
            return parts[2]

    # Common macOS/Linux user workspace patterns: /Users/<user>/<dir>/<project>/...
    if len(parts) >= 4 and parts[0] in ("Users", "home"):
        if parts[2] in ("Desktop", "Documents", "Projects", "Code", "Developer", "Workspace", "Work", "src", "repos", "dev"):
            return parts[3]
        if parts[2] not in IGNORED_PATH_PARTS and not parts[2].startswith("."):
            return parts[2]
    return None


def _load_dotenv() -> Dict[str, str]:
    """Load KEY=VALUE pairs from PLUGIN_ROOT/.env without external dependencies."""
    vals: Dict[str, str] = {}
    env_path = PLUGIN_ROOT / ".env"
    if not env_path.is_file():
        return vals
    try:
        for raw_line in env_path.read_text(encoding="utf-8", errors="replace").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            k = k.strip()
            v = v.strip()
            if len(v) >= 2 and ((v[0] == '"' and v[-1] == '"') or (v[0] == "'" and v[-1] == "'")):
                v = v[1:-1]
            if k:
                vals[k] = v
    except Exception as exc:
        logger.debug("Could not read .env: %s", exc)
    return vals


_DOTENV = _load_dotenv()


def _cfg(key: str, default: str = "") -> str:
    val = os.environ.get(key)
    if val is not None and val != "":
        return val
    return _DOTENV.get(key, default)


def _load_fj_cli_token(hosts: List[str]) -> str:
    """Fallback: read token from forgejo-cli (~/.local/share/forgejo-cli/keys.json) if present."""
    xdg = os.environ.get("XDG_DATA_HOME", str(Path.home() / ".local" / "share"))
    keys_path = Path(xdg) / "forgejo-cli" / "keys.json"
    if not keys_path.is_file():
        return ""
    try:
        data = json.loads(keys_path.read_text(encoding="utf-8", errors="replace"))
        if isinstance(data, dict):
            for h in hosts:
                entry = data.get(h) or data.get(f"https://{h}") or data.get(f"http://{h}")
                if isinstance(entry, dict) and entry.get("token"):
                    return str(entry["token"])
                if isinstance(entry, str) and entry:
                    return entry
            for entry in data.values():
                if isinstance(entry, dict) and entry.get("token"):
                    return str(entry["token"])
    except Exception:
        pass
    return ""


def _get_forgejo_config() -> Dict[str, Any]:
    local_host = _cfg("FORGEJO_LOCAL_HOST").strip().rstrip("/")
    tailnet_host = _cfg("FORGEJO_TAILNET_HOST").strip().rstrip("/")
    ssh_host = _cfg("FORGEJO_SSH_HOST").strip().rstrip("/")
    scheme = (_cfg("FORGEJO_SCHEME", "https") or "https").strip().lower()
    if scheme not in ("http", "https"):
        scheme = "https"
    insecure_tls = _cfg("FORGEJO_INSECURE_TLS", "false").strip().lower() in ("1", "true", "yes")

    hosts: List[str] = []
    for raw_h in (local_host, tailnet_host, ssh_host):
        if not raw_h:
            continue
        cleaned = re.sub(r"^https?://", "", raw_h).strip("/")
        if cleaned and cleaned not in hosts:
            hosts.append(cleaned)

    token = _cfg("FORGEJO_TOKEN").strip()
    if not token and hosts:
        token = _load_fj_cli_token(hosts)

    user = _cfg("FORGEJO_USER").strip()
    password = _cfg("FORGEJO_PASSWORD").strip()

    return {
        "configured": bool(hosts),
        "hosts": hosts,
        "localHost": re.sub(r"^https?://", "", local_host).strip("/") if local_host else "",
        "tailnetHost": re.sub(r"^https?://", "", tailnet_host).strip("/") if tailnet_host else "",
        "scheme": scheme,
        "insecureTls": insecure_tls,
        "token": token,
        "user": user,
        "password": password,
    }


def _cfg_float(key: str, default: float) -> float:
    raw = _cfg(key, "")
    if not raw:
        return default
    try:
        return max(5.0, float(raw))
    except Exception:
        return default


FORGEJO_BASE_TTL = 600.0
FORGEJO_ACTIONS_IDLE_TTL = _cfg_float("FORGEJO_POLL_ACTIONS_SECONDS", 120.0)
FORGEJO_ACTIONS_RUNNING_TTL = _cfg_float("FORGEJO_POLL_ACTIONS_RUNNING_SECONDS", 30.0)
FORGEJO_COUNTS_TTL = _cfg_float("FORGEJO_POLL_COUNTS_SECONDS", 180.0)
FORGEJO_NOTIFS_TTL = _cfg_float("FORGEJO_POLL_NOTIFS_SECONDS", 120.0)

_FORGEJO_BASE_CACHE: Tuple[float, str] = (0.0, "")
_FORGEJO_ACTIONS_CACHE: Dict[str, Tuple[float, str, bool]] = {}
_FORGEJO_COUNTS_CACHE: Dict[str, Tuple[float, int, int]] = {}
_FORGEJO_NOTIF_CACHE: Tuple[float, int, List[Dict[str, Any]]] = (0.0, 0, [])
_FORGEJO_CIRCUIT: Dict[str, Any] = {
    "offline": False,
    "openedAt": 0.0,
    "retryAt": 0.0,
    "failures": 0,
    "lastError": "",
    "lastDetail": "",
}


def _forgejo_auth_header(cfg: Dict[str, Any]) -> Optional[str]:
    if cfg.get("token"):
        return f"token {cfg['token']}"
    if cfg.get("user") and cfg.get("password"):
        raw = f"{cfg['user']}:{cfg['password']}".encode("utf-8")
        return "Basic " + base64.b64encode(raw).decode("ascii")
    return None


def _forgejo_ssl_context(insecure: bool) -> Optional[ssl.SSLContext]:
    if insecure:
        ctx = ssl.create_default_context()
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
        return ctx
    return None


def _forgejo_candidate_bases(cfg: Dict[str, Any], host_hint: str = "") -> List[str]:
    hosts: List[str] = []
    if host_hint:
        h_clean = re.sub(r"^https?://", "", host_hint).strip("/")
        if h_clean:
            hosts.append(h_clean)
    for h in cfg.get("hosts") or []:
        if h not in hosts:
            hosts.append(h)

    primary_scheme = cfg.get("scheme", "https")
    alt_scheme = "http" if primary_scheme == "https" else "https"
    bases: List[str] = []
    for h in hosts:
        bases.append(f"{primary_scheme}://{h}")
        bases.append(f"{alt_scheme}://{h}")
    return bases


def _urlopen_with_hard_timeout(
    req: urllib.request.Request,
    timeout: float,
    ssl_ctx: Optional[ssl.SSLContext],
) -> Tuple[Optional[str], Optional[Exception]]:
    """Run urllib.request.urlopen in a daemon thread so stalled DNS/getaddrinfo
    cannot block the MCP stdio loop beyond `timeout` seconds.
    """
    result: Dict[str, Any] = {"raw": None, "exc": None}

    def _worker() -> None:
        try:
            with urllib.request.urlopen(req, timeout=timeout, context=ssl_ctx) as resp:
                result["raw"] = resp.read().decode("utf-8", errors="replace").strip()
        except Exception as exc:
            result["exc"] = exc

    t = threading.Thread(target=_worker, daemon=True)
    t.start()
    t.join(timeout + 0.3)
    if t.is_alive():
        return None, TimeoutError(f"Connection timed out after {timeout:.1f}s")
    return result["raw"], result["exc"]


def _forgejo_mark_online() -> None:
    global _FORGEJO_NOTIF_CACHE
    if _FORGEJO_CIRCUIT["offline"]:
        logger.info("Forgejo host is back online")
        _FORGEJO_ACTIONS_CACHE.clear()
        _FORGEJO_COUNTS_CACHE.clear()
        _FORGEJO_NOTIF_CACHE = (0.0, 0, [])
    _FORGEJO_CIRCUIT["offline"] = False
    _FORGEJO_CIRCUIT["openedAt"] = 0.0
    _FORGEJO_CIRCUIT["retryAt"] = 0.0
    _FORGEJO_CIRCUIT["failures"] = 0
    _FORGEJO_CIRCUIT["lastError"] = ""
    _FORGEJO_CIRCUIT["lastDetail"] = ""


def _forgejo_mark_offline(hosts: List[str], detail: str) -> str:
    global _FORGEJO_BASE_CACHE
    now = time.time()
    failures = int(_FORGEJO_CIRCUIT.get("failures", 0)) + 1
    cooldown = min(300.0, 60.0 * (2 ** min(failures - 1, 3)))
    hosts_str = ", ".join(hosts) if hosts else "configured host"
    clean_err = f"Unable to reach Forgejo host ({hosts_str})"
    was_offline = bool(_FORGEJO_CIRCUIT.get("offline"))
    _FORGEJO_CIRCUIT["offline"] = True
    _FORGEJO_CIRCUIT["openedAt"] = now
    _FORGEJO_CIRCUIT["retryAt"] = now + cooldown
    _FORGEJO_CIRCUIT["failures"] = failures
    _FORGEJO_CIRCUIT["lastError"] = clean_err
    _FORGEJO_CIRCUIT["lastDetail"] = detail
    _FORGEJO_BASE_CACHE = (0.0, "")
    if not was_offline:
        logger.warning("%s — pausing Forgejo polling for %ds (%s)", clean_err, int(cooldown), detail)
    else:
        logger.debug("%s — still offline, next retry in %ds (%s)", clean_err, int(cooldown), detail)
    return clean_err


def _forgejo_request(
    api_path: str,
    method: str = "GET",
    body: Optional[Dict[str, Any]] = None,
    host_hint: str = "",
    timeout: float = 1.2,
    force: bool = False,
) -> Tuple[Optional[Any], str, Optional[str]]:
    """Call Forgejo REST API v1 with automatic host/scheme fallback and circuit breaker.
    Returns (parsed_json, active_base_url, error_message).
    """
    global _FORGEJO_BASE_CACHE
    cfg = _get_forgejo_config()
    if not cfg["configured"]:
        return None, "", "Forgejo not configured"

    now = time.time()
    if not force and _FORGEJO_CIRCUIT["offline"] and now < float(_FORGEJO_CIRCUIT["retryAt"]):
        return None, "", str(_FORGEJO_CIRCUIT["lastError"] or "Unable to reach Forgejo host")

    candidates: List[str] = []
    if _FORGEJO_BASE_CACHE[1] and (now - _FORGEJO_BASE_CACHE[0]) < FORGEJO_BASE_TTL:
        candidates.append(_FORGEJO_BASE_CACHE[1])
    for b in _forgejo_candidate_bases(cfg, host_hint=host_hint):
        if b not in candidates:
            candidates.append(b)

    auth_hdr = _forgejo_auth_header(cfg)
    uses_basic_auth = bool(auth_hdr and auth_hdr.startswith("Basic "))
    data_bytes = json.dumps(body).encode("utf-8") if body is not None else None
    ssl_ctx = _forgejo_ssl_context(cfg["insecureTls"])
    last_err = ""
    unreachable_hosts: set = set()
    # Basic Auth runs bcrypt/PBKDF2 on the Forgejo host (1.5-2.5s on Raspberry Pi); PATs respond in <50ms
    min_auth_timeout = 3.5 if uses_basic_auth else 1.5
    per_try_timeout = max(timeout, min_auth_timeout) if not force else max(timeout, min_auth_timeout + 1.0)
    deadline = time.monotonic() + (per_try_timeout + 2.0 if not force else per_try_timeout + 3.0)

    for base in candidates:
        host_part = re.sub(r"^https?://", "", base).split("/", 1)[0].lower()
        if host_part in unreachable_hosts:
            continue
        remaining = deadline - time.monotonic()
        if remaining <= 0.15:
            break
        attempt_timeout = min(per_try_timeout, remaining)

        url = f"{base}/api/v1{api_path}"
        headers = {
            "Accept": "application/json",
            "User-Agent": "shield-antigravity-plugin",
        }
        if auth_hdr:
            headers["Authorization"] = auth_hdr
        if data_bytes is not None:
            headers["Content-Type"] = "application/json"

        req = urllib.request.Request(url, data=data_bytes, headers=headers, method=method)
        raw, exc = _urlopen_with_hard_timeout(req, timeout=attempt_timeout, ssl_ctx=ssl_ctx)
        if exc is None:
            _FORGEJO_BASE_CACHE = (now, base)
            _forgejo_mark_online()
            if not raw:
                return {}, base, None
            try:
                return json.loads(raw), base, None
            except Exception as parse_exc:
                return None, base, f"Invalid JSON from {base}{api_path}: {parse_exc}"

        if isinstance(exc, urllib.error.HTTPError):
            err_body = ""
            try:
                err_body = exc.read().decode("utf-8", errors="replace")[:160]
            except Exception:
                pass
            last_err = f"HTTP {exc.code} on {base}{api_path}: {err_body}"
            ctype = ""
            try:
                ctype = str(exc.headers.get("Content-Type", "")).lower() if exc.headers else ""
            except Exception:
                pass
            # If this base URL is already proven live, a 404 simply means this Forgejo version lacks this endpoint (e.g. /actions/workflows)
            already_verified_base = bool(_FORGEJO_BASE_CACHE[1] and base == _FORGEJO_BASE_CACHE[1])
            is_proxy_404 = (
                exc.code == 404
                and not already_verified_base
                and "json" not in ctype
                and not err_body.lstrip().startswith(("{", "["))
            )
            if is_proxy_404:
                continue
            # If Forgejo itself responded with 4xx (e.g. 401/403/404 JSON/405), the host IS reachable; don't hammer other hosts
            if exc.code in (400, 401, 403, 404, 405, 409, 422):
                _FORGEJO_BASE_CACHE = (now, base)
                _forgejo_mark_online()
                return None, base, last_err
        else:
            last_err = f"{base}: {exc}"
            # If the host itself timed out or failed DNS/route, skip trying the alternate scheme on that same host
            err_low = str(exc).lower()
            is_tls_or_port = any(k in err_low for k in ("ssl", "tls", "wrong version", "connection refused"))
            if not is_tls_or_port:
                unreachable_hosts.add(host_part)
            continue

    clean_err = _forgejo_mark_offline(cfg.get("hosts") or [], last_err or "Connection failed")
    return None, "", clean_err


def _parse_remote_url(raw: str) -> Optional[Tuple[str, str, str]]:
    """Parse git remote URL into (host, owner, repo)."""
    s = raw.strip()
    if not s:
        return None
    if s.endswith(".git"):
        s = s[:-4]
    s = s.rstrip("/")

    # ssh://git@host[:port]/owner/repo or https://host[:port]/owner/repo
    if "://" in s:
        parsed = urllib.parse.urlparse(s)
        host = parsed.netloc
        if "@" in host:
            host = host.split("@", 1)[1]
        path_parts = [p for p in parsed.path.strip("/").split("/") if p]
        if host and len(path_parts) >= 2:
            return host, path_parts[0], path_parts[1]
        return None

    # SCP-like syntax: git@host:owner/repo
    m = re.match(r"^(?:[^@]+@)?([^:]+):(.+)$", s)
    if m:
        host = m.group(1).strip()
        path_parts = [p for p in m.group(2).strip("/").split("/") if p]
        if host and len(path_parts) >= 2:
            return host, path_parts[0], path_parts[1]
    return None


def _host_matches(remote_host: str, configured_hosts: List[str]) -> bool:
    rh = remote_host.lower()
    rh_no_port = rh.split(":", 1)[0]
    for ch in configured_hosts:
        c = ch.lower()
        c_no_port = c.split(":", 1)[0]
        if rh == c or rh_no_port == c_no_port:
            return True
    return False


def _read_git_config_forge(git_cfg: Path) -> Optional[Dict[str, Any]]:
    cfg = _get_forgejo_config()
    forgejo_hosts = cfg.get("hosts") or []
    try:
        text = git_cfg.read_text(encoding="utf-8", errors="replace")
    except Exception:
        return None

    # Collect remotes, preferring origin, then forgejo, then any other
    remotes: List[Tuple[str, str]] = []
    current_remote = ""
    for line in text.splitlines():
        m_sec = re.match(r'^\s*\[remote\s+"([^"]+)"\]', line)
        if m_sec:
            current_remote = m_sec.group(1)
            continue
        if line.strip().startswith("["):
            current_remote = ""
            continue
        if current_remote:
            m_url = re.match(r"^\s*url\s*=\s*(\S+)", line)
            if m_url:
                remotes.append((current_remote, m_url.group(1).strip()))

    def _priority(item: Tuple[str, str]) -> int:
        name = item[0].lower()
        if name == "origin":
            return 0
        if name == "forgejo":
            return 1
        return 2

    remotes.sort(key=_priority)

    for _, raw_url in remotes:
        parsed = _parse_remote_url(raw_url)
        if not parsed:
            continue
        host, owner, repo = parsed
        if host.lower() == "github.com":
            web_url = f"https://github.com/{owner}/{repo}"
            return {
                "provider": "github",
                "host": "github.com",
                "owner": owner,
                "repo": repo,
                "webUrl": web_url,
                "actionsUrl": f"{web_url}/actions",
            }
        if forgejo_hosts and _host_matches(host, forgejo_hosts):
            # Prefer active base URL if known, otherwise scheme + local/matched host
            base_host = cfg.get("localHost") or host
            active_base = _FORGEJO_BASE_CACHE[1] or f"{cfg['scheme']}://{base_host}"
            web_url = f"{active_base}/{owner}/{repo}"
            return {
                "provider": "forgejo",
                "host": host,
                "owner": owner,
                "repo": repo,
                "webUrl": web_url,
                "actionsUrl": f"{web_url}/actions",
                "pullsUrl": f"{web_url}/pulls",
                "issuesUrl": f"{web_url}/issues",
            }
    return None


def _find_forge_info(project_path: str, project_name: str = "") -> Optional[Dict[str, Any]]:
    candidates: List[Path] = []
    if project_path:
        p = Path(project_path)
        if p.exists():
            candidates.append(p if p.is_dir() else p.parent)

    if not candidates and project_name and not project_name.startswith("plugin:"):
        volumes = Path("/Volumes")
        if volumes.is_dir():
            try:
                for vol in volumes.iterdir():
                    if not vol.is_dir() or vol.name.startswith("."):
                        continue
                    for sub in (vol / project_name, vol / "Projects" / project_name, vol / "Code" / project_name):
                        if sub.is_dir():
                            candidates.append(sub)
            except Exception:
                pass

    for start in candidates:
        cur = start
        for _ in range(6):
            git_cfg = cur / ".git" / "config"
            if git_cfg.is_file():
                info = _read_git_config_forge(git_cfg)
                if info:
                    return info
                break
            if cur.parent == cur:
                break
            cur = cur.parent
    return None


def _check_forgejo_actions(owner: str, repo: str, host: str = "") -> Tuple[str, bool]:
    """Return (actionsStatus, actionsRunning) for a Forgejo repo."""
    key = f"{owner}/{repo}"
    now = time.time()
    cached = _FORGEJO_ACTIONS_CACHE.get(key)
    if cached:
        ttl = FORGEJO_ACTIONS_RUNNING_TTL if cached[2] else FORGEJO_ACTIONS_IDLE_TTL
        if (now - cached[0]) < ttl:
            return cached[1], cached[2]

    status = "idle"
    running = False
    data, _, err = _forgejo_request(f"/repos/{owner}/{repo}/actions/tasks?limit=5", host_hint=host, timeout=1.5)
    if isinstance(data, dict):
        runs = data.get("workflow_runs") or []
        if isinstance(runs, list) and runs:
            for r in runs:
                st = str(r.get("status", "")).lower()
                if st in ("running", "queued", "waiting", "pending", "in_progress"):
                    status = "running"
                    running = True
                    break
            if not running:
                latest_st = str(runs[0].get("status", "")).lower()
                if latest_st in ("success", "completed"):
                    status = "success"
                elif latest_st in ("failure", "failed", "error", "cancelled", "timed_out"):
                    status = "failure"
    elif err:
        logger.debug("Forgejo actions check for %s: %s", key, err)

    _FORGEJO_ACTIONS_CACHE[key] = (now, status, running)
    return status, running


def _check_forgejo_counts(owner: str, repo: str, host: str = "") -> Tuple[int, int]:
    """Return (openPrs, openIssues) for a Forgejo repo using a single lightweight metadata call."""
    key = f"{owner}/{repo}"
    now = time.time()
    cached = _FORGEJO_COUNTS_CACHE.get(key)
    if cached and (now - cached[0]) < FORGEJO_COUNTS_TTL:
        return cached[1], cached[2]

    open_prs = 0
    open_issues = 0
    repo_data, _, _ = _forgejo_request(f"/repos/{owner}/{repo}", host_hint=host, timeout=1.5)
    if isinstance(repo_data, dict):
        open_prs = int(repo_data.get("open_pr_counter") or 0)
        open_issues = int(repo_data.get("open_issues_count") or 0)

    _FORGEJO_COUNTS_CACHE[key] = (now, open_prs, open_issues)
    return open_prs, open_issues


def _get_forgejo_notifications() -> Dict[str, Any]:
    global _FORGEJO_NOTIF_CACHE
    cfg = _get_forgejo_config()
    if not cfg["configured"]:
        return {
            "configured": False,
            "offline": False,
            "error": "",
            "retryInSeconds": 0,
            "webUrl": "",
            "unreadNotifications": 0,
            "notifications": [],
        }

    now = time.time()
    base_url = _FORGEJO_BASE_CACHE[1] or (f"{cfg['scheme']}://{cfg['localHost'] or cfg['hosts'][0]}")

    # If circuit breaker is open and still in cooldown, return immediately without polling
    if _FORGEJO_CIRCUIT["offline"] and now < float(_FORGEJO_CIRCUIT["retryAt"]):
        return {
            "configured": True,
            "offline": True,
            "error": str(_FORGEJO_CIRCUIT["lastError"] or "Unable to reach Forgejo host"),
            "retryInSeconds": max(1, int(round(float(_FORGEJO_CIRCUIT["retryAt"]) - now))),
            "webUrl": base_url,
            "unreadNotifications": 0,
            "notifications": [],
        }

    # If online and notification cache is fresh, return cached notifications
    if not _FORGEJO_CIRCUIT["offline"] and (now - _FORGEJO_NOTIF_CACHE[0]) < FORGEJO_NOTIFS_TTL:
        return {
            "configured": True,
            "offline": False,
            "error": "",
            "retryInSeconds": 0,
            "webUrl": base_url,
            "unreadNotifications": _FORGEJO_NOTIF_CACHE[1],
            "notifications": _FORGEJO_NOTIF_CACHE[2],
        }

    items: List[Dict[str, Any]] = []
    data, active_base, err = _forgejo_request("/notifications?status-types=unread&limit=15", timeout=1.2)
    if active_base:
        base_url = active_base

    if _FORGEJO_CIRCUIT["offline"]:
        return {
            "configured": True,
            "offline": True,
            "error": str(_FORGEJO_CIRCUIT["lastError"] or err or "Unable to reach Forgejo host"),
            "retryInSeconds": max(1, int(round(float(_FORGEJO_CIRCUIT["retryAt"]) - time.time()))),
            "webUrl": base_url,
            "unreadNotifications": 0,
            "notifications": [],
        }

    if isinstance(data, list):
        for n in data[:10]:
            subj = n.get("subject") or {}
            repo_obj = n.get("repository") or {}
            items.append({
                "id": n.get("id"),
                "title": str(subj.get("title", "")),
                "type": str(subj.get("type", "")),
                "url": str(subj.get("html_url") or repo_obj.get("html_url") or base_url),
                "repo": str(repo_obj.get("full_name", "")),
                "updatedAt": str(n.get("updated_at", "")),
            })
        count = len(data)
    else:
        count = 0

    _FORGEJO_NOTIF_CACHE = (now, count, items)
    return {
        "configured": True,
        "offline": False,
        "error": "",
        "retryInSeconds": 0,
        "webUrl": base_url,
        "unreadNotifications": count,
        "notifications": items,
    }


def _parse_local_dispatch_workflows(project_path: str) -> Dict[str, Dict[str, Any]]:
    """Lightweight pure-Python parser for local .forgejo/workflows and .github/workflows YAML files
    to detect workflow_dispatch triggers and their inputs.
    """
    found: Dict[str, Dict[str, Any]] = {}
    if not project_path:
        return found
    base = Path(project_path)
    if not base.is_dir():
        return found

    for rel in (".forgejo/workflows", ".github/workflows"):
        wf_dir = base / rel
        if not wf_dir.is_dir():
            continue
        for wf_file in sorted(wf_dir.iterdir()):
            if wf_file.suffix.lower() not in (".yml", ".yaml") or not wf_file.is_file():
                continue
            try:
                text = wf_file.read_text(encoding="utf-8", errors="replace")
            except Exception:
                continue
            if "workflow_dispatch" not in text:
                continue

            wf_name = wf_file.stem
            m_name = re.search(r'^\s*name:\s*["\']?([^"\'\n#]+)["\']?', text, re.MULTILINE)
            if m_name:
                wf_name = m_name.group(1).strip()

            # Extract inputs block under workflow_dispatch:
            inputs: List[Dict[str, Any]] = []
            lines = text.splitlines()
            in_wd = False
            wd_indent = -1
            in_inputs = False
            inputs_indent = -1
            cur_input: Optional[Dict[str, Any]] = None
            cur_input_indent = -1
            in_options = False

            for ln in lines:
                stripped = ln.strip()
                if not stripped or stripped.startswith("#"):
                    continue
                indent = len(ln) - len(ln.lstrip(" "))

                if not in_wd:
                    if re.match(r"^workflow_dispatch\s*:", stripped):
                        in_wd = True
                        wd_indent = indent
                    continue

                if indent <= wd_indent:
                    break

                if not in_inputs:
                    if re.match(r"^inputs\s*:", stripped):
                        in_inputs = True
                        inputs_indent = indent
                    continue

                if indent <= inputs_indent:
                    break

                if cur_input is None or indent <= cur_input_indent:
                    m_key = re.match(r"^([A-Za-z0-9_-]+)\s*:", stripped)
                    if m_key:
                        cur_input = {
                            "name": m_key.group(1),
                            "description": "",
                            "default": "",
                            "required": False,
                            "type": "string",
                            "options": [],
                        }
                        cur_input_indent = indent
                        in_options = False
                        inputs.append(cur_input)
                    continue

                if cur_input is not None:
                    if in_options and stripped.startswith("- "):
                        val = _strip_quotes(stripped[2:].strip())
                        if val:
                            cur_input["options"].append(val)
                        continue
                    in_options = False
                    m_prop = re.match(r"^(description|default|required|type|options)\s*:\s*(.*)$", stripped)
                    if m_prop:
                        pkey, pval = m_prop.group(1), _strip_quotes(m_prop.group(2).strip())
                        if pkey == "required":
                            cur_input["required"] = pval.lower() in ("true", "yes", "1")
                        elif pkey == "options":
                            in_options = True
                            if pval.startswith("[") and pval.endswith("]"):
                                cur_input["options"] = [
                                    _strip_quotes(x.strip()) for x in pval[1:-1].split(",") if x.strip()
                                ]
                                in_options = False
                        else:
                            cur_input[pkey] = pval

            found[wf_file.name] = {
                "id": wf_file.name,
                "filename": wf_file.name,
                "name": wf_name,
                "inputs": inputs,
            }
    return found


def get_forgejo_repo_details(
    owner: str,
    repo: str,
    host: str = "",
    project_path: str = "",
) -> Dict[str, Any]:
    """Fetch detailed Forgejo Actions runs, dispatchable workflows, open PRs, and open issues for the drawer."""
    if not owner or not repo:
        return {"ok": False, "error": "owner and repo are required", "runs": [], "pulls": [], "issues": [], "workflows": [], "branches": [], "defaultBranch": "main"}

    runs_out: List[Dict[str, Any]] = []
    pulls_out: List[Dict[str, Any]] = []
    issues_out: List[Dict[str, Any]] = []
    workflows_out: List[Dict[str, Any]] = []
    branches_out: List[str] = []
    default_branch = "main"
    errors: List[str] = []
    base_url = ""

    runs_data, base_runs, err_runs = _forgejo_request(
        f"/repos/{owner}/{repo}/actions/tasks?limit=10", host_hint=host, timeout=3.5
    )
    if base_runs:
        base_url = base_runs
    if isinstance(runs_data, dict):
        for r in (runs_data.get("workflow_runs") or [])[:10]:
            runs_out.append({
                "id": r.get("id"),
                "runNumber": r.get("run_number"),
                "name": str(r.get("name") or r.get("display_title") or "Workflow"),
                "status": str(r.get("status") or "unknown").lower(),
                "branch": str(r.get("head_branch") or ""),
                "url": str(r.get("url") or (f"{base_url}/{owner}/{repo}/actions" if base_url else "")),
                "updatedAt": str(r.get("updated_at") or r.get("created_at") or ""),
            })
    elif err_runs and "404" not in err_runs:
        errors.append(err_runs)

    # Fetch repo metadata (default branch), branches, and dispatchable workflows
    repo_meta, base_meta, _ = _forgejo_request(f"/repos/{owner}/{repo}", host_hint=host, timeout=3.0)
    if base_meta:
        base_url = base_meta
    if isinstance(repo_meta, dict) and repo_meta.get("default_branch"):
        default_branch = str(repo_meta["default_branch"])

    br_data, _, _ = _forgejo_request(f"/repos/{owner}/{repo}/branches?limit=20", host_hint=host, timeout=3.0)
    if isinstance(br_data, list):
        for br in br_data:
            bname = str(br.get("name") or "").strip()
            if bname and bname not in branches_out:
                branches_out.append(bname)
    if default_branch not in branches_out:
        branches_out.insert(0, default_branch)

    local_wfs = _parse_local_dispatch_workflows(project_path)
    seen_wf_files: set = set()
    wf_api, _, _ = _forgejo_request(f"/repos/{owner}/{repo}/actions/workflows", host_hint=host, timeout=3.0)
    if isinstance(wf_api, dict) and isinstance(wf_api.get("workflows"), list):
        for wf in wf_api["workflows"]:
            path_str = str(wf.get("path") or wf.get("id") or "")
            fname = Path(path_str).name if path_str else str(wf.get("id") or "")
            if not fname:
                continue
            seen_wf_files.add(fname)
            local_match = local_wfs.get(fname)
            workflows_out.append({
                "id": fname,
                "filename": fname,
                "name": str(wf.get("name") or (local_match["name"] if local_match else fname)),
                "defaultBranch": default_branch,
                "inputs": local_match["inputs"] if local_match else [],
            })
    for fname, lw in local_wfs.items():
        if fname not in seen_wf_files:
            workflows_out.append({**lw, "defaultBranch": default_branch})

    pulls_data, base_pr, err_prs = _forgejo_request(
        f"/repos/{owner}/{repo}/pulls?state=open&limit=15", host_hint=host, timeout=3.5
    )
    if base_pr:
        base_url = base_pr
    if isinstance(pulls_data, list):
        for pr in pulls_data[:15]:
            pulls_out.append({
                "number": pr.get("number"),
                "title": str(pr.get("title") or ""),
                "user": str((pr.get("user") or {}).get("login") or ""),
                "head": str((pr.get("head") or {}).get("ref") or ""),
                "base": str((pr.get("base") or {}).get("ref") or ""),
                "mergeable": bool(pr.get("mergeable", True)),
                "url": str(pr.get("html_url") or (f"{base_url}/{owner}/{repo}/pulls/{pr.get('number')}" if base_url else "")),
            })
    elif err_prs:
        errors.append(err_prs)

    issues_data, base_iss, err_iss = _forgejo_request(
        f"/repos/{owner}/{repo}/issues?state=open&type=issues&limit=15", host_hint=host, timeout=3.5
    )
    if base_iss:
        base_url = base_iss
    if isinstance(issues_data, list):
        for iss in issues_data[:15]:
            labels = [str(lb.get("name", "")) for lb in (iss.get("labels") or []) if isinstance(lb, dict) and lb.get("name")]
            issues_out.append({
                "number": iss.get("number"),
                "title": str(iss.get("title") or ""),
                "user": str((iss.get("user") or {}).get("login") or ""),
                "labels": labels[:4],
                "url": str(iss.get("html_url") or (f"{base_url}/{owner}/{repo}/issues/{iss.get('number')}" if base_url else "")),
            })
    elif err_iss:
        errors.append(err_iss)

    dedup_errors: List[str] = []
    for e in errors:
        if e and e not in dedup_errors:
            dedup_errors.append(e)

    return {
        "ok": len(dedup_errors) == 0,
        "owner": owner,
        "repo": repo,
        "webUrl": f"{base_url}/{owner}/{repo}" if base_url else "",
        "defaultBranch": default_branch,
        "branches": branches_out,
        "workflows": workflows_out,
        "runs": runs_out,
        "pulls": pulls_out,
        "issues": issues_out,
        "error": "; ".join(dedup_errors) if dedup_errors else "",
    }


def trigger_forgejo_workflow(
    owner: str,
    repo: str,
    workflow: str,
    ref: str,
    inputs: Optional[Dict[str, Any]] = None,
    host: str = "",
) -> Dict[str, Any]:
    if not owner or not repo or not workflow or not ref:
        return {"ok": False, "statusMsg": "owner, repo, workflow, and ref are required"}
    payload: Dict[str, Any] = {"ref": ref}
    if inputs and isinstance(inputs, dict):
        clean_inputs = {str(k): str(v) for k, v in inputs.items() if k}
        if clean_inputs:
            payload["inputs"] = clean_inputs
    wf_enc = urllib.parse.quote(workflow, safe="")
    _, _, err = _forgejo_request(
        f"/repos/{owner}/{repo}/actions/workflows/{wf_enc}/dispatches",
        method="POST",
        body=payload,
        host_hint=host,
        timeout=5.0,
        force=True,
    )
    if err:
        return {"ok": False, "statusMsg": f"Workflow dispatch failed: {err}"}
    _FORGEJO_ACTIONS_CACHE.pop(f"{owner}/{repo}", None)
    return {"ok": True, "statusMsg": f"Triggered {workflow} on {ref}"}


def perform_forgejo_action(
    op: str,
    owner: str = "",
    repo: str = "",
    index: int = 0,
    host: str = "",
    merge_style: str = "merge",
) -> Dict[str, Any]:
    global _FORGEJO_NOTIF_CACHE
    if op == "retry_connection":
        _FORGEJO_CIRCUIT["retryAt"] = 0.0
        _, active_base, err = _forgejo_request("/version", timeout=2.0, force=True)
        if err:
            return {"ok": False, "statusMsg": err}
        _FORGEJO_NOTIF_CACHE = (0.0, 0, [])
        return {"ok": True, "statusMsg": f"Connected to Forgejo ({active_base})"}

    if op == "merge_pr":
        if not owner or not repo or not index:
            return {"ok": False, "statusMsg": "owner, repo, and PR number are required"}
        _, _, err = _forgejo_request(
            f"/repos/{owner}/{repo}/pulls/{index}/merge",
            method="POST",
            body={"Do": merge_style},
            host_hint=host,
            timeout=4.0,
            force=True,
        )
        if err:
            return {"ok": False, "statusMsg": f"Merge failed: {err}"}
        _FORGEJO_COUNTS_CACHE.pop(f"{owner}/{repo}", None)
        return {"ok": True, "statusMsg": f"Merged PR #{index} in {owner}/{repo}"}

    if op == "mark_notifications_read":
        _, _, err = _forgejo_request("/notifications", method="PUT", body={}, host_hint=host, timeout=3.0, force=True)
        if err:
            return {"ok": False, "statusMsg": f"Failed to mark read: {err}"}
        _FORGEJO_NOTIF_CACHE = (0.0, 0, [])
        return {"ok": True, "statusMsg": "Marked Forgejo notifications as read"}

    return {"ok": False, "statusMsg": f"Unknown Forgejo action: {op}"}


_GH_TOKEN_LOADED = False
_GH_TOKEN = ""
_GH_ACTIONS_CACHE: Dict[str, Tuple[float, bool]] = {}

GITHUB_STATUS_URL = "https://www.githubstatus.com/api/v2/summary.json"
GITHUB_STATUS_POLL_SECONDS = 600.0  # 10 minutes
GITHUB_RELEVANT_COMPONENTS = {
    "api requests": "API Requests",
    "actions": "Actions",
    "git operations": "Git Operations",
}
_GH_STATUS_LOCK = threading.Lock()
_GH_STATUS_STATE: Dict[str, Any] = {
    "checkedAt": 0.0,
    "ok": True,
    "indicator": "none",
    "affectedServices": [],
    "incidents": [],
    "error": "",
    "statusUrl": "https://www.githubstatus.com",
}


def _format_gh_component_status(raw_status: str) -> str:
    return raw_status.strip().replace("_", " ") or "unknown"


def _poll_github_status_once() -> Dict[str, Any]:
    """Fetch GitHub Status summary and check components that affect S.H.I.E.L.D."""
    now = time.time()
    req = urllib.request.Request(
        GITHUB_STATUS_URL,
        headers={
            "Accept": "application/json",
            "User-Agent": "shield-antigravity-plugin",
        },
    )
    raw, exc = _urlopen_with_hard_timeout(req, timeout=2.5, ssl_ctx=None)
    if exc is not None or not raw:
        logger.debug("GitHub status check failed: %s", exc or "empty response")
        with _GH_STATUS_LOCK:
            _GH_STATUS_STATE["checkedAt"] = now
            return dict(_GH_STATUS_STATE)

    try:
        data = json.loads(raw)
    except Exception as parse_exc:
        logger.debug("GitHub status JSON parse failed: %s", parse_exc)
        with _GH_STATUS_LOCK:
            _GH_STATUS_STATE["checkedAt"] = now
            return dict(_GH_STATUS_STATE)

    status_url = str((data.get("page") or {}).get("url") or "https://www.githubstatus.com")
    indicator = str((data.get("status") or {}).get("indicator") or "none").lower()

    affected: List[Dict[str, str]] = []
    for comp in data.get("components") or []:
        if not isinstance(comp, dict):
            continue
        name = str(comp.get("name") or "").strip()
        st = str(comp.get("status") or "operational").strip().lower()
        if name.lower() in GITHUB_RELEVANT_COMPONENTS and st != "operational":
            affected.append({
                "name": GITHUB_RELEVANT_COMPONENTS[name.lower()],
                "status": st,
            })

    relevant_incidents: List[Dict[str, str]] = []
    for inc in data.get("incidents") or []:
        if not isinstance(inc, dict):
            continue
        inc_comps = [
            str(c.get("name") or "").strip().lower()
            for c in (inc.get("components") or [])
            if isinstance(c, dict)
        ]
        if any(c in GITHUB_RELEVANT_COMPONENTS for c in inc_comps) or affected:
            relevant_incidents.append({
                "name": str(inc.get("name") or "").strip(),
                "impact": str(inc.get("impact") or "").strip(),
                "status": str(inc.get("status") or "").strip(),
                "url": str(inc.get("shortlink") or status_url),
            })

    err_msg = ""
    if affected:
        svc_summary = ", ".join(
            f"{c['name']} ({_format_gh_component_status(c['status'])})" for c in affected
        )
        inc_part = ""
        if relevant_incidents and relevant_incidents[0].get("name"):
            inc_part = f" | Incident: {relevant_incidents[0]['name']}"
        err_msg = f"GitHub outage may affect S.H.I.E.L.D. — affected service(s): {svc_summary}{inc_part} ({status_url})"

    with _GH_STATUS_LOCK:
        prev_err = _GH_STATUS_STATE.get("error", "")
        _GH_STATUS_STATE.update({
            "checkedAt": now,
            "ok": len(affected) == 0,
            "indicator": indicator,
            "affectedServices": affected,
            "incidents": relevant_incidents[:5],
            "error": err_msg,
            "statusUrl": status_url,
        })
        snapshot = dict(_GH_STATUS_STATE)

    if err_msg and err_msg != prev_err:
        logger.error(err_msg)
    elif not err_msg and prev_err:
        logger.info("GitHub Status recovered: Git Operations, API Requests, and Actions are operational")

    return snapshot


def _get_github_status() -> Dict[str, Any]:
    """Return cached GitHub Status; trigger an async refresh if older than 10 minutes."""
    now = time.time()
    with _GH_STATUS_LOCK:
        snapshot = dict(_GH_STATUS_STATE)
        stale = (now - float(snapshot.get("checkedAt", 0.0))) >= GITHUB_STATUS_POLL_SECONDS
        if stale:
            # Bump checkedAt optimistically so concurrent polls don't spawn duplicate threads
            _GH_STATUS_STATE["checkedAt"] = now
    if stale:
        threading.Thread(target=_poll_github_status_once, daemon=True).start()
    return snapshot


def _start_github_status_poller() -> None:
    """Background daemon that polls GitHub Status every 10 minutes."""
    def _loop() -> None:
        while True:
            try:
                _poll_github_status_once()
            except Exception as exc:
                logger.debug("GitHub status poller error: %s", exc)
            time.sleep(GITHUB_STATUS_POLL_SECONDS)

    threading.Thread(target=_loop, name="github-status-poller", daemon=True).start()


def _get_gh_token() -> str:
    global _GH_TOKEN_LOADED, _GH_TOKEN
    if _GH_TOKEN_LOADED:
        return _GH_TOKEN
    _GH_TOKEN_LOADED = True
    tok = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN") or ""
    if not tok:
        try:
            out = subprocess.check_output(["gh", "auth", "token"], stderr=subprocess.DEVNULL, timeout=2)
            tok = out.decode("utf-8", errors="replace").strip()
        except Exception:
            tok = ""
    _GH_TOKEN = tok
    return _GH_TOKEN


def _check_github_actions_running(github_url: str) -> bool:
    if not github_url or "github.com/" not in github_url:
        return False
    slug = github_url.split("github.com/", 1)[1].strip("/")
    parts = slug.split("/")
    if len(parts) < 2:
        return False
    repo = f"{parts[0]}/{parts[1]}"
    now = time.time()
    cached = _GH_ACTIONS_CACHE.get(repo)
    if cached and (now - cached[0]) < 30.0:
        return cached[1]

    running = False
    try:
        req = urllib.request.Request(
            f"https://api.github.com/repos/{repo}/actions/runs?per_page=5",
            headers={
                "Accept": "application/vnd.github+json",
                "User-Agent": "shield-antigravity-plugin",
            },
        )
        tok = _get_gh_token()
        if tok:
            req.add_header("Authorization", f"Bearer {tok}")
        raw, exc = _urlopen_with_hard_timeout(req, timeout=2.0, ssl_ctx=None)
        if exc is None and raw:
            data = json.loads(raw)
            for run in data.get("workflow_runs") or []:
                if run.get("status") in ("in_progress", "queued", "waiting", "pending"):
                    running = True
                    break
        elif exc is not None:
            logger.debug("GitHub Actions check failed for %s: %s", repo, exc)
    except Exception as exc:
        logger.debug("GitHub Actions check failed for %s: %s", repo, exc)

    _GH_ACTIONS_CACHE[repo] = (now, running)
    return running


def _parse_iso_ts(ts: Optional[str]) -> Optional[float]:
    if not ts:
        return None
    try:
        dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
        return dt.timestamp()
    except Exception:
        return None


def _read_tail_lines(path: Path, max_bytes: int = 131072) -> Tuple[Optional[str], List[str]]:
    """Read the first line (for initial user prompt) and the tail lines (for live state)."""
    first_line = None
    tail_lines: List[str] = []
    try:
        size = path.stat().st_size
        with path.open("rb") as f:
            first_raw = f.readline()
            if first_raw:
                first_line = first_raw.decode("utf-8", errors="replace").strip()
            if size > max_bytes:
                f.seek(max(0, size - max_bytes))
                f.readline()  # discard partial line
            rest = f.read().decode("utf-8", errors="replace")
            for ln in rest.splitlines():
                ln = ln.strip()
                if ln:
                    tail_lines.append(ln)
    except Exception:
        pass
    return first_line, tail_lines


def _parse_workspace_uris(raw: str) -> str:
    """Extract the first local filesystem path from conversation_summaries.workspace_uris."""
    if not raw:
        return ""
    uris: List[str] = []
    s = raw.strip()
    if s.startswith("["):
        try:
            parsed = json.loads(s)
            if isinstance(parsed, list):
                uris = [str(u) for u in parsed if isinstance(u, str) and u.strip()]
        except Exception:
            pass
    elif s:
        uris = [s]

    for uri in uris:
        u = uri.strip()
        if u.startswith("file://"):
            p = urllib.parse.unquote(urllib.parse.urlparse(u).path)
            if p:
                return p
        elif u.startswith("/"):
            return u
    return ""


def _load_conversation_metadata() -> Tuple[Dict[str, str], Dict[str, str], Dict[str, Tuple[str, bool]], Dict[str, Tuple[str, str]]]:
    """Load conversation titles, workspace paths, live run status, and parent/agent info from Antigravity's local summaries DB and annotations."""
    names: Dict[str, str] = {}
    workspaces: Dict[str, str] = {}
    run_states: Dict[str, Tuple[str, bool]] = {}
    parent_info: Dict[str, Tuple[str, str]] = {}
    db_path = APP_DATA_DIR / "conversation_summaries.db"
    if db_path.is_file():
        conn = None
        try:
            conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True, timeout=1.0)
            cur = conn.execute(
                "SELECT conversation_id, title, workspace_uris, status, not_fully_idle, parent_conversation_id, agent_name FROM conversation_summaries"
            )
            for cid, title, ws_uris, db_status, not_fully_idle, parent_cid, agent_name in cur.fetchall():
                if not cid:
                    continue
                cid_str = str(cid)
                if title:
                    names[cid_str] = str(title).strip()
                if ws_uris:
                    ws_path = _parse_workspace_uris(str(ws_uris))
                    if ws_path:
                        workspaces[cid_str] = ws_path
                if db_status:
                    run_states[cid_str] = (str(db_status).strip(), bool(not_fully_idle))
                if parent_cid or agent_name:
                    parent_info[cid_str] = (str(parent_cid or "").strip(), str(agent_name or "").strip())
        except Exception as exc:
            logger.debug("Could not read conversation_summaries.db: %s", exc)
        finally:
            if conn is not None:
                try:
                    conn.close()
                except Exception:
                    pass

    ann_dir = APP_DATA_DIR / "annotations"
    if ann_dir.is_dir():
        try:
            for pb in ann_dir.glob("*.pbtxt"):
                try:
                    text = pb.read_text(encoding="utf-8", errors="replace")
                    m = re.search(r'\btitle:\s*"((?:\\.|[^"\\])*)"', text)
                    if m:
                        raw_title = m.group(1)
                        try:
                            parsed = json.loads(f'"{raw_title}"')
                        except Exception:
                            parsed = raw_title
                        parsed = parsed.strip()
                        if parsed:
                            names[pb.stem] = parsed
                except Exception:
                    pass
        except Exception as exc:
            logger.debug("Could not read annotations dir: %s", exc)
    return names, workspaces, run_states, parent_info


def _load_conversation_names() -> Dict[str, str]:
    names, _, _, _ = _load_conversation_metadata()
    return names


_PRICING_TABLE_CACHE: Optional[Dict[str, Any]] = None


def _load_pricing_table() -> Dict[str, Any]:
    global _PRICING_TABLE_CACHE
    if _PRICING_TABLE_CACHE is not None:
        return _PRICING_TABLE_CACHE
    pricing_path = PLUGIN_ROOT / "config" / "pricing.json"
    if pricing_path.is_file():
        try:
            data = json.loads(pricing_path.read_text(encoding="utf-8", errors="replace"))
            if isinstance(data, dict) and isinstance(data.get("models"), dict):
                _PRICING_TABLE_CACHE = data["models"]
                return _PRICING_TABLE_CACHE
        except Exception as exc:
            logger.debug("Could not load config/pricing.json: %s", exc)
    _PRICING_TABLE_CACHE = {}
    return _PRICING_TABLE_CACHE


def _match_gemini_pricing(model_id: str) -> Optional[Dict[str, Any]]:
    """Match an Antigravity Gemini model ID to a Google AI Studio pricing entry.
    Returns None for non-Gemini or unrecognized models (UI displays N/A).
    """
    m = (model_id or "").strip().lower()
    if m.startswith("models/"):
        m = m[len("models/"):]
    if not m:
        return None
    models = _load_pricing_table()
    if m in models:
        return models[m]

    # First-party Antigravity / Gemini 4+ element & orchestrator models
    if "carbon" in m:
        return models.get("gemini-4-carbon")
    if "neon" in m:
        return models.get("gemini-4-neon")
    if "argon" in m:
        return models.get("gemini-4-argon")
    if "helium" in m:
        return models.get("gemini-helium")
    if "hydrogen" in m:
        return models.get("gemini-4-hydrogen")
    if "orchestrator" in m:
        return models.get("gemini-pro-orchestrator") or models.get("gemini-4-pro")

    if "gemini" not in m:
        return None

    if "gemini-4" in m:
        if "flash" in m or "lite" in m:
            return models.get("gemini-4-flash")
        return models.get("gemini-4-pro")
    if "gemini-3.8" in m or "3.8-flash" in m:
        return models.get("gemini-3.8-flash")
    if "gemini-3.7" in m or "3.7-flash" in m:
        return models.get("gemini-3.7-flash")
    if "gemini-3.6" in m or "3.6-flash" in m:
        return models.get("gemini-3.6-flash")
    if "gemini-3.5-flash-lite" in m or "3.5-flash-lite" in m:
        return models.get("gemini-3.5-flash-lite")
    if "gemini-3.1-flash-lite" in m or "3.1-flash-lite" in m:
        return models.get("gemini-3.1-flash-lite")
    if "gemini-3.1-pro" in m or "3.1-pro" in m:
        return models.get("gemini-3.1-pro")
    if "gemini-3" in m:
        return models.get("gemini-3-flash") if "flash" in m else models.get("gemini-3-pro")
    if "gemini-2.5-flash-lite" in m or "2.5-flash-lite" in m:
        return models.get("gemini-2.5-flash-lite")
    if "gemini-2.5-flash" in m:
        return models.get("gemini-2.5-flash")
    if "gemini-2.5-pro" in m:
        return models.get("gemini-2.5-pro")
    if "gemini-2.0-flash-lite" in m:
        return models.get("gemini-2.0-flash-lite")
    if "gemini-2.0-flash" in m:
        return models.get("gemini-2.0-flash")
    return None


def _parse_iso_epoch(raw: Any, fallback: float = 0.0) -> float:
    if not raw:
        return fallback
    try:
        s = str(raw).strip()
        if s.endswith("Z"):
            s = s[:-1] + "+00:00"
        return datetime.fromisoformat(s).timestamp()
    except Exception:
        return fallback


def _compute_conversation_cost(
    usage_entries: List[Tuple[Any, ...]],
    now: Optional[float] = None,
) -> Dict[str, Any]:
    """Compute per-entry estimated cost in USD (all-time + rolling 24h) using Google AI Studio Gemini rates."""
    if not usage_entries:
        return {
            "totalUsd": 0.0,
            "inputUsd": 0.0,
            "outputUsd": 0.0,
            "cachedUsd": 0.0,
            "cacheSavingsUsd": 0.0,
            "last24hUsd": 0.0,
            "last24hInputUsd": 0.0,
            "last24hOutputUsd": 0.0,
            "last24hCachedUsd": 0.0,
            "last24hCacheSavingsUsd": 0.0,
            "pricingMatched": False,
            "rateLabel": "",
        }

    in_usd = 0.0
    out_usd = 0.0
    cache_usd = 0.0
    savings_usd = 0.0
    in_24 = 0.0
    out_24 = 0.0
    cache_24 = 0.0
    savings_24 = 0.0
    cutoff = (now if now is not None else time.time()) - 86400.0
    matched_any = False
    unmatched_any = False
    rate_label = ""

    for item in usage_entries:
        if len(item) == 5:
            ts, model_id, in_tok, out_tok, cache_tok = item
        else:
            model_id, in_tok, out_tok, cache_tok = item
            ts = 0.0
        rate = _match_gemini_pricing(model_id)
        if not rate:
            unmatched_any = True
            continue
        matched_any = True
        if rate.get("label"):
            rate_label = str(rate["label"])

        prompt_total = in_tok + cache_tok
        threshold = int(rate.get("long_context_threshold") or 0)
        use_long = threshold > 0 and prompt_total > threshold

        in_rate = float(rate["long_input_per_1m"] if use_long and "long_input_per_1m" in rate else rate["input_per_1m"])
        out_rate = float(rate["long_output_per_1m"] if use_long and "long_output_per_1m" in rate else rate["output_per_1m"])
        c_rate = float(rate["long_cached_per_1m"] if use_long and "long_cached_per_1m" in rate else rate.get("cached_per_1m", in_rate * 0.25))

        e_in = (in_tok / 1_000_000.0) * in_rate
        e_out = (out_tok / 1_000_000.0) * out_rate
        e_cache = (cache_tok / 1_000_000.0) * c_rate
        e_save = (cache_tok / 1_000_000.0) * (in_rate - c_rate) if (cache_tok > 0 and in_rate > c_rate) else 0.0

        in_usd += e_in
        out_usd += e_out
        cache_usd += e_cache
        savings_usd += e_save
        if float(ts) >= cutoff:
            in_24 += e_in
            out_24 += e_out
            cache_24 += e_cache
            savings_24 += e_save

    pricing_matched = matched_any and not unmatched_any
    total_usd = in_usd + out_usd + cache_usd
    total_24 = in_24 + out_24 + cache_24
    return {
        "totalUsd": round(total_usd, 6),
        "inputUsd": round(in_usd, 6),
        "outputUsd": round(out_usd, 6),
        "cachedUsd": round(cache_usd, 6),
        "cacheSavingsUsd": round(savings_usd, 6),
        "last24hUsd": round(total_24, 6),
        "last24hInputUsd": round(in_24, 6),
        "last24hOutputUsd": round(out_24, 6),
        "last24hCachedUsd": round(cache_24, 6),
        "last24hCacheSavingsUsd": round(savings_24, 6),
        "pricingMatched": pricing_matched,
        "rateLabel": rate_label,
    }


_TRANSCRIPT_META_CACHE: Dict[str, Tuple[float, int, Dict[str, Any]]] = {}


def _scan_transcript_full_meta(
    conv_id: str,
    transcript: Path,
    mtime: float,
    size: int,
) -> Dict[str, Any]:
    """Full-transcript extraction of skills, agents, subagents, swarm state, and per-entry token/model usage.
    Cached by (mtime, size) so unchanged transcripts cost ~0ms on subsequent polls.
    """
    cached = _TRANSCRIPT_META_CACHE.get(conv_id)
    if cached and cached[0] == mtime and cached[1] == size:
        return cached[2]

    skills: List[str] = []
    custom_agents: List[str] = []
    subagents: List[Dict[str, str]] = []
    seen_sub_keys: set = set()
    is_swarm = False
    is_workflow = False
    swarm_workers: set = set()
    lead_model = ""
    total_in = 0
    total_out = 0
    total_cached = 0
    usage_entries: List[Tuple[float, str, int, int, int]] = []

    try:
        with transcript.open("r", encoding="utf-8", errors="replace") as f:
            for raw_ln in f:
                ln = raw_ln.strip()
                if not ln:
                    continue
                try:
                    entry = json.loads(ln)
                except Exception:
                    continue

                etype = str(entry.get("type", ""))
                em = str(entry.get("model") or "").strip()
                if em:
                    lead_model = em

                in_tok = entry.get("input_tokens") if isinstance(entry.get("input_tokens"), int) else 0
                out_tok = entry.get("output_tokens") if isinstance(entry.get("output_tokens"), int) else 0
                cache_tok = entry.get("cache_read_tokens") if isinstance(entry.get("cache_read_tokens"), int) else 0
                if in_tok or out_tok or cache_tok:
                    total_in += in_tok
                    total_out += out_tok
                    total_cached += cache_tok
                    entry_ts = _parse_iso_epoch(entry.get("created_at"), mtime)
                    usage_entries.append((entry_ts, em or lead_model, in_tok, out_tok, cache_tok))

                if etype == "USER_INPUT":
                    clean_req = _clean_user_prompt(str(entry.get("content", "")))
                    if re.match(r"^/swarm(?:\s|$)", clean_req):
                        is_swarm = True

                tool_calls = entry.get("tool_calls")
                if not isinstance(tool_calls, list):
                    continue
                for tc in tool_calls:
                    if not isinstance(tc, dict):
                        continue
                    tname = str(tc.get("name", ""))
                    args = tc.get("args") if isinstance(tc.get("args"), dict) else {}

                    if tname == "swarm":
                        is_swarm = True
                        if _strip_quotes(args.get("action", "")).lower() == "add":
                            wname = _strip_quotes(args.get("name", "")).strip() or f"worker-{len(swarm_workers) + 1}"
                            raw_tasks = args.get("tasks")
                            raw_n = args.get("n")
                            if isinstance(raw_tasks, list) and raw_tasks:
                                for idx in range(len(raw_tasks)):
                                    swarm_workers.add(f"{wname}-{idx + 1}")
                            elif isinstance(raw_n, int) and raw_n > 1:
                                for idx in range(raw_n):
                                    swarm_workers.add(f"{wname}-{idx + 1}")
                            else:
                                swarm_workers.add(wname)
                    elif tname in ("read_file", "view_file"):
                        p = _strip_quotes(args.get("Path") or args.get("AbsolutePath") or "")
                        if p:
                            p_norm = p.replace("\\", "/")
                            if p_norm.endswith("/SKILL.md"):
                                parts = [seg for seg in p_norm.split("/") if seg]
                                if len(parts) >= 2:
                                    slug = parts[-2]
                                    if slug and slug not in skills:
                                        skills.append(slug)
                            else:
                                m_ag = re.search(r"(?:^|/)(?:\.agent/)?agents/([^/]+)\.md$", p_norm)
                                if m_ag:
                                    aname = m_ag.group(1).strip()
                                    if aname and aname not in custom_agents:
                                        custom_agents.append(aname)
                    elif tname == "run_workflow":
                        is_workflow = True
                    elif tname == "define_subagent":
                        aname = _strip_quotes(args.get("Name", "")).strip()
                        if aname and aname not in custom_agents:
                            custom_agents.append(aname)
                    elif tname == "invoke_subagent":
                        st = _strip_quotes(args.get("TypeName", "")).strip() or "subagent"
                        sr = _strip_quotes(args.get("Role", "")).strip() or st
                        sm = _strip_quotes(args.get("Model", "")).strip()
                        key = (st.lower(), sr.lower())
                        if key not in seen_sub_keys:
                            seen_sub_keys.add(key)
                            item: Dict[str, str] = {"type": st, "role": sr}
                            if sm and sm != "inherit":
                                item["model"] = sm
                            subagents.append(item)
    except Exception as exc:
        logger.debug("Full transcript meta scan failed for %s: %s", conv_id, exc)

    meta = {
        "skills": skills,
        "customAgents": custom_agents,
        "subagents": subagents,
        "isSwarm": is_swarm,
        "isWorkflow": is_workflow,
        "swarmWorkerCount": len(swarm_workers),
        "leadModel": lead_model,
        "tokens": {"input": total_in, "output": total_out, "cached": total_cached},
        "usageEntries": usage_entries,
    }
    _TRANSCRIPT_META_CACHE[conv_id] = (mtime, size, meta)
    return meta


def _inspect_conversation(
    conv_dir: Path,
    now: float,
    conv_names: Optional[Dict[str, str]] = None,
    conv_workspaces: Optional[Dict[str, str]] = None,
    conv_run_states: Optional[Dict[str, Tuple[str, bool]]] = None,
    conv_parents: Optional[Dict[str, Tuple[str, str]]] = None,
) -> Optional[Dict[str, Any]]:
    transcript = conv_dir / ".system_generated" / "logs" / "transcript.jsonl"
    if not transcript.is_file():
        return None

    try:
        st = transcript.stat()
        mtime = st.st_mtime
        size = st.st_size
    except OSError:
        return None

    full_meta = _scan_transcript_full_meta(conv_dir.name, transcript, mtime, size)

    first_line, tail_lines = _read_tail_lines(transcript)
    entries: List[Dict[str, Any]] = []
    if first_line:
        try:
            entries.append(json.loads(first_line))
        except Exception:
            pass
    for ln in tail_lines:
        try:
            entries.append(json.loads(ln))
        except Exception:
            pass

    if not entries:
        return None

    conv_id = conv_dir.name
    initial_prompt = ""
    latest_focus = ""
    latest_tool = ""
    latest_tool_summary = ""
    latest_steps: List[Dict[str, str]] = []
    model_name = ""
    project_name = ""
    project_path = ""
    subagents: List[str] = []
    total_input_tokens = 0
    total_output_tokens = 0
    total_cached_tokens = 0
    step_count = 0
    last_status = "DONE"
    last_type = ""
    last_has_tool_calls = False
    last_ts = mtime

    for entry in entries:
        step_idx = entry.get("step_index")
        if isinstance(step_idx, int) and step_idx + 1 > step_count:
            step_count = step_idx + 1

        etype = entry.get("type", "")
        estatus = entry.get("status", "")
        if estatus:
            last_status = estatus
        if etype:
            last_type = etype
        last_has_tool_calls = bool(entry.get("tool_calls"))

        ets = _parse_iso_ts(entry.get("created_at"))
        if ets:
            last_ts = max(last_ts, ets)

        if entry.get("model"):
            model_name = str(entry["model"])

        if isinstance(entry.get("input_tokens"), int):
            total_input_tokens += entry["input_tokens"]
        if isinstance(entry.get("output_tokens"), int):
            total_output_tokens += entry["output_tokens"]
        if isinstance(entry.get("cache_read_tokens"), int):
            total_cached_tokens += entry["cache_read_tokens"]

        if etype == "USER_INPUT" and not initial_prompt:
            initial_prompt = _clean_user_prompt(str(entry.get("content", "")))

        tool_calls = entry.get("tool_calls")
        if isinstance(tool_calls, list):
            for tc in tool_calls:
                if not isinstance(tc, dict):
                    continue
                tname = str(tc.get("name", ""))
                args = tc.get("args") if isinstance(tc.get("args"), dict) else {}
                if tname == "update_focus":
                    f = _strip_quotes(args.get("focus", ""))
                    if f:
                        latest_focus = f
                elif tname == "update_steps":
                    raw_steps = args.get("steps")
                    if isinstance(raw_steps, str):
                        try:
                            raw_steps = json.loads(raw_steps)
                        except Exception:
                            raw_steps = None
                    if isinstance(raw_steps, list):
                        parsed_steps = []
                        for s in raw_steps:
                            if isinstance(s, dict) and s.get("title"):
                                parsed_steps.append({
                                    "title": str(s.get("title", "")),
                                    "status": str(s.get("status", "pending")),
                                })
                        if parsed_steps:
                            latest_steps = parsed_steps
                elif tname == "invoke_subagent":
                    role = _strip_quotes(args.get("Role", ""))
                    if role and role not in subagents:
                        subagents.append(role)
                else:
                    if tname:
                        latest_tool = tname
                    summary = _strip_quotes(args.get("toolSummary", ""))
                    if summary:
                        latest_tool_summary = summary

                # Infer project from file paths or Cwd
                for key in ("Path", "Cwd", "SearchPath", "DirectoryPath", "TargetFile"):
                    if key in args:
                        proj = _extract_project_from_path(args[key])
                        if proj:
                            project_name = proj
                            raw_p = _strip_quotes(args[key])
                            if raw_p.startswith("/"):
                                p_obj = Path(raw_p)
                                project_path = str(p_obj if p_obj.is_dir() else p_obj.parent)

    ws_path = (conv_workspaces or {}).get(conv_id, "")
    if ws_path:
        ws_proj = _extract_project_from_path(ws_path)
        if not project_path:
            project_path = ws_path
        if not project_name:
            project_name = ws_proj or Path(ws_path).name

    age_seconds = max(0.0, now - mtime)

    # Determine agent state accurately (prefer Antigravity's authoritative DB run status)
    db_run = (conv_run_states or {}).get(conv_id)
    if last_status == "ERROR":
        state = "ERROR"
    elif db_run is not None:
        db_status, db_not_fully_idle = db_run
        if db_status == "CASCADE_RUN_STATUS_RUNNING" or db_not_fully_idle:
            state = "ACTIVE"
        elif db_status == "CASCADE_RUN_STATUS_IDLE":
            state = "IDLE"
        else:
            state = "STANDBY" if age_seconds <= 900 else "IDLE"
    elif last_status not in ("DONE", "COMPLETED", "CANCELLED"):
        state = "ACTIVE"
    elif last_type == "PLANNER_RESPONSE" and not last_has_tool_calls:
        # Agent finished its turn and replied to the user
        state = "IDLE"
    elif age_seconds <= 45:
        state = "ACTIVE"
    elif age_seconds <= 900:
        state = "STANDBY"
    else:
        state = "IDLE"

    # Determine current task description
    in_progress_step = next((s["title"] for s in latest_steps if s.get("status") == "in_progress"), "")
    if state == "ACTIVE":
        current_task = latest_focus or in_progress_step or latest_tool_summary or (f"Running {latest_tool}" if latest_tool else "") or initial_prompt or "Processing request"
    else:
        current_task = in_progress_step or latest_focus or initial_prompt or latest_tool_summary or "Completed session"

    # Collect artifacts in this conversation's brain directory
    artifacts: List[Dict[str, Any]] = []
    try:
        for item in sorted(conv_dir.iterdir(), key=lambda p: p.stat().st_mtime if p.exists() else 0, reverse=True):
            if item.name.startswith(".") or item.name in ("scratch", "browser_sandbox"):
                continue
            if item.is_file() and not item.name.endswith(".metadata.json"):
                try:
                    artifacts.append({
                        "name": item.name,
                        "path": str(item),
                        "size": item.stat().st_size,
                    })
                except OSError:
                    pass
    except Exception:
        pass

    forge_raw = _find_forge_info(project_path, project_name)
    forge: Optional[Dict[str, Any]] = None
    github_url = ""
    actions_url = ""
    actions_running = False

    if forge_raw:
        provider = forge_raw["provider"]
        if provider == "github":
            github_url = forge_raw["webUrl"]
            actions_url = forge_raw["actionsUrl"]
            actions_running = _check_github_actions_running(github_url)
            forge = {
                **forge_raw,
                "actionsStatus": "running" if actions_running else "idle",
                "actionsRunning": actions_running,
                "openPrs": 0,
                "openIssues": 0,
            }
        elif provider == "forgejo":
            owner = forge_raw["owner"]
            repo = forge_raw["repo"]
            host = forge_raw["host"]
            actions_status, actions_running = _check_forgejo_actions(owner, repo, host)
            open_prs, open_issues = _check_forgejo_counts(owner, repo, host)
            # Refresh webUrl if _forgejo_request discovered the live active base
            active_base = _FORGEJO_BASE_CACHE[1]
            web_url = f"{active_base}/{owner}/{repo}" if active_base else forge_raw["webUrl"]
            actions_url = f"{web_url}/actions"
            forge = {
                **forge_raw,
                "webUrl": web_url,
                "actionsUrl": actions_url,
                "pullsUrl": f"{web_url}/pulls",
                "issuesUrl": f"{web_url}/issues",
                "actionsStatus": actions_status,
                "actionsRunning": actions_running,
                "openPrs": open_prs,
                "openIssues": open_issues,
            }

    conv_name = (conv_names or {}).get(conv_id, "").strip()
    if not conv_name:
        conv_name = (initial_prompt[:72] + ("…" if len(initial_prompt) > 72 else "")) if initial_prompt else f"Conversation {conv_id[:8].upper()}"

    final_model = model_name or full_meta.get("leadModel") or "unknown"
    final_tokens = full_meta.get("tokens") or {
        "input": total_input_tokens,
        "output": total_output_tokens,
        "cached": total_cached_tokens,
    }

    parent_cid, db_agent_name = (conv_parents or {}).get(conv_id, ("", ""))
    is_swarm = bool(full_meta.get("isSwarm"))
    is_orchestrator = (not is_swarm) and (not parent_cid) and (bool(full_meta.get("isWorkflow")) or len(full_meta.get("subagents") or []) > 0)
    if is_swarm:
        entity_role = "swarm"
    elif is_orchestrator:
        entity_role = "orchestrator"
    elif parent_cid:
        entity_role = "subagent"
    else:
        entity_role = "agent"

    subagent_type = ""
    if entity_role == "subagent":
        hint = f"{db_agent_name} {conv_name} {initial_prompt}".lower()
        if "browser" in hint:
            subagent_type = "browser"
        elif "research" in hint:
            subagent_type = "research"
        elif "image" in hint:
            subagent_type = "image-generator"
        else:
            subagent_type = "generic"

    return {
        "id": conv_id,
        "shortId": conv_id[:8].upper(),
        "name": conv_name,
        "project": project_name or "Global / Unassigned",
        "projectPath": project_path,
        "githubUrl": github_url,
        "actionsUrl": actions_url,
        "actionsRunning": actions_running,
        "forge": forge,
        "state": state,
        "entityRole": entity_role,
        "subagentType": subagent_type,
        "task": current_task,
        "prompt": initial_prompt or "Untitled operation",
        "model": final_model,
        "leadModel": full_meta.get("leadModel") or final_model,
        "isSwarm": is_swarm,
        "isWorkflow": bool(full_meta.get("isWorkflow")),
        "swarmWorkerCount": int(full_meta.get("swarmWorkerCount") or 0),
        "skills": full_meta.get("skills") or [],
        "customAgents": full_meta.get("customAgents") or [],
        "steps": latest_steps,
        "stepCount": step_count,
        "lastTool": latest_tool_summary or latest_tool or "",
        "subagents": full_meta.get("subagents") or [],
        "artifacts": artifacts[:20],
        "artifactCount": len(artifacts),
        "tokens": final_tokens,
        "cost": _compute_conversation_cost(full_meta.get("usageEntries") or [], now=now),
        "host": _classify_host_info("", True),
        "ageSeconds": round(age_seconds, 1),
        "updatedAt": datetime.fromtimestamp(mtime, tz=timezone.utc).isoformat(),
    }


def _call_conversation_service(method: str, body: Dict[str, Any], timeout: float = 1.2) -> Optional[Dict[str, Any]]:
    addr = os.environ.get("ANTIGRAVITY_LS_ADDRESS", "").strip()
    csrf = os.environ.get("ANTIGRAVITY_CSRF_TOKEN", "").strip()
    if not addr or not csrf:
        return None
    url = f"http://{addr}/product.v1.ConversationService/{method}"
    data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Connect-Protocol-Version": "1",
            "x-antigravity-csrf-token": csrf,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return json.loads(raw) if raw else {}
    except Exception as exc:
        logger.debug("ConversationService/%s unavailable: %s", method, exc)
        return None


def _fetch_conversation_service_index(limit: int, page_token: str = "") -> Tuple[Dict[str, Dict[str, Any]], str, bool]:
    """Fetch authoritative conversation metadata from ConversationService if reachable."""
    body: Dict[str, Any] = {"pageSize": min(max(limit, 1), 100), "includeArchived": False}
    if page_token:
        body["pageToken"] = page_token
    res = _call_conversation_service("ListConversations", body)
    if not isinstance(res, dict) or not isinstance(res.get("conversations"), list):
        return {}, "", False
    out: Dict[str, Dict[str, Any]] = {}
    for c in res["conversations"]:
        if isinstance(c, dict) and c.get("id"):
            out[str(c["id"])] = c
    nxt = str(res.get("nextPageToken") or "")
    return out, nxt, bool(nxt)


def _update_conversation_annotation(conv_id: str, annotations: Dict[str, Any]) -> Dict[str, Any]:
    res = _call_conversation_service(
        "UpdateConversation",
        {"conversationId": conv_id, "annotations": annotations},
    )
    if isinstance(res, dict) and res.get("id"):
        return {"ok": True, "conversation": res}
    return {"ok": False, "error": "ConversationService unavailable or update failed"}


def _delete_conversation_api(conv_id: str) -> Dict[str, Any]:
    res = _call_conversation_service("DeleteConversation", {"conversationId": conv_id})
    if res is not None:
        return {"ok": True, "deletedId": conv_id}
    return {"ok": False, "error": "ConversationService unavailable or delete failed"}


def _create_conversation_api(
    prompt: str = "",
    title: str = "",
    model: str = "flash",
    project_id: str = "",
    tags: Optional[List[str]] = None,
) -> Dict[str, Any]:
    body: Dict[str, Any] = {"model": model or "flash"}
    if title:
        body["title"] = title
    if project_id:
        body["projectId"] = project_id
    if tags:
        body["tags"] = tags
    if prompt:
        body["prompt"] = [{"text": prompt}]
    res = _call_conversation_service("CreateConversation", body)
    if isinstance(res, dict) and isinstance(res.get("conversation"), dict):
        return {"ok": True, "conversation": res["conversation"]}
    return {"ok": False, "error": "ConversationService unavailable or create failed"}


def scan_agents(limit: int = 20, state_filter: str = "all", page_token: str = "") -> Dict[str, Any]:
    now = time.time()
    agents: List[Dict[str, Any]] = []
    errors: List[str] = []

    if not BRAIN_DIR.exists():
        msg = f"Brain directory does not exist: {BRAIN_DIR}"
        logger.error(msg)
        errors.append(msg)
    elif BRAIN_DIR.is_dir():
        candidates = []
        try:
            for child in BRAIN_DIR.iterdir():
                if not child.is_dir() or child.name.startswith("."):
                    continue
                tpath = child / ".system_generated" / "logs" / "transcript.jsonl"
                if tpath.is_file():
                    try:
                        candidates.append((tpath.stat().st_mtime, child))
                    except OSError as exc:
                        msg = f"stat failed for {child.name}: {exc}"
                        logger.warning(msg)
                        errors.append(msg)
        except PermissionError as exc:
            msg = f"Permission denied reading {BRAIN_DIR}: {exc}"
            logger.error(msg)
            errors.append(msg)
        except Exception as exc:
            msg = f"Failed scanning {BRAIN_DIR}: {exc}"
            logger.exception(msg)
            errors.append(msg)

        conv_names, conv_workspaces, conv_run_states, conv_parents = _load_conversation_metadata()
        candidates.sort(key=lambda x: x[0], reverse=True)
        for _, conv_dir in candidates[: max(limit, 50)]:
            try:
                info = _inspect_conversation(conv_dir, now, conv_names, conv_workspaces, conv_run_states, conv_parents)
                if info:
                    agents.append(info)
            except Exception as exc:
                msg = f"Error inspecting {conv_dir.name}: {exc}"
                logger.exception(msg)
                errors.append(msg)

    proj_costs: Dict[str, Dict[str, Any]] = {}
    for a in agents:
        proj = str(a.get("project") or "Global / Unassigned")
        c = a.get("cost") or {}
        bucket = proj_costs.setdefault(
            proj,
            {"project": proj, "totalUsd": 0.0, "last24hUsd": 0.0, "conversationCount": 0, "hasUnmatched": False},
        )
        bucket["conversationCount"] += 1
        if c.get("pricingMatched"):
            bucket["totalUsd"] += float(c.get("totalUsd") or 0.0)
            bucket["last24hUsd"] += float(c.get("last24hUsd") or 0.0)
        else:
            bucket["hasUnmatched"] = True

    cost_by_project = sorted(
        (
            {
                "project": v["project"],
                "totalUsd": round(v["totalUsd"], 4),
                "last24hUsd": round(v["last24hUsd"], 4),
                "conversationCount": v["conversationCount"],
                "hasUnmatched": v["hasUnmatched"],
            }
            for v in proj_costs.values()
        ),
        key=lambda x: (-x["totalUsd"], -x["conversationCount"], x["project"].lower()),
    )

    cost_by_project_24h = sorted(
        (
            {
                "project": v["project"],
                "totalUsd": round(v["last24hUsd"], 4),
                "last24hUsd": round(v["last24hUsd"], 4),
                "allTimeUsd": round(v["totalUsd"], 4),
                "conversationCount": v["conversationCount"],
                "hasUnmatched": v["hasUnmatched"],
            }
            for v in proj_costs.values()
            if v["last24hUsd"] > 0 or v["hasUnmatched"]
        ),
        key=lambda x: (-x["totalUsd"], -x["conversationCount"], x["project"].lower()),
    )

    summary = {
        "total": len(agents),
        "active": sum(1 for a in agents if a["state"] == "ACTIVE"),
        "standby": sum(1 for a in agents if a["state"] == "STANDBY"),
        "idle": sum(1 for a in agents if a["state"] == "IDLE"),
        "error": sum(1 for a in agents if a["state"] == "ERROR"),
        "totalCostUsd": round(sum(p["totalUsd"] for p in cost_by_project), 4),
        "last24hCostUsd": round(sum(v["last24hUsd"] for v in proj_costs.values()), 4),
        "costByProject": cost_by_project,
        "costByProject24h": cost_by_project_24h,
    }

    if state_filter == "active":
        filtered = [a for a in agents if a["state"] in ("ACTIVE", "ERROR")]
    elif state_filter == "recent":
        filtered = [a for a in agents if a["state"] in ("ACTIVE", "STANDBY", "ERROR")]
    else:
        filtered = agents

    gh_status = _get_github_status()
    if gh_status.get("error"):
        errors.append(str(gh_status["error"]))

    cs_map, cs_next_token, cs_has_more = _fetch_conversation_service_index(limit, page_token)
    if cs_map:
        seen_ids = set()
        for a in agents:
            seen_ids.add(a["id"])
            cs = cs_map.get(a["id"])
            if not cs:
                continue
            ann = cs.get("annotations") if isinstance(cs.get("annotations"), dict) else {}
            meta_cs = cs.get("metadata") if isinstance(cs.get("metadata"), dict) else {}
            st = cs.get("state") if isinstance(cs.get("state"), dict) else {}
            if ann.get("title"):
                a["name"] = str(ann["title"])
            a["pinned"] = bool(ann.get("pinned", False))
            a["starred"] = bool(ann.get("starred", False))
            a["archived"] = bool(ann.get("archived", False))
            a["host"] = _classify_host_info(str(meta_cs.get("environmentId") or ""), True)
            run_state = str(st.get("runState", ""))
            if run_state in ("RUN_STATE_RUNNING", "RUN_STATE_CANCELLING") and a["state"] != "ERROR":
                a["state"] = "ACTIVE"

        # Synthesize Remote Agents / Remote Control conversations missing local brain/<id> dirs
        for cid, cs in cs_map.items():
            if cid in seen_ids:
                continue
            ann = cs.get("annotations") if isinstance(cs.get("annotations"), dict) else {}
            if ann.get("archived"):
                continue
            meta_cs = cs.get("metadata") if isinstance(cs.get("metadata"), dict) else {}
            st = cs.get("state") if isinstance(cs.get("state"), dict) else {}
            run_state = str(st.get("runState", ""))
            upd_ts = _parse_iso_epoch(st.get("updateTime") or meta_cs.get("createTime"), now)
            age_s = max(0.0, now - upd_ts)
            if run_state in ("RUN_STATE_RUNNING", "RUN_STATE_CANCELLING"):
                rstate = "ACTIVE"
            elif age_s < 900:
                rstate = "STANDBY"
            else:
                rstate = "IDLE"
            rtitle = str(ann.get("title") or st.get("summary") or f"Remote {cid[:8].upper()}")
            rproj = str(meta_cs.get("projectId") or "Remote Agent")
            rparent = str(meta_cs.get("parentConversationId") or "")
            remote_entry = {
                "id": cid,
                "shortId": cid[:8].upper(),
                "name": rtitle,
                "project": rproj,
                "projectPath": "",
                "githubUrl": "",
                "actionsUrl": "",
                "actionsRunning": False,
                "forge": None,
                "state": rstate,
                "entityRole": "subagent" if rparent else "agent",
                "subagentType": "generic" if rparent else "",
                "task": str(st.get("summary") or "Remote conversation"),
                "prompt": rtitle,
                "model": "remote",
                "leadModel": "remote",
                "isSwarm": False,
                "isWorkflow": False,
                "swarmWorkerCount": 0,
                "skills": [],
                "customAgents": [],
                "steps": [],
                "stepCount": 0,
                "lastTool": "",
                "subagents": [],
                "artifacts": [],
                "artifactCount": 0,
                "tokens": {"input": 0, "output": 0, "cached": 0},
                "cost": _compute_conversation_cost([], now=now),
                "host": _classify_host_info(str(meta_cs.get("environmentId") or ""), False),
                "ageSeconds": round(age_s, 1),
                "updatedAt": datetime.fromtimestamp(upd_ts, tz=timezone.utc).isoformat(),
                "pinned": bool(ann.get("pinned", False)),
                "starred": bool(ann.get("starred", False)),
                "archived": False,
            }
            agents.append(remote_entry)

        agents = [a for a in agents if not a.get("archived")]
        summary["total"] = len(agents)
        summary["active"] = sum(1 for a in agents if a["state"] == "ACTIVE")
        summary["standby"] = sum(1 for a in agents if a["state"] == "STANDBY")
        summary["idle"] = sum(1 for a in agents if a["state"] == "IDLE")
        summary["error"] = sum(1 for a in agents if a["state"] == "ERROR")
        if state_filter == "active":
            filtered = [a for a in agents if a["state"] in ("ACTIVE", "ERROR")]
        elif state_filter == "recent":
            filtered = [a for a in agents if a["state"] in ("ACTIVE", "STANDBY", "ERROR")]
        else:
            filtered = agents

    has_more = cs_has_more or (len(filtered) > limit)

    return {
        "timestamp": datetime.fromtimestamp(now, tz=timezone.utc).isoformat(),
        "brainDir": str(BRAIN_DIR),
        "logPath": str(LOG_PATH),
        "errors": errors,
        "summary": summary,
        "forgejo": _get_forgejo_notifications(),
        "githubStatus": gh_status,
        "prefs": _load_prefs(),
        "pagination": {
            "pageSize": limit,
            "nextPageToken": cs_next_token,
            "hasMore": has_more,
            "totalKnown": len(filtered),
        },
        "agents": filtered[:limit],
    }


def get_conversation_feed(conv_id: str, limit: int = 20) -> Dict[str, Any]:
    conv_dir = BRAIN_DIR / conv_id
    transcript = conv_dir / ".system_generated" / "logs" / "transcript.jsonl"
    events: List[Dict[str, Any]] = []
    if transcript.is_file():
        _, tail_lines = _read_tail_lines(transcript, max_bytes=262144)
        for ln in tail_lines[-limit:]:
            try:
                e = json.loads(ln)
            except Exception:
                continue
            tools = []
            if isinstance(e.get("tool_calls"), list):
                for tc in e["tool_calls"]:
                    if isinstance(tc, dict):
                        tname = str(tc.get("name", ""))
                        args = tc.get("args") if isinstance(tc.get("args"), dict) else {}
                        summary = _strip_quotes(args.get("toolSummary", "")) or _strip_quotes(args.get("focus", ""))
                        tools.append(f"{tname}: {summary}" if summary else tname)
            content = str(e.get("content", ""))
            if e.get("type") == "USER_INPUT":
                content = _clean_user_prompt(content)
            else:
                content = re.sub(r"\s+", " ", content).strip()[:280]
            events.append({
                "step": e.get("step_index"),
                "type": e.get("type", ""),
                "status": e.get("status", ""),
                "time": e.get("created_at", ""),
                "tools": tools,
                "text": content,
            })
    return {"id": conv_id, "events": events}


def _copy_to_clipboard(text: str) -> bool:
    if sys.platform == "darwin":
        cmds: Tuple[List[str], ...] = (["pbcopy"],)
    elif sys.platform == "win32":
        cmds = (["clip"],)
    else:
        cmds = (["wl-copy"], ["xclip", "-selection", "clipboard"], ["xsel", "--clipboard", "--input"])
    for cmd in cmds:
        try:
            res = subprocess.run(cmd, input=text.encode("utf-8"), check=False, timeout=2, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            if res.returncode == 0:
                return True
        except FileNotFoundError:
            continue
        except Exception:
            continue
    return False


def _open_with_os(target: str) -> None:
    if sys.platform == "win32":
        os.startfile(target)  # type: ignore[attr-defined]
        return
    opener = "open" if sys.platform == "darwin" else "xdg-open"
    subprocess.Popen([opener, target], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def open_target(
    conv_id: str,
    project_path: str = "",
    open_folder: bool = False,
    action: str = "",
    artifact_path: str = "",
) -> Dict[str, Any]:
    copied = False
    opened_folder = False
    status_msg = ""

    if action == "open_conversation":
        copied = _copy_to_clipboard(f"conversation://{conv_id}")
        status_msg = (
            f"Copied conversation://{conv_id} to clipboard"
            if copied
            else f"conversation://{conv_id}"
        )
    elif action == "open_artifact":
        target = Path(artifact_path) if artifact_path else (BRAIN_DIR / conv_id)
        if target.exists():
            try:
                _open_with_os(str(target))
                status_msg = f"Opened {target.name}"
            except Exception as exc:
                logger.warning("open artifact failed: %s", exc)
                status_msg = f"Failed to open {target.name}: {exc}"
        else:
            status_msg = f"Artifact not found: {target}"
    elif open_folder and project_path and Path(project_path).exists():
        try:
            _open_with_os(project_path)
            opened_folder = True
            status_msg = "Opened project folder"
        except Exception as exc:
            logger.warning("open folder failed: %s", exc)

    return {
        "copied": copied,
        "openedFolder": opened_folder,
        "statusMsg": status_msg,
        "link": f"conversation://{conv_id}",
    }


TEXT_ARTIFACT_EXTS = {
    ".md", ".markdown", ".txt", ".log", ".json", ".yaml", ".yml", ".toml", ".ini", ".cfg",
    ".py", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".html", ".htm", ".css", ".scss",
    ".sh", ".bash", ".zsh", ".sql", ".xml", ".csv", ".tsv", ".env", ".rs", ".go", ".c", ".cpp", ".h", ".hpp",
}
IMAGE_ARTIFACT_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"}


def _resolve_safe_artifact(conv_id: str, artifact_path: str) -> Tuple[Optional[Path], str]:
    if not conv_id or not artifact_path:
        return None, "Conversation ID and artifact path are required."
    try:
        conv_root = (BRAIN_DIR / conv_id).resolve()
        target = Path(artifact_path).resolve()
        target.relative_to(conv_root)
    except Exception:
        return None, "Invalid artifact path (outside conversation directory)."
    if not target.is_file():
        return None, f"Artifact not found: {target.name}"
    return target, ""


def read_artifact(conv_id: str, artifact_path: str) -> Dict[str, Any]:
    target, err = _resolve_safe_artifact(conv_id, artifact_path)
    if not target:
        return {"ok": False, "error": err}

    ext = target.suffix.lower()
    mime, _ = mimetypes.guess_type(str(target))
    if not mime:
        if ext == ".md":
            mime = "text/markdown"
        elif ext == ".json":
            mime = "application/json"
        elif ext in TEXT_ARTIFACT_EXTS:
            mime = "text/plain"
        else:
            mime = "application/octet-stream"

    try:
        size_bytes = target.stat().st_size
    except OSError as exc:
        return {"ok": False, "error": str(exc)}

    is_text = ext in TEXT_ARTIFACT_EXTS or mime.startswith("text/") or mime in ("application/json", "application/xml")
    is_image = ext in IMAGE_ARTIFACT_EXTS or mime.startswith("image/")
    max_bytes = 2 * 1024 * 1024 if is_text else 5 * 1024 * 1024

    if size_bytes > max_bytes:
        return {
            "ok": True,
            "name": target.name,
            "path": str(target),
            "mimeType": mime,
            "sizeBytes": size_bytes,
            "encoding": "utf-8" if is_text else "base64",
            "content": "",
            "tooLarge": True,
        }

    try:
        raw = target.read_bytes()
        if is_text and not is_image:
            return {
                "ok": True,
                "name": target.name,
                "path": str(target),
                "mimeType": mime,
                "sizeBytes": size_bytes,
                "encoding": "utf-8",
                "content": raw.decode("utf-8", errors="replace"),
                "tooLarge": False,
            }
        return {
            "ok": True,
            "name": target.name,
            "path": str(target),
            "mimeType": mime,
            "sizeBytes": size_bytes,
            "encoding": "base64",
            "content": base64.b64encode(raw).decode("ascii"),
            "tooLarge": False,
        }
    except Exception as exc:
        return {"ok": False, "error": f"Failed reading {target.name}: {exc}"}


def save_artifact_to_downloads(conv_id: str, artifact_path: str) -> Dict[str, Any]:
    target, err = _resolve_safe_artifact(conv_id, artifact_path)
    if not target:
        return {"ok": False, "statusMsg": err}
    downloads_dir = Path.home() / "Downloads"
    try:
        downloads_dir.mkdir(parents=True, exist_ok=True)
        dest = downloads_dir / target.name
        if dest.exists():
            stem = target.stem
            suffix = target.suffix
            idx = 1
            while dest.exists():
                dest = downloads_dir / f"{stem} ({idx}){suffix}"
                idx += 1
        shutil.copy2(target, dest)
        return {"ok": True, "savedPath": str(dest), "statusMsg": f"Saved to ~/Downloads/{dest.name}"}
    except Exception as exc:
        logger.warning("save_artifact_to_downloads failed: %s", exc)
        return {"ok": False, "statusMsg": f"Save failed: {exc}"}


def send_to_agent(conv_id: str, message: str, project_path: str = "") -> Dict[str, Any]:
    msg = message.strip()
    if not conv_id or not msg:
        return {"ok": False, "statusMsg": "Conversation ID and message are required."}
    agy_bin = os.environ.get("AGY_BIN", str(Path.home() / ".local" / "bin" / "agy"))
    if not Path(agy_bin).exists():
        agy_bin = "agy"
    cwd = project_path if (project_path and Path(project_path).is_dir()) else None
    try:
        log_f = open(LOG_PATH, "a", encoding="utf-8")
        subprocess.Popen(
            [agy_bin, "--conversation", conv_id, "-p", msg],
            cwd=cwd,
            stdout=log_f,
            stderr=log_f,
            start_new_session=True,
        )
        logger.info("Dispatched message to %s (cwd=%s): %s", conv_id, cwd, msg[:120])
        return {"ok": True, "statusMsg": "Message dispatched to agent — watch Live Feed for progress"}
    except Exception as exc:
        logger.exception("send_to_agent failed for %s", conv_id)
        return {"ok": False, "statusMsg": f"Failed to dispatch: {exc}"}


def load_app_html() -> str:
    html_path = Path(os.environ.get("SHIELD_APP_HTML", str(DEFAULT_HTML_PATH)))
    if html_path.is_file():
        return html_path.read_text(encoding="utf-8")
    return "<!doctype html><html><body><h1>S.H.I.E.L.D. UI bundle not found</h1></body></html>"


TOOLS = [
    {
        "name": "open_shield",
        "title": "S.H.I.E.L.D.",
        "description": "Open the S.H.I.E.L.D. live agent operations dashboard showing all running agents, their projects, states, and current tasks.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "filter": {
                    "type": "string",
                    "enum": ["all", "active", "recent"],
                    "description": "Filter agents by state (default: all).",
                },
                "limit": {
                    "type": "integer",
                    "description": "Maximum number of agents to return (default: 40).",
                },
            },
        },
        "_meta": {
            "ui": {"resourceUri": APP_URI},
            "com.google.antigravity/ui": {
                "entrypoints": [
                    {"type": "global", "title": "S.H.I.E.L.D."},
                    {"type": "aux_pane", "title": "S.H.I.E.L.D.", "hideFloatingComposer": True},
                ]
            },
        },
    },
    {
        "name": "refresh_agents",
        "title": "Refresh S.H.I.E.L.D. telemetry",
        "description": "App-only tool to poll live agent telemetry from Antigravity.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "filter": {"type": "string", "enum": ["all", "active", "recent"]},
                "limit": {"type": "integer"},
            },
        },
        "_meta": {
            "ui": {"visibility": ["app"]},
        },
    },
    {
        "name": "follow_agent",
        "title": "Follow agent conversation",
        "description": "App-only tool to fetch live conversation feed and optionally open its project folder.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "id": {"type": "string"},
                "projectPath": {"type": "string"},
                "openFolder": {"type": "boolean"},
                "action": {"type": "string"},
                "artifactPath": {"type": "string"},
            },
            "required": ["id"],
        },
        "_meta": {
            "ui": {"visibility": ["app"]},
        },
    },
    {
        "name": "send_to_agent",
        "title": "Send message to agent",
        "description": "App-only tool to send a follow-up instruction directly to an agent conversation in the background.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "id": {"type": "string"},
                "message": {"type": "string"},
                "projectPath": {"type": "string"},
            },
            "required": ["id", "message"],
        },
        "_meta": {
            "ui": {"visibility": ["app"]},
        },
    },
    {
        "name": "forgejo_repo_details",
        "title": "Forgejo repository details",
        "description": "App-only tool to fetch recent Actions runs, dispatchable workflows, open PRs, and open issues for a Forgejo repository.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "owner": {"type": "string"},
                "repo": {"type": "string"},
                "host": {"type": "string"},
                "projectPath": {"type": "string"},
            },
            "required": ["owner", "repo"],
        },
        "_meta": {
            "ui": {"visibility": ["app"]},
        },
    },
    {
        "name": "trigger_forgejo_workflow",
        "title": "Trigger Forgejo workflow_dispatch",
        "description": "App-only tool to manually dispatch a Forgejo Actions workflow on a selected branch with optional inputs.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "owner": {"type": "string"},
                "repo": {"type": "string"},
                "workflow": {"type": "string"},
                "ref": {"type": "string"},
                "inputs": {"type": "object"},
                "host": {"type": "string"},
            },
            "required": ["owner", "repo", "workflow", "ref"],
        },
        "_meta": {
            "ui": {"visibility": ["app"]},
        },
    },
    {
        "name": "forgejo_action",
        "title": "Perform Forgejo action",
        "description": "App-only tool to merge a Forgejo pull request or mark notifications read.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "op": {"type": "string", "enum": ["merge_pr", "mark_notifications_read", "retry_connection"]},
                "owner": {"type": "string"},
                "repo": {"type": "string"},
                "index": {"type": "integer"},
                "host": {"type": "string"},
                "mergeStyle": {"type": "string"},
            },
            "required": ["op"],
        },
        "_meta": {
            "ui": {"visibility": ["app"]},
        },
    },
    {
        "name": "pin_conversation",
        "title": "Pin or unpin conversation",
        "description": "Pin or unpin a conversation via ConversationService.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "conversationId": {"type": "string"},
                "pinned": {"type": "boolean"},
            },
            "required": ["conversationId"],
        },
        "_meta": {"ui": {"visibility": ["app"]}},
    },
    {
        "name": "star_conversation",
        "title": "Star or unstar conversation",
        "description": "Star or unstar a conversation via ConversationService.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "conversationId": {"type": "string"},
                "starred": {"type": "boolean"},
            },
            "required": ["conversationId"],
        },
        "_meta": {"ui": {"visibility": ["app"]}},
    },
    {
        "name": "rename_conversation",
        "title": "Rename conversation",
        "description": "Rename a conversation via ConversationService.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "conversationId": {"type": "string"},
                "title": {"type": "string"},
            },
            "required": ["conversationId", "title"],
        },
        "_meta": {"ui": {"visibility": ["app"]}},
    },
    {
        "name": "archive_conversation",
        "title": "Archive or unarchive conversation",
        "description": "Archive or unarchive a conversation via ConversationService.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "conversationId": {"type": "string"},
                "archived": {"type": "boolean"},
            },
            "required": ["conversationId"],
        },
        "_meta": {"ui": {"visibility": ["app"]}},
    },
    {
        "name": "delete_conversation",
        "title": "Delete conversation",
        "description": "Permanently delete a conversation via ConversationService.",
        "inputSchema": {
            "type": "object",
            "properties": {"conversationId": {"type": "string"}},
            "required": ["conversationId"],
        },
        "_meta": {"ui": {"visibility": ["app"]}},
    },
    {
        "name": "create_conversation",
        "title": "Create new conversation",
        "description": "Create a new Antigravity conversation via ConversationService.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "prompt": {"type": "string"},
                "title": {"type": "string"},
                "model": {"type": "string"},
                "projectId": {"type": "string"},
                "tags": {"type": "array", "items": {"type": "string"}},
            },
        },
        "_meta": {"ui": {"visibility": ["app"]}},
    },
    {
        "name": "get_prefs",
        "title": "Get UI preferences",
        "description": "App-only tool to load persisted S.H.I.E.L.D. UI preferences.",
        "inputSchema": {"type": "object", "properties": {}},
        "_meta": {"ui": {"visibility": ["app"]}},
    },
    {
        "name": "set_prefs",
        "title": "Save UI preferences",
        "description": "App-only tool to persist S.H.I.E.L.D. UI preferences.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "viewMode": {"type": "string"},
                "bossMode": {"type": "boolean"},
                "autoRefresh": {"type": "boolean"},
                "defaultFilter": {"type": "string"},
                "defaultRoleFilter": {"type": "string"},
                "costWindow": {"type": "string"},
            },
        },
        "_meta": {"ui": {"visibility": ["app"]}},
    },
    {
        "name": "read_artifact",
        "title": "Read conversation artifact",
        "description": "App-only tool to safely read a conversation artifact for in-app preview or download.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "convId": {"type": "string"},
                "artifactPath": {"type": "string"},
            },
            "required": ["convId", "artifactPath"],
        },
        "_meta": {
            "ui": {"visibility": ["app"]},
        },
    },
    {
        "name": "save_artifact_to_downloads",
        "title": "Save artifact to Downloads",
        "description": "App-only fallback tool to copy a conversation artifact into ~/Downloads.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "convId": {"type": "string"},
                "artifactPath": {"type": "string"},
            },
            "required": ["convId", "artifactPath"],
        },
        "_meta": {
            "ui": {"visibility": ["app"]},
        },
    },
]

_READ_ONLY_TOOLS = {
    "open_shield",
    "refresh_agents",
    "follow_agent",
    "forgejo_repo_details",
    "get_prefs",
    "read_artifact",
}
_DESTRUCTIVE_TOOLS = {
    "delete_conversation",
    "trigger_forgejo_workflow",
}
for _t in TOOLS:
    _tname = _t.get("name", "")
    if _tname in _READ_ONLY_TOOLS:
        _t["annotations"] = {"readOnlyHint": True, "destructiveHint": False}
    elif _tname in _DESTRUCTIVE_TOOLS:
        _t["annotations"] = {"readOnlyHint": False, "destructiveHint": True}
    else:
        _t["annotations"] = {"readOnlyHint": False, "destructiveHint": False}

RESOURCES = [
    {
        "uri": APP_URI,
        "name": "S.H.I.E.L.D. Dashboard",
        "description": "Visual operations dashboard for monitoring active Antigravity agents.",
        "mimeType": "text/html;profile=mcp-app",
        "_meta": {"ui": {"prefersBorder": False}},
    }
]


def _send(msg: Dict[str, Any]) -> None:
    sys.stdout.write(json.dumps(msg) + "\n")
    sys.stdout.flush()


def handle_request(req: Dict[str, Any]) -> None:
    req_id = req.get("id")
    method = req.get("method", "")
    params = req.get("params") or {}

    if method == "initialize":
        proto = params.get("protocolVersion", "2025-03-26")
        _send({
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "protocolVersion": proto,
                "capabilities": {
                    "tools": {},
                    "resources": {},
                },
                "serverInfo": {"name": "shield", "version": "1.0.0"},
            },
        })
        return

    if method == "notifications/initialized":
        return

    if method == "ping":
        _send({"jsonrpc": "2.0", "id": req_id, "result": {}})
        return

    if method == "tools/list":
        _send({"jsonrpc": "2.0", "id": req_id, "result": {"tools": TOOLS}})
        return

    if method == "tools/call":
        name = params.get("name", "")
        args = params.get("arguments") or {}
        if name in ("open_shield", "refresh_agents"):
            state_filter = str(args.get("filter", "all"))
            limit = int(args.get("limit", 40))
            data = scan_agents(limit=limit, state_filter=state_filter)
            s = data["summary"]
            summary_text = (
                f"S.H.I.E.L.D. Telemetry: {s['active']} active, {s['standby']} standby, "
                f"{s['idle']} idle, {s['error']} error ({s['total']} total conversations)."
            )
            _send({
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": summary_text}],
                    "structuredContent": data,
                },
            })
            return
        if name == "follow_agent":
            conv_id = str(args.get("id", ""))
            proj_path = str(args.get("projectPath", ""))
            open_folder = bool(args.get("openFolder", False))
            action_name = str(args.get("action", ""))
            artifact_path = str(args.get("artifactPath", ""))
            feed = get_conversation_feed(conv_id)
            action = open_target(conv_id, proj_path, open_folder, action_name, artifact_path)
            payload = {**feed, **action}
            _send({
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": f"Following {conv_id}"}],
                    "structuredContent": payload,
                },
            })
            return
        if name == "send_to_agent":
            conv_id = str(args.get("id", ""))
            message = str(args.get("message", ""))
            proj_path = str(args.get("projectPath", ""))
            res = send_to_agent(conv_id, message, proj_path)
            _send({
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": res.get("statusMsg", "")}],
                    "structuredContent": res,
                },
            })
            return
        if name == "forgejo_repo_details":
            owner = str(args.get("owner", ""))
            repo = str(args.get("repo", ""))
            host = str(args.get("host", ""))
            proj_path = str(args.get("projectPath", ""))
            res = get_forgejo_repo_details(owner, repo, host, proj_path)
            _send({
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": f"Forgejo details for {owner}/{repo}"}],
                    "structuredContent": res,
                },
            })
            return
        if name == "trigger_forgejo_workflow":
            owner = str(args.get("owner", ""))
            repo = str(args.get("repo", ""))
            workflow = str(args.get("workflow", ""))
            ref = str(args.get("ref", ""))
            inputs = args.get("inputs") if isinstance(args.get("inputs"), dict) else None
            host = str(args.get("host", ""))
            res = trigger_forgejo_workflow(owner, repo, workflow, ref, inputs, host)
            _send({
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": res.get("statusMsg", "")}],
                    "structuredContent": res,
                },
            })
            return
        if name == "forgejo_action":
            op = str(args.get("op", ""))
            owner = str(args.get("owner", ""))
            repo = str(args.get("repo", ""))
            index = int(args.get("index", 0) or 0)
            host = str(args.get("host", ""))
            merge_style = str(args.get("mergeStyle", "merge") or "merge")
            res = perform_forgejo_action(op, owner, repo, index, host, merge_style)
            _send({
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": res.get("statusMsg", "")}],
                    "structuredContent": res,
                },
            })
            return
        if name == "read_artifact":
            conv_id = str(args.get("convId", ""))
            artifact_path = str(args.get("artifactPath", ""))
            res = read_artifact(conv_id, artifact_path)
            _send({
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": res.get("name") or res.get("error", "")}],
                    "structuredContent": res,
                },
            })
            return
        if name == "save_artifact_to_downloads":
            conv_id = str(args.get("convId", ""))
            artifact_path = str(args.get("artifactPath", ""))
            res = save_artifact_to_downloads(conv_id, artifact_path)
            _send({
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": res.get("statusMsg", "")}],
                    "structuredContent": res,
                },
            })
            return
        if name in ("pin_conversation", "star_conversation", "rename_conversation", "archive_conversation"):
            cid = str(args.get("conversationId", ""))
            ann: Dict[str, Any] = {}
            if name == "pin_conversation":
                ann["pinned"] = bool(args.get("pinned", True))
            elif name == "star_conversation":
                ann["starred"] = bool(args.get("starred", True))
            elif name == "rename_conversation":
                ann["title"] = str(args.get("title", ""))
            elif name == "archive_conversation":
                ann["archived"] = bool(args.get("archived", True))
            res = _update_conversation_annotation(cid, ann)
            _send({
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": "Updated conversation" if res.get("ok") else res.get("error", "Failed")}],
                    "structuredContent": res,
                    "isError": not res.get("ok"),
                },
            })
            return
        if name == "delete_conversation":
            cid = str(args.get("conversationId", ""))
            res = _delete_conversation_api(cid)
            _send({
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": "Deleted conversation" if res.get("ok") else res.get("error", "Failed")}],
                    "structuredContent": res,
                    "isError": not res.get("ok"),
                },
            })
            return
        if name == "create_conversation":
            res = _create_conversation_api(
                prompt=str(args.get("prompt", "")),
                title=str(args.get("title", "")),
                model=str(args.get("model", "flash")),
                project_id=str(args.get("projectId", "")),
                tags=args.get("tags") if isinstance(args.get("tags"), list) else None,
            )
            _send({
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": "Created conversation" if res.get("ok") else res.get("error", "Failed")}],
                    "structuredContent": res,
                    "isError": not res.get("ok"),
                },
            })
            return
        if name == "get_prefs":
            prefs = _load_prefs()
            _send({
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": "Preferences loaded"}],
                    "structuredContent": prefs,
                },
            })
            return
        if name == "set_prefs":
            prefs = _save_prefs(args if isinstance(args, dict) else {})
            _send({
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": "Preferences saved"}],
                    "structuredContent": prefs,
                },
            })
            return
        _send({
            "jsonrpc": "2.0",
            "id": req_id,
            "error": {"code": -32601, "message": f"Unknown tool: {name}"},
        })
        return

    if method == "resources/list":
        _send({"jsonrpc": "2.0", "id": req_id, "result": {"resources": RESOURCES}})
        return

    if method == "resources/read":
        uri = params.get("uri", "")
        if uri == APP_URI:
            _send({
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "contents": [
                        {
                            "uri": APP_URI,
                            "mimeType": "text/html;profile=mcp-app",
                            "text": load_app_html(),
                        }
                    ]
                },
            })
            return
        _send({
            "jsonrpc": "2.0",
            "id": req_id,
            "error": {"code": -32002, "message": f"Resource not found: {uri}"},
        })
        return

    if req_id is not None:
        _send({
            "jsonrpc": "2.0",
            "id": req_id,
            "error": {"code": -32601, "message": f"Method not found: {method}"},
        })


def _start_prewarm() -> None:
    def _warm() -> None:
        try:
            scan_agents(limit=20)
        except Exception as exc:
            logger.debug("Pre-warm scan failed: %s", exc)
    t = threading.Thread(target=_warm, name="shield-prewarm", daemon=True)
    t.start()


def main() -> None:
    global DATA_DIR
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument("--data_dir", default="")
    known, _ = parser.parse_known_args()
    if known.data_dir and "${PLUGIN_DATA}" not in known.data_dir:
        DATA_DIR = Path(known.data_dir).expanduser()
    _start_github_status_poller()
    _start_prewarm()
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except json.JSONDecodeError:
            continue
        try:
            handle_request(req)
        except Exception as exc:
            logger.error("Unhandled error in %s: %s\n%s", req.get("method"), exc, traceback.format_exc())
            if "id" in req:
                _send({
                    "jsonrpc": "2.0",
                    "id": req["id"],
                    "error": {"code": -32603, "message": str(exc)},
                })


if __name__ == "__main__":
    main()
