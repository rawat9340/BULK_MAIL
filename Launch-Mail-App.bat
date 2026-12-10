@echo off
title Mail Merge Studio Launcher
:: Delegate immediately to the silent VBScript launcher so no terminal windows stay open
start "" wscript.exe //nologo "%~dp0Launch-Mail-App.vbs"
exit
