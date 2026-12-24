# AWS Cloud Infrastructure & Deployment Documentation

**Project:** Personal Expense Tracker (3-Tier Web Application)  
**Repository:** `sumithhadalgeri/Personal_Expense_Tracker`  
**Production URL:** `https://personal-expense.duckdns.org`  
**Cloud Provider & Region:** Amazon Web Services (AWS) — `ap-southeast-2` (Sydney)  
**Environment:** Production / Evaluation (AWS Free Tier)  
**Document Version:** 1.1  
**Last Updated:** 2026-12-23  

---

## 1. Executive Summary

This document defines the production cloud architecture, network security controls, service configuration, operational runbook, and cost-governance posture for the **Personal Expense Tracker** deployed on Amazon Web Services (AWS).

The solution follows a **3-tier architecture** consolidated onto a single Free-Tier-eligible Amazon EC2 instance to achieve **$0.00/month infrastructure cost** under AWS Free Tier limits while preserving strict network isolation, TLS encryption in transit, process supervision, and role-based access control (RBAC).

### Key Design Outcomes
- **Public HTTPS Access:** End-to-end encrypted traffic via Nginx and Let's Encrypt TLS (`https://personal-expense.duckdns.org`), with automatic HTTP-to-HTTPS redirection.
- **Zero Exposed Internal Services:** Application runtime (`127.0.0.1:5000`) and MySQL database (`127.0.0.1:3306`) are bound strictly to loopback interfaces and unreachable from the public internet.
- **Same-Origin API Routing:** Nginx serves the compiled React SPA and reverse-proxies `/api/*` requests to Gunicorn, eliminating cross-origin preflight overhead and mixed-content risks.
- **Automated Process & Certificate Lifecycle:** `systemd` manages the Gunicorn WSGI server (`expense-api.service`), and Certbot automates SSL certificate renewal.

---

## 2. AWS Service Inventory

| Layer | Service / Component | Specification | Purpose |
| :--- | :--- | :--- | :--- |
| **Compute** | Amazon EC2 | `t2.micro` / `t3.micro` (1–2 vCPU, 1 GiB RAM, Instance `i-06989d20ab890f131`), Ubuntu Server 24.04 LTS | Hosts Nginx web server, Gunicorn/Flask REST API, and MySQL 8.0 |
| **Block Storage** | Amazon EBS | 20 GiB `gp3` root volume + 1 GiB Linux swap (`/swapfile`) | OS, application binaries, static frontend assets, and database storage |
| **Networking** | Amazon VPC & Security Group | Default VPC (`172.31.0.0/16`), Private IP `172.31.46.5`, Public IPv4 `13.236.98.216` | Virtual network boundary and stateful firewall (`expense-ec2-sg`) |
| **Web Server / Reverse Proxy** | Nginx `1.24.0` | Ports `80/TCP` (redirect) & `443/TCP` (TLS termination) | Serves `/var/www/expense-tracker` and proxies `/api/` to `127.0.0.1:5000` |
| **Application Server** | Gunicorn + Flask | 2 worker processes bound to `127.0.0.1:5000` (`systemd`: `expense-api.service`) | Executes authentication, RBAC enforcement, and SQLAlchemy ORM logic |
| **Database** | MySQL 8.0 | Local socket / loopback `127.0.0.1:3306`, Schema `expenses_db` (`utf8mb4_unicode_ci`) | Persistent relational storage (`users`, `auth_tokens`, `categories`, `expenses`) |
| **DNS** | DuckDNS | `A` record: `personal-expense.duckdns.org` → `13.236.98.216` | Public hostname resolution without Route 53 hosted-zone fees |
| **TLS / PKI** | Let's Encrypt (`certbot`) | X.509 certificate at `/etc/letsencrypt/live/personal-expense.duckdns.org/` | Browser-trusted HTTPS encryption with scheduled auto-renewal |
| **IAM & Remote Access** | AWS IAM + SSM Session Manager | Role `ec2-ssm-role` (`AmazonSSMManagedInstanceCore`, `CloudWatchAgentServerPolicy`) | Keyless browser shell access via SSM with SSH (`22/TCP`) permanently closed |
| **Monitoring & Logs** | Amazon CloudWatch + CWAgent | CPU alarm (`>70%`), `mem_used_percent`, `disk_used_percent` (`/`), `/expense-tracker/nginx-error` | Free-tier resource telemetry, error log centralization, and SNS email alerting |
| **Cost Governance** | AWS Budgets | Zero-Spend Budget template | Automated email alerts if account spend exceeds `$0.01` |

---

## 3. Architecture & Network Topology

```text
+------------------------------------------------------------------------------+
|                            Public Internet (HTTPS)                           |
+--------------------------------------+---------------------------------------+
                                       |
                        DNS Resolution (A Record)
                   personal-expense.duckdns.org -> 13.236.98.216
                                       |
                                       v
+------------------------------------------------------------------------------+
|                       AWS Cloud — Region: ap-southeast-2                     |
|                                                                              |
|  +------------------------------------------------------------------------+  |
|  | Default VPC (172.31.0.0/16)                                            |  |
|  |                                                                        |  |
|  |  +------------------------------------------------------------------+  |  |
|  |  | Security Group (Stateful Firewall)                               |  |  |
|  |  |   Inbound : 443/TCP (HTTPS)      0.0.0.0/0                       |  |  |
|  |  |             80/TCP  (HTTP)       0.0.0.0/0 (Redirects to 443)    |  |  |
|  |  |   Admin   : AWS SSM Session Manager (ec2-ssm-role, No SSH 22)    |  |  |
|  |  |   Blocked : 22/TCP (SSH), 5000/TCP (Flask), 3306/TCP (MySQL)       |  |  |
|  |  |                                                                  |  |  |
|  |  |  +------------------------------------------------------------+  |  |  |
|  |  |  | Amazon EC2 Instance (Ubuntu 24.04 LTS, 20 GiB EBS gp3)     |  |  |  |
|  |  |  |                                                            |  |  |  |
|  |  |  |  [1] Nginx (www-data) — Ports 80 / 443                     |  |  |  |
|  |  |  |      ├── "/"     ──▶ Static React SPA                      |  |  |  |
|  |  |  |      │               (/var/www/expense-tracker)            |  |  |  |
|  |  |  |      └── "/api/" ──▶ Reverse Proxy (http://127.0.0.1:5000) |  |  |  |
|  |  |  |                          │                                 |  |  |  |
|  |  |  |                          ▼                                 |  |  |  |
|  |  |  |  [2] Gunicorn WSGI Server (2 workers, 127.0.0.1:5000)      |  |  |  |
|  |  |  |      Managed by systemd (expense-api.service)              |  |  |  |
|  |  |  |      Python 3.12 venv + Flask + SQLAlchemy                 |  |  |  |
|  |  |  |                          │                                 |  |  |  |
|  |  |  |                          ▼  PyMySQL (127.0.0.1:3306)       |  |  |  |
|  |  |  |  [3] MySQL 8.0 Server (expenses_db)                        |  |  |  |
|  |  |  |      Tables: users, auth_tokens, categories, expenses      |  |  |  |
|  |  |  +------------------------------------------------------------+  |  |  |
|  |  +------------------------------------------------------------------+  |  |
|  +------------------------------------------------------------------------+  |
+------------------------------------------------------------------------------+
```

### Component Communication Flow
1. **Client Entry:** The user's browser resolves `personal-expense.duckdns.org` to `13.236.98.216` and opens a TLS 1.2/1.3 connection to Nginx on port `443`.
2. **Static Presentation Layer:** Requests to `/` or client routes fall back via `try_files $uri $uri/ /index.html` to serve the production React bundle stored in `/var/www/expense-tracker`.
3. **API Proxy Layer:** Requests to `/api/*` (configured at build time via `VITE_API_URL=/api`) are forwarded by Nginx over loopback (`http://127.0.0.1:5000/api/`) with standard proxy headers (`Host`, `X-Real-IP`, `X-Forwarded-For`, `X-Forwarded-Proto`).
4. **Application & Auth Layer:** Gunicorn routes requests into Flask (`backend/app.py` and `backend/routes.py`), enforcing token authentication (`Authorization: Bearer`), `scrypt` password verification, and `user`/`admin` role permissions.
5. **Persistence Layer:** Flask communicates with MySQL 8.0 (`expenses_db`) over `127.0.0.1:3306` using parameterized SQLAlchemy queries and `PyMySQL`.

---

## 4. Security Controls & Hardening

### 4.1 Network & Perimeter Controls
- **Minimal Port Exposure:** Only HTTP (`80`) and HTTPS (`443`) are publicly open. Application port `5000` and database port `3306` are bound to `127.0.0.1` and denied at the AWS Security Group perimeter.
- **Administrative Access Governance:** SSH (`22/TCP`) is permanently closed. Administrative access uses **AWS SSM Session Manager** authenticated through least-privilege IAM role **`ec2-ssm-role`**.
- **Mandatory HTTPS:** Let's Encrypt Certbot enforces HTTP-to-HTTPS redirection (`301`) on port `80`.

### 4.2 Operating System & File Isolation
- **Privilege Separation:**
  - Nginx runs unprivileged as `www-data` and reads only compiled public assets from `/var/www/expense-tracker` (`0755`).
  - `/home/ubuntu` remains `0750`, and `backend/.env` is locked to `0600` (`-rw-------`), preventing non-owner users including `www-data` from reading credentials.
  - Gunicorn executes as `ubuntu` under `systemd`, loading environment secrets strictly via `EnvironmentFile`.

### 4.3 Database & Application Security
- **Least-Privilege Database Account:** Flask authenticates as `expense_user` scoped strictly to `expenses_db.*` on `localhost`/`127.0.0.1` (never `root`).
- **Credential & Session Protection:**
  - User passwords are hashed with `scrypt` (`werkzeug.security.generate_password_hash`).
  - Session bearer tokens (`secrets.token_urlsafe(32)`) are stored as SHA-256 hashes in `auth_tokens` with a 24-hour TTL and revoked on logout.
  - Frontend holds active tokens strictly in React/JS memory (no Web Storage persistence).
- **CORS Policy:** Configured via `CORS_ORIGINS=https://personal-expense.duckdns.org` in `backend/.env` (wildcard origins disabled).

---

## 5. Production Configuration Reference

### 5.1 Systemd Service (`/etc/systemd/system/expense-api.service`)
```ini
[Unit]
Description=Personal Expense Tracker API
After=network.target mysql.service

[Service]
User=ubuntu
WorkingDirectory=/home/ubuntu/Personal_Expense_Tracker/backend
EnvironmentFile=/home/ubuntu/Personal_Expense_Tracker/backend/.env
ExecStart=/home/ubuntu/Personal_Expense_Tracker/backend/venv/bin/gunicorn -w 2 -b 127.0.0.1:5000 app:app
Restart=always

[Install]
WantedBy=multi-user.target
```

### 5.2 Backend Environment (`/home/ubuntu/Personal_Expense_Tracker/backend/.env`)
```env
FLASK_APP=app.py
DATABASE_URL=mysql+pymysql://expense_user:<REDACTED_DB_PASSWORD>@127.0.0.1:3306/expenses_db
PORT=5000
CORS_ORIGINS=https://personal-expense.duckdns.org
```

### 5.3 Nginx Virtual Host (`/etc/nginx/sites-available/expense-tracker`)
```nginx
server {
    server_name personal-expense.duckdns.org;

    root /var/www/expense-tracker;
    index index.html;

    location /api/ {
        proxy_pass http://127.0.0.1:5000/api/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }

    # TLS directives (listen 443 ssl, ssl_certificate, redirect) managed by Certbot
}
```

---

## 6. Operational Runbook

### 6.1 Service Health & Log Inspection
```bash
# Check Gunicorn API service status and recent logs
sudo systemctl status expense-api --no-pager
sudo journalctl -u expense-api -n 50 --no-pager

# Check Nginx status and error logs
sudo systemctl status nginx --no-pager
sudo tail -n 50 /var/log/nginx/error.log

# Verify HTTPS endpoint and API health locally/externally
curl -I https://personal-expense.duckdns.org
curl -s http://127.0.0.1:5000/api/auth/status
```

### 6.2 Deploying Code Updates from GitHub
```bash
cd /home/ubuntu/Personal_Expense_Tracker
git pull origin main

# Update backend dependencies & restart API
cd backend
source venv/bin/activate
pip install -r requirements.txt
python -m unittest test_app.py -v
deactivate
sudo systemctl restart expense-api

# Rebuild frontend & sync static assets
cd ../frontend
npm install
npm run build
sudo rm -rf /var/www/expense-tracker/*
sudo cp -r dist/. /var/www/expense-tracker/
sudo systemctl reload nginx
```

### 6.3 Database Backup & Restore
```bash
# Create compressed logical backup
mysqldump -h 127.0.0.1 -u expense_user -p expenses_db | gzip > /home/ubuntu/expenses_backup_$(date +%F).sql.gz

# Verify SSL certificate auto-renewal
sudo certbot renew --dry-run
```

---

## 7. Cost Governance & Free-Tier Compliance

| Resource | Free-Tier Allowance | Current Usage | Cost Avoidance Strategy |
| :--- | :--- | :--- | :--- |
| **EC2 Compute (`t2.micro` / `t3.micro`)** | 750 hours / month (12 months) | 1 instance (~720–744 hrs/mo) | Consolidated web, API, and DB onto a single instance |
| **Public IPv4 Address** | 750 hours / month (12 months) | 1 auto-assigned public IP | Avoided RDS public IP and unattached Elastic IPs |
| **EBS Storage (`gp3`)** | 30 GiB / month | 20 GiB | Kept under 30 GiB; avoided unneeded EBS snapshots |
| **Managed Services Avoided** | — | — | Avoided ALB (`~$18/mo`), NAT Gateway (`~$32/mo`), Route 53 (`$0.50/mo`), and RDS extra charges |
| **Budget Monitoring** | Free | AWS Zero-Spend Budget active | Triggers email alert on any spend above `$0.01` |

### Decommissioning Checklist (End of Evaluation)
1. Take a final database backup (`mysqldump`) if records must be archived.
2. In **AWS Console → EC2 → Instances**, **Stop** (pauses compute) or **Terminate** (`i-06989d20ab890f131`, permanently deletes compute + EBS volume) to stop ongoing Free-Tier consumption.
3. Confirm in **AWS Billing and Cost Management → Bills** that current-month charges remain `$0.00`.
