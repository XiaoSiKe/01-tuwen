<h1 align="center">🖼️ 零一图文</h1>

<p align="center">将中文文案排成黑底白字的图文。首句自动放大加粗，默认紧凑版按正文定高，底部只留 4%。</p>

<p align="center"><a href="https://github.com/XiaoSiKe/01-tuwen/releases/latest/download/01-tuwen.html">下载离线排版器</a> · <a href="https://github.com/XiaoSiKe/01-tuwen/releases/latest/download/01-tuwen.zip">下载 Skill</a> · <a href="#安装-skill">安装 Skill</a> · <a href="#命令行出图">命令行出图</a></p>

<p align="center"><img src="docs/editor.png" alt="零一图文离线排版器，左侧粘贴正文，右侧预览按内容确定高度的紧凑版图文" width="100%"></p>

> [!IMPORTANT]
> 成图自带「零一扬 AI」头像、蓝勾、账号 @01Yang2026 和零一玩家标志。公开发布前请核对署名。离线排版器在浏览器里处理正文，保存图片后由你决定是否发布。

## 用浏览器排一张图

1. 下载并打开 `01-tuwen.html`。点「查看样文」试排，或直接粘贴自己的正文。
2. 段落之间空一行。单次换行会自动合并。诗行、对话需要各自独立时，用空行隔开，再取消勾选「优先单图」。
3. 保持默认的「紧凑版」，点「导出 PNG」。多页时可逐张保存，也可以一次下载 ZIP。

| 版式 | 导出尺寸（像素） | 排版方式 |
| --- | --- | --- |
| **紧凑版（默认）** | 宽 2880，每页按正文定高 | 固定字号、行距和段距 |
| 3∶4 满版 | 2880 × 3840 | 固定画幅，自动调整字号和间距 |
| 9∶16 满版 | 2160 × 3840 | 固定竖屏画幅，自动调整字号和间距 |

**每张图底部只留 4% 安全边距。** 排版器从末行可见字形的下缘量起，按每张图实际高度计算，像素数向上取整。高 1800 像素时留 72 像素，高 3840 像素时留 154 像素。正文右侧留出约 17% 给互动按钮。

三种版式都会将第一句话放大 15% 并加粗，字重为 600。首句换行后保持强调，第二句另起一行，后续页不会重复强调。首段没有句末标点时，整段按首句排版。

紧凑版的正文比原来大 3%。以 1156 像素宽为基准，正文字号为 30.9 像素，首句约为 35.54 像素。段内基线距离保持 40 像素，跨段基线距离保持 64 像素。每行最多 28 个字符。长文先尝试合并相邻短段，仍放不下时均衡分页，末页也按内容定高。

日期默认取本机当天。右上角时间从当天零点到当前分钟随机选取，整组共用。点「随机换时间」可以重选。

## 安装 Skill

解压 [01-tuwen.zip](https://github.com/XiaoSiKe/01-tuwen/releases/latest/download/01-tuwen.zip)，将整个 `01-tuwen` 文件夹放入 `~/.agents/skills/`，确认能找到 `~/.agents/skills/01-tuwen/SKILL.md`。在新会话里试试这两句。

- `用 $01-tuwen 排下面的文案，保留原文和分段，导出紧凑版图文。`
- `用 $01-tuwen 提取这张截图里的正文，去掉界面和重复署名，导出 9∶16 竖图。`

截图由支持读图的助手提取正文。离线排版器和命令行接收纯文本。自动出图需要 Node.js、Playwright 和 Chrome 或 Chromium，环境安装见下节。

## 命令行出图

在解压后的 `01-tuwen` 目录运行。若使用仓库源码，先进入 [skills/01-tuwen](skills/01-tuwen)。以下命令适用于已安装 Node.js 22 或更新版本的 macOS 或 Linux 环境。

```sh
npm install --no-save --no-package-lock playwright
npx playwright install chromium
```

本机已有 Chrome 时可跳过第二行。直接从终端传入正文即可试排。

```sh
node scripts/render.cjs --out "$PWD/成图" <<'TEXT'
把今天想说的话，写下来。

下一段，从一个空行开始。
TEXT
```

也可以从 UTF-8 文本文件读取，保留原段落并导出竖屏版。

```sh
node scripts/render.cjs --input "$PWD/正文.txt" --out "$PWD/竖屏成图" --ratio 9x16 --keep-paragraphs
```

省略 `--ratio` 或传入 `--ratio compact` 即可导出紧凑版。指定固定画幅时使用 `--ratio 3x4` 或 `--ratio 9x16`。用 `--date YYYY-MM-DD` 指定日期。输出目录已有同名图片时，脚本会停止，请换一个目录再运行。字体优先使用苹方简体，其他系统可安装思源黑体或 Noto Sans CJK SC。

需要原样保留手动断行时，加上 `--keep-lines`。单次回车使用行距，空行使用段距，过长的行仍会自动折行。

脚本会逐页核对底部边距。输出结果的 `pageSpacing` 记录各页字号、行距和段距（按 1206 宽的设计稿计算），以及实际图片高度 `height` 和底边像素数 `bottomPixels`。首句所在页另有字号 `leadFontSize`、字重 `leadWeight` 和行数 `leadLines`。多页高度不同时，顶层 `height` 为 `null`，可按顺序读取 `heights`。

[排版规则](skills/01-tuwen/SKILL.md) · [导出脚本](skills/01-tuwen/scripts/render.cjs) · [离线排版器源码](skills/01-tuwen/assets/零一图文.html)
