@echo off
rem Development only: receive Stripe webhooks for Q-im through ngrok (docs/payments.md, "ตั้ง webhook").
rem Double-click to open two windows: the webhook-only PHP server and ngrok. Keep both open; close both to stop.
rem The ngrok address comes from NGROK_URL in .env (for example https://your-name.ngrok-free.dev).
setlocal
cd /d "%~dp0.."
set "NGROK_URL="
for /f "tokens=1,* delims==" %%a in ('findstr /b /c:"NGROK_URL=" .env 2^>nul') do set "NGROK_URL=%%b"
if "%NGROK_URL%"=="" (
  echo NGROK_URL is not set in .env
  pause
  exit /b 1
)
start "Q-im webhook server (keep open)" C:\xampp\php\php.exe -S 127.0.0.1:8080 -t public scripts\webhook-router.php
start "ngrok (keep open)" ngrok http --url=%NGROK_URL% 8080
