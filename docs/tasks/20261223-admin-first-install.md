# 受管后台正式首装准备

master 38073124e26455de88ec2886e74c93c54bcdbde3，codex/admin-first-install。12:47:49 UTC 起实现 18 分钟，验证 6 分钟。纳入补充拓扑逐项预检和部署复核。仅离线临时 Git、文件驱动和回环接口。止于原生钩子、推送与草稿 PR。未知输入、跨仓、真实权限、安装、迁移、切流、更新服务立即停。超时先报，跟踪已有进程。
冻结 server.js 的受管预览、锁和任务，src/releasePublisherCore.js 的绑定和历史，src/adminRelease.js 与必要的 src/releasePluginCandidate.js 全量 Source、授权和动作。直接消费者为独立 admin 任务、历史、升级与夹具。test/adminRelease.test.js、test/helpers/adminFixture.js、test/fixtures/admin/driver.cjs 及必要的控制台接口测试和 src/changeValidationPolicy.js 输入登记。同步中文标准、手册与样例。无 UI 和游戏决策变更。
先查语法、依赖、选择、命令与时限，再查调用链、证据隔离和正反例。原生提交执行影响映射的 admin、plugin、source、plan、console、recovery、文档，登记变动才扩至策略和 runner。推送复用同输入真实 PASS，失败仅记录失效项后重验相关检查。禁止全套与绕钩。

受管 HTTP 正反例经 server.js 实际调用 releaseJobStore、releaseOutcomeStatus、releaseConsoleView，补登记这四个输入至 publisher-admin，server.js 变更选中该叶子，test/changeValidationPolicy.test.js 同步精确选择，保留 UI 单独检查。授权样例 docs/design/admin-first-install.example.json 作夹具输入。源码重算已有 candidatePaths，直接消费者 releasePluginCandidate 复核相同单元集。

双检一，暂存映射无缺失。documents 30 秒，policy、runner、admin、console、plugin、source 各 180 秒，recovery 300 秒，plan 在 Linux 420 秒。入口按策略分别为文档静检和 node 逐组单并发 test，组内去重。Node 24.22.3、PowerShell 7.4.19、JDK 21 和原生钩子可用。
双检二，受管子进程只读取临时 Git 与合成历史、独立驱动，走回环 plan、execute、jobs、撤销请求和重启；Source 重新读取提交树及插件，核对叶子完结协议，无历史业务证据依赖。保留全量检查、制品与健康、互斥和升级门禁。拓扑为受信驱动证明，离线不能证明现场事实。
