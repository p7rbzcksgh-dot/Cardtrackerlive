const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { MonitorDatabase } = require('./db');
const { MonitorStore } = require('./store');

function defaults() {
  return {
    targetUrl: 'https://www.tcgmachines.com/',
    counterLabel: 'Cards PhyzBatched',
    counterSelector: '',
    readIntervalMs: 500,
    fullRefreshSeconds: 30
  };
}

test('SQLite state, recipients and logs persist across reopen', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcg-db-test-'));
  const dbPath = path.join(dir, 'monitor.sqlite');

  try {
    let database = new MonitorDatabase(dbPath, defaults());
    let store = new MonitorStore(database);
    store.mutate((state) => {
      state.counter = 612345678;
      state.monitorStatus = 'connected';
      state.milestoneAlerts['500000-away'].emailSent = true;
      state.milestoneAlerts['500000-away'].emailSentAt = '2026-07-14T20:00:00.000Z';
      state.milestoneAlerts['500000-away'].teamsSent = true;
      state.milestoneAlerts['500000-away'].teamsSentAt = '2026-07-14T20:01:00.000Z';
    }, { immediate: true });
    store.setRecipients([{ id: 'one', email: 'team@tcgmachines.com', enabled: true, createdAt: new Date().toISOString() }]);
    store.log('counter', 'Updated');
    store.close();

    database = new MonitorDatabase(dbPath, defaults());
    store = new MonitorStore(database);
    assert.equal(store.get().counter, 612345678);
    assert.equal(store.get().monitorStatus, 'connected');
    assert.equal(store.get().recipients.length, 1);
    assert.equal(store.get().recipients[0].email, 'team@tcgmachines.com');
    assert.equal(store.get().milestoneAlerts['500000-away'].emailSent, true);
    assert.equal(store.get().milestoneAlerts['500000-away'].emailSentAt, '2026-07-14T20:00:00.000Z');
    assert.equal(store.get().milestoneAlerts['500000-away'].teamsSent, true);
    assert.equal(store.get().milestoneAlerts['500000-away'].teamsSentAt, '2026-07-14T20:01:00.000Z');
    assert.equal(store.get().logs[0].message, 'Updated');
    store.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});


test('legacy homepage settings are migrated to /product and stale counter is reset', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcg-db-migration-'));
  const dbPath = path.join(dir, 'monitor.sqlite');

  try {
    let database = new MonitorDatabase(dbPath, defaults());
    database.db.prepare(`
      UPDATE app_state SET counter = ?, previous_counter = ?, settings_json = ?
      WHERE id = 1
    `).run(
      500000000,
      499999999,
      JSON.stringify({
        targetUrl: 'https://www.tcgmachines.com/',
        counterLabel: 'Cards PhyzBatched',
        counterSelector: '',
        checkIntervalMs: 500,
        pageReloadSeconds: 30,
        alertTarget: 1000000000,
        emailSubject: 'Test',
        emailBody: 'Test'
      })
    );
    database.close();

    database = new MonitorDatabase(dbPath, defaults());
    const state = database.loadState();
    assert.equal(state.settings.targetUrl, 'https://tcgmachines.com/product');
    assert.equal(state.counter, 0);
    assert.match(state.source, /product/);
    database.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});


test('existing product-page installs migrate to live watcher v3 without losing the counter or delivery locks', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tcg-db-livewatch-migration-'));
  const dbPath = path.join(dir, 'monitor.sqlite');

  try {
    let database = new MonitorDatabase(dbPath, {
      targetUrl: 'https://tcgmachines.com/product',
      counterLabel: 'Cards PhyzBatched',
      counterSelector: '',
      readIntervalMs: 500,
      fullRefreshSeconds: 30
    });

    const state = database.loadState();
    state.counter = 987654321;
    state.milestoneAlerts['10000000-away'].emailSent = true;
    state.settings = {
      ...state.settings,
      targetUrl: 'https://tcgmachines.com/product',
      counterLabel: 'Cards PhyzBatched',
      checkIntervalMs: 500,
      pageReloadSeconds: 30,
      scraperModeVersion: 2
    };
    database.saveState(state);
    database.close();

    database = new MonitorDatabase(dbPath, {
      targetUrl: 'https://tcgmachines.com/product',
      counterLabel: 'Cards PhyzBatched',
      counterSelector: '',
      readIntervalMs: 250,
      fullRefreshSeconds: 60
    });
    const migrated = database.loadState();
    assert.equal(migrated.counter, 987654321);
    assert.equal(migrated.milestoneAlerts['10000000-away'].emailSent, true);
    assert.equal(migrated.settings.checkIntervalMs, 250);
    assert.equal(migrated.settings.pageReloadSeconds, 60);
    assert.equal(migrated.settings.scraperModeVersion, 3);
    database.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
