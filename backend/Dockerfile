FROM node:22-alpine AS deps

WORKDIR /usr/src/app

COPY package*.json ./
RUN npm ci --omit=dev

FROM node:22-alpine

# Patch Alpine OS packages and remove build-time package managers (npm/yarn/corepack)
# from the runtime image to minimize attack surface and pass Trivy CRITICAL/HIGH gates.
RUN apk upgrade --no-cache \
    && rm -rf /usr/local/lib/node_modules/npm \
              /usr/local/bin/npm \
              /usr/local/bin/npx \
              /usr/local/bin/corepack \
              /opt/yarn*

WORKDIR /usr/src/app

COPY --from=deps /usr/src/app/node_modules ./node_modules
COPY . .

RUN mkdir -p /usr/src/app/logs /usr/src/app/uploads/tmp /usr/src/app/uploads/files \
    && chown -R node:node /usr/src/app/logs /usr/src/app/uploads

ENV UPLOAD_ROOT=/usr/src/app/uploads

USER node

EXPOSE 8000

CMD ["node", "app.js"]
