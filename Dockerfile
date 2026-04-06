# Glibc (Debian) base: native `sqlite3` and `spatialite` prebuilds on Linux need glibc, not musl/Alpine.
#
# If you bind-mount the repo, use a named volume for node_modules so the image install is not hidden:
#   docker run --platform linux/amd64 --rm \
#     -v "$PWD:/app" -v wa-spatialite-node-modules-glibc:/app/node_modules <image>
#
# If that volume was first filled from an Alpine-based image, remove it once or pick a new name:
#   docker volume rm wa-spatialite-node-modules
FROM --platform=linux/amd64 postgis/postgis:18-3.6 AS builder

WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends nodejs npm \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci

ENV NODE_ENV=development

CMD ["node", "--expose-gc", "./node_modules/tsx/dist/cli.mjs", "benchmark/benchmark.ts"]
