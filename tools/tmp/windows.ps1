Add-Type -AssemblyName System.Windows.Forms, System.Drawing, UIAutomationClient, UIAutomationTypes
New-Item -ItemType Directory shots | Out-Null
function Shot($name) {
  $b = [System.Windows.Forms.SystemInformation]::VirtualScreen
  $p = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  ([System.Drawing.Graphics]::FromImage($p)).CopyFromScreen($b.Left, $b.Top, 0, 0, $p.Size)
  $p.Save("$PWD\shots\$name.png")
}
function Say {
  $all = [System.Windows.Automation.AutomationElement]::RootElement.FindAll('Children', [System.Windows.Automation.Condition]::TrueCondition)
  foreach ($w in $all) {
    "== $($w.Current.Name) ($($w.Current.ClassName))"
    if ($w.Current.Name -match 'protect|SmartScreen|Ayrport|Security') {
      $w.FindAll('Descendants', [System.Windows.Automation.Condition]::TrueCondition) | ForEach-Object { "   $($_.Current.ControlType.ProgrammaticName) $($_.Current.Name)" }
    }
  }
}
(Get-ComputerInfo OsName, OsVersion | Format-List | Out-String)
Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer' -Name SmartScreenEnabled -ErrorAction SilentlyContinue | Select-Object SmartScreenEnabled
Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\CI\Policy' -ErrorAction SilentlyContinue | Select-Object VerifiedAndReputablePolicyState
Get-MpComputerStatus -ErrorAction SilentlyContinue | Select-Object SmartAppControlState, RealTimeProtectionEnabled
Set-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer' -Name SmartScreenEnabled -Value Warn
$exe = (Get-ChildItem files\*windows-x64.exe).FullName
Set-Content -Path $exe -Stream Zone.Identifier -Value "[ZoneTransfer]`r`nZoneId=3`r`nHostUrl=https://github.com/"
Get-AuthenticodeSignature $exe | Select-Object Status
Start-Process explorer.exe "`"$exe`""
Start-Sleep 15; Shot 1; Say
[System.Windows.Forms.SendKeys]::SendWait('{TAB}'); Start-Sleep 1; Shot 2
Get-Process | Where-Object { $_.ProcessName -match 'smartscreen|Ayrport' } | Select-Object ProcessName, Path
exit 0
