# Personal Expense Tracker

A 3-tier **Personal Expense Tracker** web application built with **React (Vite + Tailwind CSS)**, a **Python Flask REST API**, and a **SQLite** database via **SQLAlchemy**.

---

## Architecture Overview

1. **Presentation Tier (`frontend/`)**
   - Built with React 19, TypeScript, Vite, and Tailwind CSS.
   - Communicates with the backend REST API via `VITE_API_URL` (`http://localhost:5000/api` by default).
   - Provides overall spend and per-category summary cards, an Add/Edit expense form with validation, and a filterable expense ledger table (filter by `YYYY-MM` month and category).

2. **Application Tier (`backend/`)**
   - Python Flask REST API (`routes.py`) mounted under `/api` with CORS enabled for `http://localhost:5173`.
   - Validates payloads (`title`, `amount > 0`, `YYYY-MM-DD` date, `category_id`, optional `note`) and returns structured JSON responses and HTTP status codes (`200`, `201`, `400`, `404`).

3. **Data Tier (`backend/models.py` + SQLite)**
   - SQLAlchemy ORM models (`Category` and `Expense`) stored in SQLite (`sqlite:///expenses.db` via `DATABASE_URL` fallback).
   - Automatic schema creation via `db.create_all()` on startup and idempotent sample data seeding via `seed.py`.

---

## Repository Structure

```text
.
├── backend/
│   ├── .env.example
│   ├── app.py
│   ├── models.py
│   ├── requirements.txt
│   ├── routes.py
│   └── seed.py
├── frontend/
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   └── src/
│       ├── App.tsx
│       ├── ExpenseTrackerApp.tsx
│       ├── api.ts
│       ├── index.css
│       ├── main.tsx
│       ├── types.ts
│       └── components/
│           ├── ExpenseForm.tsx
│           ├── ExpenseTable.tsx
│           └── SummaryCards.tsx
├── .gitignore
└── README.md
```

---

## Local Setup

### Prerequisites

- **Python 3.10+**
- **Node.js 18+** and **npm**

### 1. Backend Setup (`backend/`)

```bash
cd backend

# Create and activate a virtual environment
python -m venv venv
# On macOS/Linux:
source venv/bin/activate
# On Windows (PowerShell):
# .\venv\Scripts\Activate.ps1

# Install dependencies
pip install -r requirements.txt

# Configure environment variables
cp .env.example .env

# Seed default categories (Food, Transport, Bills, Shopping, Entertainment)
# and 3 sample expenses (safe to run multiple times)
python seed.py

# Start the Flask server on http://localhost:5000
python app.py
```

### 2. Frontend Setup (`frontend/`)

Open a new terminal window:

```bash
cd frontend

# Install dependencies
npm install

# Configure API base URL
cp .env.example .env

# Start the Vite dev server on http://localhost:5173
npm run dev
```

Visit `http://localhost:5173` in your browser.

---

## REST API Documentation

Base URL: `http://localhost:5000/api`

### `GET /api/categories`
Returns all categories ordered alphabetically by name.

- **Response (`200 OK`)**
```json
[
  { "id": 1, "name": "Bills" },
  { "id": 2, "name": "Entertainment" },
  { "id": 3, "name": "Food" },
  { "id": 4, "name": "Shopping" },
  { "id": 5, "name": "Transport" }
]
```

### `GET /api/expenses`
Returns expenses ordered by `date` descending, then `id` descending.

- **Optional Query Parameters**
  - `category_id` (integer): Filter expenses by category ID.
  - `month` (`YYYY-MM`): Filter expenses within a specific calendar month.
- **Response (`200 OK`)**
```json
[
  {
    "id": 3,
    "title": "Fiber Internet Bill",
    "amount": 65.0,
    "date": "2026-12-08",
    "note": "Monthly home broadband plan",
    "category_id": 1,
    "category": "Bills",
    "created_at": "2026-12-08T18:00:00+00:00"
  }
]
```
- **Errors**: `400 Bad Request` if `category_id` or `month` format is invalid.

### `GET /api/expenses/summary`
Returns overall spend and per-category breakdown.

- **Optional Query Parameters**
  - `month` (`YYYY-MM`): Scope totals to a specific calendar month.
- **Response (`200 OK`)**
```json
{
  "overall_total": 187.5,
  "by_category": [
    { "category": "Food", "total": 84.5 },
    { "category": "Bills", "total": 65.0 },
    { "category": "Transport", "total": 38.0 },
    { "category": "Entertainment", "total": 0.0 },
    { "category": "Shopping", "total": 0.0 }
  ]
}
```
- **Errors**: `400 Bad Request` if `month` format is invalid.

### `POST /api/expenses`
Creates a new expense in SQLite.

- **Request Body (`application/json`)**
```json
{
  "title": "Weekly Groceries",
  "amount": 84.5,
  "date": "2026-12-06",
  "category_id": 3,
  "note": "Produce, dairy, and pantry staples"
}
```
- **Responses**:
  - `201 Created`: Returns the created expense object.
  - `400 Bad Request`: Missing/invalid `title`, `amount <= 0`, or invalid `date`.
  - `404 Not Found`: Referenced `category_id` does not exist.

### `PATCH /api/expenses/<int:id>`
Updates one or more fields (`title`, `amount`, `date`, `category_id`, `note`) on an existing expense.

- **Request Body (`application/json`)**
```json
{
  "title": "Updated Groceries",
  "amount": 92.25
}
```
- **Responses**:
  - `200 OK`: Returns the updated expense object.
  - `400 Bad Request`: Invalid field value or empty payload.
  - `404 Not Found`: Expense or referenced `category_id` does not exist.

### `DELETE /api/expenses/<int:id>`
Deletes an expense by ID.

- **Responses**:
  - `200 OK`: `{ "message": "Expense deleted.", "id": 1 }`
  - `404 Not Found`: Expense does not exist.
