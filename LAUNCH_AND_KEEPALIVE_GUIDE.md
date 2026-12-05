# 2-Minute Launch & ₹0/Month 24/7 Keep-Alive Guide

This guide takes you from zero to a live **n8n** instance running on **Supabase PostgreSQL (`https://bxxefcffaohbwpcdnvox.supabase.co`, schema `n8n_system`)** with all **3 Flying Cheetah workflows** imported and protected by ₹0/month keep-alive monitoring.

---

## Step 1 (0:00–0:45) — Initialize Supabase Schema `n8n_system`

1. Open **Supabase Dashboard** for project **`bxxefcffaohbwpcdnvox`** -> click **Connect** (top bar) -> select **Session pooler**.
   - Copy the **Session pooler** hostname (format: `aws-0-<REGION>.pooler.supabase.com`, port **`5432`**).
   - **Do NOT use Direct Connection (`db.bxxefcffaohbwpcdnvox.supabase.co:5432`)**: Direct DB is IPv6-only on Supabase Free tier and fails with `ENETUNREACH` on IPv4-only PaaS hosts (Render Free, Hugging Face Spaces, Railway).
   - **Do NOT use Transaction Pooler (port `6543`)**: Transaction mode breaks n8n TypeORM/pg named prepared statements (`ERROR: prepared statement "..." does not exist`).
2. Open **SQL Editor** in Supabase Dashboard, paste **`supabase/01_n8n_schema_setup.sql`**, replace `<STRONG_N8N_DB_PASSWORD>` with a strong random password, and click **Run**.
3. Verify the query output at the bottom confirms:
   - `n8n_service` role exists with `rolsuper = false`, `rolconnlimit = 15`.
   - `n8n_system` schema is owned by `n8n_service`.
   - `authenticator` `rolconfig` (`pgrst.db_schemas`) does **NOT** contain `n8n_system`.
4. Double-check **Project Settings -> Data API -> Exposed schemas** and confirm `n8n_system` is **NOT** checked.

---

## Step 2 (0:45–1:10) — Generate Keys & Prepare Environment Variables

Generate two 64-character hex secrets locally (do **not** reuse defaults):

```bash
python -c "import secrets; print('N8N_ENCRYPTION_KEY=' + secrets.token_hex(32)); print('N8N_USER_MANAGEMENT_JWT_SECRET=' + secrets.token_hex(32))"
```
*(Or with OpenSSL: `openssl rand -hex 32`)*

> **CRITICAL FOR STATELESS PAAS:** Always pin `N8N_ENCRYPTION_KEY` in your cloud provider's secret settings. Render Free, Hugging Face Spaces, and Railway Free have ephemeral container disks; if `N8N_ENCRYPTION_KEY` changes on restart, n8n cannot decrypt credentials stored in Supabase.

Use `.env.example` as your reference for all required variables:
- `DB_TYPE=postgresdb`
- `DB_POSTGRESDB_HOST=aws-0-<YOUR_SUPABASE_REGION>.pooler.supabase.com`
- `DB_POSTGRESDB_PORT=5432`
- `DB_POSTGRESDB_DATABASE=postgres`
- `DB_POSTGRESDB_USER=n8n_service.bxxefcffaohbwpcdnvox`
- `DB_POSTGRESDB_PASSWORD=<YOUR_N8N_SERVICE_DB_PASSWORD>`
- `DB_POSTGRESDB_SCHEMA=n8n_system`
- `DB_POSTGRESDB_POOL_SIZE=4`
- `DB_POSTGRESDB_SSL_ENABLED=true`
- `DB_POSTGRESDB_SSL_REJECT_UNAUTHORIZED=false`
- `EXECUTIONS_DATA_PRUNE=true`
- `EXECUTIONS_DATA_MAX_AGE=72`
- `EXECUTIONS_DATA_PRUNE_MAX_COUNT=2000`
- `NODE_OPTIONS=--max-old-space-size=384`
- `N8N_PROXY_HOPS=1`
- `WEBHOOK_URL=https://<YOUR_PUBLIC_APP_DOMAIN>/`
- `N8N_HOST=<YOUR_PUBLIC_APP_DOMAIN>`

---

## Step 3 (1:10–1:40) — Deploy to Your Chosen ₹0/Month Target

Choose **one** of the 4 supported platforms:

### Target A: Hugging Face Spaces (Docker SDK — 16 GB RAM, 2 vCPU, ₹0/mo)
1. Create a new **Space** -> choose **Docker** SDK (blank template).
2. Push `README.md`, `Dockerfile`, `entrypoint.sh`, and `.dockerignore` to the Space repo (keep Space **Private** or ensure owner account setup is completed immediately; **never** commit `.env`).
3. In **Space Settings -> Variables and secrets**:
   - Add Secret: `DB_POSTGRESDB_PASSWORD`, `N8N_ENCRYPTION_KEY`, `N8N_USER_MANAGEMENT_JWT_SECRET`
   - Add Variables: `N8N_PORT=7860`, `WEBHOOK_URL=https://<hf-user>-<space-name>.hf.space/`, `N8N_HOST=<hf-user>-<space-name>.hf.space`, plus all `DB_*`, `EXECUTIONS_DATA_*`, `NODE_OPTIONS`, and `N8N_PROXY_HOPS=1` values from `.env.example`.
4. Wait for the Space build to turn **Running**.

### Target B: Render Free Web Service (750 free hrs/mo, 512 MB RAM, ₹0/mo)
1. Push `n8n-cloud-24x7/` to GitHub (confirm `.env` is ignored).
2. In **Render Dashboard -> New -> Blueprint**, connect the repo (it reads `render.yaml`, `plan: free`, `healthCheckPath: /healthz`, no `disk:` required).
3. Fill in the prompted `sync: false` secrets: `DB_POSTGRESDB_HOST`, `DB_POSTGRESDB_PASSWORD`, `N8N_ENCRYPTION_KEY`, `N8N_USER_MANAGEMENT_JWT_SECRET`, `WEBHOOK_URL`, and `N8N_HOST` (e.g., `n8n-cloud-24x7.onrender.com`). **Do NOT set `N8N_PORT`** in Render environment variables—leave it unset so `entrypoint.sh` maps Render's dynamic `$PORT` automatically.
4. Click **Apply** and wait for `Deploy live`.

### Target C: Oracle Cloud Always Free (True 24/7 VM, Zero Sleep, ₹0/mo)
1. Provision an Always Free **VM.Standard.A1.Flex** (ARM64) or **VM.Standard.E2.1.Micro** (AMD64; add 1 GB swap on 1 GB RAM) with Ubuntu + Docker & Docker Compose plugin.
2. Open **Ingress Rules** on the VCN Security List (and host firewall) for TCP **`80`** and **`443`** (`0.0.0.0/0`). Point your DNS `A` record (`n8n.yourdomain.com`) to the VM's public IP.
3. Copy `n8n-cloud-24x7/` to the VM, create `.env` from `.env.example` (setting `N8N_HOST=n8n.yourdomain.com` and `WEBHOOK_URL=https://n8n.yourdomain.com/`), and launch:
   ```bash
   cd n8n-cloud-24x7
   docker compose -f oracle-cloud/docker-compose.yml --env-file .env up -d
   ```

### Target D: Railway (30-Day $5 Trial -> $1/mo Free Credit, 512 MB RAM)
1. Create a new Railway project from your repo (`railway.toml` configures `DOCKERFILE` build + `/healthz` healthcheck; `entrypoint.sh` maps Railway's `$PORT` -> `N8N_PORT`).
2. Add all env vars from `.env.example` in **Railway -> Variables** (set `WEBHOOK_URL` and `N8N_HOST` to your `*.up.railway.app` domain). **Do NOT set `N8N_PORT`** in Railway Variables—leaving it unset lets `entrypoint.sh` bind Railway's injected `$PORT`.
3. **Honest Tier Caveat:** After the 30-day $5 trial, Railway provides a **$1/month non-rolling credit** and sleeps services after ~5–10 minutes of inactivity. Do **not** point a 10-minute keep-alive pinger at Railway post-trial (24/7 uptime exceeds $1/month); use Railway Free for wake-on-webhook burst execution, or use **Oracle Cloud / Render Free / HF Spaces** for permanent ₹0/month 24/7 uptime.

### Post-First-Boot Verification & SQL Hardening
1. Confirm n8n connected and migrated `n8n_system`:
   ```bash
   curl -i https://<YOUR_PUBLIC_APP_DOMAIN>/healthz/readiness
   ```
   Expected: **`HTTP/2 200`** (`{"status":"ok"}`).
2. In **Supabase SQL Editor**, run **`supabase/02_n8n_post_boot_hardening.sql`** to apply aggressive autovacuum (`0.05`/`0.02`) on `execution_entity` and `execution_data`, enable defense-in-depth RLS, and inspect your 500 MB Free-tier DB usage.

---

## Step 4 (1:40–1:55) — Import & Activate the 3 Flying Cheetah Workflows

1. Open `https://<YOUR_PUBLIC_APP_DOMAIN>/` and complete the initial n8n owner account setup.
2. Go to **Workflows -> Add workflow -> Import from File** and import all 3 sanitized files from `workflows/`:
   1. `workflows/01_instagram_human_automation.json` (`POST /webhook/ig-human-automation`)
   2. `workflows/02_login_delayed_followup.json` (`POST /webhook/user-login-whatsapp`)
   3. `workflows/03_fc_service_prompt_portal.json` (`POST /webhook/fc-service-prompt`)
3. Replace placeholder constants in the Code nodes (or bind n8n Credentials):
   - `YOUR_META_WHATSAPP_TOKEN` -> your Meta Graph / WhatsApp Cloud API token
   - `YOUR_META_PHONE_NUMBER_ID` -> your Meta WhatsApp Phone Number ID
   - `YOUR_SUPABASE_ANON_KEY` -> your `bxxefcffaohbwpcdnvox` publishable/anon key
   - `+910000000000` / `910000000000` / `+91 00000 00000` / `admin@example.com` / `founder@example.com` -> your live operational contact details
4. Run a **Manual Test Trigger** inside each workflow, verify node connections and output JSON, then switch each workflow to **Active**. *(Note: All 3 workflows default `"saveDataSuccessExecution": "none"` to conserve your 500 MB Supabase Free-tier quota; toggle a workflow's **Settings -> Save successful executions** to `all` if you need 72h success logs.)*

---

## Step 5 (1:55–2:00) — 24/7 ₹0/Month Keep-Alive Setup

### External Keep-Alive Monitor (Required for Render Free & HF Spaces; Recommended for Supabase)
Create a free monitor on **UptimeRobot** (`uptimerobot.com`, 50 monitors free) or **Cron-job.org** (`cron-job.org`, free):
- **Monitor Type:** HTTP(s) `GET`
- **URL:** `https://<YOUR_PUBLIC_APP_DOMAIN>/healthz/readiness`
- **Interval:** **Every 10 minutes** (or 14 minutes — strictly under Render's 15-minute idle sleep threshold)
- **Timeout:** `30 seconds` (covers cold-start wakeups)

Why `/healthz/readiness`?
1. Keeps **Render Free** (750 hrs/mo covers 1 service 24/7 = 744 hrs max) and **Hugging Face Spaces** (48h sleep) awake continuously.
2. Executes a lightweight database readiness check against **Supabase (`bxxefcffaohbwpcdnvox`)**, preventing Supabase's **7-day inactivity auto-pause** from ever firing.

*(Optional GitHub Actions backup: schedule a `curl -fsS https://<YOUR_PUBLIC_APP_DOMAIN>/healthz/readiness` workflow every 12 minutes or every 3 days for Supabase.)*

### Platform ₹0/Month Comparison Matrix

| Target | RAM / CPU | Idle Sleep Rule | Persistent Disk | Keep-Alive Strategy | True ₹0/mo 24/7? |
|---|---|---|---|---|---|
| **Oracle Cloud Always Free** | 12 GB / 2 OCPU (A1) or 1 GB (E2.Micro) | **Never sleeps** | Up to 200 GB Block | Optional (only `/healthz/readiness` for Supabase 7-day check) | **Yes (Native)** |
| **Render Free** | 512 MB / 0.1 CPU | 15 min inactivity | Ephemeral (Supabase only) | Required: 10–14 min `/healthz/readiness` ping (1 service <= 750h/mo) | **Yes (1 service)** |
| **Hugging Face Spaces** | 16 GB / 2 vCPU | 48 hr inactivity | Ephemeral (Supabase only) | Required: 10–60 min `/healthz/readiness` ping | **Yes** |
| **Railway Free** | 512 MB / 1 vCPU | 5–10 min inactivity | Ephemeral (Supabase only) | **Wake-on-webhook only** post-trial ($1/mo credit) | **30-day trial only** |
