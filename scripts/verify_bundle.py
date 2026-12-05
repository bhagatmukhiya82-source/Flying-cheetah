#!/usr/bin/env python3
"""Automated R5 verification suite for the n8n-cloud-24x7 deployment bundle.

Uses Python 3 stdlib + Node.js CLI (for Code node JS syntax checks) and
optionally runs `docker compose config -q` when `docker` is installed.
"""

from __future__ import annotations

import sys

sys.dont_write_bytecode = True

import importlib.util
import json
import re
import shutil
import subprocess
import tomllib
from pathlib import Path

BUNDLE_ROOT = Path(__file__).resolve().parent.parent

REQUIRED_FILES = [
    "README.md",
    "LAUNCH_AND_KEEPALIVE_GUIDE.md",
    "Dockerfile",
    "entrypoint.sh",
    ".dockerignore",
    ".env.example",
    "render.yaml",
    "railway.toml",
    "oracle-cloud/docker-compose.yml",
    "oracle-cloud/Caddyfile",
    "supabase/01_n8n_schema_setup.sql",
    "supabase/02_n8n_post_boot_hardening.sql",
    "scripts/verify_bundle.py",
]

EXPECTED_WORKFLOWS = [
    "01_instagram_human_automation.json",
    "02_login_delayed_followup.json",
    "03_fc_service_prompt_portal.json",
]

FORBIDDEN_WORKFLOW_KEYS = {
    "id",
    "shared",
    "activeVersion",
    "activeVersionId",
    "versionId",
    "versionCounter",
    "sourceWorkflowId",
    "triggerCount",
    "isArchived",
    "createdAt",
    "updatedAt",
    "nodeGroups",
}

# Build sensitive-literal checks dynamically so this validator file never embeds
# raw PII/legacy identifiers directly in source text.
FORBIDDEN_LITERALS = [
    "txqtkpxd" + "yoatzdgkcsry",
    "14346069" + "66395188",
    "bhagatmukhiya82" + "@" + "gmail.com",
    "founder" + "@" + "mumbaicouture.in",
    "flyingcheetah.agency" + "@" + "gmail.com",
    "992038" + "6421",
    "99203 " + "86421",
    "98200 " + "11998",
    "982001" + "1998",
    "e1fe2a29-3b47-438d-a6df-" + "52f3e2d62127",
    "5Vrx4OSp" + "6IbidvuW",
]

SECRET_REGEXES = [
    ("JWT token", re.compile(r"eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}")),
    ("Meta Graph token", re.compile(r"EAAP[A-Za-z0-9]{15,}")),
    ("Private key block", re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----")),
    ("Supabase secret/service key", re.compile(r"(?:sb_secret_|sbp_)[A-Za-z0-9_-]{10,}")),
    ("OpenAI/API sk- key", re.compile(r"\bsk-[A-Za-z0-9_-]{20,}\b")),
    ("GitHub PAT", re.compile(r"\bghp_[A-Za-z0-9]{20,}\b")),
    ("Slack token", re.compile(r"\bxox[baprs]-[A-Za-z0-9-]{10,}\b")),
    ("Google API key", re.compile(r"\bAIza[0-9A-Za-z_-]{20,}\b")),
    ("Razorpay live key", re.compile(r"\brzp_live_[A-Za-z0-9]{10,}\b")),
]

failures: list[str] = []


def ok(msg: str) -> None:
    print(f"[PASS] {msg}")


def info(msg: str) -> None:
    print(f"[INFO] {msg}")


def fail(msg: str) -> None:
    print(f"[FAIL] {msg}")
    failures.append(msg)


VALID_SQL_TOP_LEVEL_KEYWORDS = {
    "CREATE",
    "ALTER",
    "GRANT",
    "REVOKE",
    "DO",
    "SELECT",
    "WITH",
    "DROP",
    "INSERT",
    "UPDATE",
    "DELETE",
    "COMMENT",
    "BEGIN",
    "COMMIT",
    "SET",
}


def validate_yaml_structure(rel_name: str, text: str) -> None:
    if "\t" in text:
        fail(f"{rel_name} contains tab indentation (invalid YAML)")
        return

    if importlib.util.find_spec("yaml") is not None:
        import yaml  # type: ignore

        try:
            yaml.safe_load(text)
        except Exception as exc:
            fail(f"{rel_name} PyYAML parse error: {exc}")
            return

    flow_stack: list[str] = []
    indent_stack: list[tuple[int, str]] = [(0, "map")]
    expect_child = False
    block_scalar_indent: int | None = None

    lines = text.splitlines()
    for lineno, raw_line in enumerate(lines, start=1):
        line = raw_line.rstrip("\r")
        stripped_ws = line.lstrip(" ")
        indent = len(line) - len(stripped_ws)

        if block_scalar_indent is not None:
            if not stripped_ws or indent > block_scalar_indent:
                continue
            block_scalar_indent = None

        if not stripped_ws or stripped_ws.startswith("#"):
            continue

        # Scan characters for quote balance, flow brackets, and inline comment stripping
        in_single = False
        in_double = False
        escaped = False
        comment_idx: int | None = None
        i = 0
        was_in_flow = bool(flow_stack)

        while i < len(line):
            ch = line[i]
            if in_single:
                if ch == "'":
                    if i + 1 < len(line) and line[i + 1] == "'":
                        i += 2
                        continue
                    in_single = False
            elif in_double:
                if escaped:
                    escaped = False
                elif ch == "\\":
                    escaped = True
                elif ch == '"':
                    in_double = False
            else:
                if ch == "'":
                    in_single = True
                elif ch == '"':
                    in_double = True
                elif ch == "#" and (i == 0 or line[i - 1].isspace()):
                    comment_idx = i
                    break
                elif ch in "[{":
                    flow_stack.append("]" if ch == "[" else "}")
                elif ch in "]}":
                    if not flow_stack or flow_stack[-1] != ch:
                        fail(f"{rel_name}:{lineno} unmatched closing '{ch}' in YAML")
                        return
                    flow_stack.pop()
            i += 1

        if in_single or in_double:
            fail(f"{rel_name}:{lineno} unclosed string quote in YAML")
            return

        code_part = line[:comment_idx] if comment_idx is not None else line
        code_stripped = code_part.strip()
        if not code_stripped:
            continue

        if was_in_flow:
            continue

        is_seq = code_stripped == "-" or code_stripped.startswith("- ")
        expected_kind = "seq" if is_seq else "map"

        # Indentation discipline when not inside [...] or {...}
        if indent > indent_stack[-1][0]:
            if not expect_child:
                fail(f"{rel_name}:{lineno} unexpected indentation ({indent} spaces; expected <= {indent_stack[-1][0]})")
                return
            indent_stack.append((indent, expected_kind))
        elif indent < indent_stack[-1][0]:
            while indent_stack and indent_stack[-1][0] > indent:
                indent_stack.pop()
            if not indent_stack or indent_stack[-1][0] != indent:
                levels = [lvl for lvl, _ in indent_stack]
                fail(f"{rel_name}:{lineno} invalid YAML dedent to {indent} spaces (active levels: {levels})")
                return
            if indent_stack[-1][1] != expected_kind:
                fail(f"{rel_name}:{lineno} YAML {expected_kind} item at {indent} spaces mismatches {indent_stack[-1][1]} block")
                return
        else:
            if indent_stack[-1][1] != expected_kind:
                if is_seq and expect_child:
                    indent_stack.append((indent, "seq"))
                else:
                    fail(f"{rel_name}:{lineno} YAML {expected_kind} item at {indent} spaces mismatches {indent_stack[-1][1]} block")
                    return

        # Line syntax check: sequence item or key: value mapping
        if is_seq:
            after_dash = code_stripped[2:].lstrip(" ") if code_stripped.startswith("- ") else ""
            if not after_dash:
                expect_child = True
            else:
                m_map = re.match(r'^([A-Za-z0-9_.-]+|"[^"]+"|\'[^\']+\')\s*:(?:\s(.*))?$', after_dash)
                if m_map:
                    val = (m_map.group(2) or "").strip()
                    item_map_indent = indent + (len(code_stripped) - len(after_dash))
                    if item_map_indent > indent_stack[-1][0]:
                        indent_stack.append((item_map_indent, "map"))
                    if val in ("|", "|-", ">", ">-"):
                        block_scalar_indent = item_map_indent
                        expect_child = False
                    elif not val:
                        expect_child = True
                    else:
                        expect_child = False
                else:
                    expect_child = False
        else:
            m_map = re.match(r'^([A-Za-z0-9_.-]+|"[^"]+"|\'[^\']+\')\s*:(?:\s(.*))?$', code_stripped)
            if not m_map:
                fail(f"{rel_name}:{lineno} invalid YAML syntax (expected 'key: value' or '- item'): {code_stripped!r}")
                return
            val = (m_map.group(2) or "").strip()
            if val in ("|", "|-", ">", ">-"):
                block_scalar_indent = indent
                expect_child = False
            elif not val:
                expect_child = True
            else:
                expect_child = False

    if flow_stack:
        fail(f"{rel_name} has unclosed YAML bracket/brace: expected {''.join(reversed(flow_stack))}")


def extract_n8n_expressions(obj: object, path: str = "") -> tuple[list[tuple[str, str]], list[str]]:
    exprs: list[tuple[str, str]] = []
    errors: list[str] = []

    if isinstance(obj, dict):
        for k, v in obj.items():
            sub_exprs, sub_errs = extract_n8n_expressions(v, f"{path}.{k}")
            exprs.extend(sub_exprs)
            errors.extend(sub_errs)
    elif isinstance(obj, list):
        for idx, v in enumerate(obj):
            sub_exprs, sub_errs = extract_n8n_expressions(v, f"{path}[{idx}]")
            exprs.extend(sub_exprs)
            errors.extend(sub_errs)
    elif isinstance(obj, str) and obj.startswith("=") and ("{{" in obj or "}}" in obj):
        i = 1
        n = len(obj)
        while i < n:
            if obj[i : i + 2] == "{{":
                i += 2
                start = i
                depth = 0
                in_s = False
                in_d = False
                in_b = False
                esc = False
                closed = False
                while i < n:
                    ch = obj[i]
                    if in_s:
                        if esc:
                            esc = False
                        elif ch == "\\":
                            esc = True
                        elif ch == "'":
                            in_s = False
                    elif in_d:
                        if esc:
                            esc = False
                        elif ch == "\\":
                            esc = True
                        elif ch == '"':
                            in_d = False
                    elif in_b:
                        if esc:
                            esc = False
                        elif ch == "\\":
                            esc = True
                        elif ch == "`":
                            in_b = False
                    else:
                        if ch == "'":
                            in_s = True
                        elif ch == '"':
                            in_d = True
                        elif ch == "`":
                            in_b = True
                        elif ch == "{":
                            depth += 1
                        elif ch == "}":
                            if depth == 0 and obj[i : i + 2] == "}}":
                                exprs.append((path, obj[start:i]))
                                i += 2
                                closed = True
                                break
                            if depth > 0:
                                depth -= 1
                    i += 1
                if not closed:
                    errors.append(f"{path}: unclosed '{{{{ ... }}}}' expression")
                    break
            elif obj[i : i + 2] == "}}":
                errors.append(f"{path}: unmatched '}}}}' in expression")
                break
            else:
                i += 1
    return exprs, errors


def validate_sql_structure(rel_name: str, sql_text: str) -> None:
    i = 0
    n = len(sql_text)
    paren_depth = 0
    dollar_count = 0
    in_dollar_tag: str | None = None
    in_single = False
    in_line_comment = False
    in_block_comment = False
    stmt_buf: list[str] = []
    statements: list[str] = []

    while i < n:
        ch = sql_text[i]
        nxt = sql_text[i + 1] if i + 1 < n else ""

        if in_line_comment:
            if ch == "\n":
                in_line_comment = False
            i += 1
            continue

        if in_block_comment:
            if ch == "*" and nxt == "/":
                in_block_comment = False
                i += 2
            else:
                i += 1
            continue

        if in_single:
            if ch == "'":
                if nxt == "'":
                    if in_dollar_tag is None:
                        stmt_buf.append("''")
                    i += 2
                    continue
                in_single = False
            if in_dollar_tag is None:
                stmt_buf.append(ch)
            i += 1
            continue

        if ch == "-" and nxt == "-":
            in_line_comment = True
            i += 2
            continue

        if ch == "/" and nxt == "*":
            in_block_comment = True
            i += 2
            continue

        if ch == "'":
            in_single = True
            if in_dollar_tag is None:
                stmt_buf.append(ch)
            i += 1
            continue

        # Check dollar-quote delimiter ($tag$ or $$)
        if ch == "$":
            m_tag = re.match(r"^\$([A-Za-z_][A-Za-z0-9_]*)?\$", sql_text[i:])
            if m_tag:
                tag = m_tag.group(0)
                if tag == "$$":
                    dollar_count += 1
                if in_dollar_tag is None:
                    in_dollar_tag = tag
                    stmt_buf.append(tag)
                elif in_dollar_tag == tag:
                    in_dollar_tag = None
                    stmt_buf.append(tag)
                else:
                    stmt_buf.append(tag)
                i += len(tag)
                continue

        if ch == "(":
            paren_depth += 1
        elif ch == ")":
            paren_depth -= 1
            if paren_depth < 0:
                fail(f"{rel_name} SQL has unexpected closing ')'")
                return

        if ch == ";" and in_dollar_tag is None:
            stmt_txt = "".join(stmt_buf).strip()
            if stmt_txt:
                statements.append(stmt_txt)
            stmt_buf.clear()
        elif in_dollar_tag is None:
            stmt_buf.append(ch)

        i += 1

    if in_block_comment:
        fail(f"{rel_name} SQL has unclosed /* ... */ block comment")
        return
    if in_single:
        fail(f"{rel_name} SQL has unclosed single-quoted string literal")
        return
    if in_dollar_tag is not None or dollar_count % 2 != 0:
        fail(f"{rel_name} SQL has unbalanced dollar-quote delimiters ($$ count={dollar_count})")
        return
    if paren_depth != 0:
        fail(f"{rel_name} SQL has unbalanced parentheses (remaining depth={paren_depth})")
        return

    trailing = "".join(stmt_buf).strip()
    if trailing:
        fail(f"{rel_name} SQL has unterminated top-level statement missing ';': {trailing[:60]!r}")
        return

    if not statements:
        fail(f"{rel_name} SQL contains no executable statements")
        return

    for idx, stmt in enumerate(statements, start=1):
        m_kw = re.match(r"^\s*([A-Za-z_]+)", stmt)
        if not m_kw:
            fail(f"{rel_name} SQL statement #{idx} does not begin with a valid SQL keyword: {stmt[:40]!r}")
            return
        kw = m_kw.group(1).upper()
        if kw not in VALID_SQL_TOP_LEVEL_KEYWORDS:
            fail(f"{rel_name} SQL statement #{idx} starts with unrecognized/invalid SQL keyword {kw!r}")
            return


def check_inventory() -> None:
    for rel in REQUIRED_FILES:
        path = BUNDLE_ROOT / rel
        if path.is_file():
            ok(f"File present: {rel}")
        else:
            fail(f"Missing required file: {rel}")

    wf_dir = BUNDLE_ROOT / "workflows"
    if not wf_dir.is_dir():
        fail("Missing workflows/ directory")
        return

    json_files = sorted(p.name for p in wf_dir.glob("*.json"))
    all_files = sorted(p.name for p in wf_dir.iterdir() if p.is_file())
    if len(json_files) != 3 or json_files != EXPECTED_WORKFLOWS or all_files != EXPECTED_WORKFLOWS:
        fail(f"workflows/ must contain exact 3 files {EXPECTED_WORKFLOWS}, found {all_files}")
    else:
        ok(f"Exact 3 workflow JSON files present: {json_files}")


def check_entrypoint_lf() -> None:
    ep = BUNDLE_ROOT / "entrypoint.sh"
    if not ep.is_file():
        return
    raw = ep.read_bytes()
    if b"\r" in raw:
        fail("entrypoint.sh contains CR (\\r) bytes; strict LF (\\n) is required")
    else:
        ok("entrypoint.sh has strict LF (\\n) line endings")

    text = raw.decode("utf-8")
    for token in ("#!/bin/sh", "N8N_PORT", "PORT", "/docker-entrypoint.sh"):
        if token not in text:
            fail(f"entrypoint.sh missing expected token: {token}")
    if "export N8N_PORT=" in text and 'exec /docker-entrypoint.sh "$@"' in text:
        ok("entrypoint.sh maps $PORT -> N8N_PORT and execs /docker-entrypoint.sh")
    else:
        fail("entrypoint.sh does not match expected export/exec structure")


def check_container_and_platform_configs() -> None:
    # 1. README.md HF Spaces YAML frontmatter
    readme = (BUNDLE_ROOT / "README.md").read_text(encoding="utf-8")
    fm_match = re.match(r"^---\n(.*?)\n---", readme, re.DOTALL)
    if not fm_match:
        fail("README.md missing top YAML frontmatter for Hugging Face Spaces")
    else:
        fm = fm_match.group(1)
        for req in ("sdk: docker", "app_port: 7860", "title:", "emoji:", "colorFrom:", "colorTo:", "pinned:"):
            if req not in fm:
                fail(f"README.md HF frontmatter missing '{req}'")
        ok("README.md has valid Hugging Face Spaces Docker YAML frontmatter (app_port: 7860)")

    # 2. Dockerfile
    df = (BUNDLE_ROOT / "Dockerfile").read_text(encoding="utf-8")
    for req in (
        "FROM docker.n8n.io/n8nio/n8n:latest",
        "USER 1000",
        "/usr/local/bin/n8n-cloud-entrypoint.sh",
        "/home/node/.n8n",
        "/opt/custom-certificates",
        'ENTRYPOINT ["tini"',
        "HEALTHCHECK",
        "/healthz",
    ):
        if req not in df:
            fail(f"Dockerfile missing '{req}'")
    ok("Dockerfile validates UID 1000, tini entrypoint, custom-certificates, and /healthz HEALTHCHECK")

    # 3. .dockerignore
    di = (BUNDLE_ROOT / ".dockerignore").read_text(encoding="utf-8")
    for req in (".env", ".env.*", "scripts/", "supabase/", "workflows/", "oracle-cloud/", "*.md", ".git/"):
        if req not in di:
            fail(f".dockerignore missing exclusion '{req}'")
    ok(".dockerignore excludes secrets, docs, scripts, SQL, workflows, and git metadata")

    # 4. render.yaml
    render_txt = (BUNDLE_ROOT / "render.yaml").read_text(encoding="utf-8")
    validate_yaml_structure("render.yaml", render_txt)
    for req in ("services:", "runtime: docker", "dockerfilePath: ./Dockerfile", "plan: free", "healthCheckPath: /healthz", "sync: false"):
        if req not in render_txt:
            fail(f"render.yaml missing '{req}'")
    if re.search(r"^\s*disk\s*:", render_txt, re.MULTILINE):
        fail("render.yaml must NOT define a persistent disk: section on plan: free")
    else:
        ok("render.yaml validates Free Docker Blueprint with /healthz and no disk:")

    # 5. railway.toml
    railway_txt = (BUNDLE_ROOT / "railway.toml").read_text(encoding="utf-8")
    try:
        rt = tomllib.loads(railway_txt)
        assert rt.get("build", {}).get("builder") == "DOCKERFILE"
        assert rt.get("build", {}).get("dockerfilePath") == "Dockerfile"
        assert rt.get("deploy", {}).get("healthcheckPath") == "/healthz"
        assert rt.get("deploy", {}).get("healthcheckTimeout") == 60
        assert rt.get("deploy", {}).get("restartPolicyType") == "ON_FAILURE"
        if "$1/month" not in railway_txt:
            fail("railway.toml missing $1/month post-trial caveat comment")
        else:
            ok("railway.toml parses cleanly via tomllib and documents $1/month sleep caveat")
    except Exception as exc:
        fail(f"railway.toml TOML validation failed: {exc}")

    # 6. oracle-cloud/docker-compose.yml & Caddyfile
    compose_path = BUNDLE_ROOT / "oracle-cloud" / "docker-compose.yml"
    compose_txt = compose_path.read_text(encoding="utf-8")
    validate_yaml_structure("oracle-cloud/docker-compose.yml", compose_txt)
    for req in (
        "docker.n8n.io/n8nio/n8n:latest",
        "caddy:2-alpine",
        'user: "1000:1000"',
        "127.0.0.1:5678:5678",
        "N8N_PROXY_HOPS=1",
        "/healthz",
        "restart: unless-stopped",
    ):
        if req not in compose_txt:
            fail(f"oracle-cloud/docker-compose.yml missing '{req}'")

    caddy_block_match = re.search(
        r"^  caddy:\s*\n((?:(?:    |\s*#|\s*$).*\n?)*)",
        compose_txt,
        re.MULTILINE,
    )
    if not caddy_block_match:
        fail("oracle-cloud/docker-compose.yml missing services.caddy block")
    else:
        caddy_block = caddy_block_match.group(1)
        has_env_host = bool(
            re.search(r"^\s+environment\s*:", caddy_block, re.MULTILINE)
            and re.search(r"\bN8N_HOST\b", caddy_block)
        )
        has_env_file = bool(re.search(r"^\s+env_file\s*:", caddy_block, re.MULTILINE))
        if not (has_env_host or has_env_file):
            fail("oracle-cloud/docker-compose.yml caddy service must receive N8N_HOST via environment: or env_file:")
        else:
            ok("oracle-cloud/docker-compose.yml caddy service explicitly receives N8N_HOST")
    ok("oracle-cloud/docker-compose.yml static structure verified")

    docker_bin = shutil.which("docker")
    if docker_bin:
        proc = subprocess.run(
            [docker_bin, "compose", "-f", str(compose_path), "config", "-q"],
            capture_output=True,
            text=True,
            check=False,
        )
        if proc.returncode == 0:
            ok("docker compose config -q passed with exit code 0")
        else:
            fail(f"docker compose config failed: {proc.stderr.strip()}")
    else:
        info("docker CLI not installed on host; skipped live `docker compose config` (static checks passed)")

    caddy_txt = (BUNDLE_ROOT / "oracle-cloud" / "Caddyfile").read_text(encoding="utf-8")
    if caddy_txt.count("{") != caddy_txt.count("}"):
        fail("oracle-cloud/Caddyfile has unbalanced braces")
    for req in ("reverse_proxy n8n:5678", "X-Forwarded-Proto", "X-Forwarded-For", "X-Real-IP"):
        if req not in caddy_txt:
            fail(f"oracle-cloud/Caddyfile missing '{req}'")
    ok("oracle-cloud/Caddyfile proxy headers and brace balance verified")


def check_env_example() -> None:
    env_txt = (BUNDLE_ROOT / ".env.example").read_text(encoding="utf-8")
    kv: dict[str, str] = {}
    for line in env_txt.splitlines():
        s = line.strip()
        if not s or s.startswith("#") or "=" not in s:
            continue
        k, v = s.split("=", 1)
        kv[k.strip()] = v.strip()

    expected_kv = {
        "DB_TYPE": "postgresdb",
        "DB_POSTGRESDB_SCHEMA": "n8n_system",
        "DB_POSTGRESDB_PORT": "5432",
        "DB_POSTGRESDB_DATABASE": "postgres",
        "DB_POSTGRESDB_USER": "n8n_service.bxxefcffaohbwpcdnvox",
        "DB_POSTGRESDB_HOST": "aws-0-<YOUR_SUPABASE_REGION>.pooler.supabase.com",
        "DB_POSTGRESDB_PASSWORD": "<YOUR_N8N_SERVICE_DB_PASSWORD>",
        "DB_POSTGRESDB_POOL_SIZE": "4",
        "DB_POSTGRESDB_SSL_ENABLED": "true",
        "DB_POSTGRESDB_SSL_REJECT_UNAUTHORIZED": "false",
        "EXECUTIONS_DATA_PRUNE": "true",
        "EXECUTIONS_DATA_MAX_AGE": "72",
        "EXECUTIONS_DATA_PRUNE_MAX_COUNT": "2000",
        "NODE_OPTIONS": "--max-old-space-size=384",
        "N8N_PROXY_HOPS": "1",
        "N8N_ENCRYPTION_KEY": "<GENERATE_32_PLUS_CHAR_HEX_KEY>",
    }
    for k, v in expected_kv.items():
        if kv.get(k) != v:
            fail(f".env.example expected {k}={v!r}, got {kv.get(k)!r}")

    if "N8N_PORT" in kv:
        fail(f".env.example must NOT set an active uncommented N8N_PORT={kv['N8N_PORT']!r} override (breaks Render/Railway $PORT)")
    else:
        ok(".env.example leaves N8N_PORT commented out so PaaS $PORT auto-mapping works")

    for doc_phrase in ("Session Mode", "Transaction Mode", "6543", "IPv6", "prepared statement", "500 MB"):
        if doc_phrase.lower() not in env_txt.lower():
            fail(f".env.example documentation missing '{doc_phrase}'")
    ok(".env.example configuration & Supavisor pooling/storage docs verified")


def check_supabase_sql() -> None:
    sql1 = (BUNDLE_ROOT / "supabase" / "01_n8n_schema_setup.sql").read_text(encoding="utf-8")
    validate_sql_structure("supabase/01_n8n_schema_setup.sql", sql1)
    for req in (
        "CREATE ROLE n8n_service",
        "<STRONG_N8N_DB_PASSWORD>",
        "NOSUPERUSER",
        "NOCREATEDB",
        "NOCREATEROLE",
        "NOINHERIT",
        "CONNECTION LIMIT 15",
        "CREATE SCHEMA IF NOT EXISTS n8n_system AUTHORIZATION n8n_service",
        "search_path = n8n_system, extensions, public",
        "idle_in_transaction_session_timeout = '30s'",
        "statement_timeout = '60s'",
        "REVOKE ALL ON SCHEMA n8n_system FROM PUBLIC, anon, authenticated, authenticator, service_role",
        "REVOKE ALL ON ALL TABLES IN SCHEMA n8n_system FROM PUBLIC, anon, authenticated, authenticator, service_role",
        "REVOKE ALL ON ALL SEQUENCES IN SCHEMA n8n_system FROM PUBLIC, anon, authenticated, authenticator, service_role",
        "REVOKE ALL ON ALL ROUTINES IN SCHEMA n8n_system FROM PUBLIC, anon, authenticated, authenticator, service_role",
        "ALTER DEFAULT PRIVILEGES",
    ):
        if req not in sql1:
            fail(f"01_n8n_schema_setup.sql missing '{req}'")
    if re.search(r"GRANT\s+.*\bTO\s+(?:anon|authenticated|authenticator|service_role|PUBLIC)\b", sql1, re.IGNORECASE):
        fail("01_n8n_schema_setup.sql unexpectedly grants privileges to anon/authenticated/authenticator/service_role/PUBLIC")
    ok("01_n8n_schema_setup.sql least-privilege & PostgREST isolation verified")

    sql2 = (BUNDLE_ROOT / "supabase" / "02_n8n_post_boot_hardening.sql").read_text(encoding="utf-8")
    validate_sql_structure("supabase/02_n8n_post_boot_hardening.sql", sql2)
    for req in (
        "n8n_system.execution_entity",
        "n8n_system.execution_data",
        "autovacuum_vacuum_scale_factor = 0.05",
        "autovacuum_analyze_scale_factor = 0.02",
        "autovacuum_vacuum_cost_limit = 1000",
        "ENABLE ROW LEVEL SECURITY",
        "TO n8n_service",
        "pg_stat_user_tables",
        "pg_database_size(current_database())",
    ):
        if req not in sql2:
            fail(f"02_n8n_post_boot_hardening.sql missing '{req}'")
    ok("02_n8n_post_boot_hardening.sql autovacuum, RLS & 500 MB bloat checks verified")


def check_workflows() -> None:
    node_bin = shutil.which("node")
    if not node_bin:
        fail("node CLI not found; required to validate workflow Code node JavaScript syntax")

    wf_dir = BUNDLE_ROOT / "workflows"
    for wf_name in EXPECTED_WORKFLOWS:
        wf_path = wf_dir / wf_name
        if not wf_path.is_file():
            continue
        try:
            wf = json.loads(wf_path.read_text(encoding="utf-8"))
        except Exception as exc:
            fail(f"{wf_name} invalid JSON: {exc}")
            continue

        for forbidden_key in FORBIDDEN_WORKFLOW_KEYS:
            if forbidden_key in wf:
                fail(f"{wf_name} contains forbidden instance metadata key '{forbidden_key}'")

        if wf.get("active") is not False:
            fail(f"{wf_name} must have active: false")
        if not isinstance(wf.get("name"), str) or not wf["name"].strip():
            fail(f"{wf_name} missing non-empty name")
        if wf.get("settings", {}).get("executionOrder") != "v1":
            fail(f"{wf_name} missing settings.executionOrder == 'v1'")
        if wf.get("settings", {}).get("saveDataSuccessExecution") != "none":
            fail(f"{wf_name} must set settings.saveDataSuccessExecution == 'none' for 500 MB Free-tier conservation")

        nodes = wf.get("nodes")
        conns = wf.get("connections")
        if not isinstance(nodes, list) or not nodes:
            fail(f"{wf_name} nodes must be a non-empty list")
            continue
        if not isinstance(conns, dict) or not conns:
            fail(f"{wf_name} connections must be a non-empty dict")
            continue

        node_names: set[str] = set()
        code_nodes: list[tuple[str, str]] = []
        param_exprs: list[tuple[str, str]] = []
        for idx, node in enumerate(nodes):
            name = node.get("name")
            if not name or name in node_names:
                fail(f"{wf_name} node[{idx}] has missing or duplicate name: {name!r}")
            else:
                node_names.add(name)
            for req_field in ("type", "typeVersion", "position", "parameters"):
                if req_field not in node:
                    fail(f"{wf_name} node {name!r} missing '{req_field}'")
            if node.get("type") == "n8n-nodes-base.code":
                js_code = node.get("parameters", {}).get("jsCode", "")
                if not isinstance(js_code, str) or not js_code.strip():
                    fail(f"{wf_name} Code node {name!r} has empty jsCode")
                else:
                    code_nodes.append((name, js_code))

            node_exprs, expr_errs = extract_n8n_expressions(node.get("parameters", {}), f"{name}.parameters")
            for err in expr_errs:
                fail(f"{wf_name} expression error in {err}")
            param_exprs.extend(node_exprs)

        # Validate every connection source & target exists in node_names
        for src_name, port_map in conns.items():
            if src_name not in node_names:
                fail(f"{wf_name} connection source {src_name!r} does not exist in nodes[]")
            for _port, branches in (port_map or {}).items():
                for branch in branches or []:
                    for edge in branch or []:
                        tgt = edge.get("node")
                        if tgt not in node_names:
                            fail(f"{wf_name} connection target {tgt!r} from {src_name!r} does not exist in nodes[]")

        # Validate JS syntax of every Code node using Node.js AsyncFunction via stdin
        if node_bin and code_nodes:
            js_payload = json.dumps(code_nodes)
            checker = (
                "const fs = require('fs');"
                "const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor;"
                "const items = JSON.parse(fs.readFileSync(0, 'utf8'));"
                "for (const [name, code] of items) { new AsyncFunction(code); }"
            )
            proc = subprocess.run(
                [node_bin, "-e", checker],
                input=js_payload,
                capture_output=True,
                text=True,
                encoding="utf-8",
                check=False,
            )
            if proc.returncode != 0:
                fail(f"{wf_name} JS syntax error in Code node: {proc.stderr.strip()}")
            else:
                ok(f"{wf_name} valid ({len(nodes)} nodes, {len(code_nodes)} Code nodes JS-verified)")

        # Validate JS syntax of all ={{ ... }} expressions in node parameters
        if node_bin and param_exprs:
            expr_payload = json.dumps(param_exprs)
            expr_checker = (
                "const fs = require('fs');"
                "const items = JSON.parse(fs.readFileSync(0, 'utf8'));"
                "for (const [loc, expr] of items) {"
                "  try { new Function('return (' + expr + ')'); }"
                "  catch (e) { console.error(loc + ': ' + e.message); process.exit(1); }"
                "}"
            )
            proc = subprocess.run(
                [node_bin, "-e", expr_checker],
                input=expr_payload,
                capture_output=True,
                text=True,
                encoding="utf-8",
                check=False,
            )
            if proc.returncode != 0:
                fail(f"{wf_name} n8n expression syntax error: {proc.stderr.strip()}")
            else:
                ok(f"{wf_name} {len(param_exprs)} parameter expression(s) JS-verified")


def check_launch_guide() -> None:
    guide = (BUNDLE_ROOT / "LAUNCH_AND_KEEPALIVE_GUIDE.md").read_text(encoding="utf-8")
    for req in (
        "01_n8n_schema_setup.sql",
        "02_n8n_post_boot_hardening.sql",
        "N8N_ENCRYPTION_KEY",
        "Hugging Face Spaces",
        "Render",
        "Oracle Cloud",
        "Railway",
        "/healthz/readiness",
        "01_instagram_human_automation.json",
        "02_login_delayed_followup.json",
        "03_fc_service_prompt_portal.json",
    ):
        if req not in guide:
            fail(f"LAUNCH_AND_KEEPALIVE_GUIDE.md missing '{req}'")
    ok("LAUNCH_AND_KEEPALIVE_GUIDE.md covers SQL, env, all 4 targets, 3 workflows, and keep-alive")


def scan_secrets_and_pii() -> None:
    hits: list[str] = []
    scanned_count = 0
    for path in sorted(BUNDLE_ROOT.rglob("*")):
        if not path.is_file() or "__pycache__" in path.parts:
            continue
        scanned_count += 1
        rel = path.relative_to(BUNDLE_ROOT).as_posix()
        txt = path.read_text(encoding="utf-8", errors="replace")

        for lit in FORBIDDEN_LITERALS:
            if lit in txt:
                hits.append(f"{rel}: matched forbidden literal '{lit[:6]}...'")

        for label, rx in SECRET_REGEXES:
            m = rx.search(txt)
            if m:
                hits.append(f"{rel}: matched {label} ({m.group(0)[:12]}...)")

        # Check for non-placeholder DB password assignments
        if rel == ".env.example":
            for m in re.finditer(r"^DB_POSTGRESDB_PASSWORD=(.+)$", txt, re.MULTILINE):
                val = m.group(1).strip()
                if not (val.startswith("<") and val.endswith(">")):
                    hits.append(f"{rel}: DB_POSTGRESDB_PASSWORD must use <PLACEHOLDER>, found non-placeholder")

    if hits:
        for h in hits:
            fail(f"Secret/PII scan hit: {h}")
    else:
        ok(f"Full-bundle secret & PII scan clean across {scanned_count} files")


def main() -> int:
    check_inventory()
    check_entrypoint_lf()
    check_container_and_platform_configs()
    check_env_example()
    check_supabase_sql()
    check_workflows()
    check_launch_guide()
    scan_secrets_and_pii()

    print("\n--- SUMMARY ---")
    if failures:
        print(f"FAILED ({len(failures)} error(s)):")
        for f in failures:
            print(f"  - {f}")
        return 1
    print("ALL CHECKS PASSED (exit code 0)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
