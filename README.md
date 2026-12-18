# IncidentIQ — AI-Powered Incident Response Agent

IncidentIQ is a full-stack incident response workbench built for SRE and engineering teams to **record, investigate, learn from, and resolve recurring production incidents** using **Google Gemini** and **Hindsight** long-term agent memory (`@vectorize-io/hindsight-client`).

Rather than acting as a stateless chatbot, IncidentIQ connects every new outage to verified team history—separating unconfirmed AI hypotheses from confirmed root causes and getting smarter with every resolved incident.

---

## How Hindsight Memory Powers IncidentIQ

Each authenticated workspace maps to an isolated Hindsight memory bank (`incidentiq-<workspaceId>`), using Hindsight's three core operations in `server/hindsight.ts`:

1. **`retain` (Learn & Remember):**
   - Automatically retains new incident reports (`POST /api/incidents`) with category, severity, error signatures, and timestamps.
   - Automatically retains **verified root causes and applied fixes** when an incident is resolved (`POST /api/incidents/:id/resolve`).
   - Supports one-click workspace backfill via **Sync Workspace to Hindsight** (`POST /api/memory/sync`).
2. **`recall` (Retrieve Relevant Solutions):**
   - Runs before Gemini triage synthesis (`POST /api/incidents/:id/analyze`) and before every AI Response Agent chat reply (`POST /api/conversations/:id/messages`).
   - Combines Hindsight semantic/graph/temporal recall with structured local signal matching (`server/retrieval.ts`).
3. **`reflect` (Spot Recurring Patterns):**
   - Exposed in the **Hindsight Memory** view (`POST /api/memory/reflect`) so engineers can ask high-level questions across accumulated history (e.g. recurring PgBouncer starvation under nightly batch jobs).

### The Learning Curve
- **Cold Start (0–1 resolved):** Generic hypotheses + honest evidence-gap callouts.
- **Building Memory (2–5 resolved):** Matches shared technologies, error signatures, and confirmed fixes.
- **Pattern-Aware (6+ resolved):** Synthesizes cross-incident operational lessons via Hindsight `reflect`.

---

## Architecture

```text
React + Tailwind CSS Frontend (src/)
  ├─ AuthView              Create account / Sign in (in-memory Bearer token)
  ├─ DashboardView         Live KPIs, category/severity distributions, seed 6 realistic incidents
  ├─ ReportIncidentView    Structured incident report + optional auto-analysis
  ├─ IncidentHistoryView   Debounced search + status / severity / category filters
  ├─ IncidentDetailView    AI triage report, matched records, recalled Hindsight memories, resolve form
  ├─ MemoryView            Hindsight status, learning curve, live Reflect studio, operation trace
  └─ AgentChatView         Multi-turn grounded chat with clickable incident citations
            │
            ▼  REST APIs (Authorization: Bearer)
Express Backend (server.ts + server/)
  ├─ server/auth.ts        scrypt password hashing + SHA-256 session tokens
  ├─ server/store.ts       Persistent workspace store + 6 realistic seeded SRE incidents
  ├─ server/retrieval.ts   Deterministic signal scoring (category, tech, error tokens, keywords)
  ├─ server/hindsight.ts   @vectorize-io/hindsight-client wrapper (retain / recall / reflect)
  └─ server/gemini.ts      Multi-stage @google/genai Interactions API pipeline
```

---

## Environment Variables

Configure these via your host secrets panel (or `.env` locally; never commit real keys):

| Variable | Description |
| :--- | :--- |
| `GEMINI_API_KEY` | Required for server-side Gemini incident analysis and grounded chat |
| `HINDSIGHT_API_URL` | Hindsight Cloud endpoint (default: `https://api.hindsight.vectorize.io`) |
| `HINDSIGHT_API_KEY` | Hindsight API key (`hs_...` / `hsk_...`) for live `retain`, `recall`, and `reflect` |
| `APP_URL` | Application host URL |

---

## Local Development

```bash
npm install
npm run dev
```

For production builds:

```bash
npm run build
npm start
```

---

## Realistic Demo Walkthrough (2–3 Minutes)

1. Create a workspace account and click **Load 6 Realistic Production Incidents** on the Dashboard (covers PostgreSQL pool exhaustion, Nginx 502 deploy timeout, Redis TLS handshake, Stripe webhook raw-body signature failure, recurring PostgreSQL invoice-cron starvation, and Kafka consumer lag).
2. Open **Hindsight Memory** to inspect your isolated bank ID, current learning curve stage, and live `retain` / `recall` / `reflect` operation trace.
3. Submit a new **Report Incident** matching an existing failure (e.g. a Billing API PostgreSQL connection timeout) and inspect how **AI Triage Analysis** separates hypotheses from verified historical fixes.
4. Click **Resolve Incident** to record a new confirmed root cause and fix—triggering `retain` so future incidents learn from it.
5. Open **AI Response Agent** and ask about past database or deployment outages to verify clickable citations below every answer.
