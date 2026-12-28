# 永恒营地 · 两个人轮流开服

[下载 Windows 本机版](https://github.com/lvnie159357-afk/dst-camp/archive/refs/heads/main.zip) · [打开分享说明](https://lvnie159357-afk.github.io/dst-camp/#share) · [打开已启动的本机面板](http://127.0.0.1:17328/#share)

用一份存档轮流当房主。两人可以同时进游戏，管理面板只允许一台电脑开服。交接时玩家需要退出，等另一台开好后重新搜房加入。交接成功后，原房主可以关电脑。两人都关机时游戏暂停。

## 两台电脑各准备一次

1. 在 Windows 的 Steam 库「工具」里安装 **Don't Starve Together Dedicated Server**，保持双方游戏、服务端和模组版本一致。
2. 安装 [Python 3.12 或更新版本](https://www.python.org/downloads/windows/)，勾选添加到 PATH。打开终端执行 `python -m pip install psutil cryptography`。
3. 解压下载包。如果旧版面板还在运行，先保存关服，点击底部「面板信息」退出旧版。双击新版 `start.cmd`。原版中文启动器对应「启动永恒营地.cmd」。
4. 双方分别到 [Klei 账户](https://accounts.klei.com/account/game/servers?game=DontStarveTogether) 准备自己的联机专服令牌。房主原来能开服就可以沿用本机已有令牌。

## 房主首次分享

1. 在本机选择已有进度的服务器，确认房间名、地表和洞穴，保存关服。在首页点「好友协同」旁的「邀请 / 加入」→「共享此存档」。
2. 复制面板生成的部署密钥，保存在自己的密码管理器。保持窗口打开，点击 [部署到 Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/lvnie159357-afk/dst-camp/tree/main/cloud)。登录 Cloudflare，按向导授权 GitHub，选择 Worker 名称，在 Secret `CAMP_ADMIN` 中填入刚复制的 64 位密钥并部署。如果没有提示，在 Worker 的 Settings → Variables and Secrets 添加同名 Secret 并重新部署。请勿把值写进仓库。只需房主操作一次。
3. 复制自己的 `https://服务名.账户名.workers.dev`。双方分别在浏览器中访问，能看到 DST Camp 和版本号再继续。回到面板粘贴服务地址，点「上传并邀请」。重新打开向导时须填回部署时保存的原密钥。
4. 把下载链接和以 `CAMP1.` 开头的完整邀请码私发给一位可信好友。邀请码含解密密钥，24 小时内有效，首次绑定后失效。请勿发送部署密钥、Klei 令牌或本机的绑定文件。重新生成会作废旧邀请。

服务使用 SQLite Durable Objects，受 [Cloudflare 额度](https://developers.cloudflare.com/durable-objects/platform/pricing/) 限制。两台电脑必须都能访问该服务。若部署按钮无法使用，可在安装 Node.js 的电脑上进入下载包的 `cloud` 文件夹，依次运行 `npm install`、`npx wrangler login`、`npx wrangler deploy`、`npx wrangler secret put CAMP_ADMIN`，按提示输入原密钥。参阅 [Cloudflare 部署说明](https://developers.cloudflare.com/workers/platform/deploy-buttons/)。

## 好友加入

点「加入好友」，已有存档时点「邀请 / 加入」→「输入邀请码」。粘贴邀请码和**自己**的 Klei 令牌，点「加入并同步」。首次下载放到独立的 `Camp_Shared_…` 目录，原来的世界会保留。只接受可信好友的邀请，世界和模组配置可能包含 Lua 脚本。加入中断可在同一台电脑重试原码。

## 每次换人

- 当前开服的人点「保存关服」，等到首页显示 **可接手** 并核对云端版本号已增加，再退出面板或关机。另一人点「管理交接」→「刷新状态」，确认可接手后点「启动服务器」，面板会下载更新并取得开服权。云端版本号和游戏回档号码各自独立。
- 只在停服时改了规则、模组或回档，想直接交给对方，就点「管理交接」→「上传进度」。请勿绕过新版面板直接用 Steam、旧版脚本或其他工具对这份世界开服。
- 运行中只更新开服方、最近存档天数和估算人数。地表、洞穴、角色背包、规则、模组配置、名单及房间密码随存档加密交接。Klei 令牌、日志、模组程序和本地补丁不会上传。自改模组需双方另行保持一致。每份加密包上限 32 MiB，解压后上限 256 MiB。

## 出现异常

- 网络中断或崩溃不会自动让出开服权。先在上次开服的电脑确认两个分区都已停止、进度正确，再点「重试交接」。首次上传重试成功后可点「生成邀请码」。
- 两边都有修改时不会自动合并。先分别备份，再决定保留哪份。「拉取云端」会在本机备份后用云端覆盖当前进度。未上传的最新存档只在上次开服的电脑上。
- 只有确认两边都已停服且原主机无法恢复时，房主才可在心跳停止至少 3 分钟后刷新状态并「异常解锁」。会失去上台电脑未上传的进度，原电脑恢复时需先核对备份和云端版本。
- 「移除好友」会阻止后续访问，已下载的副本无法收回。若要更换信任对象，建议先解除绑定并重新共享以换用新的加密密钥。解除绑定保留本机存档，云端数据另在 Cloudflare 管理。
- 本机备份在文档目录的 `Klei/DST_Backups/Camp`，每次交接会产生备份，请留意磁盘空间。绑定凭据在 `Klei/DST_Backups/CampConnections`，请妥善保管，严禁公开或复制到好友电脑。

## 开发测试

仅在本地测试环境中，从项目根目录运行以下 PowerShell 命令。测试密钥严禁用于实际部署。

```powershell
Set-Location cloud
npm install
npx wrangler dev --local --ip 127.0.0.1 --port 18787 --var "CAMP_ADMIN:$('a'*64)"
```

另开终端回到项目根目录，运行 `python -B tests/test_cloud.py desktop`。使用临时世界和模拟游戏进程，无需正式存档。
