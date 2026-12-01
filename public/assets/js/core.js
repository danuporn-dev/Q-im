// Shared browser helpers. Text is always inserted with textContent, never as HTML.

const API = new URL('../../api/v1', import.meta.url).href;

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details || {};
  }
}

let csrf = '';
export const setCsrf = (token) => { csrf = token || ''; };

/** Returns {data, meta}; throws ApiError. Network failures have status 0. */
export async function api(method, path, body) {
  const headers = { Accept: 'application/json' };
  const init = { method, headers, credentials: 'same-origin', cache: 'no-store' };
  if (method !== 'GET') {
    headers['X-CSRF-Token'] = csrf;
    if (body instanceof FormData) {
      init.body = body;
    } else {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body ?? {});
    }
  }
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 20000);
  init.signal = abort.signal;
  let response;
  let json;
  try {
    response = await fetch(API + path, init);
    json = await response.json();
  } catch (e) {
    throw new ApiError(response && response.status >= 500 ? response.status : 0, 'NETWORK', 'เชื่อมต่อไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่');
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) {
    const err = json.error || {};
    throw new ApiError(response.status, err.code || 'ERROR', err.message || 'เกิดข้อผิดพลาด', err.details);
  }
  return json;
}
export const get = async (path) => (await api('GET', path)).data;
export const post = async (path, body) => (await api('POST', path, body)).data;
export const put = async (path, body) => (await api('PUT', path, body)).data;
export const patch = async (path, body) => (await api('PATCH', path, body)).data;

/** h('div.card', {onclick}, children...) */
export function h(spec, props, ...children) {
  if (props instanceof Node || typeof props !== 'object' || props === null || Array.isArray(props)) {
    if (props !== null && props !== undefined) children.unshift(props);
    props = {};
  }
  const [tag, ...classes] = spec.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (['value', 'checked', 'disabled', 'selected'].includes(key)) el[key] = value;
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false).map((c) => (c instanceof Node ? c : String(c))));
  return el;
}

export const $ = (selector, root = document) => root.querySelector(selector);
export const baht = (value) => '฿' + Number(value).toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const zone = { timeZone: 'Asia/Bangkok' };
export const time = (iso) => (iso ? new Date(iso).toLocaleTimeString('th-TH', { ...zone, hour: '2-digit', minute: '2-digit' }) : '');
export const dateTime = (iso) => (iso ? new Date(iso).toLocaleString('th-TH', { ...zone, day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');
export const today = () => new Intl.DateTimeFormat('en-CA', zone).format(new Date());
export const eta = (minutes) => (minutes === null || minutes === undefined ? 'ยังประเมินเวลาไม่ได้' : `ประมาณ ${minutes} นาที`);
export const METHOD = { PAY_AT_STORE: 'ชำระที่ร้าน (เงินสด)', PROMPTPAY: 'PromptPay', STRIPE_PROMPTPAY: 'PromptPay ออนไลน์' };
export const queueNo = (n) => 'Q-' + String(n).padStart(3, '0');

export const STATUS = {
  AWAITING_PAYMENT: ['รอชำระเงิน', 'wait'],
  PENDING: ['รอร้านยืนยัน', 'wait'],
  ACCEPTED: ['รอทำอาหาร', 'info'],
  PREPARING: ['กำลังทำ', 'info'],
  READY: ['พร้อมรับ', 'ready'],
  COMPLETED: ['รับแล้ว', 'done'],
  REJECTED: ['ร้านปฏิเสธ', 'bad'],
  CANCELLED: ['ยกเลิกแล้ว', 'bad'],
};
// A dot in the colour of the kind before the words, instead of a symbol character (D47).
export const badge = (status) => h('span.badge.' + (STATUS[status]?.[1] || 'done'), {}, h('span.dot', { 'aria-hidden': 'true' }), STATUS[status]?.[0] || status);

const ART = new URL('../images/art/', import.meta.url).href;
const ART_KINDS = ['rice', 'noodle', 'fried', 'drink', 'dessert', 'other', 'shop'];
/** Classes shown large: the full picture; the others get the 480 px thumbnail. */
const LARGE = /^(cover|hero|preview)\b/;
/**
 * Addresses that failed, or showed nothing for SLOW ms after first coming into view: the drawn picture is used
 * instead from then on. Counted per address, not per element: a page that redraws while polling replaces its
 * images, and a lazy image taken out of the page never finishes, so a slow address would otherwise stay empty.
 */
const unreachable = new Set();
const loaded = new Set();
const firstSeen = new Map();
const SLOW = 8000;
const inView = typeof IntersectionObserver === 'function' ? new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    if (isIntersecting) {
      inView.unobserve(target);
      target.dispatchEvent(new Event('qim:visible'));
    }
  }
}) : null;

/**
 * The picture of a menu or a shop, with its name as alt text. Without a picture, or when it cannot load, the drawn
 * picture of its kind (art: FoodArt::KINDS or 'shop') stands in, so there is never an empty box or a broken image.
 * Without a kind (a person's avatar) the first letter does. The size is set by the CSS of cls before anything loads.
 */
export function picture(url, name, cls = 'pic', art) {
  const label = name || '';
  const letter = () => h('div.' + cls + '.tile', { 'aria-hidden': 'true', style: `--hue:${[...label].reduce((a, c) => (a * 31 + c.codePointAt(0)) % 360, 7)}` }, [...(label || '?').replace(/^[เแโใไ]/, '')][0] || '?');
  const drawn = () => {
    if (!art) return letter();
    const img = h('img.' + cls + '.art', { src: `${ART}${ART_KINDS.includes(art) ? art : 'other'}.svg`, alt: label, width: 400, height: 300, loading: 'lazy', decoding: 'async' });
    img.addEventListener('error', () => img.replaceWith(letter()), { once: true });
    return img;
  };
  if (!url || unreachable.has(url)) return drawn();
  const large = LARGE.test(cls);
  const src = url.startsWith('image:') ? `${API}/images/${url.slice(6)}${large ? '' : '/thumb'}` : url;
  const img = h('img.' + cls, { src, alt: label, width: large ? 1200 : 480, height: large ? 900 : 360, loading: 'lazy', decoding: 'async' });
  const giveUp = () => {
    unreachable.add(url);
    if (img.isConnected) img.replaceWith(drawn());
  };
  img.addEventListener('error', giveUp, { once: true });
  img.addEventListener('load', () => loaded.add(url), { once: true });
  img.addEventListener('qim:visible', () => {
    if (loaded.has(url)) return;
    if (!firstSeen.has(url)) firstSeen.set(url, Date.now());
    setTimeout(() => { if (!loaded.has(url) && !(img.complete && img.naturalWidth)) giveUp(); }, Math.max(0, SLOW - (Date.now() - firstSeen.get(url))));
  }, { once: true });
  inView?.observe(img);
  return img;
}

export function toast(message, kind = '') {
  let box = $('#toasts');
  if (!box) {
    box = h('div', { id: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(box);
  }
  const item = h('div.toast' + (kind ? '.' + kind : ''), {}, message);
  box.append(item);
  setTimeout(() => item.remove(), 4500);
}

/** Modal dialog. build(close) returns the content; resolves with the value given to close(). */
export function dialog(title, build) {
  return new Promise((resolve) => {
    const el = h('dialog', { 'aria-label': title });
    let result;
    const close = (value) => { result = value; el.close(); };
    el.append(h('div.dialog-head', {}, h('h2', {}, title), h('button.icon.x', { type: 'button', 'aria-label': 'ปิด', onclick: () => close() })), h('div.dialog-body', {}, build(close)));
    el.addEventListener('close', () => { el.remove(); resolve(result); });
    document.body.append(el);
    el.showModal();
  });
}

export const confirmBox = (title, text, yes = 'ยืนยัน', danger = false) => dialog(title, (close) => [
  h('p', {}, text),
  h('div.row.end', {}, h('button.btn.ghost', { type: 'button', onclick: () => close(false) }, 'ไม่ใช่'), h('button.btn' + (danger ? '.danger' : ''), { type: 'button', onclick: () => close(true) }, yes)),
]);

export const askReason = (title, label, yes, presets = []) => dialog(title, (close) => {
  const input = h('textarea', { id: 'reason', maxlength: 500, rows: 3, required: true });
  return h('form', { onsubmit: (e) => { e.preventDefault(); if (input.value.trim()) close(input.value.trim()); } },
    presets.length ? h('div.chips', {}, presets.map((p) => h('button.chip', { type: 'button', onclick: () => { input.value = p; } }, p))) : null,
    h('label', { for: 'reason' }, label), input,
    h('div.row.end', {}, h('button.btn', { type: 'submit' }, yes)));
});

/** Runs an action while its button is disabled, and shows errors as a toast. */
export async function busy(button, action) {
  if (button?.disabled) return undefined;
  if (button) { button.disabled = true; button.setAttribute('aria-busy', 'true'); }
  try {
    return await action();
  } catch (e) {
    toast(e.message || 'เกิดข้อผิดพลาด', 'bad');
    if (!(e instanceof ApiError)) console.error(e);
    return undefined;
  } finally {
    if (button) { button.disabled = false; button.removeAttribute('aria-busy'); }
  }
}

/**
 * One line-icon set drawn for Q-im (24 px grid, 1.75 stroke, round ends), used everywhere instead of emoji and
 * symbol characters (D47), on the customer and shop pages. The food kinds match FoodArt::KINDS.
 */
export const ICONS = {
  home: 'M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z',
  search: 'M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15 15l5 5',
  orders: 'M6.5 3.5h11v17l-2.75-1.75L12 20.5l-2.75-1.75L6.5 20.5zM9.5 8h5M9.5 11.5h5M9.5 15h3',
  profile: 'M12 4a3.75 3.75 0 1 0 0 7.5A3.75 3.75 0 0 0 12 4zM5 20c.5-3.6 3.3-5.5 7-5.5s6.5 1.9 7 5.5',
  bag: 'M5.5 8.5h13l-1 11a1 1 0 0 1-1 .9h-9a1 1 0 0 1-1-.9zM9 8.5V7a3 3 0 0 1 6 0v1.5',
  bell: 'M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5h-14zM10 20.5a2 2 0 0 0 4 0',
  clock: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2',
  star: 'M12 3.8l2.5 5.1 5.6.8-4.05 3.95.95 5.6L12 16.6l-5 2.65.95-5.6L3.9 9.7l5.6-.8z',
  heart: 'M12 19.5s-7.5-4.4-7.5-10A4.25 4.25 0 0 1 12 7a4.25 4.25 0 0 1 7.5 2.5c0 5.6-7.5 10-7.5 10z',
  back: 'M14.5 5.5 8 12l6.5 6.5',
  plus: 'M12 5.5v13M5.5 12h13',
  minus: 'M5.5 12h13',
  check: 'M5.5 12.5l4 4 9-9',
  pin: 'M12 20.5s-6.5-5.6-6.5-10.5a6.5 6.5 0 0 1 13 0c0 4.9-6.5 10.5-6.5 10.5zM12 7.75a2.25 2.25 0 1 0 0 4.5 2.25 2.25 0 0 0 0-4.5z',
  info: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 11v5M12 7.75v.5',
  logout: 'M14 4.5h4a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-4M10 8l-4 4 4 4M6 12h9',
  all: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z',
  rice: 'M3.5 11.5h17a8.5 8.5 0 0 1-17 0zM6.5 11.5c.5-2.5 2.8-4 5.5-4s5 1.5 5.5 4M9 20h6',
  noodle: 'M3.5 12h17a8.5 8.5 0 0 1-17 0zM7.5 12c0-2 1.5-2 1.5-4M11 12c0-2 1.5-2 1.5-4M14.5 3.5l5 6M17.5 3l3 4',
  fried: 'M14.5 3.5a6 6 0 0 1 0 12c-1 0-1.9-.2-2.7-.6L8 18.7a2 2 0 1 1-2.7-2.7l3.8-3.8a6 6 0 0 1 5.4-8.7z',
  drink: 'M6.5 8h11l-1.4 11.6a1 1 0 0 1-1 .9H8.9a1 1 0 0 1-1-.9zM5.5 8h13M12.5 8l2-4.5h3',
  dessert: 'M7.5 10a4.5 4.5 0 0 1 9 0zM7.5 10 12 20.5 16.5 10',
  sound: 'M4.5 9.5h3l4.5-4v13l-4.5-4h-3zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11',
  mute: 'M4.5 9.5h3l4.5-4v13l-4.5-4h-3zM16 9.5l5 5M21 9.5l-5 5',
  other: 'M12 4.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
};
export function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'i');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}
/** Rating as five stars drawn with the icon set; the number is in the label. */
export const stars = (n) => h('span.stars', { role: 'img', 'aria-label': `${n} จาก 5 ดาว` }, [1, 2, 3, 4, 5].map((k) => h('span' + (k <= n ? '.on' : ''), {}, icon('star'))));

export const loading = () => h('div.state', { role: 'status' }, h('div.spinner', { 'aria-hidden': 'true' }), 'กำลังโหลด…');
export const empty = (text, ...extra) => h('div.state', {}, h('p.state-title', {}, text), extra);
export const failed = (e, retry) => h('div.state', { role: 'alert' }, h('p.state-title', {}, 'โหลดไม่สำเร็จ'), h('p.muted', {}, e.message), h('button.btn.ghost', { type: 'button', onclick: retry }, 'ลองใหม่'));

// POLL_SECONDS of the server; null keeps the interval of each page.
let pollEvery = null;
export const setPoll = (seconds) => { pollEvery = seconds ? seconds * 1000 : null; };

/** The returned function tells whether a value differs from the last one, so unchanged data is not drawn again. */
export function changes() {
  let last;
  return (value) => {
    const now = JSON.stringify(value);
    const changed = now !== last;
    last = now;
    return changed;
  };
}

/** Polls while the page is visible; backs off on errors. Returns stop(). */
export function poll(task, interval = 7000) {
  const every = pollEvery ?? interval;
  let stopped = false;
  let delay = every;
  let timer = 0;
  let running = false;
  const run = async () => {
    clearTimeout(timer);
    if (stopped || document.hidden || running) return;
    running = true;
    try {
      await task();
      delay = every;
    } catch (e) {
      delay = Math.min(delay * 2, 60000);
    }
    running = false;
    if (!stopped) timer = setTimeout(run, delay);
  };
  const wake = () => { if (!document.hidden) run(); };
  document.addEventListener('visibilitychange', wake);
  timer = setTimeout(run, every);
  return () => { stopped = true; clearTimeout(timer); document.removeEventListener('visibilitychange', wake); };
}

/** Loads a classic script from assets/js/vendor once; resolves with the global it defines. */
const scripts = {};
export function vendor(file, global) {
  scripts[file] ??= new Promise((resolve, reject) => {
    const el = h('script', { src: new URL('./vendor/' + file, import.meta.url).href });
    el.addEventListener('load', () => resolve(window[global]));
    el.addEventListener('error', () => { delete scripts[file]; el.remove(); reject(new Error('โหลดไม่สำเร็จ ลองใหม่อีกครั้ง')); });
    document.head.append(el);
  });
  return scripts[file];
}

/** Smaller figures of a report, as label and value pairs. */
export const figures = (pairs) => h('dl.figures', {}, pairs.map(([label, value]) => h('div', {}, h('dt', {}, label), h('dd', {}, value))));
/** One headline number with the others smaller under it (D49), instead of a row of equal cards. */
export const summary = (label, value, pairs) => h('section.card.summary', {}, h('p.headline', {}, h('span', {}, label), h('b', {}, value)), figures(pairs));

export const field = (label, input, hint) => h('label.field', {}, h('span', {}, label), input, hint ? h('small', {}, hint) : null);

/** Login form shared by the merchant and admin pages. */
export function loginForm(realm, title, done) {
  const login = h('input', { name: 'login', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', required: true, maxlength: 100 });
  const password = h('input', { name: 'password', type: 'password', autocomplete: 'current-password', required: true, maxlength: 200 });
  const button = h('button.btn.block', { type: 'submit' }, 'เข้าสู่ระบบ');
  return h('main.login', {}, h('form.card', {
    onsubmit: (e) => {
      e.preventDefault();
      busy(button, async () => {
        const r = await post('/auth/login', { realm, login: login.value, password: password.value });
        setCsrf(r.csrf);
        done();
      });
    },
  }, h('div.brand', {}, 'Q-im'), h('h1', {}, title), field('ชื่อผู้ใช้', login), field('รหัสผ่าน', password), button));
}

// ---- Online payments to give back (D42), shared by the shop and admin pages ----

export const refundHelp = () => h('p.muted', {}, 'เงินที่ลูกค้าจ่ายออนไลน์แล้วต้องคืน ระบบไม่คืนเงินให้เอง: เปิด Stripe Dashboard › Payments ค้นหารหัส Stripe ด้านล่าง แล้วกด Refund (PromptPay คืนเข้าบัญชีธนาคาร Stripe จะส่งอีเมลขอเลขบัญชีจากลูกค้า) เสร็จแล้วกด "ทำเครื่องหมายคืนเงินแล้ว"');

export function refundRow(r, done) {
  return h('div.item', {}, h('div.grow', {}, h('h3', {}, `${r.order_no} · ${baht(r.amount)}`),
    r.problem ? h('p.notice', {}, r.problem) : null, r.reason ? h('div.muted', {}, r.reason) : null,
    h('div', {}, 'รหัส Stripe: ', h('code', {}, r.intent_id)),
    r.refund_due_at ? (r.refunded_at ? h('span.badge.done', {}, `คืนแล้ว ${dateTime(r.refunded_at)}`) : h('span.badge.bad', {}, `รอคืนเงิน ตั้งแต่ ${dateTime(r.refund_due_at)}`)) : null,
    r.refund_note ? h('div.muted', {}, 'บันทึก: ', r.refund_note) : null),
  r.refund_due_at && !r.refunded_at ? h('button.btn.ghost', { type: 'button', onclick: async (e) => {
    const button = e.currentTarget;
    const note = await askReason('ยืนยันว่าคืนเงินแล้ว', 'บันทึก เช่น เลขอ้างอิงการคืนเงินใน Stripe', 'คืนเงินแล้ว');
    if (note) await busy(button, () => done(note));
  } }, 'ทำเครื่องหมายคืนเงินแล้ว') : null);
}
