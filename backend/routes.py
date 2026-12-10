from functools import wraps
import hashlib
import math
import re
import secrets
from datetime import datetime, timedelta, timezone
from flask import Blueprint, g, jsonify, request
from sqlalchemy import and_, func
from sqlalchemy.orm import joinedload

from models import AuthToken, Category, Expense, User, db

api_bp = Blueprint("api", __name__, url_prefix="/api")

MONTH_PATTERN = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")
EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
VALID_ROLES = {"user", "admin"}
TOKEN_TTL_HOURS = 24


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _issue_token(user: User) -> str:
    raw_token = secrets.token_urlsafe(32)
    expires_at = datetime.now(timezone.utc) + timedelta(hours=TOKEN_TTL_HOURS)
    record = AuthToken(
        token_hash=_hash_token(raw_token),
        user_id=user.id,
        expires_at=expires_at,
    )
    db.session.add(record)
    db.session.commit()
    return raw_token


def _normalize_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def require_auth(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        auth_header = request.headers.get("Authorization", "")
        if not auth_header.startswith("Bearer "):
            return jsonify({"error": "Authentication required."}), 401

        raw_token = auth_header[7:].strip()
        if not raw_token:
            return jsonify({"error": "Authentication required."}), 401

        token_record = (
            AuthToken.query.options(joinedload(AuthToken.user))
            .filter_by(token_hash=_hash_token(raw_token))
            .first()
        )
        if token_record is None or token_record.user is None:
            return jsonify({"error": "Invalid or expired session token."}), 401

        if _normalize_utc(token_record.expires_at) <= datetime.now(timezone.utc):
            db.session.delete(token_record)
            db.session.commit()
            return jsonify({"error": "Session expired. Please sign in again."}), 401

        g.current_user = token_record.user
        g.current_token = token_record
        return fn(*args, **kwargs)

    return wrapper


def require_role(*allowed_roles: str):
    def decorator(fn):
        @wraps(fn)
        @require_auth
        def wrapper(*args, **kwargs):
            if g.current_user.role not in allowed_roles:
                return (
                    jsonify(
                        {
                            "error": "Forbidden. Administrator privileges are required for this action."
                        }
                    ),
                    403,
                )
            return fn(*args, **kwargs)

        return wrapper

    return decorator


def _validate_date_str(value: object) -> str | None:
    if not isinstance(value, str) or len(value) != 10:
        return None
    try:
        datetime.strptime(value, "%Y-%m-%d")
        return value
    except ValueError:
        return None


def _parse_positive_amount(value: object) -> float | None:
    if isinstance(value, bool) or value is None:
        return None
    try:
        num = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(num) or num <= 0:
        return None
    return round(num, 2)


def _parse_int_id(value: object) -> int | None:
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, int):
        return value if value > 0 else None
    if isinstance(value, str) and value.strip().isdigit():
        parsed = int(value.strip())
        return parsed if parsed > 0 else None
    return None


def _validate_registration_fields(payload: object):
    if not isinstance(payload, dict):
        return None, jsonify({"error": "Request body must be valid JSON."}), 400

    name_raw = payload.get("name")
    if not isinstance(name_raw, str) or not name_raw.strip():
        return None, jsonify({"error": "Field 'name' is required."}), 400
    name = name_raw.strip()
    if len(name) > 120:
        return None, jsonify({"error": "Field 'name' must be 120 characters or fewer."}), 400

    email_raw = payload.get("email")
    if not isinstance(email_raw, str) or not email_raw.strip():
        return None, jsonify({"error": "Field 'email' is required."}), 400
    email = email_raw.strip().lower()
    if len(email) > 255 or not EMAIL_PATTERN.match(email):
        return None, jsonify({"error": "Enter a valid email address."}), 400

    password_raw = payload.get("password")
    if not isinstance(password_raw, str) or len(password_raw) < 8:
        return (
            None,
            jsonify({"error": "Password must be at least 8 characters long."}),
            400,
        )
    if len(password_raw) > 128:
        return (
            None,
            jsonify({"error": "Password must be 128 characters or fewer."}),
            400,
        )

    return (name, email, password_raw), None, None


# ---------------------------------------------------------------------------
# Authentication & Session Endpoints
# ---------------------------------------------------------------------------


@api_bp.get("/auth/status")
def auth_status():
    has_admin = User.query.filter_by(role="admin").first() is not None
    return jsonify({"has_admin": has_admin}), 200


@api_bp.post("/auth/bootstrap-admin")
def bootstrap_admin():
    if User.query.filter_by(role="admin").first() is not None:
        return (
            jsonify(
                {
                    "error": "An administrator account already exists. Please sign in or ask an admin to promote your account."
                }
            ),
            409,
        )

    fields, err_resp, err_code = _validate_registration_fields(request.get_json(silent=True))
    if err_resp is not None:
        return err_resp, err_code

    name, email, password = fields
    if User.query.filter_by(email=email).first() is not None:
        return jsonify({"error": "An account with this email already exists."}), 409

    admin_user = User(name=name, email=email, role="admin")
    admin_user.set_password(password)
    db.session.add(admin_user)
    db.session.flush()

    # Attach any legacy pre-auth expenses without an owner to the initial admin
    Expense.query.filter(Expense.user_id.is_(None)).update(
        {"user_id": admin_user.id}, synchronize_session=False
    )
    db.session.commit()

    token = _issue_token(admin_user)
    return jsonify({"token": token, "user": admin_user.to_dict()}), 201


@api_bp.post("/auth/register")
def register():
    fields, err_resp, err_code = _validate_registration_fields(request.get_json(silent=True))
    if err_resp is not None:
        return err_resp, err_code

    name, email, password = fields
    if User.query.filter_by(email=email).first() is not None:
        return jsonify({"error": "An account with this email is already registered."}), 409

    # Public registration always assigns standard 'user' role to prevent privilege escalation.
    user = User(name=name, email=email, role="user")
    user.set_password(password)
    db.session.add(user)
    db.session.commit()

    token = _issue_token(user)
    return jsonify({"token": token, "user": user.to_dict()}), 201


@api_bp.post("/auth/login")
def login():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Request body must be valid JSON."}), 400

    email_raw = payload.get("email")
    password_raw = payload.get("password")
    if (
        not isinstance(email_raw, str)
        or not email_raw.strip()
        or not isinstance(password_raw, str)
        or not password_raw
    ):
        return jsonify({"error": "Email and password are required."}), 400

    email = email_raw.strip().lower()
    user = User.query.filter_by(email=email).first()
    if user is None or not user.check_password(password_raw):
        return jsonify({"error": "Invalid email or password."}), 401

    token = _issue_token(user)
    return jsonify({"token": token, "user": user.to_dict()}), 200


@api_bp.post("/auth/logout")
@require_auth
def logout():
    db.session.delete(g.current_token)
    db.session.commit()
    return jsonify({"message": "Signed out successfully."}), 200


@api_bp.get("/auth/me")
@require_auth
def get_current_user():
    return jsonify({"user": g.current_user.to_dict()}), 200


# ---------------------------------------------------------------------------
# Categories (Read: All authenticated users; Write: Admin only)
# ---------------------------------------------------------------------------


@api_bp.get("/categories")
@require_auth
def list_categories():
    categories = Category.query.order_by(Category.name.asc()).all()
    return jsonify([category.to_dict() for category in categories]), 200


@api_bp.post("/categories")
@require_role("admin")
def create_category():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Request body must be valid JSON."}), 400

    name_raw = payload.get("name")
    if not isinstance(name_raw, str) or not name_raw.strip():
        return jsonify({"error": "Field 'name' is required."}), 400
    name = name_raw.strip()
    if len(name) > 80:
        return jsonify({"error": "Category name must be 80 characters or fewer."}), 400

    existing = Category.query.filter(func.lower(Category.name) == name.lower()).first()
    if existing is not None:
        return jsonify({"error": f"Category '{existing.name}' already exists."}), 409

    category = Category(name=name)
    db.session.add(category)
    db.session.commit()
    return jsonify(category.to_dict()), 201


@api_bp.delete("/categories/<int:category_id>")
@require_role("admin")
def delete_category(category_id: int):
    category = db.session.get(Category, category_id)
    if category is None:
        return jsonify({"error": f"Category with id {category_id} not found."}), 404

    in_use = Expense.query.filter_by(category_id=category_id).first() is not None
    if in_use:
        return (
            jsonify(
                {
                    "error": "Cannot delete a category that still has recorded expenses."
                }
            ),
            409,
        )

    db.session.delete(category)
    db.session.commit()
    return jsonify({"message": "Category deleted.", "id": category_id}), 200


# ---------------------------------------------------------------------------
# Expenses (Scoped by user ownership; Admins can inspect ?scope=all)
# ---------------------------------------------------------------------------


def _resolve_expense_scope():
    scope = request.args.get("scope", "mine")
    if scope == "all":
        if g.current_user.role != "admin":
            return None, (
                jsonify(
                    {
                        "error": "Forbidden. Only administrators can view all users' expenses."
                    }
                ),
                403,
            )
        return "all", None
    if scope not in ("mine", ""):
        return None, (
            jsonify({"error": "Invalid 'scope' parameter. Use 'mine' or 'all'."}),
            400,
        )
    return "mine", None


@api_bp.get("/expenses")
@require_auth
def list_expenses():
    scope, scope_err = _resolve_expense_scope()
    if scope_err is not None:
        return scope_err

    query = Expense.query.options(
        joinedload(Expense.category),
        joinedload(Expense.user),
    )

    if scope != "all":
        query = query.filter(Expense.user_id == g.current_user.id)

    category_id_raw = request.args.get("category_id")
    if category_id_raw not in (None, ""):
        category_id = _parse_int_id(category_id_raw)
        if category_id is None:
            return jsonify({"error": "Invalid 'category_id' query parameter."}), 400
        query = query.filter(Expense.category_id == category_id)

    month_raw = request.args.get("month")
    if month_raw not in (None, ""):
        if not MONTH_PATTERN.match(month_raw):
            return (
                jsonify({"error": "Invalid 'month' format. Expected YYYY-MM."}),
                400,
            )
        query = query.filter(Expense.date.like(f"{month_raw}-%"))

    expenses = query.order_by(Expense.date.desc(), Expense.id.desc()).all()
    include_owner = scope == "all"
    return jsonify([expense.to_dict(include_owner=include_owner) for expense in expenses]), 200


@api_bp.get("/expenses/summary")
@require_auth
def expenses_summary():
    scope, scope_err = _resolve_expense_scope()
    if scope_err is not None:
        return scope_err

    month_raw = request.args.get("month")
    join_conditions = [Expense.category_id == Category.id]

    if scope != "all":
        join_conditions.append(Expense.user_id == g.current_user.id)

    if month_raw not in (None, ""):
        if not MONTH_PATTERN.match(month_raw):
            return (
                jsonify({"error": "Invalid 'month' format. Expected YYYY-MM."}),
                400,
            )
        join_conditions.append(Expense.date.like(f"{month_raw}-%"))

    total_expr = func.coalesce(func.sum(Expense.amount), 0.0)
    rows = (
        db.session.query(Category.name, total_expr.label("total"))
        .outerjoin(Expense, and_(*join_conditions))
        .group_by(Category.id, Category.name)
        .order_by(total_expr.desc(), Category.name.asc())
        .all()
    )

    by_category = [
        {"category": name, "total": round(float(total or 0.0), 2)}
        for name, total in rows
    ]
    overall_total = round(sum(item["total"] for item in by_category), 2)

    return jsonify({"overall_total": overall_total, "by_category": by_category}), 200


@api_bp.post("/expenses")
@require_auth
def create_expense():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Request body must be valid JSON."}), 400

    title_raw = payload.get("title")
    if not isinstance(title_raw, str) or not title_raw.strip():
        return jsonify({"error": "Field 'title' is required and cannot be empty."}), 400
    title = title_raw.strip()
    if len(title) > 160:
        return jsonify({"error": "Field 'title' must be 160 characters or fewer."}), 400

    amount = _parse_positive_amount(payload.get("amount"))
    if amount is None:
        return jsonify({"error": "Field 'amount' must be a number greater than 0."}), 400

    date_str = _validate_date_str(payload.get("date"))
    if date_str is None:
        return jsonify({"error": "Field 'date' is required in YYYY-MM-DD format."}), 400

    category_id = _parse_int_id(payload.get("category_id"))
    if category_id is None:
        return jsonify({"error": "Field 'category_id' must be a valid integer ID."}), 400

    category = db.session.get(Category, category_id)
    if category is None:
        return jsonify({"error": f"Category with id {category_id} not found."}), 404

    note_raw = payload.get("note")
    note = None
    if note_raw is not None:
        if not isinstance(note_raw, str):
            return jsonify({"error": "Field 'note' must be a string."}), 400
        cleaned = note_raw.strip()
        if len(cleaned) > 500:
            return jsonify({"error": "Field 'note' must be 500 characters or fewer."}), 400
        note = cleaned if cleaned else None

    expense = Expense(
        title=title,
        amount=amount,
        date=date_str,
        note=note,
        category_id=category_id,
        user_id=g.current_user.id,
    )
    db.session.add(expense)
    db.session.commit()

    return jsonify(expense.to_dict(include_owner=True)), 201


@api_bp.patch("/expenses/<int:expense_id>")
@require_auth
def update_expense(expense_id: int):
    expense = db.session.get(Expense, expense_id)
    if expense is None:
        return jsonify({"error": f"Expense with id {expense_id} not found."}), 404

    if expense.user_id != g.current_user.id and g.current_user.role != "admin":
        return jsonify({"error": "Forbidden. You can only modify your own expenses."}), 403

    payload = request.get_json(silent=True)
    if not isinstance(payload, dict) or not payload:
        return jsonify({"error": "Request body must be a non-empty JSON object."}), 400

    if "title" in payload:
        title_raw = payload.get("title")
        if not isinstance(title_raw, str) or not title_raw.strip():
            return jsonify({"error": "Field 'title' cannot be empty."}), 400
        title = title_raw.strip()
        if len(title) > 160:
            return jsonify({"error": "Field 'title' must be 160 characters or fewer."}), 400
        expense.title = title

    if "amount" in payload:
        amount = _parse_positive_amount(payload.get("amount"))
        if amount is None:
            return jsonify({"error": "Field 'amount' must be a number greater than 0."}), 400
        expense.amount = amount

    if "date" in payload:
        date_str = _validate_date_str(payload.get("date"))
        if date_str is None:
            return jsonify({"error": "Field 'date' must be in YYYY-MM-DD format."}), 400
        expense.date = date_str

    if "category_id" in payload:
        category_id = _parse_int_id(payload.get("category_id"))
        if category_id is None:
            return jsonify({"error": "Field 'category_id' must be a valid integer ID."}), 400
        category = db.session.get(Category, category_id)
        if category is None:
            return jsonify({"error": f"Category with id {category_id} not found."}), 404
        expense.category_id = category_id

    if "note" in payload:
        note_raw = payload.get("note")
        if note_raw is None:
            expense.note = None
        elif isinstance(note_raw, str):
            cleaned = note_raw.strip()
            if len(cleaned) > 500:
                return jsonify({"error": "Field 'note' must be 500 characters or fewer."}), 400
            expense.note = cleaned if cleaned else None
        else:
            return jsonify({"error": "Field 'note' must be a string or null."}), 400

    db.session.commit()
    return jsonify(expense.to_dict(include_owner=True)), 200


@api_bp.delete("/expenses/<int:expense_id>")
@require_auth
def delete_expense(expense_id: int):
    expense = db.session.get(Expense, expense_id)
    if expense is None:
        return jsonify({"error": f"Expense with id {expense_id} not found."}), 404

    if expense.user_id != g.current_user.id and g.current_user.role != "admin":
        return jsonify({"error": "Forbidden. You can only delete your own expenses."}), 403

    db.session.delete(expense)
    db.session.commit()
    return jsonify({"message": "Expense deleted.", "id": expense_id}), 200


# ---------------------------------------------------------------------------
# Admin User & Role Management
# ---------------------------------------------------------------------------


@api_bp.get("/admin/users")
@require_role("admin")
def admin_list_users():
    expense_count = func.count(Expense.id)
    expense_total = func.coalesce(func.sum(Expense.amount), 0.0)

    rows = (
        db.session.query(
            User,
            expense_count.label("expense_count"),
            expense_total.label("total_spend"),
        )
        .outerjoin(Expense, Expense.user_id == User.id)
        .group_by(User.id)
        .order_by(User.created_at.asc(), User.id.asc())
        .all()
    )

    result = []
    for user, count, total in rows:
        item = user.to_dict()
        item["expense_count"] = int(count or 0)
        item["total_spend"] = round(float(total or 0.0), 2)
        result.append(item)

    return jsonify(result), 200


@api_bp.patch("/admin/users/<int:user_id>/role")
@require_role("admin")
def admin_update_user_role(user_id: int):
    target_user = db.session.get(User, user_id)
    if target_user is None:
        return jsonify({"error": f"User with id {user_id} not found."}), 404

    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Request body must be valid JSON."}), 400

    next_role = payload.get("role")
    if not isinstance(next_role, str) or next_role not in VALID_ROLES:
        return jsonify({"error": "Field 'role' must be 'user' or 'admin'."}), 400

    if target_user.role == "admin" and next_role != "admin":
        admin_count = User.query.filter_by(role="admin").count()
        if admin_count <= 1:
            return (
                jsonify(
                    {"error": "Cannot demote the only remaining administrator account."}
                ),
                400,
            )

    target_user.role = next_role
    db.session.commit()
    return jsonify({"user": target_user.to_dict()}), 200
