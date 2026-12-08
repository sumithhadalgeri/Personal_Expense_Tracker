import math
import re
from datetime import datetime
from flask import Blueprint, jsonify, request
from sqlalchemy import and_, func
from sqlalchemy.orm import joinedload

from models import Category, Expense, db

api_bp = Blueprint("api", __name__, url_prefix="/api")

MONTH_PATTERN = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")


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


@api_bp.get("/categories")
def list_categories():
    categories = Category.query.order_by(Category.name.asc()).all()
    return jsonify([category.to_dict() for category in categories]), 200


@api_bp.get("/expenses")
def list_expenses():
    query = Expense.query.options(joinedload(Expense.category))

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
    return jsonify([expense.to_dict() for expense in expenses]), 200


@api_bp.get("/expenses/summary")
def expenses_summary():
    month_raw = request.args.get("month")
    join_condition = Expense.category_id == Category.id

    if month_raw not in (None, ""):
        if not MONTH_PATTERN.match(month_raw):
            return (
                jsonify({"error": "Invalid 'month' format. Expected YYYY-MM."}),
                400,
            )
        join_condition = and_(join_condition, Expense.date.like(f"{month_raw}-%"))

    total_expr = func.coalesce(func.sum(Expense.amount), 0.0)
    rows = (
        db.session.query(Category.name, total_expr.label("total"))
        .outerjoin(Expense, join_condition)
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
    )
    db.session.add(expense)
    db.session.commit()

    return jsonify(expense.to_dict()), 201


@api_bp.patch("/expenses/<int:expense_id>")
def update_expense(expense_id: int):
    expense = db.session.get(Expense, expense_id)
    if expense is None:
        return jsonify({"error": f"Expense with id {expense_id} not found."}), 404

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
    return jsonify(expense.to_dict()), 200


@api_bp.delete("/expenses/<int:expense_id>")
def delete_expense(expense_id: int):
    expense = db.session.get(Expense, expense_id)
    if expense is None:
        return jsonify({"error": f"Expense with id {expense_id} not found."}), 404

    db.session.delete(expense)
    db.session.commit()
    return jsonify({"message": "Expense deleted.", "id": expense_id}), 200
