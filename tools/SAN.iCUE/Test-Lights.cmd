@echo off
setlocal
cd /d "%~dp0"
set "mode="
if /i "%~1"=="--simulate" set "mode=--simulate"
if not defined mode if not exist "CgSDK.x64_2015.dll" (
  echo Place your trusted CgSDK.x64_2015.dll beside SAN.iCUE.exe.
  pause
  exit /b 1
)
echo Testing Normal, Rare and Platinum for 3 seconds each.
".\SAN.iCUE.exe" --test %mode%
if not defined mode pause
