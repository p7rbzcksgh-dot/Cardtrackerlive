# TCG 1 Billion Monitor v1.10.0 — Validation

## Live scraper architecture

- Cached product-page counter element
- Instant browser-side `MutationObserver`
- 250 ms cached-element safety poll
- 1 second server heartbeat
- 60 second passive full-page refresh
- Automatic element rediscovery
- Strict product-page fallback scan
- Product-page network response and WebSocket listener
- Browser/page/watcher diagnostics exposed to the dashboard
- Existing database, recipients and milestone delivery locks preserved

## Railway package

- Full repository replacement
- Flat ZIP with all files at the root
- No containing project folder
- No nested asset folder
- No `npm install` or `npm ci` during Railway build
- Prepacked dependency archive checksum: `PASS`

## Automated checks

- Tests discovered: `50`
- Passed: `46`
- Failed: `0`
- Skipped browser-launching tests: `4`
- JavaScript syntax checks: `23/23 passed`
- Railway runtime smoke test: `PASS`
- Clean ZIP extraction smoke test: `PASS`

The skipped tests launch Chromium directly. They remain included in the package, but this packaging environment cannot reliably launch the browser GPU process. Counter parsing, migration, authentication, SQLite persistence, WebSockets, email, Teams, milestone logic and Railway startup were executed.

## Test output

```text
losing old locks
ok 6 - existing milestone state gains the new 10M, 5M and 2M delivery locks without losing old locks
  ---
  duration_ms: 0.290672
  type: 'test'
  ...
# Subtest: low-confidence readings do not arm notifications
ok 7 - low-confidence readings do not arm notifications
  ---
  duration_ms: 0.780282
  type: 'test'
  ...
# Subtest: reset clears all email and Teams locks
ok 8 - reset clears all email and Teams locks
  ---
  duration_ms: 0.686807
  type: 'test'
  ...
# Subtest: Railway milestone variable parses plain numbers and sorts them from largest to smallest
ok 9 - Railway milestone variable parses plain numbers and sorts them from largest to smallest
  ---
  duration_ms: 1.240082
  type: 'test'
  ...
# Subtest: Railway milestone variable accepts a JSON array
ok 10 - Railway milestone variable accepts a JSON array
  ---
  duration_ms: 0.802916
  type: 'test'
  ...
# Subtest: an invalid Railway milestone variable safely falls back to the default schedule
ok 11 - an invalid Railway milestone variable safely falls back to the default schedule
  ---
  duration_ms: 0.271264
  type: 'test'
  ...
# Subtest: dynamic milestone builder always includes the final one-billion milestone
ok 12 - dynamic milestone builder always includes the final one-billion milestone
  ---
  duration_ms: 0.249384
  type: 'test'
  ...
# Subtest: delivery locks survive when a milestone is temporarily removed from Railway settings
ok 13 - delivery locks survive when a milestone is temporarily removed from Railway settings
  ---
  duration_ms: 0.255681
  type: 'test'
  ...
# Subtest: full replacement works without a Railway milestone variable
ok 14 - full replacement works without a Railway milestone variable
  ---
  duration_ms: 0.143159
  type: 'test'
  ...
# Subtest: human-formatted thousands separators fall back safely instead of creating tiny milestones
ok 15 - human-formatted thousands separators fall back safely instead of creating tiny milestones
  ---
  duration_ms: 0.503985
  type: 'test'
  ...
# Subtest: valid Railway override reports its source and remains supported
ok 16 - valid Railway override reports its source and remains supported
  ---
  duration_ms: 0.163267
  type: 'test'
  ...
# Subtest: secureEqual compares values without accepting different lengths
ok 17 - secureEqual compares values without accepting different lengths
  ---
  duration_ms: 1.261508
  type: 'test'
  ...
# Subtest: signed auth tokens validate and expire
ok 18 - signed auth tokens validate and expire
  ---
  duration_ms: 62.068361
  type: 'test'
  ...
# Subtest: cookie parser handles multiple cookies
ok 19 - cookie parser handles multiple cookies
  ---
  duration_ms: 1.573017
  type: 'test'
  ...
# Subtest: uses Railway volume mount automatically for SQLite
ok 20 - uses Railway volume mount automatically for SQLite
  ---
  duration_ms: 5.484645
  type: 'test'
  ...
# Subtest: explicit DB_PATH overrides Railway volume path
ok 21 - explicit DB_PATH overrides Railway volume path
  ---
  duration_ms: 0.552116
  type: 'test'
  ...
# Subtest: counter source is locked to the TCG product page despite legacy environment variables
ok 22 - counter source is locked to the TCG product page despite legacy environment variables
  ---
  duration_ms: 0.407414
  type: 'test'
  ...
# Subtest: live watcher defaults to 250 ms polling and a 60 second passive refresh
ok 23 - live watcher defaults to 250 ms polling and a 60 second passive refresh
  ---
  duration_ms: 0.471875
  type: 'test'
  ...
# Subtest: parses comma-separated card totals
ok 24 - parses comma-separated card totals
  ---
  duration_ms: 1.700701
  type: 'test'
  ...
# Subtest: parses totals split by spaces or punctuation
ok 25 - parses totals split by spaces or punctuation
  ---
  duration_ms: 0.243607
  type: 'test'
  ...
# Subtest: ignores years and implausibly large timestamps
ok 26 - ignores years and implausibly large timestamps
  ---
  duration_ms: 61.743388
  type: 'test'
  ...
# Subtest: prefers the number closest to the counter label
ok 27 - prefers the number closest to the counter label
  ---
  duration_ms: 0.722943
  type: 'test'
  ...
# Subtest: selects the live phyzbatched value instead of a one-billion target in network data
ok 28 - selects the live phyzbatched value instead of a one-billion target in network data
  ---
  duration_ms: 0.545512
  type: 'test'
  ...
# Subtest: returns null when no usable total exists
ok 29 - returns null when no usable total exists
  ---
  duration_ms: 0.258479
  type: 'test'
  ...
# (node:4083) ExperimentalWarning: SQLite is an experimental feature and might change at any time
# (Use `node --trace-warnings ...` to show where the warning was created)
# Subtest: SQLite state, recipients and logs persist across reopen
ok 30 - SQLite state, recipients and logs persist across reopen
  ---
  duration_ms: 32.829737
  type: 'test'
  ...
# Subtest: legacy homepage settings are migrated to /product and stale counter is reset
ok 31 - legacy homepage settings are migrated to /product and stale counter is reset
  ---
  duration_ms: 54.774156
  type: 'test'
  ...
# Subtest: existing product-page installs migrate to live watcher v3 without losing the counter or delivery locks
ok 32 - existing product-page installs migrate to live watcher v3 without losing the counter or delivery locks
  ---
  duration_ms: 21.255566
  type: 'test'
  ...
# Subtest: builds a 500,000-cards-away email for every enabled recipient
ok 33 - builds a 500,000-cards-away email for every enabled recipient
  ---
  duration_ms: 32.510801
  type: 'test'
  ...
# Subtest: builds a 10,000,000-cards-away email and points to the 5,000,000 milestone next
ok 34 - builds a 10,000,000-cards-away email and points to the 5,000,000 milestone next
  ---
  duration_ms: 8.821267
  type: 'test'
  ...
# Subtest: builds the final one-billion email from the editable final template
ok 35 - builds the final one-billion email from the editable final template
  ---
  duration_ms: 4.913405
  type: 'test'
  ...
# Subtest: test email does not require a milestone and identifies itself as a test
ok 36 - test email does not require a milestone and identifies itself as a test
  ---
  duration_ms: 5.955244
  type: 'test'
  ...
# Subtest: refuses to send with no enabled recipients
ok 37 - refuses to send with no enabled recipients
  ---
  duration_ms: 1.071979
  type: 'test'
  ...
# Subtest: extracts the counter from an exact selector
ok 38 - extracts the counter from an exact selector # SKIP
  ---
  duration_ms: 1.260751
  type: 'test'
  ...
# Subtest: extracts the counter from text near the label without a selector
ok 39 - extracts the counter from text near the label without a selector # SKIP
  ---
  duration_ms: 0.228244
  type: 'test'
  ...
# Subtest: extracts only the Cards PhyzBatched value from a product-page JSON payload
ok 40 - extracts only the Cards PhyzBatched value from a product-page JSON payload
  ---
  duration_ms: 0.983301
  type: 'test'
  ...
# Subtest: ignores unrelated payloads that do not identify the Cards PhyzBatched counter
ok 41 - ignores unrelated payloads that do not identify the Cards PhyzBatched counter
  ---
  duration_ms: 0.199131
  type: 'test'
  ...
# Subtest: extracts a large counter placed immediately above the label
ok 42 - extracts a large counter placed immediately above the label # SKIP
  ---
  duration_ms: 0.143581
  type: 'test'
  ...
# Subtest: cached DOM watcher reports a counter mutation without rescanning the page
ok 43 - cached DOM watcher reports a counter mutation without rescanning the page # SKIP
  ---
  duration_ms: 0.109894
  type: 'test'
  ...
# Subtest: WebSocket hub authenticates, sends initial state and broadcasts updates
ok 44 - WebSocket hub authenticates, sends initial state and broadcasts updates
  ---
  duration_ms: 144.051462
  type: 'test'
  ...
# Subtest: builds an Adaptive Card message for a countdown milestone
ok 45 - builds an Adaptive Card message for a countdown milestone
  ---
  duration_ms: 44.304148
  type: 'test'
  ...
# Subtest: builds an Adaptive Card for the new 5,000,000-cards-away milestone
ok 46 - builds an Adaptive Card for the new 5,000,000-cards-away milestone
  ---
  duration_ms: 0.587226
  type: 'test'
  ...
# Subtest: builds a final one-billion Teams announcement
ok 47 - builds a final one-billion Teams announcement
  ---
  duration_ms: 0.352926
  type: 'test'
  ...
# Subtest: posts JSON to a configured Teams webhook
ok 48 - posts JSON to a configured Teams webhook
  ---
  duration_ms: 4.78897
  type: 'test'
  ...
# Subtest: stream mode validates the Teams route without network access
ok 49 - stream mode validates the Teams route without network access
  ---
  duration_ms: 0.823598
  type: 'test'
  ...
# Subtest: rejects an invalid or insecure webhook URL
ok 50 - rejects an invalid or insecure webhook URL
  ---
  duration_ms: 1.021205
  type: 'test'
  ...
1..50
# tests 50
# suites 0
# pass 46
# fail 0
# cancelled 0
# skipped 4
# todo 0
# duration_ms 1130.565313


```

## Railway smoke output

```text
Railway smoke test passed: health, login, state, persistence, recipients, email and Microsoft Teams test flows.


```
