@echo off
rem Lance la suite de tests, puis la verification par mutations.
cd /d "%~dp0"
node tests\tests.js
if errorlevel 1 goto fin
echo.
echo --- verification : les tests attrapent-ils encore les pannes connues ? ---
node tests\mutations.js
:fin
pause
