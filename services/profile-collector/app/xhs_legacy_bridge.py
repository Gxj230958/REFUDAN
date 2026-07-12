#!/usr/bin/env python3
"""Bridge the current REFUDAN app to the legacy Xiaohongshu collector.

This script intentionally bypasses the old run_pipeline.py entrypoint because
that path pulls in FAISS / LLM dependencies that are unrelated to real XHS
collection and can fail before the browser collector even starts.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import urlopen


DEFAULT_LEGACY_DIRS = [
    r"D:\GitHub项目2\REFUDAN\re_fdu-main\re_fdu-main\services\profile-extraction",
]

CHROME_CANDIDATES = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    r"C:\Users\%USERNAME%\AppData\Local\Google\Chrome\Application\chrome.exe",
]

DEFAULT_CDP_PORT = "9223"
XHS_LOGIN_URL = "https://www.xiaohongshu.com/explore"


def unique_strings(values: list[str]) -> list[str]:
    seen: list[str] = []
    for value in values:
        cleaned = str(value or "").strip()
        if cleaned and cleaned not in seen:
            seen.append(cleaned)
    return seen


def env_flag(name: str, default: bool) -> bool:
    value = os.environ.get(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def resolve_legacy_dir() -> Path:
    configured = str(os.environ.get("REFUDAN_LEGACY_XHS_PIPELINE_DIR", "")).strip()
    candidates = [configured, *DEFAULT_LEGACY_DIRS]
    for candidate in candidates:
        if not candidate:
            continue
        legacy_dir = Path(candidate)
        collector_file = legacy_dir / "schoolmate" / "collectors" / "xhs_collector.py"
        if collector_file.exists():
            return legacy_dir
    raise FileNotFoundError(
        "Legacy Xiaohongshu collector assets were not found. "
        "Set REFUDAN_LEGACY_XHS_PIPELINE_DIR to the old profile-extraction directory."
    )


def resolve_chrome_path() -> str:
    configured = str(os.environ.get("REFUDAN_CHROME_BIN", "")).strip()
    candidates = [configured, *CHROME_CANDIDATES]
    for candidate in candidates:
        if not candidate:
            continue
        expanded = Path(os.path.expandvars(candidate))
        if expanded.exists():
            return str(expanded)
    raise FileNotFoundError("Google Chrome was not found in the standard install paths.")


def resolve_system_user_data_dir() -> Path:
    configured = str(os.environ.get("REFUDAN_XHS_CHROME_USER_DATA_DIR", "")).strip()
    if configured:
        return Path(configured)
    local_app_data = str(os.environ.get("LOCALAPPDATA", "")).strip()
    if not local_app_data:
        raise FileNotFoundError("LOCALAPPDATA is not available, so the Chrome profile directory could not be resolved.")
    return Path(local_app_data) / "Google" / "Chrome" / "User Data"


def resolve_profile_directory() -> str:
    return str(os.environ.get("REFUDAN_XHS_CHROME_PROFILE_DIRECTORY", "Default")).strip() or "Default"


def probe_ws_endpoint(http_base: str) -> str:
    version_url = http_base.rstrip("/") + "/json/version"
    try:
        with urlopen(version_url, timeout=3) as response:
            payload = json.loads(response.read().decode("utf-8", errors="replace"))
    except (OSError, URLError, HTTPError, ValueError, json.JSONDecodeError):
        return ""
    endpoint = str(payload.get("webSocketDebuggerUrl", "")).strip()
    return endpoint


def http_base_from_ws(endpoint: str) -> str:
    parsed = urlparse(endpoint)
    if not parsed.hostname or not parsed.port:
        return ""
    scheme = "https" if parsed.scheme == "wss" else "http"
    return f"{scheme}://{parsed.hostname}:{parsed.port}"


def normalize_cdp_endpoint(candidate: str) -> str:
    value = candidate.strip()
    if not value:
        return ""

    if value.startswith(("http://", "https://")):
        return probe_ws_endpoint(value)

    if value.startswith(("ws://", "wss://")):
        base = http_base_from_ws(value)
        return probe_ws_endpoint(base) if base else ""

    if value.isdigit():
        return probe_ws_endpoint(f"http://127.0.0.1:{value}")

    return ""


def read_cached_endpoint(legacy_dir: Path) -> str:
    cache_path = legacy_dir / "data" / "chrome_cdp_endpoint.txt"
    if not cache_path.exists():
        return ""
    try:
        return cache_path.read_text(encoding="utf-8").strip()
    except OSError:
        return ""


def persist_cached_endpoint(legacy_dir: Path, endpoint: str) -> None:
    if not endpoint:
        return
    cache_path = legacy_dir / "data" / "chrome_cdp_endpoint.txt"
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    cache_path.write_text(endpoint.strip(), encoding="utf-8")


def launch_debug_chrome(port: str) -> subprocess.Popen[str]:
    chrome_path = resolve_chrome_path()
    user_data_dir = resolve_system_user_data_dir()
    profile_directory = resolve_profile_directory()
    user_data_dir.mkdir(parents=True, exist_ok=True)
    return subprocess.Popen(
        [
            chrome_path,
            f"--remote-debugging-port={port}",
            "--remote-debugging-address=127.0.0.1",
            f"--user-data-dir={user_data_dir}",
            f"--profile-directory={profile_directory}",
            "--new-window",
            XHS_LOGIN_URL,
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        text=True,
    )


def ensure_cdp_endpoint(legacy_dir: Path, *, allow_auto_launch: bool) -> tuple[str, dict[str, Any]]:
    configured_candidates = unique_strings(
        [
            str(os.environ.get("REFUDAN_XHS_CDP_ENDPOINT", "")),
            str(os.environ.get("SCHOOLMATE_CDP_ENDPOINT", "")),
            read_cached_endpoint(legacy_dir),
        ]
    )

    for candidate in configured_candidates:
        endpoint = normalize_cdp_endpoint(candidate)
        if endpoint:
            return endpoint, {
                "mode": "configured",
                "input": candidate,
                "autoLaunched": False,
            }

    port = str(os.environ.get("REFUDAN_XHS_CDP_PORT", DEFAULT_CDP_PORT)).strip() or DEFAULT_CDP_PORT
    existing = normalize_cdp_endpoint(f"http://127.0.0.1:{port}")
    if existing:
        return existing, {
            "mode": "existing_port",
            "input": f"http://127.0.0.1:{port}",
            "autoLaunched": False,
        }

    if not allow_auto_launch:
        return "", {
            "mode": "missing",
            "input": f"http://127.0.0.1:{port}",
            "autoLaunched": False,
            "launchAllowed": False,
        }

    if not env_flag("REFUDAN_XHS_AUTO_LAUNCH_CHROME", True):
        return "", {
            "mode": "missing",
            "input": f"http://127.0.0.1:{port}",
            "autoLaunched": False,
            "launchAllowed": True,
        }

    process_ref = launch_debug_chrome(port)
    endpoint = ""
    for _ in range(24):
        endpoint = normalize_cdp_endpoint(f"http://127.0.0.1:{port}")
        if endpoint:
            break
        time.sleep(0.5)

    if endpoint:
        return endpoint, {
            "mode": "launched_system_profile",
            "input": f"http://127.0.0.1:{port}",
            "autoLaunched": True,
            "launchedPid": process_ref.pid,
        }

    return "", {
        "mode": "launch_failed",
        "input": f"http://127.0.0.1:{port}",
        "autoLaunched": True,
        "launchedPid": process_ref.pid,
    }


def read_payload(args: argparse.Namespace) -> dict[str, Any]:
    raw_payload = args.json_input
    if raw_payload == "-":
        raw_payload = sys.stdin.read()
    if args.json_file:
        raw_payload = Path(args.json_file).read_text(encoding="utf-8-sig")
    if not raw_payload:
        return {}
    return json.loads(raw_payload.lstrip("\ufeff"))


def source_urls_from_payload(payload: dict[str, Any]) -> list[str]:
    urls: list[str] = []
    for source in payload.get("sources", []):
        if not isinstance(source, dict):
            continue
        platform = str(source.get("platform", "")).strip().lower()
        url = str(source.get("url", "")).strip()
        if platform == "xiaohongshu" and url:
            urls.append(url)
    return unique_strings(urls)


def failure_result(source_url: str, reason: str, warnings: list[str] | None = None) -> dict[str, Any]:
    return {
        "platform": "xiaohongshu",
        "input": {"identifier": source_url, "display_name_hint": None},
        "resolved_profile": {"nickname": "", "bio": "", "profile_url": source_url},
        "notes": [],
        "diagnostics": {
            "input_url": source_url,
            "had_xsec_token": "xsec_token=" in source_url,
            "note_count": 0,
        },
        "extraction_status": {
            "success": False,
            "partial": bool(warnings),
            "failure_reason": reason,
            "warnings": warnings or [],
        },
    }


def enrich_collection_result(result: dict[str, Any], source_url: str) -> dict[str, Any]:
    extraction_status = result.setdefault("extraction_status", {})
    diagnostics = result.setdefault("diagnostics", {})
    warnings = list(extraction_status.get("warnings") or [])
    notes = result.get("notes") or []
    note_count = len(notes) if isinstance(notes, list) else 0
    had_xsec_token = "xsec_token=" in source_url

    diagnostics["input_url"] = source_url
    diagnostics["note_count"] = note_count
    diagnostics["had_xsec_token"] = had_xsec_token

    if extraction_status.get("success") and note_count == 0:
        warnings.append(
            "The Xiaohongshu profile page opened successfully, but no public notes were extracted."
        )
        if not had_xsec_token:
            warnings.append(
                "The provided URL does not include xsec_token. "
                "For deeper extraction, paste the full profile share URL copied from the Xiaohongshu app."
            )

    extraction_status["warnings"] = unique_strings(warnings)
    extraction_status["partial"] = bool(extraction_status.get("partial")) or bool(extraction_status["warnings"])
    return result


def build_output(success: bool, **extra: Any) -> dict[str, Any]:
    payload = {"success": success}
    payload.update(extra)
    return payload


def configure_schoolmate_runtime(legacy_dir: Path, endpoint: str) -> None:
    persist_cached_endpoint(legacy_dir, endpoint)
    os.environ["PYTHONUTF8"] = "1"
    os.environ["PYTHONIOENCODING"] = "utf-8"
    os.environ["SCHOOLMATE_BROWSER_USE_CDP"] = "true"
    os.environ["SCHOOLMATE_CDP_ENDPOINT"] = endpoint

    if str(legacy_dir) not in sys.path:
        sys.path.insert(0, str(legacy_dir))


def open_login_page(legacy_dir: Path, endpoint: str, cdp_debug: dict[str, Any]) -> dict[str, Any]:
    from schoolmate.browser import eval_js, new_page  # type: ignore
    from schoolmate.xhs_auth import read_login_markers  # type: ignore

    page = new_page(XHS_LOGIN_URL, headless=False)
    try:
        page.bring_to_front()
    except Exception:
        pass
    time.sleep(1.5)

    markers = read_login_markers(page, eval_js)
    ready = bool(markers.get("ready"))
    message = (
        "已检测到小红书登录态，可以直接回到 REFUDAN 点击“我已登录，开始校验”。"
        if ready
        else "已打开真实 Chrome 小红书页面，请先在该窗口完成登录，再回到 REFUDAN 点击“我已登录，开始校验”。"
    )
    return build_output(
        True,
        action="open-login",
        ready=ready,
        markers=markers,
        message=message,
        cdp={**cdp_debug, "endpointUsed": endpoint, "legacyDir": str(legacy_dir)},
    )


def verify_login_session(legacy_dir: Path, endpoint: str, cdp_debug: dict[str, Any]) -> dict[str, Any]:
    from schoolmate.browser import close, eval_js, new_page  # type: ignore
    from schoolmate.xhs_auth import ensure_home_login_ready, format_login_markers  # type: ignore

    page = new_page(XHS_LOGIN_URL, headless=False)
    try:
        markers = ensure_home_login_ready(page, eval_js)
    finally:
        close(page)

    ready = bool(markers.get("ready"))
    if ready:
        message = "小红书登录校验通过，现在可以开始提取。"
    elif bool(markers.get("has_captcha_text")):
        message = "当前浏览器触发了小红书验证码，请先在真实 Chrome 中完成验证后再重新校验。"
    else:
        message = "尚未检测到有效的小红书登录态，请先在真实 Chrome 中完成登录。"

    return build_output(
        ready,
        action="verify-login",
        ready=ready,
        markers=markers,
        message=message,
        loginSummary=format_login_markers(markers),
        cdp={**cdp_debug, "endpointUsed": endpoint, "legacyDir": str(legacy_dir)},
    )


def collect_sources(
    legacy_dir: Path,
    endpoint: str,
    cdp_debug: dict[str, Any],
    urls: list[str],
) -> dict[str, Any]:
    from schoolmate.collectors.xhs_collector import XHSCollector  # type: ignore

    max_notes = int(str(os.environ.get("REFUDAN_XHS_MAX_NOTES", "8")).strip() or "8")
    results: list[dict[str, Any]] = []
    for source_url in urls:
        try:
            raw_result = XHSCollector().collect(source_url, max_notes=max_notes)
        except Exception as exc:  # noqa: BLE001
            raw_result = failure_result(source_url, f"collector_exception: {exc}")
        results.append(enrich_collection_result(raw_result, source_url))

    has_success = any(bool((item.get("extraction_status") or {}).get("success")) for item in results)
    message = (
        "小红书来源提取完成。"
        if has_success
        else "小红书来源提取失败，请先确认真实 Chrome 会话已登录并保持在线。"
    )
    return build_output(
        has_success,
        action="collect",
        message=message,
        results=results,
        cdp={**cdp_debug, "endpointUsed": endpoint, "legacyDir": str(legacy_dir)},
    )


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8", errors="ignore")
    parser = argparse.ArgumentParser(description="REFUDAN legacy Xiaohongshu collector bridge")
    parser.add_argument(
        "--action",
        type=str,
        default="collect",
        choices=["open-login", "verify-login", "collect"],
        help="Bridge action to run",
    )
    parser.add_argument("--json-input", type=str, help="JSON payload from the Node bridge")
    parser.add_argument("--json-file", type=str, help="Path to a JSON payload file")
    parser.add_argument("--json-output", action="store_true", help="Print machine-readable JSON")
    args = parser.parse_args()

    try:
        payload = read_payload(args)
        legacy_dir = resolve_legacy_dir()
        endpoint, cdp_debug = ensure_cdp_endpoint(
            legacy_dir,
            allow_auto_launch=args.action == "open-login",
        )
        if not endpoint:
            if args.action == "open-login":
                error_message = "无法打开可用的 Chrome DevTools 会话，请检查本机 Chrome 是否可启动。"
            elif args.action == "verify-login":
                error_message = "尚未检测到可用的小红书登录浏览器，请先点击“打开小红书登录页”。"
            else:
                error_message = "尚未检测到可用的小红书登录会话，请先打开登录页并完成登录。"
            print(
                json.dumps(
                    build_output(
                        False,
                        action=args.action,
                        error=error_message,
                        cdp={**cdp_debug, "legacyDir": str(legacy_dir)},
                    ),
                    ensure_ascii=False,
                )
            )
            return 0

        configure_schoolmate_runtime(legacy_dir, endpoint)

        if args.action == "open-login":
            output = open_login_page(legacy_dir, endpoint, cdp_debug)
        elif args.action == "verify-login":
            output = verify_login_session(legacy_dir, endpoint, cdp_debug)
        else:
            urls = source_urls_from_payload(payload)
            if not urls:
                output = build_output(
                    False,
                    action="collect",
                    error="未提供可提取的小红书主页链接。",
                    cdp={**cdp_debug, "endpointUsed": endpoint, "legacyDir": str(legacy_dir)},
                )
            else:
                output = collect_sources(legacy_dir, endpoint, cdp_debug, urls)

        print(json.dumps(output, ensure_ascii=False))
        return 0
    except Exception as exc:  # noqa: BLE001
        print(
            json.dumps(
                build_output(False, action=getattr(args, "action", "collect"), error=f"bridge_exception: {exc}"),
                ensure_ascii=False,
            )
        )
        return 0


if __name__ == "__main__":
    raise SystemExit(main())
