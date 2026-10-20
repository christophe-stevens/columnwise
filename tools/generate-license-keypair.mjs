#!/usr/bin/env node
// Run once (or whenever you want to rotate keys): generates the ECDSA P-256 keypair used to
// sign Columnwise license keys.
//
//   node tools/generate-license-keypair.mjs
//
// Output:
//   - license-private-key.pem   (KEEP THIS OUTSIDE THE REPO — password manager / encrypted
//                                 storage. Anyone who has it can mint valid license keys.)
//   - Prints the public key's base64 SPKI to stdout — paste that into
//     src/app/features/license/license-public-key.ts. The public key is safe to ship; it can
//     only verify signatures, not create them.

import { generateKeyPairSync } from 'node:crypto';
import { writeFileSync, existsSync } from 'node:fs';

const PRIVATE_KEY_PATH = 'license-private-key.pem';

if (existsSync(PRIVATE_KEY_PATH)) {
  console.error(
    `Refusing to overwrite existing ${PRIVATE_KEY_PATH}. Delete it yourself first if you really ` +
      `intend to rotate keys — every license key signed with the old private key will stop verifying.`
  );
  process.exit(1);
}

const { publicKey, privateKey } = generateKeyPairSync('ec', {
  namedCurve: 'P-256',
  publicKeyEncoding: { type: 'spki', format: 'der' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
});

writeFileSync(PRIVATE_KEY_PATH, privateKey, { mode: 0o600 });

console.error(`Private key written to ./${PRIVATE_KEY_PATH} — move it somewhere outside this repo now.\n`);
console.log(publicKey.toString('base64'));
