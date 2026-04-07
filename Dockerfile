# Glibc (Debian) base: native `sqlite3` and `spatialite` prebuilds on Linux need glibc, not musl/Alpine.
#
# If you bind-mount the repo, use a named volume for node_modules so the image install is not hidden.
# Bump the volume name when devDependencies change (e.g. added `pg`), or run: docker volume rm <name>
#   docker run --platform linux/amd64 --rm \
#     -v "$PWD:/app" -v wa-spatialite-node-modules-debian-v2:/app/node_modules <image>
#
# If that volume was first filled from an Alpine-based image, remove it once or pick a new name:
#   docker volume rm wa-spatialite-node-modules
FROM --platform=linux/amd64 postgis/postgis:18-3.6 AS builder

WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends nodejs npm \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci \
  && node --input-type=module -e "import('pg').then(() => {})"

ENV NODE_ENV=development

# Same password as in WA_BENCHMARK_PG_URL (postgres superuser for this image).
ENV POSTGRES_PASSWORD=wa_benchmark
ENV WA_BENCHMARK_PG_URL=postgresql://postgres:wa_benchmark@127.0.0.1:5432/postgres

# Start Postgres in the background, then run the benchmark (replacing CMD with only `node` leaves nothing on :5432).
CMD ["sh", "-c", "/usr/local/bin/docker-entrypoint.sh postgres & until pg_isready -h 127.0.0.1 -p 5432 -U postgres; do sleep 0.2; done; exec node --expose-gc ./node_modules/tsx/dist/cli.mjs benchmark/benchmark.ts"]
