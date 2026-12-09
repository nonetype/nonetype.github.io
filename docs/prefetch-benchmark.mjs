import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { preview } from 'astro';
import { chromium } from 'playwright-core';

const [before, after, policy = 'preview'] = process.argv.slice(2);
if (!process.env.CHROME_BIN || !before || !after || !['preview', 'cacheable'].includes(policy)) {
  throw new Error('Set CHROME_BIN and pass BEFORE_ROOT AFTER_ROOT [preview|cacheable] (built fixture roots).');
}
const network = { offline: false, latency: 80, downloadThroughput: 500_000, uploadThroughput: 125_000 };
const dwellMs = 250;
const destinationByStartPath = { '/': '/posts/welcome/', '/posts/welcome/': '/posts/winter-note/' };

function markTitlePaint(target) {
  if (location.pathname !== target) return;
  const marker = new MutationObserver(() => {
    const title = document.querySelector('article h1');
    if (!title) return;
    title.setAttribute('elementtiming', 'post-title');
    marker.disconnect();
  });
  marker.observe(document, { subtree: true, childList: true });
  new PerformanceObserver((list, observer) => {
    const paint = list.getEntries().find((entry) => entry.identifier === 'post-title' && entry.renderTime > 0);
    if (!paint) return;
    window.titlePaint = performance.timeOrigin + paint.renderTime;
    observer.disconnect();
  }).observe({ type: 'element', buffered: true });
}

async function trackTransfers(page) {
  const cdp = await page.context().newCDPSession(page);
  const requests = new Map();
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', network);
  cdp.on('Network.requestWillBeSent', ({ requestId, request }) => {
    if (request.url.startsWith('http')) requests.set(requestId, { url: request.url });
  });
  cdp.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
    if (requests.has(requestId)) requests.get(requestId).bytes = encodedDataLength;
  });
  return requests;
}

async function tabTo(page, link) {
  const stops = await page.locator('a, input, button, select, summary, [tabindex]').count();
  for (let i = 0; i <= stops; i++) {
    await page.keyboard.press('Tab');
    if (await link.evaluate((a) => a === document.activeElement)) return;
  }
  throw new Error(`Tab did not reach ${await link.getAttribute('href')}`);
}

async function checkExcludedLinks(browser, origin) {
  for (const from of ['/', '/tags/Markdown/', '/categories/Blog/', '/archive/']) {
    const page = await browser.newPage({ colorScheme: 'light' });
    try {
      const requests = await trackTransfers(page);
      await page.goto(origin + from, { waitUntil: 'networkidle' });
      const start = requests.size;
      const link = page.locator(from === '/' ? 'header a[href="/about/"]' : 'main a[href="/posts/welcome/"]');
      await link.hover();
      await delay(dwellMs);
      await page.mouse.move(0, 0);
      await tabTo(page, link);
      await delay(dwellMs);
      assert.deepEqual([...requests.values()].slice(start), [], `Unexpected hover/focus request on ${from}`);
    } finally {
      await page.close();
    }
  }
}

async function sample(browser, { side, origin, replies }, from, input) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, colorScheme: 'light' });
  try {
    const target = destinationByStartPath[from];
    const requests = await trackTransfers(page);
    if (target) await page.addInitScript(markTitlePaint, target);
    const response = await page.goto(origin + from, { waitUntil: 'networkidle' });
    assert.equal(response.status(), 200);
    assert.equal(response.headers()['cache-control'], policy === 'cacheable' ? 'public, max-age=600' : 'no-cache');
    const idle = [...requests.values()];
    for (const { url, bytes } of idle) {
      assert.ok(url === origin + from || url.startsWith(origin + '/_astro/'), `Unexpected idle request: ${url}`);
      assert.ok(bytes > 0, `Expected a completed cold transfer: ${url}`);
    }
    const row = { side, from, input, idleRequests: idle.length, idleBytes: idle.reduce((n, r) => n + r.bytes, 0) };
    if (!target) {
      assert.equal(await page.getByRole('searchbox').inputValue(), '');
      return row;
    }

    const link = page.locator(`main a[href="${target}"]`);
    const title = await link.innerText();
    await link.evaluate((a) => a.addEventListener('click', (e) => {
      sessionStorage.setItem('clickTime', String(performance.timeOrigin + e.timeStamp));
    }, { once: true }));
    if (input === 'hover') await link.hover();
    if (input === 'focus') await tabTo(page, link);
    if (input !== 'direct') await delay(dwellMs);
    const intent = [...requests.values()].slice(idle.length);
    assert.deepEqual(intent.map((r) => r.url), side === 'after' && input !== 'direct' ? [origin + target] : []);
    for (const r of intent) assert.ok(r.bytes > 0, `Prefetch did not finish before activation: ${r.url}`);

    const start = replies.length;
    await Promise.all([
      page.waitForURL(origin + target),
      input === 'focus' ? page.keyboard.press('Enter') : link.click(),
    ]);
    await page.waitForFunction(() => window.titlePaint > 0, undefined, { timeout: 5_000 });
    assert.equal(await page.locator('article h1').innerText(), title);
    const timing = await page.evaluate(() => ({
      clickToTitleMs: Math.round(window.titlePaint - Number(sessionStorage.getItem('clickTime') ?? NaN)),
      documentEndMs: Math.round(performance.getEntriesByType('navigation')[0].responseEnd),
    }));
    assert.ok(timing.clickToTitleMs > 0);
    return {
      ...row, intent: intent.map(({ bytes }) => ({ url: target, bytes })),
      targetHttpAfterActivation: replies.slice(start).filter((r) => r.path === target).map((r) => r.status), ...timing,
    };
  } finally {
    await page.close();
  }
}

const servers = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
try {
  const builds = [];
  for (const [side, root] of Object.entries({ before, after })) {
    const server = await preview({ root: resolve(root), logLevel: 'silent', server: {
      host: '127.0.0.1', port: 0, headers: policy === 'cacheable' ? { 'Cache-Control': 'public, max-age=600' } : {},
    } });
    servers.push(server);
    const replies = [];
    server.server.prependListener('request', (req, res) => {
      const path = req.url;
      res.on('finish', () => replies.push({ path, status: res.statusCode }));
    });
    builds.push({ side, origin: `http://127.0.0.1:${server.port}`, replies });
  }
  const samples = [];
  for (let run = 1; run <= 5; run++) {
    for (const from of [...Object.keys(destinationByStartPath), '/search/']) {
      for (const input of destinationByStartPath[from] ? ['direct', 'hover', 'focus'] : ['idle']) {
        for (const build of builds) samples.push({ run, ...await sample(browser, build, from, input) });
      }
    }
  }
  await checkExcludedLinks(browser, builds[1].origin);
  const groups = Map.groupBy(samples.filter((r) => r.clickToTitleMs), (r) => `${r.side} ${r.from} ${r.input}`);
  const medianMs = Object.fromEntries(Array.from(groups, ([key, rows]) =>
    [key, rows.map((r) => r.clickToTitleMs).sort((a, b) => a - b)[2]]));
  for (const { replies } of builds) assert.ok(replies.every((r) => [200, 304].includes(r.status)));
  console.log(JSON.stringify({ chrome: browser.version(), policy, network, dwellMs, medianMs, samples }, null, 2));
} finally {
  await browser.close();
  for (const server of servers) await server.stop();
}
