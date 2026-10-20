<?php
declare(strict_types=1);

// Copy this file to config.php (same directory) and fill in real values. config.php is
// gitignored — it holds secrets (Gumroad access token, Resend API key) and must never be
// committed.

return [
    'gumroad_access_token' => 'REPLACE_ME',

    // Path to the license signing private key (see tools/generate-license-keypair.mjs).
    // Keep this file outside the web server's public document root.
    'license_private_key_path' => '/opt/columnwise-tools/license-private-key.pem',

    'resend_api_key' => 'REPLACE_ME',
    // Must match the domain actually verified in Resend (a subdomain, not the root domain,
    // is the recommended setup — keeps transactional sending separate from your real mailbox).
    'from_email' => 'Columnwise <license@mail.columnwise.app>',
    // The real mailbox replies should land in — does NOT need to be on the same domain as
    // from_email, and does NOT need to be Resend-verified; it's just a header the recipient's
    // mail client honors.
    'reply_to_email' => 'license@columnwise.app',

    // Where fulfillment failures get emailed (unknown product, email send failure, etc).
    'support_email' => 'you@example.com',

    // One entry per Gumroad product permalink (the slug in the product URL, e.g. "sevendays"
    // from stevenscape253.gumroad.com/l/sevendays).
    'product_tier_map' => [
        'sevendays' => ['tier' => 'trial', 'days' => 7],
        'oneyear' => ['tier' => 'annual', 'days' => 365]
    ],

    // Append-only record of every key issued — your record of what was sent to whom, since
    // there's no live revocation check. Keep this outside the public document root too.
    'ledger_path' => '/opt/columnwise-tools/gumroad-license-ledger.jsonl',

    // Every sale_id this script has ever seen, any outcome — checked before doing anything
    // else, so a retried/duplicate Gumroad ping can never mint a second key for one sale.
    'processed_sales_path' => '/opt/columnwise-tools/gumroad-processed-sales.jsonl',

    // Non-fatal failures (lookup misses, unknown product, failed email sends) — separate
    // from the success ledger so you can tail just the things that need attention.
    'error_log_path' => '/opt/columnwise-tools/gumroad-webhook-errors.jsonl'
];
