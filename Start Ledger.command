#!/bin/bash
cd "$(dirname "$0")"
python3 server.py || { echo; echo "Python 3 is needed: install it from https://www.python.org/downloads/"; read -p "Press Enter to close."; }
