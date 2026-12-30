# 永恒营地 · DST Camp

一个面向《饥荒联机版》玩家的中文专用服务器管理工具。网页可以搭配创意工坊模组、设置地表和洞穴规则、导出配置。Windows 用户开启临时连接后，可以直接在网页上启动和保存关闭自己的官方专用服务器。

[打开永恒营地网页版](https://lvnie159357-afk.github.io/dst-camp/)　·　[下载 Windows 本机版和网页源码](https://github.com/lvnie159357-afk/dst-camp/archive/refs/heads/main.zip)

## 首次打开

每位访客只管理自己的电脑。主页优先恢复已授权的连接。在 Windows 上，如果本机运行新版完整面板，网页会检查本机是否安装服务端并已有存档。浏览器可能要求[本地网络访问许可](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access)。检测只访问本机 `127.0.0.1:17329/camp-discovery`，只返回安装和存档是否存在。找到后会在当前标签页打开 `127.0.0.1:17328`，管理请求由本机面板处理。

没有完整面板时可以点击「检测本机」。按提示授权临时连接后，脚本会检查 Windows 文档中的 `Klei\DoNotStarveTogether` 和 `%LOCALAPPDATA%\DST-Camp\Worlds`。只识别包含 `cluster.ini` 和 `Master\server.ini` 的专用服。已有服务器可直接选择并启动，原存档配置保持不变。浏览器只在本地读取连接目录中的摘要，摘要包含房间名、目录名、游戏模式、端口、人数和模组编号，不包含密码或令牌。请勿共享连接目录。

如没有存档，依次完成 Steam 工具安装、世界规则设置和创意工坊模组选择。新建服务器默认不启用任何模组。未连接时仍可编辑草稿和导出配置。

## 直接在网页上开服

使用 Windows 电脑上的新版 Chrome 或 Edge。先在 Steam 库的「工具」中安装 **Don't Starve Together Dedicated Server**。这种方式无需安装 Python 或下载完整面板。浏览器需要用户授权和本地进程协作，每次开始连接时要运行一次随网页提供的 PowerShell 脚本。

1. 已有服务器可直接点「检测本机」。新玩家点「新建服务器」，填写房间信息，设置世界规则和地图，在 Steam 创意工坊找模组并添加 ID 或详情页链接，然后确认配置。
2. 当网页提示连接时，展开并审阅 [连接脚本](camp-link.ps1)。仅在信任代码时操作。在普通权限的 Windows PowerShell ISE 中新建空白脚本，将页面显示的完整源码复制到编辑区，按 Ctrl+A 全选，再按 [F8 运行所选内容](https://learn.microsoft.com/zh-cn/powershell/module/microsoft.powershell.core/about/about_windows_powershell_ise?view=powershell-5.1)。也可以使用支持多行输入的 PowerShell 终端。不需要管理员权限，无需更改系统安全设置。
3. 看到「连接已开启」后，保留窗口。点击网页的「选择连接文件夹」，在文件夹选择窗口的地址栏输入 `%USERPROFILE%\DST-Camp` 并回车，选择此文件夹并允许读写。**只授权此专用目录。不要共享或同步它。**
4. 新建时点击「创建服务器」，确认文件写入后再启动。已有服务器选择「启动服务器」并确认，等待状态变为「运行中」。从原存档直接启动会保留已有密码。用浏览器草稿启动时，在 PowerShell 的提示中输入可选的房间密码，未勾选设置密码时会清空该草稿对应房间的密码。
5. 结束游戏后点击「保存关服」，等待「已停服」。本次连接可继续开服。点击方案名右侧的连接状态，选择「结束连接」，再关闭 PowerShell。

关闭标签页不会自动关闭游戏。重开网页后，如浏览器要求再次授权，请重新选择同一连接目录。原脚本仍运行时无需重复运行。若使用 PowerShell 控制台，还可以在终端等待指令时按 Q 请求保存关服并退出。请避免在运行中强制关闭 PowerShell 或关机。

### 存档、联机和模组

- 开服存档独立保存在 `%LOCALAPPDATA%\DST-Camp\Worlds\Camp_…`。在网页上点击连接状态可查看具体位置。新方案创建新世界，同一方案再次开服沿用进度、更新配置。清除浏览器数据会丢失方案记录，请事先导出并单独备份游戏进度。
- 在线联机首次开服会提示存档目录。请在该目录内将自己的 Klei 服务端令牌写入 `cluster_token.txt`，再点击「重新开服」。不要将令牌写进网页或连接文件夹。
- 网页通过 [浏览器目录授权](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access) 交换本次状态和请求。脚本不监听网络端口，仅管理自己启动的官方进程。官方服务器本身按所选模式联网。请勿允许其他应用或网站写入连接目录。
- 模组会在玩家的机器上运行，请确认作者可信。必要时脚本会临时补充服务端的 `mods/dedicated_server_mods_setup.lua` 并备份已有文件到 `%LOCALAPPDATA%\DST-Camp\mod-setup.backup`。所有分区退出后恢复原内容。如检测到外部编辑，会保留编辑结果。若电脑异常关机，请核对下载列表和备份。
- 同一台电脑仅允许同时启动一组地表和洞穴。若游戏启动失败，可查看对应存档中 `Master`、`Caves` 下的 `server_log.txt`。手动安装服务端时可设置 `DST_SERVER` 环境变量，指向官方服务端根目录。

## 仅用网页创建配置

1. 选择「新建服务器」，填写房间名、人数上限并选择世界预设。默认启用离线局域网，在线联机时请取消此选项。
2. 在「模组工坊」勾选模组，或粘贴 Steam 创意工坊详情页链接。可把模组组合保存起来，用于其他方案。请确认服务端模组来源可信、版本兼容。
3. 在「世界规则」分别设置地表和洞穴，点击「保存设置」。地图生成选项适用于新世界。
4. 回到「营地总览」，选择「导出配置」。可在下载时设置房间密码。

方案和模组组合保存在当前浏览器中。更换浏览器或清除站点数据前请先导出。配置包由浏览器直接生成，包含明文房间密码（如有）和随机分区密钥，请勿公开分享。**网页不需要 Klei 令牌。**

## 可选的完整 Windows 本机版

用于管理原有存档、查看日志和备份。它和网页连接模式使用独立的存档目录。

1. 在 Steam 库的「工具」分类中安装 **Don't Starve Together Dedicated Server**。安装 [Python 3.12 或更新版本](https://www.python.org/downloads/windows/)，将 Python 加入 PATH，再运行 `python -m pip install psutil`。
2. 先停服并备份。解压网页导出的 ZIP，将其中的 `Camp_…` 文件夹放到 `文档\Klei\DoNotStarveTogether\` 下，使该文件夹内直接包含 `cluster.ini` 和 `Master`。有同名存档时请勿直接覆盖。在线联机请在 `cluster.ini` 旁新建 `cluster_token.txt`，只在自己的电脑上写入服务端令牌。
3. 下载并解压本机版，双击 `start.cmd`，浏览器会打开 [本机面板](http://127.0.0.1:17328/)。选择导入的存档，核对模组和世界规则，再点击「启动服务器」。也可以直接在本机面板新建存档。
4. 本机面板会在启动时处理模组下载配置。首次下载可能耗时较长，请查看运行日志。结束时选择「保存关服」，待各分区退出后再关机。

面板仅监听本机回环地址。关掉浏览器后，面板和游戏服务仍可运行。若未自动定位 Steam 游戏库，可将环境变量 `DST_SERVER` 设为专用服务器安装目录（包含 `bin64` 的文件夹）。若文档目录已重定向，请先核实系统实际使用的存档目录。

需要手动开服时，可将配置包中 `mods/dedicated_server_mods_setup.lua` 的条目合并到服务端同名文件中。请保留原有条目，并按配置包中的「使用说明」启动各分区。不要将存档、令牌、配置包、日志或面板地址公开到网络。

## 开服前自动更新

完整本机版和新版 Windows 临时连接都会先读取游戏和专用服的 version.txt。版本一致时直接启动，专用服落后时先使用 [Valve SteamCMD](https://developer.valvesoftware.com/wiki/SteamCMD) 匿名更新官方应用 343050。首次使用会从 Valve 下载并校验签名，安装到 `%LOCALAPPDATA%\DST-Camp\SteamCMD`。首次校验可能需要几分钟，请保持联网和足够的磁盘空间。更新期间请勿同时在 Steam 操作专用服。模组下载配置会单独备份并还原，存档不参与更新。

只有更新成功且版本一致才会启动。若客户端较旧，请先在 Steam 更新游戏。版本文件缺失、测试分支不同或更新失败时会停止开服，按提示处理后重试。只比对本机版本，不会主动更新客户端。已经启动的旧版面板请先正常保存关服，再退出旧面板并运行新版 start.cmd。临时连接请结束旧连接并换用新脚本。

## 按存档号回档

[打开回档入口](https://lvnie159357-afk.github.io/dst-camp/#rollback)。需要新版完整 Windows 本机版。请先退出旧版面板，再运行新下载包里的 `start.cmd`。确认所选服务器和存档目录正确。此功能只管理本机版可识别的专用服存档，网页草稿和临时连接的独立目录不参与回档。

1. 从营地总览选择「保存关服」，等待所有分区停止，再点「回档」。
2. 选择全服、仅地表或仅洞穴。输入编号或点选列表中的存档，核对天数、季节和保存时间。列表仅显示本世界仍保留的较早存档，全服需要两个分区都存在该编号。
3. 全服默认同步回退玩家，单区默认保留玩家。勾选后会处理所有分区的角色、背包和登录位置。角色使用目标编号或更早的最近可用记录。部分回档可能造成物品重复或缺失。
4. 点击「核对回档」，复核后再点「确认回档」。面板自动备份并校验，回档后保持关服。单区回档或保留玩家时，所选内容写入最新编号，避免影响其余进度。需要继续游戏时手动开服。

备份保存在文档中的 `Klei/DST_Backups/Camp/对应存档名/` 下。备份包含服务器配置，可能含房间密码，请勿公开。

## 静态部署

本仓库的 GitHub Pages 从 `gh-pages` 分支根目录发布，无需构建。修改 `main` 后，将需要上线的版本同步到 `gh-pages` 分支。也可以在解压后的项目根目录运行 `python -m http.server 8080 --bind 127.0.0.1`，访问 [本地预览](http://127.0.0.1:8080/)。网页使用 ES 模块，需要通过 HTTP 或 HTTPS 访问。

## 素材与说明

本项目是玩家制作的工具，与 Klei 和 Valve 无隶属关系。游戏美术、商标和模组归相应权利人所有。本仓库不包含游戏程序、存档或模组本体。

- 旺达动图来自 [Klei 社区](https://forums.kleientertainment.com/forums/topic/133445-our-newest-survivor-has-arrived-meet-wanda/page/4/)，静态宣传画来自 [PlayStation Store](https://store.playstation.com/de-de/product/EP2107-PPSA02070_00-0984268880124290)。
- 游戏标志、场景预览、物品图标和模组封面来自 [Steam 商店](https://store.steampowered.com/app/322330/Dont_Starve_Together/)、[Klei 论坛](https://forums.kleientertainment.com/)、[饥荒 Wiki](https://dontstarve.wiki.gg/) 和 [Steam 创意工坊](https://steamcommunity.com/app/322330/workshop/)。
- 纸张纹理来自 [Transparent Textures](https://www.transparenttextures.com/black-paper.html)，字体来自 Google Fonts 的 [Ma Shan Zheng](https://fonts.google.com/specimen/Ma+Shan+Zheng) 和 [Rye](https://fonts.google.com/specimen/Rye)。

浏览器会直接向以上素材站点及字体 CDN 请求资源。部分网络下预览可能加载较慢，可在首页关闭动效。
