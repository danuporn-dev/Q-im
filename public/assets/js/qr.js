import { vendor } from './core.js';

export async function qrData(value, size = 232) {
  const generate = await vendor('qrcode.js', 'qrcode');
  const qr = generate(0, 'M');
  qr.addData(value);
  qr.make();
  const cell = Math.max(2, Math.floor(size / (qr.getModuleCount() + 8)));
  return qr.createDataURL(cell, cell * 4);
}

/** One reader for camera frames and photos: BarcodeDetector where the browser has it, jsQR otherwise. */
let reader = null;
function qrReader() {
  reader ??= (async () => {
    if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('qr_code')) {
      const detector = new BarcodeDetector({ formats: ['qr_code'] });
      return async (source) => (await detector.detect(source))[0]?.rawValue || null;
    }
    const jsQR = await vendor('jsQR.min.js', 'jsQR');
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    return async (source) => {
      const w = source.videoWidth || source.width;
      const ht = source.videoHeight || source.height;
      if (!w || !ht) return null;
      const scale = Math.min(1, 800 / Math.max(w, ht));
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(ht * scale);
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      return jsQR(data, width, height)?.data || null;
    };
  })().catch((e) => { reader = null; throw e; });
  return reader;
}

export async function readPhoto(file) {
  const read = await qrReader();
  const bitmap = await createImageBitmap(file);
  try { return await read(bitmap); } finally { bitmap.close(); }
}

/** Starts the back camera and calls found(text) for each QR seen; resolves with stop(). */
export async function camera(video, found) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('เบราว์เซอร์นี้เปิดกล้องไม่ได้ (กล้องต้องใช้ HTTPS) ใช้กล้องมือถือหรือเลือกรูป QR แทน');
  const read = await qrReader();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
  } catch (e) {
    throw new Error('เปิดกล้องไม่ได้ ตรวจสิทธิ์กล้อง หรือใช้กล้องมือถือหรือเลือกรูป QR แทน');
  }
  let stopped = false;
  const stop = () => { stopped = true; stream.getTracks().forEach((t) => t.stop()); };
  if (!video.isConnected) {
    stop();
    return stop;
  }
  video.srcObject = stream;
  await video.play().catch(() => {});
  const tick = async () => {
    if (!video.isConnected) stop(); // the dialog closed, perhaps while the camera was starting
    if (stopped) return;
    try {
      const text = video.readyState >= 2 ? await read(video) : null;
      if (text && !stopped) await found(text);
    } catch (e) { /* a frame that cannot be read is skipped */ }
    if (!stopped) setTimeout(tick, 250);
  };
  tick();
  return stop;
}
