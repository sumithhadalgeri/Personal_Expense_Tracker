from datetime import date, timedelta

from app import app
from models import Category, Expense, db

DEFAULT_CATEGORIES = [
    "Food",
    "Transport",
    "Bills",
    "Shopping",
    "Entertainment",
]


def seed_database() -> None:
    with app.app_context():
        db.create_all()

        category_map: dict[str, Category] = {}
        created_categories = 0
        for name in DEFAULT_CATEGORIES:
            existing = Category.query.filter_by(name=name).first()
            if existing is None:
                existing = Category(name=name)
                db.session.add(existing)
                created_categories += 1
            category_map[name] = existing

        db.session.flush()

        today = date.today()
        month_start = today.replace(day=1)
        sample_dates = [
            max(month_start, today - timedelta(days=2)).isoformat(),
            max(month_start, today - timedelta(days=1)).isoformat(),
            today.isoformat(),
        ]

        sample_expenses = [
            {
                "title": "Weekly Groceries",
                "amount": 84.50,
                "date": sample_dates[0],
                "note": "Produce, dairy, and pantry staples",
                "category_id": category_map["Food"].id,
            },
            {
                "title": "Metro Transit Pass",
                "amount": 38.00,
                "date": sample_dates[1],
                "note": "Commuter card reload",
                "category_id": category_map["Transport"].id,
            },
            {
                "title": "Fiber Internet Bill",
                "amount": 65.00,
                "date": sample_dates[2],
                "note": "Monthly home broadband plan",
                "category_id": category_map["Bills"].id,
            },
        ]

        created_expenses = 0
        if Expense.query.count() == 0:
            for item in sample_expenses:
                db.session.add(Expense(**item))
                created_expenses += 1

        db.session.commit()
        print(
            f"Seed complete: {created_categories} categories added, "
            f"{created_expenses} sample expenses added."
        )


if __name__ == "__main__":
    seed_database()
