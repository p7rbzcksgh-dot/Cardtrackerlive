# Railway deployment — v1.10.0

1. Extract the ZIP.
2. Delete the old visible files from the GitHub repository connected to Railway.
3. Upload every extracted file directly to the repository root.
4. Commit the replacement.
5. Keep the same Railway project, service and environment.
6. Keep the existing `/data` volume attached.
7. Leave Railway Build Command and Start Command blank.
8. Wait for the deployment to say **Active**.
9. Open `/healthz` and confirm version `1.10.0`.
10. Open the app and inspect the Live Status panel.

Healthy live-watcher diagnostics:

```text
Scraper mode: Live DOM watcher
DOM watcher: Live — instant DOM changes
Browser / page: Browser online · Page online
Page URL: https://tcgmachines.com/product
```

If the watcher says **Counter element not found**, press **Refresh + rediscover** once. The strict fallback scanner remains active while rediscovery runs.
