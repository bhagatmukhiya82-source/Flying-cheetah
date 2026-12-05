---
title: n8n Cloud 24x7 (Flying Cheetah)
emoji: ⚡
colorFrom: yellow
colorTo: orange
sdk: docker
app_port: 7860
pinned: false
---

# n8n Cloud 24x7 — Multi-Target ₹0/Month Deployment Bundle

Production-grade, ₹0/month 24/7 deployment bundle for **official n8n (`docker.n8n.io/n8nio/n8n:latest`)** backed by **Supabase PostgreSQL** (`https://bxxefcffaohbwpcdnvox.supabase.co`) in an isolated, PostgREST-hidden schema (`n8n_system`), pre-packaged with the 3 sanitized **Flying Cheetah** automation workflows.

## Architecture Overview

- **Container Runtime (`Dockerfile`, `entrypoint.sh`, `.dockerignore`)**:
  - Non-root `UID 1000` (`node`) wrapper around `docker.n8n.io/n8nio/n8n:latest` preserving `tini` signal handling.
  - POSIX `entrypoint.sh` (strict LF) maps dynamic platform `$PORT` (Render, Railway, HF Spaces) to `N8N_PORT` and delegates to `/docker-entrypoint.sh`.
  - Built-in `/healthz` Docker `HEALTHCHECK` and `NODE_OPTIONS=--max-old-space-size=384` memory guard for 512 MB free-tier containers.
- **Multi-Target Cloud Support**:
  - **Hugging Face Spaces (Docker SDK)**: Configured via this `README.md` YAML frontmatter (`sdk: docker`, `app_port: 7860`) + UID `1000` compatibility.
  - **Render Free Web Service**: `render.yaml` (`runtime: docker`, `plan: free`, `healthCheckPath: /healthz`, ephemeral disk).
  - **Oracle Cloud Always Free**: `oracle-cloud/docker-compose.yml` + `oracle-cloud/Caddyfile` (`n8n` + `caddy:2-alpine` automatic Let's Encrypt TLS & WebSocket reverse proxy).
  - **Railway**: `railway.toml` (`builder = "DOCKERFILE"`, `/healthz` check, with explicit post-trial $1/month credit & idle-sleep caveat).
- **Supabase PostgreSQL Isolation (`supabase/`, `.env.example`)**:
  - Connects over **Supavisor Session Mode** (IPv4, port `5432`, user `n8n_service.bxxefcffaohbwpcdnvox`) so both IPv4-only PaaS containers and n8n's prepared statements work reliably.
  - `supabase/01_n8n_schema_setup.sql`: Least-privilege `n8n_service` role, isolated `n8n_system` schema, `30s` idle-in-transaction / `60s` statement timeouts, and full `REVOKE ALL` from `PUBLIC`, `anon`, `authenticated`, and `authenticator` so `n8n_system` is never exposed on the PostgREST Data API.
  - `supabase/02_n8n_post_boot_hardening.sql`: Post-first-boot aggressive autovacuum on `execution_entity` / `execution_data`, defense-in-depth RLS, and 500 MB Free-tier storage & bloat diagnostics.
  - Aggressive pruning defaults (`EXECUTIONS_DATA_PRUNE=true`, `EXECUTIONS_DATA_MAX_AGE=72`, `EXECUTIONS_DATA_PRUNE_MAX_COUNT=2000`).
- **Sanitized Flying Cheetah Workflows (`workflows/`)**:
  1. `01_instagram_human_automation.json` — Human-Like Instagram DM & Reel Automation Engine (24 nodes)
  2. `02_login_delayed_followup.json` — User Login 5-Min Delayed WhatsApp Follow-up Chatbot (5 nodes)
  3. `03_fc_service_prompt_portal.json` — Executive AI Service Recommender & Sales Prompt Engine (5 nodes)

## Quick Start & Verification

- Follow **`LAUNCH_AND_KEEPALIVE_GUIDE.md`** for the 2-minute setup, deployment, workflow import, and 24/7 ₹0/month keep-alive instructions.
- Run automated bundle validation before deploying:
  ```bash
  python scripts/verify_bundle.py
  ```
