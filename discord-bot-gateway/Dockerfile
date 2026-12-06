FROM node:20-bookworm-slim

ENV NODE_ENV=production \
    PORT=8787 \
    BOT_DATA_DIR=/app/data/runtime

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY data ./data

EXPOSE 8787
CMD ["node", "src/index.js"]
