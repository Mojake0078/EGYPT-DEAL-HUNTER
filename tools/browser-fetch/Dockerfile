# Chromium + Playwright behind a tiny HTTP service. Kept as its own image so the
# scraper image stays small and a shop that does not need a browser never pays for one.
FROM node:22-slim

ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    PLAYWRIGHT_SKIP_BROWSER_GC=1 \
    NODE_ENV=production

WORKDIR /app
COPY package.json ./
RUN npm install --no-audit --no-fund \
 && npx playwright install --with-deps chromium \
 && rm -rf /var/lib/apt/lists/*

COPY server.mjs ./

# Chromium needs a writable /tmp and enough shared memory; compose gives it 1g of shm.
USER node
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=4 \
  CMD node -e "fetch('http://127.0.0.1:8080/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.mjs"]
