import unittest

from app import create_app
from models import User, db


class ExpenseTrackerAuthAndRbacTests(unittest.TestCase):
    def setUp(self) -> None:
        self.app = create_app(
            {
                "TESTING": True,
                "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:",
            }
        )
        self.client = self.app.test_client()

    def tearDown(self) -> None:
        with self.app.app_context():
            db.session.remove()
            db.drop_all()

    @staticmethod
    def _auth_header(token: str) -> dict[str, str]:
        return {"Authorization": f"Bearer {token}"}

    def _bootstrap_admin(
        self,
        name: str = "Admin User",
        email: str = "admin@example.com",
        password: str = "AdminPass123",
    ) -> tuple[str, dict]:
        resp = self.client.post(
            "/api/auth/bootstrap-admin",
            json={"name": name, "email": email, "password": password},
        )
        self.assertEqual(resp.status_code, 201)
        data = resp.get_json()
        return data["token"], data["user"]

    def _register_user(
        self,
        name: str = "Standard User",
        email: str = "user@example.com",
        password: str = "UserPass123",
        extra: dict | None = None,
    ) -> tuple[str, dict]:
        payload = {"name": name, "email": email, "password": password}
        if extra:
            payload.update(extra)
        resp = self.client.post("/api/auth/register", json=payload)
        self.assertEqual(resp.status_code, 201)
        data = resp.get_json()
        return data["token"], data["user"]

    def test_auth_status_and_admin_bootstrap_lock(self) -> None:
        status_before = self.client.get("/api/auth/status")
        self.assertEqual(status_before.status_code, 200)
        self.assertFalse(status_before.get_json()["has_admin"])

        _admin_token, admin_user = self._bootstrap_admin()
        self.assertEqual(admin_user["role"], "admin")

        status_after = self.client.get("/api/auth/status")
        self.assertTrue(status_after.get_json()["has_admin"])

        second_attempt = self.client.post(
            "/api/auth/bootstrap-admin",
            json={
                "name": "Second Admin",
                "email": "second@example.com",
                "password": "AnotherPassword1",
            },
        )
        self.assertEqual(second_attempt.status_code, 409)

    def test_registration_hashes_password_and_enforces_user_role(self) -> None:
        raw_pw = "SuperSecret99"
        _token, user = self._register_user(
            email="alice@example.com",
            password=raw_pw,
            extra={"role": "admin"},
        )
        self.assertEqual(user["role"], "user")

        with self.app.app_context():
            db_user = User.query.filter_by(email="alice@example.com").first()
            self.assertIsNotNone(db_user)
            self.assertNotEqual(db_user.password_hash, raw_pw)
            self.assertTrue(db_user.password_hash.startswith("scrypt:"))
            self.assertTrue(db_user.check_password(raw_pw))
            self.assertFalse(db_user.check_password("WrongPassword"))

    def test_login_logout_and_protected_routes(self) -> None:
        unauth = self.client.get("/api/expenses")
        self.assertEqual(unauth.status_code, 401)

        self._register_user(email="bob@example.com", password="BobPassword1")

        bad_login = self.client.post(
            "/api/auth/login",
            json={"email": "bob@example.com", "password": "WrongPassword1"},
        )
        self.assertEqual(bad_login.status_code, 401)

        good_login = self.client.post(
            "/api/auth/login",
            json={"email": "bob@example.com", "password": "BobPassword1"},
        )
        self.assertEqual(good_login.status_code, 200)
        token = good_login.get_json()["token"]

        me_resp = self.client.get("/api/auth/me", headers=self._auth_header(token))
        self.assertEqual(me_resp.status_code, 200)
        self.assertEqual(me_resp.get_json()["user"]["email"], "bob@example.com")

        logout_resp = self.client.post(
            "/api/auth/logout", headers=self._auth_header(token)
        )
        self.assertEqual(logout_resp.status_code, 200)

        after_logout = self.client.get(
            "/api/auth/me", headers=self._auth_header(token)
        )
        self.assertEqual(after_logout.status_code, 401)

    def test_user_expense_isolation_and_crud(self) -> None:
        alice_token, _ = self._register_user(name="Alice", email="alice@example.com")
        bob_token, _ = self._register_user(name="Bob", email="bob@example.com")

        cats = self.client.get(
            "/api/categories", headers=self._auth_header(alice_token)
        ).get_json()
        cat_id = cats[0]["id"]

        created = self.client.post(
            "/api/expenses",
            headers=self._auth_header(alice_token),
            json={
                "title": "Alice Lunch",
                "amount": 18.50,
                "date": "2026-12-10",
                "category_id": cat_id,
                "note": "Cafe",
            },
        )
        self.assertEqual(created.status_code, 201)
        expense_id = created.get_json()["id"]

        # Bob cannot see Alice's expense
        bob_list = self.client.get(
            "/api/expenses", headers=self._auth_header(bob_token)
        ).get_json()
        self.assertEqual(bob_list, [])

        # Bob cannot update or delete Alice's expense
        bob_patch = self.client.patch(
            f"/api/expenses/{expense_id}",
            headers=self._auth_header(bob_token),
            json={"amount": 99.0},
        )
        self.assertEqual(bob_patch.status_code, 403)

        bob_delete = self.client.delete(
            f"/api/expenses/{expense_id}",
            headers=self._auth_header(bob_token),
        )
        self.assertEqual(bob_delete.status_code, 403)

        # Standard user cannot request ?scope=all
        bob_all = self.client.get(
            "/api/expenses?scope=all",
            headers=self._auth_header(bob_token),
        )
        self.assertEqual(bob_all.status_code, 403)

        # Alice can update and delete her own expense
        alice_patch = self.client.patch(
            f"/api/expenses/{expense_id}",
            headers=self._auth_header(alice_token),
            json={"amount": 22.0},
        )
        self.assertEqual(alice_patch.status_code, 200)
        self.assertEqual(alice_patch.get_json()["amount"], 22.0)

        alice_summary = self.client.get(
            "/api/expenses/summary", headers=self._auth_header(alice_token)
        ).get_json()
        self.assertEqual(alice_summary["overall_total"], 22.0)

        alice_delete = self.client.delete(
            f"/api/expenses/{expense_id}",
            headers=self._auth_header(alice_token),
        )
        self.assertEqual(alice_delete.status_code, 200)

    def test_role_based_access_controls(self) -> None:
        admin_token, admin_user = self._bootstrap_admin()
        user_token, standard_user = self._register_user(
            name="Member", email="member@example.com"
        )

        # Standard user is blocked from admin endpoints and category mutations
        self.assertEqual(
            self.client.get(
                "/api/admin/users", headers=self._auth_header(user_token)
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/admin/users/{standard_user['id']}/role",
                headers=self._auth_header(user_token),
                json={"role": "admin"},
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                "/api/categories",
                headers=self._auth_header(user_token),
                json={"name": "Travel"},
            ).status_code,
            403,
        )

        # Admin can create and delete unused category
        cat_resp = self.client.post(
            "/api/categories",
            headers=self._auth_header(admin_token),
            json={"name": "Travel"},
        )
        self.assertEqual(cat_resp.status_code, 201)
        travel_id = cat_resp.get_json()["id"]

        # Member creates an expense under Travel
        self.client.post(
            "/api/expenses",
            headers=self._auth_header(user_token),
            json={
                "title": "Flight Ticket",
                "amount": 250.0,
                "date": "2026-12-10",
                "category_id": travel_id,
            },
        )

        # Deleting a category in use returns 409
        del_in_use = self.client.delete(
            f"/api/categories/{travel_id}",
            headers=self._auth_header(admin_token),
        )
        self.assertEqual(del_in_use.status_code, 409)

        # Admin can view all users' expenses and user list
        all_expenses = self.client.get(
            "/api/expenses?scope=all",
            headers=self._auth_header(admin_token),
        ).get_json()
        self.assertEqual(len(all_expenses), 1)
        self.assertEqual(all_expenses[0]["owner_email"], "member@example.com")

        users_list = self.client.get(
            "/api/admin/users", headers=self._auth_header(admin_token)
        ).get_json()
        self.assertEqual(len(users_list), 2)

        # Admin cannot demote the last admin
        self_demote = self.client.patch(
            f"/api/admin/users/{admin_user['id']}/role",
            headers=self._auth_header(admin_token),
            json={"role": "user"},
        )
        self.assertEqual(self_demote.status_code, 400)

        # Admin can promote member to admin
        promote = self.client.patch(
            f"/api/admin/users/{standard_user['id']}/role",
            headers=self._auth_header(admin_token),
            json={"role": "admin"},
        )
        self.assertEqual(promote.status_code, 200)
        self.assertEqual(promote.get_json()["user"]["role"], "admin")


if __name__ == "__main__":
    unittest.main()
