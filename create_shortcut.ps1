$WshShell = New-Object -comObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut("c:\Users\MOATASEM\Desktop\Top game\Top game.lnk")
$Shortcut.TargetPath = "c:\Users\MOATASEM\Desktop\Top game\Top game App.bat"
$Shortcut.IconLocation = "c:\Users\MOATASEM\Desktop\Top game\favicon.ico"
$Shortcut.WorkingDirectory = "c:\Users\MOATASEM\Desktop\Top game"
$Shortcut.Save()
