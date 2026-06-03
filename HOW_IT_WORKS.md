# How FRL Works — From Zero to Everything

> A plain-language walkthrough of the full system: what every piece does, how they talk to each other, and why.

---

## 1. What Is This Project?

**FRL** is a web application for managing industrial assets (machines, tanks, vessels, pipelines…).  
Think of it as a digital control room where engineers can:

- Register and track every physical asset on a site
- Upload engineering drawings (PDFs, images)
- Convert those drawings into 3D models **automatically using AI**
- View the 3D model in the browser
- Log anomalies, work orders, documents, and quality checks per asset

---

## 2. Big Picture — The Two Halves

```
┌─────────────────────────────────────────────────────────┐
│                      USER'S BROWSER                      │
│                                                          │
│   React + TypeScript + Vite  (port 5173)                │
│   • Pages / Components / Zustand state                  │
│   • Talks to backend via Axios (HTTP/JSON)              │
└────────────────────────┬────────────────────────────────┘
                         │  HTTP (JSON + JWT token)
                         ▼
┌─────────────────────────────────────────────────────────┐
│                    DJANGO BACKEND                        │
│                                                          │
│   Django 6 + Django REST Framework  (port 8000)         │
│   • 6 Django apps (users, assets, docs, conversions…)    │
│   • JWT authentication                                  │
│   • SQLite database                                      │
│   • AI pipeline (Gemini + CadQuery)                     │
└─────────────────────────────────────────────────────────┘
```

---

## 3. The Backend — Django

### What is Django?
Django is a Python web framework. It handles:
- The database (reading/writing data)
- Business logic (rules, calculations)
- Serving a REST API (JSON responses to frontend requests)

### The 6 Apps (each is a module with its own models, views, URLs)

| App | What it manages |
|-----|----------------|
| `users_app` | User accounts, login, password reset, roles (Admin / Engineer / Viewer) |
| `assets_app` | Assets (machines), categories, anomalies |
| `documents_app` | Uploaded files (PDFs, images) linked to assets |
| `conversions_app` | 3D model generation: runs the AI pipeline, stores results |
| `quality_app` | Quality checks / inspections per asset |
| `audit_app` | Audit trail: who did what and when |

### Database Models (the "tables")

```
User ──────────────────────────────────────────────────────
  id, employee_id, email, role (Admin/Engineer/Viewer)

AssetCategory
  id, name, description

Asset ─────────────────────────────────────────────────────
  id, reference (AST-1045), tag (V-201)
  site, system, category → AssetCategory
  criticality (Critical/High/Medium/Low)
  stage (Design → Operational → Decommissioned)
  status (Active/Inactive/Maintenance)
  health (0–100 score)
  manufacturer, model, serial_number, material…

Document ──────────────────────────────────────────────────
  id, filename, file (stored on disk)
  asset → Asset  (which asset this drawing belongs to)
  uploaded_by → User

Conversion ────────────────────────────────────────────────
  id, document → Document
  status (Waiting/Processing/Completed/Failed)
  cadquery_code (the Python code that built the model)
  completed_at

Model3D ───────────────────────────────────────────────────
  id, conversion → Conversion
  format (STL or STEP)
  file (stored on disk under media/models3d/)
  file_size_kb

Anomaly ───────────────────────────────────────────────────
  id, asset → Asset
  title, description
  severity (Critical/High/Medium/Low)
  status (Reported/Investigating/Resolved)
```

---

## 4. The Frontend — React

### What is React?
React is a JavaScript library for building the UI. It runs entirely in the browser. The user never sees raw HTML from the server — Django only sends JSON data, and React draws the page.

### Tech stack
- **Vite** — starts the dev server, bundles the code fast
- **TypeScript** — JavaScript with types (catches bugs at compile time)
- **React Router** — handles page navigation (no full page reload)
- **Zustand** — lightweight state management (like a global memory for the app)
- **Axios** — sends HTTP requests to the Django backend
- **Tailwind CSS** — utility CSS classes for styling
- **Three.js / React-Three-Fiber** — renders 3D models in the browser
- **Framer Motion** — smooth animations

### Pages

| Page | What the user sees |
|------|--------------------|
| `Login.tsx` | Log in, forgot password (shows reset code on screen in dev mode) |
| `Dashboard.tsx` | Overview stats and summary |
| `AssetRegistry.tsx` | Full list of all assets with search/filter |
| `AssetDetail.tsx` | One asset: info, plans (drawings), 3D viewer, anomalies |
| `NewAsset.tsx` | Form to create a new asset |
| `Documents.tsx` | All uploaded documents |
| `Conversions.tsx` | All 3D conversion jobs |
| `Anomalies.tsx` | All reported anomalies |
| `WorkOrders.tsx` | Maintenance / work orders |
| `Users.tsx` | User management (Admin only) |
| `ChangePassword.tsx` | Change your own password |

### State Management (Zustand stores)

```
authStore    → is the user logged in? who are they? JWT token
assetStore   → list of all assets (fetched once, cached in memory)
anomalyStore → list of anomalies
```

---

## 5. Authentication — How Login Works

```
1. User enters employee_id + password on Login page

2. Frontend POSTs to:
   POST /api/users/login/
   { "employee_id": "EMP001", "password": "***" }

3. Django checks credentials → returns:
   { "access": "eyJ...", "refresh": "eyJ..." }
   (JWT tokens — like a temporary ID card)

4. Frontend stores tokens in localStorage
   (they stay even if you close the browser)

5. Every future request includes the token in the header:
   Authorization: Bearer eyJ...

6. Django verifies the token on every request
   → if valid: run the view
   → if expired: frontend uses refresh token to get a new one
   → if invalid: return 401 → frontend logs you out
```

### Password Reset (dev mode)
```
1. User clicks "Forgot Password" → enters employee_id
2. POST /api/users/request-reset/
3. Django generates a 6-digit code, stores it, tries to email it
   (email fails in dev — no SMTP configured)
4. Django returns the code directly in the JSON response: { "dev_code": "482931" }
5. Frontend displays the code right on the screen (step 2 of the reset flow)
6. User enters the code + new password → POST /api/users/reset-password/
7. Done
```

---

## 6. The AI Pipeline — How a Drawing Becomes a 3D Model

This is the most interesting part. When you upload a drawing and click "Convert to 3D":

```
FRONTEND
  │
  │  1. File already uploaded to backend (Document created on add)
  │  2. POST /api/conversions/convert_plan/
  │     { file: <PDF/image>, doc_id: 42, asset_id: 5 }
  │
BACKEND  conversions_app/views.py → convert_plan()
  │
  │  3. Save file to temp path on disk
  │
  ▼
Drawing2CADPipeline.run()   ← conversions_app/beta_gen3d/pipeline.py
  │
  ├─ Stage 1: ImageProcessor
  │    • If PDF → convert pages to PIL images
  │    • If image → load directly
  │
  ├─ Stage 2a: DrawingPreprocessor  (OpenCV)
  │    • Split multi-view drawings into Front / Side / Top views
  │    • Detect circles (holes, flanges, nozzles)
  │    • Summarize what it found
  │
  ├─ Stage 2b: GeminiAnalyzer  (Google Gemini 2.5 Flash Vision AI)
  │    • Sends the processed image(s) to Gemini API
  │    • Prompt: "Analyze this engineering drawing and write CadQuery Python code
  │               to build a 3D model of this part"
  │    • Uses 12 API keys in rotation (daily quota per key)
  │    • Returns: shape_type, dimensions dict, cadquery_code string
  │
  ├─ Stage 3: CADBuilder  (CadQuery)
  │    • Runs the Python code Gemini wrote
  │    • CadQuery builds the actual 3D geometry
  │    • Exports to .STEP file and .STL file
  │    • Saves to media/models3d/
  │
  └─ Stage 4: Verifier  (Gemini again)
       • Renders the STL → sends screenshot back to Gemini
       • Asks: "Does this 3D model look correct for the drawing?"
       • If score < threshold and attempts < 3 → loop back to Stage 3
         with feedback: "The flange is missing, add it"
       • Up to 3 attempts total
  │
  │  Back in convert_plan():
  │  • Create Conversion record in DB (status=COMPLETED)
  │  • Create Model3D records for STL + STEP files
  │  • Return URLs to the files
  │
FRONTEND  AssetDetail.tsx
  │
  └─ Receives { urls: { stl: "...", step: "..." }, shape_type: "...", ... }
     • Shows 3D viewer (ThreeViewer component loads the STL)
     • Appends to "Saved 3D Models" section
     • User can click any saved model to view it again
```

### API Key Rotation (12 Gemini keys)
Gemini free tier has a daily quota per key. The analyzer tries key 1 → if quota hit → tries key 2 → … → key 12. All 12 keys are in `backend/.env` as `GEMINI_API_KEY_1` through `GEMINI_API_KEY_12`.

---

## 7. The 3D Viewer — How It Works in the Browser

Component: `frontend/src/components/ThreeViewer.tsx`

```
ThreeViewer receives a URL to an .STL file

┌─────────────────────────────────────────┐
│  <Canvas>   (Three.js WebGL context)    │
│                                         │
│  <Stage>    (lighting: city HDRI)       │
│    <STLModel url="...">                 │
│      useLoader(STLLoader, url)          │
│        → downloads the STL file         │
│        → parses it into 3D geometry     │
│      Scale normalization:               │
│        maxDim = max(width, height, depth)│
│        scale = 3 / maxDim              │
│        (always fits the screen)         │
│      <mesh geometry castShadow />       │
│    </STLModel>                          │
│  </Stage>                               │
│                                         │
│  <Grid infiniteGrid />  (floor grid)    │
│  <OrbitControls />      (mouse control) │
│    drag → rotate                        │
│    scroll → zoom                        │
│    right-drag → pan                     │
└─────────────────────────────────────────┘
```

While loading: shows a spinning blue cylinder placeholder.  
Once loaded: the real model appears, scale-normalized to always fit the viewport.

---

## 8. Data Flow for Asset Detail Page

When you open an asset page (e.g. `/assets/5`):

```
1. React Router renders AssetDetail with id=5

2. If assets not yet loaded → calls fetchAssets() from assetStore
   GET /api/assets/   → loads all assets into Zustand

3. Finds the asset with id=5 from the store → shows info

4. Fetches documents for this asset:
   GET /api/documents/?asset=5
   → shows list of uploaded plans/drawings

5. Fetches saved conversions for this asset:
   GET /api/conversions/?asset=5
   → shows "Saved 3D Models" cards with STEP/STL download links

6. When user adds a new plan file:
   POST /api/documents/   { file, asset_id }
   → file saved to backend immediately
   → doc_id returned and stored so convert can reference it

7. When user clicks "Convert to 3D":
   POST /api/conversions/convert_plan/  { file, doc_id, asset_id }
   → runs the full AI pipeline (takes 30–120 seconds)
   → on success: 3D viewer opens with the result
   → model appears in Saved 3D Models section

8. When user clicks a saved model card:
   → opens ThreeViewer with the STL URL of that model
```

---

## 9. File Storage

All uploaded files are stored on disk (not in the database).  
The database only stores the file **path**.

```
backend/
└── media/
    ├── documents/          ← uploaded PDFs and images
    │   └── plan_rev3.pdf
    └── models3d/           ← generated 3D model files
        ├── vessel_v201.stl
        └── vessel_v201.step
```

Django serves these files at `/media/...` URLs in dev mode.  
The frontend downloads STL files directly from these URLs for the 3D viewer.

---

## 10. How to Start the Project

### Backend
```powershell
cd "F:\Vibe Coding\FRL\backend"
# Activate virtual environment
..\venv\Scripts\Activate.ps1
# Run Django dev server
python manage.py runserver
# → API available at http://localhost:8000
# → Admin panel at http://localhost:8000/admin/
# → Swagger docs at http://localhost:8000/api/docs/
```

### Frontend
```powershell
cd "F:\Vibe Coding\FRL\frontend"
npm run dev
# → UI available at http://localhost:5173
```

Or just run `run_all.bat` from the project root to start both at once.

---

## 11. Roles and Permissions

| Role | Can do |
|------|--------|
| **Admin** | Everything: create users, delete assets, manage all data |
| **Engineer** | Create/edit assets, upload documents, run conversions, log anomalies |
| **Viewer** | Read-only: can see everything but cannot create or modify |

Permissions enforced on both frontend (hides buttons) and backend (returns 403 if not authorized).

---

## 12. Summary Diagram

```
User opens browser
       │
       ▼
  React app loads (Vite dev server :5173)
       │
       ├── Not logged in? → Login page
       │       │
       │       └── POST /api/users/login/ → get JWT token
       │
       └── Logged in? → Dashboard
               │
               ├── View assets → GET /api/assets/
               │
               ├── Open asset → GET /api/documents/?asset=X
               │                GET /api/conversions/?asset=X
               │
               ├── Upload drawing → POST /api/documents/
               │
               └── Convert to 3D
                       │
                       POST /api/conversions/convert_plan/
                       │
                       └── Django runs AI pipeline:
                           Image → OpenCV → Gemini AI → CadQuery → STL/STEP
                           │
                           └── Frontend loads STL in Three.js viewer
```

---

*Written 2026-06-02. Project: FRL — Facility & Asset Management Platform.*
