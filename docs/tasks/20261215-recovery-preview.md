# 游戏恢复阻断的只读预览

基线 master a303537584b1812ae5542d577df7d7a863e0338f。范围冻结为 public/app.js、public/index.html、public/styles.css、test/releaseConsole.test.js、操作手册与本记录。仅消费现有接口，提交刷新、分析、预览和执行按钮共享失效控制。用户裁决仅授权展示已存在的恢复事实，不授权前端确定基线、判定恢复、执行复核或改变门禁。保留正式提交锁定、论坛和正常预览。

预算按分钟计。接口和依赖核对 5，控制台与测试 20，隔离 Chromium 8，原生提交与推送 5，PR 和核对 10。首检语法、绑定、实际路径选择。documents 30 秒，publisher-console 180 秒，原生 node --experimental-vm-modules --test --test-concurrency=1 test/releaseConsole.test.js test/releaseJobStore.test.js。复查传递调用、正反例、无关功能隔离与回执。测试首次阻断、刷新、选项、只读跳转、真实证据及缺失、旧请求乱序、论坛与正常路径。截图只放工作树外。原生钩子负责候选，不预跑相同单测，后续复用有效证据。范围未知、现场访问、检查失败、资材冲突或超时停止受影响动作，先登记失效依赖再最小重验。无论结果导出二进制补丁和树身份。

双检记录。server.js 的 changes 和 plan 失败使用 message，历史分页项含 dryRun、releaseTarget、stepSummary、completedStepKeys 和 diagnostics，release-status 的 latestHistory 未排除演练，仅在同 ID 和状态时辅助。迁移数量只采信迁移步骤的原始汇总输出。检查登记保持不变，console 叶子不调用验收链，测试直接使用控制台函数和隔离记录，不读取历史截图或其他功能回执。新增文档走静态门禁，未改执行、基线或规则。

隔离 Chromium 156.0.8078.79 通过。运行发布器，API 全部使用夹具。首次变化分析与后续计划各模拟一次 400，控制台仅这两项预期 HTTP 错误，页面异常为零。刷新提交、选项、禁用按钮强制点击、历史定位、游戏与论坛切换、正常提交锁定通过。只读刷新仅 GET history、release-status，无 execute。截图在工作树外 /tmp/recovery-ui/initial.png 与 mobile.png，SHA256 分别为 2b28b3b6224963a4ad80641e6d33fb2cc726629d02aea261cc079ac22d15cf2b、bdd4f6c052d151881ef04880814141c7a303bffd647cf8d7830cb6a19f77beef。策略 blob f055f65305432751a1935b60f6d5ced439ee5d66，候选身份与原生检查结果以交付记录为准。
