import { defineConfig } from 'astro/config';
import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const githubPages = process.env.GITHUB_PAGES === 'true';
const productionSite = process.env.PRODUCTION_SITE === 'true';
const panelBuild = process.env.PANEL_BUILD === 'true';

if (productionSite && githubPages) {
  throw new Error('Cannot set both PRODUCTION_SITE=true and GITHUB_PAGES=true');
}
if (productionSite && panelBuild) {
  throw new Error('Cannot set both PRODUCTION_SITE=true and PANEL_BUILD=true');
}

const EXCLUDED_PRODUCTION_DIRS = [
  'panel',
  'kontakt/potwierdzenie',
  'kontakt/blad',
  'serwis/potwierdzenie',
];

const PRODUCTION_SITE_URL = 'https://rpv.pl';
const PRODUCTION_ROBOTS_TXT = `User-agent: *\nAllow: /\n\nSitemap: ${PRODUCTION_SITE_URL}/sitemap.xml\n`;

const PRODUCTION_HEADERS = `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
  Strict-Transport-Security: max-age=31536000; includeSubDomains

/_astro/*
  Cache-Control: public, max-age=31536000, immutable

/cms/*
  Cache-Control: public, max-age=31536000, immutable
`;

async function collectFiles(dir, ext, results = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      await collectFiles(full, ext, results);
    } else if (entry.name.endsWith(ext)) {
      results.push(full);
    }
  }
  return results;
}

async function pruneUnreferencedAstroScripts(outDir) {
  const astroDir = join(outDir, '_astro');
  let astroEntries;
  try {
    astroEntries = await readdir(astroDir, { withFileTypes: true });
  } catch {
    return;
  }
  const allJs = new Set(astroEntries.filter(entry => entry.isFile() && entry.name.endsWith('.js')).map(entry => entry.name));
  if (!allJs.size) return;

  const referenced = new Set();
  const queue = [];

  const scanText = text => {
    for (const match of text.matchAll(/(?:\/?_astro\/|\.\/)([A-Za-z0-9._-]+\.js)\b/g)) {
      const name = match[1];
      if (allJs.has(name) && !referenced.has(name)) {
        referenced.add(name);
        queue.push(name);
      }
    }
  };

  for (const file of await collectFiles(outDir, '.html')) {
    scanText(await readFile(file, 'utf8'));
  }

  while (queue.length) {
    const name = queue.pop();
    scanText(await readFile(join(astroDir, name), 'utf8'));
  }

  for (const name of allJs) {
    if (!referenced.has(name)) {
      await rm(join(astroDir, name), { force: true });
    }
  }
}

function escapeXml(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
}

async function writeProductionSitemap(outDir) {
  const urls = [];
  for (const file of await collectFiles(outDir, '.html')) {
    const rel = relative(outDir, file).split(sep).join('/');
    if (rel === '404.html') continue;
    const html = await readFile(file, 'utf8');
    if (/<meta[^>]+name="robots"[^>]+content="[^"]*noindex/i.test(html)) continue;
    const path = rel === 'index.html' ? '/' : `/${rel.replace(/\/index\.html$/, '/')}`;
    urls.push(new URL(path, PRODUCTION_SITE_URL).href);
  }
  const uniqueUrls = [...new Set(urls)].sort();
  const entries = uniqueUrls.map(url => `  <url><loc>${escapeXml(url)}</loc></url>`).join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
  await writeFile(join(outDir, 'sitemap.xml'), xml, 'utf8');
}

function productionSiteOutput() {
  return {
    name: 'rpv-production-site',
    hooks: {
      'astro:build:done': async ({ dir }) => {
        const outDir = fileURLToPath(dir);
        for (const rel of EXCLUDED_PRODUCTION_DIRS) {
          await rm(join(outDir, rel), { recursive: true, force: true });
        }
        await pruneUnreferencedAstroScripts(outDir);
        await writeFile(join(outDir, 'robots.txt'), PRODUCTION_ROBOTS_TXT, 'utf8');
        await writeFile(join(outDir, '_headers'), PRODUCTION_HEADERS, 'utf8');
        await writeProductionSitemap(outDir);
      },
    },
  };
}

export default defineConfig({
  site: productionSite ? PRODUCTION_SITE_URL : 'https://devMatthes.github.io',
  base: githubPages ? '/RPV-website2.0' : '/',
  trailingSlash: 'always',
  output: 'static',
  // Homepage CSS is small; inline it to avoid a render-blocking round trip.
  build: { inlineStylesheets: 'always' },
  integrations: productionSite ? [productionSiteOutput()] : [],
});
