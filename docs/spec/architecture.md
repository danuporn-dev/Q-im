## 8. Architecture

```mermaid
flowchart LR
 LINE[LINE OA Rich Menu] --> LIFF[LIFF / LINE MINI App]
 LIFF --> C[Customer Web UI]
 M[Merchant Web UI] --> API[PHP REST API]
 A[Admin Web UI] --> API
 C --> API
 API --> DB[(MySQL)]
 API --> O[Notification Outbox]
 O --> W[Worker / Cron]
 W --> MSG[LINE Messaging API]
 MSG --> LINE
 API --> AUTH[LINE token verification]
```

- API เป็น source of truth สำหรับราคา สิทธิ์ คิว และสถานะ
- Client ใช้ fetch JSON และ polling เฉพาะ active screen (เริ่มต้น 5–10 วินาที ปรับได้); หยุด/ลดการ polling เมื่อหน้าถูกซ่อน และ backoff เมื่อ error
- บันทึก order transition และ notification outbox ใน transaction เดียวกัน; ส่ง LINE หลัง commit ผ่าน worker/cron พร้อม retry แบบมีขอบเขตและ deduplication
- Production ต้องมี HTTPS, LIFF endpoint ที่ถูกต้อง, LINE Login และ Messaging API channels ภายใต้ provider เดียวกันหากต้องการ user ID ที่สอดคล้องกัน; ตรวจเอกสาร LINE ปัจจุบันก่อน implementation
- Push notification ขึ้นกับความสัมพันธ์ผู้ใช้กับ OA, ข้อกำหนด LINE และโควตาข้อความ; อย่ารับประกัน delivery; เก็บ tracking ในเว็บให้ใช้งานได้เสมอ
- หากใช้ LINE webhook ตรวจ X-Line-Signature จาก raw body ด้วย channel secret ก่อนประมวลผล; ป้องกัน event ซ้ำ
- ไม่มี LINE credentials จริงในไฟล์นี้ ต้องตั้งค่าจากบัญชีเจ้าของโปรเจกต์

## 11. Suggested Project Structure

```text
q-im/
├── CLAUDE.md
├── README.md
├── .env.example
├── .gitignore
├── public/                 # document root; only public assets and entrypoints
│   ├── index.php
│   ├── customer/
│   ├── merchant/
│   ├── admin/
│   ├── api/index.php
│   └── assets/{css,js,images}/
├── app/
│   ├── Controllers/
│   ├── Services/           # Auth, Order, Queue, Payment, Notification
│   ├── Repositories/
│   ├── Middleware/
│   └── Support/
├── config/
├── database/{migrations,seeds}/
├── scripts/                # notification worker, maintenance
├── tests/
└── storage/                # private logs/uploads or controlled file storage
```

ปรับตาม repository จริง ไม่สร้างโครงซ้ำหากมีอยู่แล้ว; config/secrets และ private storage ต้องไม่ถูก expose ผ่าน web root

