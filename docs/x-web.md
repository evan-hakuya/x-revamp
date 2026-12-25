# X 新版前端（x-web）的标记

2026-12-10 在 Edge、简体中文界面实测。X 改版时先更新这里和适配层。决定见 ADR-0004。

## 页面

| 用途 | 标记 |
|---|---|
| 识别新版 | `html[data-app-version]`、`html[data-theme="light|dark|dim"]`；脚本 `abs.twimg.com/x-web/…` |
| `<html>` 的 class | X 的应用启动时会整体重写，冲掉 X-Revamp 加的类；`page.ts` 的 `keepRootClasses` 补回 |
| 页面宽度 | `body > div` 是居中的盒子（`max-w-[1024px] xl:max-w-[1280px]`），在自己的 class 里定义 `--x-main-column-width:600px`；里面是「导航列 + 内容网格」，内容网格是 `main` 和 `aside`（右侧栏） |
| 时间线宽度 | 列表外层 `max-w-[var(--x-timeline-max-width,600px)]` |
| 横幅 | 个人主页 `main a[href$="/header_photo"] > div`，`aspect-[3/1]`；列表 `/i/lists/<ID>` 没有标记，只有类名 `aspect-3/1` |
| 历史 | `/i/history`（书签）、`/i/history/likes`（喜欢）；列表的帖子在 `/i/lists/<ID>`，`/<用户名>/lists` 是列表的目录 |
| 主栏 | `main` |
| 左侧导航 | `nav` 里的 `a[href]`：`/home` `/explore` `/notifications` `/i/connect_people` `/i/chat` `/i/calls` `/i/grok` `/i/history` `/i/jf/creators/studio` `/compose/articles` `/i/premium_sign_up` `/<用户名>`；「更多」是 `button[aria-haspopup=menu]` |
| 发帖按钮 | `#sidebar-compose-post`（`a[href="/compose/post"]`） |
| 图标 | `svg[data-icon]`，如 `icon-logo-x`、`icon-logo-grok`、`icon-verified-premium`、`icon-home` / `icon-home-fill`（选中） |
| 认证标记 | `[aria-haspopup=dialog]` 内的 `svg`，蓝标是 `icon-verified-*` |
| 右侧栏搜索 | `[data-testid="SearchBox_Search_Input"]`（新版仅存的两个 testid 之一） |
| 右侧栏内容 | `aside` 里搜索框下面并列的 `section` 和页脚 `nav`。`section` 没有标记，按里面的链接识别：Premium 推广 `/i/premium_sign_up`、趋势 `src=trend_click`、搜索筛选 `/search-advanced`；推荐关注、你可能会喜欢、相关用户都含关注按钮 |
| 页头「订阅」 | `header a[href^="/i/premium_sign_up"]` |
| 底部抽屉（Grok、聊天） | `[data-slot="xds-dock"]`、`xds-dock-item` |
| 抽屉里的某一项 | `xds-dock-item` 里 `[data-slot="xds-dock-launcher"]` 的图标：`icon-logo-grok`、`icon-chat` |
| 导航标签文字 | `nav span[data-label]` |
| 关注 / 正在关注 | `button[data-slot="xds-button"][aria-label*="@"]`；「关注」带 `.bg-btn-primary`，「正在关注」带 `aria-haspopup=dialog`（取消要确认） |
| 认证标记（帖子里） | `svg > use[href="#icon-verified-premium-color"]`（雪碧图），金标、灰标是别的 `href` |

## 设计令牌

X 的颜色是 `<html>` 上的 CSS 变量，样式表跨域读不到规则，但能读计算值：`--x-btn-primary`（主按钮，浅色主题 #141414）、`--x-btn-primary-hover/-pressed`、`--x-btn-brand`（#1d9bf0）、`--x-btn-brand-hover/-pressed`、`--x-fg-inverted`、`--x-blue-*`。经典蓝主题把 primary 指向 brand。

## 时间线

| 用途 | 标记 |
|---|---|
| 列表 | `main ul:has(> li[data-index])`，`ul` 的 `height` 是总高度 |
| 条目 | `li[data-index]`，`position:absolute; transform:translateY(…)`，会被回收复用 |
| 条目数据 | `li` fiber 上一层 props 的 `item`：`entry_id`（`tweet-` `promoted-` `who-to-follow-` `conversationthread-` `home-conversation-` `cursor-` `trend-` …）、`content.__typename` |
| 虚拟列表（2026-12-17 起） | 又是 TanStack Virtual（X 改过的版本，有 `lanes`、`laneAssignments`）。实例在 `li` fiber 往上约 5 层组件的 `props.virtualizer`（更早的版本在 hook state 里，`findVirtualizer` 两处都找）。`li` 没有 `data-key`。2026-12-16 那一天是 X 自写的单列组件（`li` 有 `data-key`，`findList`），做法见 ADR-0005；两种 X-Revamp 都支持 |
| 卡片变高时滚动 | X 的 `resizeItem` 在窗口上方的条目变高时把页面下移同样的量（`applyScrollAdjustment`），只有单列时才对。实例上的 `shouldAdjustScrollPositionOnItemSizeChange(item, delta, instance)` 可以改这个判断，X-Revamp 在多列时只认和窗口里第一张卡同列的条目（`movesPlace`） |
| 视频自动播放 | 视频往上 3 层左右的组件从 context 读 `{id, registry, visibilityThreshold}`。`registry` 的状态和选片逻辑都是私有的（`#` 字段、模块内函数）：在「可见比例 ≥ 阈值（25）」的视频里，挑与窗口中心横向加纵向距离最小的；页面在顶部时，挑离顶边最近的。能改的只有公开方法 `updateVisibility(id, percent, rect)`。组件登记的 id 是 `video-` 加它的第一个 hook（useId），登记的元素是第二个 hook（ref）的 `current`（`groupVideo`） |
| 条目类型 | `filters.ts` 按 `entry_id` 给 `li` 标 `data-xrevamp`（会被回收，`data-xrevamp-entry` 变了就重标）。转帖：Relay 里 `Tweet.legacy.retweeted_status_results` 非空，此时帖子链接指向原帖；引用：`quoted_tweet_results`（`TweetResults`）`.result`；`display:none` 的条目高度量为 0，不留空 |
| 卡片里的帖子 | 串推卡片是 `li > div > 帖子, 帖子…`；引用帖嵌在帖子里，外层是只装它的 `div` |
| 探索页 | `main` 里第一条 `[data-top-chrome]` 是搜索框，第二条带 `tablist`，标签是 `a[role=tab][href="/explore/tabs/<for_you、trending、news、sports、entertainment>"]`；内容在 `section`，条目是 `trend-…`、`trends-…`、`frame-…Trending…`、`who-to-follow-…`。2026-12-11 这个账号的新闻、体育、娱乐都是空的 |
| 发帖框工具条 | `[data-truncated-list]`，里面有「生成图片」（Grok 图标） |
| 用词 | 发帖按钮 `#sidebar-compose-post`；输入框的「发帖」是没有标记的 `xds-button`，只在整段文字是那个词时替换。个人主页标题下的「6 帖子」没有标记，按「数字 + 一个词」的叶子 div 识别 |
| 多图 | 轮播：`div`（flex、横向滚动）里每张一个 slide，slide 带内联 `aspect-ratio`，里面是 `a[data-engagement-action=media] > img`；外层是按第一张比例撑高的盒子。宫格开关把这个 `div` 改成 CSS grid |
| 视频 | 没有专门标记，`<video>` 的父级 `div` 就是播放框；时间线里视频不自动播放 |
| 互动栏 | `[role=group]` 里每项是 `div[data-engagement-action]`（书签是 `span`，和分享同在最后一格）；数字是 `span[dir]`。「转帖」是菜单触发器 `xds-menu-trigger` |
| ··· 菜单项 | `div[role=menuitem]`：图标框 `span > svg[data-icon]` + 文字 `div`；没有链接，按图标识别，如「查看帖子活动」是 `icon-feather-scatter-plot` |
| 弹窗 | X 的样式把所有元素的 `margin` 清零，`<dialog>` 要自己写 `margin: auto` 才居中 |
| 右下角浮层 | `[data-slot=xds-dock] > [data-slot=xds-dock-window]`，里面是 `xds-dock-launcher`（Grok、聊天） |
| 导航栏宽窄 | 导航的 sticky 外框设 `--x-sidebar-expanded`（0 窄 / 1 宽），宽度、文字、发帖按钮都跟着它 |
| 搜索下拉 | 搜索框是 Base UI combobox；最近搜索和建议在挂到 `body` 末尾的 `[data-slot=xds-combobox-content]` |
| 时间线请求 | `fetch` POST `/graphql/<id>/HomeTimeline`（为你推荐、置顶列表，列表带 `tag`）和 `HomeLatestTimelineQuery`（正在关注）；回答字段是下划线风格（`entry_id`、`cursor_type`、指令的 `__typename`）。`requestContext` 只有 `launch` 和 `ptr` |

## 帖子

| 用途 | 标记 |
|---|---|
| 帖子 | `[role=link][data-href="/<用户名>/status/<ID>"]`；引用帖是嵌套的同样结构 |
| 帖子正文 | 帖子里不在链接中的 `div[dir=auto]`（用户名也是 `dir=auto`，但在指向主页的 `a` 里） |
| 帖子页的主帖 | `main [tabindex="-1"][data-navigation-stop] > article`；页头 `main [data-top-chrome]`（sticky） |
| 文章 | `[data-article-part="cover|title|byline|body"]`，在同一个父元素里；时间线的文章卡片是指向帖子本身的整块 `a` |
| 文章专注页 | `/<用户名>/article/<ID>`，左上角关闭就是后退 |
| 互动按钮 | `[data-engagement-action="reply|retweet|like|bookmark|share|media"]`；浏览量是 `a[href$="/analytics"]` |
| ··· 菜单 | 触发器 `[data-slot="xds-menu-trigger"][aria-haspopup=menu]`；菜单 `[role=menu][data-slot="xds-menu-content"]`，`aria-labelledby` 指向触发器；菜单项 `[role=menuitem][data-slot="xds-menu-item"]`，图标 `svg[data-icon]` |
| Grok「解释这个帖子」 | 帖子里的 `svg[data-icon="icon-logo-grok"]` 按钮 |
| 媒体链接 | `a[href*="/photo/"][data-engagement-action="media"]`，`a` 里是 `img` |
| 帖子组件数据 | 帖子 fiber 向上第 3 层 props 的 `tweetResults`：只有 `rest_id`、`permalink` 和 Relay fragment，正文要去 Relay store 读 |

## Relay store

- 环境：从 `document` 的 `__reactContainer` 往下遍历 fiber，第一个 `memoizedProps.environment` 带 `getStore()` 的（实测第 11 个 fiber）。`environment.getStore().getSource().get(id)` 读记录，`__ref` / `__refs` 是引用。
- `Tweet`：`rest_id`、`core → user_results → User → core(UserCore.screen_name, name)`、`legacy → LegacyTweet`、`quoted_tweet_results`、`note_tweet`、`article`。
- `LegacyTweet`：`entities → EntitySet.media → ApiMediaEntity[]`、`retweeted_status_results`、`conversation_id_str`、`lang`。正文在 `TBirdData.full_text`，长帖在 `NoteTweet.text`。
- `ApiMediaEntity`：`type`（photo / video / animated_gif）、`media_url_https`、`ext_alt_text`、`original_info`、`video_info.variants[]{content_type, bitrate, url}`，和旧版 API 形状相同。
- 样本：`src/x-web.fixture.json`（引用帖带视频、纯文字、多图；正文、用户名、头像和媒体 ID 已替换）。

## 浮层与页面

| 页面 | 结构 |
|---|---|
| 图片 / 视频查看器 `/status/<ID>/photo/<n>` | `[role=dialog][data-slot="xds-modal-surface"]`，外层 `[data-slot="xds-modal-viewport"]`；识别靠底部强制深色的互动栏 `[data-theme=dark] [data-engagement-action]`。媒体区是读屏用的 `span[aria-live=polite]` 的祖父；多图时幻灯片是 `[role=list] > [role=listitem]`，单张没有这层，当前一张不带 `aria-hidden`。媒体用容器查询定尺寸，改弹层大小会自动跟随；触控板横滑原生支持。点弹层外面由 X 自己关闭（Base UI） |
| 文字帖 | 跳到整页 `/<用户名>/status/<ID>`，没有浮层，和旧版一样 |
| X 的其他弹窗（从列表中添加/移除 `/i/lists/add_member`、设置 `/settings` …） | 地址栏是弹窗自己的地址，底下的页面没换，真正的路径在 `history.state.__tempLocation.pathname`。判断当前页面用 `route.ts` 的 `pagePath()`，不要直接用 `location.pathname` |

## 路由

X 用 TanStack Router。实例在 React 根附近某个组件的 `props.router`（`navigate`、`history.push`）。查看器是路由遮罩：真实地址是 `当前页?@modal=/…/photo/1`，地址栏显示 `/…/photo/1`，原地址在 `history.state.__tempLocation`。打开查看器要 `navigate({to: 当前页, search: {'@modal': 路径}, mask: {to: 路径}, resetScroll: false})`，否则底下变成帖子页或滚回顶部。

回到时间线时 X 新建一个 `Virtualizer`，带一列和它存下的尺寸；X-Revamp 用 `interceptOptions` 从构造起就给它 lanes（`restoredLanes`），再把离开时各卡的列和高度还给它（`seedPlacement`）。

`laneAssignments` 按序号存列，不按 key。X 在列表中间插入或取走一条时，后面每张卡都会拿到相邻卡的列；X-Revamp 在 X 传入新选项前按 key 重排（`lanesFollowCards`）。

推荐流的下一页常带着列表里已有的帖子。X 会把它从原位挪到末尾，再按窗口里第一张卡补一次滚动；多列时补不齐，页面会跳几百到几千像素。X-Revamp 在 X 读到回答前去掉这些帖子（`resume.ts` 的 `dropKnown`）。整页都重复时，条数不变，X 不会再要下一页，所以隔 2 秒后由用户的下一次滚轮调用 X 列表自己的 `onNearEnd`。

## 视频字幕

字幕只在 HLS 清单里（`#EXT-X-MEDIA:TYPE=SUBTITLES`），MP4 没有。X 随播放进度往 `textTracks` 里增删 cues，所以不能从播放中的视频抄全。控制栏的 `[role=slider]` 只在控制栏显示时存在。

沉浸式翻译（1.36.5）认两种播放框：`[data-testid="videoComponent"]`（旧版 X）和 `div.relative.isolate:has(> video)`（新版卡片）。查看器的播放框是 `absolute`，没有 `relative`，它认不出；`src/captions.ts` 补上这个类。不要给 X 的播放框加 `data-testid`：它的翻译按钮会因此消失。

## 功能开关

`window.__INITIAL_DATA__.featureSwitchPayload.features` 只有二十几个开关，没有旧版的 `rweb_media_carousel_enabled`、`responsive_web_native_emojis_enabled`、`rweb_age_assurance_flow_enabled`、`responsive_web_nfl_enabled`。

## 还没测的

文章帖和专注页、个人主页和搜索页的列表、转帖和推广条目的样子、深色主题、繁体和英文界面、图片查看器里的多图切换。
