@echo off
title Expense Ledger
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 server.py
) else (
  python server.py
)
if errorlevel 1 (
  echo.
  echo Could not start the ledger. Python 3 is needed: install it from https://www.python.org/downloads/
  echo During install, tick "Add python.exe to PATH".
  pause
)
