## 6. State Machine & Business Rules

### Order status (single source of truth)

```text
AWAITING_PAYMENT -> PENDING (online PromptPay paid, or switched to paying at the shop; D44)
AWAITING_PAYMENT -> CANCELLED (system: not paid by pay_by; D44)
PENDING -> ACCEPTED -> PREPARING -> READY -> COMPLETED
PENDING -> REJECTED (merchant)
PENDING -> CANCELLED (customer or authorized merchant)
ACCEPTED -> CANCELLED (merchant, reason required; orders accepted before D31 only)
PREPARING -> CANCELLED (merchant, reason required; the normal cancellation after acceptance since D31)
READY -> CANCELLED (merchant no-show only: UNPAID, minimum wait passed, reason required)
```

- AWAITING_PAYMENT (D44) มีเฉพาะจ่ายออนไลน์ในโหมด gateway: ร้านมองไม่เห็น (shop queries ใช้ `placed_at IS NOT NULL`), ไม่แจ้งเตือน, ไม่นับ Crowd Level; ลูกค้ายกเลิกเองไม่ได้ (เปลี่ยนเป็นจ่ายที่ร้านหรือรอหมดเวลา); ร้านปฏิเสธ/ยกเลิกหลังจ่ายออนไลน์ = REFUND_DUE
- COMPLETED, CANCELLED, REJECTED เป็น terminal states; READY ที่ไม่ได้รับนานให้แจ้งร้านตรวจสอบ ไม่ auto-cancel หรือทิ้งอาหารโดยไม่มีนโยบายที่ได้รับอนุมัติ
- No-show (อนุมัติแล้ว): สมาชิกร้านยกเลิก READY เองได้เมื่อ payment ยัง UNPAID, พร้อมรับครบเวลาขั้นต่ำเท่าตัวเตือน READY (`READY_ALERT_MINUTES` ค่าเริ่มต้น 20) และใส่เหตุผล; ตรวจแบบ atomic, บันทึก order_status_logs และ audit_logs; PAID แล้วห้ามยกเลิก; ระบบไม่ยกเลิกให้เอง
- ห้ามย้อนสถานะโดยไม่มี workflow ที่อนุมัติ; ทุก transition ตรวจสิทธิ์และ current state ที่ backend พร้อมบันทึก actor, timestamp, reason
- ACCEPTED = รับแล้ว/ออกคิว (ตั้งแต่ D31 ผ่านไป PREPARING ทันทีใน transaction เดียว ยัง log ไว้); PREPARING = รับแล้ว อยู่ในครัวหรือรอช่องทำอาหาร (ช่อง = capacity, ได้ช่องตาม FIFO และบันทึกเวลาใน `cooking_started_at` ตาม D32); READY = พร้อมรับ; COMPLETED = รับแล้ว
- Queue status เป็นผลจาก order status; ไม่ให้สองแหล่งข้อมูลเปลี่ยนแยกกันจนขัดแย้ง
- Payment status แยกจาก order: UNPAID / PAID / REFUNDED (ยังไม่ใช้ เพราะ refund อยู่นอกขอบเขต); วิธีที่ลูกค้าเลือกตอนสั่ง (`requested_method`) และวิธีที่ร้านยืนยันว่าได้รับ (`method`): PAY_AT_STORE หรือ PROMPTPAY; ยืนยันชำระได้เฉพาะ READY และร้านต้องกดยืนยันเองเสมอ ครั้งเดียวต่อออเดอร์; ออเดอร์ COMPLETED ต้อง PAID
- QR รับอาหารใช้รหัสสุ่มประจำร้าน ลูกค้ายืนยันได้เมื่อออเดอร์เป็น READY และ PAID และต้องเป็นเจ้าของออเดอร์ของร้านที่สแกน การยืนยันซ้ำไม่มีผลเพิ่ม ร้านใช้เลขออเดอร์เต็มหรือเหตุผลที่บันทึกใน audit เป็นทางสำรอง
- ร้านที่ปิดรับออเดอร์หรือเมนูหมดต้องไม่รับ checkout ใหม่ แต่ยังจัดการออเดอร์เดิมได้
- ไม่ลบออเดอร์/เมนูที่เกี่ยวข้องกับประวัติแบบ hard delete; ใช้ active flag และ snapshot ชื่อ/ราคาใน order items
- เวลาอ้างอิง Asia/Bangkok; เก็บ timestamps อย่างสม่ำเสมอ (แนะนำ UTC และแปลงตอนแสดง/กำหนด business date)

### Queue Engine
- FIFO ตามเวลาที่ร้านยืนยันออเดอร์ใน MVP; คิวแยกตามร้านและ business date; การทำพร้อมกันอาจทำให้อาหารพร้อมไม่เรียงเลขคิว
- ใช้ unique(shop_id, business_date, queue_number) และ counter row ที่ lock ด้วย transaction / SELECT ... FOR UPDATE; ห้ามใช้ MAX()+1 โดยไม่มี concurrency protection
- หนึ่ง order มีคิวเดียว; เลขแสดงผล Q-001 พร้อมชื่อร้าน/วันที่; order ID เป็น identifier แยกต่างหาก
- จำนวนคิวก่อนหน้า: นับออเดอร์ที่ยังรอหรือกำลังทำและมีลำดับก่อนหน้าในร้านเดียวกัน ไม่ใช่เอาเลขคิวมาลบกัน
- ETA เบื้องต้น = งานที่ยังค้างโดยประมาณ / capacity ที่ร้านตั้งค่า + เวลาทำออเดอร์ของลูกค้า; พิจารณาจำนวนเมนูและเวลาทำเฉลี่ยจริงเมื่อมีข้อมูล; นับถอยหลังและวัดเวลาทำจริงจากเวลาที่ได้ช่องทำอาหาร ไม่รวมเวลารอช่อง (D32)
- ETA เป็นค่าประมาณไม่ใช่คำรับประกัน; ไม่แสดงค่าติดลบ; READY แสดงพร้อมรับแทนเวลารอ; ไม่มีข้อมูลให้แสดงว่ายังประเมินไม่ได้
- จำกัดการรับออเดอร์ตาม capacity ที่ร้านกำหนด; ไม่กำหนดเวลาหมดอายุหรือจำนวน active orders แบบตายตัวโดยไม่แจ้งผู้ใช้

