## 15. Acceptance Tests

| ID | Scenario | Expected |
|---|---|---|
| T01 | Open Rich Menu with valid LINE identity | Login and correct own account |
| T02 | Invalid/expired LINE token | Reject; no user session created |
| T03 | Search/select food and options | Correct availability and UI |
| T04 | Cart mixed shops | Explicit confirmation before replacing cart |
| T05 | Price tampering or changed price | Backend computes correct total; reconfirm changed quote |
| T06 | Double checkout/retry same key | One order only |
| T07 | Concurrent accept requests | Unique sequential queue numbers, one queue per order |
| T08 | Shop closed/menu unavailable | New checkout rejected with useful message |
| T09 | Merchant accepts order | ACCEPTED, queue assigned, log and notification event saved |
| T10 | Reject/cancel pending | Terminal status, no active queue, reason where required |
| T11 | PREPARING → READY | Tracking updates; one ready notification event |
| T12 | Notification failure | READY remains valid; retry tracked; customer can view web |
| T13 | Invalid transition or repeated action | Conflict or safe idempotent response; no duplicate side effects |
| T14 | Merchant tries another shop's order | 403/404 without data leak |
| T15 | Customer tries another user's order | 403/404 without data leak |
| T16 | Complete before paid | Reject until payment confirmed |
| T17 | Paid + correct pickup | COMPLETED, history and reports correct |
| T18 | Refresh/reopen LIFF during active order | Persistent state restored |
| T19 | Business date rollover with old active orders | New counter separate; old order still manageable |
| T20 | Mobile/tablet/desktop, slow network | Responsive UI, clear loading/error/retry states |
| T21 | SQL injection/XSS/CSRF attempts | Safely rejected or escaped |
| T22 | QR pickup replay | Used/expired/foreign/cancelled token rejected; parallel scans complete once |
| T23 | Food courts and crowd level | Only visible courts; level from PREPARING vs limit; text, not colour alone |
| T24 | Favourites and reviews | Own only; one review per own COMPLETED order; anonymous; shop read only; admin hide audited |
| T25 | Website notifications and shop bell | Own only; independent of LINE; outbox untouched; bell per shop |
| T26 | Shop statistics | Figures match their definitions (D37); shop only |
| T27 | PromptPay confirmed by the shop | Mobile number only; QR only when READY with server amount; payment recorded once |
| T28 | Picture upload | JPEG/PNG/WebP redrawn as new JPEG + thumbnail with a random name; judged by content, not name or type |
| T29–T32 | Fake type or extension, too large/small, SVG, polyglot | Refused with a reason; nothing stored |
| T33–T34 | Another shop, customer, no CSRF, over the rate limit | 404/401/403/429; another shop's upload cannot be used |
| T35 | EXIF and comments | Removed; photo turned upright |
| T36 | Replaced, removed, unsaved pictures | Files and row deleted when no menu or shop uses them; pending uploads limited |
| T37 | Old orders after a menu changes | Still load; retired menu shows the drawn picture |
| T38 | Drawn picture choice | Shop chooses or the name decides; customers do not see the choice field |
| T41 | Webhook signature | Valid accepted; wrong secret, changed payload, old or missing timestamp 400; repeats once |
| T42–T43 | Online checkout and QR | Gateway mode only, ≥ 10 THB; QR only after acceptance; one PaymentIntent reused, server amount |
| T44–T47 | Succeeded webhook | PAID once by the gateway; mismatched amount/order/currency not PAID; late money refund due; concurrent deliveries PAID once |
| T48–T50 | Ownership, state, switching, checking | Owner only, CSRF, right state; switch only after the gateway cancelled; check reads Stripe; rate limited |
| T51–T52, T54 | Keys, manual mode, refunds | Only sk_test_; no key in responses or logs; manual unchanged; refunds listed per shop/admin and marked once |
| T53, T55 | Browser | Customer gets the QR at once, pays online, switches, or times out; shop hands over without a money step and marks refunds |
| T58–T60 | Pay at checkout (D44) | AWAITING_PAYMENT unseen by shop/bell/crowd/reports; deadline cancels, late money refund due; switching while the webhook arrives never pays twice |
| T39–T40 | Browser | Shop uploads/replaces/removes; every page shows a picture or drawing with alt text, no broken image |
| T61 | JPEG with data after it, HEIC | Motion Photo accepted, cut and redrawn; PHP or archive in it refused; HEIC/HEIF refused asking for JPEG, PNG or WebP (D45) |
| T62 | Drawn pictures on peach and white | Frame of img.art and the dish outline in every drawing reach 3:1 against their surroundings (computed from app.css and the SVGs) |

