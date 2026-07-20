'use strict';

const { chromium } = require('playwright');
const { parseCounter, parseCounterNearLabel } = require('./counter-parser');
const { PRODUCT_COUNTER_URL, PRODUCT_COUNTER_LABEL } = require('./config');

const WATCHER_VERSION = 3;
const READING_HEARTBEAT_MS = 1000;

function normalizeCounterKey(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function parseProductCounterPayload(value) {
  const text = String(value || '');
  if (!normalizeCounterKey(text).includes('cardsphyzbatched')) return null;

  const patterns = [
    /cards[\s_-]*phyzbatched["'\s:=]*([0-9][0-9,._\s\u00A0]{5,24})/i,
    /["']cardsPhyzBatched["']\s*:\s*["']?([0-9][0-9,._\s\u00A0]{5,24})/i,
    /([0-9][0-9,._\s\u00A0]{5,24})[^a-z0-9]{0,80}cards[\s_-]*phyzbatched/i
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match) continue;
    const parsed = parseCounter(match[1]);
    if (parsed !== null) return parsed;
  }

  return parseCounterNearLabel(text, PRODUCT_COUNTER_LABEL);
}

function elementDescription(element) {
  if (!element) return 'Not found';
  const id = element.id ? `#${element.id}` : '';
  const classes = typeof element.className === 'string'
    ? element.className.trim().split(/\s+/).filter(Boolean).slice(0, 3).map((item) => `.${item}`).join('')
    : '';
  return `${String(element.tagName || 'element').toLowerCase()}${id}${classes}`.slice(0, 180);
}

async function findProductCounterBesideLabel(frame, label) {
  const blocks = await frame.evaluate((configuredLabel) => {
    const normalizedLabel = configuredLabel.trim().toLowerCase();
    const numericPattern = /(?:\d{1,3}(?:[,\s._\u00A0]\d{3}){2,}|\d{6,16})/;
    const all = Array.from(document.querySelectorAll('body *'));

    const ownText = (element) => Array.from(element.childNodes)
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent || '')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    const labels = all.filter((element) => {
      const direct = ownText(element).toLowerCase();
      const full = (element.innerText || '').replace(/\s+/g, ' ').trim().toLowerCase();
      return direct === normalizedLabel ||
        (full === normalizedLabel && element.children.length <= 2);
    });

    const results = [];
    for (const labelElement of labels) {
      const labelRect = labelElement.getBoundingClientRect();
      const seen = new Set();
      const candidates = [];

      let current = labelElement;
      for (let depth = 0; depth < 5 && current; depth += 1) {
        if (current.previousElementSibling) {
          candidates.push(current.previousElementSibling);
          candidates.push(...current.previousElementSibling.querySelectorAll('*'));
        }
        const parent = current.parentElement;
        if (parent) {
          candidates.push(...parent.querySelectorAll('*'));
        }
        current = parent;
      }

      for (const element of candidates) {
        if (!element || element === labelElement || element.contains(labelElement) || seen.has(element)) continue;
        seen.add(element);

        const text = (element.innerText || element.textContent || '')
          .replace(/\s+/g, ' ')
          .trim();

        if (!text || text.length > 100 || !numericPattern.test(text)) continue;

        const rect = element.getBoundingClientRect();
        const beforeLabel = rect.bottom <= labelRect.bottom + 24;
        const verticalDistance = Math.abs(labelRect.top - rect.bottom);
        const horizontalDistance = Math.abs(labelRect.left - rect.left);
        const headingBonus = /^H[1-6]$/.test(element.tagName) ? 320 : 0;
        const beforeBonus = beforeLabel ? 650 : 0;
        const sameColumnBonus = horizontalDistance < 280 ? 180 : 0;
        const shortTextBonus = text.length < 34 ? 130 : 0;
        const semanticPenalty = /hour|hopper|capacity|tons|weight|speed|target/i.test(text) ? 800 : 0;
        const score = beforeBonus + headingBonus + sameColumnBonus + shortTextBonus -
          semanticPenalty - Math.min(700, verticalDistance) - Math.min(350, horizontalDistance / 2);

        results.push({
          text,
          score,
          descriptor: `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}${typeof element.className === 'string' ? `.${element.className.trim().split(/\s+/).filter(Boolean).slice(0, 3).join('.')}` : ''}`
        });
      }
    }

    return results.sort((a, b) => b.score - a.score).slice(0, 30);
  }, label);

  for (const block of blocks) {
    const value = parseCounter(block.text);
    if (value !== null) {
      return {
        value,
        source: `Number beside “${label}” on /product`,
        confidence: 'high',
        descriptor: block.descriptor || 'Detected counter element'
      };
    }
  }

  return null;
}

async function readCounterFromFrame(frame, settings) {
  if (settings.counterSelector) {
    const locator = frame.locator(settings.counterSelector).first();
    if (await locator.count()) {
      const text = await locator.innerText().catch(() => locator.textContent());
      const value = parseCounter(text);
      if (value !== null) {
        const descriptor = await locator.evaluate((element) => {
          const id = element.id ? `#${element.id}` : '';
          const classes = typeof element.className === 'string'
            ? element.className.trim().split(/\s+/).filter(Boolean).slice(0, 3).map((item) => `.${item}`).join('')
            : '';
          return `${element.tagName.toLowerCase()}${id}${classes}`;
        }).catch(() => settings.counterSelector);
        return {
          value,
          source: `CSS selector on /product: ${settings.counterSelector}`,
          confidence: 'high',
          descriptor
        };
      }
    }
  }

  const label = PRODUCT_COUNTER_LABEL;
  const productResult = await findProductCounterBesideLabel(frame, label).catch(() => null);
  if (productResult) return productResult;

  const labelLocator = frame.getByText(label, { exact: false }).first();
  if (await labelLocator.count()) {
    const nearbyText = await labelLocator.evaluate((element) => {
      const nodes = [
        element.previousElementSibling,
        element,
        element.nextElementSibling,
        element.parentElement,
        element.parentElement?.previousElementSibling,
        element.parentElement?.nextElementSibling,
        element.parentElement?.parentElement
      ].filter(Boolean);
      return [...new Set(nodes.map((node) => (node.innerText || node.textContent || '').trim()))]
        .filter((text) => text && text.length < 5000)
        .join(' | ');
    });
    const value = parseCounterNearLabel(nearbyText, label);
    if (value !== null) {
      return {
        value,
        source: `Text near “${label}” on /product`,
        confidence: 'high',
        descriptor: 'Nearby label container'
      };
    }
  }

  const bodyText = await frame.locator('body').innerText({ timeout: 5000 }).catch(() => '');
  const labelIndex = bodyText.toLowerCase().indexOf(label.toLowerCase());
  if (labelIndex >= 0) {
    const slice = bodyText.slice(Math.max(0, labelIndex - 700), labelIndex + 700);
    const value = parseCounterNearLabel(slice, label);
    if (value !== null) {
      return {
        value,
        source: 'Rendered /product text beside counter label',
        confidence: 'medium',
        descriptor: 'Rendered body text fallback'
      };
    }
  }

  return null;
}

async function installLiveCounterWatcher(page, settings) {
  await page.waitForSelector('body', { timeout: 15000 });

  return page.evaluate(({ label, selector, version }) => {
    const numericPattern = /(?:\d{1,3}(?:[,\s._\u00A0]\d{3}){2,}|\d{6,16})/;
    const normalizedLabel = label.trim().toLowerCase();

    const describe = (element) => {
      if (!element) return 'Not found';
      const id = element.id ? `#${element.id}` : '';
      const classes = typeof element.className === 'string'
        ? element.className.trim().split(/\s+/).filter(Boolean).slice(0, 3).map((item) => `.${item}`).join('')
        : '';
      return `${element.tagName.toLowerCase()}${id}${classes}`.slice(0, 180);
    };

    const normalizedText = (element) =>
      (element?.innerText || element?.textContent || '').replace(/\s+/g, ' ').trim();

    const ownText = (element) => Array.from(element.childNodes)
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent || '')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    const candidateScore = (element, labelElement, preferred = false) => {
      if (!element || element === labelElement || element.contains(labelElement)) return null;
      const text = normalizedText(element);
      if (!text || text.length > 100 || !numericPattern.test(text)) return null;

      const labelRect = labelElement?.getBoundingClientRect?.() || { top: 0, bottom: 0, left: 0 };
      const rect = element.getBoundingClientRect();
      const beforeLabel = rect.bottom <= labelRect.bottom + 24;
      const verticalDistance = Math.abs(labelRect.top - rect.bottom);
      const horizontalDistance = Math.abs(labelRect.left - rect.left);
      const headingBonus = /^H[1-6]$/.test(element.tagName) ? 350 : 0;
      const beforeBonus = beforeLabel ? 700 : 0;
      const sameColumnBonus = horizontalDistance < 280 ? 200 : 0;
      const shortTextBonus = text.length < 34 ? 150 : 0;
      const directSiblingBonus = element === labelElement?.previousElementSibling ? 500 : 0;
      const selectorBonus = preferred ? 5000 : 0;
      const semanticPenalty = /hour|hopper|capacity|tons|weight|speed|target/i.test(text) ? 900 : 0;
      const score = selectorBonus + directSiblingBonus + beforeBonus + headingBonus +
        sameColumnBonus + shortTextBonus - semanticPenalty -
        Math.min(700, verticalDistance) - Math.min(350, horizontalDistance / 2);
      return { element, text, score, descriptor: describe(element) };
    };

    const discover = () => {
      if (selector) {
        try {
          const selected = document.querySelector(selector);
          const text = normalizedText(selected);
          if (selected && numericPattern.test(text)) {
            return { element: selected, text, score: 10000, descriptor: describe(selected), method: 'exact-selector' };
          }
        } catch (_) {}
      }

      const all = Array.from(document.querySelectorAll('body *'));
      const labels = all.filter((element) => {
        const direct = ownText(element).toLowerCase();
        const full = normalizedText(element).toLowerCase();
        return direct === normalizedLabel ||
          (full === normalizedLabel && element.children.length <= 2);
      });

      const scored = [];
      for (const labelElement of labels) {
        const seen = new Set();
        const candidates = [];

        let current = labelElement;
        for (let depth = 0; depth < 5 && current; depth += 1) {
          if (current.previousElementSibling) {
            candidates.push(current.previousElementSibling);
            candidates.push(...current.previousElementSibling.querySelectorAll('*'));
          }
          const parent = current.parentElement;
          if (parent) candidates.push(...parent.querySelectorAll('*'));
          current = parent;
        }

        for (const candidate of candidates) {
          if (seen.has(candidate)) continue;
          seen.add(candidate);
          const result = candidateScore(candidate, labelElement);
          if (result) scored.push(result);
        }
      }

      scored.sort((a, b) => b.score - a.score);
      if (!scored.length) return null;
      return { ...scored[0], method: 'label-geometry' };
    };

    try { window.__tcgCounterWatcher?.stop?.(); } catch (_) {}

    let element = null;
    let descriptor = 'Not found';
    let method = 'not-found';
    let lastRaw = null;
    let lastChangedAt = null;
    let lastReadAt = null;
    let reads = 0;
    let discoveries = 0;
    let timer = null;
    let observer = null;

    const snapshot = () => ({
      version,
      installed: true,
      observerConnected: Boolean(observer),
      elementConnected: Boolean(element?.isConnected),
      raw: element?.isConnected ? normalizedText(element) : null,
      descriptor,
      method,
      lastReadAt,
      lastChangedAt,
      reads,
      discoveries
    });

    const rediscover = () => {
      discoveries += 1;
      const result = discover();
      element = result?.element || null;
      descriptor = result?.descriptor || 'Not found';
      method = result?.method || 'not-found';
      return result;
    };

    const publish = (raw, changed) => {
      if (typeof window.__tcgCounterBridge !== 'function') return;
      Promise.resolve(window.__tcgCounterBridge({
        raw,
        changed,
        descriptor,
        method,
        readAt: lastReadAt,
        changedAt: lastChangedAt,
        reads,
        discoveries,
        watcherVersion: version
      })).catch(() => {});
    };

    const read = ({ forcePublish = false } = {}) => {
      reads += 1;
      lastReadAt = new Date().toISOString();

      if (!element?.isConnected) rediscover();
      if (!element?.isConnected) return snapshot();

      const raw = normalizedText(element);
      const changed = raw !== lastRaw;
      if (changed) {
        lastRaw = raw;
        lastChangedAt = lastReadAt;
      }
      if (changed || forcePublish) publish(raw, changed);
      return snapshot();
    };

    const scheduleRead = () => {
      clearTimeout(timer);
      timer = setTimeout(() => read(), 25);
    };

    rediscover();
    observer = new MutationObserver(scheduleRead);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true
    });

    window.__tcgCounterWatcher = {
      version,
      getSnapshot: snapshot,
      read,
      rediscover: () => {
        rediscover();
        return read({ forcePublish: true });
      },
      stop: () => {
        clearTimeout(timer);
        observer?.disconnect();
        observer = null;
      }
    };

    return read({ forcePublish: true });
  }, {
    label: PRODUCT_COUNTER_LABEL,
    selector: String(settings.counterSelector || ''),
    version: WATCHER_VERSION
  });
}

class LiveCounterScraper {
  constructor({ config, getSettings, onReading, onStatus, onError }) {
    this.config = config;
    this.getSettings = getSettings;
    this.onReading = onReading;
    this.onStatus = onStatus;
    this.onError = onError;

    this.browser = null;
    this.context = null;
    this.page = null;
    this.timer = null;
    this.running = false;
    this.reading = false;
    this.loadedUrl = null;
    this.lastReloadAt = 0;
    this.forceReloadRequested = false;
    this.failureCount = 0;
    this.networkCandidates = [];
    this.watcherInstalled = false;
    this.liveDelivery = Promise.resolve();
    this.lastEmittedValue = null;
    this.lastEmittedAt = 0;

    this.diagnostics = {
      watcherVersion: WATCHER_VERSION,
      mode: 'starting',
      watcherStatus: 'starting',
      currentDomValue: null,
      currentDomRaw: null,
      lastDomReadAt: null,
      lastDomChangeAt: null,
      lastPageRefreshAt: null,
      lastDiscoveryAt: null,
      elementDescriptor: 'Waiting for discovery',
      discoveryMethod: null,
      pageUrl: PRODUCT_COUNTER_URL,
      browserConnected: false,
      pageConnected: false,
      pollIntervalMs: config.readIntervalMs,
      fullRefreshSeconds: config.fullRefreshSeconds,
      heartbeatMs: READING_HEARTBEAT_MS,
      watcherReads: 0,
      watcherDiscoveries: 0,
      lastNetworkAt: null,
      lastNetworkValue: null
    };
  }

  getDiagnostics() {
    const settings = this.getSettings?.() || {};
    return {
      ...this.diagnostics,
      browserConnected: Boolean(this.browser?.isConnected?.()),
      pageConnected: Boolean(this.page && !this.page.isClosed()),
      pageUrl: this.page && !this.page.isClosed() ? this.page.url() : PRODUCT_COUNTER_URL,
      pollIntervalMs: Math.max(250, Number(settings.checkIntervalMs || this.config.readIntervalMs || 250)),
      fullRefreshSeconds: Math.max(5, Number(settings.pageReloadSeconds || this.config.fullRefreshSeconds || 60))
    };
  }

  async start() {
    if (this.running) return;
    this.running = true;
    this.diagnostics.mode = 'starting';
    this.diagnostics.watcherStatus = 'starting';
    this.onStatus('starting', 'Starting the cached live DOM counter watcher');
    await this.#tick('startup');
  }

  async stop() {
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.#closeBrowser();
  }

  async forceCheck({ reload = true } = {}) {
    this.forceReloadRequested = reload;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.reading) return;
    await this.#tick('manual');
  }

  async #tick(trigger) {
    if (!this.running || this.reading) return;
    this.reading = true;

    try {
      if (this.config.disableScraper) {
        this.diagnostics.mode = 'disabled';
        this.diagnostics.watcherStatus = 'disabled';
        this.onStatus('disabled', 'Scraper disabled by DISABLE_SCRAPER');
        return;
      }

      await this.#ensurePage();
      const settings = this.getSettings();
      const reloadMs = Math.max(5, Number(settings.pageReloadSeconds || 60)) * 1000;
      const shouldReload = this.forceReloadRequested || Date.now() - this.lastReloadAt >= reloadMs;

      if (shouldReload) {
        this.onStatus('connecting', 'Refreshing tcgmachines.com/product and restoring the live watcher');
        this.diagnostics.mode = 'refreshing';
        this.diagnostics.watcherStatus = 'reinstalling';
        await this.page.reload({ waitUntil: 'domcontentloaded', timeout: 45000 });
        await this.page.waitForTimeout(750);
        this.#assertProductPage();
        this.lastReloadAt = Date.now();
        this.diagnostics.lastPageRefreshAt = new Date(this.lastReloadAt).toISOString();
        this.forceReloadRequested = false;
        this.watcherInstalled = false;
      }

      await this.#ensureWatcher(settings);
      const watcherResult = await this.#readWatcherSnapshot();
      let result = null;

      if (watcherResult?.value !== null && watcherResult?.value !== undefined) {
        result = watcherResult;
        this.diagnostics.mode = 'live-dom';
        this.diagnostics.watcherStatus = 'live';
      } else {
        this.diagnostics.mode = 'fallback-scan';
        this.diagnostics.watcherStatus = 'rediscovering';
        result = await this.#readCounterFallback(settings);
        if (result?.value !== null && result?.value !== undefined) {
          await this.#reinstallWatcher(settings).catch(() => {});
        }
      }

      if (!result || result.value === null || result.value === undefined) {
        throw new Error('The live Cards PhyzBatched value was not found on tcgmachines.com/product.');
      }

      this.failureCount = 0;
      this.onStatus('connected', this.diagnostics.mode === 'live-dom'
        ? 'Cached live DOM watcher connected'
        : 'Connected using the fallback counter scan');
      await this.#emitReading({ ...result, trigger });
    } catch (error) {
      this.failureCount += 1;
      this.diagnostics.mode = 'reconnecting';
      this.diagnostics.watcherStatus = 'error';
      this.onStatus('reconnecting', error.message);
      await this.onError(error, trigger);
      this.forceReloadRequested = this.failureCount >= 3;
      if (this.page?.isClosed()) await this.#closeBrowser();
    } finally {
      this.reading = false;
      if (this.running) this.#scheduleNext();
    }
  }

  #scheduleNext() {
    const normalInterval = Math.max(250, Number(this.getSettings().checkIntervalMs || 250));
    const retryInterval = Math.min(30000, 1500 * Math.max(1, this.failureCount));
    const interval = this.failureCount ? retryInterval : normalInterval;
    this.timer = setTimeout(() => this.#tick('automatic'), interval);
    this.timer.unref?.();
  }

  #assertProductPage() {
    const current = new URL(this.page.url());
    const validHost = current.hostname === 'tcgmachines.com' || current.hostname === 'www.tcgmachines.com';
    const validPath = current.pathname.replace(/\/+$/, '') === '/product';
    if (!validHost || !validPath) {
      throw new Error(`Scraper was redirected away from the required product page: ${current.href}`);
    }
  }

  async #ensurePage() {
    const targetUrl = PRODUCT_COUNTER_URL;

    if (!this.browser || !this.browser.isConnected()) {
      this.browser = await chromium.launch({
        headless: this.config.browserHeadless,
        executablePath: this.config.chromiumExecutablePath,
        args: [
          '--disable-dev-shm-usage',
          '--disable-gpu',
          '--disable-software-rasterizer',
          '--disable-background-networking',
          '--disable-background-timer-throttling',
          '--disable-renderer-backgrounding',
          ...(process.getuid?.() === 0 ? ['--no-sandbox', '--disable-setuid-sandbox'] : [])
        ]
      });
      this.context = null;
      this.page = null;
      this.diagnostics.browserConnected = true;
    }

    if (!this.context) {
      this.context = await this.browser.newContext({
        viewport: { width: 1440, height: 1100 },
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
      });
      await this.context.route('**/*', async (route) => {
        const type = route.request().resourceType();
        if (['image', 'media', 'font'].includes(type)) return route.abort();
        return route.continue();
      });
    }

    if (!this.page || this.page.isClosed()) {
      this.page = await this.context.newPage();
      this.page.setDefaultTimeout(10000);
      this.loadedUrl = null;
      this.networkCandidates = [];
      this.watcherInstalled = false;

      await this.page.exposeBinding('__tcgCounterBridge', async (_source, payload) => {
        await this.#handleLivePayload(payload);
      });

      this.#attachNetworkObservers(this.page);
      this.page.on('crash', () => {
        this.forceReloadRequested = true;
        this.loadedUrl = null;
        this.watcherInstalled = false;
        this.diagnostics.watcherStatus = 'crashed';
      });
      this.page.on('framenavigated', (frame) => {
        if (frame === this.page.mainFrame()) {
          this.watcherInstalled = false;
          this.diagnostics.watcherStatus = 'reinstalling';
        }
      });
    }

    if (this.loadedUrl !== targetUrl) {
      this.onStatus('connecting', 'Opening tcgmachines.com/product');
      await this.page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await this.page.waitForTimeout(1000);
      this.#assertProductPage();
      this.loadedUrl = targetUrl;
      this.lastReloadAt = Date.now();
      this.diagnostics.lastPageRefreshAt = new Date(this.lastReloadAt).toISOString();
      this.diagnostics.pageUrl = targetUrl;
      this.watcherInstalled = false;
    }
  }

  async #ensureWatcher(settings) {
    if (this.watcherInstalled) {
      const installed = await this.page.evaluate(() =>
        Boolean(window.__tcgCounterWatcher?.version && window.__tcgCounterWatcher?.getSnapshot)
      ).catch(() => false);
      if (installed) return;
    }
    await this.#reinstallWatcher(settings);
  }

  async #reinstallWatcher(settings) {
    this.diagnostics.watcherStatus = 'discovering';
    const snapshot = await installLiveCounterWatcher(this.page, settings);
    this.watcherInstalled = true;
    this.#applyWatcherSnapshot(snapshot);
    this.diagnostics.lastDiscoveryAt = new Date().toISOString();
    this.diagnostics.watcherStatus = snapshot?.elementConnected ? 'live' : 'not-found';
  }

  async #readWatcherSnapshot() {
    const snapshot = await this.page.evaluate(() => {
      if (!window.__tcgCounterWatcher?.getSnapshot) return null;
      window.__tcgCounterWatcher.read();
      return window.__tcgCounterWatcher.getSnapshot();
    }).catch(() => null);

    if (!snapshot) {
      this.watcherInstalled = false;
      return null;
    }

    this.#applyWatcherSnapshot(snapshot);
    const value = parseCounter(snapshot.raw);
    if (value === null) return null;

    this.diagnostics.currentDomValue = value;
    return {
      value,
      source: `Cached live DOM watcher: ${snapshot.descriptor || 'counter element'}`,
      confidence: 'high',
      descriptor: snapshot.descriptor || 'counter element'
    };
  }

  #applyWatcherSnapshot(snapshot) {
    if (!snapshot) return;
    this.diagnostics.currentDomRaw = snapshot.raw || null;
    this.diagnostics.lastDomReadAt = snapshot.lastReadAt || this.diagnostics.lastDomReadAt;
    this.diagnostics.lastDomChangeAt = snapshot.lastChangedAt || this.diagnostics.lastDomChangeAt;
    this.diagnostics.elementDescriptor = snapshot.descriptor || this.diagnostics.elementDescriptor;
    this.diagnostics.discoveryMethod = snapshot.method || this.diagnostics.discoveryMethod;
    this.diagnostics.watcherReads = Number(snapshot.reads || 0);
    this.diagnostics.watcherDiscoveries = Number(snapshot.discoveries || 0);
    this.diagnostics.watcherStatus = snapshot.elementConnected ? 'live' : 'not-found';
  }

  async #handleLivePayload(payload) {
    const value = parseCounter(payload?.raw);
    if (value === null) return;

    this.#applyWatcherSnapshot({
      raw: payload.raw,
      descriptor: payload.descriptor,
      method: payload.method,
      lastReadAt: payload.readAt,
      lastChangedAt: payload.changedAt,
      reads: payload.reads,
      discoveries: payload.discoveries,
      elementConnected: true
    });
    this.diagnostics.currentDomValue = value;
    this.diagnostics.mode = 'live-dom';
    this.diagnostics.watcherStatus = 'live';

    this.liveDelivery = this.liveDelivery
      .then(() => this.#emitReading({
        value,
        source: `Instant DOM change: ${payload.descriptor || 'counter element'}`,
        confidence: 'high',
        trigger: 'dom-change'
      }))
      .catch(() => {});
    await this.liveDelivery;
  }

  async #emitReading(result) {
    const now = Date.now();
    const changed = Number(result.value) !== Number(this.lastEmittedValue);
    const heartbeatDue = now - this.lastEmittedAt >= READING_HEARTBEAT_MS;
    const mustEmit = changed || heartbeatDue ||
      ['manual', 'startup', 'network-change', 'dom-change'].includes(result.trigger);

    if (!mustEmit) return;

    this.lastEmittedValue = Number(result.value);
    this.lastEmittedAt = now;
    await this.onReading(result);
  }

  #attachNetworkObservers(page) {
    page.on('response', async (response) => {
      try {
        const contentType = String(response.headers()['content-type'] || '').toLowerCase();
        if (!contentType.includes('json') && !contentType.includes('text')) return;
        const length = Number(response.headers()['content-length'] || 0);
        if (length > 750000) return;
        const text = await response.text();
        this.#captureNetworkCandidate(text, `Product-page response: ${response.url()}`);
      } catch (_) {}
    });

    page.on('websocket', (socket) => {
      socket.on('framereceived', (event) => {
        const payload = Buffer.isBuffer(event.payload)
          ? event.payload.toString('utf8')
          : String(event.payload || '');
        this.#captureNetworkCandidate(payload, `Product-page WebSocket: ${socket.url()}`);
      });
    });
  }

  #captureNetworkCandidate(text, source) {
    const value = parseProductCounterPayload(text);
    if (value === null) return;

    const at = Date.now();
    this.networkCandidates.unshift({ value, source, at });
    this.networkCandidates = this.networkCandidates
      .filter((candidate) => at - candidate.at < 120000)
      .slice(0, 20);

    this.diagnostics.lastNetworkAt = new Date(at).toISOString();
    this.diagnostics.lastNetworkValue = value;

    this.liveDelivery = this.liveDelivery
      .then(() => this.#emitReading({
        value,
        source,
        confidence: 'high',
        trigger: 'network-change'
      }))
      .catch(() => {});
  }

  async #readCounterFallback(settings) {
    for (const frame of this.page.frames()) {
      const fromFrame = await readCounterFromFrame(frame, {
        ...settings,
        counterLabel: PRODUCT_COUNTER_LABEL
      }).catch(() => null);
      if (fromFrame?.value !== null && fromFrame?.value !== undefined) {
        this.diagnostics.elementDescriptor = fromFrame.descriptor || this.diagnostics.elementDescriptor;
        return fromFrame;
      }
    }

    const currentNetwork = this.networkCandidates.find(
      (candidate) => Date.now() - candidate.at < 120000
    );
    if (currentNetwork) {
      return {
        value: currentNetwork.value,
        source: currentNetwork.source,
        confidence: 'medium',
        descriptor: 'Network payload fallback'
      };
    }

    return null;
  }

  async #closeBrowser() {
    try { await this.context?.close(); } catch (_) {}
    try { await this.browser?.close(); } catch (_) {}
    this.browser = null;
    this.context = null;
    this.page = null;
    this.loadedUrl = null;
    this.networkCandidates = [];
    this.watcherInstalled = false;
    this.diagnostics.browserConnected = false;
    this.diagnostics.pageConnected = false;
    this.diagnostics.watcherStatus = 'stopped';
  }
}

module.exports = {
  WATCHER_VERSION,
  LiveCounterScraper,
  readCounterFromFrame,
  parseProductCounterPayload,
  findProductCounterBesideLabel,
  installLiveCounterWatcher,
  elementDescription
};
