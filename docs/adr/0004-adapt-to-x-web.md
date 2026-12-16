# 只适配新版前端 x-web，X 的依赖集中到适配层，瀑布流改用 X 虚拟列表的 lanes

2026-12 起 X 给账号下发了重写的网页前端（脚本来自 `abs.twimg.com/x-web/`，Tailwind 加 Base UI）。旧版依赖的 `data-testid`、`#react-root` 和帖子 props 里的 `tweet` 基本都没了。xnote 不再兼容旧版前端，旧版用户停在 v0.5.0。

所有对 X 页面结构和内部数据的依赖集中到一个适配层模块，其他模块不直接写 X 的选择器、不直接读 fiber。识别时优先用不随语言和样式变化的标记：`href`、`data-href`、`data-engagement-action`、`data-slot`、`data-icon`、`data-index`、元素 id；中文 `aria-label` 只作最后手段，不用 Tailwind 类名。各功能对应的标记见 `docs/x-web.md`。

帖子数据从 X 的 Relay store 读取（ADR-0001 不变：只读 X 已经加载的数据，不发请求）。媒体实体的形状和旧版 API 相同，`entityMedia` 可以沿用；时间线条目的 `entry_id` 仍是旧的前缀约定，按条目类型过滤的逻辑可以沿用。

瀑布流取代 ADR-0002 的做法（2026-12-16 起这一段由 ADR-0005 取代）：新版时间线是 TanStack Virtual 的虚拟列表，xnote 打开它自带的 `lanes`（多列），并按每条的 lane 给 `<li>` 补上 `left` 和宽度。X 自己的虚拟化、测量和翻页都照常工作，已加载的帖子不再需要一直保持渲染。

## Considered Options

- 同时兼容新旧两版：X 只按账号灰度时有用，但要维护两套选择器，用户要求不做。
- 沿用 ADR-0002，让已加载的帖子一直渲染、用 CSS Grid 重排：新版每个 `<li>` 绝对定位并被回收复用，而 `lanes` 已经能算出瀑布流位置，没必要再对抗 X 的虚拟列表。

## Consequences

- 依赖 X 私有的东西：Relay 环境所在的 Provider、虚拟列表组件的 hook 顺序（Virtualizer 实例）、`lanes` 选项和 `setOptions`。X 改版后找不到时，对应功能退回原生表现，并在设置面板提示。
- X 重新渲染时会用自己的选项调用 `setOptions`，xnote 要在之后补回 `lanes`；列宽变化后要让 Virtualizer 重新测量各条的高度。
- 旧版用到的功能开关（图片宫格 `rweb_media_carousel_enabled`、原生 emoji、年龄验证、NFL）不在新版下发的开关里，这四个设置要另找做法或标注不可用。
