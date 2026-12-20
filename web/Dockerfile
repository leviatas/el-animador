FROM node:22-bookworm-slim AS build

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

ARG VITE_APP_VERSION=
RUN export VITE_APP_VERSION=${VITE_APP_VERSION:-$(node -p "require('./package.json').version")} \
    && npm run build \
    && echo "{\"version\":\"$VITE_APP_VERSION\"}" > dist/version.json

FROM nginx:1.27-alpine

COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
