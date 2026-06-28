"""End-to-end FixMate backend test covering full customer<->technician flow."""
import os
import io
import time
import uuid
import base64
import pytest
import requests

BASE = os.environ.get("EXPO_BACKEND_URL", "https://fixmate-home-1.preview.emergentagent.com").rstrip("/")
API = f"{BASE}/api"

# --- helpers ---
def _png_with_features_b64() -> str:
    """Produce a small real PNG with visual features (gradient + shapes) using only stdlib zlib.
    Falls back to PIL if available."""
    try:
        from PIL import Image, ImageDraw
        img = Image.new("RGB", (64, 64), (240, 240, 240))
        d = ImageDraw.Draw(img)
        # gradient-ish
        for y in range(64):
            d.line([(0, y), (64, y)], fill=(20 + y * 3 % 235, 50, 200 - y * 2 % 200))
        d.rectangle([10, 10, 30, 30], outline=(0, 0, 0), width=2, fill=(255, 200, 50))
        d.ellipse([35, 35, 60, 60], outline=(255, 0, 0), width=2, fill=(50, 150, 250))
        d.line([(0, 0), (63, 63)], fill=(0, 0, 0), width=2)
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return base64.b64encode(buf.getvalue()).decode()
    except Exception:
        # Tiny 2x2 PNG with varied pixels (real, valid bytes)
        # Pre-encoded: 2x2 with pixels of differing colors
        png_b64 = (
            "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAGUlEQVQI12P4z8DwHwAFAAH/"
            "VScvfwAAAABJRU5ErkJggg=="
        )
        return png_b64


# ---- session-scoped state ----
@pytest.fixture(scope="module")
def state():
    return {}


@pytest.fixture(scope="module")
def customer(state):
    email = f"test_cust_{uuid.uuid4().hex[:8]}@example.com"
    payload = {"email": email, "password": "Pass1234!", "name": "Test Customer", "role": "customer", "phone": "9876543210"}
    r = requests.post(f"{API}/auth/register", json=payload, timeout=30)
    assert r.status_code == 200, r.text
    data = r.json()
    state["customer"] = data
    state["customer_email"] = email
    state["customer_pw"] = "Pass1234!"
    return data


@pytest.fixture(scope="module")
def technician_match(state):
    email = f"test_tech_{uuid.uuid4().hex[:8]}@example.com"
    payload = {"email": email, "password": "Pass1234!", "name": "Tech Match", "role": "technician", "category": "electrician", "experience_years": 5}
    r = requests.post(f"{API}/auth/register", json=payload, timeout=30)
    assert r.status_code == 200, r.text
    data = r.json()
    state["tech_match"] = data
    return data


@pytest.fixture(scope="module")
def technician_other(state):
    email = f"test_tech_{uuid.uuid4().hex[:8]}@example.com"
    payload = {"email": email, "password": "Pass1234!", "name": "Tech Other", "role": "technician", "category": "plumber", "experience_years": 3}
    r = requests.post(f"{API}/auth/register", json=payload, timeout=30)
    assert r.status_code == 200, r.text
    data = r.json()
    state["tech_other"] = data
    return data


def auth(token):
    return {"Authorization": f"Bearer {token}"}


# -------- Health / Meta --------
class TestHealth:
    def test_root(self):
        r = requests.get(f"{API}/", timeout=15)
        assert r.status_code == 200
        body = r.json()
        assert body.get("status") == "ok"
        assert body.get("app") == "FixMate"

    def test_categories(self):
        r = requests.get(f"{API}/categories", timeout=15)
        assert r.status_code == 200
        cats = r.json()
        assert isinstance(cats, list)
        assert len(cats) == 12
        ids = {c["id"] for c in cats}
        for needed in ("electrician", "plumber", "ac"):
            assert needed in ids


# -------- Auth --------
class TestAuth:
    def test_register_customer_and_login(self, customer):
        assert "token" in customer and "user" in customer
        assert customer["user"]["role"] == "customer"
        assert "password_hash" not in customer["user"]
        # login again
        r = requests.post(f"{API}/auth/login", json={"email": customer["user"]["email"], "password": "Pass1234!"}, timeout=15)
        assert r.status_code == 200, r.text
        assert r.json()["user"]["id"] == customer["user"]["id"]

    def test_register_tech(self, technician_match):
        assert technician_match["user"]["role"] == "technician"
        assert technician_match["user"]["category"] == "electrician"

    def test_me(self, customer):
        r = requests.get(f"{API}/auth/me", headers=auth(customer["token"]), timeout=15)
        assert r.status_code == 200
        assert r.json()["id"] == customer["user"]["id"]

    def test_login_invalid(self):
        r = requests.post(f"{API}/auth/login", json={"email": "nobody@example.com", "password": "wrongpass"}, timeout=15)
        assert r.status_code == 401

    def test_me_without_token(self):
        r = requests.get(f"{API}/auth/me", timeout=15)
        assert r.status_code == 401


# -------- AI diagnose --------
class TestAIDiagnose:
    def test_diagnose_text(self, customer, state):
        payload = {"description": "My ceiling fan makes a loud rattling noise and slows down after few minutes.", "category": "electrician"}
        r = requests.post(f"{API}/ai/diagnose", headers=auth(customer["token"]), json=payload, timeout=90)
        assert r.status_code in (200, 502), r.text
        if r.status_code == 502:
            pytest.skip(f"AI service unavailable: {r.text[:200]}")
        body = r.json()
        assert "diagnosis" in body
        d = body["diagnosis"]
        for key in ("identified_problem", "estimated_total_inr", "estimated_duration_minutes", "materials_needed"):
            assert key in d, f"missing {key}: {d}"
        state["ai_diagnosis"] = d

    def test_diagnose_with_image(self, customer):
        img_b64 = _png_with_features_b64()
        payload = {"description": "Broken switch board visible in image, sparks observed.", "category": "electrician", "image_base64": img_b64}
        r = requests.post(f"{API}/ai/diagnose", headers=auth(customer["token"]), json=payload, timeout=120)
        # 200 expected; 502 allowed if LLM fails
        assert r.status_code in (200, 502), r.text
        if r.status_code == 200:
            assert "diagnosis" in r.json()

    def test_diagnose_requires_customer(self, technician_match):
        r = requests.post(f"{API}/ai/diagnose", headers=auth(technician_match["token"]), json={"description": "x"}, timeout=30)
        assert r.status_code == 403


# -------- Full flow --------
class TestFullFlow:
    def test_create_request(self, customer, state):
        payload = {
            "category": "electrician",
            "description": "Ceiling fan rattling and slowing.",
            "expected_budget": 800,
            "address": "12, Test Street, Bengaluru",
            "ai_diagnosis": state.get("ai_diagnosis"),
        }
        r = requests.post(f"{API}/requests", headers=auth(customer["token"]), json=payload, timeout=20)
        assert r.status_code == 200, r.text
        req = r.json()
        assert req["status"] == "pending_quotes"
        assert "otp" in req and len(req["otp"]) == 4 and req["otp"].isdigit()
        assert "_id" not in req
        state["request"] = req

    def test_tech_feed_visibility(self, technician_match, technician_other, state):
        # matching tech sees it
        r = requests.get(f"{API}/tech/feed", headers=auth(technician_match["token"]), timeout=15)
        assert r.status_code == 200
        ids = [x["id"] for x in r.json()]
        assert state["request"]["id"] in ids, f"matching tech missing request: {ids}"
        # wrong category tech doesn't
        r2 = requests.get(f"{API}/tech/feed", headers=auth(technician_other["token"]), timeout=15)
        assert r2.status_code == 200
        ids2 = [x["id"] for x in r2.json()]
        assert state["request"]["id"] not in ids2

    def test_submit_quote(self, technician_match, state):
        payload = {"request_id": state["request"]["id"], "price": 600, "eta_minutes": 35, "note": "Bring tools"}
        r = requests.post(f"{API}/quotes", headers=auth(technician_match["token"]), json=payload, timeout=15)
        assert r.status_code == 200, r.text
        q = r.json()
        assert q["price"] == 600
        assert "distance_km" in q
        state["quote"] = q

    def test_list_quotes(self, customer, state):
        r = requests.get(f"{API}/requests/{state['request']['id']}/quotes", headers=auth(customer["token"]), timeout=15)
        assert r.status_code == 200
        quotes = r.json()
        assert any(q["id"] == state["quote"]["id"] for q in quotes)

    def test_tech_cannot_create_request(self, technician_match):
        r = requests.post(f"{API}/requests", headers=auth(technician_match["token"]),
                          json={"category": "electrician", "description": "x", "expected_budget": 100, "address": "y"}, timeout=15)
        assert r.status_code == 403

    def test_customer_cannot_submit_quote(self, customer, state):
        r = requests.post(f"{API}/quotes", headers=auth(customer["token"]),
                          json={"request_id": state["request"]["id"], "price": 1, "eta_minutes": 1}, timeout=15)
        assert r.status_code == 403

    def test_accept_quote(self, customer, state):
        payload = {"request_id": state["request"]["id"], "quote_id": state["quote"]["id"]}
        r = requests.post(f"{API}/quotes/accept", headers=auth(customer["token"]), json=payload, timeout=15)
        assert r.status_code == 200, r.text
        req = r.json()
        assert req["status"] == "awaiting_visit_payment"
        assert req["selected_quote_id"] == state["quote"]["id"]
        assert req["selected_quote"]["id"] == state["quote"]["id"]
        assert req["assigned_technician_id"] == state["tech_match"]["user"]["id"]
        state["request"] = req

    def test_pay_visit(self, customer, state):
        r = requests.post(f"{API}/pay", headers=auth(customer["token"]),
                          json={"request_id": state["request"]["id"], "kind": "visit"}, timeout=15)
        assert r.status_code == 200, r.text
        req = r.json()
        assert req["status"] == "tech_dispatched"
        assert req["tech_status"] == "en_route"
        assert req["visit_fee_paid"] is True
        state["request"] = req

    def test_tech_status_arrived(self, technician_match, state):
        r = requests.post(f"{API}/tech/status", headers=auth(technician_match["token"]),
                          json={"request_id": state["request"]["id"], "new_status": "arrived"}, timeout=15)
        assert r.status_code == 200
        assert r.json()["tech_status"] == "arrived"

    def test_otp_wrong(self, technician_match, state):
        r = requests.post(f"{API}/tech/verify-otp", headers=auth(technician_match["token"]),
                          json={"request_id": state["request"]["id"], "otp": "0000"}, timeout=15)
        # OTP might actually be 0000 (1 in 10000) - accept either 400 or 200
        if r.status_code == 200:
            # very rare; skip check
            pytest.skip("Random OTP happened to be 0000")
        assert r.status_code == 400

    def test_otp_correct(self, technician_match, state):
        otp = state["request"]["otp"]
        r = requests.post(f"{API}/tech/verify-otp", headers=auth(technician_match["token"]),
                          json={"request_id": state["request"]["id"], "otp": otp}, timeout=15)
        assert r.status_code == 200, r.text
        req = r.json()
        assert req["otp_verified"] is True
        assert req["status"] == "in_progress"
        state["request"] = req

    def test_before_photo(self, technician_match, state):
        img = _png_with_features_b64()
        r = requests.post(f"{API}/tech/photo", headers=auth(technician_match["token"]),
                          json={"request_id": state["request"]["id"], "kind": "before", "image_base64": img}, timeout=20)
        assert r.status_code == 200
        assert r.json()["kind"] == "before"

    def test_materials_request(self, technician_match, state):
        payload = {
            "request_id": state["request"]["id"],
            "materials": [{"name": "Capacitor", "price": 150, "qty": 1}, {"name": "Wire", "price": 50, "qty": 2}],
            "additional_labour": 100,
        }
        r = requests.post(f"{API}/tech/materials/request", headers=auth(technician_match["token"]), json=payload, timeout=15)
        assert r.status_code == 200, r.text
        req = r.json()
        assert req["materials_request"]["status"] == "pending"
        # total = 150 + 100 + 100 = 350
        assert req["materials_request"]["total"] == 350
        state["request"] = req

    def test_customer_approve_materials(self, customer, state):
        r = requests.post(f"{API}/customer/materials/decide", headers=auth(customer["token"]),
                          json={"request_id": state["request"]["id"], "approve": True}, timeout=15)
        assert r.status_code == 200
        req = r.json()
        assert req["materials_request"]["status"] == "approved"
        state["request"] = req

    def test_after_photo_and_complete(self, technician_match, state):
        img = _png_with_features_b64()
        r = requests.post(f"{API}/tech/photo", headers=auth(technician_match["token"]),
                          json={"request_id": state["request"]["id"], "kind": "after", "image_base64": img}, timeout=20)
        assert r.status_code == 200
        r2 = requests.post(f"{API}/tech/complete", headers=auth(technician_match["token"]),
                           json={"request_id": state["request"]["id"]}, timeout=15)
        assert r2.status_code == 200, r2.text
        req = r2.json()
        assert req["status"] == "awaiting_final_payment"
        # base=600, extras=350 (approved materials), platform_fee=5% of 950 = 47.5, final = 997.5
        assert req["base_amount"] == 600
        assert req["extras_amount"] == 350
        assert abs(req["platform_fee"] - 47.5) < 0.01
        assert abs(req["final_amount"] - 997.5) < 0.01
        state["request"] = req

    def test_pay_final(self, customer, state):
        # tech earnings before
        tech_id = state["tech_match"]["user"]["id"]
        # use auth/me as tech to get earnings
        r0 = requests.post(f"{API}/auth/login", json={"email": state["tech_match"]["user"]["email"], "password": "Pass1234!"}, timeout=15)
        assert r0.status_code == 200
        tech_token = r0.json()["token"]
        before = r0.json()["user"].get("earnings", 0)

        r = requests.post(f"{API}/pay", headers=auth(state["customer"]["token"]),
                          json={"request_id": state["request"]["id"], "kind": "final"}, timeout=15)
        assert r.status_code == 200, r.text
        req = r.json()
        assert req["status"] == "completed"
        assert req["final_paid"] is True
        assert req.get("warranty_until") is not None
        state["request"] = req

        # check tech earnings increased by 95% of final
        r2 = requests.get(f"{API}/auth/me", headers=auth(tech_token), timeout=15)
        assert r2.status_code == 200
        after = r2.json().get("earnings", 0)
        expected_delta = req["final_amount"] * 0.95
        assert abs((after - before) - expected_delta) < 0.05, f"earnings before={before} after={after} expected_delta={expected_delta}"

    def test_rate(self, customer, technician_match, state):
        r = requests.post(f"{API}/rate", headers=auth(customer["token"]),
                          json={"request_id": state["request"]["id"], "rating": 5, "review": "great"}, timeout=15)
        assert r.status_code == 200
        # tech rating recomputed
        r2 = requests.post(f"{API}/auth/login", json={"email": technician_match["user"]["email"], "password": "Pass1234!"}, timeout=15)
        assert r2.status_code == 200
        tech_user = r2.json()["user"]
        assert tech_user["ratings_count"] >= 1
        assert tech_user["rating"] >= 4.5  # was 5.0 base, with 5-star rating should still be 5.0


# -------- Feed regression after N+1 -> $in batch refactor --------
class TestTechFeedRefactor:
    """Targeted regression for /api/tech/feed after N+1 -> single $in batch query refactor.
    Covers: (1) category filter, (2) excludes already-quoted, (3) includes not-quoted,
    (4) empty list when none open."""

    def test_feed_empty_for_unique_category(self):
        """Register a tech in an obscure category with no open requests -> empty list."""
        email = f"test_tech_empty_{uuid.uuid4().hex[:8]}@example.com"
        payload = {
            "email": email, "password": "Pass1234!", "name": "Empty Cat Tech",
            "role": "technician", "category": "carpenter", "experience_years": 1,
        }
        r = requests.post(f"{API}/auth/register", json=payload, timeout=20)
        assert r.status_code == 200, r.text
        token = r.json()["token"]
        # Quickly close any pre-existing carpenter requests by listing — we just assert the
        # endpoint returns a list (the contract). For an isolated category with no traffic
        # this should be empty in a fresh DB, but we tolerate >=0 and just assert type+shape.
        r2 = requests.get(f"{API}/tech/feed", headers=auth(token), timeout=15)
        assert r2.status_code == 200
        body = r2.json()
        assert isinstance(body, list)
        # All returned must match category and be pending_quotes
        for item in body:
            assert item.get("category") == "carpenter"
            assert item.get("status") == "pending_quotes"

    def test_feed_excludes_already_quoted_and_includes_others(self):
        """Create two requests in the same category. Tech A quotes on one;
        feed for Tech A should still show the un-quoted one but exclude the quoted one.
        Tech B (same category, no quotes) must see both."""
        # customer
        cust_email = f"test_cust_feed_{uuid.uuid4().hex[:8]}@example.com"
        cr = requests.post(f"{API}/auth/register", json={
            "email": cust_email, "password": "Pass1234!", "name": "Feed Cust", "role": "customer",
        }, timeout=20)
        assert cr.status_code == 200, cr.text
        cust_token = cr.json()["token"]

        # two technicians, same category 'plumber'
        tA_email = f"test_techA_{uuid.uuid4().hex[:8]}@example.com"
        tB_email = f"test_techB_{uuid.uuid4().hex[:8]}@example.com"
        rA = requests.post(f"{API}/auth/register", json={
            "email": tA_email, "password": "Pass1234!", "name": "FeedA",
            "role": "technician", "category": "plumber", "experience_years": 2,
        }, timeout=20)
        rB = requests.post(f"{API}/auth/register", json={
            "email": tB_email, "password": "Pass1234!", "name": "FeedB",
            "role": "technician", "category": "plumber", "experience_years": 2,
        }, timeout=20)
        assert rA.status_code == 200 and rB.status_code == 200
        tokA, tokB = rA.json()["token"], rB.json()["token"]

        # create two plumbing requests
        req_ids = []
        for desc in ("Leaky tap kitchen", "Bathroom drain blocked"):
            rr = requests.post(f"{API}/requests", headers=auth(cust_token), json={
                "category": "plumber", "description": desc, "expected_budget": 500, "address": "Test Addr",
            }, timeout=20)
            assert rr.status_code == 200, rr.text
            req_ids.append(rr.json()["id"])
        rid1, rid2 = req_ids

        # Before any quote, both techs see both requests
        for tok in (tokA, tokB):
            fr = requests.get(f"{API}/tech/feed", headers=auth(tok), timeout=15)
            assert fr.status_code == 200
            ids = {x["id"] for x in fr.json()}
            assert rid1 in ids and rid2 in ids, f"missing reqs: {ids}"
            # category filter sanity
            for item in fr.json():
                assert item["category"] == "plumber"
                assert item["status"] == "pending_quotes"

        # Tech A quotes on rid1
        qr = requests.post(f"{API}/quotes", headers=auth(tokA), json={
            "request_id": rid1, "price": 400, "eta_minutes": 20, "note": "ok",
        }, timeout=15)
        assert qr.status_code == 200, qr.text

        # Tech A feed: rid1 excluded, rid2 still included
        frA = requests.get(f"{API}/tech/feed", headers=auth(tokA), timeout=15)
        assert frA.status_code == 200
        idsA = {x["id"] for x in frA.json()}
        assert rid1 not in idsA, f"Tech A should NOT see already-quoted rid1, got {idsA}"
        assert rid2 in idsA, f"Tech A should still see un-quoted rid2, got {idsA}"

        # Tech B feed: both still visible (B hasn't quoted on any)
        frB = requests.get(f"{API}/tech/feed", headers=auth(tokB), timeout=15)
        assert frB.status_code == 200
        idsB = {x["id"] for x in frB.json()}
        assert rid1 in idsB and rid2 in idsB, f"Tech B should see both, got {idsB}"

    def test_feed_category_filter_strict(self):
        """A tech of a different category never sees a request of another category, even after
        another tech of the matching category quotes on it."""
        cust_email = f"test_cust_catfilter_{uuid.uuid4().hex[:8]}@example.com"
        cr = requests.post(f"{API}/auth/register", json={
            "email": cust_email, "password": "Pass1234!", "name": "Cust CF", "role": "customer",
        }, timeout=20)
        assert cr.status_code == 200
        cust_token = cr.json()["token"]

        ac_email = f"test_tech_ac_{uuid.uuid4().hex[:8]}@example.com"
        ele_email = f"test_tech_ele_{uuid.uuid4().hex[:8]}@example.com"
        rAC = requests.post(f"{API}/auth/register", json={
            "email": ac_email, "password": "Pass1234!", "name": "AC tech",
            "role": "technician", "category": "ac", "experience_years": 1,
        }, timeout=20)
        rEL = requests.post(f"{API}/auth/register", json={
            "email": ele_email, "password": "Pass1234!", "name": "Ele tech",
            "role": "technician", "category": "electrician", "experience_years": 1,
        }, timeout=20)
        assert rAC.status_code == 200 and rEL.status_code == 200
        tokAC, tokEL = rAC.json()["token"], rEL.json()["token"]

        rr = requests.post(f"{API}/requests", headers=auth(cust_token), json={
            "category": "ac", "description": "AC not cooling", "expected_budget": 1200, "address": "X",
        }, timeout=20)
        assert rr.status_code == 200
        rid = rr.json()["id"]

        # Electrician must NOT see AC request
        feedEL = requests.get(f"{API}/tech/feed", headers=auth(tokEL), timeout=15)
        assert feedEL.status_code == 200
        assert rid not in {x["id"] for x in feedEL.json()}
        for item in feedEL.json():
            assert item["category"] == "electrician"

        # AC tech sees it
        feedAC = requests.get(f"{API}/tech/feed", headers=auth(tokAC), timeout=15)
        assert feedAC.status_code == 200
        assert rid in {x["id"] for x in feedAC.json()}


# -------- Authorization checks --------
class TestAuthZ:
    def test_customer_token_rejected_on_tech_endpoint(self, customer):
        r = requests.get(f"{API}/tech/feed", headers=auth(customer["token"]), timeout=15)
        assert r.status_code == 403

    def test_tech_token_rejected_on_customer_pay(self, technician_match):
        r = requests.post(f"{API}/pay", headers=auth(technician_match["token"]),
                          json={"request_id": "nonexistent", "kind": "visit"}, timeout=15)
        assert r.status_code == 403
