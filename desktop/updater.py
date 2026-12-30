"""Gate launch on Klei's version.txt. Steam build IDs differ between the two apps."""
from pathlib import Path
import os, re, subprocess, sys
from rules import check

GAME = "Don't Starve Together"
ERRORS = {
    'client':'游戏客户端比专用服旧，请先在 Steam 更新游戏，再启动服务器。',
    'version':'找不到游戏或专用服的版本号，请在 Steam 检查两者的安装目录和 version.txt。',
    'busy':'专用服务器或 SteamCMD 正在运行，请等它退出后重试。',
    'downloading':'Steam 正在安装或校验文件。请等下载结束后再开服。',
    'signature':'无法验证 SteamCMD 的 Valve 数字签名，已取消启动。',
    'timeout':'专用服更新超时，未开服。请检查 Steam 下载和磁盘空间后重试。',
    'mismatch':'更新后版本仍不一致，请检查 Steam 中两边的测试分支和可用更新。',
    'update':'专用服没有更新成功，未开服。请检查 Steam 网络、磁盘和目录写入权限后重试。'
}

def libraries():
    if sys.platform != 'win32':return []
    import winreg
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER,r'Software\Valve\Steam') as key:
            steam=Path(winreg.QueryValueEx(key,'SteamPath')[0])
    except OSError:
        steam=Path(os.getenv('ProgramFiles(x86)',r'C:\Program Files (x86)'))/'Steam'
    config=steam/'steamapps/libraryfolders.vdf'
    roots=[steam]
    if config.is_file():
        raw=config.read_text('utf8',errors='replace')
        roots.extend(Path(s.replace('\\\\','\\')) for s in re.findall(r'"path"\s+"([^"]+)"',raw))
    return roots

def version(folder):
    try:
        value=(folder/'version.txt').read_text('utf-8-sig').strip()
        if re.fullmatch('[1-9][0-9]{3,9}',value):return int(value)
    except (OSError,UnicodeError):pass
    return None

def versions(server,roots=None):
    candidates=[server.parent/GAME]
    candidates.extend(p/'steamapps/common'/GAME for p in (libraries() if roots is None else roots))
    client=next((p for p in candidates if (p/'version.txt').is_file()),candidates[0])
    return dict(game=version(client),server=version(server))

def check_install(server,report,roots=None):
    roots=libraries() if roots is None else roots
    info=versions(server,roots)
    check(info['server'] and info['game'],ERRORS['version'])
    check(info['server']<=info['game'],ERRORS['client'])
    env=dict(os.environ,CAMP_SERVER_PATH=str(server),CAMP_LIBRARIES=os.pathsep.join(map(str,roots)))
    shell=Path(os.environ['SystemRoot'])/'System32/WindowsPowerShell/v1.0/powershell.exe'
    source=Path(__file__).with_name('update.ps1').read_text('utf-8-sig')
    # No path, browser parameters or save data are interpolated into the program.
    source="$ErrorActionPreference='Stop'\n"+source+"""
try {
    Confirm-CampVersion $env:CAMP_SERVER_PATH ($env:CAMP_LIBRARIES -split ';' | Where-Object {$_}) { [Console]::WriteLine('updating') }
    [Console]::WriteLine('ready')
} catch {
    [Console]::WriteLine('failed:'+$_.Exception.Message)
    exit 1
}
"""
    with subprocess.Popen([str(shell),'-NoProfile','-NonInteractive','-Command',source],env=env,
                          creationflags=subprocess.CREATE_NO_WINDOW,stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT,stdin=subprocess.DEVNULL) as proc:
        last=''
        for line in proc.stdout:
            last=line.decode('ascii','replace').strip()
            if last=='updating':report('updating')
        code=proc.wait()
    check(code==0 and last=='ready',ERRORS.get(last.removeprefix('failed:'),ERRORS['update']))
    final=versions(server,roots)
    check(final['game'] and final['game']==final['server'] and not (server/'.camp-update-pending').exists(),ERRORS['mismatch'])
    return final
