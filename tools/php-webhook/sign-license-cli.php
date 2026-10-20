<?php
declare(strict_types=1);

// Manual/offline key minting, PHP CLI equivalent of tools/sign-license.mjs. Also doubles as
// a self-test: run it once after deploying to confirm openssl_sign + the DER-to-raw
// conversion actually work on this server, before relying on gumroad-webhook.php for real
// sales. Paste the printed key into the app's license panel — it should show as valid.
//
//   php sign-license-cli.php --tier trial --private-key ./license-private-key.pem --days 7
//   php sign-license-cli.php --tier annual --private-key ./license-private-key.pem --days 365

require __DIR__ . '/license-signing.php';

$options = getopt('', ['tier:', 'private-key:', 'days:', 'kid::']);

$tier = $options['tier'] ?? null;
if ($tier !== 'trial' && $tier !== 'annual') {
    fwrite(STDERR, "Usage: --tier trial|annual --private-key <path-to-pem> --days <N> [--kid <hex>]\n");
    exit(1);
}

$privateKeyPath = $options['private-key'] ?? null;
if (!$privateKeyPath) {
    fwrite(STDERR, "Missing --private-key <path-to-pem>.\n");
    exit(1);
}

$days = isset($options['days']) ? (int)$options['days'] : 0;
if ($days <= 0) {
    fwrite(STDERR, "Missing/invalid --days <N> (whole number of days from now until expiry).\n");
    exit(1);
}

$privateKeyPem = file_get_contents($privateKeyPath);
if ($privateKeyPem === false) {
    fwrite(STDERR, "Could not read private key at $privateKeyPath.\n");
    exit(1);
}

$kid = $options['kid'] ?? null;

$minted = mint_license_key($tier, $days, $privateKeyPem, $kid);

fwrite(STDERR, "kid:     {$minted['payload']['kid']}\n");
fwrite(STDERR, "tier:    {$minted['payload']['tier']}\n");
fwrite(STDERR, "issued:  {$minted['payload']['iat']}\n");
fwrite(STDERR, "expires: {$minted['payload']['exp']}\n");
fwrite(STDERR, "\n");

echo $minted['key'] . "\n";
