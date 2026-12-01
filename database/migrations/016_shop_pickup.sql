CREATE TABLE IF NOT EXISTS shop_pickup_codes (
    shop_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
    code CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    UNIQUE KEY uq_shop_pickup_code (code),
    CONSTRAINT fk_shop_pickup_shop FOREIGN KEY (shop_id) REFERENCES shops (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
