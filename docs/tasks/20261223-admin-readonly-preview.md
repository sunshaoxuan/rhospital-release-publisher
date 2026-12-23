# 后台首装只读预览

基线 master 1a38b3901746abe689ad07c210e8bfb1643c8a05，分支 codex/admin-readonly-preview。13:18:10 UTC 起实现 15 分钟，验证 6 分钟。仅发布器源码、测试、文档、原生提交和推送、草稿 PR。禁止真实历史、授权、驱动、应用仓库、安装、生产、合并与更新。未知归属和路径拒绝，证据不足先报告，超时只跟踪原进程。
冻结 server.js 受管接口、src/adminRelease.js 模式校验与独立预览材料、src/releasePublisherCore.js 历史和计划及其直接消费者 test/adminRelease.test.js 和 test/helpers/adminFixture.js。复用已登记的 docs/design/admin-first-install.example.json 增加只读报文，同步中文标准和手册。无 UI、安装脚本和游戏决策修改。
先静查语法、依赖、影响映射、入口和时限。再沿调用链独立核对证据隔离、原生指纹和拒绝路径。仅原生钩子执行文档、admin、console、recovery、plugin、plan、source 受影响检查，推送复用有效回执。失败记录失效输入和最小重验，不扩展全套。

来源核对。7329fbf 为早期历史格式来源，30b8ac7 的 buildHistoryEntry 和 executePlan 保留首 12 条及编译计时，ae6085d 至 ff52cf9 父提交保留 9 或 14 步、可选 validationCommand 和实际提交。安装脚本第 60 至 73 行通过分离工作树和直接符号链接共享历史。没有读取实际历史。验证前按补充证据核对八步多行 Git 状态与检出输出，路径仅作日志文本，差异继续阻断并只读补证。

双检一。候选 9 路径，现有登记无缺失或重复，documents 30 秒，admin、console、plugin、source 各 180 秒，recovery 300 秒，plan 420 秒。node 单并发测试入口和原生完结协议不变。Node 24.22.3、PowerShell 7.4.19、JDK 21 和原生钩子可用。
双检二。server 仅完整 plan 进入只读分支，独立材料绑定后沿用历史、插件准入和评估，不调用 execute、任务登记或现场驱动。隔离回环用例独立核实文件身份、字节、摘要、占用、任务和驱动调用，含真实临时分离工作树与受管链接、82 项合成记录、拒绝路径和跨模式重放。无外部业务历史依赖。策略 5c2df6ca9bad155efeb3a26abc4aa97b01c126ed。实际候选和检查结果记录于草稿 PR。

补充冻结。PM 本机只读发现 7 条中 6 条通过，1 条 14 步记录为旧生成器的 codex 本地分支。仅修改 src/releasePublisherCore.js 中 9 和 14 步历史分支与 git-update 命令绑定，以及 test/adminRelease.test.js 合成正反例。保持 8 步和其他校验。预计实现 3 分钟，原生验证约 6 分钟。拒绝未知分支、命令错配、危险输入，审批拒绝立即止步，不建 PR 不操作现场。
重验登记。核心输入失效影响 admin、console、recovery、plan、source，合成接口用例影响 admin，本记录仅文档静检。git commit 触发原生门禁，推送按上次提交 c24a2a4 至本次修正复用，未变 plugin 及其余有效回执保留，超时仅跟踪原进程。
