@echo off
echo Installing ORCA dependencies and Electron Windows packager...
call npm install
call npm install --no-save electron electron-builder
echo Building ORCA React bundle...
call npm run build
echo Packaging Windows EXE (Setup + Portable)...
call npx electron-builder --win --x64
echo Done! Check the "release" folder for ORCA Setup and Portable .exe files.
pause
