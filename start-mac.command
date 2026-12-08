#!/usr/bin/env sh
# OPTIONAL launcher. Only needed if your browser refuses the camera for a
# double-clicked index.html. Requires Python 3. Serves this folder on your own
# machine only (127.0.0.1) - nothing is reachable from the network.
cd "$(dirname "$0")" || exit 1
PY=$(command -v python3) || { echo "Python 3 is not installed. Use Chrome and open index.html directly instead."; read -r _; exit 1; }
URL="http://127.0.0.1:8765/index.html"
echo "Podium is running at $URL  (close this window to stop)"
( sleep 1; open "$URL" ) &
exec "$PY" -m http.server 8765 --bind 127.0.0.1
