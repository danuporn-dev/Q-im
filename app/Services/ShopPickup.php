<?php
declare(strict_types=1);

namespace App\Services;

use App\Support\Database;
use App\Support\HttpError;

final class ShopPickup
{
    public static function code(int $shopId): string
    {
        $code = Database::value('SELECT code FROM shop_pickup_codes WHERE shop_id = ?', [$shopId]);
        if ($code !== false) {
            return $code;
        }
        Database::run(
            'INSERT INTO shop_pickup_codes (shop_id, code) VALUES (?, ?) ON DUPLICATE KEY UPDATE shop_id = shop_id',
            [$shopId, bin2hex(random_bytes(16))]
        );
        return Database::value('SELECT code FROM shop_pickup_codes WHERE shop_id = ?', [$shopId]);
    }

    public static function shop(string $code): array
    {
        return Database::row(
            'SELECT s.id, s.name FROM shop_pickup_codes c JOIN shops s ON s.id = c.shop_id WHERE c.code = ?',
            [$code]
        ) ?? throw HttpError::notFound('ไม่พบ QR รับอาหารของร้านนี้');
    }
}
