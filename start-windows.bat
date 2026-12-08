@echo off
rem OPTIONAL launcher. Only needed if your browser refuses the camera for a
rem double-clicked index.html. Requires Python 3. Serves this folder on your own
rem machine only (127.0.0.1) - nothing is reachable from the network.
cd /d "%~dp0"
where py >nul 2>nul && (set PY=py -3) || (where python >nul 2>nul && (set PY=python) || (echo Python 3 is not installed. Use Chrome or Edge and open index.html directly instead. & pause & exit /b 1))
echo Podium is running at http://127.0.0.1:8765/index.html  (close this window to stop)
start "" "http://127.0.0.1:8765/index.html"
%PY% -m http.server 8765 --bind 127.0.0.1
