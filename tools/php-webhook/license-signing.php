<?php
declare(strict_types=1);

// Same core as tools/license-signing.mjs, ported to PHP. Kept dependency-free (openssl ext
// only, bundled with virtually every PHP install).
//
// PHP's openssl_sign() only produces DER-encoded ECDSA signatures — there is no equivalent
// of Node's dsaEncoding:'ieee-p1363'. The browser's Web Crypto verify() requires the raw
// r‖s (64-byte, for P-256) form instead, so derToRawEcdsaSignature() converts by hand.
// This conversion was prototyped and stress-tested (50 random signatures) against Node's
// own ieee-p1363 verifier before being ported here — see the project chat history, or just
// trust bin/test-license-signing.php below to re-prove it locally.

/**
 * @return array{key: string, payload: array{kid: string, tier: string, iat: string, exp: string}}
 */
function mint_license_key(string $tier, int $days, string $privateKeyPem, ?string $kid = null, ?int $nowEpochSeconds = null): array
{
    $privateKey = openssl_pkey_get_private($privateKeyPem);
    if ($privateKey === false) {
        throw new RuntimeException('Could not load license private key: ' . openssl_error_string());
    }

    $now = $nowEpochSeconds ?? time();
    $exp = $now + ($days * 24 * 60 * 60);

    $payload = [
        'kid' => $kid ?? bin2hex(random_bytes(4)),
        'tier' => $tier,
        'iat' => gmdate('Y-m-d\TH:i:s.000\Z', $now),
        'exp' => gmdate('Y-m-d\TH:i:s.000\Z', $exp)
    ];

    $payloadBytes = json_encode($payload, JSON_UNESCAPED_SLASHES);

    $derSignature = '';
    $ok = openssl_sign($payloadBytes, $derSignature, $privateKey, OPENSSL_ALGO_SHA256);
    if (!$ok) {
        throw new RuntimeException('openssl_sign failed: ' . openssl_error_string());
    }

    $rawSignature = der_to_raw_ecdsa_signature($derSignature);

    $key = 'CW1.' . base64url_encode($payloadBytes) . '.' . base64url_encode($rawSignature);

    return ['key' => $key, 'payload' => $payload];
}

function base64url_encode(string $bytes): string
{
    return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '=');
}

/** Converts a DER-encoded ECDSA signature (SEQUENCE of two INTEGERs, r and s) to raw r‖s,
 *  each left-padded/trimmed to 32 bytes — the P-256 curve order size. */
function der_to_raw_ecdsa_signature(string $der): string
{
    $offset = 0;
    if (ord($der[$offset]) !== 0x30) {
        throw new RuntimeException('Invalid DER signature: expected SEQUENCE tag');
    }
    $offset++;
    [, $offset] = read_der_length($der, $offset); // sequence length itself is unused

    [$r, $offset] = read_der_integer($der, $offset);
    [$s, $offset] = read_der_integer($der, $offset);

    return left_pad_32($r) . left_pad_32($s);
}

/** @return array{0: int, 1: int} [length, newOffset] */
function read_der_length(string $der, int $offset): array
{
    $lenByte = ord($der[$offset]);
    $offset++;
    if (($lenByte & 0x80) === 0) {
        return [$lenByte, $offset];
    }
    $numBytes = $lenByte & 0x7f;
    $len = 0;
    for ($i = 0; $i < $numBytes; $i++) {
        $len = ($len << 8) | ord($der[$offset]);
        $offset++;
    }
    return [$len, $offset];
}

/** @return array{0: string, 1: int} [integerBytes, newOffset] */
function read_der_integer(string $der, int $offset): array
{
    if (ord($der[$offset]) !== 0x02) {
        throw new RuntimeException('Invalid DER signature: expected INTEGER tag');
    }
    $offset++;
    [$len, $offset] = read_der_length($der, $offset);
    $bytes = substr($der, $offset, $len);
    $offset += $len;
    // Strip DER's sign-padding leading zero byte(s); real value never needs more than 32 bytes.
    while (strlen($bytes) > 1 && $bytes[0] === "\x00") {
        $bytes = substr($bytes, 1);
    }
    return [$bytes, $offset];
}

function left_pad_32(string $bytes): string
{
    $pad = 32 - strlen($bytes);
    if ($pad > 0) {
        return str_repeat("\x00", $pad) . $bytes;
    }
    if ($pad < 0) {
        // Should be unreachable for a valid P-256 signature — defensive only.
        return substr($bytes, -32);
    }
    return $bytes;
}
