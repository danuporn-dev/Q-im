## 9. Suggested Database Schema

ใช้ migrations/schema.sql พร้อม foreign keys, indexes และ unique constraints ที่เหมาะสม; ใช้ DECIMAL(10,2) สำหรับเงิน ไม่ใช้ float; PK เป็น BIGINT หรือชนิดที่สอดคล้องกัน; ไม่เก็บ LINE access token เกินความจำเป็น

| Table | Key fields / relationships |
|---|---|
| users | id, line_user_id UNIQUE nullable, display_name, avatar_url, active, timestamps |
| roles / user_roles | role id/name; user_id, role_id; unique pair |
| merchant_accounts | user_id, password_hash (ถ้าใช้ local login), active |
| food_courts | id, name, location, active |
| shops | id, food_court_id FK, name, description, image_url, accepting_orders, capacity, active |
| shop_members | shop_id, user_id, permissions; unique pair |
| shop_hours | shop_id, day_of_week, open_time, close_time |
| shop_settings | shop_id, avg_prep_minutes, max_active_orders, promptpay_phone (เบอร์มือถือเท่านั้น), promptpay_enabled |
| categories | id, shop_id, name, sort_order |
| menus | id, shop_id, category_id, name, description, image_url, price, prep_minutes, available, active |
| menu_option_groups | id, menu_id, name, min_select, max_select |
| menu_options | id, group_id, name, price_delta, active |
| carts | id, user_id, shop_id, updated_at |
| cart_items | id, cart_id, menu_id, quantity, note |
| cart_item_options | cart_item_id, option_id |
| orders | id, public_order_no UNIQUE, user_id, shop_id, status, total, idempotency_key, created_at, placed_at (ถึงร้าน), pay_by (กำหนดจ่ายออนไลน์, D44), accepted_at, ready_at, completed_at; unique(user_id,idempotency_key) |
| order_items | id, order_id, menu_id, name_snapshot, unit_price, quantity, note |
| order_item_options | order_item_id, option_id, name_snapshot, price_delta_snapshot |
| queues | id, order_id UNIQUE, shop_id, business_date, queue_number, assigned_at; unique(shop_id,business_date,queue_number) |
| queue_counters | shop_id, business_date, last_number; composite PK |
| order_status_logs | id, order_id, from_status, to_status, actor_user_id, reason, created_at |
| payments | id, order_id, method (ที่ร้านรับจริง), requested_method (ที่ลูกค้าเลือก), status, amount, paid_at, confirmed_by |
| notifications | id, order_id, user_id, event_type, dedupe_key UNIQUE, status, attempts, next_attempt_at, sent_at, last_error |
| audit_logs | id, actor_user_id, action, entity_type, entity_id, safe_metadata, created_at |
| pickup_tokens | order_id PK, nonce, token_hash UNIQUE, expires_at, used_at (ตัว token คือ HMAC ด้วยคีย์นอกฐานข้อมูล) |
| shop_pickup_codes | shop_id PK, code UNIQUE |
| payment_intents | order_id FK, active_order_id UNIQUE (intent ที่ใช้อยู่), provider + intent_id UNIQUE, amount (สตางค์), currency, status, attempt, qr_*, succeeded_at, problem, refund_due_at, refunded_at/by, refund_note (D42) |
| gateway_events | event_id PK, type, intent_id, order_id, result, received_at, processed_at — webhook ครั้งเดียวต่อ event |
| images | id CHAR(32) PK (ชื่อสุ่ม), shop_id FK, uploaded_by, width, height, bytes, created_at — รูปที่ร้านอัปโหลด (D41); `menus.art` = ภาพวาดที่ร้านเลือกเมื่อไม่มีรูป |
| favorite_shops / favorite_menus | (user_id, shop_id/menu_id) PK |
| reviews | id, order_id UNIQUE, shop_id, user_id, rating 1–5, comment ≤ 500, hidden_at, hidden_by |
| notification_reads | notification_id PK, read_at (แยกจาก outbox) |
| orders (เพิ่ม) | cooking_started_at, pickup_failures |
| promotions (optional) | Extension |

Relationships: food_court 1:N shops; shops 1:N menus/orders; users 1:N orders; order 1:N items; item 1:N options; order 0:1 queue; order 1:N status logs/notifications; shop N:M merchant users. Payment model ต้องไม่อนุญาตยอดชำระซ้ำสำหรับ pay-at-store

