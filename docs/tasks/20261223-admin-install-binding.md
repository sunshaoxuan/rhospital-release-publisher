# 后台正式首装绑定离线候选

13:58:45 UTC 起，基线 master 70306b8081ae66bef34ded8d0aaecdd2169a2255，codex/admin-install-binding。实现 10 分钟、验证 6 分钟。仅代码、中文文档、合成 Git、PowerShell、回环和文件驱动。原生提交推送，止于草稿 PR。无真实绑定、授权、权限变更、现场探测、安装、迁移、切流或服务更新。审批拒绝即报告，超时跟踪原进程。
冻结 scripts/run-release-console.ps1 的独立双字段保护、server.js 的本机直连与独立请求证明、src/adminRelease.js 的受管文件固定和作用域、直接消费者 test/releasePublisherCore.test.js、test/adminRelease.test.js、test/helpers/adminFixture.js、test/fixtures/admin/driver.cjs。保留既有受管锁、执行顺序、历史、回滚与健康门禁，不改游戏和其他目标。
补充冻结。仅受管独立首装授权显式选择 topology.scope 为 admin-install/v2。保留 v1 八项，另验 v2 私网认证、无新增端口及主机网络和访问控制前后证据。同步中文标准、手册及 docs/design/admin-first-install.example.json。待用户裁决，不启用不合并。
先检查语法、注册、依赖、命令与时限，再查调用和证据隔离。原生影响选择 documents、admin、console、plugin、plan、source，推送复用同输入 PASS。失败先记录输入和重验范围，禁止无关全套。

交付边界更新。PM 转达仅允许本批审批和原生检查通过后合并，仍保持只读、默认禁用。Windows 更新由 PM 执行。14:01:10 UTC 再取远端 master 仍为 70306b8，AGENTS.md 无差异。不使用旧云端 CLI。若审批拒绝即停。

14:07 UTC 恢复核对，远端基线不变，没有运行中的检查或本候选通过回执。新增冻结独立授权 expiresAt 严格 UTC 到期保护，缺失、格式错误、过期和运行中失效均须关闭新安装入口。原范围内补实现与离线反例，预计增加 3 分钟，验证仍跟踪原生进程。

双检一，策略 5c2df6ca9bad155efeb3a26abc4aa97b01c126ed 无缺漏或重复。documents 30 秒，admin、console、plugin、source 各 180 秒，plan 在 Linux 420 秒，原生 node 单并发入口不变。已核对 PowerShell 7.4.19 和 JDK 21。
双检二，仅临时 Git、文件驱动、回环随机端口和截获启动参数。调用证明与授权路径不进入任务或其他目标。预检和部署各自读取合成事实，历史逐项比对。Windows ACL、真实私网与驱动证据不在离线验证范围。
