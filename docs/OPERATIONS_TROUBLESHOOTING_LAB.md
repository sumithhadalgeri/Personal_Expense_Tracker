# Cloud Operations & Troubleshooting Guide (8-Task Lab)

**Environment:** AWS EC2 (`i-06989d20ab890f131`, Ubuntu 24.04, `ap-southeast-2`) · **URL:** `https://personal-expense.duckdns.org`

---

## 1. Architecture & Fault-Point Map

```mermaid
flowchart LR
    B[Browser] -->|"DNS: 13.236.98.216"| SG["AWS Security Group\n(Task 8: 443/TCP)"]
    SG -->|"HTTPS 443"| N["Nginx www-data\n(Tasks 5 & 7)"]
    N -->|"/"| W["/var/www/expense-tracker\n(Task 2: chmod 755)"]
    N -->|"/api/* proxy :5000"| G["Gunicorn expense-api\n(Tasks 3 & 4: systemd)"]
    G -->|"PyMySQL :3306"| DB["MySQL 8.0 expenses_db\n(Tasks 1 & 6: .env)"]
```

---

## 2. Visual Reference: Healthy vs. Error States

| Healthy Production State (Pass) | Failure & Log Signatures (Fail) |
| :---: | :---: |
| ![Healthy EC2 Services & Ports](./images/ops_healthy_terminal.jpg) | ![Error Reference Grid](./images/ops_troubleshooting_errors.jpg) |
| `expense-api`, `nginx`, `mysql` = `active` · `80/443` public · `5000/3306` loopback | `502` (upstream down) · `500` (live DB error) · `203/EXEC` · `Permission denied` |

| Live Application Working (Pass) | Admin RBAC & Category Guard (App UI) |
| :---: | :---: |
| ![Expense Dashboard Working](./images/dashboard_crud_pass.jpg) | ![Admin Panel Working](./images/admin_rbac_panel.jpg) |

---

## 3. Diagnostic Decision Tree

```mermaid
flowchart TD
    S[Site / API Issue] --> Q1{Browser Timeout?}
    Q1 -- "Yes (local 127.0.0.1 = 200)" --> A1["Task 8: Check AWS SG Inbound 443/TCP"]
    Q1 -- "No" --> Q2{HTTP Status?}
    Q2 -- "403 / 500 on /" --> A2["Task 2: ls -ld /var/www/expense-tracker (chmod 755)"]
    Q2 -- "502 on /api/*" --> A3["Tasks 1, 3, 5: systemctl status expense-api ; ss -tulpn ; nginx error.log"]
    Q2 -- "500 JSON on /api/*" --> A4["Task 6: journalctl -u expense-api (Check Python traceback)"]
    Q2 -- "Nginx won't start" --> A5["Tasks 4, 7: nginx -t / journalctl -u nginx (Check syntax or 203/EXEC)"]
```

---

## 4. 8-Task Lab Matrix (Break → Notice → Fix)

> **CLI Tips:** Use **`;`** (not `&&`) when inspecting stopped/failed services (`systemctl status` returns exit code `3`). After `systemctl start/restart expense-api`, wait **`sleep 3`** before running `~/health_check.sh` or `curl`—Gunicorn needs ~1–2s to boot Flask/SQLAlchemy and bind port `5000` (otherwise you'll briefly see `HTTP 000`).

| Task | Topic | Controlled Fault | Error & Log Clues (What to Notice) | Fix & Verify Command |
| :---: | :--- | :--- | :--- | :--- |
| **1** | **App & DB** | `.env` DB set to `wrong_db` | **`502`** (Gunicorn crashes on startup in `create_app()`) · `journalctl -u expense-api`: `Unknown database 'wrong_db'` | Restore `.env` + `sudo systemctl restart expense-api` |
| **2** | **Linux Perms** | `chmod 700 /var/www/expense-tracker` | **`403`/`500`** on `/` · `nginx/error.log`: `(13: Permission denied)` (`ubuntu` stays `750`, web root needs `755`) | `sudo chmod 755 /var/www/expense-tracker` |
| **3** | **Services** | `systemctl stop expense-api` | **`502 Bad Gateway`** · `Active: inactive (dead)` · Port `5000` missing in `ss -tulpn` | `sudo systemctl start expense-api && sleep 3 && ~/health_check.sh` |
| **4** | **Auto-Start** | Bad `ExecStart` (`gunicorn_broken`) | **`status=203/EXEC`** (`No such file or directory`) in `journalctl` · Tested survival with `sudo reboot` | Fix unit + `daemon-reload` + `systemctl enable expense-api` |
| **5** | **Nginx Proxy** | `proxy_pass` changed to `:5999` | `nginx -t` passes syntax, `/` works, `/api` gives **`502`** · `error.log`: `Connection refused ... 127.0.0.1:5999` | Restore `:5000` + `sudo nginx -t && sudo systemctl reload nginx` |
| **6** | **App Logs** | `systemctl stop mysql` (live API) | API returns sanitized **`500 JSON`** · `journalctl -u expense-api` logs Python traceback (`Can't connect to MySQL`) | `sudo systemctl start mysql` |
| **7** | **Nginx/Sys Logs** | Removed `;` after `index index.html` | `systemctl restart nginx` fails · `nginx -t` & `journalctl -u nginx` show exact failing file & line | Restore `;` + `sudo nginx -t && sudo systemctl restart nginx` |
| **8** | **Networking** | Deleted `HTTPS 443` in AWS SG | Public browser **Times Out** · Local `curl -Ik https://127.0.0.1` returns **`200 OK`** → isolates AWS SG drop | Re-add `HTTPS 443` (`0.0.0.0/0`) in AWS SG |

---

## 5. Essential Daily Ops Commands

```bash
# Health check (services + sockets + live HTTPS API)
sudo systemctl is-active expense-api nginx mysql && sudo ss -tulpn | grep -E '80|443|5000|3306' && curl -s https://personal-expense.duckdns.org/api/auth/status

# Log triage (App traceback / Nginx proxy errors / System errors)
sudo journalctl -u expense-api -n 30 --no-pager ; sudo tail -n 15 /var/log/nginx/error.log ; sudo journalctl -p err -n 15 --no-pager

# Safe Nginx edit check
sudo nginx -t && sudo systemctl reload nginx
```
