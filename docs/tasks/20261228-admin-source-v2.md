# 独立后台源与单文件制品

06:09 UTC 冻结。codex/admin-receipt-consistency，远端与本地 a43d453bf7d8fdf1c452158d611e1b0845714324，保留前批修复。实现预计 15 分钟，原生验证约 8 分钟。仅发布器、合成临时 Git 和回环。禁止应用仓和环境操作、真实驱动、安装、部署、PR、合并与服务更新。仅推送原分支。
范围 server.js 的源选择、请求与任务锁、隔离工作树建立清理，src/releasePublisherCore.js 计划、分析、执行与共享历史，src/adminRelease.js 的跨版本回执与调用证明，新增 src/adminSourceV2.js 受信源、声明约束与固定驱动协议。直接消费者 src/releaseWorktree.js、src/changeValidationPolicy.js、test/changeValidationPolicy.test.js、test/adminRelease.test.js、test/helpers/adminFixture.js、专用合成测试与文件夹具，中文标准、手册、示例及本记录。无界面改动。沿用现有插件校验器，不运行应用命令。
廉价语法、影响登记和调用隔离双检后仅原生选中 documents、policy、runner、admin、console、recovery、plugin、plan、source，单并发执行，原生推送核验复用 PASS。门禁失败记录依赖和最小重验，超时只跟踪原进程。跨源、历史矛盾、未决、授权漂移或缺证均停止并报告。

双检一，策略 ee570f8f27d29b0ad9c611546231cdef9d780a3a，原生 Node 单并发。文档 30 秒，policy、runner、admin、console、plugin、source 各 180 秒，recovery 300 秒，Linux plan 420 秒。入口存在、拥有输入完整，无重复。新增专用离线测试与驱动仅归 admin。
双检二，server 请求到分析、计划、任务工作树和清理共用独立源，正式共享历史保留未决与跨源拒绝。运维路径不从请求接收。应用插件只作为受限数据交给固定驱动。测试只在临时目录使用本地裸仓库、回环和合成文件回执，游戏源路径不存在。无真实 Docker、应用或外部凭据，实际驱动隔离与 Windows ACL 待核。

06:21 UTC，控制台隔离取消夹具缺少 independentRequest 导致等待清理超时，旧清理路径契约也失败。仅修 server.js 将 v2 分支限定显式协议，保留默认任务依赖与清理。git commit 原生重验受影响 admin、console、plan 及任务记录文档；policy、runner 复用 PASS，recovery、plugin、source 继续首次检查。

06:23 UTC，隔离站点测试在任务终态但工作树清理未结束时关闭临时服务，下一次模拟升级命中 PUBLISHER_OPERATION_LOCKED。仅修 test/adminSourceV2.test.js 等待 jobs/active 空闲并核对清理，不重发执行。git commit 仅重验 admin 和记录文档，policy、runner 复用，后续待验组继续。
