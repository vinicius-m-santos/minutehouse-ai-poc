# Minutehouse Workbench

**Document AI Intake, RBAC & Webhook Integration Studio** — an enterprise B2B workbench for
classifying inbound commercial documents, extracting structured entities with citation spans,
drafting responses, and dispatching signed integration events.

Built with Vite, React, TypeScript, Tailwind CSS, and lucide-react.

---

## Overview

Minutehouse Workbench models a production operations surface for document-heavy commercial teams.
It combines three connected capabilities in a single page:

1. **Document AI intake** — classify a document, score risk, extract key-value entities, resolve
   citation spans against the source text, and generate an editable structured reply.
2. **Field-level RBAC** — switch between Admin, Operations Reviewer, and External Client Portal
   principals. Permissions are enforced across extraction fields, risk assessments, draft editing,
   signing secrets, webhook replay, and schema overrides. The active SQL RLS / middleware rule is
   shown in the policy trace.
3. **Outbound integration inspector** — route a normalized event to HubSpot CRM, NetSuite / ERP,
   or Slack, generate an HMAC-SHA256 signature header, trace HTTP delivery attempts, simulate a
   downstream 503 with exponential retry recovery, and upsert an immutable SQL audit row.

The workbench runs as a static Vite SPA. Integration delivery is executed against a deterministic
transport simulator so retry, signature, and audit behaviors can be reviewed without provisioning
third-party credentials. All analysis is produced by the bundled ruleset, so results are stable and
auditable across sessions.

---

## Feature map

### Intake queue and classifier

- Three seeded B2B documents:
  - Commercial Vendor MSA with an uncapped indemnity clause
  - Urgent supply-chain discrepancy claim
  - Enterprise RFP security questionnaire
- Custom document mode: paste any contract, claim, RFP, or correspondence text and run the same
  classification and extraction pipeline.
- Deterministic classification into MSA, supply-chain claim, security RFP, or general business
  correspondence, with a confidence score.
- Priority and SLA derivation (`P1` 4h, `P2` 24h, `P3` 72h) with a live remaining-time indicator.
- Risk scoring at the document level, plus severity-ranked risk flags with supporting quotes.

### Structured extraction

- Counterparty, dollar exposure, renewal / deadline dates, governing law, reference numbers,
  contact email and phone, and PII identifiers.
- Per-entity confidence scores and source citation spans.
- Source viewer with entity and risk highlights. Citation cards jump to the matching span.
- PII masking uses fixed-width masks (`•••-••-4821`, `••-•••7043`) so citation offsets remain
  consistent for every role.

### Draft reply

- Type-aware draft subject and body generated from the extracted entities.
- Editable for Admin and Operations Reviewer; read-only for the External Client Portal.
- Restore-to-generated action, word count, and clipboard export.
- Internal margin note visible to internal principals and redacted for external portal users.

### Integration studio

- Destination router for:
  - **HubSpot CRM** — deal sync
  - **NetSuite / ERP** — vendor bill and invoice queue
  - **Slack** — `#ops-escalations` escalation card
- Destination-specific envelope and field mapping preview.
- Live signed request body with `X-Minutehouse-Signature: t=<unix>,v1=<hmac>` using HMAC-SHA256
  over `${timestamp}.${body}`.
- Optional 503 downstream timeout simulation with exponential backoff:
  attempt 1 → 503, 800 ms backoff, attempt 2 → 503, 1.6 s backoff, attempt 3 → 200.
- Attempt trace with status codes, latency, backoff, and timestamps.
- Admin-only schema override with live JSON validation and automatic signature recomputation.
- Replay of the last signed event, restricted by role.
- SQL audit ledger with the emitted `INSERT ... ON CONFLICT (event_id) DO UPDATE` statement.

---

## RBAC matrix

| Capability | Admin | Operations Reviewer | External Client Portal |
| --- | :---: | :---: | :---: |
| View internal risk score | Allow | Allow | Masked |
| View risk flags / margin notes | Allow | Allow | Masked |
| View PII / tax identifiers | Allow | Masked | Masked |
| Edit draft reply | Allow | Allow | Read-only |
| Dispatch webhook event | Allow | Allow | Allow |
| Replay last event | Allow | Allow | **403** |
| Override schema mapping | Allow | **403** | **403** |
| View signing secret | Allow | Masked | Masked |

The active rule is always shown in the header policy trace, for example:

```text
USING (tenant_id = 'tnt_minutehouse' AND counterparty_id = auth.counterparty_id)
  · REDACT: risk_score, margin_note, ssn, tax_id
```

Changing role re-evaluates every field and action in the current session, including the outbound
payload. External portal payloads redact risk fields and mask PII before the body is signed.

---

## Architecture

```text
minutehouse-ai-poc/
├── public/
│   └── favicon.svg
├── src/
│   ├── components/
│   │   ├── AnalysisPanel.tsx      # classification, risk, entities, source citations
│   │   ├── AuditLedger.tsx        # SQL upsert viewer + delivery history
│   │   ├── CodeBlock.tsx          # JSON / SQL syntax rendering
│   │   ├── DraftReply.tsx         # editable structured reply + margin note
│   │   ├── Header.tsx             # brand, live clock, RBAC switcher, policy trace
│   │   ├── IntakeQueue.tsx        # seeded documents + custom paste intake
│   │   ├── PolicyPanel.tsx        # effective access scope
│   │   ├── PolicyRedacted.tsx     # standard 403 field badge
│   │   └── WebhookStudio.tsx      # destination router, signing, delivery, override
│   ├── data/
│   │   └── documents.ts           # seeded B2B document sources
│   ├── hooks/
│   │   └── useCopy.ts             # clipboard with fallback and reset state
│   ├── lib/
│   │   ├── analysis.ts            # classifier, extractor, risk engine, draft generator
│   │   ├── crypto.ts              # SHA-256 / HMAC-SHA256 signing
│   │   ├── format.ts              # currency, time, JSON, IDs
│   │   ├── integrations.ts        # destinations, payload builders, audit SQL
│   │   └── rbac.ts                # role capabilities, policy traces, PII masks
│   ├── App.tsx
│   ├── index.css
│   ├── main.tsx
│   └── types.ts
├── index.html
├── package.json
├── postcss.config.js
├── tailwind.config.js
├── tsconfig.json
├── tsconfig.app.json
├── tsconfig.node.json
├── vercel.json
└── vite.config.ts
```

### Signing

The signing implementation is a small, dependency-free SHA-256 / HMAC-SHA256 module in
`src/lib/crypto.ts`. The canonical signed message is the Unix timestamp, a literal dot, and the
exact serialized request body. The header format is:

```text
X-Minutehouse-Signature: t=1764792000,v1=4f2c...
```

Editing the schema override or switching role changes the body, and the signature is recomputed
immediately. The rendering is synchronous and deterministic.

### Audit SQL

Every completed dispatch upserts an immutable delivery record:

```sql
INSERT INTO audit.integration_events
  (event_id, tenant_id, document_id, destination, action, actor_role,
   status, http_status, attempt_count, latency_ms, signature, delivered_at)
VALUES
  ('evt_...', 'tnt_minutehouse', 'doc_msa_vertex', 'hubspot', 'DISPATCH',
   'admin', 'DELIVERED', 200, 1, 214, 'v1=...', '2026-12-03T18:42:07.000Z')
ON CONFLICT (event_id) DO UPDATE SET
  status = EXCLUDED.status,
  http_status = EXCLUDED.http_status,
  attempt_count = EXCLUDED.attempt_count,
  latency_ms = EXCLUDED.latency_ms,
  signature = EXCLUDED.signature,
  delivered_at = EXCLUDED.delivered_at;
```

Re-dispatching the same staged event is intentionally idempotent: the ledger updates the existing
audit row through `ON CONFLICT`, while the attempt trace and signature remain inspectable.

---

## Local development

Requirements: Node.js 18+ and npm.

```bash
npm install
npm run dev
```

Open the URL printed by Vite (typically `http://localhost:5173`).

### Type check and production build

```bash
npm run typecheck
npm run build
npm run preview
```

The production bundle is emitted to `dist/`.

---

## Deployment

The repository includes `vercel.json` configured for Vite:

```json
{
  "framework": "vite",
  "buildCommand": "npm run build",
  "outputDirectory": "dist",
  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
}
```

Deploy with the Vercel dashboard or CLI:

```bash
vercel --prod
```

The SPA rewrite ensures deep links resolve to `index.html`.

---

## Design system

- Background: `#F8FAFC` with subtle radial indigo / emerald washes
- Panels: white, `slate-200` borders, 12px radius, low-elevation shadow
- Typography: Inter for UI, JetBrains Mono for code, signatures, SQL, and telemetry
- Accents: `indigo-600` primary, `emerald-600` success, `amber` restricted, `rose` policy denial
- All status, confidence, and SLA elements are deterministic and driven by the active document and
  role, not by placeholder state.

---

## Operational notes

- The active role is session state; switching roles re-evaluates all controls immediately.
- Custom pasted documents are added to the current queue and processed with the same ruleset.
- Citation spans are computed against the original source. Masked renderings preserve string width
  so highlights and jump-to-span behavior stay aligned.
- The audit ledger retains the twelve most recent delivery records in the session.
- No external service credentials are required at runtime; the UI loads Inter and JetBrains Mono from Google Fonts.
