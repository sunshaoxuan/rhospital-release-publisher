# 后台独立源受审交接
06:30 UTC 冻结，codex/admin-receipt-consistency 远端和本地 15d4905fa28d72becfa85d991bd65b315cd3fba4。预计实现 15 分钟，原生验证 8 分钟。只在发布器使用合成 Git、签名、隔离采集和回环测试。不访问应用、真实驱动、环境、生产，不建 PR、不合并不部署。仅推送本分支。
范围 src/adminHandover.js、src/adminSourceV2.js、src/adminRelease.js、src/releasePublisherCore.js、server.js，直接消费者 src/changeValidationPolicy.js、test/changeValidationPolicy.test.js、test/adminSourceV2.test.js、test/fixtures/admin 下合成站点与采集器，中文标准、手册、离线 JSON 示例和本记录。保护旧完整历史、独立签名人工审批和处置、运行实证、一次占用、部署前复核、后续同源与镜像冲突。禁止把未决默认为已处置。
双检先核对语法、登记、原生命令和超时，再追踪跨源、持久化、调用和证据隔离。预计 documents、policy、runner、admin、console、recovery、plugin、plan、source，原生提交与候选推送复用 PASS。门禁失败记录最小失效依赖，超时只跟踪原进程。禁止全套与新增业务决策。

双检一，策略 8be2c2cf893bc6eaf70b0f34634af326a72dcd44，文档 30 秒，policy、runner、admin、console、plugin、source 各 180 秒，recovery 300 秒，Linux plan 420 秒。原生 Node 单并发，14 条路径语法与登记已核，入口和输入无遗漏、无重复。
双检二，独立审批、外置签名采集、旧证据和候选身份分别校验。调用从 server 经 plan、prior、latest 至独占归档与原子写，后续同源复核签名边界。仅临时密钥、合成本地仓、文件和回环测试。无现场凭据，不替代签名端、真实采集、Windows ACL 和环境互斥替换验收。
