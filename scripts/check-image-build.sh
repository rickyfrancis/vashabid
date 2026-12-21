#!/usr/bin/env bash
# Checks the production image the way a deployment builds it (#201): two builds from two fresh checkouts of HEAD, the
# second with the dependency layer from the cache, then the second image must start and report healthy.
# The container runs against a throwaway PostgreSQL on a network without a way out. Needs Docker with BuildKit.
set -euo pipefail

repo=$(git rev-parse --show-toplevel)
work=$(mktemp -d)
name="image-check-$$"

cleanup() {
  docker rm -f "$name-app" "$name-db" >/dev/null 2>&1 || true
  docker network rm "$name" >/dev/null 2>&1 || true
  docker image rm "$name:first" "$name:second" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

git clone --quiet "$repo" "$work/first"

echo "== first build"
DOCKER_BUILDKIT=1 docker build --progress=plain -t "$name:first" "$work/first"

# Checked out only now, as a deployment does: its files are newer than the cached dependency layer, which is what
# makes pnpm's pre-run dependency check look closer.
git clone --quiet "$repo" "$work/second"
# Identical files would take `pnpm build` itself from the cache. A deployment changes some source file; so does this.
echo "$name" >"$work/second/image-build-check.txt"

echo "== second build"
DOCKER_BUILDKIT=1 docker build --progress=plain -t "$name:second" "$work/second" 2>&1 | tee "$work/second.log"

# The check only means something if the second build installed nothing and ran `pnpm build`.
step() { grep -E "^#[0-9]+ \[build [0-9/]+\] RUN .*$1" "$work/second.log" | head -1 | cut -d' ' -f1; }
grep -qx "$(step 'pnpm install') CACHED" "$work/second.log" || { echo "FAIL: the dependency layer was not cached"; exit 1; }
! grep -qx "$(step 'pnpm build') CACHED" "$work/second.log" || { echo "FAIL: pnpm build did not run"; exit 1; }
echo "PASS: the second build got through pnpm build with a cached dependency layer"

echo "== container start"
docker network create --internal "$name" >/dev/null
docker run -d --name "$name-db" --network "$name" -e POSTGRES_PASSWORD=check postgres:16-alpine >/dev/null
until docker exec "$name-db" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; do sleep 1; done
docker run -d --name "$name-app" --network "$name" --health-interval=5s \
  -e DATABASE_URL="postgres://postgres:check@$name-db:5432/postgres" -e PAYLOAD_SECRET=image-check \
  "$name:second" >/dev/null

for _ in $(seq 60); do
  status=$(docker inspect -f '{{.State.Status}} {{.State.Health.Status}}' "$name-app")
  [[ $status == "running healthy" ]] && break
  [[ $status == running* ]] || break
  sleep 5
done
docker logs "$name-app" 2>&1 | tail -30
[[ $status == "running healthy" ]] || { echo "FAIL: the container is $status"; exit 1; }
echo "PASS: the container is healthy"

# The imports and the seed run in the container through pnpm too.
docker exec "$name-app" pnpm payload migrate:status >/dev/null
echo "PASS: pnpm runs a script in the running container"
