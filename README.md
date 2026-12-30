# MdEditor

> 纯粹、轻量、本地离线优先的类 Typora 桌面 Markdown 写作工具。  
> 基于 **Tauri v2 (Rust) + React + TypeScript + Milkdown v7 (ProseMirror + Remark) + CodeMirror 6 + Mermaid** 构建，原生 macOS 体验，轻巧启动。

![Light 主题与离线 Mermaid 流程图实时渲染](docs/screenshots/light-mermaid-editor.png)

---

## 一键下载与安装（macOS）

当前发布版本：**`v0.2.0`**（Apple Silicon `arm64`，直接点击即可一键下载）：

| 安装包类型 | 适用方式 | 体积 | 一键下载 |
| :--- | :--- | :---: | :--- |
| **macOS 一键安装包（推荐）** | 双击运行系统安装向导，自动安装到 `/Applications/MdEditor.app` 并注册 `.md` 文件关联 | 4.8 MB | [下载 MdEditor_0.2.0_arm64.pkg](https://github.com/cbbsir/mdeditor/releases/download/v0.2.0/MdEditor_0.2.0_arm64.pkg) |
| **macOS 磁盘镜像包** | 双击挂载后，将 `MdEditor.app` 拖入 `Applications` 文件夹 | 5.2 MB | [下载 MdEditor_0.2.0_arm64.dmg](https://github.com/cbbsir/mdeditor/releases/download/v0.2.0/MdEditor_0.2.0_arm64.dmg) |

> 查看所有历史发布与变更说明：[GitHub Releases](https://github.com/cbbsir/mdeditor/releases/tag/v0.2.0)

### 安装步骤

1. **方式一（推荐 `.pkg` 一键安装）**：
   - 下载 `MdEditor_0.2.0_arm64.pkg` 并双击打开，按提示点击「继续 → 安装」即可自动安装至「应用程序（`/Applications`）」。
2. **方式二（`.dmg` 拖拽安装）**：
   - 下载 `MdEditor_0.2.0_arm64.dmg` 并双击挂载，将 `MdEditor.app` 拖入右侧 `Applications` 图标即可。
3. **首次打开安全提示说明**：
   - 当前版本使用本地 Ad-hoc 签名（未经过 Apple 公证）。若 macOS 提示“无法验证开发者”，请打开 **系统设置 → 隐私与安全性** 点击「仍要打开」，或在终端执行：
     ```bash
     xattr -dr com.apple.quarantine /Applications/MdEditor.app
     ```

---

## v0.2.0 核心亮点

- **离线 Mermaid SVG 图表渲染**：内置 Mermaid 引擎，在所见即所得模式下直接渲染 ` ```mermaid ` 流程图、时序图、类图、状态图等矢量 SVG，支持亮/暗主题自适应、源码/预览一键切换与点击放大查看。
- **PlantUML 双引擎支持（本地 CLI/JAR & 服务器模式）**：支持 ` ```plantuml ` / ` ```puml ` 代码块；本地模式通过 Rust 后端调用系统 `plantuml` CLI（自动检测 Homebrew / PATH）或 `.jar` 离线渲染 SVG，亦可切换为自建或官方 PlantUML Server 模式。
- **macOS 原生沉浸式 Overlay 标题栏**：采用 `titleBarStyle: "Overlay"`，红绿灯窗口按钮与顶部标签栏自然融合，支持标题栏拖拽移动窗口。
- **写作交互全面升级**：
  - **划词浮动工具栏（Bubble Toolbar）**：选中正文文本即自动浮现轻量格式化工具条（加粗、斜体、删除线、行内代码、链接等）。
  - **`/` 斜杠命令菜单**：在空行输入 `/` 快速插入标题、表格、Mermaid/PlantUML 图表、代码块、引用与任务列表。
  - **`Cmd + P` 快速打开（QuickOpen）**：在工作区内模糊搜索文件名与路径，秒切文档。
  - **侧边栏文件树行内新建 / 重命名**：告别原生弹窗，直接在文件树内就地新建 Markdown/文件夹与重命名，并配备统一的删除确认弹窗。
- **偏好设置控件重塑与稳定性加固**：采用自定义开关（Toggle Switch）、进度滑块与分段控制器；修复侧边栏折叠后无法顺利展开的交互问题，并引入全局 `ErrorBoundary` 异常兜底保护。

![Night 暗夜主题与 Mermaid 图表实时预览](docs/screenshots/night-mermaid-editor.png)

---

## 完整功能特性

### 1. 真·所见即所得与源码一键切换
- **所见即所得（WYSIWYG）**：基于 Milkdown v7（ProseMirror + Remark），输入 `# `、`**加粗**`、`- [ ] ` 等语法即时排版渲染，配合划词浮动工具栏与 `/` 斜杠命令菜单畅快写作。
- **源代码模式**：按 `Cmd + /` 或点击左下角 `</>` 一键切换至 **CodeMirror 6** 纯文本源码编辑，往返无损。
- **只读浏览不改写**：仅在用户实际编辑（产生 `dirty` 改动）时才保存落盘，单纯打开文件浏览不会触发 Git diff。

### 2. 完整 GFM 与图表套件
- **Mermaid & PlantUML 图表块**：支持离线 Mermaid SVG 与本地/服务器 PlantUML SVG 实时渲染、点击展开编辑源码与灯箱大图预览。
- **可视化表格编辑**：点击任意单元格即在表格正上方弹出浮动操作条，一键增删行/列与切换左/中/右对齐。
- **交互式任务列表**：`- [ ]` / `- [x]` 复选框支持直接点击勾选切换。
- **语法高亮代码块**：内置多语言语法高亮、语言下拉搜索选择器与右上角一键复制按钮。
- **删除线与常规语法**：完整支持 CommonMark 与 GFM 语法。

### 3. 经典 Typora 工作区与多标签
- **三合一左侧边栏**（支持拖拽调宽、折叠按钮与 `Cmd + Shift + L` 显隐）：
  - **文件树**：打开任意本地文件夹，支持行内新建 Markdown、行内新建子文件夹、行内重命名与安全确认删除。
  - **文档大纲**：自动提取 H1–H6 目录结构（自动忽略代码块内的 `#` 注释），点击平滑定位，滚动时自动高亮当前章节。
  - **工作区全局搜索**（`Cmd + Shift + F`）：由 Rust 后端驱动的全目录极速检索，支持区分大小写、高亮命中片段并点击直达目标行。
- **快速打开（`Cmd + P`）**：一键唤出 QuickOpen 面板，按文件名/路径实时模糊筛选并跳转。
- **顶部融合式多标签页**：与 macOS Overlay 标题栏融为一体，支持多文档并行编辑、未保存圆点提示、中键快速关闭与 Finder 直接拖入 `.md` 打开。

### 4. 本地原子保存与外部变更同步
- **原子写入**：通过同目录临时文件 + 原子重命名（`rename`）落盘，避免异常中断导致文件损坏。
- **防抖自动保存**：可在偏好设置中开关自动保存及调整延迟（800ms / 1500ms / 3000ms）。
- **磁盘变更监听**：Rust 侧基于 `notify` 实时监听文件变化并具备自写抑制窗口——当外部工具（如 Git 切分支或外部编辑器）修改文件时：
  - 本地无未保存改动：静默自动刷新；
  - 本地存在未保存改动：弹出冲突决策框（**重新加载磁盘版本** / **保留本地版本** / **另存为新文件**）。

### 5. 本地图片离线相对归档
- 粘贴剪贴板截图（`Cmd + V`）或直接拖入本地图片时，自动保存到同级 `./assets/`（可在设置切换为 `./<文档名>.assets/`），自动防重名覆盖并在 Markdown 中写入标准相对路径。
- 通过只读白名单协议 `inkmark-local://` 实时渲染并支持图片灯箱放大查看，确保整个文档文件夹可离线无损迁移。

### 6. 主题系统、沉浸写作与导出
- **3 套内置主题 + 自定义 CSS**：内置 **GitHub（亮色）**、**Night（暗夜）**、**Newsprint（护眼米纸）**；支持打开本地自定义主题目录放入任意 `.css` 文件即时生效。
- **专注模式（`F8`）**：高亮当前编辑段落，淡化其余内容。
- **打字机模式（`F9`）**：光标所在行始终保持在视口垂直居中。
- **中英文混排字数统计**：状态栏实时统计总词/字数，点击展开中文字数、英文词数、字符数、行数与预计阅读时长。
- **多格式导出与分享**：
  - 导出 **PDF**（专用 `@media print` 打印排版，自动隐藏侧边栏、标签栏与状态栏）；
  - 导出**独立 HTML**（自动内联当前主题 CSS 并将本地图片转为 Base64 嵌入）；
  - **一键复制富文本**（`Cmd + Shift + C`），可直接粘贴至飞书、Word、邮件保留排版。

![偏好设置与 PlantUML 渲染引擎配置](docs/screenshots/settings-plantuml.png)

---

## 使用方式与快捷键速查

### 基本使用流程
1. **打开单文件或工作区**：点击顶部栏文件夹图标（或菜单 **文件 → 打开文件夹 `Cmd + Shift + O`**），也可直接将本地 `.md` 文件拖入 MdEditor 窗口或从 Finder 双击打开。
2. **高效写作与图表**：正文输入 `/` 唤出斜杠命令菜单快速插入结构块或 Mermaid / PlantUML 图表；选中文本使用浮动工具栏即时排版；按 `Cmd + P` 在工作区文件间快速跳转。
3. **自定义样式与 PlantUML 引擎**：按 `Cmd + ,` 或点击右下角齿轮图标打开偏好设置，调整字号、阅读栏最大宽度、自动保存、图片归档目录、主题以及 PlantUML 本地 CLI / JAR 或服务器地址。
4. **添加自定义 CSS 主题**：在偏好设置中点击「主题目录」，将你的 `.css` 文件放入打开的文件夹，点击刷新图标即可在主题列表中切换。

### 常用快捷键（兼容 Typora 习惯）

| 快捷键 | 功能 |
| :--- | :--- |
| `Cmd + P` | 快速打开工作区文件（QuickOpen） |
| `/`（空行输入） | 唤出斜杠命令菜单（标题/表格/Mermaid/PlantUML 等） |
| `Cmd + N` | 新建文档标签页 |
| `Cmd + O` / `Cmd + Shift + O` | 打开本地文件 / 打开文件夹工作区 |
| `Cmd + S` / `Cmd + Shift + S` | 保存 / 另存为 |
| `Cmd + W` | 关闭当前标签页 |
| `Cmd + /` | 切换源代码模式 / 所见即所得 |
| `Cmd + Shift + L` | 显示 / 隐藏左侧边栏 |
| `Cmd + F` / `Cmd + Alt + F` | 文内查找 / 文内查找并替换 |
| `Cmd + Shift + F` | 工作区全局搜索 |
| `Cmd + 1` ~ `Cmd + 3` | 一级 ~ 三级标题 |
| `Cmd + B` / `Cmd + I` / `Cmd + E` | 加粗 / 斜体 / 行内代码 |
| `Cmd + T` | 插入 GFM 表格 |
| `Cmd + Shift + C` | 复制为富文本 |
| `F8` / `F9` | 专注模式 / 打字机模式 |
| `Cmd + ,` | 打开偏好设置 |

---

## 本地开发与源码构建

### 环境要求
- Node.js `>= 20` 与 npm
- Rust 工具链（`rustc` / `cargo`）
- macOS 需安装 Xcode Command Line Tools
- （可选）本地离线渲染 PlantUML 需安装 `brew install plantuml` 或配置自定义 `plantuml.jar` 路径

### 常用命令

```bash
# 1. 安装前端依赖
npm install

# 2. 启动桌面应用开发模式（热重载）
npm run tauri dev

# 3. 仅启动前端浏览器预览（内置演示工作区）
npm run dev

# 4. 运行自动化测试（前端 Vitest + 后端 Cargo Test）
npm test
cargo test --manifest-path src-tauri/Cargo.toml

# 5. 一键打包 macOS .app、.pkg 与 .dmg 安装包（输出至 release/）
npm run package:mac
```

---

## 技术架构

```text
inkmark/
├── src/                        # React + TypeScript 前端
│   ├── components/
│   │   ├── Editor/             # Milkdown v7 所见即所得、DiagramBlockView（Mermaid/PlantUML）、划词工具栏、斜杠菜单、图片灯箱、CodeMirror 6 源码模式
│   │   ├── Sidebar.tsx         # 文件树（行内新建/重命名）/ 文档大纲 / 全局搜索侧边栏
│   │   ├── TabBar.tsx          # 顶部多标签栏（macOS Overlay 标题栏融合）
│   │   ├── QuickOpenModal.tsx  # Cmd+P 工作区快速打开弹窗
│   │   ├── FindReplaceBar.tsx  # 文内查找与替换浮条
│   │   ├── StatusBar.tsx       # 底部状态栏（模式/主题/字数统计）
│   │   ├── ConflictDialog.tsx  # 外部磁盘变更冲突决策弹窗
│   │   ├── ConfirmModal.tsx    # 统一操作确认弹窗
│   │   ├── ErrorBoundary.tsx   # 全局渲染异常边界兜底
│   │   └── SettingsModal.tsx   # 偏好设置、自定义主题与 PlantUML 引擎配置
│   ├── lib/                    # Tauri IPC、图表渲染封装、大纲提取/字数统计、HTML/PDF/富文本导出
│   ├── store/                  # Zustand 全局状态管理
│   └── styles/                 # base.css、diagrams.css、editor-ux.css + GitHub / Night / Newsprint 主题与打印样式
├── src-tauri/                  # Tauri v2 (Rust) 原生后端
│   └── src/
│       ├── commands/           # fs.rs（原子读写/图片归档）、diagram.rs（PlantUML 本地/服务器渲染）、watcher.rs、search.rs、config.rs
│       ├── menu.rs             # macOS 原生顶部菜单栏
│       ├── state.rs            # AllowedRoots / SelfWriteTracker / InitialFiles
│       └── lib.rs              # inkmark-local:// 协议注册与 RunEvent::Opened 处理
└── scripts/                    # macOS .pkg 与 .dmg 一键打包脚本
```

## License

[MIT](LICENSE)
