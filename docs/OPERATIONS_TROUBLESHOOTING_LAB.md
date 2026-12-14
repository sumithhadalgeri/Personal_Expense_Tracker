# Cloud Operations & Troubleshooting Runbook (8-Task Validation Lab)

**Project:** Personal Expense Tracker (3-Tier Web Application)  
**Production URL:** `https://personal-expense.duckdns.org`  
**Infrastructure:** AWS EC2 (`i-06989d20ab890f131`, Ubuntu 24.04 LTS, `ap-southeast-2`)  
**Stack:** React SPA + Nginx `1.24.0` + Gunicorn/Flask (`expense-api.service`) + MySQL 8.0 (`expenses_db`)  
**Document Version:** 1.0  
**Completed Date:** 2026-12-14  

---

## 1. Executive Summary & Quick Error Diagnostic Cheat Sheet

This document records the end-to-end operational validation, fault-injection exercises, diagnostic workflows, and recovery procedures executed on the live AWS production environment.

### Symptom-to-Root-Cause Quick Reference

| Symptom Observed | Probable Root Cause | Primary Check Command | Where to Look / What to Notice |
| :--- | :--- | :--- | :--- |
| **`502 Bad Gateway` on `/api/*`** (Frontend loads) | Gunicorn (`expense-api`) is stopped, crashed at startup, or Nginx `proxy_pass` points to the wrong port | `sudo systemctl status expense-api --no-pager ; sudo ss -tulpn \| grep 5000 ; sudo tail -n 10 /var/log/nginx/error.log` | `Active: inactive/failed`, port `5000` missing, or `Connection refused` to wrong upstream port in Nginx error log |
| **`500 Internal Server Error` from `/api/*`** | Flask is running, but hit a live runtime/DB error (e.g., MySQL stopped) | `sudo journalctl -u expense-api -n 35 --no-pager` | Python `Traceback` at the bottom (e.g., `Can't connect to MySQL server on '127.0.0.1'`) |
| **`403 Forbidden` / `500` on `/` (Static Site)** | Nginx (`www-data`) lacks read/traverse permission on `/var/www/expense-tracker` | `ls -ld /var/www/expense-tracker && sudo tail -n 10 /var/log/nginx/error.log` | Directory missing `r-x` for others (`700` instead of `755`) and `(13: Permission denied)` in Nginx error log |
| **Service won't start (`status=203/EXEC`)** | `ExecStart` path in systemd `.service` file is invalid or missing | `sudo systemctl status expense-api ; sudo journalctl -u expense-api -n 15 --no-pager` | `Failed to locate executable ... No such file or directory` |
| **Nginx fails on restart/reload** | Syntax error (e.g., missing `;`) in `/etc/nginx/sites-available/expense-tracker` | `sudo nginx -t` | Exact file name and line number of the syntax error (`unexpected "..."`) |
| **Browser hangs / `Connection timed out`** | AWS Security Group inbound rule (`443/TCP`) blocked or DNS mismatch | `curl -Ik https://127.0.0.1 -H "Host: personal-expense.duckdns.org"` + AWS SG | Local loopback returns `200 OK` and `ss -tulpn` shows `0.0.0.0:443` listening → traffic blocked at AWS firewall |

> **CLI Tip:** When inspecting failed or stopped services, separate chained commands with **`;`** instead of **`&&`**, because `systemctl status` returns exit code `3` when a service is inactive, which stops `&&` from executing subsequent commands.

---

## 2. Task-by-Task Validation & Troubleshooting Record

### Task 1: Application & Database Validation
- **Objective:** Validate full-stack CRUD functionality and database connectivity, simulate a broken DB configuration, diagnose the failure, and restore service.
- **Baseline Checks:**
  - Verified Create, Edit, Filter, and Delete expense operations on `https://personal-expense.duckdns.org`.
  - Verified backend + MySQL health:
    ```bash
    curl -s https://personal-expense.duckdns.org/api/auth/status
    sudo systemctl status mysql --no-pager
    ```
- **Fault Injected:** Backed up `backend/.env` and changed the database name in `DATABASE_URL` from `expenses_db` to `wrong_db`, then restarted `expense-api`.
- **What Was Observed & Noticed:**
  - `https://personal-expense.duckdns.org/api/auth/status` returned **`502 Bad Gateway`** instead of `500`.
  - **Key Insight:** Because `create_app()` in `backend/app.py` executes `_ensure_schema_and_defaults()` at startup, an invalid database connection crashes Gunicorn before it binds `127.0.0.1:5000`, causing Nginx to report `502`.
  - `sudo journalctl -u expense-api -n 30 --no-pager` pinpointed: `pymysql.err.OperationalError: (1049, "Unknown database 'wrong_db'")`.
- **Resolution & Verification:** Restored `backend/.env` from backup, restarted `expense-api`, and verified `GET /api/auth/status` returned `{"has_admin":true}`.

---

### Task 2: Linux Directory & Permissions
- **Objective:** Understand Linux user/group isolation (`ubuntu` vs. `www-data`), restrict web-root permissions, trace the resulting access failure, and restore least-privilege permissions.
- **Baseline Checks:**
  ```bash
  id ubuntu && id www-data && ls -ld /home/ubuntu /var/www/expense-tracker
  ```
  - **What to Notice (First 10 permission characters):**
    - `/home/ubuntu` = `drwxr-x---` (`750`): Blocks `www-data` from traversing into `/home/ubuntu`, protecting `backend/.env`.
    - `/var/www/expense-tracker` = `drwxr-xr-x` (`755`): Grants `www-data` read (`r`) and execute/traverse (`x`) access to serve compiled React assets.
- **Fault Injected:** Changed `/var/www/expense-tracker` to `700` (`sudo chmod 700 /var/www/expense-tracker`), locking `www-data` out.
- **What Was Observed & Noticed:**
  - `curl -I https://personal-expense.duckdns.org` failed (`403` / `500`).
  - `sudo tail -n 10 /var/log/nginx/error.log` logged **`(13: Permission denied)`** accessing `/var/www/expense-tracker/index.html`.
- **Resolution & Verification:** Restored `sudo chmod 755 /var/www/expense-tracker` and verified `HTTP 200 OK`.

---

### Task 3: Process & Service Management (`systemctl`)
- **Objective:** Inspect live application processes and manage services with `systemd`, stop the API service, diagnose the outage, and restore it.
- **Baseline Checks:**
  ```bash
  ps aux | grep -E 'gunicorn|nginx|mysqld'
  sudo systemctl status expense-api nginx mysql --no-pager -n 3
  ```
  - **What to Notice:** Process isolation across users: `mysql` (`mysqld`), `root` + `www-data` (`nginx` master + 2 workers), and `ubuntu` (`gunicorn` master + 2 `-w 2` workers on `127.0.0.1:5000`).
- **Fault Injected:** Stopped the backend service (`sudo systemctl stop expense-api`).
- **What Was Observed & Noticed:**
  - `curl -i https://personal-expense.duckdns.org/api/auth/status` returned **`502 Bad Gateway`** (Nginx alive, backend unreachable).
  - `sudo systemctl status expense-api --no-pager` showed **`Active: inactive (dead)`** (exit code `3`).
  - `sudo ss -tulpn | grep -E '80|443|5000|3306'` showed `80`, `443`, and `3306` listening, with **port `5000` missing**.
- **Resolution & Verification:** Ran `sudo systemctl start expense-api`; confirmed `127.0.0.1:5000` reappeared in `ss -tulpn` and API returned `{"has_admin":true}`.

---

### Task 4: Application Auto-Start (Boot Persistence)
- **Objective:** Verify services auto-start on boot, misconfigure `systemd` startup, diagnose the unit failure, fix it, and validate with an actual EC2 reboot.
- **Baseline Checks:**
  ```bash
  systemctl is-enabled expense-api nginx mysql
  cat /etc/systemd/system/expense-api.service
  ```
  - Confirmed all three services printed **`enabled`**.
- **Fault Injected:** Backed up `expense-api.service`, changed `ExecStart` binary from `gunicorn` to `gunicorn_broken`, ran `sudo systemctl daemon-reload`, and attempted `sudo systemctl restart expense-api`.
- **What Was Observed & Noticed:**
  - Restart failed immediately.
  - `sudo systemctl status expense-api --no-pager ; sudo journalctl -u expense-api -n 15 --no-pager` reported **`status=203/EXEC`** (`Failed to locate executable ... gunicorn_broken: No such file or directory`).
- **Resolution & Reboot Validation:**
  - Restored `expense-api.service`, ran `sudo systemctl daemon-reload && sudo systemctl enable expense-api && sudo systemctl restart expense-api`.
  - Executed `sudo reboot` (keeping the instance's existing Public IP `13.236.98.216`).
  - Reconnected after ~60 seconds and verified `uptime`, `sudo systemctl is-active expense-api nginx mysql` (`active` x3), and `https://personal-expense.duckdns.org/api/auth/status` (`{"has_admin":true}`).

---

### Task 5: Nginx & Networking (Reverse Proxy, DNS, HTTP/HTTPS & Ports)
- **Objective:** Verify Nginx reverse-proxy routing, DNS resolution, TLS setup, and port bindings; introduce a proxy port mismatch; identify and fix it.
- **Baseline Checks:**
  ```bash
  cat /etc/nginx/sites-available/expense-tracker
  getent hosts personal-expense.duckdns.org
  sudo ss -tulpn | grep -E '80|443|5000|3306'
  ```
  - **What to Notice:**
    - `location /api/` proxies to `http://127.0.0.1:5000/api/`.
    - DNS resolves `personal-expense.duckdns.org` → `13.236.98.216`.
    - `0.0.0.0:80` & `0.0.0.0:443` (`nginx`) are public; `127.0.0.1:5000` (`gunicorn`) and `127.0.0.1:3306` (`mysqld`) are loopback-only.
- **Fault Injected:** Modified `proxy_pass` from `127.0.0.1:5000` to `127.0.0.1:5999`, ran `sudo nginx -t` (passed syntax check), and reloaded Nginx.
- **What Was Observed & Noticed:**
  - **Key Insight:** `nginx -t` validates configuration syntax only, not whether an upstream port is actually listening.
  - Static frontend (`/`) continued loading while `/api/*` returned **`502 Bad Gateway`**.
  - `sudo tail -n 5 /var/log/nginx/error.log` pinpointed: `connect() failed (111: Connection refused) while connecting to upstream, upstream: "http://127.0.0.1:5999/api/auth/status"`.
- **Resolution & Verification:** Restored Nginx config (`127.0.0.1:5000`), tested with `sudo nginx -t`, reloaded Nginx, and confirmed `{"has_admin":true}`.

---

### Task 6: Application Logs
- **Objective:** Inspect Flask/Gunicorn logs, generate a controlled live runtime application error, trace the Python traceback, and fix the underlying cause.
- **Baseline Checks:** `sudo journalctl -u expense-api -n 25 --no-pager` confirmed clean Gunicorn worker startup logs.
- **Fault Injected:** Stopped MySQL (`sudo systemctl stop mysql`) while Gunicorn remained running, then requested `https://personal-expense.duckdns.org/api/auth/status`.
- **What Was Observed & Noticed:**
  - Unlike Task 1 (`502` on boot), Flask was already listening and executed the DB query live, returning **`HTTP 500 Internal Server Error`** (`{"error":"Internal server error."}`).
  - **Key Insight:** Client responses stay sanitized (no leaked stack traces or DB credentials), while `sudo journalctl -u expense-api -n 35 --no-pager` recorded the full Python traceback ending in `pymysql.err.OperationalError: (2003, "Can't connect to MySQL server on '127.0.0.1'")`.
- **Resolution & Verification:** Started MySQL (`sudo systemctl start mysql`) and verified `{"has_admin":true}`.

---

### Task 7: Nginx & System Logs
- **Objective:** Review Nginx access/error logs and OS-level `journalctl` logs, introduce a controlled Nginx syntax failure, trace the exact failing line, and restore service.
- **Baseline Checks:**
  ```bash
  sudo tail -n 10 /var/log/nginx/access.log
  sudo tail -n 10 /var/log/nginx/error.log
  sudo journalctl -p err -n 10 --no-pager
  ```
- **Fault Injected:** Backed up `/etc/nginx/sites-available/expense-tracker`, removed the semicolon (`;`) after `index index.html`, and attempted `sudo systemctl restart nginx`.
- **What Was Observed & Noticed:**
  - `systemctl restart nginx` failed (`control process exited with error code`).
  - `sudo journalctl -u nginx -n 15 --no-pager ; sudo nginx -t` immediately identified the exact file and line (`nginx: [emerg] unexpected "location" in /etc/nginx/sites-available/expense-tracker:...`).
  - **Best Practice:** Always run `sudo nginx -t` before restarting/reloading Nginx in production.
- **Resolution & Verification:** Restored Nginx config from backup, validated with `sudo nginx -t`, restarted Nginx, and confirmed `200 OK`.

---

### Task 8: Network Troubleshooting
- **Objective:** Trace connectivity across DNS, AWS Security Group firewall rules, OS listening sockets, and TLS; simulate a perimeter network drop, isolate the fault layer, and restore external access.
- **Baseline Checks:** Verified DNS (`13.236.98.216`), listening sockets (`80`, `443`, `5000`, `3306`), and local API (`127.0.0.1:5000`).
- **Fault Injected:** Temporarily deleted the **`HTTPS (443/TCP)`** inbound rule in the AWS EC2 Security Group (`sg-...`), leaving SSH/SSM and outbound rules intact.
- **What Was Observed & Noticed:**
  - External requests (`curl -I --max-time 5 https://personal-expense.duckdns.org` and browser access) **hung and timed out** (`Connection timed out`)—a signature of perimeter packet drops rather than an HTTP `500`/`502` server response.
  - Testing locally inside EC2 (`curl -Ik https://127.0.0.1 -H "Host: personal-expense.duckdns.org"` and `sudo ss -tulpn | grep 443`) returned **`200 OK`** and showed `0.0.0.0:443` listening—proving Ubuntu, Nginx, Flask, and MySQL were healthy and isolating the block to the **AWS Security Group perimeter**.
- **Resolution & Verification:** Re-added inbound `HTTPS (443/TCP)` (`0.0.0.0/0`) in AWS Security Group and verified external `curl -I https://personal-expense.duckdns.org` returned `200 OK` and `{"has_admin":true}`.

---

## 3. Related Documentation
- [AWS Cloud Infrastructure & Deployment Documentation](./AWS_DEPLOYMENT_ARCHITECTURE.md)
- [Software Test Plan & Test Cases](./TEST_CASES.md)
