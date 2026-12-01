## 13. Development Workflow for Claude

1. Read this file, README, git status, existing schema/routes and relevant code before edits.
2. Identify current phase, existing features, missing features and blockers; never assume planned features exist.
3. Make a short implementation plan for the user's requested scope. If user says plan only, do not write code.
4. Implement vertical slices (DB → API → UI → test) instead of generating disconnected screens or placeholder logic.
5. Follow existing conventions; reuse functions/components; make small targeted patches. Do not rewrite working features unnecessarily.
6. Run PHP lint, available tests and relevant manual flow checks. Report what actually ran and what could not run.
7. Update README/setup/migrations when behavior changes; keep this project context consistent with approved decisions.
8. Summarize changed files, behavior, test results, blockers, and next step. Do not claim complete or deployed without verification.

### Token efficiency rules
- Read relevant files only after initial project orientation; use search/grep and targeted ranges rather than repeatedly reading entire repo.
- Avoid dumping entire files in chat; edit files directly where tool access permits.
- Keep output concise, Thai by default; code identifiers and technical terms in English.
- Do not regenerate unchanged files, add unneeded dependencies, duplicate APIs, or create excessive PHP files without clear purpose.
- Prefer simple maintainable solutions over speculative architecture; do not implement extensions until requested.
- Never trade away security, correctness or testing merely to save tokens.
- Ask before destructive database actions, major architecture changes, external production changes or using real credentials. Use demo data in development.

## 14. Implementation Roadmap

| Phase | Deliverable / exit criteria |
|---|---|
| 0 | Inspect repo, confirm requirements, ERD/DFD, wireframes, establish scope |
| 1 | Database migrations, seed data, API foundation, config; clean install succeeds |
| 2 | Auth, sessions, RBAC, shop ownership; unauthorized requests rejected |
| 3 | Shop/menu/options management and discovery; unavailable items correctly handled |
| 4 | Customer mobile UI, cart, checkout; order stored with correct price snapshots |
| 5 | Merchant accept/reject, atomic queue, state machine, tracking/ETA |
| 6 | Prepare/ready/pickup/pay-at-store and history; end-to-end order completes |
| 7 | LINE integration, Rich Menu deep links, notification outbox/retry; test using configured channels |
| 8 | Admin dashboard, basic analytics, audit logs |
| 9 | Security, concurrency, responsive testing, deployment and setup documentation |
| Later | Single-use QR pickup token, online payment, reviews, favorites, promotions, multi-site enhancements |

สามารถเริ่มทดสอบด้วย local mock identity เฉพาะ development ที่แยกอย่างชัดเจนและปิดใน production; LINE integration ต้องทดสอบจริงก่อนประกาศว่า flow ผ่าน LINE ใช้งานได้ครบ

## 17. Open Decisions / Assumptions

The agreed core is LINE entry + food-ordering-style web app + automatic queue + self pickup. The following are proposed defaults, not confirmed business requirements: university food court as initial deployment, one shop per cart, pay-at-store MVP, FIFO by acceptance, pending-only self cancellation, green/white UI, PHP/MySQL stack based on prior project approach, local merchant/admin login, polling, and optional QR pickup. Confirm with the project owner before changing these or expanding scope. Actual repository, hosting, LINE credentials, payment provider, store capacity and operating policies have not been inspected or supplied in this document.

## 18. Definition of Done

A real customer can open Q-im from LINE, identify securely, choose an available menu, submit an order once, receive a unique queue after merchant acceptance, track preparation, see READY, receive eligible LINE notification, pay at store and collect food; authorized merchant closes the order, customer sees history and admin can inspect the record. The flow survives refreshes, retries and concurrent requests without cross-user/shop access or inconsistent state. All required setup, migrations, known limitations and test results are documented.

**Project principle:** สั่งก่อน ไม่ต้องยืนรอ พร้อมรับเมื่ออาหารเสร็จ — build a working food ordering and queue system, not merely a visual prototype.
