# TCG 1 Billion Monitor v1.10.0 — Live DOM Watcher

This is the full Railway replacement package.

## What changed

The scraper no longer performs a heavy full-page search every 250–500 ms.

It now:

1. Opens `https://tcgmachines.com/product`.
2. Finds the exact number beside **Cards PhyzBatched**.
3. Caches that DOM element inside the open Chromium page.
4. Uses a `MutationObserver` to detect text changes immediately.
5. Pushes changed values to the app without waiting for the next polling cycle.
6. Reads the cached element every 250 ms as a safety fallback.
7. Re-discovers the element automatically if the site replaces it.
8. Refreshes the full page every 60 seconds by default.
9. Falls back to the strict product-page scanner and network payload listener if the cached watcher becomes unavailable.

## Diagnostics

The app now displays:

- Scraper mode
- DOM watcher status
- Watched element
- Current raw DOM value
- Last DOM read
- Last DOM change
- Last page refresh
- Browser and page status
- Exact product-page URL
- Watcher read count
- Counter source

A healthy installation should show:

```text
Scraper mode: Live DOM watcher
DOM watcher: Live — instant DOM changes
Browser / page: Browser online · Page online
```

## Railway deployment

Replace the files in the existing GitHub repository with every file from this ZIP. Keep the same Railway service, variables, public domain and `/data` volume.

Leave custom Build Command and Start Command blank.

This release performs no `npm install` or `npm ci` during Railway deployment.

## Existing data

The migration preserves:

- Current counter
- Email recipients
- SMTP settings stored in Railway
- Teams webhook stored in Railway
- Email delivery locks
- Teams delivery locks

The stored scraper settings migrate once to:

```text
DOM fallback interval: 250 ms
Full page refresh: 60 seconds
Scraper mode version: 3
```

## Login

```text
#1Billion
```
