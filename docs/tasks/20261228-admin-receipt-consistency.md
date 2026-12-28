# 后台正式回执一致性
05:37 UTC 起，master a6d00c10be5021f63800d51f1f46e6f9db3f8e96，codex/admin-receipt-consistency。预计实现 5 分钟，原生验证 7 分钟。仅 src/adminRelease.js 与直接调用方 src/releasePublisherCore.js，合成 test/adminRelease.test.js，中文插件标准、手册和本记录。只核后台正式成功镜像与 JAR 关系，基线、镜像返回、写前和登记核对。保留未决、步骤和回滚，不改旧历史。无应用、真实驱动、现场、部署、合并或服务更新。仅推送 PR。
先查调用链、语法、影响注册和隔离，原生提交执行文档及受影响的后台、计划与直接消费者检查，推送复用稳定 PASS。范围不明或门禁失败停止交付并记录，超时只跟踪原进程，不跑全套。

双检一，策略 5c2df6ca9bad155efeb3a26abc4aa97b01c126ed 的 planChanges 登记完整且无重复。文档 30 秒，admin、console、plugin、source 各 180 秒，核心共享触发 recovery 300 秒和 Linux plan 420 秒。原生 Node 单并发，不新增入口。
双检二，latest 到计划与回执登记、execute 到镜像、迁移及部署前、健康后均读取同目标证据。首装沿用占用核对。合成测试使用临时文件与既有离线模拟器，隔离其他目标、演练与失败记录，无外部现场凭据或应用仓依赖。按现有留存窗口比对，不能证明已清理的历史。
