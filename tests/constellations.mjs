import assert from 'node:assert/strict';
import sharp from 'sharp';
import { constellations } from '../src/lib/constellations.ts';

const wide = { width: 1680, height: 820 };
const chart = 'constellation-background svg';

async function openPage(t, browser, url, random, colorScheme = 'dark', deviceScaleFactor = 1) {
  const page = await browser.newPage({ viewport: wide, colorScheme, reducedMotion: 'no-preference', deviceScaleFactor });
  t.after(() => page.close());
  page.setDefaultTimeout(5000);
  await page.addInitScript((value) => { Math.random = () => value; }, random);
  await page.clock.install();
  await page.goto(url);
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
  const stars = [...svg.querySelectorAll('.star-core')];
  const edges = [...svg.querySelectorAll('.constellation-edge')];
  const animations = svg.getAnimations({ subtree: true });
  const fade = animations.find((animation) => animation.effect.target === svg);
  const complete = Math.max(...animations.filter((animation) => animation !== fade)
    .map((animation) => animation.effect.getComputedTiming().endTime).filter(Number.isFinite));
  const fadeTiming = fade.effect.getTiming();
  const holdTime = fadeTiming.delay - complete;
  const seek = (time) => {
    for (const animation of animations) {
      animation.pause();
      animation.currentTime = time;
    }
  };
  const opacity = (element) => {
    let alpha = 1;
    for (let node = element; node !== svg; node = node.parentElement) alpha *= Number(getComputedStyle(node).opacity);
    return alpha;
  };
  const light = (core) => Number(getComputedStyle(core).fillOpacity) * opacity(core);
  seek(complete);
  const probes = edges.map((edge) => [0.25, 0.5, 0.75].map((fraction) =>
    edge.getPointAtLength(edge.getTotalLength() * fraction).matrixTransform(edge.getScreenCTM())));
  const strokeCoverage = (edge, i) => {
    if (opacity(edge) === 0) return 0;
    const toLocal = edge.getScreenCTM().inverse();
    const inked = probes[i].filter((point) => edge.isPointInStroke(point.matrixTransform(toLocal)));
    return inked.length / probes[i].length;
  };
  const frames = Array.from({ length: 81 }, (_, index) => {
    seek(complete * index / 80);
    return { stars: stars.map(light), lines: edges.map(strokeCoverage) };
  });
  const inverse = svg.getScreenCTM().inverse();
  const endpoints = edges.map((edge) => [0, edge.getTotalLength()].map((distance) => {
    const point = edge.getPointAtLength(distance).matrixTransform(edge.getScreenCTM()).matrixTransform(inverse);
    return [point.x, point.y];
  }));
  const lights = stars.map((core, i) => {
    const values = frames.map((frame) => frame.stars[i]);
    const peak = Math.max(...values);
    const center = new DOMPoint(core.cx.baseVal.value, core.cy.baseVal.value)
      .matrixTransform(core.getScreenCTM()).matrixTransform(inverse);
    return { x: center.x, y: center.y, onset: values.findIndex((v) => v > 0.001),
      peak, peakAt: values.indexOf(peak), settled: values.at(-1) };
  });
  const heldFrames = Array.from({ length: 31 }, (_, index) => {
    seek(complete + (holdTime - 1) * index / 30);
    return {
      stars: stars.map(light),
      chart: { opacity: Number(getComputedStyle(svg).opacity), box: svg.getBoundingClientRect().toJSON() },
      lines: edges.map((edge) => ({ box: edge.getBoundingClientRect().toJSON(),
        opacity: Number(getComputedStyle(edge).strokeOpacity) * opacity(edge) })),
    };
  });
  seek(fadeTiming.delay + fadeTiming.duration / 2);
  const fading = Number(getComputedStyle(svg).opacity);
  fade.finish();
  return { lights, endpoints, lines: frames.map((frame) => frame.lines), frameMs: complete / (frames.length - 1), heldFrames, holdTime, fading };
}

async function sampleStarlight({ png, points, scale }) {
  const image = new Image();
  image.src = `data:image/png;base64,${png}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  const { data } = ctx.getImageData(0, 0, image.width, image.height);
  const [paperR, paperG, paperB] = data;
  const percentile = (values, p) => values.sort((a, b) => a - b)[Math.floor(p * (values.length - 1))];
  return points.map(({ x, y }) => {
    const center = [], shoulder = [], nearWing = [], farWing = [];
    let redMinusBlue = 0;
    let shoulderLight = 0;
    for (let row = Math.floor(y - 4 * scale); row < y + 4 * scale; row++) {
      for (let col = Math.floor(x - 4 * scale); col < x + 4 * scale; col++) {
        const r = Math.hypot(col + 0.5 - x, row + 0.5 - y) / scale;
        const pixel = 4 * (row * image.width + col);
        const red = data[pixel] - paperR;
        const green = data[pixel + 1] - paperG;
        const blue = data[pixel + 2] - paperB;
        const light = (red + green + blue) / 3;
        if (r < 0.4) center.push(light);
        if (r >= 0.5 && r < 1) {
          shoulder.push(light);
          redMinusBlue += red - blue;
          shoulderLight += light;
        }
        if (r >= 2.4 && r < 2.8) nearWing.push(light);
        if (r >= 3.4 && r < 3.8) farWing.push(light);
      }
    }
    // At the same radius, rays lift the brightest pixels above the surrounding halo.
    return { warmth: redMinusBlue / shoulderLight, center: percentile(center, 0.5), shoulder: percentile(shoulder, 0.5),
      wing: percentile(nearWing, 0.5), ray: percentile(nearWing, 0.95), tip: percentile(farWing, 0.95) };
  });
}

export async function testConstellations(t, browser, origin) {
  const post = new URL('posts/winter-note/', origin).href;

  await t.test('keeps the constellation in the gutters of the post index', async (t) => {
    const page = await openPage(t, browser, origin, 0);
    await page.clock.fastForward(5500);
    const svg = page.locator(chart);
    await svg.waitFor();
    assert.ok(await svg.evaluate(fitsGutter));
  });

  await t.test('draws the Big Dipper’s growing lines between its stars and leaves the sky above empty', async (t) => {
    const dipper = constellations.findIndex(({ name }) => name.startsWith('Ursa Major'));
    const page = await openPage(t, browser, origin, (dipper + 0.5) / constellations.length, 'dark', 2);
    const svg = page.locator(chart);
    await t.waitFor(async () => {
      await page.clock.fastForward(1000);
      assert.equal(await svg.count(), 1);
    }, { timeout: 5000 });
    await svg.evaluate((svg) => {
      // Pausing the animation would miss artifacts that only appear during playback.
      for (const animation of svg.getAnimations({ subtree: true })) {
        animation.playbackRate = 0.1;
        animation.currentTime = 1850;
      }
    });
    // Simulate a playback frame that omits the stroke's placement transforms.
    const withoutPlacement = '.constellation-edge { translate: none !important; rotate: none !important; transform: none !important; }';
    for (const style of [undefined, withoutPlacement]) {
      const { data, info: { width, height } } = await sharp(await svg.screenshot({ style }))
        .extractChannel('red').raw().toBuffer({ resolveWithObject: true });
      const sky = data[0];
      assert.ok(data.subarray(0, width * Math.floor(height / 5)).every((pixel) => pixel === sky),
        'unexpected stroke above the Big Dipper during playback');
      assert.ok(data.some((pixel, i) => i % width === Math.floor(width / 2) && pixel > sky),
        'the growing connection between Alioth and Megrez should cross the middle of the chart');
    }
  });

  await t.test('draws one constellation outside the post, holds it, fades it and waits again', async (t) => {
    const page = await openPage(t, browser, post, 0);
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

    const { lights, endpoints, lines, frameMs, heldFrames, holdTime, fading } = await svg.evaluate(sampleDrawing);
    const { stars } = constellations[0];
    assert.equal(lights.length, stars.length);
    const [lead, ...companions] = lights.toSorted((a, b) => a.onset - b.onset);
    const [x, y] = stars.toSorted((a, b) => a[2] - b[2])[0];
    assert.ok(Math.hypot(lead.x - x, lead.y - y) < 0.01, 'the brightest catalog star lights first');
    const soloMs = (companions[0].onset - lead.onset) * frameMs;
    assert.ok(soloMs >= 1050 && soloMs <= 1350, `the lead should shine alone for about 1.2 s, got ${soloMs} ms`);
    assert.ok(lead.onset > 0 && lead.peakAt < companions[0].onset, 'the first glint crests before the group lights up');
    assert.ok(companions.at(-1).onset - companions[0].onset <= 1, 'companions appear together');
    const peakFrames = companions.map((star) => star.peakAt);
    assert.ok(Math.max(...peakFrames) - Math.min(...peakFrames) <= 2, 'weak glints crest together');
    assert.ok(companions.every((star) => star.peak <= lead.peak * 0.8), 'only the lead has a strong glint');
    assert.ok(lights.every((star) => star.peak > star.settled && star.settled > 0));
    assert.ok(new Set(lights.map((star) => star.settled)).size > 1, 'the resting light preserves magnitude differences');
    const starAt = ([x, y]) => stars.findIndex((star) => Math.hypot(star[0] - x, star[1] - y) < 0.01);
    const pair = (a, b) => [Math.min(a, b), Math.max(a, b)].join(':');
    const links = stars.flatMap((star, i) => star[3].map((j) => pair(i, j)));
    assert.deepEqual(endpoints.map(([a, b]) => pair(starAt(a), starAt(b))).sort(), links.sort(),
      'both ends of every finished line touch the intended catalog stars');
    assert.ok(lines[companions[0].onset - 1].every((coverage) => coverage === 0), 'no line leads to an unlit star');
    assert.ok(lines.at(-1).every((coverage, i) => coverage === 1 && lines.some((frame) => frame[i] > 0 && frame[i] < 1)),
      'each line grows towards its destination');
    const [formed] = heldFrames;
    assert.ok(holdTime >= 15_000 && holdTime <= 30_000 && formed.chart.opacity === 1);
    assert.ok(formed.lines.every((line) => line.opacity > 0), 'formed lines are visible and complete');
    for (const frame of heldFrames) {
      assert.deepEqual(frame.chart, formed.chart, 'the chart stays still and fully visible during the hold');
      assert.deepEqual(frame.lines, formed.lines, 'completed lines stay steady during the hold');
    }
    const lightChanges = heldFrames.slice(1).map((frame, i) =>
      frame.stars.map((value, j) => (value - heldFrames[i].stars[j]) / lights[j].settled));
    const dims = (change) => change < -0.01;
    const brightens = (change) => change > 0.01;
    for (const [i, { settled, peak }] of lights.entries()) {
      assert.ok(heldFrames.every(({ stars }) => stars[i] >= settled * 2 / 3 && stars[i] <= settled * 1.05 && stars[i] < peak),
        'held stars remain visible without flashing again');
      const changes = lightChanges.map((frame) => frame[i]);
      assert.ok(changes.some(dims) && changes.some(brightens), 'each star dims and brightens during the hold');
    }
    assert.ok(lightChanges.some((frame) => frame.some(dims) && frame.some(brightens)), 'some stars brighten while others dim');
    assert.ok(fading > 0 && fading < formed.chart.opacity);
    await svg.waitFor({ state: 'detached' });
    await page.clock.fastForward(4000);
    assert.equal(await svg.count(), 0);
    await page.clock.fastForward(1500);
    await svg.waitFor();
    assert.equal(await svg.count(), 1);
  });

  await t.test('holds colored starlight and tapered rays on Orion’s lead and bright companion', async (t) => {
    const orion = constellations.findIndex(({ name }) => name === 'Orion');
    const [rigel, betelgeuse] = constellations[orion].stars.toSorted((a, b) => a[2] - b[2]);
    const density = 5;
    const page = await openPage(t, browser, post, (orion + 0.5) / constellations.length, 'dark', density);
    const svg = page.locator(chart);
    // Let the renderer load between ticks instead of skipping straight to its deadline.
    await t.waitFor(async () => {
      await page.clock.fastForward(1000);
      assert.equal(await svg.count(), 1);
    }, { timeout: 5000 });
    const { clip, points, scale, formed, retained } = await svg.evaluate((svg, stars) => {
      const animations = svg.getAnimations({ subtree: true });
      const fade = animations.find((animation) => animation.effect.target === svg);
      const time = fade.effect.getTiming().delay - 1000;
      for (const animation of animations) {
        animation.pause();
        animation.currentTime = time;
      }
      const edges = [...svg.querySelectorAll('.constellation-edge')];
      const formed = getComputedStyle(svg).opacity === '1' && edges.length > 0 &&
        edges.every((edge) => getComputedStyle(edge).opacity === '1');
      const retained = svg.getAnimations({ subtree: true })
        .filter((animation) => animation.effect.getComputedTiming().endTime <= time)
        .map((animation) => animation.animationName);
      for (const edge of edges) edge.style.visibility = 'hidden';
      const { left, top, right, bottom } = svg.getBoundingClientRect();
      const x = Math.floor(left), y = Math.floor(top);
      const clip = { x, y, width: Math.ceil(right) - x, height: Math.ceil(bottom) - y };
      const matrix = svg.getScreenCTM();
      const points = stars.map(([sx, sy]) => {
        const point = new DOMPoint(sx, sy).matrixTransform(matrix);
        return { x: point.x - x, y: point.y - y };
      });
      return { clip, points, scale: Math.hypot(matrix.a, matrix.b), formed, retained };
    }, [rigel.slice(0, 2), betelgeuse.slice(0, 2)]);
    assert.ok(formed, 'capture the completed figure before it fades');
    assert.deepEqual(retained, [], 'finished entrance effects should not be retained during the hold');
    const png = (await page.screenshot({ clip })).toString('base64');
    const [cool, warm] = await page.evaluate(sampleStarlight, {
      png, points: points.map(({ x, y }) => ({ x: x * density, y: y * density })), scale: scale * density,
    });
    assert.ok(cool.warmth < -0.03 && warm.warmth > 0.03,
      `Rigel should appear cool and Betelgeuse warm (${cool.warmth}, ${warm.warmth})`);
    for (const [name, { center, shoulder, wing, ray, tip }] of [['Rigel', cool], ['Betelgeuse', warm]]) {
      assert.ok(center > shoulder + 4 && shoulder > wing + 4, `${name} should dim away from its center`);
      assert.ok(ray - wing > center * 0.1 && ray - tip > center * 0.08,
        `${name} should have tapered rays visible in the hold`);
    }
  });

  await t.test('cancels and restarts when theme, motion preference, available space or visibility changes', async (t) => {
    const page = await openPage(t, browser, post, 0.999);
    const svg = page.locator(chart);
    const picker = page.getByRole('combobox', { name: 'Theme' });
    const setMotion = async (preference) => {
      // The virtual clock does not deliver Chromium's media-query change events.
      const received = await page.evaluateHandle((preference) => {
        const state = { matches: false };
        matchMedia(`(prefers-reduced-motion: ${preference})`).addEventListener('change', (event) => {
          state.matches = event.matches;
        }, { once: true });
        return state;
      }, preference);
      await page.emulateMedia({ reducedMotion: preference });
      await page.waitForFunction((state) => state.matches, received);
      await received.dispose();
    };
    const show = async () => {
      // Wait for layout before advancing the constellation's timer.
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
    await setMotion('reduce');
    await stayOff();
    await setMotion('no-preference');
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

  await t.test('warms the renderer during the wait and recovers from a failed first request', async (t) => {
    const page = await openPage(t, browser, post, 0.999, 'light');
    const svg = page.locator(chart);
    let attempts = 0;
    let retry;
    await page.route(/\.js(?:\?|$)/, async (route) => {
      if (++attempts === 1) await route.abort();
      else retry = route;
    });
    await page.getByRole('combobox', { name: 'Theme' }).selectOption('dark');
    await t.waitFor(() => assert.ok(retry), { timeout: 2000 });
    await page.clock.fastForward(15_000);
    await retry.continue();
    await (await retry.request().response()).finished();
    assert.equal(await svg.count(), 0, 'downloading does not start the animation early');
    await page.clock.fastForward(5000);
    await svg.waitFor();
    assert.equal(attempts, 2, 'a transient failure needs only one retry');
  });

  await t.test('stops repeated failures and starts a new wait on reconnect', async (t) => {
    const page = await openPage(t, browser, post, 0, 'light');
    const svg = page.locator(chart);
    let failures = 0;
    await page.route(/\.js(?:\?|$)/, async (route) => { await route.abort(); failures++; }, { times: 2 });
    await page.getByRole('combobox', { name: 'Theme' }).selectOption('dark');
    await t.waitFor(() => assert.equal(failures, 2));
    await page.clock.fastForward(30_000);
    assert.equal(await svg.count(), 0, 'do not keep retrying a broken asset');
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.clock.fastForward(4000);
    assert.equal(await svg.count(), 0);
    await page.clock.fastForward(1500);
    await svg.waitFor();
  });

  await t.test('a renderer that misses the whole window starts a fresh wait', async (t) => {
    const page = await openPage(t, browser, post, 0, 'light');
    const svg = page.locator(chart);
    let slow;
    await page.route('**/*.js', (route) => { slow = route; }, { times: 1 });
    await page.getByRole('combobox', { name: 'Theme' }).selectOption('dark');
    await page.clock.fastForward(23_000);
    await t.waitFor(() => assert.ok(slow));
    await slow.continue();
    await (await slow.request().response()).finished();
    await page.clock.fastForward(4000);
    assert.equal(await svg.count(), 0, 'an overdue chart should not flash on arrival');
    await page.clock.fastForward(1500);
    await svg.waitFor();
  });

  await t.test('defers drawing styles and ignores downloads from a previous wait', async (t) => {
    const page = await openPage(t, browser, post, 0, 'light');
    const picker = page.getByRole('combobox', { name: 'Theme' });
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
    const beforeReveal = await page.evaluate(() => Array.from(document.styleSheets,
      (sheet) => Array.from(sheet.cssRules, (rule) => rule.cssText).join('\n')).join('\n'));
    await page.clock.fastForward(1500);
    await svg.waitFor();
    assert.equal(await svg.count(), 1);
    const names = await svg.evaluate((el) =>
      [...new Set(el.getAnimations({ subtree: true }).map((animation) => animation.animationName))]);
    assert.ok(names.length > 0);
    for (const name of names) assert.ok(!beforeReveal.includes(`@keyframes ${name} `), `${name} installed before reveal`);
  });
}
