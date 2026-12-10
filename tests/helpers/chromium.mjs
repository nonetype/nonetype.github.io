import { chromium } from 'playwright-core';

const executablePath = process.env.CHROME_BIN;
export const chromiumOptions = {
  skip: !executablePath && 'set CHROME_BIN to run the browser checks',
};

export async function launchChromium(t) {
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  return browser;
}
