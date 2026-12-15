# 雾灯 · Foglight

**[在浏览器中游玩《雾灯》](https://worldv4nquisher-cyber.github.io/foglight-game/)**

《雾灯》是一款桌面浏览器上的 3D 第三人称探索解谜游戏。群岛被浓雾和细雨笼罩，灯塔一座接一座熄灭。守灯人的女儿汐划船回到家乡，借镜子引光、借潮水开路，沿着信件、日志和遗物寻找父亲留下的线索。

<p align="center">
  <img src="docs/images/s1-opening.webp" alt="汐站在雨中的码头上，远处雾里是尚未点亮的灯塔" width="880">
</p>

## 三章完整旅程

| 章节 | 故事从这里展开 |
| --- | --- |
| 第一章 · 归岸 | 从落潮滩回到守灯人小屋，寻找前往岛上第一座灯塔的路。 |
| 第二章 · 裂湾村 | 穿过鱼港与镜巷，借一连串镜面把光引向礁柱灯塔。 |
| 第三章 · 沉钟屿 | 探索半沉的礼拜堂，沿着潮汐与钟声登上沉钟灯塔，为三座岛的旅程画下句点。 |

从主菜单选择「新游戏」，前两章结束时可直接进入下一章。第三章是游戏结尾；观看制作名单后可返回主菜单，保留通关存档，随时「查看通关记录」。游戏进度与设置保存在当前浏览器，无需账号。

## 操作

使用支持 WebGL 2 的桌面浏览器（如 Chrome、Edge、Firefox 或 Safari）和键鼠。点击游戏画面锁定鼠标后即可转动视角；若浏览器不支持指针锁定，可按住左键拖动。

| 操作 | 按键 |
| --- | --- |
| 移动 / 小跑 | `W` `A` `S` `D` 或方向键 / 按住 `Shift` |
| 观察 / 调节镜头远近 | 按住右键 / 滚轮 |
| 交互、阅读、操作机关 | `E` |
| 提示 / 日志 | `H` / `J` |
| 暂停 | `Esc` |
| 推进字幕 / 跳过演出 | 左键或 `空格` / 按住 `空格` 约 1 秒 |

操作机关时，用鼠标或 `A` / `D` 旋转部件，按住 `Shift` 精调，`Q` / `E` 或滚轮切换部件，`R` 复位。用右键或 `Tab` 退出机关或关闭阅读界面，阅读时用 `A` / `D` 或左右方向键翻页。

## 本地开发

游戏使用 Three.js、TypeScript 和 Vite。需要 Node.js 22.18 或更新版本（GitHub Pages 构建使用 Node.js 24）。

```bash
git clone https://github.com/worldv4nquisher-cyber/foglight-game.git
cd foglight-game/game
npm ci
npm run dev
```

打开 [http://localhost:5173](http://localhost:5173)。以下命令也在 `game/` 内执行：

| 命令 | 用途 |
| --- | --- |
| `npm run lint` / `npm run typecheck` | 代码规范与类型检查 |
| `npm test` | 运行自动化校验套件 |
| `npm run build` | 检查类型并构建到 `game/dist/` |
| `npm run preview` | 在 [http://localhost:4173](http://localhost:4173) 预览生产构建 |

`dist/` 使用相对路径，请通过静态服务器访问，不要直接双击 `index.html`。运行时美术已在仓库中；`main` 分支更新会触发 [GitHub Pages 工作流](.github/workflows/pages.yml)。

## 仓库结构

| 路径 | 内容 |
| --- | --- |
| [`game/src/levels/`](game/src/levels/) | 三章场景、谜题与演出 |
| [`game/src/`](game/src/) | 游戏流程、界面、渲染、输入、存档及音频系统 |
| [`game/scripts/`](game/scripts/) | 工程校验与浏览器冒烟测试 |
| [`art/`](art/) · [`audio/`](audio/) | 运行时美术与音频资源、工具和授权说明 |
| [`docs/`](docs/) · [`qa/`](qa/) | 设计文档（**含剧透**）、历史版本记录与 QA 工具 |

更多开发说明见 [工程文档](game/docs/engineering.md)；早期开发记录和美术源文件下载方式见 [交接文档](HANDOVER.md)。

## 制作与许可

由 [worldv4nquisher-cyber](https://github.com/worldv4nquisher-cyber) 制作与策划，Grok Bot 和 Devin Bot 共同参与美术、程序与音频。

本仓库采用 [MIT 许可证](LICENSE)。中文字体采用 [SIL OFL 1.1](game/public/assets/fonts/OFL.txt)，VSCO 2 CE 采样采用 CC0 1.0；资源来源见 [美术署名](art/CREDITS.md) 与 [音频署名](audio/CREDITS.md)。
