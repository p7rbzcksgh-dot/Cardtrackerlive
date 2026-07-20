# TCG 1 Billion Monitor — Railway no-install build
# IMPORTANT: Cloud dependency installation is intentionally disabled.
# Production dependencies are prepacked in production-dependencies.tgz.
FROM mcr.microsoft.com/playwright:v1.61.0-noble

WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    BROWSER_HEADLESS=true \
    SCRAPER_START_DELAY_MS=10000

# Verify and unpack the already-prepared production dependencies.
COPY production-dependencies.tgz production-dependencies.sha256 /tmp/
RUN cd /tmp \
    && sha256sum -c production-dependencies.sha256 \
    && tar -xzf production-dependencies.tgz -C /app \
    && rm -f production-dependencies.tgz production-dependencies.sha256

# Copy the flat root-level application files. No dependency installation occurs.
COPY package.json ./
COPY *.js ./
COPY index.html styles.css tcg-machines-logo.jpeg phyzbatch-wizard.webp ./

EXPOSE 3000

CMD ["node", "server.js"]
