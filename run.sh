#!/bin/sh
# Serves this folder on http://localhost:8000 and opens it in your browser.
cd "$(dirname "$0")"
( sleep 1; (command -v xdg-open >/dev/null && xdg-open http://localhost:8000) || open http://localhost:8000 ) >/dev/null 2>&1 &
python3 serve.py 8000
