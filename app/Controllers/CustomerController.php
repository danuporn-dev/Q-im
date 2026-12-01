<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Services\Auth;
use App\Services\Cart;
use App\Services\Favorites;
use App\Services\Inbox;
use App\Services\OnlinePayments;
use App\Services\Reviews;
use App\Services\OrderFlow;
use App\Services\Orders;
use App\Services\ShopPickup;
use App\Support\HttpError;
use App\Support\RateLimiter;
use App\Support\Request;

final class CustomerController
{
    public static function cart(Request $q): array
    {
        return [Cart::view(Auth::user($q, 'customer')['id']), 200];
    }

    public static function updateCart(Request $q): array
    {
        return [Cart::replace(Auth::user($q, 'customer')['id'], $q->json()), 200];
    }

    public static function checkout(Request $q): array
    {
        $user = Auth::user($q, 'customer');
        RateLimiter::hit('checkout', (string) $user['id'], 20, 60);
        $in = $q->json();
        $key = $in['idempotency_key'] ?? '';
        $quote = $in['quote'] ?? '';
        if (!is_string($key) || !preg_match('/^[A-Za-z0-9-]{16,64}$/D', $key) || !is_string($quote) || $quote === '') {
            throw HttpError::invalid('ข้อมูลยืนยันออเดอร์ไม่ครบ');
        }
        $method = $in['payment_method'] ?? 'PAY_AT_STORE';
        if (!in_array($method, Orders::paymentMethods(), true)) {
            throw HttpError::invalid('วิธีชำระไม่ถูกต้อง', ['field' => 'payment_method']);
        }
        [$id, $created] = Orders::create($user['id'], $key, $quote, $method);
        if ($method === OnlinePayments::METHOD) {
            // Pay at checkout (D44): the QR comes with the answer. If Stripe fails now, the order page offers to try
            // again or to pay at the shop; the order itself is saved either way.
            try {
                OnlinePayments::start($user['id'], $id);
            } catch (HttpError) {
            }
        }
        return [Orders::customerOrder($user['id'], $id), $created ? 201 : 200];
    }

    /** Shows the PromptPay QR of an order paid online (D42, D44), creating the PaymentIntent the first time. */
    public static function onlinePayment(Request $q, int $id): array
    {
        $user = Auth::user($q, 'customer');
        RateLimiter::hit('online-payment', (string) $user['id'], 20, 600);
        OnlinePayments::start($user['id'], $id);
        return [Orders::customerOrder($user['id'], $id), 200];
    }

    /** Asks Stripe for the payment state now, instead of waiting for the webhook. */
    public static function checkPayment(Request $q, int $id): array
    {
        $user = Auth::user($q, 'customer');
        RateLimiter::hit('payment-check', (string) $user['id'], 12, 60);
        OnlinePayments::check($user['id'], $id);
        return [Orders::customerOrder($user['id'], $id), 200];
    }

    /** From online payment back to paying at the shop; the only change of method a customer can make. */
    public static function paymentMethod(Request $q, int $id): array
    {
        $user = Auth::user($q, 'customer');
        RateLimiter::hit('payment-method', (string) $user['id'], 10, 600);
        if (($q->json()['payment_method'] ?? null) !== 'PAY_AT_STORE') {
            throw HttpError::invalid('เปลี่ยนได้เฉพาะเป็นจ่ายที่ร้าน', ['field' => 'payment_method']);
        }
        OnlinePayments::switchToStore($user['id'], $id);
        return [Orders::customerOrder($user['id'], $id), 200];
    }

    public static function orders(Request $q): array
    {
        $user = Auth::user($q, 'customer');
        [$page, $per, $offset] = $q->page(20);
        [$rows, $total] = Orders::ofCustomer($user['id'], $q->query('scope'), $per, $offset);
        return [$rows, 200, ['page' => $page, 'per_page' => $per, 'total' => $total]];
    }

    public static function order(Request $q, int $id): array
    {
        return [Orders::customerOrder(Auth::user($q, 'customer')['id'], $id), 200];
    }

    public static function pickupOrders(Request $q, string $key): array
    {
        $user = Auth::user($q, 'customer');
        $shop = ShopPickup::shop($key);
        [$page, $per, $offset] = $q->page(20);
        [$orders, $total] = Orders::readyForPickup($user['id'], (int) $shop['id'], $per, $offset);
        return [['shop' => $shop, 'orders' => $orders], 200, ['page' => $page, 'per_page' => $per, 'total' => $total]];
    }

    public static function pickup(Request $q, string $key, int $id): array
    {
        $user = Auth::user($q, 'customer');
        RateLimiter::hit('shop-pickup', (string) $user['id'], 30, 60);
        $shop = ShopPickup::shop($key);
        OrderFlow::completeByCustomer($user['id'], (int) $shop['id'], $id);
        return [Orders::customerOrder($user['id'], $id), 200];
    }

    public static function favorites(Request $q): array
    {
        return [Favorites::ofCustomer(Auth::user($q, 'customer')['id']), 200];
    }

    public static function favorite(string $kind, bool $add): callable
    {
        return static function (Request $q, int $id) use ($kind, $add): array {
            $user = Auth::user($q, 'customer');
            RateLimiter::hit('favorite', (string) $user['id'], 60, 60);
            $add ? Favorites::add($user['id'], $kind, $id) : Favorites::remove($user['id'], $kind, $id);
            return [['favorite' => $add], 200];
        };
    }

    public static function review(Request $q, int $id): array
    {
        $user = Auth::user($q, 'customer');
        RateLimiter::hit('review', (string) $user['id'], 10, 600);
        Reviews::create($user['id'], $id, $q->json());
        return [Orders::customerOrder($user['id'], $id), 201];
    }

    public static function notifications(Request $q): array
    {
        $user = Auth::user($q, 'customer');
        [$page, $per, $offset] = $q->page(20);
        [$rows, $total] = Inbox::ofCustomer($user['id'], $per, $offset);
        return [$rows, 200, ['page' => $page, 'per_page' => $per, 'total' => $total, 'unread' => Inbox::unread($user['id'])]];
    }

    public static function unread(Request $q): array
    {
        return [['unread' => Inbox::unread(Auth::user($q, 'customer')['id'])], 200];
    }

    public static function read(Request $q, int $id): array
    {
        $user = Auth::user($q, 'customer');
        Inbox::markRead($user['id'], $id);
        return [['unread' => Inbox::unread($user['id'])], 200];
    }

    public static function readAll(Request $q): array
    {
        $user = Auth::user($q, 'customer');
        Inbox::markAllRead($user['id']);
        return [['unread' => Inbox::unread($user['id'])], 200];
    }

    public static function cancel(Request $q, int $id): array
    {
        $user = Auth::user($q, 'customer');
        OrderFlow::cancelByCustomer($user['id'], $id);
        return [Orders::customerOrder($user['id'], $id), 200];
    }
}
