<?php
declare(strict_types=1);

// Layout stability (D49) in a real headless browser, on a slow network without cache: the layout shift of the main
// pages stays at 0.05 or less, also while polling brings new order states. A page that redraws makes new elements,
// which the layout-shift measure does not count, so the headings and cards are also checked to stay where they were.
// Skipped, not passed, without Chrome or Edge.

use App\Support\Database;
use App\Support\Env;

require_once __DIR__ . '/browser.php';

$binary = Browser::find();
if ($binary === null) {
    T::skip('D49-shift', 'no Chrome or Edge; set CHROME_PATH');
    return;
}

$a = '/api/v1';
$live = Servers::start(8363, ['RATE_LIMIT_MULTIPLIER' => '1000', 'POLL_SECONDS' => '1']);
$s = Fixture::shop('shift');
$other = Fixture::shop('shift2');
Database::update('shops', $s['shop'], ['name' => 'ร้านอาหารตามสั่งป้าแดงสูตรดั้งเดิมประจำโรงอาหาร']);
$m = Fixture::login($live, 'merchant', $s['login']);
$m->patch("$a/merchant/shops/{$s['shop']}/settings", ['promptpay_phone' => '0812345678', 'promptpay_enabled' => true]);
$c = new Client($live);
$c->csrf = $c->post("$a/auth/dev", ['customer' => 'CUSTOMER_1'])['body']['data']['csrf'];
$cartWith = static fn (Client $who) => $who->put("$a/cart", ['shop_id' => $s['shop'], 'items' => [['menu_id' => $s['menu'], 'quantity' => 1]], 'replace' => true]);
$place = static function (string $method = 'PAY_AT_STORE') use ($a, $c, $cartWith): int {
    $cart = $cartWith($c);
    return $c->post("$a/orders", ['idempotency_key' => bin2hex(random_bytes(16)), 'quote' => $cart['body']['data']['quote'], 'payment_method' => $method])['body']['data']['id'];
};
$order = $place('PROMPTPAY');
[, $waiting] = Fixture::order($live, 'shift_wait', $s);
$cartWith($c);

$observer = <<<'JS'
window.qimShift = 0;
window.qimMoved = [];
new PerformanceObserver((list) => {
  for (const e of list.getEntries()) {
    if (e.hadRecentInput) continue;
    window.qimShift += e.value;
    for (const x of e.sources || []) if (x.node?.nodeType === 1) window.qimMoved.push(`${x.node.tagName}.${x.node.className} ${Math.round(x.previousRect.y)}>${Math.round(x.currentRect.y)}`);
  }
}).observe({ type: 'layout-shift', buffered: true });
JS;
/** Where the headings and cards are now: name => [top in the document, height]. */
$places = <<<'JS'
JSON.stringify(Object.fromEntries([
  ...[...document.querySelectorAll('.ticket')].map((e) => ['ticket', e]),
  ...[...document.querySelectorAll('.trackpage h2')].map((e) => ['heading ' + e.textContent, e]),
  ...[...document.querySelectorAll('.ocard')].map((e) => ['card ' + [...e.querySelectorAll('.muted')].map((x) => x.textContent).find((t) => /^QI/.test(t)), e]),
  ...[...document.querySelectorAll('.shoprow')].map((e) => ['shop ' + e.querySelector('h3').textContent, e]),
].map(([k, e]) => { const r = e.getBoundingClientRect(); return [k, [Math.round(r.top + scrollY), Math.round(r.height)]]; })))
JS;

$b = new Browser($binary, 9394);
$measured = static function (Browser $b, string $page): void {
    $value = round((float) $b->js('window.qimShift'), 4);
    echo "  shift $page = $value\n";
    T::ok($value <= 0.05, "$page: layout shift $value is at most 0.05", $b->js('JSON.stringify(window.qimMoved.slice(0, 6))'));
};
/** Compares two readings of $places; $keys: 'top', 'height' or both. */
$still = static function (array $before, array $after, array $what, string $label): void {
    $moved = [];
    foreach (array_intersect_key($after, $before) as $name => [$top, $height]) {
        if (in_array('top', $what, true) && abs($top - $before[$name][0]) > 1) {
            $moved[] = "$name top {$before[$name][0]} > $top";
        }
        if (in_array('height', $what, true) && abs($height - $before[$name][1]) > 1) {
            $moved[] = "$name height {$before[$name][1]} > $height";
        }
    }
    echo '  moved ' . $label . ' = ' . count($moved) . "\n";
    T::eq([], $moved, "$label: nothing moves or changes size");
};
$read = static fn (Browser $b): array => json_decode($b->js($places), true);
try {
    $b->send('Page.addScriptToEvaluateOnNewDocument', ['source' => $observer]);
    $b->send('Network.setCacheDisabled', ['cacheDisabled' => true]);
    $b->size(360, 740);
    $b->open("$live/customer/");
    $b->click('มินท์');
    $b->until("document.querySelector('[data-bell]')");
    $b->network(false, 150, 400000);
    foreach ([360 => 740, 1280 => 800] as $w => $h) {
        T::group("D49 layout shift of the main pages at $w px");
        $b->size($w, $h);
        foreach (['home' => ['#/', 'ร้านในโรงอาหาร'], 'search' => ['#/search', 'เฉพาะร้านที่เปิดอยู่'], 'shop' => ["#/shop/{$s['shop']}", "ข้าว"],
            'cart' => ['#/cart', 'ยืนยันออเดอร์'], 'orders' => ['#/orders', 'กำลังดำเนินการ'], 'tracking' => ["#/order/$order", 'รอร้านยืนยัน'], 'profile' => ['#/profile', 'รายการโปรดของฉัน']] as $page => [$hash, $text]) {
            $b->open("$live/customer/$hash");
            T::ok($b->sees($text, 30), "$page loaded");
            sleep(3);
            $measured($b, "$page $w");
        }
    }

    T::group('D49 layout shift while the home page polls');
    $b->size(360, 740);
    $b->open("$live/customer/#/");
    $b->sees('ร้านในโรงอาหาร', 30);
    sleep(3);
    $home = $read($b);
    $wait = (int) ($c->get("$a/shops/{$other['shop']}")['body']['data']['waiting'] ?? 0);
    // The queue counts accepted orders.
    $om = Fixture::login($live, 'merchant', $other['login']);
    for ($i = 0; $i < 3; $i++) {
        [, $crowd] = Fixture::order($live, "shift_crowd$i", $other);
        $om->post("$a/merchant/orders/$crowd/accept");
    }
    T::ok($b->sees('รอ ' . ($wait + 3) . ' คิว', 20), 'the new queue arrives by polling');
    sleep(1);
    $still($home, $read($b), ['height'], 'shop rows while the queue changes');
    $measured($b, 'home polling');

    T::group('D49 layout shift while the order state changes by polling');
    $b->open("$live/customer/#/order/$order");
    $b->sees('รอร้านยืนยัน', 30);
    sleep(3);
    $last = $read($b);
    foreach ([['accept', 'ร้านกำลังทำ'], ['ready', 'อาหารพร้อมแล้ว'], ['payment', 'ชำระแล้ว ·'], ['complete', 'ให้คะแนนร้าน']] as [$step, $text]) {
        $m->post("$a/merchant/orders/$order/$step", $step === 'complete' ? ['override_reason' => 'ทดสอบ'] : ($step === 'payment' ? ['method' => 'PROMPTPAY'] : null));
        T::ok($b->sees($text, 30), "$step arrives by polling");
        sleep(1);
        $now = $read($b);
        $still($last, $now, ['top'], "tracking after $step");
        $still(array_intersect_key($last, ['ticket' => 1]), $now, ['height'], "ticket after $step");
        $last = $now;
    }
    $measured($b, 'tracking polling');

    T::group('D49 layout shift of the shop board while it polls');
    [, $ready] = Fixture::order($live, 'shift_ready', $s);
    foreach (['accept', 'ready'] as $x) {
        $m->post("$a/merchant/orders/$ready/$x");
    }
    foreach ([1280 => 800, 360 => 740] as $w => $h) {
        $b->size($w, $h);
        $b->open("$live/merchant/");
        if ($b->until("document.querySelector('input[name=password]')", 4)) {
            $b->fill('input[name=login]', $s['login']);
            $b->fill('input[name=password]', Env::get('SEED_DEMO_PASSWORD'));
            $b->click('เข้าสู่ระบบ');
        }
        T::ok($b->until("document.querySelectorAll('.ocard').length >= 2", 30), "$w: board loaded");
        sleep(3);
        $measured($b, "board $w");
    }
    $b->size(1280, 800);
    $b->open("$live/merchant/");
    $b->until("document.querySelectorAll('.ocard').length >= 2", 30);
    sleep(3);
    $board = $read($b);
    Database::update('orders', $waiting, ['created_at' => gmdate('Y-m-d H:i:s', time() - 360), 'placed_at' => gmdate('Y-m-d H:i:s', time() - 360)]);
    T::ok($b->sees('รอยืนยันมา 6 นาที', 30), 'the late notice arrives by polling');
    $m->post("$a/merchant/orders/$ready/payment", ['method' => 'PAY_AT_STORE']);
    T::ok($b->sees('รอลูกค้าสแกน', 30), 'the paid state arrives by polling');
    sleep(1);
    $still($board, $read($b), ['top', 'height'], 'order cards after late and paid');
    $measured($b, 'board polling');
    T::eq([], $b->errors, 'no script errors, dialogs or CSP violations');
} finally {
    $b->close();
}
