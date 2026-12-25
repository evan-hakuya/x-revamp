# 待办

## 改名（xnote → X-Revamp）遗留

- 几个版本后删掉旧设置的迁移：`settings.ts` 的 `OLD_KEY` 和 `hideXnoteNav`，以及 `settings.test.ts` 里对应的测试。同时可以清掉浏览器里的旧数据：localStorage 的 `xnote:settings`、`xnote:debuglog`，IndexedDB 的 `xnote`。

## 新版前端适配（ADR-0004）遗留

- 浏览历史：刷新后 X 的「显示 N 推文」提示条。新版把待显示的新帖子放在 Relay 时间线记录的 `held_entries`，由 X 自己的 `revealHeldEntries` 放出来，什么时候请求还没弄清；所以副本显示后不会主动出现提示条（2026-12-25 实测：刷新、回到顶部后等 65 秒没有出现）。点开提示条也不会把新帖子记进副本：`react.ts` 的 `isNewPostsControl` 仍是旧标记。
- 删掉的开关：「表情还原为 Twemoji」「绕过年龄验证」「禁用 NFL 功能」。旧版靠改 X 的功能开关（`responsive_web_native_emojis_enabled` 等），新版下发的开关里没有它们。Twemoji 要恢复只能自己把表情换成 `abs.twimg.com/emoji` 的图片。
- 浏览量：2026-12-16 起 X 的帖子卡片不再显示浏览量（单列和瀑布流都没有，2026-12-25 复查仍然没有）。还有两处显示：详情页主帖时间后面的「N 浏览」链接，和图片 / 视频查看器底部的互动栏。「隐藏浏览量」开关（`hideViews`）和「分享为图片」的浏览量选项（`shareViews`）先从界面上拿掉了，设置值和规则还在，自检的 VIEWS 检查先跳过。`hideViews` 的规则按写法仍管查看器底部那一处，开关要不要只为它放回来，还没决定。X 如果给卡片加回来，把它们放回 `panel.ts` 的 `subActions` 和 `share-image.ts`，VIEWS 检查改回找不到就失败；如果确认不会加回来：删掉开关、`masonry.ts` 里窄卡片隐藏浏览量数字的规则，以及「分享为图片」的浏览量选项，自检的 VIEWS 检查也要改。

Control Panel for Twitter 里在所有者的配置中生效、但是 X-Revamp 决定暂时不做的设置项。
括号里是它们在那个扩展里的配置名。想要其中某一项时，单独拿出来做。

## 与 ADR-0001 冲突，不做

- 悬浮卡片里显示账号所在地（`addUserHoverCardAccountLocation`）：那个扩展为此自己调用 X 的内部接口 `AboutAccountQuery`。

## 有账号风险，不做

- 「关注」时间线按最新排序（`sortFollowing`）：做法是改写 X 发出的请求参数。
- 快速屏蔽，跳过确认对话框（`fastBlock`）：替用户自动点击「屏蔽」的确认按钮。

## 每项都是一小块独立功能，想念时再做

- 恢复帖子来源标签（`restoreTweetSource`）。
- 恢复帖子下的其他互动链接（`restoreOtherInteractionLinks`）。「引用」链接（`restoreQuoteTweetsLink`）不用做了：X 的详情页自己有「查看引用」。
- 菜单里的「添加屏蔽词」（`addAddMutedWordMenuItem`）。
- 对特定帖子隐藏引用（`mutableQuoteTweets`）。按账号隐藏已经有了（`mutedQuotes`）。

## 出现的页面少，逐页适配的成本高

- 隐藏关注者列表里的「认证」标签页（`hideVerifiedNotificationsTab`）。
- 隐藏订阅相关的入口（`hideSubscriptions`）。
- 隐藏「编辑图片」的其余部分（`hideEditImage`）：个人资料设置页里的入口。图片上、菜单里、媒体查看器里的入口已由「隐藏 Grok 图片工具」（`hideGrokImagine`）隐藏。
- 隐藏搜索页的推荐内容（`hideSuggestedContentSearch`）。
- 查看引用时隐藏被引用的帖子（`tweakQuoteTweetsPage`）。
- Premium 推销里必须用脚本标记的部分（`hideTwitterBlueUpsells` 的其余规则）。
- 「经典推特风格」的其余部分：其余页面上的「帖子」字样。

## 从未评估

那个扩展 4.25.1 有、X-Revamp 没有、上面各节也没有记录的设置项。
它们在所有者的配置里是开还是关，没有确认过。想要其中某一项时，先在真实页面上确认它在当前的 X 上还有效。

### 时间线行为

- 默认打开「关注」时间线（`alwaysUseLatestTweets`）。
- 隐藏「为你推荐」时间线（`hideForYouTimeline`）。
- 停用主页时间线并重定向（`disableHomeTimeline`）。
- 转推放到单独的标签页（`retweets` 的「分开」模式）。X-Revamp 只有「隐藏转推」。
- 引用推文整条隐藏或分开（`quoteTweets`）。X-Revamp 的 `hideQuotes` 只隐藏帖子里被引用的那一块。
- 给列表、个人主页的转推单独设置（`listRetweets`、`hideProfileRetweets`）。X-Revamp 的「隐藏转帖」对所有时间线一起生效。
- 隐藏 Grok 分享的推文（`hideGrokTweets`）。
- 隐藏「该作者的更多内容」（`hideMoreFromThisAuthor`）。
- 隐藏「查看新推文」提示（`hideSeeNewTweets`）。
- 隐藏 Premium 用户的回复（`hideTwitterBlueReplies`）。
- 搜索默认用「最新」（`defaultToLatestSearch`）。

### 导航栏和页面元素

- 隐藏发推按钮（`hideComposeTweet`）。
- 隐藏账号切换器（`hideAccountSwitcher`）。
- 隐藏主页发推框（`hideTimelineTweetBox`）。
- 隐藏「管理时间线」按钮（`hideManageTimelines`）。
- 隐藏回复排序菜单（`hideSortRepliesMenu`）。
- 导航栏密度（`navDensity`）。
- 侧栏的直播、今日新闻单独一个开关（`hideLiveBroadcasts`、`hideTodaysNews`）。X-Revamp 没有单独认出它们，归在「隐藏其他内容」（`hideSideOther`）里；其余各块都有自己的开关。

### 推文和按钮

- 隐藏全部互动计数（`hideMetrics`）。
- 减少互动模式，隐藏整排操作按钮（`reducedInteractionMode`）。
- 取消敏感内容模糊（`unblurSensitiveContent`）。
- 推文详情里显示账号所在地（`addFocusedTweetAccountLocation`）：和悬浮卡片那一项一样要自己请求接口，与 ADR-0001 冲突。
- 停用推文里的粗体和斜体（`disableTweetTextFormatting`）。

### 通知

- 隐藏通知角标（`hideNotifications`）。
- 隐藏点赞通知、隐藏转推通知（`hideNotificationLikes`、`hideNotificationRetweets`）。

### 外观

- 不使用 Chirp 字体（`dontUseChirpFont`）。
- 恢复旧版个人主页标签（`revertProfileTabs`）。
- 自定义 CSS（`customCss`）。
- 发推按钮和关注按钮跟随账号的主题色：X-Revamp 的「经典推特风格」固定用经典蓝。

### 不需要做

- 恢复外部链接下的标题（`restoreLinkHeadlines`）：X 的链接卡片现在自己带标题（2026-12-25 看到的一张）。
- 只在手机版生效的 3 项（`hideLiveBroadcastBar`、`hideMessagesBottomNavItem`、`preventNextVideoAutoplay`）：X-Revamp 只做桌面端。

## 在所有者的配置里本来就不生效，不需要做

- 回复的默认排序（`sortReplies`）：值是「相关」，这就是 X 的默认行为。
- Premium 回复的 4 个显示设置和粉丝数阈值（`showPremiumReply*`、`showBlueReplyFollowersCountAmount`）：上级开关 `hideTwitterBlueReplies` 是关的。
- 主页时间线重定向（`disabledHomeTimelineRedirect`）：上级开关 `disableHomeTimeline` 是关的。
- 7 个隐藏计数的设置项（`hide*Metrics`）：上级开关 `hideMetrics` 是关的。
- 媒体和卡片占满帖子宽度（`fullWidthMedia`）：只在 `fullWidthContent` 开启时起作用。
- 在帖子详情页显示书签按钮（`showBookmarkButtonUnderFocusedTweets`）：只在 `hideBookmarkButton` 开启时起作用。
- 深色模式主题（`darkModeTheme`）：那个扩展用它判断主题，不是一个可见的功能。
