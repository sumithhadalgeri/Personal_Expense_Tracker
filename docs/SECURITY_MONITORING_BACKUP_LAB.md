# AWS Security, Monitoring, Backup & Automation Lab (7 Tasks)

**Instance:** `i-06989d20ab890f131` (`ap-southeast-2`, Ubuntu 24.04) · **URL:** `https://personal-expense.duckdns.org`

---

## 1. Hardened Architecture Overview

```mermaid
flowchart LR
    U[User HTTPS] -->|"80 -> 443 only"| SG["Security Group\n(22 & 3306 Closed)"]
    ADM[Admin] -->|"IAM Session Manager"| SSM["ec2-ssm-role\n(SSM + CWAgent)"]
    SG --> EC2["EC2 expense-tracker\n(.env chmod 600)"]
    SSM --> EC2
    EC2 -->|"Metrics + Logs"| CW["CloudWatch\nCPU / Mem / Disk / Logs / Alarm"]
    EC2 -->|"Snap + AMI"| EBS["EBS Snapshot & AMI\n(Restore Tested)"]
    EC2 -->|"mysqldump"| DBB["DB Backup -> Test DB\n(Integrity Verified)"]
    EC2 --> SH["health_check.sh\n(Services + API + Disk/Mem)"]
```

---

## 2. 7-Task Matrix (Action → Check/Risk → Fix/Verify)

| # | Task | Flow / Test Performed | Risk / Signal Noticed | Fix / Verification |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **AWS Security** | Attached `ec2-ssm-role` (`AmazonSSMManagedInstanceCore`), closed `22/TCP`; tested `.env` at `644` & temp `3306/TCP` rule | `644` exposes DB creds to local users; `3306` open to `0.0.0.0/0` invites scans | `chmod 600 backend/.env` · Delete `3306` & `22` rules · SG allows only `80/443` |
| **2** | **CloudWatch** | Attached `CloudWatchAgentServerPolicy`, installed CWAgent (`mem`, `disk`, Nginx error log), created `expense-tracker-high-cpu` (`>70%`); ran `timeout 120 yes` + test log line | CPU spike visible in EC2/CW (`t3.micro` 2 vCPU: 1 `yes` ≈ 50%); `mem_used_percent`, `used_percent` & log stream populated | Stopped `yes` (`pkill yes`) · CPU returned to `0%` · Log entry verified in `/expense-tracker/nginx-error` |
| **3** | **EC2 Backup** | Created EBS snapshot (`expense-tracker-lab-snap`) & AMI (`expense-tracker-lab-ami`, *Reboot instance* unchecked) | Snapshots start `Pending (0%)` and take ~3–8 min; AMI recovery preserves services & `600` `.env` | Launch `expense-tracker-restore-test` → verify `active` x3 + `/api/auth/status` → **terminate & delete lab backups** |
| **4** | **DB Backup** | `mysqldump` `expenses_db` → restore into separate `expenses_test_restore` → `DELETE` rows to simulate loss | `expenses_test_restore.expenses` dropped to `0` rows (production untouched) | Re-import dump → compare `COUNT(*)` (`prod` vs `restored`) → `DROP DATABASE expenses_test_restore` |
| **5** | **Bash Script** | Built `~/health_check.sh` (`expense-api`, `nginx`, `mysql`, `:5000`, `df`, `free`); tested typo copy (`expense_api_typo`, `:5999`) | `bash -x` flagged `[FAIL] expense_api_typo is NOT active` & `HTTP 000` | Fixed typos, verified `[OK]` across all checks, deleted test copy |
| **6** | **Arch Docs** | Audited `docs/AWS_DEPLOYMENT_ARCHITECTURE.md` against live state | Gap: old docs still listed SSH `22/TCP` and lacked `ec2-ssm-role`, CWAgent & `600` `.env` | Updated `docs/AWS_DEPLOYMENT_ARCHITECTURE.md` to match live hardened setup |
| **7** | **Recovery Docs** | Tested documented `stop -> status -> start -> health_check.sh` recovery steps against live `expense-api` | **Real gap found:** running `health_check.sh` immediately after `systemctl start` gave `HTTP 000` while Gunicorn booted | Added `sleep 3` before health checks, `;` after `systemctl status`, and `nginx -t` before `reload` in docs |

---

## 3. Backup, Restore & Automation Flows

```mermaid
flowchart LR
    subgraph DB["Task 4: Safe DB Restore Drill"]
        P[(expenses_db)] -->|mysqldump| D[/tmp/expenses_backup.sql/]
        D -->|restore| T[(expenses_test_restore)]
        T -->|DELETE rows| L[0 Rows Simulated Loss]
        D -->|re-restore + COUNT check| V[Integrity Verified]
        V -->|cleanup| X[DROP test DB + rm .sql]
    end
```

```mermaid
flowchart LR
    subgraph SH["Task 5: health_check.sh Flow"]
        S1[Start] --> S2{expense-api, nginx, mysql active?}
        S2 -- Yes --> S3{HTTP :5000/api/auth/status == 200?}
        S2 -- No --> F["[FAIL] exit 1"]
        S3 -- Yes --> S4["df -h / & free -h -> [OK] exit 0"]
        S3 -- No --> F
    end
```

---

## 4. Free-Tier Cleanup Checklist & Key Commands

- [ ] Terminate `expense-tracker-restore-test` EC2 instance *(do **not** touch `expense-tracker`)*
- [ ] Deregister `expense-tracker-lab-ami` & delete lab EBS snapshots
- [ ] Drop `expenses_test_restore` & remove `/tmp/expenses_backup.sql`
- [ ] Confirm CloudWatch stays inside Free Tier (`<= 10` alarms, `<= 10` custom metrics, `<= 5 GB` logs)

```bash
# Task 1: Verify least-privilege permissions & SSM access
ls -la ~/Personal_Expense_Tracker/backend/.env && sudo systemctl is-active expense-api nginx mysql

# Task 2: Check CloudWatch Agent status
sudo /opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl -m ec2 -a status

# Task 4: Safe compressed DB backup (never overwrite live DB during drills)
mysqldump -h 127.0.0.1 -u expense_user -p expenses_db | gzip > ~/expenses_backup_$(date +%F).sql.gz

# Task 5: Trace a broken script
bash -n ~/health_check_broken.sh && bash -x ~/health_check_broken.sh
```
