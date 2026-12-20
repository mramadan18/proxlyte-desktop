; Custom NSIS script for Proxlyte
; This file is included in the installer build process by electron-builder

!macro customInit
  ; This macro is called when the installer is initialized.
  ; You can add custom initialization logic here.
!macroend

!macro customInstall
  ; electron-builder preserves existing shortcuts during an update. Refresh
  ; our installed shortcuts in place, without recreating removed shortcuts.
  ${If} ${FileExists} "$newStartMenuLink"
    CreateShortCut "$newStartMenuLink" "$appExe" "" "$INSTDIR\resources\proxlyte.ico" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"
    System::Call 'shell32::SHChangeNotify(i 0x00002000, i 0x0005, w "$newStartMenuLink", p 0)'
  ${EndIf}
  ${If} ${FileExists} "$newDesktopLink"
    CreateShortCut "$newDesktopLink" "$appExe" "" "$INSTDIR\resources\proxlyte.ico" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"
    System::Call 'shell32::SHChangeNotify(i 0x00002000, i 0x0005, w "$newDesktopLink", p 0)'
  ${EndIf}
  ; Notify the Shell about the replaced executable and icon, including old pins.
  System::Call 'shell32::SHChangeNotify(i 0x00002000, i 0x0005, w "$appExe", p 0)'
  System::Call 'shell32::SHChangeNotify(i 0x00002000, i 0x0005, w "$INSTDIR\resources\proxlyte.ico", p 0)'
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0x1000, p 0, p 0)'
!macroend

!macro customUnInstall
  ; This macro is called after the application files are uninstalled.
  ; You can add custom cleanup logic here.
!macroend
