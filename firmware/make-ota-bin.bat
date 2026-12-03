@echo off
rem Builds the release firmware and writes images\oximite-<git describe>[-dirty].bin
rem for the Firmware tab of oximite-control (OTA, see docs/firmware.md).
setlocal
cd /d "%~dp0"

for /f "delims=" %%v in ('git describe --tags --always 2^>nul') do set VER=%%v
if "%VER%"=="" set VER=nogit
git diff --quiet HEAD 2>nul
if errorlevel 1 set VER=%VER%-dirty

cargo build --release || exit /b 1
if not exist images mkdir images
rust-objcopy -O binary target\thumbv8m.main-none-eabihf\release\oximite "images\oximite-%VER%.bin" || exit /b 1
echo Wrote images\oximite-%VER%.bin
