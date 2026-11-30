# Velora — Ubuntu 24.04 Local Server & Existing PostgreSQL (`sale`) Deployment Guide
**Bally Jute Company Limited · Single-Mill Enterprise Sales & Distribution ERP**

---

## Architecture & Strict Isolation Guarantee
Velora runs completely independently on your existing Ubuntu 24.04 server (`192.168.1.6` / Static IP `115.187.60.183`) and PostgreSQL server **`BJCL`**:

- **Existing Databases (`SQC`, `bjcl_db`, `production`)**: **100% Untouched** — Velora never connects to, queries, alters, or restarts any existing database or service.
- **Dedicated Velora Database**: **`sale`** (schema: **`velora`**, **87 complete ERP tables & fields**)
- **Dedicated PostgreSQL User**: **`velora_app`** (privileges granted **ONLY** on database `sale`)
- **Built-in Safety Guards**: `scripts/setup-database.sh`, `database/schema/velora_postgres.sql`, and `src/server/db/postgresBridge.ts` all verify `current_database() = 'sale'` and abort immediately if pointed at any other database.
- **Dedicated App Port**: **`3011`** (`0.0.0.0:3011`) — does not touch Nginx port 80 or any other running web app.
- **Access URLs**:
  - Office LAN: `http://192.168.1.6:3011`
  - Public Static IP: `http://115.187.60.183:3011`
- **Default Login**: Username `Admin` · Password `Admin@1234` (change password after first sign-in).

---

## Step-by-Step Ubuntu 24.04 Installation

### Step 1: Verify Node.js 22+ on Ubuntu 24.04
```bash
node -v
```
If Node.js is not installed or older than v22, install Node.js 22 LTS (does not affect PostgreSQL or other services):
```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
node -v
```

### Step 2: Download Velora from GitHub into `/opt/velora`
```bash
sudo mkdir -p /opt/velora
sudo chown "$USER:$USER" /opt/velora
git clone https://github.com/mis-cell/VELORA.git /opt/velora
cd /opt/velora
```

### Step 3: Create Isolated `sale` Database & All 87 Tables on PostgreSQL (`BJCL`)
Replace `<YourStrongSalePassword>` with a strong password of your choice:
```bash
cd /opt/velora
DB_PASSWORD='<YourStrongSalePassword>' CREATE_DB=1 bash scripts/setup-database.sh
```
This script:
1. Creates dedicated role `velora_app`.
2. Creates ONLY the new individual database `sale` owned by `velora_app` (never touches `SQC`, `bjcl_db`, or `production`).
3. Creates schema `velora` and all **87 Velora ERP tables & fields** inside `sale`.

### Step 4: Configure `/opt/velora/.env` (Port `3011` + Database `sale`)
```bash
cp /opt/velora/.env.example /opt/velora/.env
nano /opt/velora/.env
```
Set these values (keep the rest as defaults or add SMTP/GST/JUTE-SMART credentials later):
```env
APP_NAME=Velora
COMPANY_NAME="Bally Jute Company Limited"
NODE_ENV=production
PORT=3011

DATABASE_HOST=127.0.0.1
DATABASE_PORT=5432
DATABASE_NAME=sale
DATABASE_USER=velora_app
DATABASE_PASSWORD=<YourStrongSalePassword>
DATABASE_SCHEMA=velora
DATABASE_POOL_MAX=10

APP_BASE_URL=http://115.187.60.183:3011
APP_TIMEZONE=Asia/Kolkata
APP_CURRENCY=INR
```
Save (`Ctrl+O`, `Enter`, `Ctrl+X`).

### Step 5: Build & Start Velora as an Independent Systemd Service (Port `3011`)
```bash
cd /opt/velora
bash scripts/install-ubuntu.sh
```
This installs Node packages, builds the React frontend (`dist/`), creates the isolated `velora` system service running on Port `3011`, enables auto-start on server reboot, and opens Port `3011/tcp` in UFW (if active) without modifying any existing services or Nginx sites.

### Step 6: Verify Live Connection to PostgreSQL `sale` & Port `3011`
```bash
bash /opt/velora/scripts/health-check.sh
sudo systemctl status velora --no-pager
```
You should see `"status":"healthy"` and `"database":"PostgreSQL (sale / velora)"` with `"connected":true` and `"tableCount":87`.

Open in your browser:
- Inside office network: **`http://192.168.1.6:3011`**
- From outside via static IP: **`http://115.187.60.183:3011`** (make sure your office router forwards TCP Port **`3011`** → **`192.168.1.6:3011`**!)

---

## Useful Operations Commands

### Update Velora Later from GitHub
```bash
cd /opt/velora
sudo -u velora git pull origin main
sudo npm install --no-audit --no-fund
sudo npm run build
sudo systemctl restart velora
```

### View Live Logs
```bash
sudo journalctl -u velora -f
```

### Isolated Backup & Restore (Database `sale` ONLY)
```bash
# Backup only schema velora from database sale
PGPASSWORD='<YourStrongSalePassword>' bash /opt/velora/scripts/backup.sh

# Restore only schema velora into database sale
PGPASSWORD='<YourStrongSalePassword>' bash /opt/velora/scripts/restore.sh /var/backups/velora/velora_sale_YYYYMMDD_HHMMSS.dump
```
