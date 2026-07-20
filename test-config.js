const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadConfig } = require('./config');

function withEnvironment(values, fn) {
  const before = {};
  for (const [key, value] of Object.entries(values)) {
    before[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try { return fn(); }
  finally {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test('uses Railway volume mount automatically for SQLite', () => {
  withEnvironment({ DB_PATH: undefined, RAILWAY_VOLUME_MOUNT_PATH: '/data', PORT: '4567' }, () => {
    const config = loadConfig('/app');
    assert.equal(config.dbPath, path.resolve('/data/tcg-monitor.sqlite'));
    assert.equal(config.port, 4567);
    assert.equal(config.host, '0.0.0.0');
  });
});

test('explicit DB_PATH overrides Railway volume path', () => {
  withEnvironment({ DB_PATH: '/custom/state.sqlite', RAILWAY_VOLUME_MOUNT_PATH: '/data' }, () => {
    const config = loadConfig('/app');
    assert.equal(config.dbPath, '/custom/state.sqlite');
  });
});


test('counter source is locked to the TCG product page despite legacy environment variables', () => {
  withEnvironment({
    TARGET_URL: 'https://tcgmachines.com/',
    COUNTER_LABEL: 'Wrong Label'
  }, () => {
    const config = loadConfig('/app');
    assert.equal(config.targetUrl, 'https://tcgmachines.com/product');
    assert.equal(config.counterLabel, 'Cards PhyzBatched');
  });
});


test('live watcher defaults to 250 ms polling and a 60 second passive refresh', () => {
  withEnvironment({ READ_INTERVAL_MS: undefined, FULL_REFRESH_SECONDS: undefined }, () => {
    const config = loadConfig('/app');
    assert.equal(config.readIntervalMs, 250);
    assert.equal(config.fullRefreshSeconds, 60);
  });
});
