import { $, METHOD, STATUS, api, badge, icon, stars, baht, busy, changes, confirmBox, dateTime, dialog, eta, failed, get, h, loading, picture, poll, post, put, queueNo, setCsrf, setPoll, time, toast } from './core.js';
import { INFO } from './info.js';
import { camera, qrData, readPhoto } from './qr.js';

const app = $('#app');
const pickupLoginHint = 'เข้าสู่ระบบเพื่อดูออเดอร์พร้อมรับของคุณที่ร้านนี้';
const loginUnavailable = 'การเข้าสู่ระบบสำหรับลูกค้ายังไม่เปิดใช้งาน';
let config = { dev_login: false };
let me = null;
let cart = null;
let stop = () => {};
let turn = 0;

// ---- Notifications ----------------------------------------------------------

let unread = 0;
const bellText = () => (unread ? `แจ้งเตือน ${unread > 99 ? '99+' : unread}` : 'แจ้งเตือน');
const bellCount = () => (unread ? (unread > 99 ? '99+' : String(unread)) : '');
/**
 * The bell: a round icon in a page header, or a row of the profile list (row = true). The words stay in the last
 * child either way (hidden from sight on the icon), so setUnread can rewrite them and screen readers hear the count.
 */
const bell = (row = false) => h('a.bell' + (row ? '.rowlink' : '.iconbtn') + (unread ? '.has' : ''), { href: '#/notifications', 'data-bell': true, 'data-count': bellCount() },
  icon('bell'), h('span' + (row ? '.grow' : '.vh'), {}, bellText()));
function setUnread(n) {
  unread = n;
  for (const el of document.querySelectorAll('[data-bell]')) {
    el.classList.toggle('has', n > 0);
    el.dataset.count = bellCount();
    el.lastChild.textContent = bellText();
  }
}
async function countUnread() {
  if (!me) return setUnread(0);
  try {
    return setUnread((await get('/notifications/count')).unread);
  } catch (e) {
    if (e.status !== 401) throw e;
    return setUnread(0);
  }
}

async function notifications(alive) {
  if (!me) return needLogin('profile');
  const list = h('div.list.rows', { 'aria-live': 'polite' });
  const more = h('div.row.end');
  const changed = changes();
  let page = 1;
  const draw = async () => {
    const { data, meta } = await api('GET', `/notifications?page=${page}`);
    setUnread(meta.unread);
    if (!changed([page, data, meta])) return;
    list.replaceChildren(...(data.length ? data.map((n) => h('a.item.note' + (n.read ? '' : '.unread'), { href: `#/order/${n.order_id}`, onclick: async (e) => {
      e.preventDefault();
      if (!n.read) await post(`/notifications/${n.id}/read`).catch(() => {});
      countUnread().catch(() => {});
      location.hash = `#/order/${n.order_id}`;
    } }, h('div.grow', {}, h('p', { style: 'white-space:pre-line' }, n.text), h('div.muted', {}, n.read ? null : h('span.new', {}, 'ใหม่ · '), dateTime(n.created_at))))) : [blank('bell', 'ยังไม่มีการแจ้งเตือน', 'เมื่อร้านรับออเดอร์ หรืออาหารพร้อม จะแจ้งไว้ที่นี่')]));
    const pages = Math.ceil(meta.total / meta.per_page);
    const go = (d) => (e) => busy(e.currentTarget, async () => { page += d; await draw(); });
    more.replaceChildren(...(pages > 1 ? [h('button.btn.ghost', { type: 'button', disabled: page <= 1, onclick: go(-1) }, 'ก่อนหน้า'), `${page} / ${pages}`, h('button.btn.ghost', { type: 'button', disabled: page >= pages, onclick: go(1) }, 'ถัดไป')] : []));
  };
  await draw();
  if (!alive()) return undefined;
  const all = h('button.btn.quiet', { type: 'button', onclick: () => busy(all, async () => { await post('/notifications/read-all'); await draw(); }) }, 'อ่านแล้วทั้งหมด');
  frame('orders', [header('การแจ้งเตือน', '#/orders', all), list, more]);
  stop = poll(draw, 10000);
  return undefined;
}

// ---- Identity ---------------------------------------------------------------

async function loadMe() {
  try {
    me = await get('/me');
    setCsrf(me.csrf);
    cart = await get('/cart');
    countUnread().catch(() => {});
  } catch (e) {
    if (e.status !== 401) throw e;
    me = null;
    cart = null;
  }
}

async function boot() {
  app.replaceChildren(loading());
  try {
    config = await get('/config');
    setPoll(config.poll_seconds);
    await loadMe();
  } catch (e) {
    if (!me) toast(e.message, 'bad');
  }
  addEventListener('hashchange', route);
  // Only while a bell is on the screen, so other pages send no extra requests.
  poll(async () => { if (document.querySelector('[data-bell]')) await countUnread(); }, 10000);
  route();
}

/** Resolves true when signed in. */
async function requireLogin() {
  if (me) return true;
  if (!config.dev_login) {
    toast(loginUnavailable, 'bad');
    return false;
  }
  return (await dialog('เข้าสู่ระบบสาธิต', (close) => demoLogin(() => close(true)))) === true;
}

// Demo accounts are available when APP_ENV=development.
let demoCode = ''; // kept for this page only, so switching customers does not ask again
const demoLogin = (done) => h('section.demologin.stack', {}, h('p.notice', {}, 'เลือกบัญชีสาธิตเพื่อเข้าใช้งาน'),
  config.demo_code_required ? h('label.field', {}, h('span', {}, 'รหัสเข้าชมการสาธิต'), h('input', { type: 'password', name: 'access_code', autocomplete: 'off', maxlength: 200, value: demoCode, oninput: (e) => { demoCode = e.target.value; } })) : null,
  Object.entries(config.demo_customers || {}).map(([key, name]) => h('button.btn.ghost.block', { type: 'button', onclick: (e) => busy(e.currentTarget, async () => {
    await post('/auth/dev', config.demo_code_required ? { customer: key, access_code: demoCode.trim() } : { customer: key });
    await loadMe();
    await done();
  }) }, `${name} (ลูกค้าสาธิต)`)));

// ---- Layout -----------------------------------------------------------------


/** An empty or waiting state with a line icon, what happened, and what to do next. */
const blank = (iconName, title, hint, action) => h('div.state', {}, h('span.state-icon', { 'aria-hidden': 'true' }, icon(iconName)), h('p.state-title', {}, title), hint ? h('p.muted', {}, hint) : null, action || null);

// The cart sits in the middle of the tab bar as a raised round button (D46).
const TABS = [['home', '#/', 'หน้าหลัก'], ['search', '#/search', 'ค้นหา'], ['cart', '#/cart', 'ตะกร้า'], ['orders', '#/orders', 'ออเดอร์'], ['profile', '#/profile', 'โปรไฟล์']];

const cartTab = (current) => {
  const n = cart?.count || 0;
  return h('a.tabcart', { href: '#/cart', 'aria-current': current ? 'page' : null, 'aria-label': `ตะกร้า ${n} รายการ` },
    h('span.tabcart-btn', { 'aria-hidden': 'true' }, icon('bag'), n ? h('span.count', {}, n > 99 ? '99+' : n) : null), h('span', { 'aria-hidden': 'true' }, 'ตะกร้า'));
};

function frame(tab, content, hideCart = false) {
  const showCart = !hideCart && cart?.count > 0;
  document.body.classList.toggle('has-cart', showCart);
  app.replaceChildren(
    h('main.shell', {}, content),
    showCart ? h('div.cartbar', {}, h('a.btn', { href: '#/cart' }, h('span', {}, `ตะกร้า ${cart.count} รายการ`), h('span', {}, baht(cart.total)))) : '',
    h('nav.tabbar', { 'aria-label': 'เมนูหลัก' }, TABS.map(([k, href, label]) => (k === 'cart' ? cartTab(k === tab) : h('a', { href, 'aria-current': k === tab ? 'page' : null }, icon(k), label)))),
  );
}

/** Page title with an optional back link and something at the end (the bell, or one quiet action). */
const header = (title, back, end) => h('header.topbar', {}, back ? h('a.iconbtn', { href: back, 'aria-label': 'กลับ' }, icon('back')) : null, h('h1', {}, title), end ? h('div.topbar-end', {}, end) : null);

async function route() {
  stop();
  stop = () => {};
  const mine = ++turn;
  const [, page = '', id] = (location.hash || '#/').split('?')[0].split('/');
  const routes = { '': home, search, shop, cart: cartPage, orders, order, pickup: shopPickup, profile, help, privacy, faq, about, favorites, reviews, notifications };
  const show = routes[page] || home;
  const alive = () => mine === turn;
  const load = async () => {
    frame(page === '' || page === 'shop' ? 'home' : page === 'order' ? 'orders' : page, loading(), true);
    try {
      await show(alive, id);
    } catch (e) {
      if (!alive()) return;
      if (e.status === 401) {
        me = null;
        cart = null;
        if (page === 'pickup') return needLogin('orders', pickupLoginHint);
      }
      frame('', failed(e, load), true);
    }
    scrollTo(0, 0);
  };
  load();
}

// ---- Discovery --------------------------------------------------------------

/** Crowd level as three labelled steps with a marker; the level is also written out. */
const crowdMeter = (level) => h('div.meter', { role: 'img', 'aria-label': CROWD[level] ? `ความหนาแน่น${CROWD[level][0]}` : 'ยังประเมินความหนาแน่นไม่ได้' },
  ['LOW', 'MEDIUM', 'HIGH'].map((k) => h('span.seg.' + k.toLowerCase() + (k === level ? '.on' : ''), { 'aria-hidden': 'true' }, CROWD[k][0])));
const meta = (name, text) => h('span.meta', {}, icon(name), h('span', {}, text));
const priceRange = (s) => (s.min_price === null ? '' : s.min_price === s.max_price ? baht(s.min_price) : `${baht(s.min_price)} – ${baht(s.max_price)}`);
// The level is always written out; the dot before it only repeats it.
const CROWD = { LOW: ['ต่ำ', 'open'], MEDIUM: ['ปานกลาง', 'wait'], HIGH: ['สูง', 'bad'] };
const crowdText = (level) => (CROWD[level] ? h('span.crowd.' + CROWD[level][1], {}, h('span.dot', { 'aria-hidden': 'true' }), `ความหนาแน่น${CROWD[level][0]}`) : null);
/** The signature line of Q-im (D47): open or closed, the queue and the wait, from the server's numbers. */
const waitLine = (s) => h('p.waitline' + (s.is_open ? '.open' : '.closed'), {}, h('span.dot', { 'aria-hidden': 'true' }),
  h('span', {}, s.is_open ? `เปิด · รอ ${s.waiting} คิว · ${eta(s.eta_minutes)}` : 'ปิดอยู่ ยังไม่รับออเดอร์'));
// The chosen food court is only a convenience of this browser.
const court = {
  get: () => { try { return Number(localStorage.getItem('qim_court')) || 0; } catch (e) { return 0; } },
  set: (id) => { try { if (id) localStorage.setItem('qim_court', String(id)); else localStorage.removeItem('qim_court'); } catch (e) { /* private mode */ } },
};
const courtQuery = () => (court.get() ? `food_court_id=${court.get()}` : '');
const ratingText = (s) => (s.review_count ? `${Number(s.rating).toFixed(1)} จาก ${s.review_count} รีวิว` : 'ยังไม่มีรีวิว');

// Which line icon stands for a category. The words follow FoodArt::WORDS on the server (same order), cut down to
// words that name a category rather than a dish.
const KIND_WORDS = [
  ['dessert', ['ขนมปัง', 'ของหวาน', 'ขนมหวาน', 'ไอศกรีม', 'เค้ก', 'เบเกอรี่']],
  ['noodle', ['ก๋วยเตี๋ยว', 'ก๋วยจั๊บ', 'บะหมี่', 'เส้น', 'ราดหน้า', 'ผัดไทย', 'ขนมจีน', 'สุกี้']],
  ['rice', ['ข้าว', 'โจ๊ก', 'แกง', 'ซุป', 'ต้มยำ']],
  ['drink', ['เครื่องดื่ม', 'น้ำ', 'ชา', 'กาแฟ', 'นม', 'ปั่น']],
  ['fried', ['ทอด', 'ทานเล่น']],
  ['rice', ['กะเพรา', 'ราด', 'ตามสั่ง', 'ผัด']],
  ['dessert', ['ขนม', 'หวาน']],
];
const kindOf = (name) => KIND_WORDS.find(([, words]) => words.some((w) => name.includes(w)))?.[0] || 'other';

// ---- Favourites -------------------------------------------------------------

let favs = null; // { shops: Set, menus: Set } of the signed-in customer
async function loadFavs() {
  if (!me) { favs = null; return; }
  const data = await get('/favorites');
  favs = { shops: new Set(data.shops.map((x) => x.id)), menus: new Set(data.menus.map((x) => x.id)) };
}
/** A favourite toggle; with a name it is the round heart of a list row, otherwise a button with words. */
function heart(kind, id, name) {
  const words = h('span');
  const button = h(name ? 'button.fav' : 'button.btn.ghost.favbtn', { type: 'button', 'aria-label': name ? `รายการโปรด: ${name}` : null, onclick: () => busy(button, async () => {
    if (!(await requireLogin())) return;
    if (!favs) await loadFavs();
    const on = favs[kind].has(id);
    await api(on ? 'DELETE' : 'PUT', `/favorites/${kind}/${id}`);
    if (on) favs[kind].delete(id); else favs[kind].add(id);
    draw();
  }) }, icon('heart'), name ? null : words);
  const draw = () => {
    const on = Boolean(favs?.[kind].has(id));
    button.setAttribute('aria-pressed', String(on));
    words.textContent = on ? 'อยู่ในรายการโปรด' : 'เพิ่มในรายการโปรด';
  };
  draw();
  return button;
}

async function favorites(alive) {
  if (!me) return needLogin('profile');
  const box = h('div.stack');
  const draw = async () => {
    const data = await get('/favorites');
    const remove = (kind, id) => h('button.btn.quiet.danger', { type: 'button', onclick: (e) => busy(e.currentTarget, async () => { await api('DELETE', `/favorites/${kind}/${id}`); await draw(); }) }, 'เอาออก');
    const row = (kind, x, title, note, href) => h('div.item' + (note ? '.off' : ''), {}, picture(x.image_url, x.name, 'pic.sm', kind === 'shops' ? 'shop' : x.art), h('div.grow', {}, h('h3', {}, href ? h('a', { href }, title) : title), note ? h('p.muted', {}, note) : null), remove(kind, x.id));
    box.replaceChildren(
      h('h2.section', {}, 'ร้านโปรด'), data.shops.length ? h('div.list.rows', {}, data.shops.map((s) => row('shops', s, s.name, !s.listed ? 'ร้านนี้ไม่เปิดให้บริการแล้ว' : s.is_open ? '' : 'ปิดอยู่ตอนนี้', s.listed ? `#/shop/${s.id}` : null))) : blank('heart', 'ยังไม่มีร้านโปรด', 'กดรูปหัวใจในหน้าร้าน ร้านจะมาอยู่ที่นี่'),
      h('h2.section', {}, 'เมนูโปรด'), data.menus.length ? h('div.list.rows', {}, data.menus.map((m) => row('menus', m, `${m.name} · ${m.shop.name}${m.price === null ? '' : ` · ${baht(m.price)}`}`, !m.listed ? 'เมนูนี้เลิกขายแล้ว' : m.available ? '' : 'หมดชั่วคราว', m.listed ? `#/shop/${m.shop.id}` : null))) : blank('heart', 'ยังไม่มีเมนูโปรด', 'กดรูปหัวใจในหน้ารายละเอียดเมนู'),
    );
  };
  await draw();
  if (!alive()) return undefined;
  frame('profile', [header('รายการโปรดของฉัน', '#/profile'), box]);
  return undefined;
}

// ---- Reviews ----------------------------------------------------------------

async function reviews(alive, id) {
  const [shopData, first] = await Promise.all([get(`/shops/${id}`), api('GET', `/shops/${id}/reviews`)]);
  const list = h('div.list.rows');
  const more = h('div.row.end');
  let page = 1;
  const draw = ({ data, meta }) => {
    list.replaceChildren(...(data.length ? data.map((r) => h('article.item.review', {}, h('div.grow', {}, h('div.row.between', {}, stars(r.rating), h('span.muted', {}, r.date)), r.comment ? h('p', {}, r.comment) : null))) : [blank('star', 'ยังไม่มีรีวิว', 'รีวิวมาจากคนที่สั่งและรับอาหารจากร้านนี้แล้วเท่านั้น')]));
    const pages = Math.ceil(meta.total / meta.per_page);
    const go = (d) => (e) => busy(e.currentTarget, async () => { page += d; draw(await api('GET', `/shops/${id}/reviews?page=${page}`)); });
    more.replaceChildren(...(pages > 1 ? [h('button.btn.ghost', { type: 'button', disabled: page <= 1, onclick: go(-1) }, 'ก่อนหน้า'), `${page} / ${pages}`, h('button.btn.ghost', { type: 'button', disabled: page >= pages, onclick: go(1) }, 'ถัดไป')] : []));
  };
  draw(first);
  if (!alive()) return;
  frame('home', [header(`รีวิว ${shopData.name}`, `#/shop/${id}`), h('p.rating', {}, ratingText(shopData)), h('p.muted', {}, 'รีวิวจากผู้ที่สั่งและรับอาหารแล้ว ไม่แสดงชื่อผู้เขียน'), list, more]);
}

function reviewSection(o, redraw) {
  if (o.review) {
    return h('section.sect', {}, h('h2', {}, 'รีวิวของคุณ'), stars(o.review.rating), o.review.comment ? h('p', {}, o.review.comment) : null, o.review.hidden ? h('p.muted', {}, 'ผู้ดูแลซ่อนรีวิวนี้') : null);
  }
  const rating = h('select', { name: 'rating', required: true }, h('option', { value: '' }, 'เลือกคะแนน'), [5, 4, 3, 2, 1].map((n) => h('option', { value: n }, `${n} ดาว`)));
  const comment = h('textarea', { name: 'comment', maxlength: 500, rows: 3 });
  const button = h('button.btn.block', { type: 'submit' }, 'ส่งรีวิว');
  return h('section.sect', {}, h('h2', {}, 'ให้คะแนนร้าน'), h('form', { onsubmit: (e) => {
    e.preventDefault();
    busy(button, async () => {
      try { await post(`/orders/${o.id}/review`, { rating: Number(rating.value), comment: comment.value }); toast('ขอบคุณสำหรับรีวิว'); } finally { await redraw(); }
    });
  } }, h('label.field', {}, h('span', {}, 'คะแนน'), rating), h('label.field', {}, h('span', {}, 'ความคิดเห็น (ไม่บังคับ ไม่เกิน 500 ตัวอักษร)'), comment), h('p.muted', {}, 'รีวิวแสดงโดยไม่ระบุชื่อ ส่งแล้วแก้ไขไม่ได้ อย่าใส่ข้อมูลส่วนตัว'), button));
}

/** The crowd words keep their place while the shop is closed or not yet judged, so polling does not move rows. */
const crowdSlot = (s) => (s.is_open && crowdText(s.crowd)) || h('span.crowd.reserved', { 'aria-hidden': 'true' }, '\u00a0');

/** A shop as a list row: picture, name, the wait line, then rating and prices; the heart sits beside the link. */
const shopRow = (s) => h('div.shoprow', {}, h('a.item.shop' + (s.is_open ? '' : '.off'), { href: `#/shop/${s.id}` }, picture(s.image_url, s.name, 'pic', 'shop'), h('div.grow', {},
  h('h3', {}, s.name), waitLine(s), s.description ? h('p.muted.clamp', {}, s.description) : null,
  h('p.metaline', {}, s.review_count ? meta('star', `${Number(s.rating).toFixed(1)} (${s.review_count})`) : null, priceRange(s) ? h('span.price', {}, priceRange(s)) : null, crowdSlot(s)))),
heart('shops', s.id, s.name));

/** A search result: the shop, then the menus that matched as a strip of small pictures. */
const resultRow = (s) => h('a.item.stall.compact' + (s.is_open ? '' : '.off'), { href: `#/shop/${s.id}` }, picture(s.image_url, s.name, 'pic.sm', 'shop'), h('div.grow', {},
  h('h3', {}, s.name), waitLine(s), priceRange(s) ? h('p.metaline', {}, h('span.price', {}, priceRange(s))) : null,
  s.matched_menus?.length ? h('div.found', {}, s.matched_menus.map((m) => h('span.foundmenu', {}, picture(m.image_url, m.name, 'pic.xs', m.art), h('span', {}, m.name + (m.available ? '' : ' (หมด)'))))) : null));

/** The open shop with the shortest wait leads the list, with its dishes in a sideways strip (D47). */
const fastest = (shops) => shops.filter((s) => s.is_open && s.eta_minutes !== null).sort((a, b) => a.eta_minutes - b.eta_minutes || a.waiting - b.waiting)[0] || null;
const dishTile = (s, m, after) => h('button.dishtile', { type: 'button', onclick: () => foodDetail(s, m, after) }, picture(m.image_url, m.name, 'pic', m.art), h('span.name', {}, m.name), h('span.price', {}, baht(m.price)));

async function home(alive) {
  let category = '';
  const list = h('div.list.shops');
  const changed = changes();
  const courtBox = h('label.pick');
  const crowdCard = h('section.crowdcard', { 'aria-live': 'polite' });
  const courtsChanged = changes();
  const strips = new Map(); // shop id -> its dish strip, filled once while this page is open
  let leadId = null;
  const drawCourts = (courts) => {
    if (courts.length && court.get() && !courts.some((c) => c.id === court.get())) court.set(0); // closed or removed
    const chosen = courts.find((c) => c.id === court.get());
    const select = h('select', { name: 'food_court', onchange: (e) => busy(e.currentTarget, async () => { court.set(Number(e.target.value)); courtsChanged(null); await draw(); }) },
      h('option', { value: 0 }, 'ทุกโรงอาหาร'), courts.map((c) => h('option', { value: c.id, selected: c.id === court.get() }, `${c.name}${CROWD[c.crowd] ? ` · หนาแน่น${CROWD[c.crowd][0]}` : ''}`)));
    courtBox.replaceChildren(icon('pin'), h('span.vh', {}, 'รับอาหารที่'), select);
    crowdCard.replaceChildren(
      // replaceChildren is the DOM method: it takes nodes, not arrays.
      ...(chosen ? [h('div.row.between', {}, h('h2', {}, 'ความหนาแน่นตอนนี้'), h('span.muted', {}, `เปิด ${chosen.open_shops} จาก ${chosen.shops} ร้าน`)), crowdMeter(chosen.crowd), h('p.crowdline', {}, crowdText(chosen.crowd) || h('span.muted', {}, 'ยังประเมินไม่ได้'), chosen.location ? h('span.muted', {}, chosen.location) : null)]
        : [h('p.muted', {}, 'เลือกโรงอาหารด้านบนเพื่อดูว่าคนแน่นแค่ไหน ส่วนแต่ละร้านบอกคิวของตัวเองไว้ด้านล่าง')]));
  };
  const after = () => route();
  const lead = (s) => {
    // The strip has its height from the start (skeleton tiles), so the list under it never moves.
    if (!strips.has(s.id)) {
      const strip = h('div.dishrow', { role: 'group', 'aria-label': `เมนูจาก ${s.name}` }, [1, 2, 3].map(() => h('span.dishtile.skel', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i'))));
      strips.set(s.id, strip);
      get(`/shops/${s.id}/menus`).then((data) => {
        // Photos first: the food is what people choose by.
        const dishes = data.menus.filter((m) => m.available).sort((a, b) => Number(!a.image_url) - Number(!b.image_url)).slice(0, 8);
        strip.replaceChildren(...(dishes.length ? dishes.map((m) => dishTile(s, m, after)) : [h('p.muted', {}, 'ยังไม่มีเมนูพร้อมขาย')]));
      }).catch(() => strip.replaceChildren(h('p.muted', {}, 'โหลดเมนูไม่ได้ แตะชื่อร้านเพื่อดูเมนู')));
    }
    return h('section.lead', { 'aria-label': `ได้เร็วที่สุดตอนนี้: ${s.name}` }, h('p.eyebrow', {}, 'ได้เร็วที่สุดตอนนี้'), shopRow(s), strips.get(s.id));
  };
  const draw = async () => {
    const courts = await get('/food-courts');
    if (courtsChanged([courts, court.get()])) drawCourts(courts);
    const query = [courtQuery(), category ? `category=${encodeURIComponent(category)}` : ''].filter(Boolean).join('&');
    const shops = await get('/shops' + (query ? `?${query}` : ''));
    if (!changed(shops)) return;
    let first = shops.length > 1 ? fastest(shops) : null;
    // On a tie the shop already shown stays, so the top of the list does not swap under the reader.
    const shown = shops.find((s) => s.id === leadId && s.is_open);
    if (first && shown && shown.eta_minutes === first.eta_minutes) first = shown;
    leadId = first?.id ?? null;
    list.replaceChildren(...(shops.length ? [first ? lead(first) : null, ...shops.filter((s) => s !== first).map(shopRow)].filter(Boolean)
      : [blank('search', category ? `ยังไม่มีร้านที่ขาย${category}` : 'ยังไม่มีร้านในโรงอาหารนี้', category ? 'ลองหมวดอื่น หรือดูทุกหมวด' : 'ลองเลือกโรงอาหารอื่นด้านบน')]));
  };
  const [categories] = await Promise.all([get('/categories'), loadFavs()]);
  await draw();
  if (!alive()) return;
  // Round category tiles with the line icon of the kind of food (D47); the name is written under each.
  const cats = h('div.cats', { role: 'group', 'aria-label': 'หมวดหมู่' });
  const drawCats = () => cats.replaceChildren(...['', ...categories].map((c) => h('button.cat', { type: 'button', 'aria-pressed': String(c === category), 'aria-label': c ? `หมวด${c}` : 'ทุกหมวด', onclick: (e) => busy(e.currentTarget, async () => { category = c; await draw(); drawCats(); }) },
    h('span.catpic', { 'aria-hidden': 'true' }, icon(c ? kindOf(c) : 'all')), h('span', { 'aria-hidden': 'true' }, c || 'ทั้งหมด'))));
  drawCats();
  frame('home', [
    h('header.topbar.homebar', {}, h('p.brandline', {}, h('b.brand', {}, 'Q-im'), h('span', {}, 'สั่งก่อน เดินไปรับเมื่ออาหารเสร็จ')), me ? bell() : null),
    courtBox,
    h('a.searchbar', { href: '#/search' }, icon('search'), h('span', {}, 'ค้นหาเมนูหรือร้าน')),
    !me && config.dev_login ? demoLogin(route) : null,
    crowdCard,
    cats,
    h('h2.section', {}, 'ร้านในโรงอาหาร'), list,
    h('p.muted.footlinks', {}, infoLinks(),
      // Licences of the demo photos (Wikimedia Commons, D41): a plain page outside the app.
      h('a', { href: '../credits' }, 'เครดิตรูปภาพ')),
  ]);
  stop = poll(draw, 10000);
}

async function search(alive) {
  const results = h('div.list.rows', { 'aria-live': 'polite' });
  const count = h('p.muted.count');
  const input = h('input', { type: 'search', inputmode: 'search', enterkeyhint: 'search', autocomplete: 'off', 'aria-label': 'ค้นหาร้านหรือเมนู', placeholder: 'เช่น กะเพรา', maxlength: 100 });
  const open = h('input', { type: 'checkbox' });
  let timer = 0;
  let seq = 0;
  const run = async () => {
    const n = ++seq;
    const text = input.value.trim();
    count.textContent = '';
    if (!text) return results.replaceChildren(blank('search', 'พิมพ์ชื่อเมนูหรือชื่อร้าน', 'เช่น กะเพรา ก๋วยเตี๋ยว หรือชาเย็น'));
    results.replaceChildren(loading());
    try {
      const shops = await get(`/shops?q=${encodeURIComponent(text)}${open.checked ? '&open=1' : ''}${courtQuery() ? `&${courtQuery()}` : ''}`);
      if (n !== seq) return undefined;
      count.textContent = shops.length ? `พบ ${shops.length} ร้าน` : '';
      results.replaceChildren(...(shops.length ? shops.map(resultRow) : [blank('search', `ไม่พบ "${text}"`, open.checked ? 'ลองเอาเครื่องหมาย "เฉพาะร้านที่เปิดอยู่" ออก หรือใช้คำที่สั้นลง' : 'ลองใช้คำที่สั้นลง เช่น "กะเพรา" แทน "ข้าวกะเพราหมูสับ"')]));
    } catch (e) {
      if (n === seq) results.replaceChildren(failed(e, run));
    }
    return undefined;
  };
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 350); });
  open.addEventListener('change', run);
  if (!alive()) return;
  frame('search', [header('ค้นหา', '#/'), h('label.searchfield', {}, icon('search'), input), h('div.row.between', {}, h('label.check', {}, open, 'เฉพาะร้านที่เปิดอยู่'), count), results]);
  run();
  input.focus();
}

async function shop(alive, id) {
  const [s, data] = await Promise.all([get(`/shops/${id}`), get(`/shops/${id}/menus`), loadFavs()]);
  if (!alive()) return;
  const status = h('div');
  const drawStatus = (x) => status.replaceChildren(waitLine(x), h('p.metaline', {}, crowdSlot(x)));
  drawStatus(s);
  // A list, not a grid: name, words and price on the left, the food photo on the right, as menus are read.
  const menuCard = (m) => h('button.item.dish' + (m.available && s.is_open ? '' : '.off'), { type: 'button', disabled: !m.available, onclick: () => foodDetail(s, m) },
    h('div.grow', {}, h('h3', {}, m.name), m.description ? h('p.muted.clamp', {}, m.description) : null, h('p.dishfoot', {}, h('span.price', {}, baht(m.price)), m.available ? null : h('span.badge.bad', {}, 'หมด'), m.prep_minutes ? h('span.muted', {}, `${m.prep_minutes} นาที`) : null)),
    h('span.dishpic', {}, picture(m.image_url, m.name, 'pic', m.art), m.available ? h('span.add', { 'aria-hidden': 'true' }, icon('plus')) : null));
  const groups = [...data.categories, { id: null, name: 'อื่น ๆ' }].map((c) => [c, data.menus.filter((m) => m.category_id === c.id)]).filter(([, l]) => l.length);
  // Without a shop photo, the photo of one of its dishes heads the page instead of the drawn stall.
  const cover = s.image_url ? null : data.menus.find((m) => m.image_url && m.available);
  const hero = () => (cover ? picture(cover.image_url, `${cover.name} ร้าน ${s.name}`, 'hero', cover.art) : picture(s.image_url, s.name, 'hero', 'shop'));
  const render = () => frame('home', [header(s.name, '#/'), hero(), h('div.shophead', {}, status,
    h('p.muted', {}, s.food_court, s.location ? ` · ${s.location}` : ''), s.description ? h('p', {}, s.description) : null,
    h('div.row.between', {}, h('a.textlink', { href: `#/reviews/${s.id}` }, icon('star'), ratingText(s)), heart('shops', s.id))),
  groups.length ? groups.map(([c, l]) => h('section.menugroup', {}, h('h2.section', {}, c.name), h('div.list.rows', {}, l.map(menuCard))))
    : blank('orders', 'ร้านนี้ยังไม่มีเมนู', 'ลองกลับไปเลือกร้านอื่นในโรงอาหาร', h('a.btn.ghost', { href: '#/' }, 'ดูร้านอื่น'))]);
  render();
  shopView = { id: s.id, render };
  stop = poll(async () => drawStatus(await get(`/shops/${id}`)), 10000);
}
let shopView = null;

/** The food sheet; after() runs once something was added (the home page redraws to show the cart). */
function foodDetail(s, m, after) {
  return dialog(m.name, (close) => {
    let quantity = 1;
    const picked = new Map(m.option_groups.map((g) => [g.id, new Set(g.min_select > 0 && g.max_select === 1 ? [g.options[0]?.id] : [])]));
    const note = h('input', { maxlength: 255, enterkeyhint: 'done', placeholder: 'เช่น ไม่ใส่ผักชี' });
    const count = h('b', { 'aria-live': 'polite' }, '1');
    const button = h('button.btn.block', { type: 'submit', disabled: !s.is_open });
    const update = () => {
      count.textContent = String(quantity);
      let unit = Math.round(Number(m.price) * 100);
      for (const g of m.option_groups) for (const o of g.options) if (picked.get(g.id).has(o.id)) unit += Math.round(Number(o.price_delta) * 100);
      button.textContent = s.is_open ? `เพิ่มลงตะกร้า ${baht(unit * quantity / 100)}` : 'ร้านปิดรับออเดอร์';
    };
    const step = (d) => { quantity = Math.min(20, Math.max(1, quantity + d)); update(); };
    update();
    const rule = (g) => (g.min_select > 0 ? (g.max_select === 1 ? 'ต้องเลือก 1' : `ต้องเลือก ${g.min_select} ไม่เกิน ${g.max_select}`) : g.max_select > 1 ? `ไม่บังคับ เลือกได้ ${g.max_select}` : 'ไม่บังคับ');
    return h('form', { onsubmit: (e) => {
      e.preventDefault();
      for (const g of m.option_groups) {
        if (picked.get(g.id).size < g.min_select) return toast(`กรุณาเลือก ${g.name}`, 'bad');
      }
      return busy(button, async () => {
        if (!(await requireLogin())) return;
        await addToCart(s.id, { menu_id: m.id, quantity, note: note.value.trim() || null, option_ids: [...picked.values()].flatMap((x) => [...x]) });
        close(true);
        toast('เพิ่มลงตะกร้าแล้ว');
        if (shopView?.id === s.id && location.hash.startsWith('#/shop/')) shopView.render();
        else if (after) after();
      });
    } }, picture(m.image_url, m.name, 'hero', m.art),
    h('div.row.between.foodhead', {}, h('div', {}, h('span.bigprice', {}, baht(m.price)), m.prep_minutes ? h('span.muted', {}, ` · ทำประมาณ ${m.prep_minutes} นาที`) : null), heart('menus', m.id, m.name)),
    m.description ? h('p.muted', {}, m.description) : null,
    m.option_groups.map((g) => h('fieldset.optgroup', {}, h('legend', {}, g.name, h('span.muted', {}, rule(g))), g.options.map((o) => {
      const single = g.max_select === 1 && g.min_select === 1;
      const input = h('input', { type: single ? 'radio' : 'checkbox', name: `g${g.id}`, checked: picked.get(g.id).has(o.id), onchange: () => {
        const set = picked.get(g.id);
        if (single) set.clear();
        if (!input.checked) set.delete(o.id);
        else if (set.size >= g.max_select) { input.checked = false; toast(`เลือกได้ไม่เกิน ${g.max_select}`, 'bad'); } else set.add(o.id);
        update();
      } });
      return h('label.check', {}, input, h('span.grow', {}, o.name), Number(o.price_delta) ? h('span.muted', {}, '+' + baht(o.price_delta)) : null);
    }))),
    h('label.field', {}, h('span', {}, 'หมายเหตุถึงร้าน'), note),
    h('div.row.between.buyrow', {}, h('span', {}, 'จำนวน'), h('div.stepper', { role: 'group', 'aria-label': 'จำนวน' }, h('button.icon', { type: 'button', 'aria-label': 'ลดจำนวน', onclick: () => step(-1) }, icon('minus')), count, h('button.icon', { type: 'button', 'aria-label': 'เพิ่มจำนวน', onclick: () => step(1) }, icon('plus')))), button);
  });
}

// ---- Cart and checkout ------------------------------------------------------

const toInput = (i) => ({ menu_id: i.menu_id, quantity: i.quantity, note: i.note, option_ids: i.options.map((o) => o.id) });

async function addToCart(shopId, item) {
  const same = cart?.shop?.id === shopId;
  const items = same ? cart.items.map(toInput) : [];
  const twin = items.find((i) => i.menu_id === item.menu_id && i.note === item.note && String([...i.option_ids].sort()) === String([...item.option_ids].sort()));
  if (twin) twin.quantity = Math.min(20, twin.quantity + item.quantity);
  else items.push(item);
  try {
    cart = await put('/cart', { shop_id: shopId, items });
  } catch (e) {
    if (e.code !== 'CART_SHOP_CONFLICT') throw e;
    if (!(await confirmBox('เปลี่ยนร้าน?', `${e.message} ต้องการล้างตะกร้าและเริ่มใหม่กับร้านนี้หรือไม่`, 'ล้างและเริ่มใหม่', true))) throw new Error('ยังไม่ได้เพิ่มลงตะกร้า');
    cart = await put('/cart', { shop_id: shopId, items: [item], replace: true });
  }
}

// One key per quote, kept across reloads, so a retry after a lost response cannot order twice.
function checkoutKey(quote) {
  try {
    const saved = JSON.parse(sessionStorage.getItem('qim_checkout') || 'null');
    if (saved?.quote === quote) return saved.key;
  } catch (e) { /* fall through to a new key */ }
  const key = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  try { sessionStorage.setItem('qim_checkout', JSON.stringify({ quote, key })); } catch (e) { /* private mode */ }
  return key;
}
const forgetKey = () => { try { sessionStorage.removeItem('qim_checkout'); } catch (e) { /* private mode */ } };

async function cartPage(alive) {
  if (!me) return needLogin('cart');
  cart = await get('/cart');
  if (!alive()) return undefined;
  const change = (items) => async (e) => busy(e?.currentTarget, async () => {
    cart = await put('/cart', { shop_id: cart.shop?.id, items });
    draw();
  });
  const draw = () => {
    if (!cart.items.length) return frame('cart', [header('ตะกร้า', '#/'), blank('bag', 'ตะกร้ายังว่าง', 'เลือกเมนูจากร้านในโรงอาหาร แล้วกด "เพิ่มลงตะกร้า"', h('a.btn', { href: '#/' }, 'ดูร้านทั้งหมด'))], true);
    const inputs = cart.items.map(toInput);
    const replaceQty = (n, q) => change(q < 1 ? inputs.filter((_, i) => i !== n) : inputs.map((x, i) => (i === n ? { ...x, quantity: q } : x)));
    const blocked = cart.has_problems || !cart.shop.is_open;
    return frame('cart', h('div.cartpage', {}, header('ตะกร้า', `#/shop/${cart.shop.id}`), h('div.cartmain', {}, h('h2.section', {}, cart.shop.name),
      cart.shop.is_open ? null : h('p.notice.bad', {}, 'ร้านปิดรับออเดอร์อยู่ในขณะนี้'),
      h('div.list.rows', {}, cart.items.map((i, n) => h('div.item.cartline', {}, picture(i.image_url, i.name || 'เมนูที่ไม่มีแล้ว', 'pic', i.art), h('div.grow', {}, h('div.row.between', {}, h('h3', {}, i.name || 'เมนูที่ไม่มีแล้ว'), h('button.btn.quiet.danger.remove', { type: 'button', onclick: replaceQty(n, 0) }, 'ลบ')), i.options.length ? h('div.muted', {}, i.options.map((o) => o.name).join(', ')) : null, i.note ? h('div.muted', {}, 'หมายเหตุ: ', i.note) : null, i.problem ? h('p.notice.bad', {}, i.problem) : null,
        h('div.row.between', {}, h('span.price', {}, baht(i.line_total)), h('div.stepper', {}, h('button.icon', { type: 'button', 'aria-label': `ลดจำนวน ${i.name}`, onclick: replaceQty(n, i.quantity - 1) }, icon('minus')), h('b', {}, i.quantity), h('button.icon', { type: 'button', 'aria-label': `เพิ่มจำนวน ${i.name}`, disabled: i.quantity >= 20, onclick: replaceQty(n, i.quantity + 1) }, icon('plus')))))))),
      h('a.btn.quiet.addmore', { href: `#/shop/${cart.shop.id}` }, icon('plus'), 'เพิ่มเมนูจากร้านนี้')),
      h('aside.cartside', {},
      h('section.checkout', {}, h('div.row.between', {}, h('span.muted', {}, 'วิธีรับ'), h('b', {}, 'รับเองที่ร้าน')), paymentChoice(), h('div.total', {}, h('span', {}, 'ยอดรวม'), h('span.bigprice', {}, baht(cart.total)))),
        h('div.buybar', {}, h('button.btn.block', { type: 'button', disabled: blocked, onclick: (e) => checkout(e.currentTarget, draw) }, blocked ? 'ยังสั่งไม่ได้' : `ยืนยันออเดอร์ ${baht(cart.total)}`)))), true);
  };
  draw();
  return undefined;
}

let payWith = 'PAY_AT_STORE';
/** Online PromptPay through the payment gateway (D42); Stripe's smallest payment is 10 baht. */
const online = () => config.payment_mode === 'gateway';
const ONLINE_MIN = 10;
function paymentChoice() {
  if (online()) {
    const enough = Number(cart.total) >= ONLINE_MIN;
    if (!enough && payWith === 'STRIPE_PROMPTPAY') payWith = 'PAY_AT_STORE';
    if (payWith === 'PROMPTPAY') payWith = 'PAY_AT_STORE';
    const tile = (value, label, hint, disabled) => h('label.method', {}, h('input', { type: 'radio', name: 'payment_method', value, disabled, checked: payWith === value, onchange: () => { payWith = value; } }), h('span', {}, h('b', {}, label), h('span.muted', {}, hint)));
    return h('fieldset.methods', {}, h('legend', {}, 'วิธีชำระ'), h('div.methodlist', {}, tile('PAY_AT_STORE', 'ชำระที่ร้านตอนรับ', 'จ่ายเงินสดกับร้าน'),
      tile('STRIPE_PROMPTPAY', 'จ่ายออนไลน์ (PromptPay)', enough ? 'สแกนจ่ายทันทีหลังยืนยัน ออเดอร์ส่งถึงร้านเมื่อจ่ายสำเร็จ' : `จ่ายออนไลน์ได้ตั้งแต่ ${baht(ONLINE_MIN)}`, !enough)));
  }
  if (!cart.shop.promptpay) {
    payWith = 'PAY_AT_STORE';
    return h('div.row.between', {}, h('span.muted', {}, 'วิธีชำระ'), h('b', {}, 'ชำระที่ร้านตอนรับ'));
  }
  // Tiles as in the Figma payment screen; each is a real radio button with its own text.
  const option = (value, label, hint) => h('label.method', {}, h('input', { type: 'radio', name: 'payment_method', value, checked: payWith === value, onchange: () => { payWith = value; } }), h('span', {}, h('b', {}, label), h('span.muted', {}, hint)));
  return h('fieldset.methods', {}, h('legend', {}, 'วิธีชำระ'), h('div.methodlist', {}, option('PAY_AT_STORE', 'ชำระที่ร้านตอนรับ', 'จ่ายเงินสดกับร้าน'), option('PROMPTPAY', 'PromptPay', 'QR จะแสดงเมื่ออาหารพร้อม ร้านตรวจยอดแล้วยืนยันเอง')));
}

const checkout = (button, redraw) => busy(button, async () => {
  try {
    const order = await post('/orders', { idempotency_key: checkoutKey(cart.quote), quote: cart.quote, payment_method: online() || cart.shop.promptpay ? payWith : 'PAY_AT_STORE' });
    forgetKey();
    cart = await get('/cart').catch(() => null);
    location.hash = `#/order/${order.id}`;
  } catch (e) {
    if (['PRICE_CHANGED', 'ITEM_UNAVAILABLE', 'SHOP_CLOSED', 'CART_EMPTY', 'PAYMENT_METHOD_UNAVAILABLE', 'ONLINE_MINIMUM'].includes(e.code)) {
      forgetKey();
      cart = await get('/cart');
      redraw();
    }
    throw e;
  }
});

// ---- Orders -----------------------------------------------------------------

function needLogin(tab, hint) {
  if (config.dev_login) return frame(tab, [header('เข้าสู่ระบบ'), hint ? h('p.muted', {}, hint) : null, demoLogin(route)], true);
  frame(tab, [header('บัญชีลูกค้า'), blank('profile', loginUnavailable, null, h('a.btn', { href: '#/' }, 'ดูร้านและเมนู'))], true);
  return undefined;
}

const NO_ORDERS = {
  active: ['ไม่มีออเดอร์ที่รออยู่', 'สั่งจากร้านไหนก็ได้ในโรงอาหาร แล้วติดตามคิวได้ที่นี่'],
  completed: ['ยังไม่มีออเดอร์ที่รับแล้ว', 'ออเดอร์ที่รับอาหารแล้วจะเก็บไว้ที่นี่ พร้อมปุ่มรีวิวร้าน'],
  cancelled: ['ไม่มีออเดอร์ที่ถูกยกเลิก', ''],
};

async function orders(alive) {
  if (!me) return needLogin('orders');
  let scope = 'active';
  let page = 1;
  const list = h('div.list.rows');
  const chips = h('div.chips', { role: 'group', 'aria-label': 'ประเภทออเดอร์' });
  const more = h('div.row.end');
  const changed = changes();
  const draw = async () => {
    const { data, meta } = await api('GET', `/orders?scope=${scope}&page=${page}`);
    if (!changed([page, data, meta])) return;
    list.replaceChildren(...(data.length ? data.map((o) => h('a.item.orderrow', { href: `#/order/${o.id}` }, o.items[0] ? picture(o.items[0].image_url, o.items[0].name, 'pic.sm', o.items[0].art) : null, h('div.grow', {}, h('div.row.between', {}, h('h3', {}, o.shop.name), badge(o.status)), h('div.items', {}, o.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')), h('div.row.between', {}, h('span.muted.when', {}, o.queue ? `${queueNo(o.queue.number)} · ` : '', dateTime(o.created_at)), h('span.price', {}, baht(o.total)))))) : [blank('orders', NO_ORDERS[scope][0], NO_ORDERS[scope][1], scope === 'active' ? h('a.btn', { href: '#/' }, 'เลือกร้าน') : null)]));
    const pages = Math.ceil(meta.total / meta.per_page);
    const turnPage = (d) => (e) => busy(e.currentTarget, async () => { page += d; await draw(); });
    more.replaceChildren(...(pages > 1 ? [h('button.btn.ghost', { type: 'button', disabled: page <= 1, onclick: turnPage(-1) }, 'ก่อนหน้า'), `${page} / ${pages}`, h('button.btn.ghost', { type: 'button', disabled: page >= pages, onclick: turnPage(1) }, 'ถัดไป')] : []));
  };
  const drawChips = () => chips.replaceChildren(...[['active', 'กำลังดำเนินการ'], ['completed', 'สำเร็จ'], ['cancelled', 'ยกเลิก/ปฏิเสธ']].map(([k, label]) => h('button.chip', { type: 'button', 'aria-pressed': String(k === scope), onclick: (e) => busy(e.currentTarget, async () => { scope = k; page = 1; drawChips(); await draw(); }) }, label)));
  await draw();
  if (!alive()) return undefined;
  drawChips();
  frame('orders', [header('ออเดอร์ของฉัน', null, bell()), chips, list, more]);
  stop = poll(draw, 10000);
  return undefined;
}

async function order(alive, id) {
  if (!me) return needLogin('orders');
  let last = '';
  const box = h('div.trackpage');
  const draw = async () => {
    const o = await get(`/orders/${id}`);
    if (!alive()) return;
    const now = JSON.stringify(o);
    if (now === last) return;
    if (last && JSON.parse(last).status !== o.status) toast(STATUS[o.status][0]);
    last = now;
    box.replaceChildren(...tracking(o, draw));
    if (['COMPLETED', 'REJECTED', 'CANCELLED'].includes(o.status)) stop();
  };
  await draw();
  if (!alive()) return undefined;
  frame('orders', [header('ติดตามออเดอร์', '#/orders'), box], true);
  if (!/"status":"(COMPLETED|REJECTED|CANCELLED)"/.test(last.slice(0, 120))) stop = poll(draw, 6000);
  return undefined;
}

async function scanShopPickup(shopId) {
  const trackingHash = location.hash;
  let stopCamera = () => {};
  const code = await dialog('สแกน QR รับอาหารของร้าน', (close) => {
    const video = h('video.scan', { playsinline: true, muted: true, 'aria-label': 'ภาพจากกล้อง' });
    video.muted = true;
    const note = h('p.muted', { role: 'status' }, 'กำลังเปิดกล้อง…');
    const result = h('p.notice', { role: 'status', hidden: true });
    const read = (text) => {
      if (!video.isConnected) return;
      let key;
      try {
        const url = new URL(text);
        if (['https:', 'http:'].includes(url.protocol) && url.pathname.endsWith('/customer/')) {
          key = /^#\/pickup\/([0-9a-f]{32})$/.exec(url.hash)?.[1];
        }
      } catch (e) { /* not a link */ }
      if (key) {
        stopCamera();
        close(key);
      } else {
        result.hidden = false;
        const message = text?.startsWith('000201')
          ? 'นี่คือ QR สำหรับจ่ายเงิน กรุณาสแกนป้าย QR รับอาหารของร้าน'
          : text ? 'กรุณาสแกนป้าย QR รับอาหารของร้าน' : 'ไม่พบ QR ในรูป ลองเลือกรูปที่คมชัด';
        if (result.textContent !== message) result.textContent = message;
      }
    };
    const photo = h('input', { type: 'file', accept: 'image/*', onchange: async () => {
      try {
        if (photo.files[0]) read(await readPhoto(photo.files[0]));
      } catch (e) {
        read(null);
      } finally {
        photo.value = '';
      }
    } });
    camera(video, read).then((stop) => {
      stopCamera = stop;
      if (!video.isConnected) stop();
      else note.textContent = 'หันกล้องไปที่ QR รับอาหารตรงจุดรับของร้าน';
    }).catch((e) => {
      video.hidden = true;
      note.textContent = e.message;
    });
    return [video, note, h('label.field', {}, 'เลือกรูป QR รับอาหาร', photo), result];
  });
  stopCamera();
  if (code && location.hash === trackingHash) location.hash = `#/pickup/${code}?shop=${shopId}`;
}

async function shopPickup(alive, code) {
  if (!me) return needLogin('orders', pickupLoginHint);
  if (!/^[0-9a-f]{32}$/.test(code || '')) throw new Error('QR รับอาหารไม่ถูกต้อง กรุณาสแกนป้ายที่จุดรับอาหารอีกครั้ง');
  const expectedShop = new URLSearchParams(location.hash.split('?')[1]).get('shop');
  const panel = h('div');
  const changed = changes();
  let page = 1;
  const draw = async () => {
    const { data: { shop, orders }, meta } = await api('GET', `/pickup/${code}?page=${page}`);
    if (!alive() || !changed([shop, orders, meta])) return;
    if (expectedShop && expectedShop !== String(shop.id)) {
      panel.replaceChildren(blank('orders', 'QR นี้เป็นของอีกร้าน', 'กรุณาสแกน QR ที่จุดรับอาหารของร้านที่คุณสั่ง'));
      return;
    }
    const pages = Math.max(1, Math.ceil(meta.total / meta.per_page));
    if (page > pages) {
      page = pages;
      await draw();
      return;
    }
    const cards = orders.map((o) => {
      const paid = o.payment_status === 'PAID';
      return h('article.sect.stack', {},
        h('div.row.between', {}, h('h3', {}, o.queue ? queueNo(o.queue.number) : o.order_no), h('b.price', {}, baht(o.total))),
        h('p', {}, o.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')),
        h('p.muted', {}, o.order_no),
        h('p.notice', {}, paid ? 'ชำระแล้ว กดยืนยันเมื่อได้รับอาหาร' : 'กรุณาชำระเงินและรอร้านยืนยันยอด'),
        paid ? h('button.btn.block', { type: 'button', onclick: (e) => busy(e.currentTarget, async () => {
          await post(`/pickup/${code}/orders/${o.id}`);
          if (alive()) location.hash = `#/order/${o.id}`;
        }) }, 'ยืนยันว่าได้รับอาหารแล้ว') : h('a.btn.ghost.block', { href: `#/order/${o.id}` }, 'ดูออเดอร์และการชำระเงิน'));
    });
    const go = (delta) => (e) => busy(e.currentTarget, async () => { page += delta; await draw(); });
    panel.replaceChildren(h('div.stack.pickpage', {},
      h('h2', {}, shop.name),
      cards.length ? cards : blank('orders', 'ไม่มีออเดอร์พร้อมรับที่ร้านนี้', 'ตรวจสถานะออเดอร์หรือสแกน QR ของร้านที่สั่ง'),
      pages > 1 ? h('div.row.between', {},
        h('button.btn.ghost', { type: 'button', disabled: page === 1, onclick: go(-1) }, 'ก่อนหน้า'),
        `${page} / ${pages}`,
        h('button.btn.ghost', { type: 'button', disabled: page === pages, onclick: go(1) }, 'ถัดไป')) : null));
  };
  await draw();
  if (!alive()) return;
  frame('orders', [header('รับอาหาร', '#/orders'), panel], true);
  stop = poll(draw, 4000);
}

function tracking(o, redraw) {
  const closed = ['REJECTED', 'CANCELLED'].includes(o.status);
  const headline = {
    AWAITING_PAYMENT: ['รอชำระเงิน', 'สแกน QR เพื่อจ่าย ออเดอร์จะส่งถึงร้านเมื่อจ่ายสำเร็จ'],
    PENDING: ['รอร้านยืนยัน', 'ระบบจะออกคิวให้เมื่อร้านรับออเดอร์'],
    ACCEPTED: [null, o.ahead === null ? '' : o.ahead ? `มี ${o.ahead} คิวก่อนหน้า` : 'ถึงคิวของคุณแล้ว'],
    PREPARING: [null, o.ahead ? `ร้านกำลังทำ มี ${o.ahead} คิวก่อนหน้า` : 'ร้านกำลังทำอาหารของคุณ'],
    READY: [null, 'อาหารพร้อมแล้ว เดินไปรับได้เลย'],
    COMPLETED: [null, 'รับอาหารเรียบร้อย ขอให้อร่อย'],
    REJECTED: ['ร้านปฏิเสธออเดอร์', o.reason || ''],
    CANCELLED: ['ออเดอร์ถูกยกเลิก', o.reason || ''],
  }[o.status];
  // Accepting starts cooking at once; ACCEPTED is shown only for orders accepted before that change.
  const at = Object.fromEntries(o.timeline.map((t) => [t.status, t.at]));
  // Online PromptPay is paid first (D44): the order reaches the shop (PENDING) after the payment.
  const flow = [...(at.AWAITING_PAYMENT ? ['AWAITING_PAYMENT'] : []), 'PENDING', ...(o.status === 'ACCEPTED' ? ['ACCEPTED'] : []), 'PREPARING', 'READY', 'COMPLETED'];
  const paying = o.status === 'AWAITING_PAYMENT' && o.online_payment;
  const steps = closed ? o.timeline.map((t) => t.status) : flow;
  const cooking = ['ACCEPTED', 'PREPARING'].includes(o.status);
  return [
    paying ? onlinePayment(o, redraw) : null,
    // The queue ticket is the one bright thing on this page: the number with the wait beside it (D47).
    // While paying, the QR above is the one bright thing and the ticket stays quiet.
    h('section.ticket' + (closed ? '.bad' : paying ? '.quiet' : o.status === 'READY' ? '.ready' : ''), { 'aria-live': 'polite' },
      h('div.eyebrow', {}, !headline[0] && o.queue ? `คิวของคุณ · ${o.shop.name}` : o.shop.name), h('div.no' + (headline[0] ? '.words' : ''), {}, headline[0] || (o.queue ? queueNo(o.queue.number) : '')),
      closed ? null : h('div.etabox' + (cooking ? '' : '.reserved'), {}, h('b', {}, cooking ? eta(o.eta_minutes) : '\u00a0'), h('span', {}, 'ก่อนรับได้')), h('div.say', {}, headline[1])),
    // Every state of this box has the same lines, so what is below it stays where it is.
    closed ? null : h('section.sect.pickup', {}, h('h2', {}, 'รับอาหารที่ร้าน'),
      h('p.muted.hint' + (o.status === 'AWAITING_PAYMENT' ? '.reserved' : ''), {}, o.status === 'READY' ? 'สแกน QR ของร้านที่จุดรับ แล้วกดยืนยันเมื่อได้รับอาหาร' : o.status === 'COMPLETED' ? 'ส่งมอบอาหารเรียบร้อยแล้ว' : 'เมื่ออาหารพร้อม ให้สแกน QR ที่จุดรับอาหาร'),
      h('p.muted' + (['AWAITING_PAYMENT', 'COMPLETED'].includes(o.status) ? '.reserved' : ''), {}, 'สแกนไม่ได้ ให้แจ้งเลขออเดอร์เต็มกับร้าน'),
      h('div.orderno', {}, h('span.muted', {}, 'เลขออเดอร์'), h('b.code', {}, o.order_no))),
    !closed && (o.promptpay || o.payment_method === 'PROMPTPAY') ? promptpaySection(o) : null,
    o.online_payment && !paying ? onlinePayment(o, redraw) : null,
    h('section.sect', {}, h('h2', {}, 'สถานะ'), h('ol.steps', {}, steps.map((s) => h('li' + (at[s] ? '.done' : ''), { 'aria-current': s === o.status ? 'step' : null }, h('span', {}, STATUS[s][0]), at[s] ? h('span.muted', {}, time(at[s])) : null)))),
    h('section.sect', {}, h('h2', {}, 'รายการ'), h('div.lines', {}, o.items.map((i) => h('div.row.line', {}, picture(i.image_url, i.name, 'pic.sm', i.art), h('span.grow', {}, `${i.quantity} × ${i.name}`, i.options.length ? h('div.muted', {}, i.options.map((x) => x.name).join(', ')) : null, i.note ? h('div.muted', {}, 'หมายเหตุ: ', i.note) : null), h('span.price', {}, baht(i.line_total))))),
      h('div.total', {}, h('span', {}, 'ยอดรวม'), h('span', {}, baht(o.total))),
      h('p.muted.paidline', {}, o.payment_status === 'PAID' ? [icon('check'), `ชำระแล้ว · ${METHOD[o.payment_method]}`] : closed ? '' : o.payment_method === 'PROMPTPAY' ? 'เลือกจ่ายด้วย PromptPay เมื่ออาหารพร้อม' : o.payment_method === 'STRIPE_PROMPTPAY' ? 'เลือกจ่ายออนไลน์ด้วย PromptPay' : 'ชำระที่ร้านตอนรับอาหาร')),
    o.status === 'COMPLETED' ? reviewSection(o, redraw) : null,
    closed || o.status === 'COMPLETED' ? null : h('div.actionslot', {}, o.can_cancel ? h('button.btn.danger.ghost.block', { type: 'button', onclick: async (e) => {
      const button = e.currentTarget;
      if (await confirmBox('ยกเลิกออเดอร์?', 'ยกเลิกแล้วต้องสั่งใหม่', 'ยกเลิกออเดอร์', true)) {
        await busy(button, async () => { try { await post(`/orders/${o.id}/cancel`); } finally { await redraw(); } });
      }
    } }, 'ยกเลิกออเดอร์') : cooking ? h('p.muted', {}, 'ร้านรับออเดอร์แล้ว หากต้องการยกเลิกกรุณาติดต่อร้าน') : null),
    // Scanning the shop's QR comes after paying: with an unpaid payment QR on the page, the button does not float.
    o.status === 'READY' ? h('div.buybar' + (o.promptpay?.payload && o.payment_status !== 'PAID' ? '.still' : ''), {}, h('button.btn.block', { type: 'button', onclick: () => scanShopPickup(o.shop.id) }, 'สแกน QR รับอาหารของร้าน')) : null,
  ].filter(Boolean);
}

/**
 * Paying the shop by PromptPay: the section is there from the order on, with an empty frame of the size of the QR,
 * so neither the QR arriving nor the shop confirming the money moves the page.
 */
function promptpaySection(o) {
  const paid = o.payment_status === 'PAID';
  const qr = !paid && o.promptpay?.payload;
  const closedByShop = !paid && o.promptpay && !qr;
  const [hint, slot, note] = paid ? ['ได้รับเงินแล้ว ไม่ต้องจ่ายซ้ำ', 'ชำระแล้ว', 'ร้านยืนยันยอดเรียบร้อยแล้ว']
    : qr ? ['สแกนด้วยแอปธนาคาร ตรวจชื่อผู้รับและยอดก่อนโอน (QR นี้ไม่ใช่ QR รับอาหาร)', '', 'รอร้านตรวจสอบยอด การสแกนยังไม่ถือว่าชำระแล้ว']
      : closedByShop ? ['ตอนนี้ไม่มี QR สำหรับจ่ายเงิน', 'ไม่มี QR', 'ร้านปิดรับ PromptPay แล้ว กรุณาชำระที่ร้าน']
        : ['ยังไม่ต้องจ่ายตอนนี้', 'QR จะแสดงเมื่ออาหารพร้อม', 'ร้านเป็นผู้ตรวจยอดและยืนยันการรับเงินเอง'];
  return h('section.sect.pickup', {}, h('h2', {}, 'จ่ายเงินด้วย PromptPay'), h('p.muted.hint', {}, hint),
    qr ? qrImage(qr, 'QR จ่ายเงิน PromptPay') : h('div.qrslot', {}, paid ? icon('check') : null, h('span', {}, slot)),
    h('div.bigprice', {}, baht(o.promptpay?.amount ?? o.total)), h('p.notice' + (paid ? '.ok' : ''), {}, note));
}

/**
 * Online PromptPay (D42), as the Figma Payment_prompt screen: the QR in a light frame, the total, then the action.
 * Only the server decides that the order is paid (Stripe's webhook, or "check payment" asking Stripe); the page
 * keeps polling as before and shows the result.
 */
function onlinePayment(o, redraw) {
  const p = o.online_payment;
  const act = (path, body) => (e) => busy(e.currentTarget, async () => { try { await post(`/orders/${o.id}/${path}`, body); } finally { await redraw(); } });
  const toStore = h('button.btn.ghost.block', { type: 'button', onclick: async (e) => {
    const button = e.currentTarget;
    if (await confirmBox('เปลี่ยนเป็นจ่ายที่ร้าน?', 'QR ออนไลน์จะถูกยกเลิก ออเดอร์ส่งถึงร้านทันที แล้วจ่ายเงินสดกับร้านตอนรับอาหาร', 'เปลี่ยนเป็นจ่ายที่ร้าน')) {
      await act('payment-method', { payment_method: 'PAY_AT_STORE' })({ currentTarget: button });
    }
  } }, 'เปลี่ยนเป็นจ่ายที่ร้าน');
  const check = (cls = '.ghost') => h('button.btn.block' + cls, { type: 'button', onclick: act('online-payment/check') }, 'ตรวจสถานะการชำระ');
  const title = h('h2', {}, 'จ่ายออนไลน์ด้วย PromptPay');
  if (p.state === 'paid') {
    return h('section.sect.paybox', {}, title, h('p.notice.ok', { role: 'status' }, 'ชำระแล้วออนไลน์ ร้านไม่ต้องเก็บเงินอีก'), p.refund_due ? refundNote() : null);
  }
  if (p.state === 'closed') return p.refund_due ? h('section.sect.paybox', {}, title, refundNote()) : null;
  if (p.state === 'processing') {
    return h('section.sect.paybox', {}, title, h('p.notice', { role: 'status' }, 'ธนาคารกำลังดำเนินการ รอสักครู่'), check(''));
  }
  if (p.state === 'expired') {
    return h('section.sect.paybox', {}, title, h('p.notice', { role: 'status' }, 'หมดเวลาชำระเงิน ระบบกำลังยกเลิกออเดอร์ ถ้าจ่ายไปแล้วกดตรวจสถานะ'), check(''));
  }
  if (p.state === 'payable') {
    // Creating the QR at checkout failed: try again, or pay at the shop.
    return h('section.sect.paybox', {}, title, h('div.total', {}, h('span', {}, 'ยอดชำระ'), h('span.bigprice', {}, baht(o.total))),
      h('p.notice', { role: 'status' }, 'ยังสร้าง QR ไม่สำเร็จ'), h('button.btn.block', { type: 'button', onclick: act('online-payment') }, `สร้าง QR จ่าย ${baht(o.total)}`), toStore);
  }
  // state === 'qr': the countdown is the order's payment deadline; at zero the page asks the server again.
  const left = h('b', {});
  const frameBox = h('div.payqr', {}, h('div.payqr-head', {}, 'PromptPay'), qrImage(p.qr.data, `QR จ่ายเงิน PromptPay ยอด ${baht(o.total)}`));
  let asked = false;
  const tick = () => {
    const ms = new Date(p.qr.expires_at) - Date.now();
    if (!frameBox.isConnected && ms < 0) return false;
    if (ms <= 0) {
      left.textContent = 'หมดเวลาชำระเงิน';
      frameBox.classList.add('expired');
      if (!asked) { asked = true; setTimeout(() => redraw(), 1500); }
      return false;
    }
    const s = Math.ceil(ms / 1000);
    left.textContent = `จ่ายภายใน ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} นาที`;
    return true;
  };
  tick();
  const timer = setInterval(() => { if (!tick() || !document.body.contains(left)) clearInterval(timer); }, 1000);
  const save = h('button.btn.ghost.block', { type: 'button', onclick: () => {
    const url = qrCache.get(p.qr.data);
    if (!url) return;
    h('a', { href: url, download: `qim-promptpay-${o.order_no}.png` }).click();
  } }, 'บันทึกรูป QR');
  return h('section.sect.paybox', {}, title,
    h('p.muted', {}, 'สแกนด้วยแอปธนาคาร จ่ายแล้วระบบยืนยันให้อัตโนมัติ ไม่ต้องส่งสลิป ร้านจะเห็นออเดอร์เมื่อจ่ายสำเร็จ (QR นี้ไม่ใช่ QR รับอาหาร)'),
    frameBox, h('p.countdown', { 'aria-live': 'polite' }, left),
    h('div.total', {}, h('span', {}, 'ยอดชำระ'), h('span.bigprice', {}, baht(o.total))),
    check(''), save, toStore,
    p.qr.test_url ? h('p.muted', {}, 'โหมดทดสอบ: ', h('a', { href: p.qr.test_url, target: '_blank', rel: 'noopener noreferrer' }, 'เปิดหน้าทดสอบของ Stripe เพื่อจำลองการจ่าย')) : null);
}

const refundNote = () => h('p.notice', { role: 'status' }, 'ร้านปฏิเสธหรือยกเลิกออเดอร์นี้หลังจ่ายเงินออนไลน์ หรือเงินเข้าหลังหมดเวลา ร้านจะคืนเงินให้ทาง Stripe ซึ่งจะส่งอีเมลขอเลขบัญชีจากผู้ให้บริการ กรุณาติดต่อร้านถ้ายังไม่ได้รับเงินคืน');

/** Draws and caches the payment QR across tracking updates. */
const qrCache = new Map();
function qrImage(text, label) {
  const box = h('div.qr', { role: 'img', 'aria-label': label });
  const show = (src) => box.replaceChildren(h('img', { src, alt: '', width: 232, height: 232 }));
  if (qrCache.has(text)) {
    show(qrCache.get(text));
  } else {
    box.append(h('div.spinner', { 'aria-hidden': 'true' }));
    qrData(text, 600).then((src) => {
      qrCache.set(text, src);
      show(src);
    }).catch(() => box.replaceChildren(h('p.muted', {}, 'แสดง QR ไม่ได้ กรุณาลองใหม่')));
  }
  return box;
}

// ---- Profile ----------------------------------------------------------------

const rowLink = (href, iconName, text) => h('a.rowlink', { href }, icon(iconName), h('span.grow', {}, text));

async function profile() {
  if (!me) return needLogin('profile');
  frame('profile', [header('โปรไฟล์'), h('div.profilehead', {}, picture(null, me.display_name, 'pic.avatar'), h('h2', {}, me.display_name)),
    h('nav.rowlist', { 'aria-label': 'บัญชี' }, bell(true), rowLink('#/favorites', 'heart', 'รายการโปรดของฉัน'), rowLink('#/help', 'info', 'วิธีใช้งานและติดต่อ'),
      h('button.rowlink.danger', { type: 'button', onclick: (e) => busy(e.currentTarget, async () => {
        await post('/auth/logout');
        me = null;
        cart = null;
        location.hash = '#/';
      }) }, icon('logout'), h('span.grow', {}, 'ออกจากระบบ'))),
    h('section.sect', {}, h('h2', {}, 'ความเป็นส่วนตัว'), h('p', {}, 'Q-im ใช้ข้อมูลบัญชีเพื่อแสดงออเดอร์และแจ้งเตือนสถานะบนเว็บ ร้านเห็นข้อมูลที่ใช้จัดเตรียมและส่งมอบออเดอร์ เช่น รายการอาหารและหมายเหตุ'), h('p', {}, infoLinks()))]);
  return undefined;
}

async function help() {
  frame('profile', [header('วิธีใช้งาน', '#/profile'), h('section.sect', {}, h('ol.howto', {}, ['เลือกร้านและเมนู แล้วเพิ่มลงตะกร้า', 'ยืนยันออเดอร์และเลือกวิธีชำระเงิน', 'ร้านรับออเดอร์ ระบบออกหมายเลขคิวให้อัตโนมัติ', 'เมื่อสถานะเป็นพร้อมรับ เดินไปที่ร้านและชำระเงินหากยังไม่ได้จ่าย', 'สแกน QR ที่จุดรับอาหารของร้าน เลือกออเดอร์ แล้วกดยืนยันเมื่อได้รับอาหาร'].map((t) => h('li', {}, t))), h('p.muted', {}, 'เวลารอเป็นค่าประมาณ ต้องการแก้ไขหรือยกเลิกหลังร้านรับออเดอร์ กรุณาติดต่อร้านโดยตรง')), h('p', {}, infoLinks())]);
}

const infoLinks = () => ['privacy', 'faq', 'about'].map((k) => h('a.textlink', { href: `#/${k}` }, INFO[k][0]));
const info = (key) => async () => frame('profile', [header(INFO[key][0], '#/profile'), h('div.stack', {}, INFO[key][1]()), h('p', {}, infoLinks())]);
const privacy = info('privacy');
const faq = info('faq');
const about = info('about');

boot();
