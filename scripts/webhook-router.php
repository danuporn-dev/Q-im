<?php
declare(strict_types=1);

// Usage (development only): receive Stripe webhooks through ngrok without opening the site to the internet.
//   C:\xampp\php\php.exe -S 127.0.0.1:8080 -t public scripts\webhook-router.php
//   ngrok http --url=https://<your ngrok domain> 8080
// Only POST /api/webhooks/stripe reaches the application; every other address answers 404, so the pages, the API
// and the demo sign-in stay unreachable through the tunnel. Never point ngrok at port 80 (all of htdocs).

$path = (string) parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST' && $path === '/api/webhooks/stripe') {
    require dirname(__DIR__) . '/public/api/index.php';
    return true;
}
http_response_code(404);
header('Content-Type: text/plain; charset=utf-8');
header('Cache-Control: no-store');
echo "Not found\n";
return true;
