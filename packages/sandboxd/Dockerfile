FROM node:lts-alpine

WORKDIR /repo

RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/core/package.json packages/core/package.json
COPY packages/sandbox-local/package.json packages/sandbox-local/package.json
COPY packages/sandboxd/package.json packages/sandboxd/package.json

RUN pnpm install --frozen-lockfile --prod --filter @bashkuna/sandboxd...

COPY packages/core/dist packages/core/dist
COPY packages/sandbox-local/dist packages/sandbox-local/dist
COPY packages/sandboxd/dist packages/sandboxd/dist

EXPOSE 8787

CMD ["node", "packages/sandboxd/dist/index.js"]
