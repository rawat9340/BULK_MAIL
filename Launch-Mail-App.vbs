' Silent background launcher for BulkMail Studio
' Starts Backend (:5000) and Frontend (:5173) completely hidden:
' - No terminal windows
' - No taskbar icon
' - No Alt+Tab entry

Option Explicit

Dim fso, shell, baseDir, serverDir, clientDir, logsDir
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

baseDir   = fso.GetParentFolderName(WScript.ScriptFullName)
serverDir = fso.BuildPath(baseDir, "server")
clientDir = fso.BuildPath(baseDir, "client")
logsDir   = fso.BuildPath(baseDir, "logs")

If Not fso.FolderExists(logsDir) Then
    fso.CreateFolder(logsDir)
End If

Function IsPortListening(portNum)
    Dim cmd, rc
    cmd = "cmd /c netstat -aon | findstr /R /C:"":" & portNum & " .*LISTENING"" >nul 2>&1"
    rc = shell.Run(cmd, 0, True)
    IsPortListening = (rc = 0)
End Function

' 1. Start Backend Server (Port 5000) completely hidden if not already listening
If Not IsPortListening(5000) Then
    shell.Run "cmd /c cd /d """ & serverDir & """ && node src/index.js > """ & logsDir & "\backend.log"" 2>&1", 0, False
End If

' 2. Start Frontend Vite Server (Port 5173) completely hidden if not already listening
If Not IsPortListening(5173) Then
    shell.Run "cmd /c cd /d """ & clientDir & """ && node node_modules\vite\bin\vite.js > """ & logsDir & "\frontend.log"" 2>&1", 0, False
End If

' Started at Windows sign-in with /background: leave the servers running, open no browser
If WScript.Arguments.Count > 0 Then
    If LCase(WScript.Arguments(0)) = "/background" Then WScript.Quit
End If

' 3. Wait until Frontend (:5173) is listening (up to 8 seconds), then open dashboard
Dim attempts
attempts = 0
Do While Not IsPortListening(5173) And attempts < 16
    WScript.Sleep 500
    attempts = attempts + 1
Loop

CreateObject("Shell.Application").ShellExecute "http://localhost:5173"
