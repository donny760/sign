# NSD SignVault — CLAUDE.md
> Last indexed: 2026-05-24

A DocuSign-style lease e-signing app. The landlord uploads a PDF, places signature/initials/date fields, adds signer info, then manually sends each generated link to signers via text or email. Signers open the link, confirm identity, type their name (rendered in a signature font), and submit. A sealed PDF with a certificate page is generated on completion.

---

## Stack

- **Framework**: Next.js 14 (Pages Router)
- **Database**: SQLite via `better-sqlite3`
- **PDF manipulation**: `pdf-lib` (embed signatures, append certificate page)
- **PDF rendering**: `pdfjs-dist` (render pages to canvas for field placement and signing)
- **Signature font**: `@fontsource/dancing-script`
- **Port**: 3002 (dev and production service both use 3002)

---

## Project Structure

```
sign/
├── lib/
│   ├── db.ts             # SQLite init, getDb(), env-overridable dir paths
│   ├── sealPdf.ts        # Embed signatures + append certificate page
│   ├── sealAndRecord.ts  # Shared: calls sealPdf + updates DB + logs audit event
│   ├── cleanup.ts        # Auto-delete signed leases older than 3 months (throttled monthly)
│   └── formatDate.ts     # PT timezone date formatting: formatDateShort, formatDateTime
├── hooks/
│   └── usePdfPages.ts    # Shared PDF rendering hook: usePdfPagesFromFiles, usePdfPagesFromUrl
├── components/
│   ├── PdfFieldPlacer.tsx   # Field placement UI used in /new wizard
│   ├── PdfSigningViewer.tsx # Signing page PDF renderer with overlaid input fields
│   └── ThemeToggle.tsx      # Dark/light toggle button
├── pages/
│   ├── _app.tsx
│   ├── index.tsx               # Dashboard — Active/Completed tabs, runs cleanup on load
│   ├── new.tsx                 # 3-step wizard: upload → signers → place fields
│   ├── document/[id].tsx       # Document detail, signing links, audit trail, download, delete
│   ├── sign/[token].tsx        # Public signing page (identity gate → document → submit)
│   └── api/
│       ├── leases/
│       │   ├── create.ts           # POST: upload PDF, save lease/signers/fields
│       │   └── [id]/
│       │       ├── download.ts     # GET: stream signed PDF
│       │       ├── pdf.ts          # GET: stream original PDF (for signing viewer)
│       │       ├── seal.ts         # POST: (re)seal a lease where all have signed
│       │       └── delete.ts       # DELETE: remove lease + files from DB and disk
│       └── sign/
│           ├── [token].ts          # GET: fetch lease + fields for signing page
│           └── submit.ts           # POST: save signatures, seal PDF if all signed
├── styles/
│   └── globals.css
├── public/
│   └── favicon.svg         # Document-themed SVG (navy + gold, folded corner)
├── service.py              # Windows service wrapper (pywin32); runs `next start -p 3002`
├── install_service.bat     # Creates venv, installs pywin32, installs+starts service
├── uninstall_service.bat
└── deploy.bat              # Build locally + robocopy to \\server-04; then pm2 restart
```

Runtime directories (never commit):
- `data/` — `leases.db` (overridable via `DB_PATH` env var)
- `uploads/` — original PDFs (overridable via `UPLOADS_DIR`)
- `signed/` — sealed PDFs (overridable via `SIGNED_DIR`)

---

## Database Schema

```sql
CREATE TABLE leases (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  pdf_path TEXT NOT NULL,           -- path to uploads/
  signed_pdf_path TEXT,             -- set on completion
  status TEXT NOT NULL DEFAULT 'draft',  -- draft | sent | sealing | signed
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

CREATE TABLE signers (
  id TEXT PRIMARY KEY,
  lease_id TEXT NOT NULL REFERENCES leases(id),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'Tenant',
  signing_group TEXT NOT NULL DEFAULT 'primary',  -- 'primary' | 'countersigner'
  token TEXT NOT NULL UNIQUE,
  signed_at TEXT,
  ip_address TEXT,
  user_agent TEXT
);

CREATE TABLE signature_fields (
  id TEXT PRIMARY KEY,
  lease_id TEXT NOT NULL REFERENCES leases(id),
  signer_id TEXT REFERENCES signers(id),
  type TEXT NOT NULL,       -- 'signature' | 'initials' | 'date'
  page INTEGER NOT NULL,    -- 0-indexed
  x REAL NOT NULL,          -- pixels from left on rendered canvas (scale 1.4)
  y REAL NOT NULL,          -- pixels from top on rendered canvas
  width REAL NOT NULL,
  height REAL NOT NULL,
  value TEXT                -- filled on submit; date fields auto-stamped server-side
);

CREATE TABLE audit_events (
  id TEXT PRIMARY KEY,
  lease_id TEXT NOT NULL REFERENCES leases(id),
  signer_id TEXT REFERENCES signers(id),
  event TEXT NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

Schema migration: `signing_group` column added via `ALTER TABLE` if missing (handled in `getDb()`).

---

## Signer Roles & Signing Order

- `signing_group: 'primary'` — sign first (tenants); links active immediately
- `signing_group: 'countersigner'` — locked until all primaries have signed (landlord)
- Each signer gets a unique UUID token → unique signing URL
- `role` field (`'Tenant'` | `'Landlord'`) is display-only; `signing_group` controls enforcement

Signing links format: `${SIGNING_BASE_URL}/sign/[token]`

---

## Page Descriptions

### `/` — Dashboard
- Active / Completed tabs
- Each card: title, status badge, signer progress (e.g. "2/3 signed"), created date
- Calls `runCleanupIfDue()` on each load (throttled to once/month — deletes signed leases >3 months old)
- "New Document" button → `/new`

### `/new` — Create Document (3-step wizard)
- Step 1: drag/drop PDF upload + title
- Step 2: add up to 3 signers (name + email + role + signing_group), each gets a color swatch
- Step 3: place fields — `PdfFieldPlacer` component, PDF rendered at scale 1.4, fields are positioned overlays; field types: signature, initials, date
- Submit → POST `/api/leases/create`

### `/document/[id]` — Document Detail
- Status badge, signer list with signed timestamps or pending signing links
- Countersigner link greyed out with "Waiting for primary signers" until condition met
- Shows auto-deletion date (3 months from `created_at`) for completed documents
- Download button (signed leases only) → `/api/leases/[id]/download`
- Reseal / Retry Seal buttons → POST `/api/leases/[id]/seal`
- Delete Document button → DELETE `/api/leases/[id]/delete`
- Audit trail table

### `/sign/[token]` — Signing Page (public, no auth)
- **Identity confirmation gate**: signer enters full name + initials; must match DB record before document is shown
- `PdfSigningViewer` renders PDF pages and overlays input fields at annotated positions
- Field types: `signature` (Dancing Script font, 160px wide), `initials` (80px), `date` (read-only, auto-stamped)
- Consent banner before submit
- POST `/api/sign/submit` with `{ token, confirmedName, fields: [{id, value}] }`
- On success: confirmation screen; if fully sealed, shows download link; otherwise shows "waiting for all parties"

---

## API Routes

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/leases/create` | Upload PDF + create lease, signers, fields |
| GET | `/api/leases/[id]/download` | Stream sealed PDF |
| GET | `/api/leases/[id]/pdf` | Stream original PDF (for signing viewer) |
| POST | `/api/leases/[id]/seal` | (Re)seal lease if all have signed |
| DELETE | `/api/leases/[id]/delete` | Delete lease + files (DB + disk) |
| GET | `/api/sign/[token]` | Fetch lease + fields for signing page |
| POST | `/api/sign/submit` | Submit signatures; seals PDF if all signed |

---

## PDF Sealing (`lib/sealPdf.ts` + `lib/sealAndRecord.ts`)

`sealAndRecord()` is the shared entry point — calls `sealPdf()` then updates DB status and logs audit event.

`sealPdf()` uses `pdf-lib` to:
1. Load the original PDF from `UPLOADS_DIR`
2. Draw each signed field onto the appropriate page (tinted rect + HelveticaOblique text + label)
3. Auto-stamp `date` fields with submission timestamp
4. Compute SHA-256 of document at this point
5. Append certificate page (signers, audit trail, document hash, ESIGN Act footer)
6. Save to `SIGNED_DIR/[id].pdf`

### Field coordinate conversion (scale 1.4 → PDF units)
```ts
const pdfX = field.x / 1.4;
const pdfY = page.getHeight() - (field.y / 1.4) - (field.height / 1.4);
const pdfWidth = field.width / 1.4;
const pdfHeight = field.height / 1.4;
```

### Atomic seal guard
`submit.ts` uses `UPDATE leases SET status='sealing' WHERE id=? AND status NOT IN ('signed','sealing')` — only one concurrent request wins the seal. On failure, resets to `'sent'` so admin can retry via Reseal button.

---

## Security Measures

- `multer`: 50MB limit, PDF mimetype only, 5-file cap
- Field values capped at 200 chars; trimmed before DB insert
- `date` fields are ignored from client submit — always auto-stamped server-side
- UUID format validation on all lease ID params (`/^[0-9a-f-]{36}$/i`)
- Other signers' field values redacted in API responses
- `confirmedName` verified server-side (normalized lowercase) against DB record
- Control characters stripped before `pdf-lib` `drawText` calls
- 500 errors do not leak server paths to clients
- Countersigner enforcement: server returns 403 if primaries haven't all signed

---

## Styling & UI

No UI component library — plain HTML + CSS only.

### Color palette (CSS vars, light/dark)

```css
/* Light */
--bg-page: #f0ede8; --bg-card: #ffffff; --accent: #1b3a6b; --gold: #b5892a;
--text-primary: #1a1a1a; --text-muted: #6b6560; --border: #e0dbd4;

/* Dark */
--bg-page: #0f1117; --bg-card: #1a1d26; --accent: #4a7fc1; --gold: #d4a832;
--text-primary: #e8e6e1; --text-muted: #8a8680; --border: #2a2d38;
```

Theme toggle persists in `localStorage` as `theme: 'light' | 'dark'`; applied as `data-theme` on `<html>`. Defaults to `prefers-color-scheme`.

### Typography
- Headings: `Georgia, serif`
- Body: `-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`
- Signature inputs: `'Dancing Script', cursive`
- Audit trail: `'Fira Code', 'Cascadia Code', monospace`

### Signer color swatches
`['#1b3a6b', '#8b3a1a', '#1a5c2a']` (navy, rust, forest green)

---

## Environment Variables

| Variable | Default | Purpose |
|----------|---------|---------|
| `SIGNING_BASE_URL` | — | Base URL for tenant signing links (e.g. `https://sign.nsdsolutions.com:4443`) |
| `DB_PATH` | `./data/leases.db` | SQLite database location |
| `UPLOADS_DIR` | `./uploads` | Original PDF storage |
| `SIGNED_DIR` | `./signed` | Sealed PDF storage |

Production uses `S:\` network share paths for DB/uploads/signed (set in service environment).

---

## Running Locally

```bash
npm install
npm run dev   # http://localhost:3002
```

---

## Deployment

**Target**: `\\server-04\Applications\projects\sign`

### Deploy steps
```bat
deploy.bat
# Then on server-04:
pm2 restart NSDSignVault
```

`deploy.bat` does:
1. `npm run build` locally
2. Backs up `leases.db` on server to `leases.db.pre-deploy`
3. `robocopy` mirrors `.next/`, `pages/`, `lib/`, `components/`, `styles/`, `public/` and copies root config files
4. Never touches `data/`, `uploads/`, `signed/`, `node_modules/`, `.env`

### Windows Service (server-04)
- `install_service.bat` — creates venv, installs pywin32, registers `NSDSignVault` service
- `service.py` — pywin32 service wrapper; runs `node next start -p 3002`
- Service name: `NSDSignVault`

### Caddy (SSL, two ports)
```caddy
sign.nsdsolutions.com {
    reverse_proxy localhost:3002
}
sign.nsdsolutions.com:4443 {
    reverse_proxy localhost:3002
}
```

### Windows Firewall
- Port 443: existing rule, restricted IPs (landlord admin)
- Port 4443: open to all IPs (tenant signing links)

---

## Legal Validity (ESIGN Act Compliance)

| Requirement | Implementation |
|---|---|
| Intent to sign | Consent banner before submit |
| Identity confirmation | Name/initials gate + server-side name verification |
| Audit trail | `audit_events` table; reproduced on certificate page |
| Document integrity | SHA-256 hash embedded in certificate page |
| Record retention | Sealed PDF downloadable; auto-deleted after 3 months |

---

## Agents Available
- @code-expert — general code quality, security, performance
- @frontend-expert — Next.js/React/TypeScript
- @python-expert — `service.py`, venv, pywin32
- @security-expert — signing flow, PDF integrity, endpoint security
- @git-commit — pre-commit checks and commit messages
- @project-indexer — update this file when structure changes
