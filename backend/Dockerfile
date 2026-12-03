FROM node:22-alpine

WORKDIR /usr/src/app

COPY package*.json ./
RUN npm ci --omit=dev

COPY . .

RUN mkdir -p /usr/src/app/logs /usr/src/app/uploads/tmp /usr/src/app/uploads/files \
    && chown -R node:node /usr/src/app/logs /usr/src/app/uploads

ENV UPLOAD_ROOT=/usr/src/app/uploads

USER node

EXPOSE 8000

CMD ["node", "app.js"]

