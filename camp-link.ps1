& {
# 永恒营地 Windows 临时连接。检测存档、创建新服、开服、保存关服和结束连接。
# 无需管理员权限。版本落后时使用 Valve SteamCMD 自动更新专用服。所选工坊模组由服务端下载和运行。
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$box = Join-Path $env:USERPROFILE 'DST-Camp'
$base = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'DST-Camp'
$worlds = Join-Path $base 'Worlds'
$exeName = 'dontstarve_dedicated_server_nullrenderer_x64.exe'
$steam = (Get-ItemProperty 'HKCU:\Software\Valve\Steam' -ErrorAction SilentlyContinue).SteamPath
if (!$steam) { $steam = Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Steam' }
$libraries = @($steam)
$vdf = Join-Path $steam 'steamapps\libraryfolders.vdf'
if ([IO.File]::Exists($vdf)) {
    foreach ($line in [IO.File]::ReadLines($vdf)) {
        if ($line -match '"path"\s+"([^"]+)"') { $libraries += $Matches[1].Replace('\\','\') }
    }
}
$installs = @($env:DST_SERVER)
foreach ($lib in $libraries) { $installs += Join-Path $lib "steamapps\common\Don't Starve Together Dedicated Server" }
$game = $installs | Where-Object { $_ -and [IO.File]::Exists((Join-Path $_ "bin64\$exeName")) } | Select-Object -First 1
$standard = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Klei\DoNotStarveTogether'
$statePaths = @{}
$sessionInfo = @{}
if ($game) {
    $bin = Join-Path $game 'bin64'
    $setup = Join-Path $game 'mods\dedicated_server_mods_setup.lua'
}

function Test-CampPath($path) {
    if ((Test-Path -LiteralPath $path) -and ((Get-Item -Force -LiteralPath $path).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw '为保护文件，不能使用链接或重定向的目录。'
    }
}
function New-CampFolder($path) {
    Test-CampPath $path
    [void][IO.Directory]::CreateDirectory($path)
}
function Write-CampFile($path, [string]$text) {
    Test-CampPath $path
    $tmp = $path + '.' + [guid]::NewGuid().ToString('N') + '.tmp'
    try {
        [IO.File]::WriteAllText($tmp, $text, $utf8)
        if ([IO.File]::Exists($path)) { [IO.File]::Replace($tmp,$path,($tmp+'.bak')); [IO.File]::Delete($tmp+'.bak') }
        else { [IO.File]::Move($tmp,$path) }
    } finally { if ([IO.File]::Exists($tmp)) { [IO.File]::Delete($tmp) } }
}
function Get-CampTime { [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }
function Send-CampState {
    $state.time = Get-CampTime
    Write-CampFile $statusFile ($state | ConvertTo-Json -Depth 4 -Compress)
}
function Stop-CampWorld {
    $state.phase = 'stopping'
    foreach ($shard in 'Caves','Master') {
        $p = $procs[$shard]
        if ($p -and !$p.HasExited) {
            try { $p.StandardInput.WriteLine('c_shutdown()'); $p.StandardInput.Flush() }
            catch { if (!$p.HasExited) { Write-Warning '关服指令未送达，请重试。' } }
        }
    }
}
function Restore-CampMods {
    if ($backup.changed) {
        if ([IO.File]::Exists($setup) -and [IO.File]::ReadAllText($setup) -ceq $backup.generated) {
            Test-CampPath $setup
            if ($backup.existed) { [IO.File]::WriteAllBytes($setup, $backup.original) }
            else { [IO.File]::Delete($setup) }
        } else { Write-Warning '模组下载列表有其他程序的改动，已保留当前文件。' }
        $backup.changed = $false
    }
}
function Set-CampMods($ids) {
    if (!$ids.Count) { return }
    Test-CampPath (Join-Path $game 'mods')
    Test-CampPath $setup
    $backup.existed = [IO.File]::Exists($setup)
    $text = ''
    if ($backup.existed) {
        $backup.original = [IO.File]::ReadAllBytes($setup)
        $text = [IO.File]::ReadAllText($setup)
    }
    $extra = @()
    foreach ($mid in $ids) {
        if ($text -notmatch ('(?m)^\s*ServerModSetup\s*\(\s*["'']?' + $mid + '["'']?\s*\)')) {
            $extra += 'ServerModSetup("' + $mid + '")'
        }
    }
    if ($extra.Count) {
        if ($backup.existed) { [IO.File]::WriteAllBytes((Join-Path $base 'mod-setup.backup'),$backup.original) }
        $backup.generated = $text + "`n-- DST Camp (temporary)`n" + ($extra -join "`n") + "`n"
        Write-CampFile $setup $backup.generated
        $backup.changed = $true
    }
}
# 仅读取专用服摘要。原始配置、房间密码与令牌均不写入连接目录。
function Read-CampField($text,$field,$fallback) {
    $m = [regex]::Match($text, '(?im)^[ \t]*' + $field + '[ \t]*=[ \t]*([^\r\n]*)')
    if ($m.Success) { return $m.Groups[1].Value.Trim() }
    return $fallback
}
function Get-CampSummary($path,$origin) {
    $leaf = [IO.Path]::GetFileName($path)
    if ($leaf -notmatch '\A[\p{L}\p{N}_][\p{L}\p{N}_. ()-]{0,119}\z') { return }
    $ini = Join-Path $path 'cluster.ini'
    $master = Join-Path $path 'Master\server.ini'
    if (![IO.File]::Exists($ini) -or ![IO.File]::Exists($master)) { return }
    Test-CampPath $path
    Test-CampPath $ini
    Test-CampPath (Join-Path $path 'Master')
    Test-CampPath $master
    $cfg = [IO.File]::ReadAllText($ini)
    $name = Read-CampField $cfg 'cluster_name' $leaf
    $limit = Read-CampField $cfg 'max_players' '6'
    if ($limit -notmatch '^\d{1,3}$') { $limit='6' }
    $caves = (Read-CampField $cfg 'shard_enabled' 'false') -eq 'true'
    $caves = $caves -and [IO.File]::Exists((Join-Path $path 'Caves\server.ini'))
    $ids = @()
    $ports = @{}
    $sections = @('Master')
    if ($caves) { $sections += 'Caves' }
    foreach ($part in $sections) {
        $dir = Join-Path $path $part
        Test-CampPath $dir
        $server = Join-Path $dir 'server.ini'
        Test-CampPath $server
        $port = Read-CampField ([IO.File]::ReadAllText($server)) 'server_port' '10999'
        if ($port -notmatch '^\d{1,5}$') { $port='10999' }
        $ports[$part] = [int]$port
        $mods = Join-Path $dir 'modoverrides.lua'
        if ([IO.File]::Exists($mods)) {
            Test-CampPath $mods
            $lua = [IO.File]::ReadAllText($mods) -replace '(?m)--[^\r\n]*',''
            foreach ($hit in [regex]::Matches($lua,'(?s)workshop-([1-9][0-9]{4,11})["'']\s*\]\s*=\s*\{((?:(?!workshop-).)*)')) {
                if ($hit.Groups[2].Value -match '\benabled\s*=\s*true\b' -and $hit.Groups[1].Value -notin $ids) {
                    $ids += $hit.Groups[1].Value
                }
            }
        }
    }
    $managed = $origin -eq 'web' -and $leaf -cmatch '\ACamp_[a-f0-9]{12}\z' -and [IO.File]::Exists((Join-Path $path 'camp-world.txt'))
    $id = if ($managed) { $leaf } else {
        $hash = [Security.Cryptography.SHA256]::Create()
        try { 'Local_' + ([BitConverter]::ToString($hash.ComputeHash($utf8.GetBytes($path))).Replace('-','').ToLowerInvariant().Substring(0,24)) }
        finally { $hash.Dispose() }
    }
    $statePaths[$id] = $path
    return @{
        id=$id; name=$name; folder=$leaf; origin=$origin; offline=((Read-CampField $cfg 'offline_cluster' 'false') -eq 'true')
        caves=$caves; limit=[int]$limit; mode=(Read-CampField $cfg 'game_mode' 'survival'); ports=$ports; mods=@($ids | Select-Object -First 200)
        console=((Read-CampField $cfg 'console_enabled' 'false') -eq 'true')
    }
}
function Update-CampIndex {
    $results = @()
    $skipped = 0
    $statePaths.Clear()
    foreach ($root in @($standard,$worlds)) {
        if (![IO.Directory]::Exists($root)) { continue }
        $origin = if ($root -eq $worlds) { 'web' } else { 'klei' }
        try {
            foreach ($path in [IO.Directory]::GetDirectories($root)) {
                try {
                    $item = Get-CampSummary $path $origin
                    if ($item) { $results += $item }
                } catch { $skipped++ }
            }
        } catch { $skipped++ }
    }
    $revision = [guid]::NewGuid().ToString('N')
    $catalog = @{session=$state.session; revision=$revision; servers=$results; skipped=$skipped}
    Write-CampFile (Join-Path $box 'camp-index.json') ($catalog | ConvertTo-Json -Depth 6 -Compress)
    $state.index = $revision
}
function Start-CampExisting($req) {
    if (!$game) { throw 'install' }
    if ($procs.Count -or (Get-Process -Name 'dontstarve_dedicated_server_nullrenderer*' -ErrorAction SilentlyContinue)) { throw 'busy' }
    if ($req.id -isnot [string] -or !$statePaths.ContainsKey($req.id)) { throw 'missing' }
    $path = $statePaths[$req.id]
    $origin = if ([IO.Path]::GetDirectoryName($path) -eq $standard) { 'klei' } else { 'web' }
    $saved = Get-CampSummary $path $origin
    if (!$saved -or $saved.id -cne $req.id) { throw 'missing' }
    if (!$saved.console) { throw 'console' }
    $token = Join-Path $path 'cluster_token.txt'
    Test-CampPath $token
    if (!$saved.offline -and (![IO.File]::Exists($token) -or ![IO.File]::ReadAllText($token).Trim())) { throw 'token' }
    $parts = @('Master')
    if ($saved.caves) { $parts += 'Caves' }
    Start-CampProcesses $saved.id $path $parts $saved.mods $saved.offline
}


function Start-CampWorld($req) {
    if (!$game) { throw 'install' }
    if ($procs.Count -or (Get-Process -Name 'dontstarve_dedicated_server_nullrenderer*' -ErrorAction SilentlyContinue)) {
        throw 'busy'
    }
    $id = $req.id
    $d = $req.plan
    if ($id -isnot [string] -or $id -cnotmatch '\ACamp_[a-f0-9]{12}\z') { throw 'invalid' }
    foreach ($name in 'offline','pvp','pause','caves','askPassword') { if ($d.$name -isnot [bool]) { throw 'invalid' } }
    if ($d.name -isnot [string] -or $d.desc -isnot [string] -or !$d.name.Trim() -or $d.name.Length -gt 60 -or $d.desc.Length -gt 240 -or
        ($d.name + $d.desc) -match '[\x00-\x1F\x7F\u2028\u2029]') { throw 'invalid' }
    if ($d.limit -isnot [int] -and $d.limit -isnot [long]) { throw 'invalid' }
    if ($d.limit -lt 1 -or $d.limit -gt 64) { throw 'invalid' }
    $modes = @{ SURVIVAL_TOGETHER='survival'; ENDLESS='endless'; RELAXED='survival'; WILDERNESS='wilderness' }
    if ($d.preset -isnot [string] -or !$modes.ContainsKey($d.preset)) { throw 'invalid' }
    $mode = $modes[$d.preset]
    $ids = $d.mods
    if ($ids -isnot [array] -or $ids.Count -gt 200) { throw 'invalid' }
    $mods = "return {`n"
    foreach ($mid in $ids) {
        if ($mid -isnot [string] -or $mid -cnotmatch '\A[1-9]\d{4,11}\z') { throw 'invalid' }
        $mods += '    ["workshop-' + $mid + '"] = { enabled = true },' + "`n"
    }
    $mods += "}`n"
    $parts = @('Master')
    if ($d.caves) { $parts += 'Caves' }
    $files = @{}
    foreach ($sh in $parts) {
        $preset = if ($sh -eq 'Master') { $d.preset } else { 'DST_CAVE' }
        $items = ''
        foreach ($pair in $d.rules.$sh.PSObject.Properties) {
            if ($pair.Name -cnotmatch '\A[a-z_]{1,48}\z' -or $pair.Value -isnot [string] -or $pair.Value -cnotmatch '\A[a-z_|]{1,48}\z') { throw 'invalid' }
            $items += '        ' + $pair.Name + ' = "' + $pair.Value + '",' + "`n"
        }
        $files["$sh\worldgenoverride.lua"] = "return {`n    override_enabled = true,`n    worldgen_preset = `"$preset`",`n    settings_preset = `"$preset`",`n    overrides = {`n$items    },`n}`n"
        $files["$sh\modoverrides.lua"] = $mods
        $i = [int]($sh -eq 'Caves')
        $role = if ($i) { "is_master = false`nname = Caves`nid = 2" } else { 'is_master = true' }
        $files["$sh\server.ini"] = "[NETWORK]`nserver_port = $(11000+$i)`n`n[SHARD]`n$role`n`n[STEAM]`nmaster_server_port = $(27018+$i)`nauthentication_port = $(8768+$i)`n`n[ACCOUNT]`nencode_user_path = true`n"
    }
    $dir = Join-Path $worlds $id
    $marker = Join-Path $dir 'camp-world.txt'
    if ($req.action -eq 'create' -and [IO.File]::Exists((Join-Path $dir 'cluster.ini'))) { throw 'occupied' }
    if ([IO.Directory]::Exists($dir) -and ![IO.File]::Exists($marker)) { throw 'occupied' }
    New-CampFolder $dir
    if (![IO.File]::Exists($marker)) { Write-CampFile $marker $id }
    foreach ($sh in $parts) { New-CampFolder (Join-Path $dir $sh) }
    $token = Join-Path $dir 'cluster_token.txt'
    Test-CampPath $token
    if ($req.action -eq 'start' -and !$d.offline -and (![IO.File]::Exists($token) -or ![IO.File]::ReadAllText($token).Trim())) {
        Write-Host "在线联机需要自己的 Klei 令牌，请保存到 $token 后再次开服。"
        throw 'token'
    }
    $password = ''
    if ($d.askPassword) {
        $state.phase='password'
        Send-CampState
        $secret = Read-Host '请在这里输入本次房间密码（输入后回车）' -AsSecureString
        $password = (New-Object System.Net.NetworkCredential('', $secret)).Password
        if (!$password.Trim() -or $password.Length -gt 64 -or $password -match '[\x00-\x1F\x7F]') { throw 'password' }
    }
    $off = $d.offline.ToString().ToLowerInvariant()
    $key = [guid]::NewGuid().ToString('N')
    $files['cluster.ini'] = (@(
        '[GAMEPLAY]',"game_mode = $mode","max_players = $($d.limit)","pvp = $($d.pvp.ToString().ToLowerInvariant())",
        "pause_when_empty = $($d.pause.ToString().ToLowerInvariant())",'','[NETWORK]',"cluster_name = $($d.name)",
        "cluster_description = $($d.desc)","cluster_password = $password","offline_cluster = $off","lan_only_cluster = $off",
        '','[MISC]','console_enabled = true','','[SHARD]',"shard_enabled = $($d.caves.ToString().ToLowerInvariant())",
        'bind_ip = 127.0.0.1','master_ip = 127.0.0.1','master_port = 10889',"cluster_key = $key",''
    ) -join "`n")
    foreach ($item in $files.GetEnumerator()) { Write-CampFile (Join-Path $dir $item.Key) $item.Value }
    Update-CampIndex
    if ($req.action -eq 'create') {
        $state.id=$id
        $state.phase='stopped'
        $state.shards=@{}
        return
    }
    Start-CampProcesses $id $dir $parts $ids $d.offline
}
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

function Start-CampProcesses($id,$dir,$parts,$ids,$offline) {
    $state.id = $id
    $state.shards = @{}
    Confirm-CampVersion $game $libraries {
        $state.phase='updating'
        Send-CampState
    }
    if (Get-Process -Name 'dontstarve_dedicated_server_nullrenderer*' -ErrorAction SilentlyContinue) { throw 'busy' }
    $sessionInfo.path = $dir
    $cluster = [IO.Path]::GetFileName($dir)
    $root = [IO.Path]::GetDirectoryName($dir)
    $confDir = [IO.Path]::GetFileName($root)
    $storage = [IO.Path]::GetDirectoryName($root)
    Set-CampMods $ids
    $state.id = $id
    $state.phase = 'starting'
    $state.shards = @{}
    $state.mods = $ids.Count
    foreach ($sh in $parts) {
        $log = Join-Path $dir "$sh\server_log.txt"
        $prior[$sh] = [IO.File]::GetLastWriteTimeUtc($log)
        $info = New-Object System.Diagnostics.ProcessStartInfo
        $info.FileName = Join-Path $bin $exeName
        $info.WorkingDirectory = $bin
        $info.Arguments = "-console -cluster `"$cluster`" -shard $sh -persistent_storage_root `"$storage`" -conf_dir `"$confDir`""
        if ($offline) { $info.Arguments += ' -offline' }
        $info.UseShellExecute = $false
        $info.RedirectStandardInput = $true
        $info.RedirectStandardOutput = $true
        $info.RedirectStandardError = $true
        $info.CreateNoWindow = $true
        $procs[$sh] = [Diagnostics.Process]::Start($info)
        $procs[$sh].BeginOutputReadLine()
        $procs[$sh].BeginErrorReadLine()
        $state.shards[$sh] = 'starting'
    }
    Write-Host "已启动 $id，共 $($parts.Count) 个分区，正在等待游戏就绪。"
}
function Update-CampWorld {
    if (!$procs.Count) { return }
    $alive = 0
    $ready = 0
    foreach ($sh in $procs.Keys) {
        if ($procs[$sh].HasExited) { $state.shards[$sh]='off'; continue }
        $alive++
        if ($state.phase -eq 'stopping') { $state.shards[$sh]='stopping'; continue }
        if ($state.shards[$sh] -ne 'running') {
            $log = Join-Path $sessionInfo.path "$sh\server_log.txt"
            if (![IO.File]::Exists($log) -or [IO.File]::GetLastWriteTimeUtc($log) -eq $prior[$sh]) { continue }
            $lines = (Get-Content -LiteralPath $log -Tail 350 -Encoding UTF8 -ErrorAction SilentlyContinue) -join "`n"
            if ($lines -match 'LUA ERROR|Failed to load modoverrides' -or ($procs.Count -eq 2 -and $lines -match 'Shard server mode disabled')) {
                $state.shards[$sh] = 'error'
            } elseif (($procs.Count -eq 1 -and $lines -match 'Sim (un)?paused|Server registered via|Telling Client our new session') -or
                      ($procs.Count -eq 2 -and $lines -match 'World [^\r\n]+ is now connected')) {
                $state.shards[$sh] = 'running'
            }
        }
        if ($state.shards[$sh] -eq 'running') { $ready++ }
    }
    if (!$alive) {
        $state.phase = if ($state.phase -eq 'stopping') { 'stopped' } else { 'failed' }
        foreach ($p in $procs.Values) { $p.Dispose() }
        $procs.Clear()
        Write-Host '本次服务端进程均已退出。'
        Restore-CampMods
    } elseif ($state.phase -ne 'stopping') {
        if ($alive -ne $procs.Count -or $state.shards.Values -contains 'error') { $state.phase='partial' }
        elseif ($ready -eq $procs.Count) { $state.phase='running' }
    }
}

New-CampFolder $base
New-CampFolder $worlds
$statusFile = Join-Path $box 'camp-status.json'
$requestFile = Join-Path $box 'camp-request.json'
$markerFile = Join-Path $box 'dst-camp-link.txt'
Test-CampPath $box
if ([IO.Directory]::Exists($box) -and ![IO.File]::Exists($markerFile)) { throw "已有同名文件夹 $box ，请先核对并重命名。" }
New-CampFolder $box
if (![IO.File]::Exists($markerFile)) { Write-CampFile $markerFile 'DST Camp connection v1. Do not share this folder.' }
$lockFile = Join-Path $base 'session.lock'
Test-CampPath $lockFile
try { $lock = [IO.File]::Open($lockFile,'OpenOrCreate','ReadWrite','None') }
catch { throw '连接已经开启，请勿重复运行。' }
$state = @{version=1; installed=[bool]$game; session=[guid]::NewGuid().ToString('N'); phase='idle'; id=''; ack=''; error=''; shards=@{}; mods=0 }
$procs = @{}
$prior = @{}
$backup = @{changed=$false}
$finishing = $false
try {
    Update-CampIndex
    Write-Host "连接已开启。请在网页上选择 $box" -ForegroundColor Green
    Write-Host "存档在 $worlds 。请保留本窗口，关服后可在网页中结束连接。"
    Write-Host '如网页意外关闭，可重新连接，或在此窗口按 Q 保存关服并退出。'
    Send-CampState
    while ($true) {
        if ($Host.Name -eq 'ConsoleHost' -and ![Console]::IsInputRedirected -and [Console]::KeyAvailable) {
            if ([Console]::ReadKey($true).Key -eq 'Q') { $finishing=$true; if ($procs.Count) { Stop-CampWorld } }
        }
        if ($finishing -and !$procs.Count) { break }
        if (!$finishing -and [IO.File]::Exists($requestFile)) {
            $req = $null
            try {
                Test-CampPath $requestFile
                if ((Get-Item -LiteralPath $requestFile).Length -le 32768) {
                    $req = [IO.File]::ReadAllText($requestFile,$utf8) | ConvertFrom-Json
                }
            } catch { $req = $null }
            if ($req -and $req.session -is [string] -and $req.session -ceq $state.session -and
                $req.request -is [string] -and $req.request -cmatch '\A[a-f0-9]{32}\z' -and $req.request -cne $state.ack -and
                $req.issued -is [long] -and [Math]::Abs((Get-CampTime) - $req.issued) -lt 15000) {
                $state.ack = $req.request
                $state.error = ''
                try {
                    [IO.File]::Delete($requestFile)
                    if ($req.action -isnot [string]) { throw 'invalid' }
                    if ($req.action -ceq 'scan') {
                        Update-CampIndex
                    } elseif ($req.action -ceq 'open') {
                        Start-CampExisting $req
                    } elseif ($req.action -cin @('start','create')) {
                        Start-CampWorld $req
                    } elseif ($req.action -ceq 'stop' -and $procs.Count -and $req.id -is [string] -and $req.id -ceq $state.id) {
                        Stop-CampWorld
                    } elseif ($req.action -ceq 'disconnect' -and !$procs.Count) {
                        $finishing = $true
                    } else { throw 'invalid' }
                } catch {
                    $msg = $_.Exception.Message
                    if ($msg -notin @('busy','invalid','occupied','token','password','console','missing','install','version','client','mismatch','signature','timeout','update','downloading')) { Write-Warning $msg; $msg = 'local' }
                    $state.error = $msg
                    if (!$procs.Count) { $state.phase='idle'; Restore-CampMods }
                    elseif ($req.action -in @('start','open') -and $msg -eq 'local' -and $state.phase -eq 'starting') { Stop-CampWorld }
                }
            }
        }
        Update-CampWorld
        try { Send-CampState } catch [IO.IOException] { Write-Warning '写入状态失败，稍后重试。' }
        Start-Sleep -Milliseconds 700
    }
} finally {
    if ($procs.Count) {
        Stop-CampWorld
        foreach ($p in $procs.Values) { [void]$p.WaitForExit(15000) }
    }
    $state.phase = 'closed'
    try { Send-CampState } finally { $lock.Dispose() }
    if (!($procs.Values | Where-Object { !$_.HasExited })) { Restore-CampMods }
}
}
