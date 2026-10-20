<?php
declare(strict_types=1);

// Receives Gumroad's "Ping" webhook on every sale, mints a signed Columnwise license key
// sized to the tier that was bought, and emails it to the buyer via Resend's HTTP API.
//
// No curl: this server's PHP build has no curl extension available (Ubuntu 20.04/focal +
// PHP 8.2 from the Ondrej PPA no longer ships php8.2-curl for focal), so every outbound
// HTTPS call goes through http_request() below, built on stream_context_create() +
// file_get_contents() (needs allow_url_fopen = On, which is confirmed available).
//
// Deliberately does NOT trust the raw ping body for anything security-sensitive — Gumroad
// pings are unsigned, so anyone who finds this URL could POST fake sale data at it. Instead,
// only sale_id is taken from the ping; everything else (email, product, refund/test status)
// comes from re-fetching the sale via Gumroad's own API with your access token.
//
// Idempotent on sale_id: Gumroad retries a ping hourly for up to 3 hours if it doesn't get a
// 200 back. processed_sales_path records every sale_id this script has ever handled (any
// outcome), checked first, so a retried or duplicate ping can never mint a second key for
// the same sale.
//
// Deploy: drop this whole tools/php-webhook/ directory somewhere Apache/PHP can execute it
// (does NOT need to be inside the site's public document root — point one Apache Alias at
// it specifically, see ../deploy/apache-gumroad-webhook-php.conf). Copy config.example.php
// to config.php next to this file and fill it in.
//
// Set Gumroad's Ping URL (Settings -> Advanced -> Ping) to wherever this ends up reachable,
// e.g. https://columnwise.app/webhooks/gumroad.
//
// CLI test (needs a real sale_id from your Gumroad account — Gumroad's own "Send test ping
// to URL" button also works and exercises the exact same path):
//   curl -X POST https://columnwise.app/webhooks/gumroad -d "sale_id=<real-sale-id>"

require __DIR__ . '/license-signing.php';

header('Content-Type: text/plain');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    exit;
}

$configPath = __DIR__ . '/config.php';
if (!is_file($configPath)) {
    error_log('gumroad-webhook: config.php missing — copy config.example.php and fill it in.');
    http_response_code(200);
    exit('ok');
}
$config = require $configPath;

// Always respond 200 once the ping is safely logged — Gumroad retries on non-2xx, and by
// this point we've recorded whatever happened. A retry wouldn't fix a bad permalink mapping
// or a bounced email; idempotency (see is_sale_processed) makes retries harmless anyway.
register_shutdown_function(function () {
    if (http_response_code() !== 200) {
        http_response_code(200);
    }
    echo 'ok';
});

try {
    handle_ping($config);
} catch (Throwable $e) {
    error_log('gumroad-webhook: unhandled error: ' . $e->getMessage());
    log_event($config['error_log_path'], ['stage' => 'unhandled', 'message' => $e->getMessage()]);
}

function handle_ping(array $config): void
{
    $saleId = $_POST['sale_id'] ?? null;
    if (!$saleId) {
        log_event($config['error_log_path'], ['stage' => 'parse', 'message' => 'ping had no sale_id']);
        return;
    }

    if (is_sale_processed($saleId, $config['processed_sales_path'])) {
        // Duplicate/retried ping for a sale we've already handled — nothing further to do.
        return;
    }

    $sale = fetch_authoritative_sale($saleId, $config['gumroad_access_token']);
    if ($sale === null) {
        // Either a real API/auth problem, or Gumroad's "Send test ping" button (which posts
        // a fake sale_id that will never resolve) — either way, log and stop; not worth
        // alerting support over, since the connectivity-test case is routine and expected.
        mark_sale_processed($config['processed_sales_path'], $saleId, 'lookup_failed');
        log_event($config['error_log_path'], ['stage' => 'lookup', 'saleId' => $saleId]);
        return;
    }

    $isTest = !empty($sale['test']);

    if (!empty($sale['refunded']) || !empty($sale['disputed']) || !empty($sale['chargebacked'])) {
        mark_sale_processed($config['processed_sales_path'], $saleId, 'refunded_or_disputed');
        return;
    }

    $permalink = $sale['permalink'] ?? null;
    $shortProductId = $sale['short_product_id'] ?? null;
    $tierConfig = $config['product_tier_map'][$permalink] ?? $config['product_tier_map'][$shortProductId] ?? null;

    if ($tierConfig === null) {
        $email = $sale['email'] ?? '(unknown)';
        mark_sale_processed($config['processed_sales_path'], $saleId, 'unknown_product');
        log_event($config['error_log_path'], [
            'stage' => 'product_lookup',
            'saleId' => $saleId,
            'permalink' => $permalink,
            'shortProductId' => $shortProductId,
            'email' => $email
        ]);
        alert_support(
            $config,
            "Gumroad sale $saleId for unknown product permalink \"$permalink\" " .
            "(short id \"$shortProductId\") — no license issued. Buyer: $email."
        );
        return;
    }

    $privateKeyPem = file_get_contents($config['license_private_key_path']);
    if ($privateKeyPem === false) {
        mark_sale_processed($config['processed_sales_path'], $saleId, 'key_read_failed');
        log_event($config['error_log_path'], ['stage' => 'private_key', 'saleId' => $saleId]);
        return;
    }

    $minted = mint_license_key($tierConfig['tier'], $tierConfig['days'], $privateKeyPem);
    $key = $minted['key'];
    $payload = $minted['payload'];

    $ledgerLine = json_encode(array_merge(
        [
            'issuedAt' => gmdate('Y-m-d\TH:i:s.000\Z'),
            'saleId' => $saleId,
            'email' => $sale['email'] ?? null,
            'permalink' => $permalink,
            'test' => $isTest
        ],
        $payload
    )) . "\n";
    @file_put_contents($config['ledger_path'], $ledgerLine, FILE_APPEND | LOCK_EX);

    $emailResult = send_license_email($config, $sale['email'], $tierConfig['tier'], $key, $payload['exp']);

    if ($emailResult['ok']) {
        mark_sale_processed($config['processed_sales_path'], $saleId, $isTest ? 'issued_test' : 'issued');
        error_log("gumroad-webhook: issued {$tierConfig['tier']} key {$payload['kid']} to {$sale['email']} for sale $saleId" . ($isTest ? ' (test)' : '') . '.');
    } else {
        mark_sale_processed($config['processed_sales_path'], $saleId, 'email_failed');
        log_event($config['error_log_path'], [
            'stage' => 'email',
            'saleId' => $saleId,
            'kid' => $payload['kid'],
            'status' => $emailResult['status'],
            'body' => substr($emailResult['body'], 0, 500)
        ]);
        alert_support(
            $config,
            "Minted a {$tierConfig['tier']} key (kid {$payload['kid']}) for sale $saleId but the email to " .
            "{$sale['email']} failed (Resend status {$emailResult['status']}). The key is in " .
            "{$config['ledger_path']} — send it manually:\n\n$key"
        );
    }
}

/** Re-fetches the sale from Gumroad's own API rather than trusting the raw ping body. */
function fetch_authoritative_sale(string $saleId, string $accessToken): ?array
{
    $url = 'https://api.gumroad.com/v2/sales/' . urlencode($saleId) . '?access_token=' . urlencode($accessToken);
    $response = http_request('GET', $url, null, []);

    if ($response['status'] === 0) {
        error_log("gumroad-webhook: Gumroad API request failed outright for sale $saleId (no response).");
        return null;
    }

    $data = json_decode($response['body'], true);
    if (!is_array($data)) {
        error_log("gumroad-webhook: Gumroad API returned non-JSON for sale $saleId (status {$response['status']}): " . substr($response['body'], 0, 500));
        return null;
    }

    if (empty($data['success']) || !isset($data['sale'])) {
        error_log("gumroad-webhook: Gumroad API lookup failed for sale $saleId: " . substr($response['body'], 0, 500));
        return null;
    }

    return $data['sale'];
}

/** @return array{ok: bool, status: int, body: string} */
function send_license_email(array $config, string $toEmail, string $tier, string $key, string $expIso): array
{
    $tierLabel = $tier === 'trial' ? '7-day trial' : '1-year';
    $body = json_encode([
        'from' => $config['from_email'],
        'to' => $toEmail,
        'reply_to' => $config['reply_to_email'],
        'subject' => 'Your Columnwise license key',
        'text' =>
            "Thanks for your purchase — here's your Columnwise $tierLabel license key:\n\n" .
            "$key\n\n" .
            "Valid until $expIso.\n\n" .
            "Open the workspace, click the license badge in the header, and paste this key in.\n\n" .
            "Loading files and building your own pipeline is always free — this key is only needed " .
            "to reproduce results from an imported/saved pipeline spec."
    ]);

    $response = http_request('POST', 'https://api.resend.com/emails', $body, [
        'Authorization: Bearer ' . $config['resend_api_key'],
        'Content-Type: application/json'
    ]);

    $ok = $response['status'] >= 200 && $response['status'] < 300;
    return ['ok' => $ok, 'status' => $response['status'], 'body' => $response['body']];
}

function alert_support(array $config, string $message): void
{
    error_log('gumroad-webhook: ' . $message);
    if (empty($config['support_email'])) {
        return;
    }
    $body = json_encode([
        'from' => $config['from_email'],
        'to' => $config['support_email'],
        'subject' => 'Columnwise license fulfillment needs attention',
        'text' => $message
    ]);
    http_request('POST', 'https://api.resend.com/emails', $body, [
        'Authorization: Bearer ' . $config['resend_api_key'],
        'Content-Type: application/json'
    ]);
    // Deliberately not checking this call's own result — if Resend itself is down, there's
    // nothing more to do here beyond what error_log() above already recorded.
}

/** True if this sale_id has already been through handle_ping, any outcome. */
function is_sale_processed(string $saleId, string $processedPath): bool
{
    if (!is_file($processedPath)) {
        return false;
    }
    $handle = fopen($processedPath, 'r');
    if ($handle === false) {
        return false;
    }
    $found = false;
    while (($line = fgets($handle)) !== false) {
        $entry = json_decode($line, true);
        if (is_array($entry) && ($entry['saleId'] ?? null) === $saleId) {
            $found = true;
            break;
        }
    }
    fclose($handle);
    return $found;
}

function mark_sale_processed(string $processedPath, string $saleId, string $outcome): void
{
    $line = json_encode(['saleId' => $saleId, 'outcome' => $outcome, 'at' => gmdate('Y-m-d\TH:i:s\Z')]) . "\n";
    @file_put_contents($processedPath, $line, FILE_APPEND | LOCK_EX);
}

function log_event(string $errorLogPath, array $data): void
{
    $data['at'] = gmdate('Y-m-d\TH:i:s\Z');
    @file_put_contents($errorLogPath, json_encode($data) . "\n", FILE_APPEND | LOCK_EX);
}

/**
 * Only outbound HTTP mechanism in this file — no curl. Uses file_get_contents() over an
 * HTTPS stream context; ignore_errors=true means a 4xx/5xx response still comes back as a
 * normal body instead of tripping a PHP warning, so callers just check ['status'].
 *
 * @return array{status: int, body: string} status is 0 if the request failed outright
 *         (couldn't connect at all — DNS, TLS, timeout, etc.).
 */
function http_request(string $method, string $url, ?string $body, array $headers, int $timeoutSeconds = 10): array
{
    $options = [
        'http' => [
            'method' => $method,
            'header' => implode("\r\n", $headers),
            'content' => $body ?? '',
            'timeout' => $timeoutSeconds,
            'ignore_errors' => true
        ]
    ];
    $context = stream_context_create($options);

    $responseBody = @file_get_contents($url, false, $context);
    if ($responseBody === false) {
        return ['status' => 0, 'body' => ''];
    }

    $status = 0;
    if (isset($http_response_header[0]) && preg_match('#^HTTP/\S+\s+(\d+)#', $http_response_header[0], $m)) {
        $status = (int)$m[1];
    }

    return ['status' => $status, 'body' => $responseBody];
}
