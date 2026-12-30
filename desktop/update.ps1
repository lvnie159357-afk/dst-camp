# Used by both the Windows panel and the temporary browser connector.
function Get-CampVersion($folder) {
    $file=Join-Path $folder 'version.txt'
    if (![IO.File]::Exists($file)) { throw 'version' }
    $v=[IO.File]::ReadAllText($file).Trim()
    if ($v -notmatch '^[1-9][0-9]{3,9}$') { throw 'version' }
    return [long]$v
}
function Find-CampClient($server,$libraries) {
    $paths=@((Join-Path (Split-Path $server -Parent) "Don't Starve Together"))
    foreach ($lib in $libraries) { $paths+=Join-Path $lib "steamapps\common\Don't Starve Together" }
    foreach ($path in $paths) {
        if ([IO.File]::Exists((Join-Path $path 'version.txt'))) { return $path }
    }
    throw 'version'
}
function Test-CampSteamBusy($folder,$app) {
    $parent=[IO.Directory]::GetParent($folder)
    if (!$parent.Parent) { return $false }
    $file=Join-Path $parent.Parent.FullName "appmanifest_$app.acf"
    if (![IO.File]::Exists($file)) { return $false }
    $text=[IO.File]::ReadAllText($file)
    if ($text -notmatch '"StateFlags"\s*"(\d+)"') { return $true }
    # A scheduled update (flags 6) is different from an active download or patch.
    return ([long]$Matches[1] -band 0x7F0200) -ne 0
}
function Assert-CampValve($path) {
    $sig=Get-AuthenticodeSignature -LiteralPath $path
    if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch '(?:^|, )O=Valve(?: Corp\.?| Corporation)?(?:,|$)') { throw 'signature' }
}
function Get-CampSteamCmd($tool) {
    $cmd=Join-Path $tool 'steamcmd.exe'
    if (![IO.File]::Exists($cmd)) {
        $zip=Join-Path $tool ([guid]::NewGuid().ToString('N')+'.zip')
        $temp=$zip+'.exe'
        try {
            Add-Type -AssemblyName System.IO.Compression.FileSystem
            $ProgressPreference='SilentlyContinue'
            Invoke-WebRequest -UseBasicParsing -Uri 'https://steamcdn-a.akamaihd.net/client/installer/steamcmd.zip' -TimeoutSec 90 -OutFile $zip
            $archive=[IO.Compression.ZipFile]::OpenRead($zip)
            try {
                $entry=$archive.GetEntry('steamcmd.exe')
                if (!$entry -or $entry.Length -gt 32MB) { throw 'signature' }
                [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,$temp)
            } finally { $archive.Dispose() }
            Assert-CampValve $temp
            Move-Item -LiteralPath $temp -Destination $cmd
        } finally { Remove-Item -LiteralPath $zip,$temp -Force -ErrorAction SilentlyContinue }
    }
    Assert-CampValve $cmd
    return $cmd
}
function Invoke-CampSteamUpdate($server,$tool,$notify) {
    $cmd=Get-CampSteamCmd $tool
    $psi=New-Object Diagnostics.ProcessStartInfo
    $psi.FileName=$cmd
    $psi.WorkingDirectory=$tool
    $psi.Arguments='+@ShutdownOnFailedCommand 1 +@NoPromptForPassword 1 +force_install_dir "'+$server+'" +login anonymous +app_update 343050 +quit'
    $psi.UseShellExecute=$false
    $psi.CreateNoWindow=$true
    $psi.RedirectStandardOutput=$true
    $psi.RedirectStandardError=$true
    $proc=[Diagnostics.Process]::Start($psi)
    try {
        $stdout=$proc.StandardOutput.ReadToEndAsync()
        $stderr=$proc.StandardError.ReadToEndAsync()
        $end=[DateTime]::UtcNow.AddMinutes(45)
        while (!$proc.WaitForExit(2000)) {
            if ([DateTime]::UtcNow -gt $end) { $proc.Kill(); $proc.WaitForExit(); throw 'timeout' }
            & $notify
        }
        # The bootstrapper may return early while its replacement is still running.
        while (Get-Process -Name steamcmd -ErrorAction SilentlyContinue | Where-Object {$_.Path -eq $cmd}) {
            if ([DateTime]::UtcNow -gt $end) { throw 'timeout' }
            & $notify
            Start-Sleep -Seconds 2
        }
        $result=$stdout.GetAwaiter().GetResult()
        $null=$stderr.GetAwaiter().GetResult()
        if ($proc.ExitCode -ne 0 -or $result -notmatch "Success! App '343050'") { throw 'update' }
    } finally { $proc.Dispose() }
}
function Confirm-CampVersion($server,$libraries,$notify) {
    $client=Find-CampClient $server $libraries
    $target=Get-CampVersion $client
    $current=Get-CampVersion $server
    if ((Test-CampSteamBusy $server 343050) -or (Test-CampSteamBusy $client 322330)) { throw 'downloading' }
    if ($current -gt $target) { throw 'client' }
    $tool=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'DST-Camp\SteamCMD'
    $marker=Join-Path $server '.camp-update-pending'
    if ($current -eq $target -and ![IO.File]::Exists($marker)) { return }
    & $notify
    [void][IO.Directory]::CreateDirectory($tool)
    try { $guard=[IO.File]::Open((Join-Path $tool 'update.lock'),'OpenOrCreate','ReadWrite','None') }
    catch { throw 'downloading' }
    try {
        if (Get-Process -Name 'dontstarve_dedicated_server_nullrenderer*','steamcmd' -ErrorAction SilentlyContinue) { throw 'busy' }
        $configs=@('dedicated_server_mods_setup.lua','modsettings.lua')
        if (![IO.File]::Exists($marker)) {
            foreach ($name in $configs) {
                $setup=Join-Path $server "mods\$name"
                if ([IO.File]::Exists($setup)) { [IO.File]::Copy($setup,"$marker.$name",$true) }
            }
            [IO.File]::WriteAllText($marker,"$current")
        }
        try {
            $fresh=![IO.File]::Exists((Join-Path $tool 'steamcmd.exe'))
            try { Invoke-CampSteamUpdate $server $tool $notify }
            catch {
                if (!$fresh -or $_.Exception.Message -ne 'update') { throw }
                Invoke-CampSteamUpdate $server $tool $notify
            }
        } finally {
            foreach ($name in $configs) {
                if ([IO.File]::Exists("$marker.$name")) {
                    [IO.File]::Copy("$marker.$name",(Join-Path $server "mods\$name"),$true)
                }
            }
        }
        if ((Test-CampSteamBusy $server 343050) -or (Test-CampSteamBusy $client 322330)) { throw 'downloading' }
        $current=Get-CampVersion $server
        $target=Get-CampVersion $client
        foreach ($name in $configs) {
            if ([IO.File]::Exists("$marker.$name")) { Remove-Item -LiteralPath "$marker.$name" -Force }
        }
        Remove-Item -LiteralPath $marker -Force
        if ($current -gt $target) { throw 'client' }
        if ($current -ne $target) { throw 'mismatch' }
    } finally { $guard.Dispose() }
}
