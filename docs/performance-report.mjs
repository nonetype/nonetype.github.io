import { readFile, readdir, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { parse } from 'ultrahtml';
import { querySelectorAll } from 'ultrahtml/selector';

const [dist, ...files] = process.argv.slice(2);
if (files.length !== 5 || new Set(files).size !== 5) {
  throw new Error('Usage: node docs/performance-report.mjs DIST REPORT1 ... REPORT5 (five distinct runs)');
}
const reports = await Promise.all(files.map(async (file) => JSON.parse(await readFile(file, 'utf8'))));
const pageUrl = new URL(reports[0].finalDisplayedUrl);
const runs = reports.map(({ audits, categories, configSettings, finalDisplayedUrl, runtimeError }) => {
  const requests = audits['network-requests'].details.items;
  const document = requests.find(({ resourceType, url }) => resourceType === 'Document' && url === finalDisplayedUrl);
  if (runtimeError || document?.statusCode !== 200 || configSettings.formFactor !== 'mobile' ||
      finalDisplayedUrl !== pageUrl.href || pageUrl.pathname !== '/search/') {
    throw new Error('Expected five successful mobile Lighthouse reports for the same /search/ preview.');
  }
  const total = audits['resource-summary'].details.items.find((item) => item.resourceType === 'total');
  const stylesheets = new Set(requests.filter(({ resourceType }) => resourceType === 'Stylesheet').map(({ url }) => url));
  const blocking = audits['render-blocking-insight'].details?.items ?? [];
  return {
    transferBytes: total.transferSize,
    requests: total.requestCount,
    blockingStylesheets: blocking.filter(({ url }) => stylesheets.has(url)).length,
    lcpMs: audits['largest-contentful-paint'].numericValue,
    cls: audits['cumulative-layout-shift'].numericValue,
    score: categories.performance.score * 100,
  };
});
const median = Object.fromEntries(Object.keys(runs[0]).map((key) =>
  [key, runs.map((row) => row[key]).sort((a, b) => a - b)[2]]));

async function initialScriptBytes(route) {
  const html = await readFile(join(dist, route, 'index.html'), 'utf8');
  let bytes = 0;
  for (const { attributes, children } of querySelectorAll(parse(html), 'script')) {
    if (attributes.type && !['module', 'text/javascript', 'application/javascript'].includes(attributes.type)) continue;
    if (attributes.src) {
      const url = new URL(attributes.src, new URL(route, pageUrl));
      if (url.origin !== pageUrl.origin) throw new Error(`Cannot measure a script outside dist: ${url.href}`);
      bytes += (await stat(join(dist, decodeURIComponent(url.pathname)))).size;
    } else {
      bytes += Buffer.byteLength(children.map(({ value }) => value).join(''));
    }
  }
  return bytes;
}

let distBytes = 0;
let pagefindBytes = 0;
for (const entry of await readdir(dist, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const file = join(entry.parentPath, entry.name);
  const { size } = await stat(file);
  distBytes += size;
  if (relative(dist, file).startsWith(`pagefind${sep}`)) pagefindBytes += size;
}
console.log({
  median,
  searchJsBytes: await initialScriptBytes('/search/'),
  homeJsBytes: await initialScriptBytes('/'),
  pagefindBytes,
  distBytes,
});
