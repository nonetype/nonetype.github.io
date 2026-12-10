import assert from 'node:assert/strict';
import { glob } from 'node:fs/promises';
import test from 'node:test';
import { constellations } from '../src/lib/constellations.ts';
import { testAccessibility } from './accessibility.mjs';
import { testConstellations } from './constellations.mjs';
import { chromiumOptions, launchChromium } from './helpers/chromium.mjs';
import { almanacTitle, hangulSample, preparePublishedSite } from './helpers/published-site.mjs';
import { startPreview } from './helpers/site.mjs';

test('constellation charts stay in bounds and connect only to earlier stars', () => {
  const names = constellations.map(({ name }) => name);
  for (const required of ['Ursa Major', 'Ursa Minor', 'Orion', 'Cassiopeia', 'Cygnus', 'Leo', 'Scorpius',
    'Taurus', 'Crux', 'Gemini', 'Lyra', 'Pegasus']) {
    assert.ok(names.some((name) => name === required || name.startsWith(`${required} (`)), required);
  }
  for (const { name, stars } of constellations) {
    const linked = new Set();
    for (const [index, [x, y, magnitude, connectsTo, colorIndex]] of stars.entries()) {
      assert.ok([x, y].every((p) => p >= 0 && p <= 100) && Number.isFinite(magnitude), name);
      assert.ok(colorIndex === undefined || Number.isFinite(colorIndex), name);
      for (const earlier of connectsTo) {
        assert.ok(Number.isInteger(earlier) && earlier >= 0 && earlier < index, name);
        linked.add(earlier).add(index);
      }
    }
    assert.ok(stars.length > 1 && linked.size === stars.length, name);
  }
});

test('renders the site layout and theme in Chromium', chromiumOptions, async (t) => {
  const { root, dist, rebuild } = await preparePublishedSite(t);
  rebuild();
  const origin = await startPreview(t, root);
  const browser = await launchChromium(t);

  await t.test('loads the home theme without chained stylesheet requests', async (t) => {
    const view = await browser.newPage({ javaScriptEnabled: false });
    t.after(() => view.close());
    const sheets = [];
    view.on('request', (request) => {
      if (request.resourceType() === 'stylesheet') sheets.push(request.url());
    });
    await view.goto(origin);
    const linked = await view.locator('link[rel~="stylesheet"]').evaluateAll((links) => links.map((link) => link.href));
    assert.deepEqual(sheets.filter((url) => !linked.includes(url)), []);
  });

  await t.test('accessible browsing', (t) => testAccessibility(t, browser, origin, hangulSample));
  await t.test('dark-mode constellations', (t) => testConstellations(t, browser, origin));

  const paperColor = (view) => view.locator('body').evaluate((body) => getComputedStyle(body).backgroundColor);

  await t.test('follows the system palette and remembers the selected theme on another page', async (t) => {
    const context = await browser.newContext({ colorScheme: 'light' });
    t.after(() => context.close());
    const home = await context.newPage();
    const picker = (view) => view.getByRole('combobox', { name: 'Theme', exact: true });
    await home.goto(origin);
    assert.equal(await picker(home).inputValue(), 'system');
    const about = await context.newPage();
    await about.goto(new URL('about/', origin).href);
    assert.equal(await picker(about).inputValue(), 'system');
    const light = await paperColor(home);
    await home.emulateMedia({ colorScheme: 'dark' });
    const dark = await paperColor(home);
    assert.notEqual(dark, light);

    const waitForHomePalette = (color) => home.waitForFunction((expected) =>
      getComputedStyle(document.body).backgroundColor === expected, color);
    await picker(home).selectOption({ label: 'Light' });
    assert.equal(await paperColor(home), light);
    assert.equal(await home.evaluate(() => localStorage.getItem('nonetype-theme')), 'light');
    await picker(about).getByRole('option', { name: 'Light', selected: true }).waitFor({ state: 'attached' });
    await about.getByRole('banner').getByRole('link', { name: 'Search' }).press('Tab');
    assert.ok(await picker(about).evaluate((el) => el.matches(':focus-visible')));
    await about.keyboard.press('Space');
    await about.keyboard.press('End');
    await about.keyboard.press('Enter');
    assert.equal(await picker(about).inputValue(), 'dark');
    await waitForHomePalette(dark);
    await home.emulateMedia({ colorScheme: 'light' });
    assert.equal(await paperColor(home), dark);

    const search = await context.newPage();
    await search.goto(new URL('search/', origin).href);
    assert.equal(await picker(search).inputValue(), 'dark');
    assert.equal(await paperColor(search), dark);
    const fieldColor = () => search.getByRole('searchbox').evaluate((field) => getComputedStyle(field).backgroundColor);
    const darkField = await fieldColor();
    await picker(search).selectOption({ label: 'System' });
    assert.equal(await search.evaluate(() => localStorage.getItem('nonetype-theme')), null);
    assert.equal(await paperColor(search), light);
    assert.notEqual(await fieldColor(), darkField);
    await picker(about).getByRole('option', { name: 'System', selected: true }).waitFor({ state: 'attached' });
    await waitForHomePalette(light);
    await search.reload();
    assert.equal(await picker(search).inputValue(), 'system');
    await search.emulateMedia({ colorScheme: 'dark' });
    assert.equal(await paperColor(search), dark);
  });

  await t.test('uses the selected site palette for Markdown code backgrounds and syntax tokens', async (t) => {
    const view = await browser.newPage();
    t.after(() => view.close());
    await view.goto(new URL('posts/winter-note/', origin).href);
    const picker = view.getByRole('combobox', { name: 'Theme' });
    const pre = view.locator('pre').first();
    const tokenColor = (text) => pre.getByText(text, { exact: true }).evaluate((el) => getComputedStyle(el).color);
    const light = { background: 'rgb(255, 255, 255)', keyword: 'rgb(215, 58, 73)', string: 'rgb(3, 47, 98)' };
    const dark = { background: 'rgb(36, 41, 46)', keyword: 'rgb(249, 117, 131)', string: 'rgb(158, 203, 255)' };
    for (const [os, selection, expected] of [
      ['light', 'system', light], ['dark', 'system', dark],
      ['dark', 'light', light], ['light', 'dark', dark],
    ]) {
      await view.emulateMedia({ colorScheme: os });
      if (await picker.inputValue() !== selection) await picker.selectOption(selection);
      assert.deepEqual({
        background: await pre.evaluate((el) => getComputedStyle(el).backgroundColor),
        keyword: await tokenColor('const'),
        string: await tokenColor("'north_ridge'"),
      }, expected, `OS ${os}, site ${selection}`);
    }
  });

  await t.test('follows system changes without JavaScript and switches when storage is blocked', async (t) => {
    const reader = await browser.newPage({ javaScriptEnabled: false, colorScheme: 'dark' });
    t.after(() => reader.close());
    await reader.goto(new URL('about/', origin).href);
    assert.equal(await reader.getByRole('combobox', { name: 'Theme' }).count(), 0);
    const dark = await paperColor(reader);
    await reader.emulateMedia({ colorScheme: 'light' });
    const light = await paperColor(reader);
    assert.notEqual(light, dark);

    const restricted = await browser.newPage({ colorScheme: 'light' });
    t.after(() => restricted.close());
    const errors = [];
    restricted.on('pageerror', (error) => errors.push(error.message));
    await restricted.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() { throw new DOMException('Storage is blocked', 'SecurityError'); },
      });
    });
    await restricted.goto(new URL('about/', origin).href);
    const picker = restricted.getByRole('combobox', { name: 'Theme' });
    assert.equal(await picker.inputValue(), 'system');
    await picker.selectOption({ label: 'Dark' });
    assert.equal(await paperColor(restricted), dark);
    assert.deepEqual(errors, []);
  });

  await t.test('paints the post background all the way to the viewport edge', async (t) => {
    const view = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    t.after(() => view.close());
    await view.goto(new URL('posts/winter-note/', origin).href);
    const body = await view.locator('body').boundingBox();
    const swatch = (x) => view.screenshot({ clip: { x, y: 1, width: 1, height: 1 } });
    for (const colorScheme of ['light', 'dark']) {
      await view.emulateMedia({ colorScheme });
      assert.deepEqual(await swatch(0), await swatch(Math.ceil(body.x) + 1), colorScheme);
    }
  });

  await t.test('fits every published page and its header theme picker on phones, tablets, and desktops', async (t) => {
    const files = await Array.fromAsync(glob('**/*.html', { cwd: dist }));
    for (const [width, height, touch] of [[320, 640, true], [768, 1024, true], [1280, 800, false]]) {
      const view = await browser.newPage({ viewport: { width, height }, isMobile: touch, hasTouch: touch });
      t.after(() => view.close());
      for (const file of files) {
        const missing = file === '404.html';
        const url = new URL(missing ? 'missing-page/' : file.replace(/index\.html$/, ''), origin);
        const response = await view.goto(url.href);
        const screen = `${url.pathname} at ${width}px`;
        assert.equal(response.status(), missing ? 404 : 200, screen);
        const picker = view.getByRole('banner').getByRole('combobox', { name: 'Theme', exact: true });
        assert.ok(await picker.isVisible(), `${screen} has no theme picker in the header`);
        const [pageWidth, available] = await view.evaluate(() => {
          const root = document.documentElement;
          return [root.scrollWidth, root.clientWidth];
        });
        assert.ok(pageWidth <= Math.min(width, available), `${screen} needs ${pageWidth}px`);
      }
    }
  });

  await t.test('keeps mobile navigation and theme controls large enough to tap', async (t) => {
    const view = await browser.newPage({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
    t.after(() => view.close());
    const header = view.getByRole('banner');
    const picker = header.getByRole('combobox', { name: 'Theme', exact: true });
    for (const route of ['', 'about/']) {
      await view.goto(new URL(route, origin).href);
      for (const control of await view.locator('nav a').or(picker).all()) {
        const box = await control.boundingBox();
        assert.ok(box && box.width >= 44 && box.height >= 44, await control.textContent());
      }
      const search = await header.getByRole('link', { name: 'Search' }).boundingBox();
      const theme = await picker.boundingBox();
      assert.ok(search && theme && theme.x >= search.x + search.width &&
        theme.y < search.y + search.height && search.y < theme.y + theme.height,
        'the theme picker should sit to the right of Search on the same row');
    }
    await view.addStyleTag({ content: ':root { font-size: 200%; }' });
    const box = await picker.boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= view.viewportSize().width,
      'the theme picker should stay on screen with enlarged text');
  });

  await t.test('shows a distinct icon for each mode without resizing the header control', async (t) => {
    const view = await browser.newPage();
    t.after(() => view.close());
    await view.goto(new URL('about/', origin).href);
    const header = view.getByRole('banner');
    const search = await header.getByRole('link', { name: 'Search' }).boundingBox();
    const picker = header.getByRole('combobox', { name: 'Theme', exact: true });
    await view.addStyleTag({ content: ':root { color-scheme: light !important; }' });
    for (const spacing of ['normal', '0.12em']) {
      await view.addStyleTag({ content: `select { letter-spacing: ${spacing}; }` });
      const faces = new Set();
      for (const label of ['System', 'Light', 'Dark']) {
        await picker.selectOption({ label });
        const { width, height } = await picker.boundingBox();
        assert.deepEqual([width, height], [search.width, search.height], `${label} at ${spacing} spacing`);
        faces.add((await picker.screenshot()).toString('base64'));
      }
      assert.equal(faces.size, 3, 'the three icons must differ even in the same color palette');
    }
  });

  await t.test('emphasizes post titles on the home index and section titles on topic pages', async (t) => {
    const page = await browser.newPage({ viewport: { width: 360, height: 720 } });
    t.after(() => page.close());
    const headingSize = (level) => page.getByRole('main').getByRole('heading', { level }).first()
      .evaluate((heading) => parseFloat(getComputedStyle(heading).fontSize));
    for (const [route, titleFirst] of [
      ['/', true], ['/2/', true], ['/tags/Markdown/', false], ['/categories/Dev/', false],
    ]) {
      await page.goto(new URL(route, origin).href);
      const sectionSize = await headingSize(1);
      const postSize = await headingSize(2);
      assert.ok(titleFirst ? postSize > sectionSize : sectionSize > postSize, `heading hierarchy on ${route}`);
    }
  });

  await t.test('keeps a long post title readable with its publication date', async (t) => {
    const list = await browser.newPage({ viewport: { width: 320, height: 720 } });
    t.after(() => list.close());
    await list.goto(new URL('2/', origin).href);
    const title = list.getByRole('heading', { level: 2, name: almanacTitle }).getByRole('link');
    const date = list.getByText('2026-01-01', { exact: true });

    const mobileTitle = await title.boundingBox();
    const mobileDate = await date.boundingBox();
    assert.ok(mobileDate.y >= mobileTitle.y + mobileTitle.height, 'the date follows the full title');
    assert.ok(await title.evaluate((link) => {
      const text = document.createRange();
      text.selectNodeContents(link);
      return [...text.getClientRects()].every((rect) => rect.left >= 0 && rect.right <= innerWidth);
    }), 'the whole technical name fits on screen');

    await list.setViewportSize({ width: 1280, height: 720 });
    const wideTitle = await title.boundingBox();
    const wideDate = await date.boundingBox();
    assert.ok(wideDate.x >= wideTitle.x + wideTitle.width &&
      wideDate.y < wideTitle.y + wideTitle.height && wideTitle.y < wideDate.y + wideDate.height,
      'the date sits beside the title');
    await title.press('Enter');
    await list.waitForURL(new URL('posts/old/', origin).href);
  });

  await t.test('applies root design token overrides to the published page', async (t) => {
    const page = await browser.newPage({ viewport: { width: 360, height: 720 } });
    t.after(() => page.close());
    await page.goto(new URL('posts/winter-note/', origin).href);
    await page.addStyleTag({ content: `:root {
      --prose-tint: rgb(31 70 80);
      --font-size-meta: 18px;
      --space-sm: 11px;
      --space-lg: 23px;
      --border-width: 3px;
      --content-width: 300px;
    }` });
    for (const [selector, property, expected] of [
      ['.prose th', 'background-color', 'rgb(31, 70, 80)'],
      ['time', 'font-size', '18px'],
      ['body', 'padding-inline-start', '23px'],
      ['.site-header nav', 'column-gap', '11px'],
      ['.site-header', 'border-bottom-width', '3px'],
      ['.prose td', 'border-bottom-width', '3px'],
      ['body', 'width', '300px'],
    ]) {
      const actual = await page.locator(selector).first().evaluate(
        (element, name) => getComputedStyle(element).getPropertyValue(name), property);
      assert.equal(actual, expected, `${selector} { ${property} }`);
    }
  });
});
