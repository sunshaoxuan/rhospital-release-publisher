# 游戏发布器只执行 master 资材（2026-12-14）

用户指定先改发布器，延续本机例外。基线 6b8295111472c4e40f9f16bf9a93cd6cc26d17f1，接续失败树 ebdf4417e199e795ba637602ff7dafe4c175eae1。现有草稿和证据保留。范围仅发布器，绝不执行应用操作。

## 冻结范围

- server.js、src/gameExecution.js、src/releasePublisherCore.js、src/gameFormalProductionTransition.js 和 src/gameRetryBaseline.js。直接消费者为预览、执行、提交身份、部署命令、历史和中断恢复。游戏 master 指定生产基线、准入、模式、步骤、证据和停止结果。去除基线回退、历史特判、备用执行路径与自主回滚。保留固定安全约束，只能拒绝冲突，不得代填业务决策。
- 上轮关联的 src/changeValidationPolicy.js、src/publisherGateInputs.json、test/helpers/applicationPolicyFixture.js、test/releasePublisherCore.test.js、test/releaseConsole.test.js、test/gameSupplementalVerification.test.js，计划组与源码组的直接消费者 test/applicationReleasePolicy.test.js 和 test/fullGateScope.test.js。只迁移直接受影响的隔离契约，保留正反例和论坛隔离。更新标准、手册、示例及任务记录。
- 上轮 17 条可见失败详见[调查](20261214-publisher-investigation-prompt.md)。本轮输入变化为明确授权的资材驱动协议及测试夹具，原计划、控制台、恢复与源码组消费这些输入，策略与运行器未变则复用。先核对源码、语法、绑定与策略约 1 分钟，再执行 node --test --test-name-pattern="master executor" test/releasePublisherCore.test.js（预计 45 秒）。原生 git commit 负责所有适用组，不预跑组。每组沿用原生超时。超时、未知影响、涉及游戏仓库或实际生产数据立即停止。通过后按项目流程交付发布器。
开发验证通过。JS 语法、清单示例和策略入口核对通过，master executor 两项 2/2 PASS（24.38 秒）。隔离 Git 和模拟写入，核对未声明步骤隔离、模式与证据拒绝、基线冲突、实际计划与历史动作一致。原生提交阶段按上文范围执行，四个代码组 180/300/420/180 秒上限，预计总计 8–16 分钟。
候选树 7776402dcd28784fd3628686882d3daf1626f505 原生计划组 149/151。仅 test/releasePublisherCore.test.js 的构建预检 Git 捕获模拟及公会两种拒绝协议失效。预检模拟返回计划锁定 SHA，切换声明缺失与检查缺失分开断言。最小重跑 git commit，由原生门禁复用 policy、runner、console、recovery，更新文档，重跑 plan 后首次执行 source，预计 6–10 分钟。另一个 WIP 提交进程已结束，HEAD 和暂存树均未变化。
候选 ee1b2f18d2ffd70617ff4e640e15f7c753b396bb 计划组通过。源码组 6/7，真实 CLI 拒绝未映射的 game-execution.json。仅更新 test/fullGateScope.test.js 的游戏插件夹具覆盖和单元输入、示例说明。git commit 原生门禁复用 policy、runner、console、recovery、plan，静态检查文档，最小重跑 source，预计 1 分钟，上限 180 秒。
