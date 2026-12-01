# Q-im (คิวอิ่ม)

Smart food court platform: order ahead, automatic queue, self pickup, LINE entry. Thai-first, mobile-first. Multi-shop, multi-food-court. No delivery.

Reply concise, Thai by default; code identifiers and technical terms in English.

## Stack
HTML/CSS/vanilla JS (ES modules) · PHP 8.2+ REST (`/api/v1`) with PDO · MySQL/MariaDB InnoDB utf8mb4 · LINE Login/LIFF + Messaging API · polling (SSE optional) · XAMPP locally.
No new framework, Node backend, database, dependency (no Composer), microservices or AI without approval.

Layout: `public/` (only web root), `app/{Controllers,Services,...}`, `app/routes.php`, `config/`, `database/migrations/`, `scripts/`, `tests/`, `storage/` (private).

## Commands (PowerShell)
```powershell
C:\xampp\php\php.exe tests\run.php       # all tests (own qim_test DB)
C:\xampp\php\php.exe tests\run.php 05    # filter by name
C:\xampp\php\php.exe scripts\e2e.php
```

## Specs: read only what the task needs
Verbatim sections of the full spec (§ numbers kept; other docs' "CLAUDE.md หัวข้อ N" means §N). Read the matching file BEFORE changing that area.

| File in `docs/spec/` | Sections |
|---|---|
| product.md | §1–5 overview, stack, scope/MVP/extensions, roles, customer/merchant/admin workflows |
| rules.md | §6 state machine, payment, pickup, no-show, queue, ETA |
| ui.md | §7 design system, screens |
| architecture.md | §8 architecture, §11 structure |
| data.md | §9 schema |
| api.md | §10 endpoints |
| security.md | §12 security, §16 LINE checklist |
| acceptance.md | §15 tests T01–T62 |
| process.md | §13 workflow, §14 roadmap, §17 assumptions, §18 done |

Also in `docs/`: PROGRESS.md (status, open items), decisions.md (D-numbers; large, grep `D44` etc.), payments.md, line-setup.md, deploy.md, demo.md, erd.md. UI colors: D40 orange tokens override §7 green.

## Invariants (never break)
- API is source of truth: price, role, shop ownership, status, queue number checked server-side on every call. No IDOR across shops or customers.
- Status: `AWAITING_PAYMENT → PENDING → ACCEPTED → PREPARING → READY → COMPLETED`, plus REJECTED/CANCELLED only on the paths in rules.md. Terminal states final. Transitions atomic, conditional, logged. Queue state derives from order status.
- One cart/order per shop. Checkout idempotent. Snapshot item names/prices. No hard delete of history.
- Queue: per shop + business date, locked counter row (never `MAX()+1`), FIFO by acceptance.
- Money DECIMAL, computed server-side. Payment status separate; COMPLETED requires PAID; paid at most once. No QR image or slip counts as proof.
- Online payment (Stripe) sandbox only; `AWAITING_PAYMENT` orders invisible to shops.
- Transition and notification outbox in one transaction; send LINE after commit.
- Time: Asia/Bangkok business date, consistent stored timestamps.
- PDO prepared statements, output escaping, CSRF, secure sessions, rate limits. Secrets only in env; never commit or log them. Production hides stack traces.
- Mock identity development-only. Do not claim real LINE works until tested.

## Workflow
1. Check git status and relevant code; never assume a planned feature exists. Check docs/PROGRESS.md for state.
2. Short plan for the requested scope only; "plan only" means no code. Extensions only when asked.
3. Vertical slices (DB → API → UI → test); reuse existing code; small patches; no rewrites of working features.
4. Search, then read targeted ranges. Do not dump or regenerate unchanged files.
5. Run PHP lint and relevant tests; report what ran and what did not. Never claim done or deployed unverified.
6. Update README, migrations and `docs/spec/` when behavior or approved decisions change.
7. Ask before destructive DB actions, architecture changes, scope expansion, external/production changes or real credentials. Use demo data.
