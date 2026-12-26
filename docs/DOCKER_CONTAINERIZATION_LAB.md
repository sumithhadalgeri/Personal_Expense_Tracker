# Dockerfiles & Application Containerization Lab

**Stack:** React + Vite + Nginx (`frontend`) · Flask + Gunicorn (`backend`) · MySQL 8.0 (`db`)  
**Files Added:** `backend/Dockerfile`, `frontend/Dockerfile`, `frontend/nginx.conf`, `db/Dockerfile`, `db/my.cnf`, `db/init.sql`, `docker-compose.yml`, `.env.docker.example`

---

## 1. Container Architecture

```mermaid
flowchart LR
    B[Browser] -->|"http://localhost:8080"| F["expense-frontend\n(nginx:1.27-alpine :80)"]
    F -->|"/"| S["Static React SPA\n(/usr/share/nginx/html)"]
    F -->|"/api/* proxy"| A["expense-backend\n(python:3.12-slim :5000\nnon-root appuser)"]
    A -->|"PyMySQL :3306"| D["expense-db\n(mysql:8.0 :3306)"]
    D --> V[("Volume: mysql_data")]
    subgraph Net["Docker Bridge Network: expense-net"]
        F
        A
        D
    end
```

---

## 2. Container Matrix (Images, Env Vars, Ports & Dependencies)

| Service | Base Image | Exposed / Host Port | Key Environment Vars / Args | Notable Dependencies & Security |
| :--- | :--- | :--- | :--- | :--- |
| **`frontend`** | `node:22-alpine` → `nginx:1.27-alpine` *(multi-stage)* | Container `:80` → Host **`8080`** | Build arg `VITE_API_URL=/api` | Node 22 required by Vite 8; Nginx proxies `/api/` → `http://backend:5000/api/` |
| **`backend`** | `python:3.12-slim` | Container `:5000` *(internal only)* | `FLASK_APP`, `PORT`, `DATABASE_URL`, `CORS_ORIGINS` | Added `gunicorn` + `cryptography` (MySQL 8 auth); runs as non-root `appuser` |
| **`db`** | `mysql:8.0` | Container `:3306` *(internal only)* | `MYSQL_DATABASE`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_ROOT_PASSWORD` | `utf8mb4` + UTC via `my.cnf`; persistent volume `mysql_data` |

> **Security:** `.dockerignore` blocks `.env`, `venv/`, `node_modules/`, `dist/`, and `*.db` from build contexts. Only `frontend` publishes a host port; `backend` and `db` stay private inside `expense-net`.

---

## 3. Build & Run

### A. Build & Run with Docker Compose (Recommended)
```bash
cp .env.docker.example .env.docker
# Edit .env.docker with strong passwords (use URL-safe chars: letters, numbers, -, _)

docker compose --env-file .env.docker up --build -d
docker compose --env-file .env.docker ps
```

### B. Standalone Image Builds (Optional Practice)
```bash
docker build -t expense-db:1.0 ./db
docker build -t expense-backend:1.0 ./backend
docker build -t expense-frontend:1.0 --build-arg VITE_API_URL=/api ./frontend
docker images | grep expense-
```

---

## 4. Controlled Failure → Troubleshoot → Fix Drills

```mermaid
flowchart LR
    B[Break Config / Dockerfile] --> L[Inspect Status & Logs]
    L --> F[Fix Root Cause & Rebuild]
    F --> V[Verify healthy + HTTP 200]
```

| Drill | Controlled Mistake (in a test copy / env) | Symptom & Log Clue | Root Cause & Fix |
| :---: | :--- | :--- | :--- |
| **1. Build Failure** | Remove `gunicorn>=22.0.0` from a test build or typo `requirements_bad.txt` in `backend/Dockerfile` | `docker build` fails: `COPY failed` or container exits `gunicorn: command not found` | Restore `COPY requirements.txt .` & keep `gunicorn>=22.0.0` in `requirements.txt`; rebuild `--no-cache` |
| **2. Env / DB Failure** | Change `MYSQL_DATABASE=wrong_db` (or bad password) in `.env.docker` | `expense-backend` exits/restarts; `docker logs expense-backend` shows `Unknown database` or `Access denied` | Fix `.env.docker`, run `docker compose --env-file .env.docker up -d --force-recreate backend` |
| **3. Networking / Proxy Failure** | Change `http://backend:5000/api/` → `http://localhost:5000/api/` in `frontend/nginx.conf` | `/` loads, `/api/` returns **`502`**; `docker logs expense-frontend` shows `Connection refused 127.0.0.1:5000` | Inside containers use Docker DNS service name (`backend`), **not** `localhost`; rebuild `frontend` |
| **4. Real Race Condition** | Fresh MySQL + `gunicorn -w 2` booting both workers simultaneously | `docker logs expense-backend`: `OperationalError (1050, "Table 'categories' already exists")` | Run schema init **once** before `exec gunicorn` in `backend/Dockerfile` `CMD` |

---

## 5. Verification Checklist & Useful Commands

```bash
# 1. Confirm all 3 containers are running & healthy
docker compose --env-file .env.docker ps

# 2. Verify frontend & proxied API
curl -I http://localhost:8080
curl -s http://localhost:8080/api/auth/status

# 3. Run automated backend tests inside the container
docker compose --env-file .env.docker exec backend python -m unittest test_app.py -v

# 4. Inspect logs / verify DB isolation
docker compose --env-file .env.docker logs -n 30 backend frontend db
docker compose --env-file .env.docker exec db mysql -u"$MYSQL_USER" -p -e "SHOW DATABASES;"

# 5. Stop containers (add -v ONLY if you want to wipe mysql_data)
docker compose --env-file .env.docker down
```

### Verification Summary
- [ ] All 3 images build cleanly (`db`, `backend`, `frontend`)
- [ ] `docker compose ps` shows `expense-db`, `expense-backend`, and `expense-frontend` as **`healthy` / `running`**
- [ ] `http://localhost:8080` renders UI and `/api/auth/status` returns `{"has_admin": ...}`
- [ ] `backend` and `db` are not published to the host network (only `8080->80` exposed)
- [ ] All 3 failure drills reproduced, diagnosed via `docker logs`, fixed, and re-verified
- [ ] `.env.docker` is excluded from Git (only `.env.docker.example` committed)
