FROM node:20-alpine AS base
RUN apk add --no-cache openssl
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
COPY extensions/prism-loyalty-checkout/package.json extensions/prism-loyalty-checkout/package.json
COPY extensions/prism-loyalty-theme/package.json extensions/prism-loyalty-theme/package.json
RUN npm ci

FROM deps AS build
COPY . .
RUN npm run build

FROM base AS production
ENV NODE_ENV=production
ENV PORT=3000

COPY package.json package-lock.json ./
COPY extensions/prism-loyalty-checkout/package.json extensions/prism-loyalty-checkout/package.json
COPY extensions/prism-loyalty-theme/package.json extensions/prism-loyalty-theme/package.json
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /app/build ./build
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/public ./public
COPY --from=build /app/app ./app
COPY --from=build /app/extensions ./extensions

EXPOSE 3000

CMD ["npm", "run", "docker-start"]
