将用于本地调试的贴纸资源放在这个目录。支持两种互补的 mock 模式。

---

## A. 结果页 Mock（不跑切图算法）

把 **已经切好的单张贴纸** 直接塞到 Result 页，用于纯 UI 调试。

推荐命名（优先匹配）：
- `sticker-01.png` ~ `sticker-12.png`

也支持以下命名：
- `sticker-1.png`
- `sticker-01.jpg` / `sticker-01.jpeg` / `sticker-01.webp`
- `mock-01.png`

访问方式：
- `/?mock=result`
- 可选数量参数：`/?mock=result&mockCount=12`

若目录内没有可识别的图片，会自动生成占位贴纸保证 UI 可交互。

---

## B. 切图管线 Mock（走真实 `processStickerSheet`）

放一张 **完整的 AI 输出大图（4×4 贴纸板）**，让页面跳过 API 但真跑 flood-fill + 密度过滤 + 单向合并 + 描边。

默认 fixture：
- `generated-sheet.jpg`

访问方式：
- `/?mock=pipeline`
- 多 fixture：`/?mock=pipeline&sheet=xxx` → 会加载 `xxx.jpg`

用途：调 `services/imageProcessor.ts` 的阈值时零 API 回归，改一次刷一次就能看算法对真实 AI 输出的效果。

---

## 公共说明

- 仅开发环境（`import.meta.env.DEV`）生效。
- 该目录位于 `public/`，文件会被原样打包进 dist —— 放体积较大的 AI 原图前注意产物体积。
