#!/usr/bin/env node
// Long-running service: receives Gumroad's "Ping" webhook on every sale, mints a signed
// Columnwise license key sized to the tier that was bought, and emails it to the buyer.
// Deliberately does NOT trust the raw ping body for anything security-sensitive — Gumroad
// pings are unsigned, so anyone who guesses the URL could POST a fake one. Instead, the
// ping's sale_id is used to look the sale up via Gumroad's own API (with your access
// token); only that authoritative response decides the tier, email, and refund status.
//
// Run:
//   GUMROAD_ACCESS_TOKEN=... \
//   LICENSE_PRIVATE_KEY_PATH=./license-private-key.pem \
//   RESEND_API_KEY=... \
//   FROM_EMAIL="Columnwise <license@mail.columnwise.app>" \
//   PRODUCT_TIER_MAP='{"sevendays":{"tier":"trial","days":7},"oneyear":{"tier":"annual","days":365}}' \
//   SUPPORT_EMAIL=you@example.com \
//   PORT=8787 \
//   node tools/gumroad-webhook-server.mjs
//
// PRODUCT_TIER_MAP keys are Gumroad product permalinks (the slug in the product URL, e.g.
// "sevendays" from stevenscape253.gumroad.com/l/sevendays).
//
// Point Gumroad's Ping URL (Settings -> Advanced -> Ping) at wherever this ends up publicly
// reachable, e.g. https://columnwise.app/webhooks/gumroad, proxied by Apache (mod_proxy) to
// 127.0.0.1:PORT — see tools/deploy/apache-gumroad-webhook-node-proxy.conf.
//
// Every successful mint is appended as one JSON line to LEDGER_PATH (default
// ./gumroad-license-ledger.jsonl) — your record of what was issued to whom, for support and
// refund lookups (there is no live revocation check, so this ledger is the only record).

import { createServer } from 'node:http';
import { readFileSync, appendFileSync } from 'node:fs';
import { mintLicenseKey } from './license-signing.mjs';

const PORT = Number(process.env.PORT ?? 8787);
const GUMROAD_ACCESS_TOKEN = requireEnv('GUMROAD_ACCESS_TOKEN');
const PRIVATE_KEY_PEM = readFileSync(requireEnv('LICENSE_PRIVATE_KEY_PATH'), 'utf8');
const RESEND_API_KEY = requireEnv('RESEND_API_KEY');
const FROM_EMAIL = requireEnv('FROM_EMAIL');
const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL ?? null;
const LEDGER_PATH = process.env.LEDGER_PATH ?? './gumroad-license-ledger.jsonl';
const PRODUCT_TIER_MAP = JSON.parse(requireEnv('PRODUCT_TIER_MAP'));

function requireEnv(name) {
  const v = process.env[name];
  if (!v) {
    console.error(`Missing required env var: ${name}`);
    process.exit(1);
  }
  return v;
}

const server = createServer((req, res) => {
  if (req.method !== 'POST') {
    res.writeHead(405).end();
    return;
  }

  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    handlePing(body)
      .catch((err) => console.error('Unhandled error in handlePing:', err))
      .finally(() => {
        // Always 200 — Gumroad retries on non-2xx, and we've already logged whatever went
        // wrong server-side. Retries wouldn't fix a bad permalink mapping or a bounced email.
        res.writeHead(200).end('ok');
      });
  });
});

async function handlePing(rawBody) {
  const params = new URLSearchParams(rawBody);
  const saleId = params.get('sale_id');
  if (!saleId) {
    console.error('Ping had no sale_id, ignoring:', rawBody);
    return;
  }

  const sale = await fetchAuthoritativeSale(saleId);
  if (!sale) return;

  if (sale.refunded || sale.disputed || sale.chargebacked) {
    console.log(`Sale ${saleId} is refunded/disputed/chargebacked — not issuing a key.`);
    return;
  }

  const tierConfig = PRODUCT_TIER_MAP[sale.permalink] ?? PRODUCT_TIER_MAP[sale.short_product_id];
  if (!tierConfig) {
    await alertSupport(`Gumroad sale ${saleId} for unknown product permalink "${sale.permalink}" ` + `(short id "${sale.short_product_id}") — no license issued. Buyer: ${sale.email}.`);
    return;
  }

  const { key, payload } = mintLicenseKey({ tier: tierConfig.tier, days: tierConfig.days });

  appendFileSync(
    LEDGER_PATH,
    JSON.stringify({
      issuedAt: new Date().toISOString(),
      saleId,
      email: sale.email,
      permalink: sale.permalink,
      ...payload
    }) + '\n'
  );

  try {
    await sendLicenseEmail(sale.email, tierConfig.tier, key, payload.exp);
    console.log(`Issued ${tierConfig.tier} key ${payload.kid} to ${sale.email} for sale ${saleId}.`);
  } catch (err) {
    console.error(`Minted key ${payload.kid} but failed to email ${sale.email}:`, err);
    await alertSupport(
      `Minted a ${tierConfig.tier} key (kid ${payload.kid}) for sale ${saleId} but the email to ` +
        `${sale.email} failed to send. The key is in ${LEDGER_PATH} — send it manually:\n\n${key}`
    );
  }
}

/** Re-fetches the sale from Gumroad's own API rather than trusting the raw ping body. */
async function fetchAuthoritativeSale(saleId) {
  const res = await fetch(`https://api.gumroad.com/v2/sales/${encodeURIComponent(saleId)}?access_token=${encodeURIComponent(GUMROAD_ACCESS_TOKEN)}`);
  const rawText = await res.text();

  let data;
  try {
    data = JSON.parse(rawText);
  } catch {
    console.error(`Gumroad API returned non-JSON for sale ${saleId} (status ${res.status}):`, rawText.slice(0, 500));
    return null;
  }

  if (!res.ok || !data.success) {
    console.error(`Gumroad API lookup failed for sale ${saleId}:`, data);
    return null;
  }
  return data.sale;
}

async function sendLicenseEmail(toEmail, tier, key, expIso) {
  const tierLabel = tier === 'trial' ? '7-day trial' : '1-year';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from: FROM_EMAIL,
      to: toEmail,
      subject: 'Your Columnwise license key',
      text:
        `Thanks for your purchase — here's your Columnwise ${tierLabel} license key:\n\n` +
        `${key}\n\n` +
        `Valid until ${expIso}.\n\n` +
        `Open the workspace, click the license badge in the header, and paste this key in.\n\n` +
        `Loading files and building your own pipeline is always free — this key is only needed ` +
        `to reproduce results from an imported/saved pipeline spec.`
    })
  });
  if (!res.ok) {
    throw new Error(`Resend API responded ${res.status}: ${await res.text()}`);
  }
}

async function alertSupport(message) {
  console.error(message);
  if (!SUPPORT_EMAIL) return;
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: FROM_EMAIL,
        to: SUPPORT_EMAIL,
        subject: 'Columnwise license fulfillment needs attention',
        text: message
      })
    });
  } catch (err) {
    console.error('Failed to send support alert email on top of the original failure:', err);
  }
}

server.listen(PORT, () => {
  console.log(`Gumroad webhook server listening on 127.0.0.1:${PORT}`);
});
