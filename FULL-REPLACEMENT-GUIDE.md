# Full repository replacement guide

This release intentionally avoids a partial patch.

## Before replacing files

In Railway, confirm you are keeping the existing:

- Project
- Service
- Production environment
- Public domain
- Variables
- `/data` volume

Repository replacement does not require deleting any Railway variables.

## GitHub

1. Extract the downloaded ZIP on your computer.
2. Open the GitHub repository connected to Railway.
3. Remove the old repository files.
4. Upload the extracted files.
5. Confirm `Dockerfile`, `railway.json`, `index.html`, `server.js`, and `production-dependencies.tgz` are visible at the repository root.
6. Commit the change.

Do not upload the ZIP itself.

## Railway

Railway should start a new deployment from the commit.

Leave Build Command and Start Command blank. The package uses the root-level Dockerfile.

## Check the result

After the deployment becomes Active, add `/healthz` to your Railway domain. Confirm version `1.9.2` and nine milestones.

Then open the normal app and test both notification channels.

## Troubleshooting

If the build log contains `npm ci` or `npm install`, Railway is still building an older commit or a different repository.

If `/healthz` shows an older version, verify the connected GitHub branch and redeploy the newest commit.

If Teams says not configured, confirm `TEAMS_ENABLED=true` and that the private `TEAMS_WEBHOOK_URL` remains in Railway Variables.

If the recipient list is empty after deployment, verify the `/data` volume is still mounted to the same service.
