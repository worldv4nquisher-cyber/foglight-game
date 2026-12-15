<p align="center"><a href="README.md">中文</a> | <a href="README.en.md">English</a></p>

<h1 align="center">雾灯 · Foglight</h1>

<p align="center"><em>雾里看不见海岸，但灯亮起的地方，就有回家的路。</em></p>

<p align="center">
  <a href="https://worldv4nquisher-cyber.github.io/foglight-game/"><img src="https://img.shields.io/badge/GitHub%20Pages-Online-d7a56d?style=flat-square&amp;logo=github" alt="GitHub Pages 在线版"></a>
  <a href="https://threejs.org/"><img src="https://img.shields.io/badge/3D-Three.js-43565f?style=flat-square&amp;logo=threedotjs" alt="3D 渲染：Three.js"></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/Code-TypeScript-43565f?style=flat-square&amp;logo=typescript" alt="语言：TypeScript"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-43565f?style=flat-square" alt="MIT 许可证"></a>
</p>

<p align="center">
  <a href="https://worldv4nquisher-cyber.github.io/foglight-game/"><img src="docs/images/foglight-hero.webp" alt="《雾灯》标题与雨中灯塔剪影；点击进入游戏" width="960"></a>
</p>

<p align="center">
  <strong><a href="https://worldv4nquisher-cyber.github.io/foglight-game/">▶ 在线游玩</a></strong><br>
  桌面浏览器 · 键盘与鼠标 · 三章完整
</p>

<p align="center">
  <a href="#三座岛三盏灯">三章旅程</a> ·
  <a href="#操作指南">操作指南</a> ·
  <a href="#本地开发">本地开发</a> ·
  <a href="#制作与许可">制作与许可</a>
</p>

---

## 在雾里找回家的路

《雾灯》是一款 3D 第三人称探索解谜游戏。常年笼在雨雾里的群岛，灯塔一座接一座熄灭。守灯人的女儿汐独自划船返乡，带着一盏风灯，沿着父亲留下的信件、日志和遗物，一点点拼起他离开后的故事。

转动镜面，把光引到看似够不着的地方；敲响潮汐钟，让水下的路重新露出来。灯塔之间的距离，要靠观察和手里的光走完。

## 三座岛，三盏灯

| 游戏实景 | 章节 |
| :---: | :--- |
| <img src="docs/images/foglight-chapter-01.webp" alt="归岸：汐提着风灯站在落潮滩的木码头上" width="430"> | **01 · 归岸**<br>从落潮滩回到守灯人小屋，顺着父亲留下的线索，找到登上初望灯塔的路。 |
| <img src="docs/images/foglight-chapter-02.webp" alt="裂湾村：海湾水雾中的鱼港、木栈桥与坡上的村屋" width="430"> | **02 · 裂湾村**<br>穿过鱼港和镜巷，在屋檐与栈桥之间接力引光，把光送往礁柱灯塔。 |
| <img src="docs/images/foglight-chapter-03.webp" alt="沉钟屿：汐站在钟楼下，暖光照亮上方的雾钟" width="430"> | **03 · 沉钟屿**<br>探访半沉的礼拜堂，循潮汐与钟声登上沉钟灯塔，为旅程画下句点。 |

从「新游戏」开始，前两章结束时可直接进入下一章。第三章通关后可观看制作名单，也可从主菜单「查看通关记录」。进度与设置保存在当前浏览器，无需账号。

### 旅程里的细节

- **用光和潮汐解谜：** 观察反射方向、对齐镜组，或借水位变化绕开原本走不通的路。
- **让岛屿自己讲故事：** 信件、遗物和短句字幕各自留下一点线索，已读内容可在日志中回看。
- **从雨声到暖光：** 海雾、雨、水面反射与灯塔的暖光营造出冷暖对比；配乐、海浪和钟声伴随探索。
- **按场景切换视角：** 自由探索时使用第三人称跟随相机，操作机关时切到固定机位；画质可在设置中调整。

## 操作指南

使用支持 **WebGL 2** 的桌面浏览器（Chrome、Edge、Firefox 或 Safari）。点击游戏画面锁定鼠标后即可转动视角；若无法锁定，可按住左键拖动。

| 操作 | 键位 |
| --- | --- |
| 移动 / 小跑 | <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> 或方向键 / 按住 <kbd>Shift</kbd> |
| 拉近观察 / 调整距离 | 按住鼠标右键 / 滚轮 |
| 交互、阅读、进入机关 | <kbd>E</kbd> |
| 提示 / 日志 | <kbd>H</kbd> / <kbd>J</kbd> |
| 暂停 | <kbd>Esc</kbd> |
| 推进字幕 / 跳过演出 | 左键或 <kbd>空格</kbd> / 按住 <kbd>空格</kbd> 约 1 秒 |

操作机关时，用鼠标或 <kbd>A</kbd> / <kbd>D</kbd> 旋转部件，双轴机关还可用 <kbd>W</kbd> / <kbd>S</kbd> 调节俯仰。按住 <kbd>Shift</kbd> 精调，<kbd>Q</kbd> / <kbd>E</kbd> 或滚轮切换部件，<kbd>R</kbd> 复位。用右键或 <kbd>Tab</kbd> 退出机关或关闭阅读界面；阅读时用 <kbd>A</kbd> / <kbd>D</kbd> 或左右方向键翻页。

## 本地开发

**技术栈：** Three.js / WebGL 2 渲染 · TypeScript · Vite · Web Audio API。项目需要 **Node.js ≥ 22.18**，GitHub Pages 使用 Node.js 24。

```bash
git clone https://github.com/worldv4nquisher-cyber/foglight-game.git
cd foglight-game/game
npm ci
npm run dev
```

打开 [http://localhost:5173](http://localhost:5173)。运行时资源已包含在仓库中。

| 在 `game/` 下运行 | 用途 |
| --- | --- |
| `npm run lint` / `npm run typecheck` | 代码规范与类型检查 |
| `npm test` | 运行自动化校验套件 |
| `npm run build` | 类型检查并构建到 `game/dist/` |
| `npm run preview` | 在 [http://localhost:4173](http://localhost:4173) 预览生产构建 |

`dist/` 使用相对路径，请通过静态服务器访问，不要直接双击 `index.html`。推送到 `main` 后由 [GitHub Pages 工作流](.github/workflows/pages.yml) 构建发布。

### 仓库地图

| 路径 | 内容 |
| --- | --- |
| [`game/src/levels/`](game/src/levels/) | 三章场景、谜题与演出 |
| [`game/src/`](game/src/) | 游戏流程、界面、渲染、输入、存档及音频系统 |
| [`game/scripts/`](game/scripts/) | 工程校验与浏览器冒烟测试 |
| [`art/`](art/) · [`audio/`](audio/) | 美术与音频资源、工具和授权说明 |
| [`docs/`](docs/) · [`qa/`](qa/) | 设计文档（**含剧透**）、历史版本记录与 QA 工具 |

更多开发细节见 [工程文档](game/docs/engineering.md)；早期制作记录和美术源文件下载方式见 [交接文档](HANDOVER.md)。

## 制作与许可

由 [worldv4nquisher-cyber](https://github.com/worldv4nquisher-cyber) 制作与策划。美术、程序和音频由 **worldv4nquisher-cyber、Grok Bot 与 Devin Bot** 共同完成。

本仓库采用 [MIT 许可证](LICENSE)。中文字体采用 [SIL OFL 1.1](game/public/assets/fonts/OFL.txt)，VSCO 2 CE 采样采用 CC0 1.0；资源来源见 [美术署名](art/CREDITS.md) 与 [音频署名](audio/CREDITS.md)。
