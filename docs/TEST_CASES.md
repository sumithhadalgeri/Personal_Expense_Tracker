# Test Plan & Pass/Fail Reference — Personal Expense Tracker

**App URL:** `https://personal-expense.duckdns.org` · **Automated Suite:** `backend/test_app.py` (`5/5` passing)

```mermaid
flowchart LR
    U[User Browser] --> A{Auth Check}
    A -- "No Admin Exists" --> B[Bootstrap Admin 201]
    A -- "Valid Token" --> R{Role}
    A -- "Bad Creds / No Token" --> F1[401 Fail]
    R -- "user" --> E[My Expenses CRUD 200/201]
    R -- "user -> Admin Route" --> F2[403 Forbidden]
    R -- "admin" --> AD[All Users + Categories + Roles]
    E -- "Invalid Input" --> F3[400 / 404 Validation Fail]
```

---

## 1. Authentication & Session Tests (`TC-AUTH`)

| Pass Reference | Fail Reference |
| :---: | :---: |
| ![Bootstrap & Sign In Pass](./images/auth_bootstrap_pass.jpg) | ![Registration Validation Fail](./images/auth_validation_fail.jpg) |
| **PASS:** First-run admin claim + valid login | **FAIL:** Password `< 8` chars / invalid email / wrong password |

| ID | Type | Input / Action | Expected Result | Ref |
| :--- | :---: | :--- | :--- | :--- |
| **AUTH-P1** | **PASS** | `GET /api/auth/status` (fresh DB) | `200` `{"has_admin": false}` · Claim Admin banner shown | `test_app.py` |
| **AUTH-P2** | **PASS** | `POST /api/auth/bootstrap-admin` | `201` · First user becomes `admin` | `test_app.py` |
| **AUTH-P3** | **PASS** | Register `Alice@Example.com` + `UserPass123` | `201` · Email lowercased, role forced `"user"`, `scrypt:` hash | `test_app.py` |
| **AUTH-P4** | **PASS** | Login + `GET /api/auth/me` + `POST /api/auth/logout` | `200` · Token issued, then revoked on sign-out | `test_app.py` |
| **AUTH-F1** | **FAIL** | Password `< 8` chars / mismatch / bad email | Blocked in UI + `400 Bad Request` | UI / API |
| **AUTH-F2** | **FAIL** | Duplicate email or second `/bootstrap-admin` | `409 Conflict` | `test_app.py` |
| **AUTH-F3** | **FAIL** | Wrong password / missing or logged-out token | `401 Unauthorized` | `test_app.py` |

---

## 2. Expense CRUD & Validation Tests (`TC-EXP`)

| Pass Reference | Fail Reference |
| :---: | :---: |
| ![Dashboard CRUD Pass](./images/dashboard_crud_pass.jpg) | ![Expense Validation Fail](./images/expense_validation_fail.jpg) |
| **PASS:** Ledger CRUD, filters & live summary totals | **FAIL:** Blank title / `$0.00` amount / invalid date blocked |

| ID | Type | Input / Action | Expected Result | Ref |
| :--- | :---: | :--- | :--- | :--- |
| **EXP-P1** | **PASS** | `POST /api/expenses` (`title`, `42.50`, `2026-12-12`, `category_id: 1`) | `201` · Added to ledger + summary cards recalculate | `test_app.py` |
| **EXP-P2** | **PASS** | `PATCH /api/expenses/<id>` (`amount: 55.75`) | `200` · Row & category total update | `test_app.py` |
| **EXP-P3** | **PASS** | `DELETE /api/expenses/<id>` (Delete → Confirm) | `200` · Removed from DB & totals | `test_app.py` |
| **EXP-P4** | **PASS** | `GET /api/expenses?month=2026-12&category_id=1` | `200` · Filtered rows + accurate `overall_total` | UI / API |
| **EXP-F1** | **FAIL** | Empty title or `amount <= 0` (`0` / `-15`) | UI inline alert + `400 Bad Request` | UI / API |
| **EXP-F2** | **FAIL** | Bad date (`2026-02-30`) or bad filter (`month=2026-13`) | `400 Bad Request` | API |
| **EXP-F3** | **FAIL** | Non-existent `category_id: 9999` | `404 Not Found` | API |

---

## 3. RBAC & Multi-User Isolation Tests (`TC-RBAC`)

| Pass Reference | Fail Reference |
| :---: | :---: |
| ![Admin Panel RBAC Pass](./images/admin_rbac_panel.jpg) | ![Admin Category Delete Fail](./images/rbac_admin_fail.jpg) |
| **PASS:** Admin manages categories & user roles | **FAIL:** In-use category delete (`409`) / unauthorized (`403`) |

| ID | Type | Input / Action | Expected Result | Ref |
| :--- | :---: | :--- | :--- | :--- |
| **RBAC-P1** | **PASS** | Admin views `GET /api/expenses?scope=all` | `200` · Shows all users' expenses + **Owner** column | `test_app.py` |
| **RBAC-P2** | **PASS** | Admin creates & deletes unused `"Travel"` category | `201` / `200` · Synced across app | `test_app.py` |
| **RBAC-P3** | **PASS** | Admin promotes `user` → `admin` | `200` · Admin Panel enabled for promoted user | `test_app.py` |
| **RBAC-F1** | **FAIL** | Bob (`user`) reads/edits/deletes Alice's expense | `[]` on list · `403 Forbidden` on `PATCH` / `DELETE` | `test_app.py` |
| **RBAC-F2** | **FAIL** | Standard `user` calls `?scope=all`, `/admin/*`, or `POST /categories` | `403 Forbidden` · Admin tabs hidden in UI | `test_app.py` |
| **RBAC-F3** | **FAIL** | Admin deletes category that has expenses | `409 Conflict` (`Cannot delete a category...`) | `test_app.py` |
| **RBAC-F4** | **FAIL** | Sole `admin` demotes self to `user` | `400 Bad Request` (`Cannot demote the only remaining admin`) | `test_app.py` |

---

## 4. Infrastructure & Security Tests (`TC-INFRA`)

| Pass Reference | Fail Reference |
| :---: | :---: |
| ![Healthy EC2 Services & Ports](./images/ops_healthy_terminal.jpg) | ![Infrastructure Error States](./images/ops_troubleshooting_errors.jpg) |
| **PASS:** All 3 services `active`, HTTPS `200`, isolated ports | **FAIL:** Upstream `502`, app `500`, `203/EXEC`, `Permission denied` |

| ID | Type | Check | Expected Result |
| :--- | :---: | :--- | :--- |
| **INFRA-P1** | **PASS** | `curl -I http://personal-expense.duckdns.org` | `301` redirect to `https://` + valid TLS `200 OK` |
| **INFRA-P2** | **PASS** | `sudo ss -tulpn` | `80`/`443` on `0.0.0.0`; `5000`/`3306` bound to `127.0.0.1` only |
| **INFRA-P3** | **PASS** | Inspect browser `localStorage` / `sessionStorage` | Zero auth tokens stored in Web Storage (in-memory only) |
| **INFRA-F1** | **FAIL** | External access to `:5000` / `:3306` or untrusted `Origin` | Blocked by Security Group / CORS restricted to production domain |

### Quick Run Commands
```bash
cd backend && python -m unittest test_app.py -v
cd ../frontend && npm run build
```
