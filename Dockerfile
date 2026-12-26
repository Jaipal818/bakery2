FROM node:22-alpine AS build
WORKDIR /app/client
COPY client/package.json ./
RUN npm install
COPY client ./
RUN npm run build

FROM node:22-alpine
WORKDIR /app/server
ENV NODE_ENV=production
COPY server/package.json ./
RUN npm install --omit=dev
COPY server/src ./src
COPY --from=build /app/client/dist /app/client/dist
USER node
EXPOSE 4000
CMD ["node", "src/index.js"]
