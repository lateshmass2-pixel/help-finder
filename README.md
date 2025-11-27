# Real-Time Emergency Help Finder

An end-to-end web application that helps citizens instantly locate nearby emergency resources (hospitals, police stations, ambulances, pharmacies) based on their current GPS location. It marries a responsive Leaflet map UI with a Python/Flask backend, geospatial ranking, and an admin dashboard for keeping center data fresh.

---

## 1. Overview & Objectives

- **Goal:** Give users one tap access to the safest nearby help in real time. The app auto-detects the user’s coordinates, lets them search (e.g., “open trauma center”), and immediately surfaces the closest verified services with contact links and live map pins.
- **Impact:** Accelerates decision-making during crises by combining location awareness, service availability, and streamlined contact actions (call/SMS) in one interface.
- **Ranking logic:** The backend uses the Haversine formula to compute distance, boosts open/24h services, and (optionally) leverages a Whoosh-powered text relevance score. The final score = `0.6 * distance_factor + 0.25 * status_factor + 0.15 * relevance_factor`, ensuring nearby, open, semantically matching providers float to the top.

## 2. System Architecture

```
┌──────────────┐      HTTPS       ┌──────────────┐      SQL / Haversine      ┌──────────────┐
│  Web Client  │  ─────────────▶  │ Flask API    │  ───────────────────────▶ │ SQLite DB     │
│ (Bootstrap + │ ◀─────────────   │  /search     │  ◀─────────────────────── │ centers,      │
│  Leaflet)    │    JSON/Map      │  /report     │      Seed data, admin     │ reports       │
└──────────────┘                  └──────────────┘                            └──────────────┘
        ▲                                  │                                        │
        │                                  │Geocode (optional)                       │
        │                                  ▼                                        │
        │                          OpenStreetMap / Nominatim API                    │
        └───────────────────────────────────────────────────────────────────────────┘
```

- **Frontend:** Bootstrap UI + Leaflet map. Uses browser Geolocation API and fetches REST endpoints.
- **Backend:** Flask app exposing `/api/search`, `/api/report`, `/api/centers`, `/api/reports`, serving static frontend, and orchestrating ranking, geocoding, and data writes.
- **Database:** SQLite (can be swapped for MySQL) holding `centers` and `reports` tables.
- **External APIs:** OpenStreetMap (Leaflet tiles) and Nominatim (geo search fallback). Instructions provided for swapping to Google Maps.
- **Optional AI/NLP:** Whoosh text relevance today; can be upgraded to LLM/NLP intent parsing (see §9).

## 3. Technology Stack

| Layer        | Choice (default)                                | Notes |
|--------------|--------------------------------------------------|-------|
| Backend      | Python 3.11 + Flask + Flask-CORS                 | FastAPI also possible; Flask selected for simplicity. |
| Frontend     | HTML/CSS/Bootstrap 5 + Vanilla JS + Leaflet      | Works in any modern browser, responsive. |
| Database     | SQLite (file: `instance/emergency_help.db`)     | Replaceable with MySQL by updating SQLAlchemy/queries. |
| Mapping      | Leaflet + OpenStreetMap + Nominatim geocoder     | Google Maps instructions provided below. |
| Search       | Custom ranking + optional Whoosh relevance index | Swap for Elasticsearch if scaling up. |

## 4. Core Features

- Automatic GPS lock using the **browser Geolocation API** (with NYC fallback).
- Search bar & category filter (hospital/police/ambulance/pharmacy) for quick context queries.
- **Ranked list** of nearby services showing distance, status, contact info, and CTA buttons (Call/SMS links).
- **Real-time Leaflet map** plotting both the user and all nearby centers.
- **Incident report form** → `/api/report` endpoint for community submissions.
- **Admin dashboard** ( `/admin` ) to add/edit centers via protected endpoints.
- REST API endpoints demanded in the ticket:
  - `GET /search` or `GET /api/search?type=hospital&lat=...&lng=...` – ranked centers.
  - `POST /report` or `POST /api/report` – submit incidents.
  - Additional: `GET/POST /api/centers`, `PUT /api/centers/:id`, `GET /api/reports`, `/health`.

## 5. Backend Implementation (Flask)

Key files:
- `backend/app.py` – creates the Flask app, serves frontend, and defines REST endpoints.
- `backend/search_service.py` – Haversine + ranking logic (+ Whoosh relevance).
- `backend/database.py` – SQLite helpers, schema + seed loader.
- `backend/geo.py` – lightweight wrapper around Nominatim geocoder.

### How `/api/search` works
```python
results = search_centers(
    conn,
    origin_lat=lat,
    origin_lng=lng,
    query=request.args.get("q"),
    center_type=request.args.get("type"),
)
```
`search_centers`:
1. Filters centers via SQL (`name`, `address`, `type`).
2. Computes distance with the Haversine formula.
3. Calculates a score using distance, service status (open/busy/closed), and text relevance (Whoosh if installed, fallback otherwise).
4. Returns JSON: `{name, type, address, distance_km, status, contact_links, is_open, score}`.

### `/api/report`
Accepts JSON payload:
```json
{
  "reporter_name": "Alex",
  "reporter_contact": "+1-555-0000",
  "type": "medical",
  "description": "Cyclist hit",
  "address": "Main St",
  "lat": 40.7,
  "lng": -74.0
}
```
Missing coordinates? Provide `"place": "Brooklyn"` and the backend geocodes via Nominatim.

### Example data
Seed file (`backend/seed_data.sql`) inserts real-looking New York services (hospitals, ambulance hubs, police, pharmacies) plus starter incident reports so `/api/search` works immediately.

## 6. Frontend Implementation

- `frontend/index.html` – User experience: search card + map + ranked list + incident form.
- `frontend/app.js` – Handles geolocation, calls `/api/search`, renders Leaflet markers, wires call/SMS buttons, submits `/api/report`.
- `frontend/styles.css` – Bootstrap-friendly theming (brand reds, rounded cards, responsive map).
- `frontend/admin.html` & `frontend/admin.js` – Admin CRUD UI for centers, requiring the `X-Admin-Token` header.

### Layout description (requested “example screenshots”) 
1. **Hero/search column (left):** Card with category dropdown, keyword input, “Find help now” button, and real-time location status. Below it sits a red-accented “Report Incident” form.
2. **Map + list column (right):** Full-width Leaflet map card with user marker + service markers. Underneath, a list of pill-shaped results showing name, status badge, distance, contact info, and call/SMS buttons.
3. **Footer:** Links to Admin dashboard & stack attribution.

## 7. Database Schema

`centers` table:
| column     | type    | notes                                |
|------------|---------|--------------------------------------|
| id         | PK      | autoincrement integer                |
| name       | TEXT    | hospital/police/etc. name            |
| type       | TEXT    | `hospital|police|ambulance|pharmacy` |
| latitude   | REAL    | decimal degrees                      |
| longitude  | REAL    | decimal degrees                      |
| contact    | TEXT    | phone number                         |
| status     | TEXT    | `open/busy/closed`                   |
| address    | TEXT    | human-readable address               |
| is_24h     | INTEGER | 1 when open 24/7                     |
| last_updated | DATETIME | auto timestamp                    |

`reports` table captures community submissions.

SQL lives in `backend/schema.sql`. Initialize locally via:
```bash
cd backend
python -m backend.init_db
```

## 8. Deployment & Google Maps Instructions

### Local development
```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python -m backend.app  # serves frontend + API on http://localhost:5000
```
(Optional) set environment variables in `.env` (auto-picked up via `python-dotenv`):
```
ADMIN_TOKEN=super-secret-token
MAP_PROVIDER=leaflet
```

### Docker
```
docker build -t emergency-help .
docker run --rm -p 5000:5000 -e ADMIN_TOKEN=super-secret-token -v $(pwd)/instance:/app/instance emergency-help
```
Or with docker-compose:
```
docker compose up --build
```
(See `Dockerfile` + `docker-compose.yml`).

### Render / AWS EC2
1. **Docker on EC2:** push this repo, provision EC2, install Docker, run the compose command above. Point an Application Load Balancer at port 5000.
2. **Render Web Service:** create new service → “Docker” → connect repo → set environment variable `ADMIN_TOKEN`. Render builds the Dockerfile and serves `/`.
3. Persisting SQLite: mount a volume (Render “Disks” or EC2 bind mount) to `/app/instance` to keep data between deploys.

### Adding your Google Maps API Key
1. Obtain a Maps JavaScript API key from Google Cloud Console.
2. Copy `frontend/config.example.js` to `frontend/config.js` and set:
   ```js
   window.GOOGLE_MAPS_API_KEY = 'YOUR_KEY_HERE';
   ```
3. In `frontend/index.html`, replace the Leaflet script with:
   ```html
   <script async src="https://maps.googleapis.com/maps/api/js?key=YOUR_KEY_HERE&callback=initMap"></script>
   ```
4. Update `frontend/app.js` to read `window.GOOGLE_MAPS_API_KEY` (already exposed by `config.js`) and swap the Leaflet-specific map/marker code with Google Maps equivalents. The backend continues to supply lat/lng—no server changes needed.

## 9. Optional Enhancements

| Enhancement                | Description |
|---------------------------|-------------|
| AI/NLP query parsing      | Plug in spaCy or an LLM to interpret natural phrases like “find an open trauma center near me that speaks Spanish.” Feed the parsed intent to `/api/search`.
| SMS alerting (Twilio)     | On `/api/report`, trigger a Twilio SMS to the nearest dispatcher or to subscribed guardians.
| PWA mode                  | Add a service worker + manifest so users can “install” the app. Cache static assets + last-known results for offline fallback.
| Admin auth                | Replace the header token with a login (Flask-Login, JWT, or OAuth) plus role-based access to `/admin`.
| Elasticsearch upgrade     | Mirror `centers` into Elasticsearch for millisecond geo-distance + text relevance at scale.

## 10. Deliverables

### Folder structure
```
.
├─ backend/
│  ├─ app.py              # Flask app + routes
│  ├─ database.py         # SQLite helpers
│  ├─ search_service.py   # Haversine + ranking
│  ├─ geo.py              # Nominatim helper
│  ├─ schema.sql          # DB schema
│  ├─ seed_data.sql       # Example centers
│  └─ init_db.py          # CLI initializer
├─ frontend/
│  ├─ index.html          # User UI
│  ├─ admin.html          # Admin dashboard
│  ├─ styles.css          # Shared styles
│  ├─ app.js              # User interactions + map
│  └─ admin.js            # Admin CRUD logic
├─ instance/              # SQLite files (gitignored)
├─ Dockerfile
├─ docker-compose.yml
├─ requirements.txt
├─ README.md
└─ .gitignore
```

### Main code files
- Backend: `backend/app.py`, `backend/search_service.py`, `backend/database.py`, `backend/geo.py`
- Frontend: `frontend/index.html`, `frontend/app.js`, `frontend/admin.html`, `frontend/admin.js`, `frontend/styles.css`
- Database: `backend/schema.sql`, `backend/seed_data.sql`

### Setup & run
1. **Clone & install:** `pip install -r requirements.txt`
2. **Initialize DB (optional):** `python -m backend.init_db`
3. **Run:** `python -m backend.app`
4. **Open:** `http://localhost:5000` (user UI) and `http://localhost:5000/admin` (admin dashboard)
5. **Admin token:** export `ADMIN_TOKEN` before running or accept the default `change-me-admin-token`; use it in the Admin UI’s token box.

### Example screenshots / layout description
See §6 for the textual walkthrough. The UI contains:
- **Top nav** with brand and tagline.
- **Left column** search + report forms.
- **Right column** map plus ranked list cards.
- **Footer** linking to Admin dashboard & stack info.

---

## API Cheat Sheet
| Method | Endpoint                 | Description |
|--------|--------------------------|-------------|
| GET    | `/health`                | Service status ping |
| GET    | `/api/search` or `/search` | Ranked emergency centers (`?lat&lng&type&q&limit`) |
| GET    | `/api/centers`           | List centers (optional `type`) |
| POST   | `/api/centers`           | **Admin-only** add center (send `X-Admin-Token`) |
| PUT    | `/api/centers/:id`       | **Admin-only** update center |
| POST   | `/api/report` or `/report` | Submit new incident |
| GET    | `/api/reports`           | Recent incidents |

---

### Example cURL: search nearest hospitals
```bash
curl "http://localhost:5000/api/search?type=hospital&lat=40.72&lng=-74"
```

### Example cURL: file a report
```bash
curl -X POST http://localhost:5000/api/report \
  -H "Content-Type: application/json" \
  -d '{
        "reporter_name": "Jamie",
        "reporter_contact": "+1-555-2222",
        "type": "medical",
        "description": "Multi-car collision",
        "address": "5th Ave & 34th St, NYC"
      }'
```

You now have a complete blueprint plus working code to launch the Real-Time Emergency Help Finder on any modern stack.
