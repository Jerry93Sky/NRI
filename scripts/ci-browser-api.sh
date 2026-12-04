# Sourced by CI steps that give independent browser scenarios separate API processes.
start_api() {
  (cd apps/server && exec node dist/index.js) > "$RUNNER_TEMP/nri-api-$PORT.log" 2>&1 &
  api_pid=$!
  for attempt in {1..30}; do
    if curl --fail --silent "$API_PROXY_TARGET/api/ready" > /dev/null; then return; fi
    sleep 1
  done
  cat "$RUNNER_TEMP/nri-api-$PORT.log"
  return 1
}
stop_api() {
  if [[ -n "${api_pid:-}" ]]; then
    kill "$api_pid" 2>/dev/null || true
    wait "$api_pid" 2>/dev/null || true
    unset api_pid
  fi
}
trap stop_api EXIT
