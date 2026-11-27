@echo off
cd /d "%~dp0server"
set "LOCAL_NODE=C:\Users\KoreaSeoulSouthMissi\Tools\Node\node.exe"
if not exist "%LOCAL_NODE%" set "LOCAL_NODE=node"
"%LOCAL_NODE%" local-battle.cjs
pause
