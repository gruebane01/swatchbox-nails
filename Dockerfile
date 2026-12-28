FROM node:22.22.2-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run check && npm run build

FROM node:22.22.2-bookworm-slim
ENV NODE_ENV=production DATA_DIR=/data BACKUP_DIR=/backups PORT=3000
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/build ./build
COPY --from=build /app/src/lib/server ./src/lib/server
COPY --from=build /app/scripts ./scripts
EXPOSE 3000
VOLUME ["/data"]
CMD ["npm", "run", "start"]
