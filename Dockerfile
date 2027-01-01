FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
RUN mkdir data && chown node data
COPY accounts.js friends.js server.js storage.js limits.js profiles.js turn.js updates.js moderation.js signaling.js signatures.js uploads.js servers.js messages.js voice.js rooms.js logger.js recovery.js images.js administration.js ./
COPY public ./public
ENV NODE_ENV=production
EXPOSE 3000
USER node
CMD ["node", "server.js"]
