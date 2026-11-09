Set oWS = WScript.CreateObject("WScript.Shell")
sLinkFile = oWS.SpecialFolders("Desktop") & "\CrossGuard-SOC.lnk"
Set oLink = oWS.CreateShortcut(sLinkFile)
oLink.TargetPath = oWS.SpecialFolders("Desktop") & "\CrossGuard-SOC.bat"
oLink.Description = "CrossGuard SOC Platform - Bhavyashree K."
oLink.Save
