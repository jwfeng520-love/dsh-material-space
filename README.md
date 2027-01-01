# 资料空间（dsh-material-space）

一个本地 DeepSeek Harness（DSH）插件 bundle，把 DSH 在各会话中生成、写入和交付的文件集中到一个只读的浏览页面。

## 功能

- 侧边栏新增“资料空间”入口，打开独立主面板。
- 按类型筛选：**全部、图片、视频、PPT、表格、md、html、其他**，每个分类显示数量。
- **网格 / 列表**两种显示方式，每次打开默认网格。
- 每个条目显示**文件名称**与**最后修改时间**（本地时间 `YYYY-MM-DD HH:mm`），按时间倒序排列。
- 网格中图片显示缩略图、视频显示首帧与播放标记，其余类型显示文件类型占位；列表视图中图片与视频同样显示方形封面（视频叠加播放标记），加载失败时回退到类型图标。
- 点击图片或视频在面板内打开预览（Esc 或点击遮罩关闭，Tab 焦点限制在预览内，关闭后焦点回到原卡片）；无法解码的格式会给出下载入口。
- 点击其他类型时先通过同源请求读取文件，再触发本地下载；失败会显示可关闭的错误提示。HTML 等文件不会在 DSH 应用内执行脚本。
- **右键网格卡片或列表行**（或聚焦后按 Shift+F10 / ContextMenu 键）打开 DSH 共享右键菜单，选择 **打开文件目录** 会在系统文件管理器（Finder / Explorer）中定位原始文件；桌面服务不可用或操作失败时菜单会显示失败提示。
- **增量索引缓存**：首次打开完整整理一次会话；之后打开直接复用已整理好的按会话结果，只补充新会话与活跃会话的新产物，并重新扫描生成目录与文件状态。
- 支持手动刷新、加载中、空状态、空分类、错误重试与截断提示；中英文界面文案。

## 安装

插件以本地目录 bundle 的形式工作，无需构建或第三方依赖。

- 从 dsh-market 搜索“资料空间”或 `dsh-material-space` 一键安装；
- 从 npm 安装：`dsh plugin --profile <profile> add dsh-material-space`（桌面端也可在 **Plugins → Add plugin** 中添加包名）；
- 本地开发：在 DSH 的 **Plugins（插件）→ Add plugin（添加插件）** 中选择本目录，或在会话中调用 `plugin_manager` 的 `install_bundle` 指定本目录绝对路径。

安装后刷新页面，左侧栏会出现“资料空间”图标。停用或移除 bundle 即可回滚，不影响会话与文件。

## 产物口径

Host 端（`index.js` + `lib/`）读取 DSH 的持久化会话记录并提取以下路径，只有当前仍存在的常规文件才会被列出：

| 来源 | 说明 |
| --- | --- |
| `present` 交付 | `deliverables/presented` 事件中的每个文件（含可选描述） |
| 文件写入 / 编辑 | 成功的 `write`、`edit`、`str_replace_editor` 调用（优先 `meta.path`，否则参数路径） |
| 补丁 | 成功的 `apply_patch` 调用（`meta.diffs[].path`） |
| 生成媒体 | 成功的 `generate_image` / `generate_video` 结果中以 `saved to:` 报告的路径 |
| 生成目录兜底 | 每个会话工作目录下 `generated-images/`、`generated-videos/` 中的图片和视频（有界递归） |

- 同一绝对路径只出现一次；同一文件被交付和写入时保留交付描述。
- 通过 `bash` 等脚本直接生成但从未 `present`、也不在生成目录中的文件不会出现在资料空间；让模型交付这些文件即可收录。
- 已删除的引用、失败的工具调用、非普通文件和符号链接不会被列出。
- 最多展示最新的 5000 个条目。

## 索引与缓存

- 首次打开：读取全部会话日志，为每个会话缓存产物候选（绝对路径、来源、可选描述）与是否已整理完成（`finalized`）标记。
- 之后每次打开：已完成的旧会话直接复用缓存，不再读取日志；仍在活跃的会话从 DSH 内存中的 Session 读取；新会话或尚未完成的会话才读取一次日志。
- 每次列表请求仍会重新扫描 `generated-images/`、`generated-videos/` 并对所有候选重新 `lstat`，所以新生成的文件、被删除的文件和修改时间变化都会立即反映。
- 会话缓存同时原子保存到 `~/.dsh/material-space/session-cache.json`（遵循 `DSH_HOME`；可在插件行 `config.cacheFile` 指定其他路径，权限 0600），DSH 重启后可直接复用；该文件只包含本机路径、来源和描述，不含文件内容。删除该文件即可重置；读取失败、损坏或版本不符时会自动从空缓存开始，写入失败不影响列表。
- 强制全量重建：`GET /material-space/api/list?rebuild=1`（清空会话缓存并重读全部会话，即可修复日志被外部进程改写的极端情况）。
- 离线基准（同一批 57 个会话）：首次构建约 0.83 秒；热缓存再次构建约 3 毫秒；包含一个活跃会话的内存读取约 4 毫秒；从持久化缓存恢复后首次构建约 13 毫秒。实际耗时取决于会话数量与大小。

## 接口

- `GET /material-space/api/list[?rebuild=1]`：每次做增量刷新并返回 `{ generatedAt, counts, truncated, items }`；条目不含绝对路径。`rebuild=1` 清空会话缓存强制全量重建。
- `GET|HEAD /material-space/api/file?id=<id>`：按索引 id 读取常规文件，支持单段 `Range`；HTML / SVG 等文档附加 CSP `sandbox`，禁止脚本执行。未知 id 返回 404。
- `POST /material-space/api/reveal`：请求体 `{ id }`，同源校验后仅对当前索引内仍存在的常规文件调用 Host 的 `desktopFiles.open({ path, action: 'reveal' })`，让系统文件管理器定位该文件；未知/已删除 id 返回 404，跨源返回 403，桌面不可用返回 501 `DESKTOP_UNAVAILABLE`，打开失败返回 500 `REVEAL_FAILED`。

## 测试

```sh
node --test test/*.test.mjs
node --check index.js && node --check client.js
```

## 目录

```
dsh-material-space/
  package.json        # bundle 清单（dsh.bundle + dsh.client）
  cordis.patch.yml    # 插入 material-space 插件行
  index.js            # Host 插件：HTTP 只读路由
  lib/artifacts.js    # 纯函数：分类、路径解析、事件产物提取
  lib/session-cache.js # 按会话缓存的校验与原子持久化
  lib/service.js      # 增量会话遍历、生成目录扫描、去重统计
  client.js           # Web 客户端：侧边栏入口与资料空间页面
  locale/zh.json      # 中文显示元数据
  locale/en.json      # 英文显示元数据
  icon.svg            # 原创插件图标
  test/               # node:test 单元测试
```
