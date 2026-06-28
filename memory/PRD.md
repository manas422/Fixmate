# FixMate – PRD (MVP v1)

## Vision
AI-powered home services platform connecting customers with verified technicians via a quote-negotiation marketplace (cab-hailing style for repairs).

## MVP Scope (this build)
- **Roles**: Customer, Technician (society/admin roles deferred)
- **Auth**: Email + Password JWT (Customer & Technician)
- **AI**: Gemini 3 Flash (via Emergent LLM key) — diagnoses issues from text + photo, returns problem, cost & duration estimates, materials list
- **Payments**: Mocked (visit fee ₹49 + final amount with 5% platform fee)
- **Maps/Live tracking**: Visual mock with timeline (en_route → arrived → in_progress → completed)
- **3-day workmanship warranty** stored on completion

## End-to-end flow (implemented)
1. Customer registers → home (categories grid + hero) → picks category
2. New Request: description + photo + budget + address → "Diagnose with AI" → backend calls Gemini → AI returns identified problem, cost range, materials, urgency → customer submits request
3. Technician (same category) sees open request in Feed → submits quote (price, ETA, note) — distance auto-mocked
4. Customer screen polls and shows quote list (avatar, ★ rating, distance km, ETA, price) → accepts → pays ₹49 visit fee
5. Technician's job detail shows "I've arrived" → customer OTP entry (4-digit) → verify → in_progress
6. Tech uploads BEFORE photo → optional: request extra materials (item list + labour) → customer approves/rejects
7. Tech uploads AFTER photo → complete job → final invoice generated (base + extras + 5% platform fee)
8. Customer pays final → status completed, tech earnings credited (95%), warranty_until = now+3d
9. Customer rates 1–5 ★ with optional review → tech rating recomputed

## Backend Endpoints (FastAPI, /api prefix)
- `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `POST /tech/online?is_online=`
- `GET /categories`
- `POST /ai/diagnose` (customer)
- `POST /requests`, `GET /requests/mine`, `GET /requests/{id}`, `GET /requests/{id}/quotes`
- `GET /tech/feed`, `POST /quotes`, `POST /quotes/accept`
- `POST /pay` (kind=visit|final)
- `POST /tech/status`, `POST /tech/verify-otp`, `POST /tech/photo`, `POST /tech/complete`
- `POST /tech/materials/request`, `POST /customer/materials/decide`
- `POST /rate`

## Tech Stack
- Backend: FastAPI + Motor (MongoDB) + JWT + bcrypt + emergentintegrations (Gemini)
- Frontend: Expo SDK 54 + expo-router (file-based) + react-native-safe-area-context + expo-image-picker + Ionicons + Reanimated

## Deferred (future iterations)
- Society/Vendor/Admin/SuperAdmin roles
- Real maps + GPS streaming
- Real Stripe/Razorpay payments
- OTP-SMS verification (Twilio)
- Push notifications
- Collaborative service (invite other specialists mid-job)
- KYC document upload + verification
- Subscription management (technician monthly + society per-flat)
- AI preventive maintenance reminders (cron)

## Business value baked in
- Platform fee built into final invoice (5%, not exposed as line) → keeps tech-loyal monetization
- Visit fee dispatches commitment from customer → reduces no-shows
- 3-day workmanship warranty → trust differentiator vs Urban Company etc.
- AI diagnosis pre-fills customer budget → faster quote convergence
