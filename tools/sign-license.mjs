#!/usr/bin/env node
// Mints one signed Columnwise license key. Run manually per sale, after a customer buys on
// Gumroad — paste the printed key into Gumroad's delivery email/content for that order.
//
//   node tools/sign-license.mjs --tier trial --private-key ../license-private-key.pem --days 7
//   node tools/sign-license.mjs --tier annual --private-key ../license-private-key.pem --days 365
//
// Optional: --kid <hex>  (defaults to 8 random hex chars — used only for your own support
//                          ledger, no live revocation check exists)
//           --now <iso>  (defaults to current time — override for backdating/testing)
//
// Prints the finished "CW1.…" key to stdout, and a human-readable summary to stderr for your
// fulfillment ledger (so stdout alone is clean enough to pipe/copy).

import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { mintLicenseKey } from './license-signing.mjs';

const { values } = parseArgs({
  options: {
    tier: { type: 'string' },
    'private-key': { type: 'string' },
    days: { type: 'string' },
    kid: { type: 'string' },
    now: { type: 'string' }
  }
});

if (values.tier !== 'trial' && values.tier !== 'annual') {
  console.error('Usage: --tier trial|annual --private-key <path-to-pem> --days <N> [--kid <hex>] [--now <iso>]');
  process.exit(1);
}
if (!values['private-key']) {
  console.error('Missing --private-key <path-to-pem>.');
  process.exit(1);
}
const days = Number(values.days);
if (!Number.isFinite(days) || days <= 0) {
  console.error('Missing/invalid --days <N> (whole number of days from now until expiry).');
  process.exit(1);
}

const privateKeyPem = readFileSync(values['private-key'], 'utf8');

const now = values.now ? new Date(values.now) : new Date();
if (Number.isNaN(now.getTime())) {
  console.error(`--now "${values.now}" is not a valid date.`);
  process.exit(1);
}

const { key, payload } = mintLicenseKey({ tier: values.tier, days, privateKeyPem, kid: values.kid, now });

console.error(`kid:     ${payload.kid}`);
console.error(`tier:    ${payload.tier}`);
console.error(`issued:  ${payload.iat}`);
console.error(`expires: ${payload.exp}`);
console.error('');

console.log(key);
