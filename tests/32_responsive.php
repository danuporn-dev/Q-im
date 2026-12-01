<?php
declare(strict_types=1);

// Responsive rules of D49 in a real headless browser, measured instead of photographed: no sideways scrolling,
// tap targets of 44 px, 8 px between buttons, inputs of 16 px, text of 13 px, QR of 240 px, the main button within
// reach of the thumb, and the shop board (three columns on a tablet, one tab at a time below 768 px).
// Skipped, not passed, without Chrome or Edge.

use App\Support\Database;
use App\Support\Env;

require_once __DIR__ . '/browser.php';

$binary = Browser::find();
if ($binary === null) {
    T::skip('D49', 'no Chrome or Edge; set CHROME_PATH');
    return;
}

$a = '/api/v1';
$s = Fixture::shop('resp');
$long = 'ร้านอาหารตามสั่งป้าแดงสูตรดั้งเดิมประจำโรงอาหารคณะวิศวกรรมศาสตร์ ' . str_repeat('X', 40);
Database::update('shops', $s['shop'], ['name' => $long, 'description' => str_repeat('คำอธิบายร้านยาวมาก ', 8)]);
Database::update('menus', $s['menu'], ['name' => 'ข้าวกะเพราหมูสับไข่ดาวพิเศษจานใหญ่ ' . str_repeat('Y', 40), 'description' => str_repeat('คำอธิบายเมนูยาว ', 8)]);
$m = Fixture::login($base, 'merchant', $s['login']);
$m->patch("$a/merchant/shops/{$s['shop']}/settings", ['promptpay_phone' => '0812345678', 'promptpay_enabled' => true]);

$c = new Client($base);
$c->csrf = $c->post("$a/auth/dev", ['customer' => 'CUSTOMER_1'])['body']['data']['csrf'];
$cartWith = static fn (Client $who, array $shop) => $who->put("$a/cart", ['shop_id' => $shop['shop'], 'items' => [['menu_id' => $shop['menu'], 'quantity' => 2, 'option_ids' => [$shop['option']], 'note' => str_repeat('ไม่ใส่ผักชี ', 6)]], 'replace' => true]);
$place = static function (string $method = 'PAY_AT_STORE') use ($a, $c, $cartWith, $s): int {
    $cart = $cartWith($c, $s);
    return $c->post("$a/orders", ['idempotency_key' => bin2hex(random_bytes(16)), 'quote' => $cart['body']['data']['quote'], 'payment_method' => $method])['body']['data']['id'];
};
$move = static function (int $order, array $steps) use ($a, $m): void {
    foreach ($steps as $step) {
        $m->post("$a/merchant/orders/$order/$step");
    }
};
$done = $place();
$move($done, ['accept', 'ready', 'payment']);
$m->post("$a/merchant/orders/$done/complete", ['override_reason' => 'ทดสอบ']);
$ready = $place('PROMPTPAY');
$move($ready, ['accept', 'ready']);
$atShop = $place();
$move($atShop, ['accept', 'ready']);
$cooking = $place();
$move($cooking, ['accept']);
$pending = $place();
$c->put("$a/favorites/shops/{$s['shop']}", []);
$c->put("$a/favorites/menus/{$s['menu']}", []);
$code = $m->get("$a/merchant/shops/{$s['shop']}/pickup-code")['body']['data']['code'];
$cartWith($c, $s);

/** Everything wrong on the screen right now; an open dialog is measured instead of the page behind it. */
$audit = <<<'JS'
(() => {
  const root = document.querySelector('dialog[open]') || document.body;
  const bad = [];
  const doc = document.documentElement;
  if (innerWidth !== doc.clientWidth && innerWidth - doc.clientWidth > 20) bad.push(`layout viewport ${innerWidth} is wider than the screen`);
  if (doc.scrollWidth > doc.clientWidth) bad.push(`page scrolls sideways by ${doc.scrollWidth - doc.clientWidth}`);
  const name = (e) => e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : '') + ` "${(e.innerText || e.getAttribute('aria-label') || e.name || '').trim().slice(0, 30)}"`;
  const shown = (e) => e.checkVisibility({ visibilityProperty: true }) && !e.closest('.vh') && e.getBoundingClientRect().width > 0;
  for (const e of [root, ...root.querySelectorAll('*')]) {
    if (!shown(e)) continue;
    const style = getComputedStyle(e);
    // Category and dish strips of the home page swipe on purpose and show no scrollbar.
    if (['auto', 'scroll'].includes(style.overflowX) && e.scrollWidth > e.clientWidth + 1 && !e.matches('.cats, .dishrow, .tablewrap')) bad.push(`inner sideways scroll ${name(e)}`);
    if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(style.fontSize) < 13) bad.push(`text ${style.fontSize} ${name(e)}`);
  }
  for (const e of root.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, summary')) {
    // A radio or checkbox is tapped through its label.
    const target = ['checkbox', 'radio'].includes(e.type) ? e.closest('label') || e : e;
    if (!shown(target)) continue;
    const r = target.getBoundingClientRect();
    if (r.width < 43.5 || r.height < 43.5) bad.push(`small target ${Math.round(r.width)}x${Math.round(r.height)} ${name(target)}`);
    if (e.matches('input:not([type=checkbox]):not([type=radio]), select, textarea') && parseFloat(getComputedStyle(e).fontSize) < 16) bad.push(`input under 16px ${name(e)}`);
  }
  const buttons = [...root.querySelectorAll('.btn, .icon, .chip, .fav, .cat, .iconbtn, .dishtile, .method, .tabbar a, .boardtabs button, .side a')].filter(shown);
  buttons.forEach((x, i) => buttons.slice(i + 1).forEach((y) => {
    if (x.parentElement !== y.parentElement) return;
    const p = x.getBoundingClientRect();
    const q = y.getBoundingClientRect();
    const gap = Math.max(q.left - p.right, p.left - q.right, q.top - p.bottom, p.top - q.bottom);
    if (gap < 7.5) bad.push(`buttons ${gap.toFixed(1)}px apart ${name(x)} / ${name(y)}`);
  }));
  for (const img of root.querySelectorAll('.qr img')) {
    if (shown(img) && img.getBoundingClientRect().width < 240) bad.push(`QR ${Math.round(img.getBoundingClientRect().width)}px`);
  }
  return JSON.stringify([...new Set(bad)].slice(0, 12));
})()
JS;
/** The main button is on screen, in the lower half, and nothing lies over it. */
$thumb = <<<'JS'
(() => {
  const e = document.querySelector('.buybar .btn');
  if (!e) return 'no .buybar button';
  const r = e.getBoundingClientRect();
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  if (r.top < innerHeight / 2 || r.bottom > innerHeight) return `at ${Math.round(r.top)}-${Math.round(r.bottom)} of ${innerHeight}`;
  return e.contains(top) ? '' : 'covered by ' + top?.className;
})()
JS;

/** Scrolled to the middle of the screen, the whole QR is visible: no bar or button over its corners or centre. */
$clear = <<<'JS'
(() => {
  const img = document.querySelector('.qr img');
  img.scrollIntoView({ block: 'center' });
  const r = img.getBoundingClientRect();
  const bad = [[.02, .02], [.98, .02], [.5, .5], [.02, .98], [.98, .98], [.5, .98]]
    .map(([x, y]) => document.elementFromPoint(r.left + r.width * x, r.top + r.height * y)).filter((e) => e !== img);
  scrollTo(0, 0);
  return bad.length ? 'covered by ' + (bad[0]?.className || bad[0]?.tagName || 'outside the screen') : '';
})()
JS;

/**
 * Cart labels (D50). A label takes at most two lines; a label of the summary stays on one line even when its box is
 * squeezed to its min-content width, which is what Safari does to the legend of a fieldset laid out as a grid and what
 * a long neighbour does in a flex row.
 */
$labels = <<<'JS'
(() => {
  const lines = (e) => {
    const box = e.getBoundingClientRect();
    const tops = [];
    const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      if (!walk.currentNode.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(walk.currentNode);
      // Lines that a line clamp hides do not count.
      for (const r of range.getClientRects()) if (r.width && r.top + r.height / 2 < box.bottom) tops.push(r.top + r.height / 2);
    }
    let count = 0;
    let last = -99;
    for (const t of tops.sort((a, b) => a - b)) if (t - last > 10) { count++; last = t; }
    return count;
  };
  const bad = [];
  const say = (e, why) => { const s = getComputedStyle(e); bad.push(`"${e.innerText.trim().slice(0, 24)}" ${why}: ${Math.round(e.getBoundingClientRect().width)}px, white-space ${s.whiteSpace}, flex-shrink ${s.flexShrink}`); };
  const all = [...document.querySelectorAll('.cartpage .topbar h1, .cartpage h2, .cartpage h3, .cartpage .addmore, .cartpage .remove, .checkout legend, .checkout .row.between > *, .checkout .total > *, .method b, .buybar .btn')];
  for (const e of all) if (lines(e) > 2) say(e, `has ${lines(e)} lines`);
  for (const e of document.querySelectorAll('.checkout legend, .checkout .row.between > :first-child, .checkout .total > :first-child')) {
    const before = e.style.width;
    e.style.width = 'min-content';
    if (lines(e) !== 1) say(e, `breaks into ${lines(e)} lines when squeezed`);
    e.style.width = before;
  }
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth) bad.push('page scrolls sideways');
  return JSON.stringify([all.length >= 8 ? null : `only ${all.length} labels found`, ...bad].filter(Boolean));
})()
JS;
/** Scrolled to the end: every payment choice is whole, inside its box and clickable, and it and every note are above the button. */
$bottom = <<<'JS'
(() => {
  scrollTo(0, document.documentElement.scrollHeight);
  const button = document.querySelector('.buybar .btn').getBoundingClientRect();
  const box = document.querySelector('.checkout').getBoundingClientRect();
  const bad = [];
  const choices = [...document.querySelectorAll('.method')];
  choices.forEach((e, i) => {
    const r = e.getBoundingClientRect();
    if (r.bottom > button.top + .5) bad.push(`choice ${i + 1} ends at ${Math.round(r.bottom)}, button starts at ${Math.round(button.top)}`);
    if (r.top < 0) bad.push(`choice ${i + 1} starts above the screen`);
    if (r.top < box.top - .5 || r.bottom > box.bottom + .5) bad.push(`choice ${i + 1} spills out of the summary box`);
    if (!e.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 4))) bad.push(`choice ${i + 1} is covered at its lower edge`);
  });
  document.querySelectorAll('.cartline .grow > .muted').forEach((e) => { if (e.getBoundingClientRect().bottom > button.top + .5) bad.push(`note "${e.innerText.slice(0, 20)}" is not above the button`); });
  if (!document.querySelector('.cartline .grow > .muted')) bad.push('no note on the cart line');
  const total = document.querySelector('.checkout .total').getBoundingClientRect();
  if (total.bottom > button.top + .5) bad.push('the total is not above the button');
  const bar = document.querySelector('.tabbar').getBoundingClientRect();
  if (button.bottom > bar.top + .5) bad.push('the button runs into the tab bar');
  scrollTo(0, 0);
  return JSON.stringify(bad);
})()
JS;

$dialog = "document.querySelector('dialog')||document.createElement('i')";
$sizes = [[320, 568], [360, 740], [390, 844], [430, 932], [768, 1024], [1024, 768], [1440, 900]];
/** The two cart rules on one server and shop, at every size; $choices is the number of payment tiles expected. */
$cartRules = static function (Browser $b, string $url, int $choices, string $what) use ($sizes, $labels, $bottom): void {
    $wrong = [];
    $hidden = [];
    foreach ($sizes as [$w, $h]) {
        $b->size($w, $h);
        $b->open("$url/customer/#/cart");
        if (!$b->until("document.querySelector('.checkout') && !document.querySelector('.spinner') && document.querySelectorAll('.method').length === $choices")) {
            $wrong[] = "$w: cart with $choices choices never showed";
            continue;
        }
        $b->js('document.fonts.ready.then(() => 1)');
        foreach (json_decode($b->js($labels), true) as $problem) {
            $wrong[] = "$w: $problem";
        }
        foreach (json_decode($b->js($bottom), true) as $problem) {
            $hidden[] = "$w: $problem";
        }
    }
    T::eq([], array_slice($wrong, 0, 8), "$what: labels take at most two lines, summary labels never break, no sideways scroll");
    T::eq([], array_slice($hidden, 0, 8), "$what: at the end of the page the choices and notes are above the button");
};
$ready_ = "!document.querySelector('.spinner')";
$found = [];
$look = static function (Browser $b, string $page, int $width) use ($audit, &$found): void {
    usleep(120000);
    foreach (json_decode($b->js($audit), true) as $problem) {
        $found[$width][] = "$page: $problem";
    }
};

$b = new Browser($binary, 9393);
try {
    T::group('D49 customer pages at 320, 360, 390, 430, 768, 1024 and 1440 px');
    // Signed out: home with the demo sign-in, and a page that asks to sign in.
    foreach ($sizes as [$w, $h]) {
        $b->size($w, $h);
        $b->open("$base/customer/#/");
        $b->sees('ร้านในโรงอาหาร');
        $look($b, 'home signed out', $w);
        $b->open("$base/customer/#/orders");
        $b->sees('เข้าสู่ระบบ');
        $look($b, 'sign in', $w);
    }
    $b->open("$base/customer/#/");
    $b->click('มินท์');
    $b->until("document.querySelector('[data-bell]')");
    $pages = [
        'home' => ['#/', 'ร้านในโรงอาหาร'],
        'search' => ['#/search', 'เฉพาะร้านที่เปิดอยู่'],
        'shop' => ["#/shop/{$s['shop']}", 'ข้าวกะเพรา'],
        'cart' => ['#/cart', 'ยืนยันออเดอร์'],
        'orders' => ['#/orders', 'กำลังดำเนินการ'],
        'tracking pending' => ["#/order/$pending", 'รอร้านยืนยัน'],
        'tracking cooking' => ["#/order/$cooking", 'ร้านกำลังทำ'],
        'tracking ready with payment QR' => ["#/order/$ready", 'รอร้านตรวจสอบยอด'],
        'tracking ready to collect' => ["#/order/$atShop", 'อาหารพร้อมแล้ว'],
        'tracking completed with review form' => ["#/order/$done", 'ให้คะแนนร้าน'],
        'shop pickup' => ["#/pickup/$code", 'กรุณาชำระเงินและรอร้านยืนยันยอด'],
        'notifications' => ['#/notifications', 'อ่านแล้วทั้งหมด'],
        'profile' => ['#/profile', 'รายการโปรดของฉัน'],
        'favorites' => ['#/favorites', 'เมนูโปรด'],
        'reviews' => ["#/reviews/{$s['shop']}", 'รีวิวจากผู้ที่สั่ง'],
        'help' => ['#/help', 'เลือกร้านและเมนู'],
        'faq' => ['#/faq', 'ความเป็นส่วนตัว'],
    ];
    $thumbs = [];
    $covered = [];
    foreach ($sizes as [$w, $h]) {
        $b->size($w, $h);
        foreach ($pages as $page => [$hash, $text]) {
            $b->open("$base/customer/$hash");
            if (!$b->sees($text) || !$b->until($ready_)) {
                $found[$w][] = "$page never showed \"$text\"";
                continue;
            }
            if (str_contains($page, 'QR')) {
                $b->until("document.querySelector('.qr img')?.naturalWidth > 0");
            }
            if ($page === 'search') {
                $b->fill('input[type=search]', 'XXXX');
                $b->until("document.querySelector('.stall')");
            }
            $look($b, $page, $w);
            // On a wide screen the summary sits beside the lines instead (checked below).
            if (str_contains($page, 'payment QR') && ($why = $b->js($clear)) !== '') {
                $covered[] = "$w $page: $why";
            }
            if ($w <= 768 && ($page === 'cart' || $page === 'tracking ready to collect')) {
                if (($why = $b->js($thumb)) !== '') {
                    $thumbs[] = "$w $page: $why";
                }
            }
        }
        // Sheets: a dish, the scanner of the shop QR, a question before cancelling.
        $b->open("$base/customer/#/shop/{$s['shop']}");
        $b->click('ข้าวกะเพรา');
        $b->sees('เพิ่มลงตะกร้า');
        $look($b, 'food sheet', $w);
        if ($w < 600) {
            T::ok($b->until("Math.abs(document.querySelector('dialog').getBoundingClientRect().bottom - innerHeight) < 2", 2), "$w: dialogs are bottom sheets on a phone");
        }
        $b->open("$base/customer/#/order/$ready");
        $b->click('สแกน QR รับอาหารของร้าน');
        $b->sees('เลือกรูป QR รับอาหาร');
        $look($b, 'scan sheet', $w);
        $b->open("$base/customer/#/order/$pending");
        $b->click('ยกเลิกออเดอร์');
        $b->sees('ยกเลิกแล้วต้องสั่งใหม่');
        $look($b, 'confirm sheet', $w);
    }
    foreach ($sizes as [$w]) {
        T::eq([], $found[$w] ?? [], "customer pages at $w px: no sideways scroll, 44 px targets, 8 px apart, 16 px inputs, 13 px text, 240 px QR");
    }
    T::eq([], $thumbs, 'the main button of cart and ready order is within reach of the thumb');
    T::eq([], $covered, 'scrolled into view, nothing lies over any part of a payment QR');
    $b->size(740, 360);
    $found = [];
    foreach (['cart' => $pages['cart'], 'ready' => $pages['tracking ready with payment QR']] as $page => [$hash, $text]) {
        $b->open("$base/customer/$hash");
        $b->sees($text);
        $b->until($ready_);
        $look($b, "landscape $page", 740);
    }
    T::eq([], $found[740] ?? [], 'a phone turned sideways keeps the same rules');
    $b->size(768, 1024);
    $b->open("$base/customer/#/");
    $b->until($ready_);
    T::ok((int) $b->js("document.querySelector('.shell').getBoundingClientRect().width") <= 672, 'the content of a wide screen stays a readable column');
    foreach ([1024, 1440] as $w) {
        $b->size($w, 800);
        $b->open("$base/customer/#/cart");
        $b->sees('ยืนยันออเดอร์');
        $b->until($ready_);
        $two = json_decode($b->js("JSON.stringify((()=>{const m=document.querySelector('.cartmain').getBoundingClientRect(),s=document.querySelector('.cartside').getBoundingClientRect(),all=document.querySelector('.shell').getBoundingClientRect();return [s.left>=m.right,Math.abs(s.top-m.top)<2,all.width<=1024,Math.abs((all.left-document.body.getBoundingClientRect().left)-(document.body.getBoundingClientRect().right-all.right))<=1]})())"), true);
        T::eq([true, true, true, true], $two, "$w: cart in two columns, centred, not stretched");
    }

    T::group('D50 cart page: labels, payment choices and the confirm button');
    $cartRules($b, $base, 2, 'shop with PromptPay');
    // The home indicator of an iPhone: the page and the bars have to leave room for it.
    $b->send('Emulation.setSafeAreaInsetsOverride', ['insets' => ['bottom' => 34, 'bottomMax' => 34]]);
    $b->size(390, 844);
    $b->open("$base/customer/#/cart");
    $b->until("document.querySelector('.tabbar') && !document.querySelector('.spinner')");
    T::eq(34, (int) $b->js("parseFloat(getComputedStyle(document.querySelector('.tabbar')).paddingBottom)"), 'the safe area is emulated');
    $cartRules($b, $base, 2, 'with a 34 px safe area');
    $b->send('Emulation.setSafeAreaInsetsOverride', ['insets' => new stdClass()]);
    // A shop that takes no PromptPay shows the way of paying as a label and value row.
    $plain = Fixture::shop('plain');
    $cartWith($c, $plain);
    $cartRules($b, $base, 0, 'shop without PromptPay');
    $cartWith($c, $s);

    T::group('D49 online payment page (FakeGateway)');
    $fake = sys_get_temp_dir() . '/qim-fake-gateway-resp-' . Fixture::run() . '.json';
    @unlink($fake);
    $gw = Servers::start(8362, ['PAYMENT_MODE' => 'gateway', 'PAYMENT_GATEWAY' => 'fake', 'FAKE_GATEWAY_FILE' => $fake, 'STRIPE_WEBHOOK_SECRET' => 'whsec_test_' . bin2hex(random_bytes(16)),
        'STRIPE_SECRET_KEY' => 'sk_test_FAKE' . bin2hex(random_bytes(8)), 'RATE_LIMIT_MULTIPLIER' => '1000']);
    $cartWith($c, $s);
    $cartRules($b, $gw, 2, 'online payment cart');
    $b->size(360, 740);
    $b->open("$gw/customer/#/cart");
    $b->until("document.querySelector('input[value=STRIPE_PROMPTPAY]')");
    $found = [];
    $look($b, 'gateway cart', 360);
    $b->js("document.querySelector('input[value=STRIPE_PROMPTPAY]').click()");
    $b->click('ยืนยันออเดอร์');
    T::ok($b->sees('จ่ายภายใน') && $b->until("document.querySelector('.payqr .qr img')?.naturalWidth > 0"), 'payment QR shows');
    $online = (string) $b->js('location.hash');
    foreach ($sizes as [$w, $h]) {
        $b->size($w, $h);
        $b->open("$gw/customer/$online");
        $b->until("document.querySelector('.payqr .qr img')?.naturalWidth > 0");
        $found[$w] ??= [];
        $look($b, 'online payment', $w);
        T::eq([], $found[$w], "payment pages at $w px");
        T::eq('', $b->js($clear), "$w: nothing lies over the online payment QR");
    }

    T::group('D49 shop board on a tablet and a phone');
    $tabs = ['history' => 'ประวัติออเดอร์', 'menus' => 'เพิ่มเมนู', 'settings' => 'ทำพร้อมกันได้', 'reports' => 'ยอดขาย', 'reviews' => 'ดูได้อย่างเดียว'];
    $b->size(1024, 768);
    $b->open("$base/merchant/");
    $b->fill('input[name=login]', $s['login']);
    $b->fill('input[name=password]', Env::get('SEED_DEMO_PASSWORD'));
    $b->click('เข้าสู่ระบบ');
    $b->sees('พร้อมรับ');
    $columns = "JSON.stringify([...document.querySelectorAll('.board .col')].filter(e=>e.checkVisibility()).map(e=>{const r=e.getBoundingClientRect();return [Math.round(r.top),r.left>=0&&r.right<=innerWidth]}))";
    foreach ([[768, 1024], [1024, 768], [1440, 900]] as [$w, $h]) {
        $b->size($w, $h);
        $b->open("$base/merchant/");
        $b->until("document.querySelector('.ocard')");
        $cols = json_decode($b->js($columns), true);
        T::ok(count($cols) === 3 && count(array_unique(array_column($cols, 0))) === 1 && !in_array(false, array_column($cols, 1), true), "$w: three columns side by side on the screen", $cols);
        $found = [];
        $look($b, 'board', $w);
        T::eq('[]', $b->js("JSON.stringify([...document.querySelectorAll('.ocard .btn')].filter(e=>e.checkVisibility({visibilityProperty:true})&&e.getBoundingClientRect().height<55.5).map(e=>e.innerText))"), "$w: order buttons are 56 px tall for gloved hands");
        foreach ($tabs as $tab => $text) {
            $b->js("location.hash='#/$tab'");
            $b->sees($text);
            $b->until($ready_);
            $look($b, $tab, $w);
        }
        T::eq([], $found[$w] ?? [], "$w: shop pages");
    }
    foreach ([320, 360, 390, 430] as $w) {
        $b->size($w, 800);
        $b->open("$base/merchant/");
        $b->until("document.querySelector('.ocard')");
        T::eq(1, count(json_decode($b->js($columns), true)), "$w: one column at a time");
        $b->click('พร้อมรับ', "document.querySelector('.boardtabs')");
        T::ok($b->until("document.querySelector('.board .col.on').getAttribute('aria-label') === 'พร้อมรับ' && document.querySelector('.board .col.on .ocard').checkVisibility()", 3), "$w: a tab shows its column");
        $found = [];
        $look($b, 'board', $w);
        foreach ($tabs as $tab => $text) {
            $b->js("location.hash='#/$tab'");
            $b->sees($text);
            $b->until($ready_);
            $look($b, $tab, $w);
        }
        T::eq([], $found[$w] ?? [], "$w: shop pages");
    }
    $b->size(768, 1024);
    $b->js("location.hash='#/reports'");
    $b->sees('ช่วงวันที่เลือก');
    T::eq(1, $b->js("document.querySelectorAll('main .headline').length"), 'the report has one headline figure');
    T::eq([], $b->errors, 'no script errors, dialogs or CSP violations');
} finally {
    $b->close();
}
