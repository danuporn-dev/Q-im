<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Services\Audit;
use App\Services\Auth;
use App\Services\Catalog;
use App\Services\Images;
use App\Services\Inbox;
use App\Services\OnlinePayments;
use App\Services\OrderFlow;
use App\Services\Orders;
use App\Services\Reports;
use App\Services\Reviews;
use App\Services\ShopAdmin;
use App\Services\ShopPickup;
use App\Support\Input;
use App\Support\RateLimiter;
use App\Support\Request;

final class MerchantController
{
    public static function orders(Request $q, int $shopId): array
    {
        self::member($q, $shopId);
        $scope = $q->query('scope') === 'closed' ? 'closed' : 'active';
        [$page, $per, $offset] = $q->page($scope === 'active' ? 200 : 20);
        [$rows, $total] = Orders::ofShop($shopId, $scope, $per, $offset);
        return [$rows, 200, ['page' => $page, 'per_page' => $per, 'total' => $total]];
    }

    public static function order(Request $q, int $orderId): array
    {
        $user = Auth::user($q, 'merchant');
        $order = Orders::shopOrder($orderId);
        Auth::requireShop($user['id'], (int) $order['shop']['id'], 'ไม่พบออเดอร์');
        return [$order, 200];
    }

    public static function pickupCode(Request $q, int $shopId): array
    {
        self::member($q, $shopId);
        return [['code' => ShopPickup::code($shopId)], 200];
    }

    /** Handler for one state transition. */
    public static function transition(string $action): callable
    {
        return static function (Request $q, int $orderId) use ($action): array {
            $user = Auth::user($q, 'merchant');
            OrderFlow::byMerchant($user['id'], $orderId, $action, $q->json());
            return [Orders::shopOrder($orderId), 200];
        };
    }

    public static function payment(Request $q, int $orderId): array
    {
        $user = Auth::user($q, 'merchant');
        OrderFlow::confirmPayment($user['id'], $orderId, $q->json());
        return [Orders::shopOrder($orderId), 200];
    }

    public static function complete(Request $q, int $orderId): array
    {
        $user = Auth::user($q, 'merchant');
        OrderFlow::complete($user['id'], $orderId, $q->json());
        return [Orders::shopOrder($orderId), 200];
    }

    public static function reports(Request $q, int $shopId): array
    {
        self::member($q, $shopId);
        return [Reports::shop($shopId, $q->query('from'), $q->query('to')), 200];
    }

    public static function bell(Request $q, int $shopId): array
    {
        self::member($q, $shopId);
        return [Inbox::shopBell($shopId), 200];
    }

    /** Read only: there is no way for a shop to change or remove a review. */
    public static function reviews(Request $q, int $shopId): array
    {
        self::member($q, $shopId);
        [$page, $per, $offset] = $q->page(20);
        [$rows, $total] = Reviews::ofShop($shopId, $per, $offset);
        return [$rows, 200, ['page' => $page, 'per_page' => $per, 'total' => $total] + Reviews::summaries([$shopId])[$shopId]];
    }

    public static function settings(Request $q, int $shopId): array
    {
        self::member($q, $shopId);
        return [ShopAdmin::settings($shopId), 200];
    }

    public static function updateSettings(Request $q, int $shopId): array
    {
        $user = self::member($q, $shopId);
        return [ShopAdmin::updateSettings($user['id'], $shopId, $q->json()), 200];
    }

    public static function menus(Request $q, int $shopId): array
    {
        self::member($q, $shopId);
        return [Catalog::menus($shopId, true), 200];
    }

    public static function createMenu(Request $q, int $shopId): array
    {
        $user = self::member($q, $shopId);
        return [ShopAdmin::saveMenu($user['id'], $shopId, null, $q->json()), 201];
    }

    public static function updateMenu(Request $q, int $menuId): array
    {
        $user = Auth::user($q, 'merchant');
        $shopId = ShopAdmin::menuShop($menuId);
        Auth::requireShop($user['id'], $shopId, 'ไม่พบเมนู');
        return [ShopAdmin::saveMenu($user['id'], $shopId, $menuId, $q->json()), 200];
    }

    public static function createCategory(Request $q, int $shopId): array
    {
        $user = self::member($q, $shopId);
        return [ShopAdmin::saveCategory($user['id'], $shopId, null, $q->json()), 201];
    }

    public static function updateCategory(Request $q, int $shopId, int $id): array
    {
        $user = self::member($q, $shopId);
        return [ShopAdmin::saveCategory($user['id'], $shopId, $id, $q->json()), 200];
    }

    public static function upload(Request $q, int $shopId): array
    {
        $user = self::member($q, $shopId);
        RateLimiter::hit('upload', (string) $user['id'], 60, 3600);
        $key = Images::upload($_FILES['image'] ?? null, $shopId, $user['id']);
        Audit::log($user['id'], 'image.upload', 'shop', $shopId, ['image' => $key]);
        return [['image_url' => "image:$key"], 201];
    }

    public static function refunds(Request $q, int $shopId): array
    {
        self::member($q, $shopId);
        return [OnlinePayments::refunds($shopId), 200];
    }

    public static function refunded(Request $q, int $shopId, int $id): array
    {
        $user = self::member($q, $shopId);
        OnlinePayments::markRefunded($user['id'], $id, $shopId, Input::optionalText($q->json(), 'note', 'บันทึก', 300));
        return [OnlinePayments::refunds($shopId), 200];
    }

    private static function member(Request $q, int $shopId): array
    {
        $user = Auth::user($q, 'merchant');
        Auth::requireShop($user['id'], $shopId);
        return $user;
    }
}
