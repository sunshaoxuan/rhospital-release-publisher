# 游戏显式远端分支发布范围

基线 origin/master 064ee2d45de5193d8f04d787cf4da865cd31fd83，独立 codex/game-pinned-branch。本次现场范围仅限生产前且不启动。按用户澄清，产品同时支持未来独立授权的正式发布，正式路径只用合成夹具验证。src/releasePublisherCore.js 原 2662 行会在分析前拒绝所有其他分支。本批将非主分支来源与显式 before-production 或 production 绑定，禁止互换摘要，逐次写入前复核，保留默认 master、执行资材、生产基线、权限、插件和生产屏障。无游戏决策变更，无独立执行入口。
冻结 server.js、src/releasePublisherCore.js、src/releasePluginCandidate.js、scripts/validate-plugin-candidate.mjs、test/releasePublisherCore.test.js、test/releaseWorktree.test.js、协议和中文手册及本记录。直接消费者为计划与任务、受管隔离树、Source CLI 与回执。显式精确远端头、计划来源摘要、执行漂移、工作树和回执采用正反合成夹具。先查语法、原生选择与传递输入，提交钩子负责 documents、publisher-admin、console、recovery、plugin、plan、source，按策略 30/180/300/420 秒，预计 3 至 6 分钟。失败、未知范围或超时停止定位，记录失效输入并按有效回执复用。只推送专用分支并核实远端。不访问实际游戏仓、应用、现场或生产，不做 PR、合并、升级或全套验证。

首次提交 publisher-plan 175/176，新增 test/releasePublisherCore.test.js 临时目录前缀被 ownedFixtures 拒绝。仅修正前缀，记录变动使 documents 重验，publisher-plan 失效，admin、console、recovery、plugin 的 PASS 可复用，source 尚未执行。最小重跑命令为 git commit 触发原生选择。
