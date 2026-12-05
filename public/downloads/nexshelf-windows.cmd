@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "URL=https://nexshelf.vercel.app/"
for %%D in ("%ProgramFiles(x86)%" "%ProgramFiles%" "%LocalAppData%") do (
    if not "%%~D"=="" (
        if exist "%%~D\Microsoft\Edge\Application\msedge.exe" (
            start "" "%%~D\Microsoft\Edge\Application\msedge.exe" "--app=%URL%"
            exit /b 0
        )
        if exist "%%~D\Google\Chrome\Application\chrome.exe" (
            start "" "%%~D\Google\Chrome\Application\chrome.exe" "--app=%URL%"
            exit /b 0
        )
        if exist "%%~D\BraveSoftware\Brave-Browser\Application\brave.exe" (
            start "" "%%~D\BraveSoftware\Brave-Browser\Application\brave.exe" "--app=%URL%"
            exit /b 0
        )
    )
)
start "" "%URL%"
