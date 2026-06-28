from fastapi import FastAPI, APIRouter, HTTPException, Depends, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import random
import string
import json
import re
import asyncio
from pathlib import Path
from pydantic import BaseModel, Field, EmailStr
from typing import List, Optional, Literal
import uuid
from datetime import datetime, timezone, timedelta
import bcrypt
import jwt as pyjwt

from emergentintegrations.llm.chat import LlmChat, UserMessage, ImageContent

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

# ---------- Config ----------
MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]
EMERGENT_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY", "")
JWT_SECRET = os.environ.get("JWT_SECRET", "dev-secret")
JWT_ALGO = "HS256"
JWT_EXPIRE_HOURS = 24 * 14

client = AsyncIOMotorClient(MONGO_URL)
db = client[DB_NAME]

app = FastAPI(title="FixMate API")
api_router = APIRouter(prefix="/api")
security = HTTPBearer(auto_error=False)

# ---------- Helpers ----------
def now_utc() -> datetime:
    return datetime.now(timezone.utc)

def iso(dt: Optional[datetime]) -> Optional[str]:
    return dt.isoformat() if dt else None

def gen_id() -> str:
    return str(uuid.uuid4())

def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()

def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode(), hashed.encode())
    except Exception:
        return False

def make_token(user_id: str, role: str) -> str:
    payload = {
        "sub": user_id,
        "role": role,
        "exp": datetime.now(timezone.utc) + timedelta(hours=JWT_EXPIRE_HOURS),
    }
    return pyjwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGO)

async def get_current_user(creds: Optional[HTTPAuthorizationCredentials] = Depends(security)) -> dict:
    if not creds:
        raise HTTPException(status_code=401, detail="Missing token")
    try:
        payload = pyjwt.decode(creds.credentials, JWT_SECRET, algorithms=[JWT_ALGO])
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid token")
    user = await db.users.find_one({"id": payload["sub"]}, {"_id": 0, "password_hash": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user

def require_role(role: str):
    async def _checker(user: dict = Depends(get_current_user)):
        if user["role"] != role:
            raise HTTPException(status_code=403, detail=f"Requires role: {role}")
        return user
    return _checker

# ---------- Models ----------
SERVICE_CATEGORIES = [
    {"id": "electrician", "name": "Electrician", "icon": "lightbulb", "color": "#F59E0B"},
    {"id": "plumber", "name": "Plumber", "icon": "wrench", "color": "#3B82F6"},
    {"id": "carpenter", "name": "Carpenter", "icon": "hammer", "color": "#A16207"},
    {"id": "painter", "name": "Painter", "icon": "color-palette", "color": "#EC4899"},
    {"id": "ac", "name": "AC Repair", "icon": "snow", "color": "#06B6D4"},
    {"id": "appliance", "name": "Appliance", "icon": "construct", "color": "#8B5CF6"},
    {"id": "cleaner", "name": "Cleaning", "icon": "sparkles", "color": "#10B981"},
    {"id": "pest", "name": "Pest Control", "icon": "bug", "color": "#EF4444"},
    {"id": "cctv", "name": "CCTV", "icon": "videocam", "color": "#6366F1"},
    {"id": "locksmith", "name": "Locksmith", "icon": "key", "color": "#737373"},
    {"id": "gardener", "name": "Gardener", "icon": "leaf", "color": "#22C55E"},
    {"id": "ro", "name": "RO / Water", "icon": "water", "color": "#0EA5E9"},
]

class RegisterIn(BaseModel):
    email: EmailStr
    password: str
    name: str
    phone: Optional[str] = None
    role: Literal["customer", "technician"]
    category: Optional[str] = None  # for technician
    experience_years: Optional[int] = None

class LoginIn(BaseModel):
    email: EmailStr
    password: str

class DiagnoseIn(BaseModel):
    description: str
    category: Optional[str] = None
    image_base64: Optional[str] = None  # raw base64, no data: prefix

class CreateRequestIn(BaseModel):
    category: str
    description: str
    expected_budget: float
    address: str
    image_base64: Optional[str] = None
    ai_diagnosis: Optional[dict] = None

class QuoteIn(BaseModel):
    request_id: str
    price: float
    eta_minutes: int
    note: Optional[str] = None

class AcceptQuoteIn(BaseModel):
    request_id: str
    quote_id: str

class StatusUpdateIn(BaseModel):
    request_id: str
    new_status: Literal["en_route", "arrived"]

class OtpVerifyIn(BaseModel):
    request_id: str
    otp: str

class PhotoUploadIn(BaseModel):
    request_id: str
    kind: Literal["before", "after"]
    image_base64: str

class MaterialIn(BaseModel):
    name: str
    price: float
    qty: int = 1

class MaterialsRequestIn(BaseModel):
    request_id: str
    materials: List[MaterialIn]
    additional_labour: float = 0

class MaterialsDecisionIn(BaseModel):
    request_id: str
    approve: bool

class CompleteJobIn(BaseModel):
    request_id: str

class PayIn(BaseModel):
    request_id: str
    kind: Literal["visit", "final"]

class RateIn(BaseModel):
    request_id: str
    rating: int  # 1..5
    review: Optional[str] = None

# ---------- Routes: meta ----------
@api_router.get("/")
async def root():
    return {"app": "FixMate", "status": "ok"}

@api_router.get("/categories")
async def list_categories():
    return SERVICE_CATEGORIES

# ---------- Auth ----------
@api_router.post("/auth/register")
async def register(payload: RegisterIn):
    existing = await db.users.find_one({"email": payload.email.lower()})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    user_id = gen_id()
    user_doc = {
        "id": user_id,
        "email": payload.email.lower(),
        "password_hash": hash_password(payload.password),
        "name": payload.name,
        "phone": payload.phone,
        "role": payload.role,
        "category": payload.category if payload.role == "technician" else None,
        "experience_years": payload.experience_years if payload.role == "technician" else None,
        "rating": 5.0,
        "ratings_count": 0,
        "is_online": False,
        "earnings": 0.0,
        "created_at": now_utc().isoformat(),
    }
    await db.users.insert_one(user_doc)
    token = make_token(user_id, payload.role)
    user_doc.pop("password_hash")
    user_doc.pop("_id", None)
    return {"token": token, "user": user_doc}

@api_router.post("/auth/login")
async def login(payload: LoginIn):
    user = await db.users.find_one({"email": payload.email.lower()})
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    token = make_token(user["id"], user["role"])
    user.pop("password_hash", None)
    user.pop("_id", None)
    return {"token": token, "user": user}

@api_router.get("/auth/me")
async def me(user: dict = Depends(get_current_user)):
    return user

@api_router.post("/tech/online")
async def toggle_online(is_online: bool, user: dict = Depends(require_role("technician"))):
    await db.users.update_one({"id": user["id"]}, {"$set": {"is_online": is_online}})
    return {"is_online": is_online}

# ---------- AI Diagnosis ----------
def _extract_json(text: str) -> dict:
    """Best-effort JSON extraction from LLM output."""
    if not text:
        return {}
    # try fenced ```json
    m = re.search(r"```json\s*(\{.*?\})\s*```", text, re.S)
    if m:
        try:
            return json.loads(m.group(1))
        except Exception:
            pass
    # try first {...} block
    m = re.search(r"\{.*\}", text, re.S)
    if m:
        try:
            return json.loads(m.group(0))
        except Exception:
            pass
    return {}

@api_router.post("/ai/diagnose")
async def ai_diagnose(payload: DiagnoseIn, user: dict = Depends(require_role("customer"))):
    if not EMERGENT_LLM_KEY:
        raise HTTPException(status_code=500, detail="LLM key not configured")

    system_msg = (
        "You are FixMate's expert diagnostic AI for home repair services in India. "
        "Given a customer's description (and optionally a photo) of a household problem, "
        "you must respond ONLY with strict JSON of the shape:\n"
        '{\n'
        '  "identified_problem": "short title (max 8 words)",\n'
        '  "probable_cause": "1-2 sentence cause",\n'
        '  "category": "electrician|plumber|carpenter|painter|ac|appliance|cleaner|pest|cctv|locksmith|gardener|ro",\n'
        '  "estimated_labour_inr": [min, max],\n'
        '  "estimated_materials_inr": [min, max],\n'
        '  "estimated_total_inr": [min, max],\n'
        '  "estimated_duration_minutes": [min, max],\n'
        '  "materials_needed": ["item1","item2"],\n'
        '  "urgency": "low|medium|high"\n'
        '}\n'
        "Do not include any text outside the JSON. Prices in Indian Rupees."
    )

    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"diagnose-{user['id']}-{gen_id()[:8]}",
        system_message=system_msg,
    ).with_model("gemini", "gemini-3-flash-preview")

    user_text = f"Category hint: {payload.category or 'unknown'}\nProblem: {payload.description}"
    msg_kwargs = {"text": user_text}
    if payload.image_base64:
        msg_kwargs["file_contents"] = [ImageContent(image_base64=payload.image_base64)]
    user_msg = UserMessage(**msg_kwargs)

    try:
        reply = await chat.send_message(user_msg)
    except Exception as e:
        logger.error(f"AI diagnose error: {e}")
        raise HTTPException(status_code=502, detail=f"AI service error: {str(e)[:200]}")

    text = reply if isinstance(reply, str) else str(reply)
    parsed = _extract_json(text)
    if not parsed:
        # Graceful fallback
        parsed = {
            "identified_problem": "Issue requires inspection",
            "probable_cause": "Could not fully diagnose from input. A technician visit is recommended.",
            "category": payload.category or "electrician",
            "estimated_labour_inr": [300, 800],
            "estimated_materials_inr": [100, 500],
            "estimated_total_inr": [400, 1300],
            "estimated_duration_minutes": [30, 90],
            "materials_needed": [],
            "urgency": "medium",
        }
    return {"diagnosis": parsed, "raw": text[:1000]}

# ---------- Service Requests (Customer) ----------
@api_router.post("/requests")
async def create_request(payload: CreateRequestIn, user: dict = Depends(require_role("customer"))):
    req_id = gen_id()
    otp = "".join(random.choices(string.digits, k=4))
    doc = {
        "id": req_id,
        "customer_id": user["id"],
        "customer_name": user["name"],
        "category": payload.category,
        "description": payload.description,
        "expected_budget": payload.expected_budget,
        "address": payload.address,
        "image_base64": payload.image_base64,
        "ai_diagnosis": payload.ai_diagnosis,
        "status": "pending_quotes",
        "selected_quote_id": None,
        "assigned_technician_id": None,
        "otp": otp,
        "otp_verified": False,
        "tech_status": "idle",  # idle|en_route|arrived|in_progress|completed
        "before_photo": None,
        "after_photo": None,
        "materials_request": None,  # {materials, additional_labour, status: pending|approved|rejected}
        "visit_fee_paid": False,
        "final_paid": False,
        "final_amount": None,
        "rating": None,
        "review": None,
        "created_at": now_utc().isoformat(),
        "updated_at": now_utc().isoformat(),
    }
    await db.requests.insert_one(doc)
    doc.pop("_id", None)
    return doc

async def _projection_request(req_id: str) -> Optional[dict]:
    return await db.requests.find_one({"id": req_id}, {"_id": 0})

@api_router.get("/requests/mine")
async def my_requests(user: dict = Depends(get_current_user)):
    query = {"customer_id": user["id"]} if user["role"] == "customer" else {"assigned_technician_id": user["id"]}
    items = await db.requests.find(query, {"_id": 0}).sort("created_at", -1).to_list(200)
    return items

@api_router.get("/requests/{request_id}")
async def get_request(request_id: str, user: dict = Depends(get_current_user)):
    req = await _projection_request(request_id)
    if not req:
        raise HTTPException(status_code=404, detail="Not found")
    return req

@api_router.get("/requests/{request_id}/quotes")
async def list_quotes(request_id: str, user: dict = Depends(get_current_user)):
    quotes = await db.quotes.find({"request_id": request_id}, {"_id": 0}).sort("price", 1).to_list(100)
    return quotes

# ---------- Technician marketplace ----------
@api_router.get("/tech/feed")
async def tech_feed(user: dict = Depends(require_role("technician"))):
    """Open requests matching the tech's category that this tech hasn't quoted yet."""
    cat = user.get("category")
    base_query = {"status": "pending_quotes"}
    if cat:
        base_query["category"] = cat
    open_reqs = await db.requests.find(base_query, {"_id": 0}).sort("created_at", -1).to_list(100)
    if not open_reqs:
        return []
    # Single batch query: which requests has this tech already quoted on?
    req_ids = [r["id"] for r in open_reqs]
    already = await db.quotes.find(
        {"technician_id": user["id"], "request_id": {"$in": req_ids}},
        {"_id": 0, "request_id": 1},
    ).to_list(len(req_ids))
    quoted_set = {q["request_id"] for q in already}
    return [r for r in open_reqs if r["id"] not in quoted_set]

@api_router.post("/quotes")
async def submit_quote(payload: QuoteIn, user: dict = Depends(require_role("technician"))):
    req = await _projection_request(payload.request_id)
    if not req:
        raise HTTPException(status_code=404, detail="Request not found")
    if req["status"] != "pending_quotes":
        raise HTTPException(status_code=400, detail="Request no longer accepting quotes")
    # one quote per tech per request — upsert
    quote_doc = {
        "id": gen_id(),
        "request_id": payload.request_id,
        "technician_id": user["id"],
        "technician_name": user["name"],
        "category": user.get("category"),
        "rating": user.get("rating", 5.0),
        "ratings_count": user.get("ratings_count", 0),
        "experience_years": user.get("experience_years", 0) or 0,
        "price": payload.price,
        "eta_minutes": payload.eta_minutes,
        "note": payload.note,
        "distance_km": round(random.uniform(0.6, 6.5), 1),  # mock distance
        "created_at": now_utc().isoformat(),
    }
    await db.quotes.update_one(
        {"request_id": payload.request_id, "technician_id": user["id"]},
        {"$set": quote_doc},
        upsert=True,
    )
    return quote_doc

@api_router.post("/quotes/accept")
async def accept_quote(payload: AcceptQuoteIn, user: dict = Depends(require_role("customer"))):
    req = await _projection_request(payload.request_id)
    if not req or req["customer_id"] != user["id"]:
        raise HTTPException(status_code=404, detail="Request not found")
    quote = await db.quotes.find_one({"id": payload.quote_id, "request_id": payload.request_id}, {"_id": 0})
    if not quote:
        raise HTTPException(status_code=404, detail="Quote not found")
    await db.requests.update_one(
        {"id": payload.request_id},
        {"$set": {
            "status": "awaiting_visit_payment",
            "selected_quote_id": payload.quote_id,
            "assigned_technician_id": quote["technician_id"],
            "selected_quote": quote,
            "updated_at": now_utc().isoformat(),
        }},
    )
    return await _projection_request(payload.request_id)

# ---------- Payments (mocked) ----------
VISIT_FEE_INR = 49.0
PLATFORM_FEE_RATE = 0.05

@api_router.post("/pay")
async def pay(payload: PayIn, user: dict = Depends(require_role("customer"))):
    req = await _projection_request(payload.request_id)
    if not req or req["customer_id"] != user["id"]:
        raise HTTPException(status_code=404, detail="Request not found")
    if payload.kind == "visit":
        if req["status"] != "awaiting_visit_payment":
            raise HTTPException(status_code=400, detail="Not awaiting visit payment")
        await db.requests.update_one(
            {"id": payload.request_id},
            {"$set": {
                "status": "tech_dispatched",
                "tech_status": "en_route",
                "visit_fee_paid": True,
                "visit_fee_amount": VISIT_FEE_INR,
                "updated_at": now_utc().isoformat(),
            }},
        )
    else:  # final
        if req["status"] != "awaiting_final_payment":
            raise HTTPException(status_code=400, detail="Not awaiting final payment")
        await db.requests.update_one(
            {"id": payload.request_id},
            {"$set": {
                "status": "completed",
                "final_paid": True,
                "completed_at": now_utc().isoformat(),
                "warranty_until": (now_utc() + timedelta(days=3)).isoformat(),
                "updated_at": now_utc().isoformat(),
            }},
        )
        # credit tech earnings
        if req.get("assigned_technician_id") and req.get("final_amount"):
            await db.users.update_one(
                {"id": req["assigned_technician_id"]},
                {"$inc": {"earnings": req["final_amount"] * (1 - PLATFORM_FEE_RATE)}},
            )
    return await _projection_request(payload.request_id)

# ---------- Tech status updates ----------
@api_router.post("/tech/status")
async def tech_status(payload: StatusUpdateIn, user: dict = Depends(require_role("technician"))):
    req = await _projection_request(payload.request_id)
    if not req or req.get("assigned_technician_id") != user["id"]:
        raise HTTPException(status_code=404, detail="Not your request")
    await db.requests.update_one(
        {"id": payload.request_id},
        {"$set": {"tech_status": payload.new_status, "updated_at": now_utc().isoformat()}},
    )
    return await _projection_request(payload.request_id)

@api_router.post("/tech/verify-otp")
async def verify_otp(payload: OtpVerifyIn, user: dict = Depends(require_role("technician"))):
    req = await _projection_request(payload.request_id)
    if not req or req.get("assigned_technician_id") != user["id"]:
        raise HTTPException(status_code=404, detail="Not your request")
    if req.get("otp") != payload.otp:
        raise HTTPException(status_code=400, detail="Invalid OTP")
    await db.requests.update_one(
        {"id": payload.request_id},
        {"$set": {
            "otp_verified": True,
            "status": "in_progress",
            "tech_status": "in_progress",
            "updated_at": now_utc().isoformat(),
        }},
    )
    return await _projection_request(payload.request_id)

@api_router.post("/tech/photo")
async def upload_photo(payload: PhotoUploadIn, user: dict = Depends(require_role("technician"))):
    req = await _projection_request(payload.request_id)
    if not req or req.get("assigned_technician_id") != user["id"]:
        raise HTTPException(status_code=404, detail="Not your request")
    field = "before_photo" if payload.kind == "before" else "after_photo"
    await db.requests.update_one(
        {"id": payload.request_id},
        {"$set": {field: payload.image_base64, "updated_at": now_utc().isoformat()}},
    )
    return {"ok": True, "kind": payload.kind}

@api_router.post("/tech/materials/request")
async def request_materials(payload: MaterialsRequestIn, user: dict = Depends(require_role("technician"))):
    req = await _projection_request(payload.request_id)
    if not req or req.get("assigned_technician_id") != user["id"]:
        raise HTTPException(status_code=404, detail="Not your request")
    materials_total = sum(m.price * m.qty for m in payload.materials)
    mr = {
        "materials": [m.dict() for m in payload.materials],
        "additional_labour": payload.additional_labour,
        "total": materials_total + payload.additional_labour,
        "status": "pending",
        "requested_at": now_utc().isoformat(),
    }
    await db.requests.update_one(
        {"id": payload.request_id},
        {"$set": {"materials_request": mr, "updated_at": now_utc().isoformat()}},
    )
    return await _projection_request(payload.request_id)

@api_router.post("/customer/materials/decide")
async def decide_materials(payload: MaterialsDecisionIn, user: dict = Depends(require_role("customer"))):
    req = await _projection_request(payload.request_id)
    if not req or req["customer_id"] != user["id"]:
        raise HTTPException(status_code=404, detail="Not your request")
    if not req.get("materials_request"):
        raise HTTPException(status_code=400, detail="No materials request pending")
    new_status = "approved" if payload.approve else "rejected"
    mr = req["materials_request"]
    mr["status"] = new_status
    mr["decided_at"] = now_utc().isoformat()
    await db.requests.update_one(
        {"id": payload.request_id},
        {"$set": {"materials_request": mr, "updated_at": now_utc().isoformat()}},
    )
    return await _projection_request(payload.request_id)

@api_router.post("/tech/complete")
async def complete_job(payload: CompleteJobIn, user: dict = Depends(require_role("technician"))):
    req = await _projection_request(payload.request_id)
    if not req or req.get("assigned_technician_id") != user["id"]:
        raise HTTPException(status_code=404, detail="Not your request")
    if not req.get("after_photo"):
        raise HTTPException(status_code=400, detail="Upload 'after' photo first")
    # compute final amount
    base = req.get("selected_quote", {}).get("price", 0)
    extras = 0.0
    mr = req.get("materials_request")
    if mr and mr.get("status") == "approved":
        extras = mr.get("total", 0)
    platform_fee = round((base + extras) * PLATFORM_FEE_RATE, 2)
    final_amount = round(base + extras + platform_fee, 2)
    await db.requests.update_one(
        {"id": payload.request_id},
        {"$set": {
            "status": "awaiting_final_payment",
            "tech_status": "completed",
            "base_amount": base,
            "extras_amount": extras,
            "platform_fee": platform_fee,
            "final_amount": final_amount,
            "updated_at": now_utc().isoformat(),
        }},
    )
    return await _projection_request(payload.request_id)

@api_router.post("/rate")
async def rate(payload: RateIn, user: dict = Depends(require_role("customer"))):
    req = await _projection_request(payload.request_id)
    if not req or req["customer_id"] != user["id"]:
        raise HTTPException(status_code=404, detail="Not your request")
    if req["status"] != "completed":
        raise HTTPException(status_code=400, detail="Job not completed")
    if not (1 <= payload.rating <= 5):
        raise HTTPException(status_code=400, detail="Rating 1-5")
    await db.requests.update_one(
        {"id": payload.request_id},
        {"$set": {"rating": payload.rating, "review": payload.review, "updated_at": now_utc().isoformat()}},
    )
    tech_id = req.get("assigned_technician_id")
    if tech_id:
        tech = await db.users.find_one({"id": tech_id})
        if tech:
            count = tech.get("ratings_count", 0)
            old = tech.get("rating", 5.0)
            new_count = count + 1
            new_avg = ((old * count) + payload.rating) / new_count
            await db.users.update_one(
                {"id": tech_id},
                {"$set": {"rating": round(new_avg, 2), "ratings_count": new_count}},
            )
    return {"ok": True}

# ---------- mount ----------
app.include_router(api_router)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger("fixmate")

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
