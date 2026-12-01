## 12. Security & Reliability

- Verify LINE ID token/access token ตาม official LINE docs: issuer, audience/channel, expiry และ nonce เมื่อ flow ต้องใช้; map identity จากผลที่ server ตรวจแล้ว
- Session cookies Secure, HttpOnly, SameSite ตาม flow; regenerate session ID หลัง login; CSRF protection สำหรับ cookie-authenticated mutations
- PDO prepared statements, server-side validation, output escaping, จำกัด upload type/size และตรวจ MIME จริง; ไม่อนุญาต executable uploads
- Authorization/IDOR protection ทุก resource; merchant A ห้ามเข้าถึง merchant B; customer ห้ามดู order คนอื่น
- Server calculates all monetary totals; validate options belong to menu and quantities; never trust frontend price, status, role, queue number
- DB transactions สำหรับ checkout/accept/payment/completion; atomic conditional transitions; unique constraints; idempotency และ concurrency tests
- Password hashing ด้วย password_hash/password_verify สำหรับ local credentials; rate-limit auth และ checkout; ไม่เก็บ plaintext password
- Store secrets in environment variables or private server config: DB_HOST, DB_NAME, DB_USER, DB_PASSWORD, APP_URL, APP_ENV, LIFF_ID, LINE_LOGIN_CHANNEL_ID, LINE_CHANNEL_SECRET, LINE_CHANNEL_ACCESS_TOKEN; แยก secret ของ Login/Messaging channel หากจำเป็น; ห้าม commit .env
- ห้าม log access tokens, passwords, full payment credentials; เก็บข้อมูลส่วนบุคคลเท่าที่จำเป็น พร้อม privacy notice และนโยบาย retention
- Production errors ไม่แสดง stack trace ให้ลูกค้า; server logs แบบ sanitized; backup และ migration plan ก่อน deploy
- ไม่ถือ QR หรือภาพสลิปว่าเป็นหลักฐานชำระสำเร็จโดยอัตโนมัติ; payment gateway/webhook verification เป็นงานแยกในอนาคต

## 16. LINE Setup Checklist (not yet verified/configured)

- Create/configure LINE Official Account and LINE Developers provider.
- Configure LINE Login / LIFF or LINE MINI App according to current eligibility and official setup instructions.
- Enable Messaging API for OA; obtain credentials securely and configure server-side.
- Register HTTPS endpoint and authorized redirect URLs; set Rich Menu URI action to the correct LIFF/mini app URL.
- Confirm user identity linkage across channels, friendship/notification eligibility, message quota, privacy and terms.
- Test on actual LINE mobile client and external browser; verify fallback when blocked or push fails.
- Official docs: https://developers.line.biz/en/docs/liff/ ; https://developers.line.biz/en/docs/messaging-api/ ; https://developers.line.biz/en/docs/line-mini-app/

