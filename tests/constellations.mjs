import assert from 'node:assert/strict';

const wide = { width: 1680, height: 820 };
const chart = 'constellation-background svg';

async function openPost(t, browser, origin, random, colorScheme = 'dark') {
  const page = await browser.newPage({ viewport: wide, colorScheme, reducedMotion: 'no-preference' });
  t.after(() => page.close());
  page.setDefaultTimeout(5000);
  await page.addInitScript((value) => { Math.random = () => value; }, random);
  await page.clock.install();
  await page.goto(new URL('posts/winter-note/', origin).href);
  return page;
}

function fitsGutter(svg) {
  const { left, right, top, bottom } = svg.getBoundingClientRect();
  const body = document.body.getBoundingClientRect();
  const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
  return svg.isConnected && (right < body.left || left > body.right) && left >= 0 && top >= 0 &&
    right <= document.documentElement.clientWidth && bottom <= innerHeight &&
    svg.closest('[aria-hidden="true"]') && hit && !svg.parentElement.contains(hit);
}

function sampleDrawing(svg) {
  const stars = [...svg.querySelectorAll('circle')];
  const edge = svg.querySelector('path, line');
  const animations = svg.getAnimations({ subtree: true });
  const fade = animations.find((animation) => animation.effect.target === svg);
  const complete = Math.max(...animations.filter((animation) => animation !== fade)
    .map((animation) => animation.effect.getComputedTiming().endTime));
  const seek = (time) => {
    for (const animation of animations) {
      animation.pause();
      animation.currentTime = time;
    }
  };
  const opacity = (node) => Number(getComputedStyle(node).opacity);
  const remainingLine = () => parseFloat(getComputedStyle(edge).strokeDashoffset);
  seek(stars[1].getAnimations()[0].effect.getTiming().delay / 2);
  const first = stars.map(opacity);
  const undrawn = remainingLine();
  const { delay, duration } = edge.getAnimations()[0].effect.getTiming();
  seek(delay + duration / 2);
  const drawing = remainingLine();
  seek(complete + 15_000);
  const held = { stars: stars.map(opacity), line: remainingLine(), chart: opacity(svg) };
  const fadeTiming = fade.effect.getTiming();
  seek(fadeTiming.delay + fadeTiming.duration / 2);
  const fading = opacity(svg);
  for (const animation of animations) animation.finish();
  return { first, undrawn, drawing, held, holdTime: fadeTiming.delay - complete, fading };
}

export async function testConstellations(t, browser, origin) {
  await t.test('draws one constellation outside the post, holds it, fades it and waits again', async (t) => {
    const page = await openPost(t, browser, origin, 0);
    const svg = page.locator(chart);
    const layout = () => page.evaluate(() => [document.documentElement.scrollWidth,
      document.documentElement.scrollHeight, document.querySelector('main').clientWidth]);
    const before = await layout();
    await page.clock.fastForward(4000);
    assert.equal(await svg.count(), 0);
    await page.clock.fastForward(1500);
    await svg.waitFor();
    assert.deepEqual(await layout(), before);
    const box = await svg.boundingBox();
    assert.ok(await svg.evaluate(fitsGutter), 'the chart stays outside the post, hit testing and accessibility tree');
    await page.evaluate(() => window.scrollTo(0, 350));
    assert.deepEqual(await svg.boundingBox(), box);
    const displayed = await svg.elementHandle();
    await page.setViewportSize({ width: 1472, height: wide.height });
    await t.waitFor(async () => assert.ok(await displayed.evaluate(fitsGutter), 'the same chart still fits'));

    const { first, undrawn, drawing, held, holdTime, fading } = await svg.evaluate(sampleDrawing);
    assert.ok(first[0] > 0 && first[0] < held.stars[0] && first.slice(1).every((value) => value === 0));
    assert.ok(undrawn > drawing && drawing > held.line && held.line === 0);
    assert.ok(held.stars.every((value) => value > 0) && new Set(held.stars).size > 1);
    assert.ok(holdTime >= 15_000 && holdTime <= 30_000 && held.chart === 1);
    assert.ok(fading > 0 && fading < held.chart);
    await svg.waitFor({ state: 'detached' });
    await page.clock.fastForward(4000);
    assert.equal(await svg.count(), 0);
    await page.clock.fastForward(1500);
    await svg.waitFor();
    assert.equal(await svg.count(), 1);
  });

  await t.test('cancels and restarts when theme, motion preference, available space or visibility changes', async (t) => {
    const page = await openPost(t, browser, origin, 0.999);
    const svg = page.locator(chart);
    const picker = page.getByRole('combobox', { name: '화면 테마' });
    const show = async () => {
      // Chromium delivers media and resize events during rendering, outside Playwright's timer clock.
      await page.evaluate(() => new Promise((resolve) => {
        const layout = new ResizeObserver(() => { layout.disconnect(); resolve(); });
        layout.observe(document.documentElement);
      }));
      await page.clock.fastForward(18_000);
      assert.equal(await svg.count(), 0);
      await page.clock.fastForward(2100);
      assert.equal(await svg.count(), 1);
    };
    const stayOff = async () => {
      await svg.waitFor({ state: 'detached' });
      await page.clock.fastForward(32_000);
      assert.equal(await svg.count(), 0);
    };
    await page.clock.fastForward(18_000);
    assert.equal(await svg.count(), 0);
    await page.clock.fastForward(2100);
    await svg.waitFor();
    await picker.selectOption('light');
    await stayOff();
    await picker.selectOption('system');
    await show();
    await page.emulateMedia({ colorScheme: 'light' });
    await stayOff();
    await picker.selectOption('dark');
    await show();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await stayOff();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await show();
    await page.setViewportSize({ width: 390, height: 820 });
    await stayOff();
    await page.setViewportSize(wide);
    await show();

    const setHidden = (hidden) => page.evaluate((hidden) => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: hidden ? 'hidden' : 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
    await setHidden(true);
    await stayOff();
    await setHidden(false);
    await show();
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
    await stayOff();
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await show();
    const host = await page.locator('constellation-background').elementHandle();
    await host.evaluate((element) => element.remove());
    await page.clock.fastForward(32_000);
    assert.equal(await host.evaluate((element) => element.querySelector('svg')), null);
    await host.evaluate((element) => document.body.append(element));
    await show();
    await page.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
    });
    await stayOff();
  });

  await t.test('a late chart download cannot draw over a fresh wait', async (t) => {
    const page = await openPost(t, browser, origin, 0, 'light');
    const picker = page.getByRole('combobox', { name: '화면 테마' });
    const svg = page.locator(chart);
    let download;
    await page.route('**/*.js', (route) => { download = route; }, { times: 1 });
    await page.clock.fastForward(30_000);
    assert.equal(download, undefined);
    await picker.selectOption('dark');
    await page.clock.fastForward(5100);
    await t.waitFor(() => assert.ok(download));
    await picker.selectOption('light');
    await picker.selectOption('dark');
    await download.continue();
    await (await download.request().response()).finished();
    await page.clock.fastForward(4000);
    assert.equal(await svg.count(), 0);
    await page.clock.fastForward(1500);
    await svg.waitFor();
    assert.equal(await svg.count(), 1);
  });
}
