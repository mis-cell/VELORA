# Velora — Ubuntu 24.04 Local Server & PostgreSQL (`velora`) Deployment Guide
**Bally Jute Company Limited · Single-Mill Enterprise Sales & Distribution ERP**

---

## Architecture & Strict Isolation Guarantee
Velora runs completely independently on your existing Ubuntu 24.04 server (`192.168.1.6` / Static IP `115.187.60.183`) and PostgreSQL server **`BJCL`**:

- **Existing Databases (`SQC`, `bjcl_db`, `production`)**: **100% Untouched** — Velora never connects to, queries, alters, or restarts any existing database or service.
- **Dedicated Velora Database**: **`velora`** (schema: **`public`**, 90 relational ERP tables)
- **PostgreSQL User / Password**: **`postgres`** / **`postgres`**
- **Built-in Safety Guards**: `scripts/recreate-velora-db.sh`, `scripts/setup-database.sh`, `database/schema/velora_fresh_relational.sql`, and `src/server/db/connection.ts` all verify `current_database() = 'velora'` and abort immediately if pointed at any other database.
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

### Step 2: Clone or Update Velora into `/home/ubuntu/VELORA`
```bash
sudo mkdir -p /home/ubuntu/VELORA
sudo chown "$USER:$USER" /home/ubuntu/VELORA
git clone https://github.com/mis-cell/VELORA.git /home/ubuntu/VELORA
cd /home/ubuntu/VELORA
```

### Step 3: Create / Recreate Database `velora` (One-Shot Script)
Run the automated cutover script (`scripts/recreate-velora-db.sh`), which safely drops ONLY legacy `"sale"` (leaving all other databases completely untouched), creates `"velora"` with owner/password `postgres`, applies `database/schema/velora_fresh_relational.sql`, provisions modules/permissions/Super Admin `admin`, rebuilds `dist/`, and restarts PM2 cleanly:
```bash
cd /home/ubuntu/VELORA
sed -i 's/\r$//' scripts/recreate-velora-db.sh
bash scripts/recreate-velora-db.sh
```
Or verify connectivity at any time with:
```bash
DATABASE_PASSWORD='postgres' bash scripts/setup-database.sh
```
This read-only check verifies:
1. `current_database() = 'velora'`, `current_user = 'postgres'`, `current_schema() = 'public'`.
2. Clean 90 relational tables in `velora.public` and exact casing of `Packing_Master` / `qulity_master`.

### Step 4: Configure `/home/ubuntu/VELORA/.env` (Port `3011` + Database `velora`)
```bash
cp /home/ubuntu/VELORA/.env.example /home/ubuntu/VELORA/.env
nano /home/ubuntu/VELORA/.env
```
Set these values (keep the rest as defaults or add SMTP/GST/JUTE-SMART credentials later):
```env
APP_NAME=Velora
COMPANY_NAME="Bally Jute Company Limited"
NODE_ENV=production
PORT=3011

DATABASE_HOST=127.0.0.1
DATABASE_PORT=5432
DATABASE_NAME=velora
DATABASE_USER=postgres
DATABASE_PASSWORD=postgres
DATABASE_SCHEMA=public
DATABASE_POOL_MAX=10

APP_BASE_URL=http://115.187.60.183:3011
APP_TIMEZONE=Asia/Kolkata
APP_CURRENCY=INR
```
Save (`Ctrl+O`, `Enter`, `Ctrl+X`).

### Step 5: Build & Start Velora as an Independent Systemd Service (Port `3011`)
```bash
cd /home/ubuntu/VELORA
bash scripts/install-ubuntu.sh
```
This installs Node packages, builds the React frontend (`dist/`), creates the isolated `velora` system service running on Port `3011`, enables auto-start on server reboot, and opens Port `3011/tcp` in UFW (if active) without modifying any existing services or Nginx sites.

### Step 6: Verify Live Connection to PostgreSQL `velora` & Port `3011`
```bash
bash /home/ubuntu/VELORA/scripts/health-check.sh
```
You should see `"status":"healthy"` and `"database":"PostgreSQL (velora / public)"` with `"connected":true`.

Open in your browser:
- Inside office network: **`http://192.168.1.6:3011`**
- From outside via static IP: **`http://115.187.60.183:3011`** (make sure your office router forwards TCP Port **`3011`** → **`192.168.1.6:3011`**!)

---

## Useful Operations Commands

### Update Velora Later from GitHub
```bash
cd /home/ubuntu/VELORA
git pull origin main
npm install --no-audit --no-fund
npm run build
sudo systemctl restart velora
```

### View Live Logs
```bash
sudo journalctl -u velora -f
```

### Isolated Backup & Restore (Database `velora` ONLY)
```bash
# Backup only schema public from database velora
PGPASSWORD='postgres' bash /home/ubuntu/VELORA/scripts/backup.sh

# Restore only schema public into database velora
PGPASSWORD='postgres' bash /home/ubuntu/VELORA/scripts/restore.sh /var/backups/velora/velora_db_YYYYMMDD_HHMMSS.dump
```
