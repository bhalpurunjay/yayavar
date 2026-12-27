@echo off
rem Builds Yayavar.exe with the C# 5 compiler that ships with .NET Framework 4.8.
setlocal
set "ROOT=%~dp0"
set "CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist "%CSC%" (
  echo csc.exe not found at %CSC%
  exit /b 1
)

rem Ask a running Yayavar to quit so the exe can be replaced.
if exist "%ROOT%Yayavar.exe" start "" /wait "%ROOT%Yayavar.exe" --quit

rem An MCP client may keep "Yayavar.exe --mcp" running. A running exe cannot be overwritten but it
rem can be renamed, so set it aside; copies no longer in use are deleted by this or a later build.
del /q "%ROOT%Yayavar*.old.exe" >nul 2>&1
set "OLD="
if exist "%ROOT%Yayavar.exe" set "OLD=Yayavar.%RANDOM%%RANDOM%.old.exe"
if defined OLD ren "%ROOT%Yayavar.exe" "%OLD%"
if exist "%ROOT%Yayavar.exe" (
  echo Could not set the old Yayavar.exe aside.
  exit /b 1
)

set ICON=
if exist "%ROOT%src\yayavar.ico" set ICON=/win32icon:"%ROOT%src\yayavar.ico"

"%CSC%" /nologo /codepage:65001 /target:winexe /platform:x64 /optimize+ /warn:4 ^
  /win32manifest:"%ROOT%src\app.manifest" %ICON% ^
  /reference:System.dll /reference:System.Core.dll /reference:System.Windows.Forms.dll ^
  /reference:System.Drawing.dll /reference:System.Web.Extensions.dll ^
  /out:"%ROOT%Yayavar.exe" "%ROOT%src\*.cs"
if errorlevel 1 (
  if defined OLD ren "%ROOT%%OLD%" Yayavar.exe
  echo Build failed.
  exit /b 1
)
del /q "%ROOT%Yayavar*.old.exe" >nul 2>&1
echo Built %ROOT%Yayavar.exe
