FROM node:24-bookworm-slim
WORKDIR /service
COPY package*.json ./
RUN npm ci
COPY app ./app
COPY public ./public
COPY tsconfig.json next.config.ts next-env.d.ts ./
RUN npm run build && chown -R node:node .next
USER node
CMD ["npm","start","--","--hostname","0.0.0.0"]
