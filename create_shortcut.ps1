$w = New-Object -ComObject WScript.Shell
$desktop = [System.Environment]::GetFolderPath('Desktop')
$sc = $w.CreateShortcut("$desktop\CrossGuard-SOC.lnk")
$sc.TargetPath = "$desktop\CrossGuard-SOC.bat"
$sc.WorkingDirectory = "$desktop\CrossGuard-SOC-Platform"
$sc.Description = "CrossGuard SOC Platform - Bhavyashree K."
$sc.IconLocation = "shell32.dll,18"
$sc.Save()
Write-Output "Shortcut created successfully on Desktop!"
