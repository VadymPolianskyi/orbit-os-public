# Build context: the repository root (see deploy/docker-compose.yml).
FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app/deploy/backup-server
COPY deploy/backup-server/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY finance-tracker/server/backupPlugin.ts finance-tracker/server/backupStore.ts /app/finance-tracker/server/
COPY investment-tracker/vite-backup/plugin.ts investment-tracker/vite-backup/backupFiles.ts /app/investment-tracker/vite-backup/
COPY deploy/backup-server/server.ts ./
USER node
CMD ["node", "--import", "tsx", "server.ts"]
