# Web app build
FROM node:24-alpine AS web
WORKDIR /src
COPY shared ./shared
COPY app/package.json app/package-lock.json ./app/
RUN npm --prefix app ci --no-audit --no-fund
COPY app ./app
RUN npm --prefix app run build

# API server + built web app
FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /srv
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY shared ./shared
COPY server ./server
COPY --from=web /src/app/dist ./app/dist
USER node
EXPOSE 3000
CMD ["node", "server/index.js"]
