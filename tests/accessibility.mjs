import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const axeScript = fileURLToPath(import.meta.resolve('axe-core/axe.min.js'));
const viewport = { width: 360, height: 720 };

function contrastRatio(element, { property, surface }) {
  const pixel = document.createElement('canvas').getContext('2d');
  function luminance(color) {
    pixel.fillStyle = color;
    pixel.fillRect(0, 0, 1, 1);
    const [r, g, b] = Array.from(pixel.getImageData(0, 0, 1, 1).data, (byte) => {
      const v = byte / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const paper = luminance(getComputedStyle(element.closest(surface)).backgroundColor);
  const ink = luminance(getComputedStyle(element)[property]);
  return (Math.max(paper, ink) + 0.05) / (Math.min(paper, ink) + 0.05);
}

export async function testAccessibility(t, browser, origin, hangulSample) {
  await t.test('the first Tab skips the menu and the next Tab reaches the first post without JavaScript', async (t) => {
    const page = await browser.newPage({ viewport, javaScriptEnabled: false });
    t.after(() => page.close());
    await page.goto(origin);
    const main = page.getByRole('main');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to main content' });
    assert.ok(await skip.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return el.matches(':focus-visible') && style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0 &&
        document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === el;
    }), 'the skip link is focused and unobscured');
    await page.keyboard.press('Enter');
    assert.ok(await main.evaluate((el) => el === document.activeElement), 'the skip link must focus main');
    await page.keyboard.press('Tab');
    assert.ok(await main.getByRole('link', { name: 'Latest post' }).evaluate((el) => el.matches(':focus-visible')));
  });

  await t.test('the wordmark cursor blinks unless the reader prefers reduced motion', async (t) => {
    const page = await browser.newPage({ viewport, javaScriptEnabled: false, reducedMotion: 'no-preference' });
    t.after(() => page.close());
    await page.goto(origin);
    const wordmark = page.getByRole('link', { name: 'Test Blog', exact: true });
    const opacity = () => wordmark.evaluate((el) => Number(getComputedStyle(el, '::after').opacity));
    await t.waitFor(async () => {
      const value = await opacity();
      assert.ok(value > 0 && value < 0.9, 'the cursor fades');
    }, { timeout: 5000 });
    await t.waitFor(async () => assert.equal(await opacity(), 1), { timeout: 5000 });

    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.ok(await wordmark.evaluate((el) => {
      const cursor = getComputedStyle(el, '::after');
      return cursor.content !== 'none' && cursor.display !== 'none' && cursor.opacity === '1' &&
        el.getAnimations({ subtree: true }).length === 0;
    }), 'reduced motion leaves the cursor visible and still');
  });

  await t.test('a reader can scroll a data table and identify completed tasks', async (t) => {
    const page = await browser.newPage({ viewport });
    t.after(() => page.close());
    await page.goto(new URL('posts/winter-note/', origin).href);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    assert.ok(await page.getByText('Table of contents', { exact: true }).evaluate((el) => el === document.activeElement));
    await page.keyboard.press('Space');
    await page.keyboard.press('Tab');
    const scroll = page.getByRole('group', { name: 'Scroll table horizontally' });
    assert.ok(await scroll.evaluate((el) => el.matches(':focus-visible')));
    assert.equal(await scroll.getByRole('columnheader', { name: 'Snow depth' }).count(), 1);
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.activeElement.scrollLeft > 0);
    await page.keyboard.press('Tab');
    assert.ok(await page.getByRole('link', { name: 'observer profile' }).evaluate((el) => el.matches(':focus-visible')));
    for (const [name, checked] of [
      ['Check the markings', true], ['Inspect the tape measure', false],
      ['Organize the photos', false], ['Update the log: Observation notes', false],
    ]) {
      assert.equal(await page.getByRole('checkbox', { name, exact: true, checked, disabled: true }).count(), 1, name);
    }
    const note = page.getByRole('textbox', { name: 'Observation notes', exact: true });
    await page.getByText('Observation notes', { exact: true }).click();
    assert.ok(await note.evaluate((el) => el === document.activeElement));
    await note.fill('14 cm');
    assert.equal(await page.getByRole('checkbox', { name: 'Update the log: Observation notes', exact: true }).count(), 1,
      'editing a separate field must not rename the task');
    await page.setViewportSize({ width: 1280, height: 720 });
    await scroll.waitFor({ state: 'hidden', timeout: 5000 });
    await page.setViewportSize(viewport);
    await scroll.waitFor({ state: 'visible', timeout: 5000 });
  });

  await t.test('Chromium can scroll a wide table and skip a fitting table without JavaScript', async (t) => {
    const page = await browser.newPage({ viewport, javaScriptEnabled: false });
    t.after(() => page.close());
    await page.goto(new URL('posts/winter-note/', origin).href);
    await page.getByText('Table of contents', { exact: true }).press('Space');
    await page.keyboard.press('Tab');
    await page.keyboard.press('ArrowRight');
    await t.waitFor(async () => assert.ok(await page.evaluate(() => document.activeElement.scrollLeft > 0)));
    await page.keyboard.press('Tab');
    assert.ok(await page.getByRole('link', { name: 'observer profile' }).evaluate((el) => el === document.activeElement));
  });

  await t.test('keyboard search accepts Hangul and English queries and restores focus on clear', async (t) => {
    const page = await browser.newPage({ viewport });
    t.after(() => page.close());
    await page.goto(origin);
    await page.getByRole('navigation', { name: 'Main menu' }).getByRole('link', { name: 'Search' }).press('Enter');
    const search = page.getByRole('search');
    assert.equal(await search.count(), 1);
    const input = search.getByRole('searchbox', { name: 'Search the blog' });
    const clear = search.getByRole('button', { name: 'Clear' });
    const status = search.getByRole('status');
    const isFocused = (element) => element.evaluate((el) => el === document.activeElement);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    assert.ok(await isFocused(input));

    await page.keyboard.insertText(hangulSample);
    await page.keyboard.press('Enter');
    await status.filter({ hasText: `1 result for "${hangulSample}"` }).waitFor();
    await search.getByRole('link', { name: 'Latest post' }).waitFor();
    await page.keyboard.press('Tab');
    assert.ok(await isFocused(clear));
    await page.keyboard.press('Space');
    assert.equal(await input.inputValue(), '');
    assert.ok(await isFocused(input));
    assert.equal(await search.getByRole('link').count(), 0);

    await page.keyboard.type('Almanac');
    await status.filter({ hasText: '1 result for "Almanac"' }).waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await input.inputValue(), '');
    assert.ok(await isFocused(input));
    assert.equal(await search.getByRole('link').count(), 0);
    await page.keyboard.type('Almanac');
    const result = search.getByRole('link', { name: /Earlier Almanac entry/ });
    await result.waitFor();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    assert.ok(await isFocused(result));
    await page.keyboard.press('Enter');
    await page.waitForURL(new URL('posts/old/', origin).href);
  });

  await t.test('search provides an archive link when JavaScript is disabled', async (t) => {
    const page = await browser.newPage({ viewport, javaScriptEnabled: false });
    t.after(() => page.close());
    await page.goto(new URL('search/', origin).href);
    await page.getByText(/Enable JavaScript to search posts/).waitFor();
    assert.equal(await page.getByRole('searchbox', { disabled: false }).count(), 0);
    assert.equal(await page.getByRole('main').getByRole('link', { name: 'browse the archive' }).getAttribute('href'), '/archive/');
  });

  await t.test('keyboard focus stays visible on the theme icon in forced colors', async (t) => {
    const page = await browser.newPage({ viewport, forcedColors: 'active', reducedMotion: 'reduce' });
    t.after(() => page.close());
    await page.goto(origin);
    const header = page.getByRole('banner');
    const unfocused = await header.screenshot();
    await header.getByRole('link', { name: 'Search' }).press('Tab');
    assert.ok(await header.getByRole('combobox', { name: 'Theme' }).evaluate((el) => el.matches(':focus-visible')));
    assert.notDeepEqual(await header.screenshot(), unfocused, 'tabbing to Theme should visibly mark the control');
  });

  await t.test('links, icons and control borders contrast with their backgrounds in both palettes', async (t) => {
    const page = await browser.newPage({ viewport });
    t.after(() => page.close());
    for (const [route, control, property, surface, minimum] of [
      ['', page.getByRole('main').getByRole('link', { name: 'Latest post', exact: true }), 'color', 'body', 4.5],
      ['posts/notes/recent/', page.getByRole('article').getByRole('link', { name: 'Markdown', exact: true }), 'color', 'body', 4.5],
      ['about/', page.getByRole('banner').locator('.theme-glyph'), 'stroke', 'body', 3],
      ['search/', page.getByRole('searchbox'), 'borderTopColor', 'body', 3],
      ['posts/winter-note/', page.getByRole('button', { name: 'Copy', exact: true }).first(), 'borderTopColor', 'figcaption', 3],
    ]) {
      await page.goto(new URL(route, origin).href);
      for (const colorScheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme });
        const ratio = await control.evaluate(contrastRatio, { property, surface });
        assert.ok(ratio >= minimum, `/${route} ${colorScheme} ${property}: ${ratio.toFixed(2)}:1, expected ${minimum}:1`);
      }
    }
  });

  await t.test('published page types pass automated WCAG A and AA checks in both palettes', async (t) => {
    const page = await browser.newPage({ viewport });
    t.after(() => page.close());
    const failures = [];
    for (const route of ['', '2/', 'archive/', 'tags/', 'tags/Markdown/', 'categories/', 'categories/Dev/',
      'about/', 'posts/winter-note/', 'posts/notes/recent/', 'search/', 'missing-page/']) {
      const response = await page.goto(new URL(route, origin).href);
      assert.equal(response.status(), route === 'missing-page/' ? 404 : 200, route);
      const main = page.getByRole('main');
      assert.equal(await main.count(), 1, route);
      assert.equal(await main.getByRole('heading', { level: 1 }).count(), 1, route);
      if (route === 'posts/notes/recent/') {
        assert.equal(await main.getByRole('heading', { level: 3, name: 'Preparation and setup', exact: true }).count(), 1);
      }
      if (route === 'search/') {
        await page.getByRole('searchbox').fill('Almanac');
        await page.getByRole('link', { name: /Earlier Almanac entry/ }).waitFor();
      }
      await page.addScriptTag({ path: axeScript });
      for (const colorScheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme });
        const violations = await page.evaluate(async () => {
          const { violations } = await window.axe.run({ runOnly: {
            type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
          } });
          return violations.flatMap(({ id, nodes }) => nodes.map(({ target }) => `${id} on ${target}`));
        });
        failures.push(...violations.map((issue) => `/${route} (${colorScheme}): ${issue}`));
      }
    }
    assert.deepEqual(failures, []);
  });
}
