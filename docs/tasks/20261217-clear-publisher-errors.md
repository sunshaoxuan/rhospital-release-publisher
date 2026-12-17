# 发布失败说明与旧历史只读补充

基线 699da0895ae0886bd412ce665c65ac59511ecec5，分支 codex/clear-publisher-errors。实现预算 12 分钟，验证预算 5 分钟。超时报告进度并只跟踪已有进程。遇到越界、实际依赖缺失或检查失败时停止相关动作，先登记再做最小修复，复用未失效的 PASS。本次只合并，Windows 正式更新由 PM 负责。

冻结范围为 src/releaseDiagnostics.js 的首次失败事实、src/releaseOutcomeStatus.js 的游戏历史摘要、server.js 的历史分页 GET、public/app.js 与 public/release-status.js 的显示、直接单测及 src/changeValidationPolicy.js 中诊断依赖登记、本文和 docs/RELEASE_DIAGNOSTICS.md、docs/evidence/20261217-errors/。已有 diagnostics 必须兼容，历史文件不写入。保留执行状态、回滚、预检、重试、日志和语义证据边界。禁止应用或生产操作。

廉价前检核对语法、影响映射、命令和输入。原生钩子按策略选择文档、策略与执行器、控制台、历史状态与诊断、计划。server 和诊断原有计划映射保留。正反例覆盖本机管道、远端、权限、无关日志、未知及敏感文本、回滚和语义隔离。运行回环控制台，以隔离历史、模拟状态采样及 Chromium 记录截图与控制台。禁止预跑相同测试或全套。推送复用有效回执并核对远端和合并树。

双检一。语法、差异、入口与输入存在性前检通过。documents 30 秒，publisher-policy、publisher-runner、publisher-console、publisher-diagnostics、publisher-outcome 各 180 秒，publisher-plan 在 Linux 上限 420 秒。Node 叶子由原生 runner 以 node --experimental-vm-modules --test --test-concurrency=1 和对应注册文件运行。沿用已核验的临时 PowerShell 7.4.19。
双检二。控制台执行结果与历史 GET 分别读取实时诊断和返回副本，状态卡只消费限定的提示，原始历史仍供恢复使用。独立诊断叶子只读取模块与本文件测试，模拟模型请求，不依赖其他历史证据、网关、应用或生产。直接检查模型字段不变、旧记录只读、无关失败隔离与恢复提示。状态卡现直接依赖诊断模块，已登记。浏览器仅使用空目标配置和临时历史，其余外部调用均隔离。

Chromium 156 隔离验收通过。运行中的发布器使用临时历史、空 Docker 目标配置及模拟任务轮询。真实 GET /api/history 和 /api/release-status 读取已含旧 diagnostics 的夹具。执行结果、概览、历史和 390 像素宽首屏均无需展开可见原因、步骤和下一步。界面未出现敏感哨兵、管道路径、原命令或展开的模型分数，执行和历史仍显示回滚依据。历史 SHA256 前后一致，页面异常、控制台错误、复核请求和执行请求均为零。见 docs/evidence/20261217-errors/ 下的 browser.json 及四张截图。未操作真实引擎或正式环境。

首轮诊断叶子旧历史测试误将原始 FAILED 模板和刻意设为 ROLLED_BACK 的记录比较。仅修正 test/releaseDiagnostics.test.js 使其比较同一已回滚记录读取前后的模型输入。git commit 最小重验文档和 publisher-diagnostics，继续未执行的 outcome、plan，复用 policy、runner、console 及浏览器 PASS。产品代码不变。

## 20261217 重复管道日志验收修复

失效输入为现场先输出裸管道错误、随后探针重复同一错误、最后 ERROR 汇总的顺序，旧 DOCKER_ENDPOINT 也会遮盖补充证据。基线 89ebc4b37d18c88a9db99d53314f319b72f118bf。本轮约 5 分钟，仅更改 src/releaseDiagnostics.js、test/releaseDiagnostics.test.js 和本记录。git commit 按已有策略最小重验文档、诊断、历史状态、控制台与计划，推送复用有效回执。界面和执行链未变，复用原浏览器截图与控制台记录。若门禁失败或超时则报告并定位，不扩展到生产、发版或全套。

双检。确认原生 documents 30 秒，console、diagnostics、outcome 各 180 秒，plan 420 秒，入口和输入均存在。复核首次失败选择、相同消息匹配、权限和远端隔离、已存通用提示只读补充。用临时历史经真实回环 GET 核对两种旧记录，禁止执行、模型请求和生产采样。模型词表、回滚依据和 UI 均不改。

回环 GET /api/history 实测通过。按反馈顺序构造无提示与已存 DOCKER_ENDPOINT 两条隔离记录，均返回 DESKTOP_LINUX 和 docker info 指引，保留 BEFORE_DEPLOY，诊断未带命令路径和管道地址，原历史逐字节未变。
