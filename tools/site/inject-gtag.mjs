// Inserts (or refreshes) tools/site/gtag-head.html right after <meta charset> in every
// landing page and in the app's src/index.html. Idempotent: re-running replaces the block.
// Usage: node tools/site/inject-gtag.mjs
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const snippet = readFileSync(new URL('./gtag-head.html', import.meta.url), 'utf8').trim();
const BLOCK = /<!-- Google tag with Consent Mode v2[\s\S]*?<!-- \/Google tag -->\r?\n?/;

function htmlFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? htmlFiles(p) : name.endsWith('.html') ? [p] : [];
  });
}

const files = [...htmlFiles('landing'), 'src/index.html'];
for (const f of files) {
  let s = readFileSync(f, 'utf8');
  const nl = s.includes('\r\n') ? '\r\n' : '\n';
  const block = snippet.replace(/\r?\n/g, nl) + nl;
  if (BLOCK.test(s)) s = s.replace(BLOCK, block);
  else {
    const m = s.match(/<meta charset="[^"]*">\r?\n/i);
    if (!m) { console.error('no <meta charset> in', f); process.exitCode = 1; continue; }
    s = s.replace(m[0], m[0] + block);
  }
  writeFileSync(f, s);
  console.log('gtag ok', f);
}
