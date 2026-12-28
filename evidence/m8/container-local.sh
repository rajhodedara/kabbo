set -euo pipefail
work=${1:-$(mktemp -d /tmp/kabbo-m8-docker.XXXXXXXX)}
echo "Isolated Docker directory $work"
if [[ ! -x "$work/docker/dockerd" ]]; then
  curl -fsSL --connect-timeout 15 --max-time 240 https://download.docker.com/linux/static/stable/x86_64/docker-29.10.2.tgz -o "$work/docker.tgz"
  tar -xzf "$work/docker.tgz" -C "$work"
fi
export PATH="$work/docker:$PATH" DOCKER_HOST="unix://$work/docker.sock" DOCKER_BUILDKIT=0
dockerd --host "$DOCKER_HOST" --data-root "$work/data" --exec-root "$work/exec" --pidfile "$work/pid" --storage-driver overlay2 --bridge none --iptables=false --ip6tables=false >"$work/dockerd.log" 2>&1 &
daemon=$!
container=''
trap 'if [[ -n "$container" ]]; then docker stop "$container" >/dev/null 2>&1 || true; fi; kill "$daemon" 2>/dev/null || true; wait "$daemon" 2>/dev/null || true' EXIT
for n in $(seq 1 30); do
  if docker info >/dev/null 2>&1; then break; fi
  if ! kill -0 "$daemon" 2>/dev/null; then tail -35 "$work/dockerd.log"; exit 1; fi
  sleep 1
done
docker info --format '{{.ServerVersion}} {{.Driver}}'
cd /mnt/d/Kabbo
docker build --network host -t kabbo:review .
docker image inspect kabbo:review --format 'Image {{.Id}} User {{.Config.User}}'
container=$(docker run --rm -d --network host -e KABBO_BIND=127.0.0.1 -e PORT=3209 -e KABBO_ALLOWED_ORIGINS=http://127.0.0.1:3209 kabbo:review)
for n in $(seq 1 25); do
  if curl -fsS http://127.0.0.1:3209/health; then break; fi
  sleep 1
done
curl -fsS http://127.0.0.1:3209/ | grep -q 'Kabbo'
for n in $(seq 1 40); do
  state=$(docker inspect --format '{{.State.Health.Status}}' "$container")
  if [[ "$state" = healthy ]]; then break; fi
  sleep 1
done
echo "Container health status $state on port 3209"
[[ "$state" = healthy ]]
docker logs "$container"
docker stop "$container"
container=''
