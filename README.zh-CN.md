<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/lockup-dark.svg">
    <img src="docs/brand/lockup-light.svg" alt="algomotion" width="360">
  </picture>
</p>

<p align="center">把算法的每一步都画出来：网页上的播放器、Typst 和 LaTeX 笔记里的插图、幻灯片上逐步出现的叠层，以及 AI 对话里的播放器，都只需要一个算法名和你的输入。</p>

<p align="center">
  <a href="https://algomotion.turing2234.com/zh/">网站</a> ·
  <a href="https://algomotion.turing2234.com">English</a> ·
  <a href="https://algomotion.turing2234.com/zh/guide/">指南</a> ·
  <a href="https://algomotion.turing2234.com/zh/algorithms/">170 个算法</a> ·
  <a href="https://algomotion.turing2234.com/play/#v=1&amp;alg=dijkstra&amp;in=A-B%204%2C%20B-C%201%2C%20A-C%207%2C%20C-D%202">在线试试</a>
</p>

[English README](README.md)

## 它做什么

每个算法和数据结构操作都提供伪代码、Python、C++、Java 和 JavaScript 五种代码。切换代码语言时，播放器会停在当前步骤。

说出算法名，再给出输入，写法和你平时在纸上写的一样：列表 `5 2 4 6 1 3`，图 `A-B 4, B-C 1`，或者一串操作 `insert 4, delete 3`。algomotion 运行这个算法，记下每一步：改了什么、执行的是代码的哪一行，并用一句话说明原因。每一步都有名字，比如 `relax#3` 是第三次松弛，笔记、幻灯片和链接都可以直接引用它。

| Typst 笔记                                                                                          | Beamer 幻灯片                                                                                             | AI 对话                                                                                 |
| --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| <img src="apps/site/public/scenes/notes.svg" alt="带 algomotion 插图的一页 Typst 笔记" width="260"> | <img src="apps/site/public/scenes/beamer-1.svg" alt="逐步演示 Dijkstra 算法的 Beamer 幻灯片" width="260"> | <img src="apps/site/public/scenes/chat-light.webp" alt="AI 对话里的播放器" width="260"> |

同一次运行可以变成上面任何一种形式，都由同一个引擎绘制，有九种主题可选。模型也可以通过 MCP 服务器自己编写可视化，逐步校验，再在对话里展示出来。

讲解和播放器界面有英文和简体中文两种：网页上的播放器跟随页面的 `lang`，Typst 包跟随文档的 `text.lang`，LaTeX 包用 `lang=zh`，命令行用 `--lang zh`，MCP 工具用 `locale`。

## 现状：1.1

`1.1.0` 是当前正式版本。协议在 1.0 冻结，1.1 在其上新增了 B+ 树（[ADR 0046](docs/adr/0046-b-plus-tree.md)），1.2 新增了跳表（[ADR 0047](docs/adr/0047-skip-list-kind.md)），1.3 新增了跨结构链接（[ADR 0049](docs/adr/0049-cross-structure-links.md)）；十二种数据结构（另支持第三方结构插件 [ADR 0050](docs/adr/0050-third-party-structure-kinds.md)）、170 个算法及数据结构操作（五种代码语言）和 `@algomotion/a2ui` 适配器（[ADR 0051](docs/adr/0051-a2ui-adapter.md)）都已完整可用，支持英文和简体中文。文档写能覆盖所用功能的最老版本：用到跨结构链接的文档写 `1.3`，跳表文档写 `1.2`，B+ 树文档写 `1.1`，其余都写 `1.0`。

- **npm**：全部九个包以 `1.1.0` 发布。
- **GitHub Release**：[v1.1.0](https://github.com/Eryc123Y/algorithm-visualizer/releases/tag/v1.1.0) 里有 macOS、Linux 和 Windows 的独立 `algomotion` 命令，以及 Typst 包、LaTeX 包和播放器文件。
- **CTAN**：LaTeX 包以 `algomotion` 的名字发布到 CTAN，TeX Live 和 MiKTeX 会从那里收录。在 CTAN 收录之前，可以从 GitHub Release 安装，方法见 [LaTeX 指南](https://algomotion.turing2234.com/zh/guide/latex/)。
- **Typst Universe**：已提交 `algomotion:1.1.0`。收录之前，可以从 GitHub Release 在本地安装 Typst 包，方法见 [Typst 指南](https://algomotion.turing2234.com/zh/guide/typst/)。
- **AI 助手**：托管的 MCP 服务器 `https://algomotion-mcp.turing2234.com/mcp` 现在就能用。

## 快速上手

在网页上使用（从 npm 安装播放器）：

```sh
npm install @algomotion/elements
```

```js
import '@algomotion/elements/define';
```

```html
<algo-player
  algorithm="dijkstra"
  input="A-B 4, B-C 1, A-C 7, C-D 2"
  lang="zh"
></algo-player>
```

页面本身是 `<html lang="zh-Hans">` 时，`lang` 可以省略：播放器会继承它。

在命令行里导出插图：

```sh
npx -p @algomotion/mcp algomotion export dijkstra --input 'A-B 4, B-C 1, A-C 7, C-D 2' --step improve#3 --lang zh --out figures
```

在 Claude Code 里接入：

```sh
claude mcp add --transport http algomotion https://algomotion-mcp.turing2234.com/mcp
```

在 Typst 里（先按 [Typst 指南](https://algomotion.turing2234.com/zh/guide/typst/)在本地安装）：

```typ
#import "@local/algomotion:1.1.0": algomotion
#set text(lang: "zh")
#algomotion("dijkstra", "A-B 4, B-C 1, A-C 7, C-D 2", step: "improve#3")
```

在 LaTeX 里（`algomotion.sty` 和 `algomotion` 命令都要能找到，见 [LaTeX 指南](https://algomotion.turing2234.com/zh/guide/latex/)）：

```latex
\usepackage{algomotion}
\algomotion[step=improve\#3, lang=zh]{dijkstra}{A-B 4, B-C 1, A-C 7, C-D 2}
```

中文的图要放在能排中文的文档里，比如用了 `ctex` 的文档。

更多内容见[英文 README](README.md) 和[中文网站](https://algomotion.turing2234.com/zh/)。

## 参与贡献

欢迎提 issue 和 pull request，流程见 [CONTRIBUTING.md](CONTRIBUTING.md) 和[网站上的贡献指南](https://algomotion.turing2234.com/zh/contributing/)。

## 许可证

algomotion 是自由软件，采用 GNU 通用公共许可证第 3 版或更高版本（[LICENSE](LICENSE)）。它画出的图和生成的文档归你所有。随附的字体保留各自的许可证，即 SIL 开放字体许可证 1.1。Typst 包、独立命令、播放器文件和 MCP 服务器的播放器页面里还包含别人的软件，如 QuickJS-ng、Zod 和 Lit，各自沿用原来的许可证；[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) 列出了它们并附上需要保留的声明，随这些文件一起分发。
