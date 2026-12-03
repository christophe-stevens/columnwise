// Generates the lean task landing pages, /how-it-works/, sitemap.xml and .htaccess redirects
// into landing/. Every page's title, description and headline are in the static HTML.
//
//   node tools/site/build-pages.mjs
//
// Copy lives in PAGES below; shared head/header/footer in the helpers.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const SITE = 'https://columnwise.app';
const OUT = 'landing';
const GTAG = readFileSync(new URL('./gtag-head.html', import.meta.url), 'utf8').trim();
const HOW_BODY = readFileSync(new URL('./how-it-works-body.html', import.meta.url), 'utf8');

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const text = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');

const PRICE_LINE =
  'Free to open, clean and export, with pipelines up to 3 steps. Save, download and rerun pipelines: <strong>£39/year</strong> (or £5 for 7 days). <a href="/how-it-works/#pricing">Pricing</a>';

const BRAND_SVG = `<svg class="brand-mark" width="45" height="30" viewBox="0 0 600 400" role="img" aria-hidden="true"><g fill="currentColor"><rect x="130" y="90" width="340" height="24" rx="4"/><rect x="180" y="114" width="40" height="140"/><rect x="280" y="114" width="40" height="140"/><rect x="380" y="114" width="40" height="140"/><rect x="130" y="254" width="340" height="24" rx="4"/></g></svg>`;

const UPLOAD_ICON =
  '<svg class="task-zone-icon" width="40" height="40" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3l5 5h-3v6h-4V8H7l5-5zm-7 14h14v2H5v-2z"/></svg>';

/** Task pages, in footer order. `path` doubles as the analytics entry_page. */
const TASK_LINKS = [
  ['Convert a file', '/convert/'],
  ['Open an SPSS file', '/open-spss/'],
  ['Open a SAS .xpt file', '/open-sas/'],
  ['Open a Stata file', '/open-stata/'],
  ['Open an R file', '/open-r/'],
  ['Remove duplicates', '/remove-duplicates/'],
  ['Merge two files', '/merge/'],
  ['Build a cleaning pipeline', '/data-management/'],
  ['Generate a codebook', '/codebook/']
];

const PAGES = [
  {
    path: '/',
    task: 'convert',
    title: 'Columnwise: Open, Clean & Convert Data Files in Your Browser',
    description:
      'Open CSV, Excel, SPSS, SAS, Stata and R files in your browser, clean them with a reusable pipeline and export to CSV. Free, private: nothing is uploaded.',
    h1: 'See your data in seconds',
    line: 'Drop a CSV, Excel, SPSS, SAS, Stata or R file to open, clean or convert it.',
    button: 'Open your file here',
    accepts: 'CSV, Excel, .sav, .xpt, .dta, .rds',
    benefits: [
      ['Every format, one place', 'CSV, Excel, SPSS, SAS transport, Stata and R files open the same way, with value labels shown as text.'],
      ['Clean in plain steps', 'Filter, recode, remove duplicates, merge and split. Each action becomes a step in your pipeline.'],
      ['Rerun it next month', 'Save the pipeline and run it again on next month’s file in one click.']
    ],
    faq: [
      ['Is my file uploaded?', 'No. Columnwise runs entirely in your browser: the file is read from your disk into the page’s memory and never sent to a server. It even works offline.'],
      ['Which files can I open?', 'CSV and TSV, Excel (.xlsx, .xls, .xlsm), SPSS (.sav, .zsav), SAS transport (.xpt), Stata (.dta) and R (.rds, .RData).'],
      ['What does it cost?', 'Opening, cleaning and exporting files is free, with pipelines up to 3 steps. Saving, downloading and rerunning pipelines needs a licence: £39 a year, or £5 for 7 days.']
    ],
    extra: 'tasks'
  },
  {
    path: '/convert/',
    task: 'convert',
    title: 'Convert Excel, SPSS, Stata or R Files to CSV, Free | Columnwise',
    description:
      'Convert XLSX, XLS, SPSS, SAS .xpt, Stata and R files to CSV in your browser. Every row is kept, nothing is uploaded, no signup.',
    h1: 'Convert Excel, SPSS, Stata or R files to CSV',
    line: 'Drop your file, check the preview, download a clean CSV. Every row is kept.',
    button: 'Convert your file here',
    accepts: '.xlsx, .xls, .sav, .xpt, .dta, .rds',
    benefits: [
      ['Every row kept', 'Values are kept exactly as in your file. Nothing is dropped or silently changed.'],
      ['Sheets and tables', 'Workbooks with several sheets, or R files with several tables: pick the ones you want.'],
      ['Private and instant', 'Converted in your browser. No upload queue, no file-size limit, works offline.']
    ],
    faq: [
      ['How do I convert an Excel file to CSV without Excel?', 'Drop the .xlsx or .xls file on the button above. Columnwise opens it in your browser, lets you pick a sheet, and downloads it as CSV.'],
      ['Will I lose rows or formatting?', 'No rows are lost: every row of the sheet is in the CSV. Cell values are exported as they appear; formatting such as colours is not part of a CSV.'],
      ['Is it free?', 'Yes. Converting and exporting files is free, with no signup.']
    ]
  },
  {
    path: '/open-spss/',
    task: 'open-spss',
    title: 'How to Open a .sav File Without SPSS (Free) | Columnwise',
    description:
      'Open an SPSS .sav or .zsav file without SPSS: see your data with value labels in your browser and export to CSV. Free, no install, nothing uploaded.',
    h1: 'Open a .sav file without SPSS',
    line: 'See your SPSS data with value labels, then export it to CSV.',
    button: 'Open your SPSS file here',
    accepts: '.sav and .zsav',
    benefits: [
      ['No SPSS licence', 'Reads SPSS system files directly, including long variable names and very long strings.'],
      ['Labels, not codes', 'A variable coded 1/2/3 shows “Male”, “Female”, “Not recorded”. Variable labels are kept.'],
      ['Missing values respected', 'User-defined missing values are read as missing, not as real numbers.']
    ],
    faq: [
      ['How do I open a .sav file without SPSS?', 'Drop the .sav file on the button above. It opens in your browser with value labels shown as text, and you can export it to CSV. No SPSS, no install.'],
      ['Can I open a .zsav file?', 'Yes. Compressed .zsav files open the same way as .sav files.'],
      ['Will I see value labels or numeric codes?', 'Value labels: a variable stored as 1/2 with labels “Yes”/“No” shows “Yes”/“No”.'],
      ['Is my file uploaded?', 'No. It is read and processed in your browser, on your computer.']
    ]
  },
  {
    path: '/open-sas/',
    task: 'open-sas',
    title: 'How to Open a SAS .xpt File Without SAS (Free) | Columnwise',
    description:
      'Open a SAS transport .xpt file without SAS: see your data in your browser, with SAS dates as real dates, and export to CSV. Free, nothing uploaded.',
    h1: 'Open a SAS .xpt file without SAS',
    line: 'See your SAS transport data, with dates as real dates, then export it to CSV.',
    button: 'Open your SAS .xpt file here',
    accepts: '.xpt (versions 5 to 9)',
    benefits: [
      ['No SAS licence', 'Reads SAS transport files, versions 5/6 and 8/9 with long names.'],
      ['Dates as dates', 'DATE, DATETIME and TIME formatted variables become readable dates and times.'],
      ['Labels kept', 'Variable labels come through with the data.']
    ],
    faq: [
      ['How do I open an .xpt file without SAS?', 'Drop the .xpt file on the button above. It opens in your browser and you can export it to CSV. No SAS, no install.'],
      ['Can I open a .sas7bdat file?', 'Not yet. Columnwise reads SAS transport (.xpt) files. Ask the sender for an .xpt export (PROC COPY or the XPORT engine).'],
      ['Are SAS dates converted?', 'Yes. Variables with DATE, DATETIME or TIME formats are shown as real dates and times, not day counts.']
    ]
  },
  {
    path: '/open-stata/',
    task: 'open-stata',
    title: 'How to Open a .dta File Without Stata (Free) | Columnwise',
    description:
      'Open a Stata .dta file without Stata: see your data with value labels in your browser and export to CSV. Free, no install, nothing uploaded.',
    h1: 'Open a .dta file without Stata',
    line: 'See your Stata data with value labels, then export it to CSV.',
    button: 'Open your Stata file here',
    accepts: '.dta',
    benefits: [
      ['No Stata licence', 'Reads Stata data files directly in your browser.'],
      ['Labels, not codes', 'Labelled variables show their labels. Variable labels are kept.'],
      ['Missing values respected', 'Stata’s missing codes (., .a to .z) are read as missing, not as huge numbers.']
    ],
    faq: [
      ['How do I open a .dta file without Stata?', 'Drop the .dta file on the button above. It opens in your browser with value labels shown as text, and you can export it to CSV.'],
      ['What happens to Stata missing values like .a?', 'They are read as missing values, so they never distort averages or counts.'],
      ['Is my file uploaded?', 'No. It is read and processed in your browser, on your computer.']
    ]
  },
  {
    path: '/open-r/',
    task: 'open-r',
    title: 'How to Open .rds or .RData Files Without R (Free) | Columnwise',
    description:
      'Open an R .rds or .RData file without installing R: pick a data frame, see factor levels as text and export to CSV, all in your browser.',
    h1: 'Open an .rds or .RData file without R',
    line: 'See the data frames in your R file, then export them to CSV.',
    button: 'Open your R file here',
    accepts: '.rds, .RData, .rda',
    benefits: [
      ['No R install', 'Reads R’s own file format directly in your browser.'],
      ['Factors as text', 'Factor columns show their levels; haven labelled columns show their labels.'],
      ['Several tables? Pick one', 'An .RData workspace with several data frames shows a picker.']
    ],
    faq: [
      ['How do I open an .rds file without R?', 'Drop the .rds file on the button above. It opens in your browser and you can export it to CSV. No R, no RStudio.'],
      ['What about .RData and .rda files?', 'They open the same way. If the file holds several tables, you pick which ones to load.'],
      ['Are factors converted to text?', 'Yes, factor columns show their level labels rather than the integers R stores.']
    ]
  },
  {
    path: '/remove-duplicates/',
    task: 'remove-duplicates',
    title: 'Remove Duplicate Rows from CSV or Excel, Free & Private | Columnwise',
    description:
      'Remove duplicate rows from a CSV, Excel, SPSS or Stata file by ID or by whole row. See how many rows are removed and kept. In your browser, nothing uploaded.',
    h1: 'Remove duplicate rows',
    line: 'Choose the ID column and see exactly how many rows are removed and how many are kept.',
    button: 'Remove duplicates here',
    accepts: 'CSV, Excel, .sav, .dta, .rds',
    benefits: [
      ['Counted, never silent', 'You see “152 duplicate rows removed, 9,848 kept” before you export.'],
      ['By ID or whole row', 'Compare all columns, or just the ID columns you choose.'],
      ['Keep the best copy', 'Keep the first row, or the most complete one, from each duplicate group.']
    ],
    faq: [
      ['How do I remove duplicate rows from a CSV?', 'Drop the file on the button above, choose which columns decide a duplicate, and export. Columnwise shows how many rows were removed and kept.'],
      ['Are values changed when comparing?', 'No. Duplicates are compared on the values exactly as they are in your file. You can choose to ignore case and spaces.'],
      ['Can I do the same next month?', 'Yes: save the step as a pipeline and rerun it on the new file (licence).']
    ]
  },
  {
    path: '/merge/',
    task: 'merge',
    title: 'Merge Two CSV or Excel Files by a Shared Column | Columnwise',
    description:
      'Merge two CSV, Excel, SPSS or Stata files on an ID column, with a warning before a merge duplicates rows. In your browser, nothing uploaded.',
    h1: 'Merge two files by a shared column',
    line: 'Drop both files and choose the ID column. You’re warned before a merge duplicates rows.',
    button: 'Merge your files here',
    accepts: 'two files: CSV, Excel, .sav, .dta, .rds',
    benefits: [
      ['Warned before it goes wrong', 'Say whether IDs are one-to-one or one-to-many; Columnwise checks before merging.'],
      ['Any join', 'Keep all rows, only matches, or every row from one side.'],
      ['Mix formats', 'Merge an Excel sheet with an SPSS file, or a CSV with a Stata file.']
    ],
    faq: [
      ['How do I merge two CSV files by a common column?', 'Drop both files on the button above, pick the shared ID column on each side and the kind of merge. Check the preview, then export.'],
      ['What if an ID appears twice?', 'Columnwise checks your IDs against what you expect and tells you how many extra rows the merge would create, before it runs.'],
      ['Can I merge files in different formats?', 'Yes. Any two supported files can be merged.']
    ]
  },
  {
    path: '/data-management/',
    task: 'data-management',
    title: 'Data Cleaning Pipeline in Your Browser, No Upload | Columnwise',
    description:
      'Profile, clean and harmonise data files with a pipeline you can rerun on next month’s file. Type checks with reasons, deduplication, merges. Nothing uploaded.',
    h1: 'Clean your data with a pipeline you can rerun',
    line: 'Every action becomes a step. Save the pipeline and rerun it on next month’s file.',
    button: 'Start building your pipeline here',
    accepts: 'CSV, Excel, .sav, .xpt, .dta, .rds',
    benefits: [
      ['Problems explained', 'Rows that don’t fit their column type are set aside with the reason, never silently dropped.'],
      ['Clean and harmonise', 'Filter, recode, rename, remove duplicates, merge files and split columns.'],
      ['Reproducible and offline', 'Your steps form a pipeline you can save, rerun and share. Nothing is uploaded.']
    ],
    faq: [
      ['How do I make data cleaning reproducible without code?', 'Each action you take in Columnwise is recorded as a step. Save the pipeline and rerun it on the next file in one click.'],
      ['What happens to rows that don’t match a column’s type?', 'They are set aside with an explanation and real examples, and you can restore them in one click or keep everything as text.'],
      ['Does it work offline?', 'Yes. Once loaded, or installed as an app, Columnwise works without an internet connection.']
    ]
  },
  {
    path: '/codebook/',
    task: 'codebook',
    title: 'Generate a Codebook from SPSS, Stata or CSV Data | Columnwise',
    description:
      'Generate a codebook from an SPSS, Stata, SAS, R, Excel or CSV file: variable names, labels, types, value labels and missing counts. In your browser.',
    h1: 'Generate a codebook from your data file',
    line: 'Variable names, labels, types, value labels and missing counts, in one table.',
    button: 'Generate your codebook here',
    accepts: '.sav, .dta, .xpt, .rds, CSV, Excel',
    benefits: [
      ['Labels included', 'Variable labels and value labels from SPSS, Stata, SAS and R files.'],
      ['Counts per variable', 'Type, missing values and number of distinct values for every column.'],
      ['Download as CSV', 'Share the codebook or paste it into your data management plan.']
    ],
    faq: [
      ['How do I create a codebook from an SPSS file?', 'Drop the .sav file on the button above and download the codebook as CSV: one row per variable, with its label, type, value labels and missing count.'],
      ['Which files work?', 'SPSS, Stata, SAS transport, R, Excel and CSV. Labels are included where the format has them.'],
      ['Is my file uploaded?', 'No. The codebook is built in your browser, on your computer.']
    ]
  }
];

function head(p, extraLd = []) {
  const url = SITE + p.path;
  const ld = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Columnwise',
      url,
      description: p.description,
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'GBP' }
    },
    ...extraLd
  ];
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
${GTAG}
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.description)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Columnwise">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/android-chrome-512x512.png">
<meta name="twitter:card" content="summary">
<link rel="icon" type="image/x-icon" href="/favicon.ico">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<meta name="theme-color" content="#1a2b5c">
<link rel="stylesheet" href="/styles.css">
${ld.map((o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`).join('\n')}
</head>
<body>
<a class="skip-link" href="#main">Skip to content</a>
<header class="site-header lean-header">
  <div class="wrap header-inner">
    <a class="brand" href="/" aria-label="Columnwise home">${BRAND_SVG}<span class="brand-name">Columnwise</span></a>
    <a class="header-link" href="/how-it-works/">How Columnwise works</a>
  </div>
</header>
`;
}

function footer(scripts) {
  return `
<footer class="site-footer">
  <div class="wrap footer-inner">
    <nav class="task-links" aria-label="What you can do">
${TASK_LINKS.map(([label, href]) => `      <a href="${href}">${label}</a>`).join('\n')}
    </nav>
    <p>Columnwise runs in your browser: your files never leave your device. <a href="/how-it-works/">How Columnwise works</a> · <a href="/about/">About</a> · <a href="#" onclick="columnwiseOpenCookieSettings(event)">Cookie settings</a></p>
    <p>&copy; 2026 Columnwise</p>
  </div>
</footer>
${['/dev-link-fix.js', '/consent.js', ...scripts].map((s) => `<script src="${s}" defer></script>`).join('\n')}
</body>
</html>
`;
}

function taskPage(p) {
  const app = `/app/?task=${p.task}&amp;entry_page=${encodeURIComponent(p.path)}`;
  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: p.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: text(a) } }))
  };
  const tasks =
    p.extra === 'tasks'
      ? `
  <section class="lean-section" aria-labelledby="tasks-heading">
    <div class="wrap">
      <h2 id="tasks-heading">What do you want to do?</h2>
      <div class="task-grid">
${TASK_LINKS.map(([label, href]) => `        <a class="task-card" href="${href}">${label} →</a>`).join('\n')}
      </div>
    </div>
  </section>`
      : '';

  return (
    head(p, [faqLd]) +
    `<main id="main">
  <section class="lean-hero">
    <div class="wrap lean-hero-inner">
      <h1>${p.h1}</h1>
      <p class="lean-line">${p.line}</p>
      <p class="lean-privacy">Runs in your browser. Nothing is uploaded.</p>
      <a class="task-zone" href="${app}" data-task-zone>
        ${UPLOAD_ICON}
        <span class="task-zone-label">${p.button}</span>
        <span class="task-zone-hint">or drop your file here: ${p.accepts}</span>
      </a>
      <p class="task-zone-note" id="taskZoneNote" aria-live="polite"></p>
      <a class="example-link" href="${app}&amp;example=1">or try with example data</a>
    </div>
  </section>

  <section class="lean-section" aria-label="Why Columnwise">
    <div class="wrap">
      <ul class="benefit-grid">
${p.benefits.map(([t, d]) => `        <li><strong>${t}</strong><span>${d}</span></li>`).join('\n')}
      </ul>
      <p class="price-line">${PRICE_LINE}</p>
    </div>
  </section>
${tasks}
  <section class="lean-section faq" aria-labelledby="faq-heading">
    <div class="wrap wrap-narrow">
      <h2 id="faq-heading">Questions</h2>
${p.faq.map(([q, a]) => `      <details>\n        <summary>${q}</summary>\n        <p>${a}</p>\n      </details>`).join('\n')}
    </div>
  </section>
</main>
` +
    footer(['/entry.js', '/checkout-tracking.js'])
  );
}

function howItWorksPage() {
  const p = {
    path: '/how-it-works/',
    title: 'How Columnwise Works: Private, Reproducible Data Cleaning',
    description:
      'How Columnwise reads, profiles, cleans and harmonises data files entirely in your browser, and how pipelines make the work reproducible. Pricing included.'
  };
  return (
    head(p) +
    `<main id="main">
  <section class="lean-hero">
    <div class="wrap lean-hero-inner">
      <h1>How Columnwise works</h1>
      <p class="lean-line">Your file is read by your browser, every action becomes a pipeline step, and the pipeline can be saved and rerun. Nothing is ever uploaded.</p>
      <a class="btn btn-gold" href="/app/?entry_page=%2Fhow-it-works%2F">Open the workspace</a>
    </div>
  </section>

${HOW_BODY}
  <section id="pricing" class="pricing" aria-labelledby="pricing-heading">
    <div class="wrap">
      <h2 id="pricing-heading">Pricing</h2>
      <p class="section-lede">Opening, cleaning and exporting your files is free, with no file-size limit. A licence adds unlimited steps and lets you save, download, load and rerun pipelines.</p>
      <div class="pricing-grid">
        <article class="price-card">
          <h3>Free</h3>
          <p class="price-amount">£0</p>
          <p>Every file format, every action, pipelines up to 3 steps. Export your result as CSV. No signup.</p>
          <a class="btn btn-navy" href="/app/?entry_page=%2Fhow-it-works%2F">Open the workspace</a>
        </article>
        <article class="price-card">
          <h3>7 days</h3>
          <p class="price-amount">£5</p>
          <p>Unlimited steps; save, download, load and rerun pipelines for 7 days.</p>
          <a class="btn btn-navy" href="https://stevenscape253.gumroad.com/l/sevendays" target="_blank" rel="noopener" data-checkout-plan="trial" data-checkout-value="7">Start 7 days</a>
        </article>
        <article class="price-card price-card-featured">
          <span class="badge badge-gold">Best value</span>
          <h3>One year</h3>
          <p class="price-amount">£39</p>
          <p>Unlimited steps; save, download, load and rerun pipelines for a full year.</p>
          <a class="btn btn-gold" href="https://stevenscape253.gumroad.com/l/oneyear" target="_blank" rel="noopener" data-checkout-plan="annual" data-checkout-value="39">Get one year</a>
        </article>
      </div>
      <p class="pricing-note">The 7-day and one-year licences are separate purchases; the 7-day price isn’t credited toward the annual price.</p>
    </div>
  </section>
</main>
` +
    footer(['/entry.js', '/checkout-tracking.js'])
  );
}

function write(path, html) {
  const dir = join(OUT, path);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), html);
  console.log('wrote', path);
}

for (const p of PAGES) write(p.path, taskPage(p));
write('/how-it-works/', howItWorksPage());

// ---- sitemap: lean pages first, then the kept pages.
const TOOL_SLUGS = [
  'xlsx-to-csv', 'spss-sav-to-csv', 'sas-xpt-to-csv', 'stata-dta-to-csv', 'rds-to-csv',
  'find-duplicate-rows-csv', 'remove-duplicate-rows-csv', 'merge-two-csv-files',
  'csv-column-splitter', 'group-by-aggregate-csv'
];
const urls = [
  ...PAGES.map((p) => [p.path, p.path === '/' ? '1.0' : '0.9']),
  ['/how-it-works/', '0.6'],
  ['/about/', '0.4'],
  ...TOOL_SLUGS.map((s) => [`/tools/${s}/`, '0.7'])
];
writeFileSync(
  join(OUT, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(([p, pr]) => `  <url>\n    <loc>${SITE}${p}</loc>\n    <changefreq>monthly</changefreq>\n    <priority>${pr}</priority>\n  </url>`).join('\n')}
</urlset>
`
);
console.log('wrote sitemap.xml with', urls.length, 'urls');

// ---- 301s for pages replaced by this release. mod_alias keeps the query string, so a gclid
// on an old URL survives the redirect.
const REDIRECTS = [
  ['/statistical-files/open-sav-file-without-spss/', '/open-spss/'],
  ['/statistical-files/open-xpt-file-without-sas/', '/open-sas/'],
  ['/statistical-files/open-dta-file-without-stata/', '/open-stata/'],
  ['/statistical-files/open-rds-rdata-file-without-r/', '/open-r/'],
  ['/statistical-files/', '/open-spss/']
];
writeFileSync(
  join(OUT, '.htaccess'),
  `# Generated by tools/site/build-pages.mjs. Needs AllowOverride FileInfo (or All) for this
# directory; if .htaccess is not allowed, copy these lines into the VirtualHost instead.
${REDIRECTS.map(([from, to]) => `RedirectMatch 301 "^${from.replace(/\/$/, '')}/?$" ${to}`).join('\n')}
`
);
console.log('wrote .htaccess with', REDIRECTS.length, 'redirects');
