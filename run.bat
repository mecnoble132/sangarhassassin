@echo off
rem Serves this folder on http://localhost:8000 and opens it in your browser.
cd /d "%~dp0"
start "" http://localhost:8000
py serve.py 8000 || python serve.py 8000
