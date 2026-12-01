## 7. UI/UX Specification

### Design system
Mobile-first, modern food ordering, Thai-first, สีหลักเขียว/ขาว/เทาเข้ม (ข้อเสนอ เอกลักษณ์แบรนด์ยังปรับได้), รูปอาหารเด่น, spacing สม่ำเสมอ, touch targets ประมาณ 44px ขึ้นไป, อ่านง่าย, responsive, loading/empty/error states, accessibility, ไม่สื่อสถานะด้วยสีอย่างเดียว

### Customer screens
| Screen | Content / actions |
|---|---|
| LINE Rich Menu | สั่งอาหาร, ออเดอร์ของฉัน, วิธีใช้งาน, ติดต่อ |
| Home | โลโก้ Q-im, search, banner, หมวดหมู่, ร้านแนะนำ, คิว/ETA, open status |
| Search | ค้นหาร้านและเมนู, filters |
| Shop detail | ข้อมูลร้าน, menu categories, คิว, ETA, เปิด/ปิด |
| Food detail | รูป, รายละเอียด, ราคา, options, quantity, note, add to cart |
| Cart | รายการ, จำนวน, ตัวเลือก, ยอดรวม, ลบ/แก้ไข |
| Checkout | สรุปออเดอร์, self pickup, ชำระที่ร้าน, confirm |
| Order success / tracking | เลขออเดอร์, queue number หลังยืนยัน, status timeline, ETA, cancel ตามสิทธิ์ |
| Pickup | ปุ่มสแกน QR รับอาหารของร้านเมื่อ READY + เลขออเดอร์เต็ม หน้า QR ของร้านแสดงออเดอร์พร้อมรับและปุ่มยืนยันหลังชำระเงิน |
| Order history | active / completed / cancelled orders, details |
| Profile | ข้อมูลที่อนุญาตจาก LINE, รายการโปรด, การแจ้งเตือน, นโยบายความเป็นส่วนตัว/คำถาม/เกี่ยวกับ |
| Favorites / reviews / notifications | รายการโปรดของฉัน, รีวิวร้าน (ไม่ระบุชื่อ), ให้คะแนนหลังรับอาหาร, รายการแจ้งเตือนและจำนวนยังไม่อ่าน |

Bottom navigation: หน้าหลัก / ค้นหา / ออเดอร์ / โปรไฟล์; cart badge และ sticky checkout CTA เมื่อเหมาะสม

ขนาดและความนิ่งของหน้าจอ (D49): พื้นที่แตะ ≥ 44 px ห่างกัน ≥ 8 px, input ≥ 16 px, ข้อความ ≥ 13 px, QR ≥ 240 px, ไม่มีแถบเลื่อนแนวนอนที่ 320–1440 px, layout shift ≤ 0.05 และกล่องที่โพลล์เปลี่ยนคงขนาด; บอร์ดร้าน 3 คอลัมน์ตั้งแต่ 768 px ต่ำกว่านั้นเป็นแท็บ; ตะกร้าสองคอลัมน์ตั้งแต่ 1024 px

### Merchant screens
Dashboard / Kanban 3 คอลัมน์ (ใหม่, กำลังทำ, พร้อมรับ; ที่เสร็จแล้วอยู่ในหน้าประวัติ), order detail, menu & options CRUD, shop settings, ปุ่มเปิด QR รับอาหารของร้าน ยืนยันรับเงิน และส่งมอบด้วยตนเอง, reports. รองรับจอ tablet/desktop และ mobile. ปุ่ม transition ต้องทำงานจริง ไม่ใช่ UI mock เท่านั้น

### Admin screens
Overview, food courts, shops, merchant accounts and membership, users/roles, orders monitor, reports, audit logs, settings. Responsive sidebar และตารางพร้อม search/filter/pagination

