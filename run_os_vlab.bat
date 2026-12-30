@echo off
cd /d "D:\OS VLAB"
echo Starting OS Virtual Lab on http://localhost:8080 ...
start "" "http://localhost:8080/index.html"
python -m http.server 8080 --bind 127.0.0.1
pause
