import { $, METHOD, STATUS, api, badge, baht, busy, changes, confirmBox, dateTime, dialog, empty, eta, failed, get, h, loading, picture, poll, post, put, queueNo, setCsrf, setPoll, time, toast, vendor } from './core.js';
import { INFO } from './info.js';

const app = $('#app');
let config = { liff_id: null, dev_login: false };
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
    if (config.liff_id) {
      // Loaded only when LINE is configured; the site still works without it.
      const liff = await import('./liff.js');
      const token = await liff.initLiff(config.liff_id);
      if (token) {
        // Always confirm who is using LINE now; an older session may belong to someone else.
        try {
          await post('/auth/line', { id_token: token });
          await loadMe();
        } catch (e) {
          if (!me && e.code === 'INVALID_IDENTITY') liff.renew();
          else if (!me) throw e;
        }
      }
    }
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
  if (config.liff_id) {
    const { login } = await import('./liff.js');
    login();
    return false;
  }
  if (!config.dev_login) {
    toast('กรุณาเปิดจากเมนูใน LINE', 'bad');
    return false;
  }
  return (await dialog('เข้าสู่ระบบสาธิต', (close) => demoLogin(() => close(true)))) === true;
}

// Both need the server to run with APP_ENV=development; /auth/dev does not exist otherwise.
let demoCode = ''; // kept for this page only, so switching customers does not ask again
const demoLogin = (done) => h('section.demologin.stack', {}, h('p.notice', {}, 'โหมดสาธิต ใช้แทน LINE Login แตะเพื่อเข้าเป็นลูกค้า'),
  config.demo_code_required ? h('label.field', {}, h('span', {}, 'รหัสเข้าชมการสาธิต'), h('input', { type: 'password', name: 'access_code', autocomplete: 'off', maxlength: 200, value: demoCode, oninput: (e) => { demoCode = e.target.value; } })) : null,
  Object.entries(config.demo_customers || {}).map(([key, name]) => h('button.btn.ghost.block', { type: 'button', onclick: (e) => busy(e.currentTarget, async () => {
    await post('/auth/dev', config.demo_code_required ? { customer: key, access_code: demoCode.trim() } : { customer: key });
    await loadMe();
    await done();
  }) }, `${name} (ลูกค้าสาธิต)`)));
const demoBar = () => (config.dev_login ? h('aside.demobar', { 'aria-label': 'โหมดสาธิต' }, h('strong', {}, 'โหมดสาธิต'), h('span', {}, me ? me.display_name : 'ไม่ใช่ LINE จริง'), me ? h('a', { href: '#/messages' }, 'จำลองข้อความ LINE') : null) : '');

// ---- Layout -----------------------------------------------------------------

/**
 * One line-icon set drawn for Q-im (24 px grid, 1.75 stroke, round ends), used everywhere instead of emoji and
 * symbol characters (D47). The food kinds match FoodArt::KINDS.
 */
const ICONS = {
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
  other: 'M12 4.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
};
function icon(name) {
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
    demoBar(),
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
  const routes = { '': home, search, shop, cart: cartPage, orders, order, profile, help, privacy, faq, about, favorites, reviews, notifications, ...(config.dev_login ? { messages } : {}) };
  const show = routes[page] || home;
  const alive = () => mine === turn;
  const load = async () => {
    frame(page === '' || page === 'shop' ? 'home' : page === 'order' ? 'orders' : page, loading(), true);
    try {
      await show(alive, id);
    } catch (e) {
      if (!alive()) return;
      if (e.status === 401) { me = null; cart = null; }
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
  s.is_open ? `เปิด · รอ ${s.waiting} คิว · ${eta(s.eta_minutes)}` : 'ปิดอยู่ ยังไม่รับออเดอร์');
// The chosen food court is only a convenience of this browser.
const court = {
  get: () => { try { return Number(localStorage.getItem('qim_court')) || 0; } catch (e) { return 0; } },
  set: (id) => { try { if (id) localStorage.setItem('qim_court', String(id)); else localStorage.removeItem('qim_court'); } catch (e) { /* private mode */ } },
};
const courtQuery = () => (court.get() ? `food_court_id=${court.get()}` : '');
const ratingText = (s) => (s.review_count ? `${Number(s.rating).toFixed(1)} จาก ${s.review_count} รีวิว` : 'ยังไม่มีรีวิว');
const stars = (n) => h('span.stars', { role: 'img', 'aria-label': `${n} จาก 5 ดาว` }, [1, 2, 3, 4, 5].map((k) => h('span' + (k <= n ? '.on' : ''), {}, icon('star'))));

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

/** A shop as a list row: picture, name, the wait line, then rating and prices; the heart sits beside the link. */
const shopRow = (s) => h('div.shoprow', {}, h('a.item.shop' + (s.is_open ? '' : '.off'), { href: `#/shop/${s.id}` }, picture(s.image_url, s.name, 'pic', 'shop'), h('div.grow', {},
  h('h3', {}, s.name), waitLine(s), s.description ? h('p.muted.clamp', {}, s.description) : null,
  h('p.metaline', {}, s.review_count ? meta('star', `${Number(s.rating).toFixed(1)} (${s.review_count})`) : null, priceRange(s) ? h('span.price', {}, priceRange(s)) : null, s.is_open ? crowdText(s.crowd) : null))),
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
  const menusOf = new Map(); // shop id -> promise of its menus, fetched once while this page is open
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
    const strip = h('div.dishrow', { role: 'group', 'aria-label': `เมนูจาก ${s.name}` });
    if (!menusOf.has(s.id)) menusOf.set(s.id, get(`/shops/${s.id}/menus`));
    menusOf.get(s.id).then((data) => {
      // Photos first: the food is what people choose by.
      const dishes = data.menus.filter((m) => m.available).sort((a, b) => Number(!a.image_url) - Number(!b.image_url)).slice(0, 8);
      if (dishes.length) strip.replaceChildren(...dishes.map((m) => dishTile(s, m, after))); else strip.remove();
    }).catch(() => strip.remove());
    return h('section.lead', { 'aria-label': `ได้เร็วที่สุดตอนนี้: ${s.name}` }, h('p.eyebrow', {}, 'ได้เร็วที่สุดตอนนี้'), shopRow(s), strip);
  };
  const draw = async () => {
    const courts = await get('/food-courts');
    if (courtsChanged([courts, court.get()])) drawCourts(courts);
    const query = [courtQuery(), category ? `category=${encodeURIComponent(category)}` : ''].filter(Boolean).join('&');
    const shops = await get('/shops' + (query ? `?${query}` : ''));
    if (!changed(shops)) return;
    const first = shops.length > 1 ? fastest(shops) : null;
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
    !me && config.dev_login && !config.liff_id ? demoLogin(route) : null,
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
  const input = h('input', { type: 'search', 'aria-label': 'ค้นหาร้านหรือเมนู', placeholder: 'เช่น กะเพรา', maxlength: 100 });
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
  const drawStatus = (x) => status.replaceChildren(waitLine(x), x.is_open && x.crowd ? h('p.metaline', {}, crowdText(x.crowd)) : '');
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
    const note = h('input', { maxlength: 255, placeholder: 'เช่น ไม่ใส่ผักชี' });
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
    return frame('cart', [header('ตะกร้า', `#/shop/${cart.shop.id}`), h('h2.section', {}, cart.shop.name),
      cart.shop.is_open ? null : h('p.notice.bad', {}, 'ร้านปิดรับออเดอร์อยู่ในขณะนี้'),
      h('div.list.rows', {}, cart.items.map((i, n) => h('div.item.cartline', {}, picture(i.image_url, i.name || 'เมนูที่ไม่มีแล้ว', 'pic', i.art), h('div.grow', {}, h('div.row.between', {}, h('h3', {}, i.name || 'เมนูที่ไม่มีแล้ว'), h('button.btn.quiet.danger.remove', { type: 'button', onclick: replaceQty(n, 0) }, 'ลบ')), i.options.length ? h('div.muted', {}, i.options.map((o) => o.name).join(', ')) : null, i.note ? h('div.muted', {}, 'หมายเหตุ: ', i.note) : null, i.problem ? h('p.notice.bad', {}, i.problem) : null,
        h('div.row.between', {}, h('span.price', {}, baht(i.line_total)), h('div.stepper', {}, h('button.icon', { type: 'button', 'aria-label': `ลดจำนวน ${i.name}`, onclick: replaceQty(n, i.quantity - 1) }, icon('minus')), h('b', {}, i.quantity), h('button.icon', { type: 'button', 'aria-label': `เพิ่มจำนวน ${i.name}`, disabled: i.quantity >= 20, onclick: replaceQty(n, i.quantity + 1) }, icon('plus')))))))),
      h('a.btn.quiet.addmore', { href: `#/shop/${cart.shop.id}` }, icon('plus'), 'เพิ่มเมนูจากร้านนี้'),
      h('section.checkout', {}, h('div.row.between', {}, h('span.muted', {}, 'วิธีรับ'), h('b', {}, 'รับเองที่ร้าน')), paymentChoice(), h('div.total', {}, h('span', {}, 'ยอดรวม'), h('span.bigprice', {}, baht(cart.total))),
        h('button.btn.block', { type: 'button', disabled: blocked, onclick: (e) => checkout(e.currentTarget, draw) }, blocked ? 'ยังสั่งไม่ได้' : `ยืนยันออเดอร์ ${baht(cart.total)}`))], true);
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
    return h('fieldset.methods', {}, h('legend', {}, 'วิธีชำระ'), tile('PAY_AT_STORE', 'ชำระที่ร้านตอนรับ', 'จ่ายเงินสดกับร้าน'),
      tile('STRIPE_PROMPTPAY', 'จ่ายออนไลน์ (PromptPay)', enough ? 'สแกนจ่ายทันทีหลังยืนยัน ออเดอร์ส่งถึงร้านเมื่อจ่ายสำเร็จ' : `จ่ายออนไลน์ได้ตั้งแต่ ${baht(ONLINE_MIN)}`, !enough));
  }
  if (!cart.shop.promptpay) {
    payWith = 'PAY_AT_STORE';
    return h('div.row.between', {}, h('span.muted', {}, 'วิธีชำระ'), h('b', {}, 'ชำระที่ร้านตอนรับ'));
  }
  // Tiles as in the Figma payment screen; each is a real radio button with its own text.
  const option = (value, label, hint) => h('label.method', {}, h('input', { type: 'radio', name: 'payment_method', value, checked: payWith === value, onchange: () => { payWith = value; } }), h('span', {}, h('b', {}, label), h('span.muted', {}, hint)));
  return h('fieldset.methods', {}, h('legend', {}, 'วิธีชำระ'), option('PAY_AT_STORE', 'ชำระที่ร้านตอนรับ', 'จ่ายเงินสดกับร้าน'), option('PROMPTPAY', 'PromptPay', 'QR จะแสดงเมื่ออาหารพร้อม ร้านตรวจยอดแล้วยืนยันเอง'));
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

function needLogin(tab) {
  if (config.dev_login && !config.liff_id) return frame(tab, [header('เข้าสู่ระบบ'), demoLogin(route)], true);
  frame(tab, [header('เข้าสู่ระบบ'), blank('profile', 'เข้าสู่ระบบก่อน', 'ต้องรู้ว่าใครสั่ง เพื่อออกคิวและแจ้งเมื่ออาหารพร้อม', h('button.btn', { type: 'button', onclick: async () => { if (await requireLogin()) route(); } }, config.liff_id ? 'เข้าสู่ระบบด้วย LINE' : 'เข้าสู่ระบบ'))], true);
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
    list.replaceChildren(...(data.length ? data.map((o) => h('a.item.orderrow', { href: `#/order/${o.id}` }, o.items[0] ? picture(o.items[0].image_url, o.items[0].name, 'pic.sm', o.items[0].art) : null, h('div.grow', {}, h('div.row.between', {}, h('h3', {}, o.shop.name), badge(o.status)), h('div', {}, o.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')), h('div.row.between', {}, h('span.muted', {}, o.queue ? `${queueNo(o.queue.number)} · ` : '', dateTime(o.created_at)), h('span.price', {}, baht(o.total)))))) : [blank('orders', NO_ORDERS[scope][0], NO_ORDERS[scope][1], scope === 'active' ? h('a.btn', { href: '#/' }, 'เลือกร้าน') : null)]));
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
    h('section.ticket' + (closed ? '.bad' : o.status === 'READY' ? '.ready' : ''), { 'aria-live': 'polite' },
      h('div.eyebrow', {}, !headline[0] && o.queue ? `คิวของคุณ · ${o.shop.name}` : o.shop.name), h('div.no' + (headline[0] ? '.words' : ''), {}, headline[0] || (o.queue ? queueNo(o.queue.number) : '')),
      cooking ? h('div.etabox', {}, h('b', {}, eta(o.eta_minutes)), h('span', {}, 'ก่อนรับได้')) : null, headline[1] ? h('div.say', {}, headline[1]) : null),
    closed ? null : h('section.sect.pickup', {},
      o.pickup?.qr ? [h('h2', {}, 'QR รับอาหาร'), h('p.muted', {}, 'ให้ร้านสแกนตอนรับอาหาร ใช้ได้ครั้งเดียว'), qrImage(o.pickup.qr, 'QR รับอาหาร')] : null,
      o.pickup?.expired ? h('p.notice', {}, 'QR หมดอายุแล้ว แจ้งเลขออเดอร์ด้านล่างกับร้าน') : null,
      o.pickup?.unavailable ? h('p.notice', { role: 'alert' }, 'แสดง QR รับอาหารไม่ได้ในขณะนี้ แจ้งเลขออเดอร์ด้านล่างกับร้าน') : null,
      ['PENDING', 'ACCEPTED', 'PREPARING'].includes(o.status) ? h('p.muted', {}, 'QR รับอาหารจะแสดงเมื่ออาหารพร้อม') : null,
      h('div.orderno', {}, h('span.muted', {}, 'เลขออเดอร์'), h('b.code', {}, o.order_no))),
    o.promptpay ? h('section.sect.pickup', {}, h('h2', {}, 'จ่ายเงินด้วย PromptPay'), o.promptpay.payload
      ? [h('p.muted', {}, 'สแกนด้วยแอปธนาคาร ตรวจชื่อผู้รับและยอดก่อนโอน (QR นี้ไม่ใช่ QR รับอาหาร)'), qrImage(o.promptpay.payload, 'QR จ่ายเงิน PromptPay'), h('div.bigprice', {}, baht(o.promptpay.amount)), h('p.notice', {}, 'รอร้านตรวจสอบยอด การสแกนยังไม่ถือว่าชำระแล้ว')]
      : h('p.notice', {}, 'ร้านปิดรับ PromptPay แล้ว กรุณาชำระที่ร้าน')) : null,
    o.online_payment && !paying ? onlinePayment(o, redraw) : null,
    h('section.sect', {}, h('h2', {}, 'สถานะ'), h('ol.steps', {}, steps.map((s) => h('li' + (at[s] ? '.done' : ''), { 'aria-current': s === o.status ? 'step' : null }, h('span', {}, STATUS[s][0]), at[s] ? h('span.muted', {}, time(at[s])) : null)))),
    h('section.sect', {}, h('h2', {}, 'รายการ'), h('div.lines', {}, o.items.map((i) => h('div.row.line', {}, picture(i.image_url, i.name, 'pic.sm', i.art), h('span.grow', {}, `${i.quantity} × ${i.name}`, i.options.length ? h('div.muted', {}, i.options.map((x) => x.name).join(', ')) : null, i.note ? h('div.muted', {}, 'หมายเหตุ: ', i.note) : null), h('span.price', {}, baht(i.line_total))))),
      h('div.total', {}, h('span', {}, 'ยอดรวม'), h('span', {}, baht(o.total))),
      h('p.muted.paidline', {}, o.payment_status === 'PAID' ? [icon('check'), `ชำระแล้ว · ${METHOD[o.payment_method]}`] : closed ? '' : o.payment_method === 'PROMPTPAY' ? 'เลือกจ่ายด้วย PromptPay เมื่ออาหารพร้อม' : o.payment_method === 'STRIPE_PROMPTPAY' ? 'เลือกจ่ายออนไลน์ด้วย PromptPay' : 'ชำระที่ร้านตอนรับอาหาร')),
    o.status === 'COMPLETED' ? reviewSection(o, redraw) : null,
    o.can_cancel ? h('button.btn.danger.ghost.block', { type: 'button', onclick: async (e) => {
      const button = e.currentTarget;
      if (await confirmBox('ยกเลิกออเดอร์?', 'ยกเลิกแล้วต้องสั่งใหม่', 'ยกเลิกออเดอร์', true)) {
        await busy(button, async () => { try { await post(`/orders/${o.id}/cancel`); } finally { await redraw(); } });
      }
    } }, 'ยกเลิกออเดอร์') : cooking ? h('p.muted', {}, 'ร้านรับออเดอร์แล้ว หากต้องการยกเลิกกรุณาติดต่อร้าน') : null,
  ].filter(Boolean);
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

/** Draws one QR code: the single-use pickup token, or the PromptPay text. */
const qrCache = new Map();
function qrImage(text, label) {
  const box = h('div.qr', { role: 'img', 'aria-label': label });
  const show = (src) => box.replaceChildren(h('img', { src, alt: '', width: 232, height: 232 }));
  if (qrCache.has(text)) {
    show(qrCache.get(text));
  } else {
    box.append(h('div.spinner', { 'aria-hidden': 'true' }));
    vendor('qrcode.js', 'qrcode').then((qrcode) => {
      const qr = qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      // 232 px wide whatever the size of the code, so it scans from a phone held at arm's length.
      const cell = Math.max(2, Math.floor(232 / (qr.getModuleCount() + 8)));
      qrCache.set(text, qr.createDataURL(cell, cell * 4));
      show(qrCache.get(text));
    }).catch(() => box.replaceChildren(h('p.muted', {}, 'แสดง QR ไม่ได้ แจ้งเลขออเดอร์ด้านล่างกับร้าน')));
  }
  return box;
}

// ---- Profile ----------------------------------------------------------------

const rowLink = (href, iconName, text) => h('a.rowlink', { href }, icon(iconName), h('span.grow', {}, text));

async function profile() {
  if (!me) return needLogin('profile');
  frame('profile', [header('โปรไฟล์'), h('div.profilehead', {}, picture(me.avatar_url, me.display_name, 'pic.avatar'), h('h2', {}, me.display_name)),
    h('nav.rowlist', { 'aria-label': 'บัญชี' }, bell(true), rowLink('#/favorites', 'heart', 'รายการโปรดของฉัน'), rowLink('#/help', 'info', 'วิธีใช้งานและติดต่อ'),
      h('button.rowlink.danger', { type: 'button', onclick: (e) => busy(e.currentTarget, async () => {
        await post('/auth/logout');
        if (config.liff_id) { const { logout } = await import('./liff.js'); logout(); }
        me = null;
        cart = null;
        location.hash = '#/';
      }) }, icon('logout'), h('span.grow', {}, 'ออกจากระบบ'))),
    h('section.sect', {}, h('h2', {}, 'ความเป็นส่วนตัว'), h('p', {}, 'Q-im เก็บรหัสผู้ใช้ LINE ชื่อ และรูปโปรไฟล์ เพื่อระบุตัวตนและแจ้งสถานะออเดอร์ ร้านเห็นเพียงรายการอาหารและหมายเหตุที่คุณเขียน ประวัติออเดอร์เก็บไว้เพื่อการตรวจสอบและรายงาน'), h('p', {}, infoLinks()))]);
  return undefined;
}

async function help() {
  frame('profile', [header('วิธีใช้งาน', '#/profile'), h('section.sect', {}, h('ol.howto', {}, ['เลือกร้านและเมนู แล้วเพิ่มลงตะกร้า', 'ยืนยันออเดอร์ ยังไม่ต้องจ่ายเงิน', 'ร้านรับออเดอร์ ระบบออกหมายเลขคิวให้อัตโนมัติ', 'เมื่อสถานะเป็นพร้อมรับ เดินไปที่ร้าน', 'เมื่อพร้อมรับ ให้ร้านสแกน QR รับอาหาร ชำระเงิน แล้วรับอาหาร'].map((t) => h('li', {}, t))), h('p.muted', {}, 'เวลารอเป็นค่าประมาณ ต้องการแก้ไขหรือยกเลิกหลังร้านรับออเดอร์ กรุณาติดต่อร้านโดยตรง')), h('p', {}, infoLinks())]);
}

const infoLinks = () => ['privacy', 'faq', 'about'].map((k) => h('a.textlink', { href: `#/${k}` }, INFO[k][0]));
const info = (key) => async () => frame('profile', [header(INFO[key][0], '#/profile'), h('div.stack', {}, INFO[key][1]()), h('p', {}, infoLinks())]);
const privacy = info('privacy');
const faq = info('faq');
const about = info('about');

/** Demo only: the outbox of this customer as a chat. Nothing is sent to LINE. */
async function messages(alive) {
  if (!me) return needLogin('orders');
  const box = h('div.chat', { 'aria-live': 'polite' });
  const changed = changes();
  const draw = async () => {
    const list = await get('/dev/messages');
    if (!changed(list)) return;
    box.replaceChildren(...(list.length ? list.map((m) => h('article.bubble', {}, h('p', {}, m.text), h('a', { href: `#/order/${m.order_id}` }, 'ดูออเดอร์'), h('div.muted', {}, time(m.created_at), ' · จำลอง ยังไม่ได้ส่ง'))) : [empty('ยังไม่มีข้อความ ระบบจะเตรียมข้อความเมื่อร้านรับออเดอร์และเมื่ออาหารพร้อม')]));
    if (alive()) scrollTo(0, document.body.scrollHeight);
  };
  await draw();
  if (!alive()) return undefined;
  frame('orders', [header('จำลองข้อความ LINE', '#/orders'), h('p.notice', {}, 'ภาพจำลองเพื่อการสาธิต ไม่ได้ส่งผ่าน LINE จริง แสดงข้อความที่ระบบเตรียมไว้ให้ลูกค้าเมื่อเชื่อมต่อ LINE แล้ว'), box], true);
  stop = poll(draw, 6000);
  return undefined;
}

boot();
