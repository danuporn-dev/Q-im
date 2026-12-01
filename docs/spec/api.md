## 10. REST API Contract (proposed)

Prefix `/api/v1`; JSON response `{ "data": ... }` หรือ `{ "error": { "code": "...", "message": "..." } }`; HTTP 200/201/400/401/403/404/409/422/429/500 ตามกรณี; pagination สำหรับรายการยาว

| Method | Endpoint | Purpose |
|---|---|---|
| POST | /auth/line | verify LINE credential and establish session |
| POST | /auth/login | merchant/admin authentication |
| POST | /auth/logout | destroy session |
| GET | /me | current identity and authorized roles |
| GET | /shops | discover/search shops, queue summary |
| GET | /shops/{id} | shop detail |
| GET | /shops/{id}/menus | menu and options |
| GET/PUT | /cart | read/update cart (or use item endpoints) |
| POST | /orders | validate checkout, create pending order; idempotency key |
| GET | /orders | own order history |
| GET | /orders/{id} | own order status, queue, ETA |
| GET | /pickup/{key} | own READY orders for the scanned shop |
| POST | /pickup/{key}/orders/{id} | confirm receipt of an own READY and PAID order |
| POST | /orders/{id}/cancel | customer cancellation |
| GET | /merchant/shops/{id}/orders | authorized shop orders |
| GET | /merchant/shops/{id}/pickup-code | reusable pickup code for an authorized shop |
| POST | /merchant/orders/{id}/accept | assign queue atomically |
| POST | /merchant/orders/{id}/reject | reject with reason |
| POST | /merchant/orders/{id}/prepare | start preparing |
| POST | /merchant/orders/{id}/ready | mark ready, enqueue notification |
| POST | /merchant/orders/{id}/cancel | authorized exception cancellation |
| POST | /merchant/orders/{id}/payment | confirm payment idempotently |
| POST | /merchant/orders/{id}/complete | confirm pickup, require payment |
| GET/POST/PATCH | /merchant/shops/{id}/menus | list/create/update menu (item ID route for update) |
| PATCH | /merchant/shops/{id}/settings | update authorized shop settings |
| GET | /merchant/shops/{id}/reports | shop reports |
| GET/POST/PATCH | /admin/shops | admin shop management (item ID route for update) |
| GET/PATCH | /admin/users | admin user/role management (item ID route for update) |
| GET | /admin/reports | aggregate reports |
| POST | /line/webhook | verified LINE events if needed |
| GET | /food-courts | courts with crowd level (`GET /shops?food_court_id=`) |
| GET | /shops/{id}/reviews | anonymous reviews, average |
| GET/PUT/DELETE | /favorites, /favorites/{shops\|menus}/{id} | own favourites |
| POST | /orders/{id}/review | review of an own COMPLETED order |
| GET/POST | /notifications, /notifications/count, /notifications/{id}/read, /notifications/read-all | own website notifications |
| GET | /merchant/shops/{id}/notifications, /merchant/shops/{id}/reviews | shop bell; reviews read only |
| GET/PATCH | /admin/reviews, /admin/reviews/{id} | list; hide/unhide with a reason |
| POST | /merchant/orders/{id}/complete | body: pickup_qr (token or full order number) or override_reason; payment_received + method when unpaid |
| POST | /orders/{id}/online-payment, /orders/{id}/online-payment/check | QR PromptPay ออนไลน์ (AWAITING_PAYMENT + UNPAID, สร้างให้ตอน checkout แล้ว); ตรวจกับ Stripe (D42, D44) |
| POST | /orders/{id}/payment-method | เปลี่ยนเป็นจ่ายที่ร้าน (AWAITING_PAYMENT ก่อนกำหนด) หลัง Stripe ยกเลิก intent สำเร็จ แล้วเข้าร้านเป็น PENDING |
| POST | /api/webhooks/stripe | Stripe webhook (ลายเซ็น Stripe-Signature ไม่มี session/CSRF) |
| GET/POST | /merchant/shops/{id}/refunds, /merchant/shops/{id}/refunds/{id}/done, /admin/refunds, /admin/refunds/{id}/done | รอคืนเงินและทำเครื่องหมายคืนแล้ว |
| POST | /merchant/shops/{id}/images | upload a menu/shop picture (shop members; checked from content, redrawn by GD, D41) |
| GET | /images/{key}, /images/{key}/thumb | redrawn JPEG (1200 px / 480 px) |

Endpoints are design targets, not proof of existing implementation. Keep API naming consistent with repository if existing routes are already established.

