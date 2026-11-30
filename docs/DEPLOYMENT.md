# Velora — Ubuntu Local Server & Existing PostgreSQL (`sale`) Deployment Guide
**Bally Jute Company Limited · Single-Mill Enterprise Sales & Distribution ERP**

## 1. Existing Ubuntu PostgreSQL Server — Strict `sale` Database Isolation
Velora is engineered to run alongside your existing PostgreSQL databases on Ubuntu **without touching, altering, or restarting any other database**.

- **Target Database**: `sale` (individual database exclusively for Velora)
- **Target Schema**: `velora`
- **Built-In Safety Guard**: Both `scripts/setup-database.sh` and `database/schema/velora_postgres.sql` verify `current_database() = 'sale'` and abort immediately if pointed at any other database.

### Step 1: Clone from GitHub onto your Ubuntu Server
```bash
git clone <your-github-repo-url> /opt/velora
cd /opt/velora
cp .env.example .env
```

### Step 2: Create Isolated `sale` Database & Apply Schema (Existing PostgreSQL)
```bash
# Creates role 'velora_app' + database 'sale' ONLY (leaves all other DBs untouched)
# and applies database/schema/velora_postgres.sql into schema 'velora'
DB_PASSWORD='<strong-db-password>' CREATE_DB=1 bash scripts/setup-database.sh
```
If you already created database `sale` manually, simply run:
```bash
PGPASSWORD='<strong-db-password>' bash scripts/setup-database.sh
```

### Step 3: Configure `.env` & Install Systemd Service (Port 3011)
Edit `.env` with `PORT=3011`, `DATABASE_NAME=sale`, `DATABASE_USER=velora_app`, `DATABASE_PASSWORD=<strong-db-password>`, and any optional SMTP / GST GSP / JUTE-SMART API credentials. Then install:
```bash
bash scripts/install-ubuntu.sh
bash scripts/health-check.sh
```

## 2. First-Run Super Administrator Claim (Zero Hardcoded Passwords)
Velora ships with **zero hardcoded default passwords**.
1. Either set `VELORA_ADMIN_PASSWORD` in `.env` before starting the server, **or**
2. Open Velora in your browser and complete the one-time **Claim Super Administrator** screen, which atomically locks itself after creation.

## 3. Isolated Backups & Restores (Database `sale` Only)
```bash
# Backup only schema velora from database sale
PGPASSWORD='<strong-db-password>' bash scripts/backup.sh

# Restore only schema velora into database sale
PGPASSWORD='<strong-db-password>' bash scripts/restore.sh /var/backups/velora/velora_sale_YYYYMMDD_HHMMSS.dump
```

## 4. External Integrations Requiring Credentials
- **GST E-Invoice (IRP/GSP) & E-Way Bill (NIC)**: Configure `GST_PROVIDER_URL` and `GST_PROVIDER_API_KEY` in `.env`. Without credentials, Velora transparently displays `Configuration Required` and never fabricates IRNs.
- **JUTE-SMART Portal & 2026 PDLSC Direct Sync**: Configure `JUTE_SMART_API_URL` and `JUTE_SMART_API_KEY` in `.env`. Local PCSO/ICALL/INOTE tracking and conditional 2026 PDLSC dispatch blocking operate immediately out of the box.
- **SMTP Email Alerts & Scheduled MIS Reports**: Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, and `SMTP_PASSWORD` in `.env`.
- **Weighbridge Hardware Bridge**: Operates in verified `Manual Entry Mode` until a mill serial/TCP scale adapter is connected.
