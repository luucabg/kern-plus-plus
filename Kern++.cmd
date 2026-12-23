@echo off
setlocal
cd /d "%~dp0"
set "KERN_DESKTOP=1"
set "KERN_WINDOWS_VAULT=1"
set "DSH_TELEMETRY_DISABLED=1"
set "DSH_TELEMETRY_MODE=DISABLED"
set "PI_OAUTH_CALLBACK_HOST=127.0.0.1"
set "DSH_HOME=%LOCALAPPDATA%\KernPlusPlus\Home"
set "DSH_DESKTOP_USER_DATA_DIR=%LOCALAPPDATA%\KernPlusPlus\Chromium"
set "DSH_CLIENT_TITLE=Kern++"
set "DSH_DESKTOP_DEV_APP=0"
set "NODE_OPTIONS="
set "ELECTRON_RUN_AS_NODE="
if not exist "apps\desktop\lib\main.js" (
  echo Run the build steps in KERN.md before starting Kern++.
  pause
  exit /b 1
)
node --import tsx apps\desktop\scripts\dev.ts --skip-build
if errorlevel 1 pause
