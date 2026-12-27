FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npx prisma generate && npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production

# Copy runtime artifacts owned by the built-in non-root `node` user
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/prisma ./prisma
COPY --from=builder --chown=node:node /app/package.json ./package.json

# Prepare writable upload directory with restricted permissions owned by `node`
RUN mkdir -p /app/uploads && chown -R node:node /app/uploads && chmod 750 /app/uploads

USER node
EXPOSE 4000
CMD ["npm", "run", "start"]
