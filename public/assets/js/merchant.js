import { $, METHOD, api, askReason, badge, icon, stars, refundHelp, refundRow, baht, busy, changes, dateTime, dialog, empty, failed, field, get, h, loading, loginForm, patch, picture, poll, post, queueNo, setCsrf, setPoll, figures, summary, time, toast, today } from './core.js';
import { qrData } from './qr.js';

const app = $('#app');
let me = null;
let shopId = null;
let stop = () => {};

const TABS = [['orders', 'ออเดอร์'], ['history', 'ประวัติ'], ['menus', 'เมนู'], ['settings', 'ตั้งค่าร้าน'], ['reports', 'รายงาน'], ['reviews', 'รีวิว'], ['refunds', 'รอคืนเงิน']];
/** Online PromptPay is on (PAYMENT_MODE=gateway, D42): shows the refunds page and the online payment labels. */
let gateway = false;
const current = () => TABS.find(([k]) => location.hash === '#/' + k)?.[0] || 'orders';

async function start() {
  app.replaceChildren(loading());
  try {
    me = await get('/me?realm=merchant');
    const config = await get('/config');
    setPoll(config.poll_seconds);
    gateway = config.payment_mode === 'gateway';
  } catch (e) {
    if (e.status !== 401) return app.replaceChildren(failed(e, start));
    return app.replaceChildren(loginForm('merchant', 'เข้าสู่ระบบร้านค้า', start));
  }
  setCsrf(me.csrf);
  if (!me.shops.length) return app.replaceChildren(empty('บัญชีนี้ยังไม่มีร้าน กรุณาติดต่อผู้ดูแล', logoutButton()));
  if (!me.shops.some((s) => s.id === shopId)) shopId = me.shops[0].id;
  render();
}

const logoutButton = () => h('button.btn.ghost', { type: 'button', onclick: (e) => busy(e.currentTarget, async () => { stop(); stopBell(); await post('/auth/logout?realm=merchant'); location.reload(); }) }, 'ออกจากระบบ');

function render() {
  stop();
  stop = () => {};
  const tab = current();
  const main = h('main.main', {}, loading());
  const picker = me.shops.length > 1
    ? h('select', { 'aria-label': 'เลือกร้าน', onchange: (e) => { shopId = Number(e.target.value); render(); } }, me.shops.map((s) => h('option', { value: s.id, selected: s.id === shopId }, s.name)))
    : h('strong', {}, me.shops[0].name);
  app.replaceChildren(h('div.desk.shopdesk', {}, h('nav.side', { 'aria-label': 'เมนูหลัก' }, h('div.brand', {}, 'Q-im'), picker,
    h('div.bellbox', {}, bellCount, soundButton),
    TABS.filter(([k]) => k !== 'refunds' || gateway).map(([k, label]) => h('a', { href: '#/' + k, 'aria-current': k === tab ? 'page' : null }, label)), h('div.bottom', {}, logoutButton())), main));
  watchBell();
  const page = { orders, history, menus, settings, reports, reviews, refunds }[tab];
  const load = async () => {
    try {
      await page(main);
    } catch (e) {
      if (e.status === 401) return start();
      main.replaceChildren(failed(e, load));
    }
    return undefined;
  };
  load();
}

// ---- Orders -----------------------------------------------------------------

const COLUMNS = [[['PENDING'], 'ใหม่'], [['ACCEPTED', 'PREPARING'], 'กำลังทำ'], [['READY'], 'พร้อมรับ']];
/** The column a narrow screen shows; the tabs stay in place while polling rewrites their numbers. */
let boardTab = 0;

async function orders(main) {
  const id = shopId;
  const name = me.shops.find((s) => s.id === id).name;
  const status = h('div.row.shopstate');
  const board = h('div.board');
  const showColumn = () => {
    [...board.children].forEach((el, i) => el.classList.toggle('on', i === boardTab));
    [...tabs.children].forEach((el, i) => el.setAttribute('aria-pressed', String(i === boardTab)));
  };
  const tabs = h('div.boardtabs', { role: 'group', 'aria-label': 'คอลัมน์ออเดอร์' }, COLUMNS.map(([, label], i) => h('button', { type: 'button', onclick: () => { boardTab = i; showColumn(); } }, label, h('span', {}, 0))));
  const qrButton = h('button.btn.ghost', { type: 'button', onclick: (e) => busy(e.currentTarget, () => showPickupCode(id, name)) }, 'QR รับอาหารของร้าน');
  const changed = changes();
  const draw = async () => {
    const [list, shop] = await Promise.all([get(`/merchant/shops/${id}/orders?scope=active`), get(`/merchant/shops/${id}/settings`)]);
    // Drawing unchanged cards again could swallow a click; the clock part keeps waiting times current.
    if (!changed([list, shop, Math.floor(Date.now() / 15000)])) return;
    const pending = list.filter((o) => o.status === 'PENDING');
    status.replaceChildren(
      h('span.badge.' + (shop.is_open ? 'open' : 'bad'), {}, shop.is_open ? 'เปิดรับออเดอร์' : shop.accepting_orders ? 'นอกเวลาเปิด' : 'หยุดรับออเดอร์'),
      h('button.btn' + (shop.accepting_orders ? '.ghost' : ''), { type: 'button', onclick: (e) => busy(e.currentTarget, async () => { await patch(`/merchant/shops/${id}/settings`, { accepting_orders: !shop.accepting_orders }); await draw(); }) }, shop.accepting_orders ? 'หยุดรับชั่วคราว' : 'เปิดรับออเดอร์'),
    );
    // Three taps (D31): รับออเดอร์ puts the order straight into กำลังทำ; ACCEPTED only remains on older orders.
    board.replaceChildren(...COLUMNS.map(([states, label], i) => {
      const items = list.filter((o) => states.includes(o.status));
      const column = h('section.col', { 'aria-label': label }, h('h2', {}, label, h('span', {}, items.length)), items.length ? h('div.list', {}, items.map((o) => card(o, draw, shop))) : h('p.muted', {}, 'ไม่มีออเดอร์'));
      tabs.children[i].lastChild.textContent = String(items.length);
      // A late order in a column that is not shown still has to be noticed.
      tabs.children[i].classList.toggle('late', Boolean(column.querySelector('.ocard.late')));
      return column;
    }));
    showColumn();
  };
  await draw();
  if (!main.isConnected) return;
  main.replaceChildren(h('div.row.between', {}, h('h1', {}, 'ออเดอร์'), h('div.row', {}, status, qrButton)), tabs, board);
  stop = poll(draw, 6000);
}

// ---- Bell: orders waiting for an answer, on every tab -------------------------

let audio = null; // created by a tap, because browsers play no sound without one
let stopBell = () => {};
const bellCount = h('a.btn.ghost', { href: '#/orders', 'data-bell': true });
const soundButton = h('button.btn.ghost', { type: 'button', 'aria-pressed': 'false', onclick: async () => {
  if (audio) {
    await audio.close().catch(() => {});
    audio = null;
  } else {
    audio = new AudioContext();
    audio.resume().then(beep).catch(() => {}); // not awaited: the label must not wait for the sound system
  }
  drawSound();
} });
const drawSound = () => { soundButton.setAttribute('aria-pressed', String(Boolean(audio))); soundButton.replaceChildren(icon(audio ? 'sound' : 'mute'), h('span', {}, audio ? 'เสียงเตือนเปิดอยู่' : 'เปิดเสียงเตือน')); };
drawSound();

function beep() {
  if (!audio) return;
  try {
    const osc = audio.createOscillator();
    osc.connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + 0.25);
  } catch (e) { /* sound is optional */ }
}

/** The newest order already announced, per shop, so a reload or a tab change never announces it again. */
const announced = new Map();
const lastAnnounced = (id) => {
  if (!announced.has(id)) {
    try { const v = sessionStorage.getItem('qim_bell_' + id); if (v !== null) announced.set(id, Number(v)); } catch (e) { /* private mode */ }
  }
  return announced.get(id);
};
const announce = (id, order) => {
  announced.set(id, order);
  try { sessionStorage.setItem('qim_bell_' + id, String(order)); } catch (e) { /* private mode */ }
};

function watchBell() {
  stopBell();
  const shop = shopId;
  const check = async () => {
    // "latest" grows whenever an order reaches the shop, also an online order that arrives when it is paid (D44).
    const { pending, latest } = await get(`/merchant/shops/${shop}/notifications`);
    if (shop !== shopId) return;
    bellCount.replaceChildren(icon('bell'), h('span', {}, `ออเดอร์ใหม่ ${pending}`));
    bellCount.classList.toggle('has', pending > 0);
    document.title = pending ? `(${pending}) Q-im ร้านค้า` : 'Q-im ร้านค้า';
    const last = lastAnnounced(shop);
    if (last !== undefined && latest > last) { toast('มีออเดอร์ใหม่'); beep(); }
    announce(shop, Math.max(latest, last ?? 0));
  };
  check().catch(() => {});
  stopBell = poll(check, 6000);
}

const lines = (o) => h('ul.lines', {}, o.items.map((i) => h('li', {}, picture(i.image_url, i.name, 'pic.sm', i.art), h('div', {}, `${i.quantity} × ${i.name}`, i.options.length ? h('div.muted', {}, i.options.map((x) => x.name).join(', ')) : null, i.note ? h('div', {}, 'หมายเหตุ: ', i.note) : null))));

function card(o, refresh, shop) {
  const readyAlert = shop.ready_alert_minutes;
  const byTransfer = o.payment_method === 'PROMPTPAY';
  const act = (action, body) => async (e) => {
    const button = e?.currentTarget;
    await busy(button, async () => {
      try {
        await post(`/merchant/orders/${o.id}/${action}`, body);
      } finally {
        await refresh();
      }
    });
  };
  const button = (label, onclick, cls = '') => h('button.btn' + cls, { type: 'button', onclick }, label);
  const reasoned = (action, title, yes, presets) => async (e) => {
    const target = e.currentTarget;
    const reason = await askReason(title, 'เหตุผล (ลูกค้าจะเห็น)', yes, presets);
    if (reason) await act(action, { reason })({ currentTarget: target });
  };
  // An online order reaches the shop when it is paid (D44): waiting counts from then, not from checkout.
  const placed = o.placed_at || o.created_at;
  const waited = Math.floor((Date.now() - new Date(placed)) / 60000);
  const online = o.payment_method === 'STRIPE_PROMPTPAY';
  const paidOnline = online && o.payment_status === 'PAID';
  const askMethod = shop.promptpay_enabled || byTransfer;
  const cooking = () => [button('อาหารพร้อม', act('ready')), button('ยกเลิก', reasoned('cancel', paidOnline ? 'ลูกค้าจ่ายออนไลน์แล้ว: ยกเลิกแล้วต้องคืนเงินเองใน Stripe Dashboard (ดูหน้ารอคืนเงิน)' : 'ยกเลิกออเดอร์ที่กำลังทำ', 'ยกเลิกออเดอร์', ['วัตถุดิบหมด', 'อุปกรณ์ขัดข้อง', 'ลูกค้าขอยกเลิก']), '.danger.ghost')];
  const buttons = {
    PENDING: () => [button('รับออเดอร์', act('accept')), button('ปฏิเสธ', reasoned('reject', paidOnline ? 'ลูกค้าจ่ายออนไลน์แล้ว: ปฏิเสธแล้วต้องคืนเงินเองใน Stripe Dashboard (ดูหน้ารอคืนเงิน)' : 'ปฏิเสธออเดอร์', 'ปฏิเสธ', ['วัตถุดิบหมด', 'ร้านกำลังจะปิด', 'ออเดอร์เต็ม']), '.danger.ghost')],
    ACCEPTED: cooking,
    PREPARING: cooking,
    // The same three places whatever the state, so a tap never lands on a button that just moved.
    READY: () => [o.payment_status === 'UNPAID' ? button('ยืนยันรับเงิน', () => confirmPayment(o, refresh, askMethod)) : h('button.btn.ghost', { type: 'button', disabled: true }, 'รับเงินแล้ว'),
      button('ส่งมอบด้วยตนเอง', () => pickup(o, refresh, askMethod), '.ghost'),
      o.can_no_show ? button('ลูกค้าไม่มารับ', reasoned('cancel', byTransfer ? 'ลูกค้าเลือก PromptPay: ตรวจว่าไม่มีเงินเข้าก่อนยกเลิก' : 'ยกเลิกเพราะลูกค้าไม่มารับ', 'ยกเลิกออเดอร์', ['ลูกค้าไม่มารับภายในเวลา', 'ติดต่อลูกค้าไม่ได้']), '.danger.ghost.slot')
        : h('p.slot.muted', {}, o.payment_status === 'PAID' ? 'รอลูกค้าสแกน QR รับอาหารของร้าน' : 'รับเงินก่อน แล้วให้ลูกค้าสแกนรับอาหาร')],
  }[o.status]();
  const readyFor = o.ready_at ? Math.floor((Date.now() - new Date(o.ready_at)) / 60000) : 0;
  const late = (o.status === 'PENDING' && waited >= 5) || (o.status === 'READY' && readyFor >= readyAlert);
  return h('article.ocard' + (late ? '.late' : ''), {},
    h('div.row.between', {}, h('span.q', {}, o.queue ? queueNo(o.queue.number) : 'ใหม่'), h('span.muted', {}, `สั่ง ${time(placed)}`)),
    o.queue && o.queue.business_date !== today() ? h('div.muted', {}, 'คิววันที่ ', o.queue.business_date) : null,
    h('p.cardline.waitnote' + (late ? '' : '.muted'), {}, o.status === 'PENDING' ? `รอยืนยันมา ${waited} นาที` : o.status === 'READY' ? `พร้อมรับมา ${readyFor} นาที${late ? ' กรุณาตรวจสอบ' : ''}` : `สั่งมา ${waited} นาที`),
    lines(o),
    h('div.row.between', {}, h('span.muted', {}, o.order_no), h('b.price', {}, baht(o.total))),
    paidOnline ? h('p.cardline', {}, h('span.badge.ready', {}, icon('check'), 'ชำระแล้วออนไลน์'), ' ไม่ต้องเก็บเงิน')
      : online ? h('p.cardline.muted', {}, 'ลูกค้าเลือกจ่ายออนไลน์ · ยังไม่ชำระ', o.status === 'READY' ? ' (รับเงินสดแทนได้)' : '')
      : o.status === 'READY' ? h('p.cardline', {}, o.payment_status === 'PAID' ? [icon('check'), `ชำระแล้ว · ${METHOD[o.payment_method]}`] : byTransfer ? 'ยังไม่ชำระ · ลูกค้าเลือก PromptPay' : 'ยังไม่ชำระ') : h('p.cardline.muted', {}, byTransfer ? 'ลูกค้าเลือก PromptPay' : 'จ่ายที่ร้านตอนรับ'),
    o.refund_due ? h('p', {}, h('span.badge.bad', {}, 'รอคืนเงิน'), ' ดูหน้ารอคืนเงิน') : null,
    h('div.actions', {}, buttons));
}

async function showPickupCode(id, name) {
  const { code } = await get(`/merchant/shops/${id}/pickup-code`);
  const url = new URL('../customer/', location.href);
  url.hash = `/pickup/${code}`;
  const src = await qrData(url.href, 600);
  await dialog('QR รับอาหารของร้าน', () => h('div.stack', {},
    h('p', {}, h('strong', {}, name)),
    h('p.muted', {}, 'แสดงหรือติด QR นี้ที่จุดรับอาหาร ให้ลูกค้าสแกนเพื่อยืนยันเมื่อได้รับอาหาร'),
    h('p.muted', {}, 'ก่อนดาวน์โหลด ให้เปิดหน้าร้านผ่านที่อยู่เว็บที่มือถือเข้าถึงได้'),
    h('div.qr', {}, h('img', { src, alt: `QR รับอาหารของ ${name}`, width: 232, height: 232 })),
    h('div.row.end', {}, h('a.btn', { href: src, download: `qim-pickup-${id}.gif` }, 'ดาวน์โหลด QR'))));
}

function paymentForm(o, askMethod, confirm) {
  let method = ['PROMPTPAY', 'PAY_AT_STORE'].includes(o.payment_method) ? o.payment_method : 'PAY_AT_STORE';
  return [
    h('p', {}, 'ตรวจสอบว่าได้รับเงินจากลูกค้าแล้ว ', h('b.price', {}, baht(o.total))),
    askMethod ? h('fieldset', {}, h('legend', {}, 'รับเงินทางไหน'),
      Object.entries({ PAY_AT_STORE: 'เงินสดที่ร้าน', PROMPTPAY: 'PromptPay (เห็นยอดเข้าบัญชีแล้ว)' }).map(([value, label]) =>
        h('label.check', {}, h('input', { type: 'radio', name: 'method', value, checked: method === value, onchange: () => { method = value; } }), label))) : null,
    o.payment_method === 'PROMPTPAY' ? h('p.notice', {}, 'ตรวจยอดเข้าบัญชีจากแอปธนาคารของร้าน สลิปของลูกค้าไม่ใช่หลักฐาน') : null,
    h('button.btn.block', { type: 'button', onclick: (e) => confirm(askMethod ? { method } : {}, e.currentTarget) }, `ได้รับเงินแล้ว ${baht(o.total)}`),
  ].filter(Boolean);
}

async function confirmPayment(o, refresh, askMethod) {
  const paid = await dialog(`ยืนยันรับเงิน ${o.queue ? queueNo(o.queue.number) : ''}`, (close) =>
    paymentForm(o, askMethod, (body, control) => busy(control, async () => {
      await post(`/merchant/orders/${o.id}/payment`, body);
      close(true);
    })));
  if (paid) {
    toast('บันทึกการชำระแล้ว ให้ลูกค้าสแกน QR รับอาหาร');
    await busy(null, refresh);
  }
}

async function pickup(o, refresh, askMethod) {
  let sending = false;
  const done = await dialog(`ส่งมอบ ${o.queue ? queueNo(o.queue.number) : ''}`, (close) => {
    const form = h('div.stack');
    const typed = h('input', { name: 'pickup_qr', maxlength: 80, autocomplete: 'off', autocapitalize: 'characters', required: true });
    const reason = h('input', { maxlength: 300, required: true });
    const reasonBox = h('details', {});
    const send = async (body, control) => {
      if (sending) return;
      sending = true;
      try {
        await busy(control, async () => {
          try {
            await post(`/merchant/orders/${o.id}/complete`, body);
            close(true);
          } catch (e) {
            if (e.code === 'PAYMENT_REQUIRED') {
              form.replaceChildren(
                h('p.notice', {}, body.pickup_qr ? 'เลขออเดอร์ถูกต้อง' : 'ระบบจะบันทึกเหตุผลเมื่อยืนยัน'),
                ...paymentForm(o, askMethod, (payment, button) => send({ ...body, ...payment, payment_received: true }, button)));
              form.querySelector('button').focus();
              return;
            }
            if (e.code === 'PICKUP_QR_LOCKED') reasonBox.open = true;
            throw e;
          }
        });
      } finally {
        sending = false;
      }
    };
    const submit = (key, input) => (e) => {
      e.preventDefault();
      if (input.value.trim()) send({ [key]: input.value.trim() }, e.submitter);
    };
    reasonBox.append(h('summary', {}, 'ตรวจสอบด้วยวิธีอื่น'),
      h('form.stack', { onsubmit: submit('override_reason', reason) },
        field('เหตุผลและวิธีที่ตรวจสอบ', reason, 'ระบบบันทึกไว้ให้ผู้ดูแลตรวจสอบ'),
        h('button.btn.ghost', { type: 'submit' }, 'ส่งมอบโดยไม่สแกน')));
    form.append(h('form.stack', { onsubmit: submit('pickup_qr', typed) },
      field('เลขออเดอร์เต็มจากหน้าจอลูกค้า', typed), h('button.btn.ghost', { type: 'submit' }, 'ตรวจ')), reasonBox);
    return [h('p.notice', {}, 'ใช้เมื่อลูกค้าสแกน QR ของร้านไม่ได้'), lines(o), form];
  });
  if (done) {
    toast('ส่งมอบเรียบร้อย');
    await busy(null, refresh);
  }
}

async function history(main, page = 1) {
  const { data, meta } = await api('GET', `/merchant/shops/${shopId}/orders?scope=closed&page=${page}`);
  const pages = Math.max(1, Math.ceil(meta.total / meta.per_page));
  main.replaceChildren(h('h1', {}, 'ประวัติออเดอร์'), data.length ? h('div.tablewrap', {}, h('table', {},
    h('thead', {}, h('tr', {}, ['เวลา', 'คิว', 'ออเดอร์', 'รายการ', 'สถานะ', 'ยอด'].map((t, i) => h('th' + (i === 5 ? '.num' : ''), {}, t)))),
    h('tbody', {}, data.map((o) => h('tr', {}, h('td', {}, dateTime(o.created_at)), h('td', {}, o.queue ? queueNo(o.queue.number) : '–'), h('td', {}, o.order_no), h('td', {}, lines(o)), h('td', {}, badge(o.status), o.reason ? h('div.muted', {}, o.reason) : null), h('td.num', {}, baht(o.total))))))) : empty('ยังไม่มีประวัติ'),
  h('div.row.end', {}, h('button.btn.ghost', { type: 'button', disabled: page <= 1, onclick: () => history(main, page - 1) }, 'ก่อนหน้า'), `หน้า ${page} / ${pages}`, h('button.btn.ghost', { type: 'button', disabled: page >= pages, onclick: () => history(main, page + 1) }, 'ถัดไป')));
}

async function reviews(main, page = 1) {
  const { data, meta } = await api('GET', `/merchant/shops/${shopId}/reviews?page=${page}`);
  const pages = Math.max(1, Math.ceil(meta.total / meta.per_page));
  main.replaceChildren(h('h1', {}, 'รีวิว'), h('p', {}, meta.review_count ? `คะแนนเฉลี่ย ${Number(meta.rating).toFixed(1)} จาก 5 · ${meta.review_count} รีวิว` : 'ยังไม่มีรีวิว'),
    h('p.muted', {}, 'ดูได้อย่างเดียว ไม่แสดงผู้เขียน หากรีวิวไม่เหมาะสมกรุณาแจ้งผู้ดูแล'),
    data.length ? h('div.list', {}, data.map((r) => h('article.card', {}, h('div.row.between', {}, stars(r.rating), h('span.muted', {}, r.date)), r.comment ? h('p', {}, r.comment) : null))) : '',
    h('div.row.end', {}, h('button.btn.ghost', { type: 'button', disabled: page <= 1, onclick: () => reviews(main, page - 1) }, 'ก่อนหน้า'), `หน้า ${page} / ${pages}`, h('button.btn.ghost', { type: 'button', disabled: page >= pages, onclick: () => reviews(main, page + 1) }, 'ถัดไป')));
}

// ---- Refunds (D42) -------------------------------------------------------------

/** Online payments to give back. The system only records it: the money goes back in the Stripe Dashboard. */
async function refunds(main) {
  const list = await get(`/merchant/shops/${shopId}/refunds`);
  main.replaceChildren(h('h1', {}, 'รอคืนเงิน'), refundHelp(), list.length ? h('div.list', {}, list.map((r) => refundRow(r, async (note) => {
    await post(`/merchant/shops/${shopId}/refunds/${r.id}/done`, { note });
    toast('บันทึกแล้ว');
    await refunds(main);
  }))) : empty('ไม่มีรายการรอคืนเงิน'));
}

// ---- Menus ------------------------------------------------------------------

async function menus(main) {
  const data = await get(`/merchant/shops/${shopId}/menus`);
  const reload = () => menus(main);
  const section = (category) => {
    const list = data.menus.filter((m) => m.category_id === (category?.id ?? null));
    if (!category && !list.length) return null;
    return h('section.stack', {}, h('div.row', {}, h('h2', {}, category ? category.name : 'ไม่มีหมวดหมู่', category && !category.active ? ' (ซ่อน)' : ''), category ? h('button.btn.ghost', { type: 'button', onclick: () => editCategory(category, reload) }, 'แก้หมวด') : null),
      h('div.grid', {}, list.map((m) => h('div.item' + (m.active && m.available ? '' : '.off'), {}, picture(m.image_url, m.name, 'pic', m.art), h('div.grow', {}, h('h3', {}, m.name), h('span.price', {}, baht(m.price)), h('div.muted', {}, !m.active ? 'เลิกขาย' : m.available ? 'พร้อมขาย' : 'หมด'),
        h('div.row', {}, m.active ? h('button.btn.ghost', { type: 'button', onclick: (e) => busy(e.currentTarget, async () => { await patch(`/merchant/menus/${m.id}`, { available: !m.available }); await reload(); }) }, m.available ? 'แจ้งหมด' : 'มีแล้ว') : null, h('button.btn.ghost', { type: 'button', onclick: () => editMenu(m, data.categories, reload) }, 'แก้ไข')))))));
  };
  main.replaceChildren(h('div.row.between', {}, h('h1', {}, 'เมนู'), h('div.row', {}, h('button.btn.ghost', { type: 'button', onclick: () => editCategory(null, reload) }, 'เพิ่มหมวด'), h('button.btn', { type: 'button', onclick: () => editMenu(null, data.categories, reload) }, 'เพิ่มเมนู'))),
    h('div.stack', {}, data.categories.map(section), section(null)), data.menus.length ? '' : empty('ยังไม่มีเมนู'));
}

async function editCategory(category, reload) {
  const saved = await dialog(category ? 'แก้หมวดหมู่' : 'เพิ่มหมวดหมู่', (close) => {
    const name = h('input', { required: true, maxlength: 100, value: category?.name || '' });
    const order = h('input', { type: 'number', inputmode: 'numeric', min: 0, max: 9999, value: category?.sort_order ?? 0 });
    const active = h('input', { type: 'checkbox', checked: category ? Boolean(category.active) : true });
    const button = h('button.btn', { type: 'submit' }, 'บันทึก');
    return h('form', { onsubmit: (e) => { e.preventDefault(); busy(button, async () => {
      const body = { name: name.value, sort_order: Number(order.value), active: active.checked };
      await (category ? patch(`/merchant/shops/${shopId}/categories/${category.id}`, body) : post(`/merchant/shops/${shopId}/categories`, body));
      close(true);
    }); } }, field('ชื่อ', name), field('ลำดับ', order), h('label.check', {}, active, 'แสดงหมวดนี้'), h('div.row.end', {}, button));
  });
  if (saved) await reload();
}

async function upload(file) {
  const form = new FormData();
  form.append('image', file);
  return (await post(`/merchant/shops/${shopId}/images`, form)).image_url;
}

const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
/** Drawn pictures a shop can choose for a menu without a photo (FoodArt::KINDS). */
const ART = { rice: 'ข้าว', noodle: 'เส้น', fried: 'ของทอด', drink: 'เครื่องดื่ม', dessert: 'ของหวาน', other: 'อื่น ๆ' };

/** Picture of a menu or the shop: upload, preview, remove. Nothing changes until the form is saved. */
function imageField(initial, name, art) {
  let url = initial;
  const preview = h('div.imagebox');
  const status = h('small.muted', { 'aria-live': 'polite' });
  const remove = h('button.btn.danger.ghost', { type: 'button', onclick: () => { url = null; status.textContent = 'จะเอารูปออกเมื่อกดบันทึก'; draw(); } }, 'เอารูปออก');
  const draw = () => {
    preview.replaceChildren(picture(url, name(), 'preview', art()));
    remove.hidden = !url;
  };
  const input = h('input', { type: 'file', name: 'image', accept: 'image/jpeg,image/png,image/webp', onchange: () => busy(input, async () => {
    const file = input.files[0];
    if (!file) return;
    // Only a quick message; the server judges the file from its content.
    if (file.size > MAX_IMAGE_BYTES) {
      status.textContent = 'รูปต้องมีขนาดไม่เกิน 3 MB';
      input.value = '';
      return;
    }
    status.textContent = 'กำลังอัปโหลด…';
    try {
      url = await upload(file);
      status.textContent = 'อัปโหลดแล้ว กดบันทึกเพื่อใช้รูปนี้';
      draw();
    } catch (e) {
      status.textContent = e.message || 'อัปโหลดรูปไม่สำเร็จ';
      throw e;
    } finally {
      input.value = '';
    }
  }) });
  draw();
  return { el: h('div.field.imagefield', {}, preview, field('รูปภาพ', input, 'JPEG, PNG หรือ WebP ไม่เกิน 3 MB ด้านสั้นอย่างน้อย 200 px ระบบย่อรูปให้ และลบข้อมูลกล้อง/ตำแหน่งที่ถ่ายออก'), h('div.row', {}, remove, status)), get: () => url, redraw: draw };
}

async function editMenu(menu, categories, reload) {
  const saved = await dialog(menu ? 'แก้ไขเมนู' : 'เพิ่มเมนู', (close) => {
    const name = h('input', { required: true, maxlength: 150, value: menu?.name || '' });
    const price = h('input', { required: true, inputmode: 'decimal', value: menu?.price || '' });
    const prep = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: 240, value: menu?.prep_minutes ?? '' });
    const category = h('select', {}, h('option', { value: '' }, 'ไม่มีหมวดหมู่'), categories.map((c) => h('option', { value: c.id, selected: c.id === menu?.category_id }, c.name)));
    const description = h('textarea', { rows: 2, maxlength: 2000, value: menu?.description || '' });
    const active = h('input', { type: 'checkbox', checked: menu ? menu.active : true });
    const art = h('select', { name: 'art', onchange: () => image.redraw() }, h('option', { value: '' }, 'เลือกให้จากชื่อเมนู'), Object.entries(ART).map(([value, label]) => h('option', { value, selected: menu?.art_choice === value }, label)));
    const image = imageField(menu?.image_url ?? null, () => name.value || 'เมนู', () => art.value || (menu && name.value === menu.name ? menu.art : 'other'));
    name.addEventListener('change', () => image.redraw());
    const groupBox = h('div');
    const groups = (menu?.option_groups || []).filter((g) => g.active).map((g) => ({ ...g, options: g.options.filter((o) => o.active).map((o) => ({ ...o })) }));
    const drawGroups = () => groupBox.replaceChildren(...groups.map((g, gi) => h('fieldset', {}, h('legend', {}, 'กลุ่มตัวเลือก'),
      field('ชื่อกลุ่ม', h('input', { value: g.name, maxlength: 100, required: true, oninput: (e) => { g.name = e.target.value; } })),
      h('div.row', {}, h('div.grow', {}, field('เลือกอย่างน้อย', h('input', { type: 'number', min: 0, max: 30, value: g.min_select, oninput: (e) => { g.min_select = Number(e.target.value); } }))), h('div.grow', {}, field('สูงสุด', h('input', { type: 'number', min: 1, max: 30, value: g.max_select, oninput: (e) => { g.max_select = Number(e.target.value); } })))),
      g.options.map((o, oi) => h('div.row', {}, h('input.grow', { 'aria-label': 'ชื่อตัวเลือก', value: o.name, maxlength: 100, required: true, oninput: (e) => { o.name = e.target.value; } }), h('input', { 'aria-label': 'ราคาเพิ่ม', style: 'width:90px', inputmode: 'decimal', value: o.price_delta, oninput: (e) => { o.price_delta = e.target.value; } }), h('button.icon.x', { type: 'button', 'aria-label': 'ลบตัวเลือก', onclick: () => { g.options.splice(oi, 1); drawGroups(); } }))),
      h('div.row', {}, h('button.btn.ghost', { type: 'button', onclick: () => { g.options.push({ name: '', price_delta: '0' }); drawGroups(); } }, 'เพิ่มตัวเลือก'), h('button.btn.danger.ghost', { type: 'button', onclick: () => { groups.splice(gi, 1); drawGroups(); } }, 'ลบกลุ่ม')))));
    drawGroups();
    const button = h('button.btn', { type: 'submit' }, 'บันทึก');
    return h('form', { onsubmit: (e) => { e.preventDefault(); busy(button, async () => {
      const body = { name: name.value, price: price.value, prep_minutes: prep.value === '' ? null : Number(prep.value), category_id: category.value === '' ? null : Number(category.value), description: description.value, image_url: image.get(), art: art.value || null, active: active.checked,
        option_groups: groups.map((g) => ({ id: g.id, name: g.name, min_select: g.min_select, max_select: g.max_select, options: g.options.map((o) => ({ id: o.id, name: o.name, price_delta: String(o.price_delta) })) })) };
      await (menu ? patch(`/merchant/menus/${menu.id}`, body) : post(`/merchant/shops/${shopId}/menus`, body));
      close(true);
    }); } }, field('ชื่อเมนู', name), h('div.row', {}, h('div.grow', {}, field('ราคา (บาท)', price)), h('div.grow', {}, field('เวลาทำ (นาที)', prep))), field('หมวดหมู่', category), field('รายละเอียด', description), image.el, field('ภาพวาดเมื่อไม่มีรูป', art), groupBox,
    h('button.btn.ghost', { type: 'button', onclick: () => { groups.push({ name: '', min_select: 0, max_select: 1, options: [{ name: '', price_delta: '0' }] }); drawGroups(); } }, 'เพิ่มกลุ่มตัวเลือก'),
    h('label.check', {}, active, 'ขายเมนูนี้'), h('div.row.end', {}, button));
  });
  if (saved) { toast('บันทึกแล้ว'); await reload(); }
}

// ---- Settings ---------------------------------------------------------------

const DAYS = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์', 'อาทิตย์'];
async function settings(main) {
  const s = await get(`/merchant/shops/${shopId}/settings`);
  const name = h('input', { required: true, maxlength: 150, value: s.name });
  const description = h('textarea', { rows: 2, maxlength: 2000, value: s.description || '' });
  const accepting = h('input', { type: 'checkbox', checked: s.accepting_orders });
  const number = (value, max) => h('input', { type: 'number', inputmode: 'numeric', min: 1, max, value: value ?? '' });
  const capacity = number(s.capacity, 100);
  const avg = number(s.avg_prep_minutes, 240);
  const max = number(s.max_active_orders, 1000);
  const image = imageField(s.image_url, () => name.value || s.name, () => 'shop');
  const promptPhone = h('input', { name: 'promptpay_phone', type: 'tel', inputmode: 'tel', maxlength: 20, value: s.promptpay_phone || '', placeholder: '08XXXXXXXX' });
  const promptOn = h('input', { type: 'checkbox', name: 'promptpay_enabled', checked: s.promptpay_enabled });
  const hours = s.hours.map((x) => ({ ...x }));
  const box = h('div');
  const drawHours = () => box.replaceChildren(...hours.map((x, i) => h('div.row', { style: 'margin-bottom:.5rem' },
    h('select', { 'aria-label': 'วัน', style: 'width:130px', onchange: (e) => { x.day_of_week = Number(e.target.value); } }, DAYS.map((d, n) => h('option', { value: n + 1, selected: n + 1 === x.day_of_week }, d))),
    h('input', { type: 'time', 'aria-label': 'เปิด', style: 'width:130px', value: x.open_time, required: true, oninput: (e) => { x.open_time = e.target.value; } }), 'ถึง',
    h('input', { type: 'time', 'aria-label': 'ปิด', style: 'width:130px', value: x.close_time, required: true, oninput: (e) => { x.close_time = e.target.value; } }),
    h('button.icon.x', { type: 'button', 'aria-label': 'ลบช่วงเวลา', onclick: () => { hours.splice(i, 1); drawHours(); } }))), hours.length ? '' : h('p.muted', {}, 'ไม่กำหนดเวลา = รับได้ตลอดเมื่อเปิดรับออเดอร์'));
  drawHours();
  const button = h('button.btn', { type: 'submit' }, 'บันทึก');
  const num = (el) => (el.value === '' ? null : Number(el.value));
  main.replaceChildren(h('h1', {}, 'ตั้งค่าร้าน'), h('form.card', { style: 'max-width:680px', onsubmit: (e) => { e.preventDefault(); busy(button, async () => {
    await patch(`/merchant/shops/${shopId}/settings`, { name: name.value, description: description.value, image_url: image.get(), accepting_orders: accepting.checked, capacity: num(capacity), avg_prep_minutes: num(avg), max_active_orders: num(max), hours: hours.map(({ day_of_week, open_time, close_time }) => ({ day_of_week, open_time, close_time })), promptpay_phone: promptPhone.value.trim(), promptpay_enabled: promptOn.checked });
    toast('บันทึกแล้ว');
  }); } }, h('label.check', {}, accepting, 'เปิดรับออเดอร์'), field('ชื่อร้าน', name), field('รายละเอียด', description), image.el,
    h('fieldset', {}, h('legend', {}, 'รับเงินด้วย PromptPay'), h('label.check', {}, promptOn, 'ให้ลูกค้าเลือกจ่ายด้วย PromptPay'), field('เบอร์มือถือที่ผูก PromptPay', promptPhone, 'เฉพาะเบอร์มือถือ ห้ามใส่เลขบัตรประชาชน ลูกค้าที่เลือก PromptPay จะเห็นเบอร์นี้ใน QR ระบบไม่ตรวจยอดให้ ร้านต้องยืนยันรับเงินเอง')),
  field('ทำพร้อมกันได้ (ออเดอร์)', capacity, 'ใช้คำนวณเวลารอ'), field('เวลาทำเฉลี่ย (นาที)', avg), field('ออเดอร์ค้างสูงสุด', max, 'เกินจำนวนนี้ระบบไม่รับออเดอร์ใหม่ เว้นว่าง = ไม่จำกัด'),
  h('h2', {}, 'เวลาเปิดปิด'), box, h('button.btn.ghost', { type: 'button', onclick: () => { hours.push({ day_of_week: 1, open_time: '08:00', close_time: '17:00' }); drawHours(); } }, 'เพิ่มช่วงเวลา'), h('div.row.end', {}, button)));
}

// ---- Reports ----------------------------------------------------------------

/** One bar per hour that had orders; the number is written out, the bar only illustrates it. */
function hourBars(hours) {
  const used = hours.filter((x) => x.orders > 0);
  if (!used.length) return empty('ไม่มีออเดอร์ในช่วงนี้');
  const max = Math.max(...used.map((x) => x.orders));
  const label = (n) => `${String(n).padStart(2, '0')}:00`;
  return h('div.card.bars', {}, hours.slice(used[0].hour, used[used.length - 1].hour + 1).map((x) => h('div.bar', {}, h('span', {}, label(x.hour)), h('span.track', { 'aria-hidden': 'true' }, h('i', { style: `width:${Math.round((x.orders / max) * 100)}%` })), h('b', {}, x.orders))));
}

async function reports(main, from = today(), to = today()) {
  const r = await get(`/merchant/shops/${shopId}/reports?from=${from}&to=${to}`);
  const a = h('input', { type: 'date', value: from, max: today() });
  const b = h('input', { type: 'date', value: to, max: today() });
  main.replaceChildren(h('h1', {}, 'รายงานร้าน'), h('form.filters', { onsubmit: (e) => { e.preventDefault(); busy(null, () => reports(main, a.value, b.value)); } }, field('ตั้งแต่', a), field('ถึง', b), h('button.btn', { type: 'submit' }, 'ดูรายงาน')),
    h('h2', {}, 'ช่วงวันที่เลือก'),
    summary('ยอดขายที่ชำระแล้ว', baht(r.sales), [['สำเร็จ', r.completed], ['ปฏิเสธ', r.rejected], ['ยกเลิก', r.cancelled], ['เวลาทำเฉลี่ย', r.avg_prep_minutes === null ? '–' : `${r.avg_prep_minutes} นาที`], [`คะแนนเฉลี่ย (ทุกช่วงเวลา) · ${r.review_count} รีวิว`, r.review_count ? `${Number(r.rating).toFixed(1)} จาก 5` : '–']]),
    h('h2', {}, 'ยอดขายที่ชำระแล้วย้อนหลัง'),
    h('section.card.summary', {}, figures([['today', 'วันนี้'], ['last7', '7 วันล่าสุด'], ['last30', '30 วันล่าสุด']].map(([k, label]) => [`${label} · ${r.periods[k].paid_orders} ออเดอร์`, baht(r.periods[k].sales)]))),
    h('h2', {}, 'ออเดอร์ตามชั่วโมง'), hourBars(r.by_hour),
    h('h2', {}, 'เมนูขายดี'), r.top_menus.length ? h('div.tablewrap', {}, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'เมนู'), h('th.num', {}, 'จำนวน'))), h('tbody', {}, r.top_menus.map((m) => h('tr', {}, h('td', {}, m.name), h('td.num', {}, m.quantity)))))) : empty('ไม่มียอดขายในช่วงนี้'));
}

addEventListener('hashchange', () => { if (me) render(); });
start();
