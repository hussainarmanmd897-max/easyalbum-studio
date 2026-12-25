Option Explicit

Dim shell, fso, projectDir, url, healthUrl, i, ready, chromePath, edgePath

Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

projectDir = "c:\My duplicate sites\Album Designer"
url = "http://localhost:5173"
healthUrl = "http://127.0.0.1:5173/api/health"

Function IsServerReady(checkUrl)
  On Error Resume Next
  Dim http
  Set http = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  http.setTimeouts 500, 500, 500, 500
  http.Open "GET", checkUrl, False
  http.Send
  If Err.Number = 0 And http.Status = 200 Then
    IsServerReady = True
  Else
    IsServerReady = False
  End If
  Err.Clear
  On Error GoTo 0
End Function

ready = IsServerReady(healthUrl)

If Not ready Then
  shell.CurrentDirectory = projectDir
  ' Start localhost server silently in the background (window style 0 = hidden)
  shell.Run "cmd.exe /c npm run localhost", 0, False

  For i = 1 To 30
    WScript.Sleep 500
    If IsServerReady(healthUrl) Then
      ready = True
      Exit For
    End If
  Next
End If

chromePath = "C:\Program Files\Google\Chrome\Application\chrome.exe"
edgePath = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"

If fso.FileExists(chromePath) Then
  shell.Run """" & chromePath & """ --app=" & url, 1, False
ElseIf fso.FileExists(edgePath) Then
  shell.Run """" & edgePath & """ --app=" & url, 1, False
Else
  shell.Run url, 1, False
End If
