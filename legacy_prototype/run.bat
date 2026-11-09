@echo off
title CROSSGUARD Runtime Environment
color 0B

echo Starting CROSSGUARD Backend API...
start cmd /k "python main.py"

timeout /t 3 >nul

echo Starting CROSSGUARD AI Threat Simulator...
start cmd /k "python simulator.py"

echo Opening Dashboard in Browser...
start http://127.0.0.1:8000
