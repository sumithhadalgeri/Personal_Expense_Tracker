Software Test Plan & Test Cases
Project: Personal Expense Tracker (3-Tier Web Application)
Repository: sumithhadalgeri/Personal_Expense_Tracker
Production URL: https://personal-expense.duckdns.org
Automated Backend Test Suite: backend/test_app.py (unittest)
Document Version: 1.0
Last Updated: 2026-12-13
1. Test Scope & Strategy
This document defines functional, validation, security/RBAC, UI, and cloud-deployment verification test cases for the Personal Expense Tracker.
Test Suite	Coverage Area	Execution Mode
Suite 1 (TC-AUTH)	First-run admin bootstrap, registration, scrypt hashing, login/logout, token expiration & UI form validation	Automated (backend/test_app.py) + Manual UI
Suite 2 (TC-EXP)	Expense creation, editing, inline delete confirmation, filtering (month, category_id), and summary totals	Automated (backend/test_app.py) + Manual UI
Suite 3 (TC-RBAC)	Multi-user data isolation, user vs admin API/UI permissions, category lifecycle, and last-admin protection	Automated (backend/test_app.py) + Manual UI
Suite 4 (TC-INFRA)	HTTPS/TLS termination, HTTP-to-HTTPS redirect, Nginx reverse proxy, port isolation, CORS, and session storage posture	Manual CLI / Browser DevTools
Preconditions
Backend Automated Run: Python 3.12 virtual environment with backend/requirements.txt installed (python -m unittest test_app.py -v uses an isolated in-memory SQLite database).
Live / Full-Stack Run: Backend running against MySQL 8.0 (expenses_db) or SQLite, with frontend built (npm run build) and served behind Nginx on https://personal-expense.duckdns.org (or locally via Vite on http://localhost:5173).
2. Suite 1 — Authentication & Session Lifecycle
Test ID	Scenario	Preconditions	Test Steps	Expected Result	Automated / Status
TC-AUTH-01	Check auth status on fresh database	Database has zero admin users	1. Send GET /api/auth/status (or load the app login screen).	API returns 200 OK with {"has_admin": false}. UI displays the "First-run administrator setup available" banner and Admin Setup tab.	test_auth_status_and_admin_bootstrap_lock
TC-AUTH-02	Claim initial administrator account	has_admin == false	1. Open Admin Setup (Claim Admin).
2. Enter Name, Email, Password (>= 8 chars), and matching Confirm Password.
3. Submit (POST /api/auth/bootstrap-admin).	API returns 201 Created with token and user.role === "admin". Any legacy expenses with user_id IS NULL are assigned to this admin. User lands on dashboard with Admin Panel visible.	test_auth_status_and_admin_bootstrap_lock
TC-AUTH-03	Prevent second admin bootstrap	At least one admin user exists	1. Send POST /api/auth/bootstrap-admin with valid JSON credentials.	API rejects with 409 Conflict ("An administrator account already exists..."). UI hides the Admin Setup tab when has_admin == true.	test_auth_status_and_admin_bootstrap_lock
TC-AUTH-04	Standard user registration & privilege escalation prevention	App is running	1. Submit POST /api/auth/register with {"name": "Alice", "email": "ALICE@Example.com", "password": "SuperSecret99", "role": "admin"}.	API ignores client-supplied "role": "admin" and returns 201 Created with user.role === "user" and lowercased email (alice@example.com). Password in users table starts with scrypt:.	test_registration_hashes_password_and_enforces_user_role
TC-AUTH-05	Registration input validation (UI & API)	User is on Register tab	Test invalid inputs sequentially:
1. Invalid email format (alice@invalid)
2. Empty full name
3. Password < 8 characters
4. Mismatched Confirm Password (UI)
5. Already-registered email (API)	1–4. UI blocks submission and displays field-specific inline alert messages.
5. API returns 409 Conflict ("An account with this email is already registered.").	Manual UI / API
TC-AUTH-06	Sign in with invalid credentials	Registered user exists	1. On Sign In, enter valid email and wrong password.
2. Submit (POST /api/auth/login).	API returns 401 Unauthorized ("Invalid email or password."). UI displays red error banner without leaking whether email or password failed.	test_login_logout_and_protected_routes
TC-AUTH-07	Sign in with valid credentials & password visibility toggle	Registered user exists	1. Type password and click the Show password eye icon.
2. Click Sign In (POST /api/auth/login).	Password field toggles password ↔ text. API returns 200 OK with Bearer token and user object; dashboard loads user expenses and summary cards.	test_login_logout_and_protected_routes
TC-AUTH-08	Protected endpoints reject unauthenticated requests	No Authorization header (or malformed token)	1. Send GET /api/expenses, GET /api/categories, and GET /api/auth/me without a valid Bearer <token> header.	All protected endpoints return 401 Unauthorized ("Authentication required." or "Invalid or expired session token.").	test_login_logout_and_protected_routes
TC-AUTH-09	Sign out revokes active session token	User is signed in with valid token T	1. Click Sign Out (POST /api/auth/logout with Bearer T).
2. Replay GET /api/auth/me with token T.	Logout returns 200 OK, removes token record from auth_tokens, returns user to AuthScreen, and replaying token T returns 401 Unauthorized.	test_login_logout_and_protected_routes
TC-AUTH-10	Expired session token rejection	auth_tokens.expires_at is <= current UTC time (24h TTL elapsed)	1. Send GET /api/expenses using an expired token.	API deletes the expired token row from auth_tokens and returns 401 Unauthorized ("Session expired. Please sign in again.").	Manual DB / API
3. Suite 2 — Expense CRUD, Filtering & Summary Rollups
Test ID	Scenario	Preconditions	Test Steps	Expected Result	Automated / Status
TC-EXP-01	Default categories auto-seeded on startup	Fresh database initialized by create_app()	1. Sign in as any user and inspect Category dropdown (GET /api/categories).	Returns 200 OK with 5 alphabetically sorted default categories: Bills, Entertainment, Food, Shopping, Transport.	Manual / Startup
TC-EXP-02	Create a valid expense (with optional note)	Signed-in user on Expenses view	1. Fill Title (Neighborhood Groceries), Amount (42.75), Date (2026-12-12), Category (Food), Note (Weekly produce).
2. Click Add Expense (POST /api/expenses).	API returns 201 Created. Form clears inputs, new row appears at top of Expense Ledger, and Total Spend + Food summary cards update immediately.	test_user_expense_isolation_and_crud
TC-EXP-03	Expense form validation (empty, zero/negative, over-limit)	Signed-in user on Log Expense form	Submit with:
1. Blank Title
2. Amount 0 or -5.00
3. Blank/invalid Date
4. Note > 500 chars (API) or non-existent category_id=9999 (API)	UI shows inline validation errors and aborts submission. Direct API invalid payloads return 400 Bad Request (or 404 Not Found for missing category).	Manual UI / API
TC-EXP-04	Edit an existing expense	User has at least 1 recorded expense	1. Click Edit on a ledger row.
2. Verify form switches to Edit Expense and pre-populates fields.
3. Change Amount from 18.50 to 22.00 and click Save Changes (PATCH /api/expenses/<id>).	API returns 200 OK with updated values (22.00). Ledger row and summary cards reflect the new total; form exits edit mode.	test_user_expense_isolation_and_crud
TC-EXP-05	Cancel editing an expense	Form is currently in Edit Expense mode	1. Modify Title text.
2. Click Cancel.	Edits are discarded, no PATCH request is sent, and form resets to Log Expense.	Manual UI
TC-EXP-06	Delete an expense with two-step inline confirmation	User has at least 1 recorded expense	1. Click Delete on a row.
2. Verify Confirm and Cancel buttons appear inline.
3. Click Confirm (DELETE /api/expenses/<id>).	API returns 200 OK. Expense disappears from ledger and summary totals decrement accordingly. Clicking Cancel before Confirm leaves the record untouched.	test_user_expense_isolation_and_crud
TC-EXP-07	Filter expenses by Month and Category	User has expenses across multiple months and categories	1. Select a specific Month (or click This month) and a Category dropdown (or click a category summary card).
2. Click Reset (Clear Filters).	GET /api/expenses and GET /api/expenses/summary query parameters filter both the ledger and summary cards accurately. Reset restores all records.	Manual UI
TC-EXP-08	Invalid filter query parameters rejected by API	Signed-in user	1. Call GET /api/expenses?month=2026-13.
2. Call GET /api/expenses?category_id=abc.
3. Call GET /api/expenses?scope=invalid.	Each request returns 400 Bad Request with a descriptive validation error message.	Manual API
TC-EXP-09	Summary rollup math & rounding accuracy	User has expenses 10.10, 20.25, 5.00 across two categories	1. Call GET /api/expenses/summary or inspect top summary cards.	overall_total equals 35.35; by_category lists every category sorted by highest spend first, with 0.00 for unused categories.	test_user_expense_isolation_and_crud
TC-EXP-10	Empty state & quick-focus CTA	User has 0 expenses	1. Sign in as newly registered user.
2. Click Log First Expense (or top-bar Log Expense).	Ledger displays "No expenses recorded yet". Clicking CTA scrolls to and focuses the Title input in the Log Expense form.	Manual UI
4. Suite 3 — Role-Based Access Control (RBAC) & Tenant Isolation
Test ID	Scenario	Preconditions	Test Steps	Expected Result	Automated / Status
TC-RBAC-01	Cross-user expense read isolation	Alice and Bob are both user accounts; Alice owns expense E1	1. Sign in as Bob.
2. Request GET /api/expenses and GET /api/expenses/summary.	Bob receives [] and overall_total: 0.0. Alice's expense E1 is never exposed to Bob.	test_user_expense_isolation_and_crud
TC-RBAC-02	Cross-user expense write/delete protection	Bob (user) knows Alice's expense ID E1	1. As Bob, send PATCH /api/expenses/E1 with {"amount": 99.0}.
2. As Bob, send DELETE /api/expenses/E1.	Both requests fail with 403 Forbidden ("Forbidden. You can only modify/delete your own expenses.").	test_user_expense_isolation_and_crud
TC-RBAC-03	Standard user blocked from ?scope=all and admin endpoints	Signed in as standard user	1. Request GET /api/expenses?scope=all, GET /api/admin/users, PATCH /api/admin/users/<id>/role, and POST /api/categories.
2. Inspect UI navigation bar.	All API calls return 403 Forbidden. UI hides Admin Panel nav button and My Expenses / All Users scope toggle.	test_role_based_access_controls
TC-RBAC-04	Admin inspects all users' expenses (scope=all)	Admin signed in; standard user has expenses	1. On Expenses, switch Scope toggle from My Expenses to All Users (GET /api/expenses?scope=all).	Ledger displays an Owner column (owner_name and owner_email) alongside all users' expenses and aggregate summary totals.	test_role_based_access_controls
TC-RBAC-05	Admin creates & deletes unused category (and blocks duplicate)	Signed in as admin	1. Navigate to Admin Panel → Expense Categories.
2. Add "Travel".
3. Attempt to add "travel" (case-insensitive duplicate).
4. Delete unused "Travel".	Step 2 returns 201 Created and updates dropdowns globally. Step 3 returns 409 Conflict. Step 4 returns 200 OK and removes "Travel".	test_role_based_access_controls
TC-RBAC-06	Prevent deleting category currently in use	Category Travel has >= 1 linked expense	1. As admin, click Delete next to Travel (DELETE /api/categories/<id>).	API returns 409 Conflict ("Cannot delete a category that still has recorded expenses."). UI displays alert banner; category remains intact.	test_role_based_access_controls
TC-RBAC-07	Admin promotes standard user to admin	Admin + standard user Member exist	1. In Admin Panel → User Accounts & Roles, change Member's role dropdown from user to admin (PATCH /api/admin/users/<id>/role).
2. Sign in as Member.	API returns 200 OK (role: "admin"). Member now sees Admin Panel and can manage categories and users.	test_role_based_access_controls
TC-RBAC-08	Protect against demoting the last remaining admin	Only 1 admin exists in users table	1. As the sole admin, select user on your own account (PATCH /api/admin/users/<self>/role).	API rejects with 400 Bad Request ("Cannot demote the only remaining administrator account."), preventing administrative lockout.	test_role_based_access_controls
5. Suite 4 — AWS Cloud Infrastructure, HTTPS & Security Hardening
Test ID	Scenario	Target / Tool	Test Steps	Expected Result
TC-INFRA-01	Mandatory HTTP-to-HTTPS redirection	Production EC2 (personal-expense.duckdns.org)	Run curl -I http://personal-expense.duckdns.org	Returns 301 Moved Permanently with Location: https://personal-expense.duckdns.org/.
TC-INFRA-02	Valid TLS certificate & HTTPS delivery	Browser / curl -I https://personal-expense.duckdns.org	Open https://personal-expense.duckdns.org in browser and inspect certificate details.	Returns 200 OK with valid Let's Encrypt certificate (CN=personal-expense.duckdns.org), no mixed-content warnings.
TC-INFRA-03	Nginx SPA fallback & /api/ reverse proxy	Production Nginx (expense-tracker)	1. Request https://personal-expense.duckdns.org/api/auth/status.
2. Request https://personal-expense.duckdns.org/nonexistent-spa-route directly.	1. Proxies cleanly to Gunicorn (127.0.0.1:5000) and returns JSON {"has_admin": ...} (200 OK).
2. Serves /var/www/expense-tracker/index.html (200 OK) via try_files.
TC-INFRA-04	Internal service port isolation	External host / AWS Security Group	Attempt external connection to 13.236.98.216:5000 (Flask) and 13.236.98.216:3306 (MySQL).	Connections time out / are blocked by AWS Security Group and loopback 127.0.0.1 binding.
TC-INFRA-05	Restricted CORS origin enforcement	Production API (CORS_ORIGINS)	Send OPTIONS / GET with Origin: https://evil.example.com to https://personal-expense.duckdns.org/api/auth/status.	Access-Control-Allow-Origin does not return * or https://evil.example.com; only https://personal-expense.duckdns.org is permitted.
TC-INFRA-06	In-memory token handling (no Web Storage leakage)	Browser DevTools (Application tab)	Sign in on https://personal-expense.duckdns.org, then inspect localStorage, sessionStorage, and document.cookie.	No auth token or user credentials are written to localStorage, sessionStorage, or cookies; refreshing the page safely prompts re-authentication.
6. Test Execution Commands & Sign-Off Summary
Quick Verification Commands
Bash
# 1. Run automated backend unit & RBAC tests
cd backend
python -m unittest test_app.py -v

# 2. Verify TypeScript compilation & production frontend bundle
cd ../frontend
npm run build

# 3. Verify live production endpoints
curl -I http://personal-expense.duckdns.org
curl -s https://personal-expense.duckdns.org/api/auth/status
Execution Summary Matrix
Suite	Total Cases	Automated	Manual	Latest Verification Status
Suite 1: Auth & Session Lifecycle	10	4	6	test_app.py 5/5 passed (2026-12-12); ready for UI/API sign-off
Suite 2: Expense CRUD & Rollups	10	2	8	Core CRUD & rollup verified via test_app.py
Suite 3: RBAC & Tenant Isolation	8	5	3	Isolation, admin endpoints, category lock & last-admin guard verified
Suite 4: AWS Cloud & Security	6	0	6	HTTPS (personal-expense.duckdns.org) & Nginx verified 200 OK
Total	34	11	23	—
7. Sample Test Cases — Positive (Should Pass) vs. Negative (Should Fail)
Use these concrete inputs to verify expected pass and fail behavior in both the web UI and REST API.
7.1 Sample Cases That Should Work (Pass)
ID	Action	Sample Input (UI / JSON Payload)	Expected Result
PASS-01	Register a standard user	{"name": "Alice", "email": "Alice@Example.com", "password": "UserPass123"}	201 Created — Email normalized to alice@example.com, role set to "user", dashboard opens.
PASS-02	Log a valid expense	{"title": "Neighborhood Groceries", "amount": 42.5, "date": "2026-12-12", "category_id": 1, "note": "Fresh produce"}	201 Created — Expense appears at top of ledger and Total Spend increases by $42.50.
PASS-03	Update own expense	PATCH /api/expenses/1 with {"amount": 55.75, "note": "Updated receipt"}	200 OK — Row updates to $55.75 and category/overall summary cards recalculate.
PASS-04	Filter by month & category	GET /api/expenses?month=2026-12&category_id=1 (or UI Month + Category filters)	200 OK — Displays only matching December 2026 expenses for that category.
PASS-05	Admin creates unused category	As admin, POST /api/categories with {"name": "Travel"}	201 Created — "Travel" becomes selectable in all users' expense forms.
7.2 Sample Cases That Should Fail (Blocked / Rejected)
ID	Action	Sample Input (UI / JSON Payload)	Expected Failure Behavior
FAIL-01	Expense with 0 or negative amount	{"title": "Free Lunch", "amount": 0, "date": "2026-12-12", "category_id": 1} (or -15)	Blocked — UI shows "Enter an amount greater than $0.00."; API returns 400 Bad Request.
FAIL-02	Expense with empty title or invalid date	{"title": " ", "amount": 12, "date": "2026-02-30", "category_id": 1}	Blocked — UI blocks empty title; API returns 400 Bad Request for empty title or invalid YYYY-MM-DD date.
FAIL-03	Expense with unknown category ID	{"title": "Taxi", "amount": 18.0, "date": "2026-12-12", "category_id": 9999}	Rejected — API returns 404 Not Found ("Category with id 9999 not found.").
FAIL-04	Short password or duplicate email	Register with {"name": "Bob", "email": "alice@example.com", "password": "123"}	Blocked — Password < 8 chars fails with 400 / inline error; duplicate email fails with 409 Conflict.
FAIL-05	Sign in with wrong password or stale token	Login with "WrongPass1" or call GET /api/expenses without Bearer token / after Sign Out	Rejected — API returns 401 Unauthorized.
FAIL-06	User modifies another user's expense	Bob (user) sends PATCH or DELETE to /api/expenses/<Alice_id>	Rejected — API returns 403 Forbidden ("Forbidden. You can only modify/delete your own expenses.").
FAIL-07	Standard user attempts admin action	user sends GET /api/expenses?scope=all, GET /api/admin/users, or POST /api/categories	Rejected — API returns 403 Forbidden.
FAIL-08	Delete category that has expenses	Admin sends DELETE /api/categories/<id> while expenses still reference that category	Rejected — API returns 409 Conflict ("Cannot delete a category that still has recorded expenses.").
FAIL-09	Demote the sole remaining admin	Sole admin sends PATCH /api/admin/users/<self_id>/role with {"role": "user"}	Rejected — API returns 400 Bad Request ("Cannot demote the only remaining administrator account.").
FAIL-10	Second admin bootstrap attempt	POST /api/auth/bootstrap-admin when an admin account already exists	Rejected — API returns 409 Conflict ("An administrator account already exists...").


