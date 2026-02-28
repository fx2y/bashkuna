FROM node:lts-alpine
WORKDIR /app
COPY package.json ./
COPY dist ./dist
CMD ["node", "dist/index.js"]
