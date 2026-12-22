FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY . .

EXPOSE 4000

# Migrations and the seed are idempotent, so this is safe on every restart and never wipes data.
CMD ["sh", "-c", "node src/migrate.js && node src/seed.js && node src/server.js"]
