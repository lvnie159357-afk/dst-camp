# 永恒营地 · DST Camp

一个面向《饥荒联机版》玩家的中文专用服务器配置工具。网页可以搭配创意工坊模组、设置地表和洞穴规则、导出服务端配置。Windows 本机版还可以管理本机的 Klei 专用服务器。

[打开永恒营地网页版](https://lvnie159357-afk.github.io/dst-camp/)　·　[下载 Windows 本机版和网页源码](https://github.com/lvnie159357-afk/dst-camp/archive/refs/heads/main.zip)

## 用网页创建配置

1. 选择「新建方案」，填写房间名、人数上限并选择世界预设。默认启用离线局域网，在线联机时请取消此选项。
2. 在「模组工坊」勾选模组，或粘贴 Steam 创意工坊详情页链接。可把模组组合保存起来，用于其他方案。请确认服务端模组来源可信、版本兼容。
3. 在「世界规则」分别设置地表和洞穴，点击「保存设置」。地图生成选项适用于新世界。
4. 回到「营地总览」，选择「导出配置」。可在下载时设置房间密码。

方案和模组组合保存在当前浏览器中。更换浏览器或清除站点数据前请先导出。配置包由浏览器直接生成，包含明文房间密码（如有）和随机分区密钥，请勿公开分享。**网页不需要 Klei 令牌，也无法远程控制任何人的电脑。**

## 在 Windows 上开服

1. 在 Steam 库的「工具」分类中安装 **Don't Starve Together Dedicated Server**。安装 [Python 3.12 或更新版本](https://www.python.org/downloads/windows/)，将 Python 加入 PATH，再运行 `python -m pip install psutil`。
2. 先停服并备份。解压网页导出的 ZIP，将其中的 `Camp_…` 文件夹放到 `文档\Klei\DoNotStarveTogether\` 下，使该文件夹内直接包含 `cluster.ini` 和 `Master`。有同名存档时请勿直接覆盖。在线联机请在 `cluster.ini` 旁新建 `cluster_token.txt`，只在自己的电脑上写入服务端令牌。
3. 下载并解压本机版，双击 `start.cmd`，浏览器会打开 [本机面板](http://127.0.0.1:17328/)。选择导入的存档，核对模组和世界规则，再点击「启动服务器」。也可以直接在本机面板新建存档。
4. 本机面板会在启动时处理模组下载配置。首次下载可能耗时较长，请查看运行日志。结束时选择「保存关服」，待各分区退出后再关机。

面板仅监听本机回环地址。关掉浏览器后，面板和游戏服务仍可运行。若未自动定位 Steam 游戏库，可将环境变量 `DST_SERVER` 设为专用服务器安装目录（包含 `bin64` 的文件夹）。若文档目录已重定向，请先核实系统实际使用的存档目录。

需要手动开服时，可将配置包中 `mods/dedicated_server_mods_setup.lua` 的条目合并到服务端同名文件中。请保留原有条目，并按配置包中的「使用说明」启动各分区。不要将存档、令牌、配置包、日志或面板地址公开到网络。

## 静态部署

本仓库的 GitHub Pages 从 `gh-pages` 分支根目录发布，无需构建。修改 `main` 后，将需要上线的版本同步到 `gh-pages` 分支。也可以在解压后的项目根目录运行 `python -m http.server 8080 --bind 127.0.0.1`，访问 [本地预览](http://127.0.0.1:8080/)。网页使用 ES 模块，需要通过 HTTP 或 HTTPS 访问。

## 素材与说明

本项目是玩家制作的工具，与 Klei 和 Valve 无隶属关系。游戏美术、商标和模组归相应权利人所有。本仓库不包含游戏程序、存档或模组本体。

- 旺达动图来自 [Klei 社区](https://forums.kleientertainment.com/forums/topic/133445-our-newest-survivor-has-arrived-meet-wanda/page/4/)，静态宣传画来自 [PlayStation Store](https://store.playstation.com/de-de/product/EP2107-PPSA02070_00-0984268880124290)。
- 游戏标志、场景预览、物品图标和模组封面来自 [Steam 商店](https://store.steampowered.com/app/322330/Dont_Starve_Together/)、[Klei 论坛](https://forums.kleientertainment.com/)、[饥荒 Wiki](https://dontstarve.wiki.gg/) 和 [Steam 创意工坊](https://steamcommunity.com/app/322330/workshop/)。
- 纸张纹理来自 [Transparent Textures](https://www.transparenttextures.com/black-paper.html)，字体来自 Google Fonts 的 [Ma Shan Zheng](https://fonts.google.com/specimen/Ma+Shan+Zheng) 和 [Rye](https://fonts.google.com/specimen/Rye)。

浏览器会直接向以上素材站点及字体 CDN 请求资源。部分网络下预览可能加载较慢，可在首页关闭动效。
