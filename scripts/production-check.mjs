import { access, readdir, readFile, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const EXCLUDED_PATHS = [
  'panel',
  'panel/index.html',
  'panel/serwis',
  'panel/kontakt',
  'panel/live',
  'kontakt/potwierdzenie',
  'kontakt/blad',
  'serwis/potwierdzenie',
];

const REQUIRED_ROUTES = [
  'index.html',
  'o-nas/index.html',
  'kontakt/index.html',
  'serwis/index.html',
  'uslugi/index.html',
  'realizacje/index.html',
  'polityka-prywatnosci/index.html',
  'polityka-cookies/index.html',
  'regulamin/index.html',
  '404.html',
];

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function walkFiles(dir, results = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      await walkFiles(full, results);
    } else {
      results.push(full);
    }
  }
  return results;
}

export async function verifyProductionBuild(distDir = 'dist') {
  for (const rel of EXCLUDED_PATHS) {
    if (await exists(join(distDir, rel))) {
      throw new Error(`Excluded route leaked into production build: ${rel}`);
    }
  }

  for (const rel of REQUIRED_ROUTES) {
    if (!(await exists(join(distDir, rel)))) {
      throw new Error(`Missing required production route: ${rel}`);
    }
  }

  const robots = await readFile(join(distDir, 'robots.txt'), 'utf8');
  if (!robots.includes('User-agent: *') || !robots.includes('Allow: /') || !robots.includes('Sitemap: https://rpv.pl/sitemap.xml')) {
    throw new Error('Production robots.txt is missing required directives');
  }

  const headers = await readFile(join(distDir, '_headers'), 'utf8');
  for (const required of ['X-Content-Type-Options: nosniff', 'Referrer-Policy:', 'X-Frame-Options: DENY', '/_astro/*', 'immutable']) {
    if (!headers.includes(required)) {
      throw new Error(`Production _headers is missing: ${required}`);
    }
  }

  const files = await walkFiles(distDir);
  let totalBytes = 0;
  let publicHtmlCount = 0;
  const expectedCanonicals = new Set();

  for (const file of files) {
    totalBytes += (await stat(file)).size;
    const rel = relative(distDir, file).split(sep).join('/');

    if (rel.endsWith('.html')) {
      const html = await readFile(file, 'utf8');
      if (html.includes('/api/admin/')) {
        throw new Error(`Private admin API reference leaked into ${rel}`);
      }
      if (html.includes('/RPV-website2.0/')) {
        throw new Error(`GitHub Pages preview base path leaked into ${rel}`);
      }
      if (html.includes('data-cookie-dialog') || html.includes('data-cookie-open')) {
        throw new Error(`Disabled cookie dialog markup present in ${rel}`);
      }
      if (rel === '404.html') {
        if (!/name="robots"\s+content="noindex/i.test(html)) {
          throw new Error('Production 404.html must keep noindex meta tag');
        }
        if (html.includes('rel="canonical"')) {
          throw new Error('Production 404.html must not emit a canonical link');
        }
      } else {
        publicHtmlCount++;
        if (/name="robots"\s+content="[^"]*noindex/i.test(html)) {
          throw new Error(`Public production page still contains noindex: ${rel}`);
        }
        const expectedPath = rel === 'index.html' ? '/' : `/${rel.replace(/\/index\.html$/, '/')}`;
        const expectedCanonical = `https://rpv.pl${expectedPath}`;
        expectedCanonicals.add(expectedCanonical);
        if (!html.includes(`<link rel="canonical" href="${expectedCanonical}">`) && !html.includes(`<link rel="canonical" href="${expectedCanonical}" />`)) {
          throw new Error(`Missing expected canonical (${expectedCanonical}) in ${rel}`);
        }
      }
    } else if (rel.startsWith('_astro/') && rel.endsWith('.js')) {
      if (/(?:^|\/)(?:AdminLayout|LiveAdminLayout)\b/.test(rel)) {
        throw new Error(`Panel-only script leaked into production build: ${rel}`);
      }
      const js = await readFile(file, 'utf8');
      if (js.includes('/api/admin/')) {
        throw new Error(`Private admin API reference leaked into script: ${rel}`);
      }
    }
  }

  const sitemap = await readFile(join(distDir, 'sitemap.xml'), 'utf8');
  if (!sitemap.includes('<?xml version="1.0" encoding="UTF-8"?>') || !sitemap.includes('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')) {
    throw new Error('Production sitemap.xml is missing required XML header or urlset');
  }
  const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  if (sitemapUrls.length !== expectedCanonicals.size || new Set(sitemapUrls).size !== sitemapUrls.length) {
    throw new Error(`Production sitemap.xml URL count (${sitemapUrls.length}) does not match public pages (${expectedCanonicals.size})`);
  }
  for (const url of sitemapUrls) {
    if (!expectedCanonicals.has(url)) {
      throw new Error(`Unexpected URL in production sitemap.xml: ${url}`);
    }
  }

  if (totalBytes > 256 * 1024 * 1024) {
    throw new Error('Production build exceeds 256 MiB budget');
  }

  console.log(`Production build check passed: ${publicHtmlCount} public pages, no panel/mockups, valid canonicals, sitemap.xml, robots.txt and _headers.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await verifyProductionBuild();
}
