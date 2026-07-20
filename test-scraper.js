const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const { readCounterFromFrame, parseProductCounterPayload, installLiveCounterWatcher } = require('./scraper');

function browserExecutable() {
  if (process.env.SKIP_BROWSER_TESTS === '1') return undefined;
  const candidates = [
    process.env.CHROMIUM_EXECUTABLE_PATH,
    '/usr/bin/chromium',
    chromium.executablePath()
  ].filter(Boolean);
  return candidates.find((candidate) => fs.existsSync(candidate));
}

const executablePath = browserExecutable();

test('extracts the counter from an exact selector', { skip: !executablePath }, async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath,
    args: process.getuid?.() === 0 ? ['--no-sandbox', '--disable-setuid-sandbox'] : []
  });
  try {
    const page = await browser.newPage();
    await page.setContent(`
      <section>
        <span>Cards PhyzBatched</span>
        <strong id="counter"><span>612</span><span>,345</span><span>,678</span></strong>
      </section>
    `);
    const result = await readCounterFromFrame(page.mainFrame(), {
      counterSelector: '#counter',
      counterLabel: 'Cards PhyzBatched'
    });
    assert.equal(result.value, 612345678);
    assert.equal(result.confidence, 'high');
  } finally {
    await browser.close();
  }
});

test('extracts the counter from text near the label without a selector', { skip: !executablePath }, async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath,
    args: process.getuid?.() === 0 ? ['--no-sandbox', '--disable-setuid-sandbox'] : []
  });
  try {
    const page = await browser.newPage();
    await page.setContent(`
      <div class="counter-card">
        <div>Cards PhyzBatched</div>
        <div class="digits">612,345,678</div>
      </div>
    `);
    const result = await readCounterFromFrame(page.mainFrame(), {
      counterSelector: '',
      counterLabel: 'Cards PhyzBatched'
    });
    assert.equal(result.value, 612345678);
    assert.match(result.source, /Text near/);
  } finally {
    await browser.close();
  }
});


test('extracts only the Cards PhyzBatched value from a product-page JSON payload', () => {
  const payload = JSON.stringify({
    maximumSortSpeed: 3600,
    cardsPhyzBatched: 987654321,
    target: 1000000000,
    timestamp: 1784050000000
  });
  assert.equal(parseProductCounterPayload(payload), 987654321);
});

test('ignores unrelated payloads that do not identify the Cards PhyzBatched counter', () => {
  assert.equal(parseProductCounterPayload('{"target":1000000000,"other":987654321}'), null);
});

test('extracts a large counter placed immediately above the label', { skip: !executablePath }, async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath,
    args: process.getuid?.() === 0 ? ['--no-sandbox', '--disable-setuid-sandbox'] : []
  });
  try {
    const page = await browser.newPage();
    await page.setContent(`
      <section>
        <h3>987,654,321</h3>
        <h4>Cards PhyzBatched</h4>
        <p>Over 1,975.31 tons of cards have been processed.</p>
      </section>
    `);
    const result = await readCounterFromFrame(page.mainFrame(), {
      counterSelector: '',
      counterLabel: 'Cards PhyzBatched'
    });
    assert.equal(result.value, 987654321);
    assert.match(result.source, /beside/);
  } finally {
    await browser.close();
  }
});


test('cached DOM watcher reports a counter mutation without rescanning the page', { skip: !executablePath }, async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath,
    args: process.getuid?.() === 0 ? ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'] : ['--disable-gpu']
  });
  try {
    const page = await browser.newPage();
    const payloads = [];
    await page.exposeBinding('__tcgCounterBridge', (_source, payload) => {
      payloads.push(payload);
    });
    await page.setContent(`
      <section>
        <h3 id="live-counter">987,654,321</h3>
        <h4>Cards PhyzBatched</h4>
      </section>
    `);
    const initial = await installLiveCounterWatcher(page, {
      counterSelector: '#live-counter',
      counterLabel: 'Cards PhyzBatched'
    });
    assert.equal(initial.elementConnected, true);
    await page.locator('#live-counter').evaluate((element) => {
      element.textContent = '987,654,999';
    });
    await page.waitForTimeout(100);
    assert.ok(payloads.some((payload) => payload.raw.includes('987,654,999')));
  } finally {
    await browser.close();
  }
});
