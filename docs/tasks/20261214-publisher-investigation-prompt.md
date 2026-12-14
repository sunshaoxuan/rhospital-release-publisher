# 开发调查 Prompt · 游戏发版决策权与发布器提交失败

请调查发布器候选的原生提交失败，回答两个问题。哪些用例在到达目标断言前就被阻断？哪些游戏发布决定仍由发布器自行作出？本轮只交付调查报告，先由用户裁决，再单独安排实施。不要修改代码、断言、门禁、历史或游戏仓库，不要提交、推送、更新服务或发版。

## 约束与证据

游戏发布器只执行游戏 master 指定提交的资材声明的动作、测试、门禁、顺序和结果处理。不得自行推断缺失策略。发现自主逻辑立即逐项上报，由用户决定是否允许。遇到已有强制安全门禁与该原则冲突时，保留现场并明确列出冲突，不得擅自放行或删除保护。发布器自身的开发测试与游戏发布动作分开判断。

- 仓库为 rhospital-release-publisher，分支为 codex/master-release-executor。HEAD 为 6b8295111472c4e40f9f16bf9a93cd6cc26d17f1。失败候选是本机暂存树 ebdf4417e199e795ba637602ff7dafe4c175eae1，策略对象 95f1af6eec4cf3bab98fd2f56d9b89120b8a3bb4。未提交，远端 master 不含此候选。可用 git show <树>:<路径> 只读查看，若对象不可用请报告证据缺口。
- [原任务记录](20261214-master-release-executor.md)保留门禁顺序。原始日志位于本机 %TEMP%/publisher-master-executor-gate.log，SHA-256 为 E2005E69CE83D4B84D7ED67D3FA90E6C6BB0E8B747D6D67CCA26DEF506A92FDC。日志可能被后续运行覆盖。src/changeValidationRunner.js 的 nodeTests 只保留失败输出末尾 24000 字符。以下是可见的全部 17 条，失败总数未知。
- documents、publisher-policy、publisher-runner、publisher-console、publisher-recovery 已通过。控制台曾因旧自主回滚断言和无远端夹具失败，恢复组曾因两个用例缺外部网关配置失败，两组已修复并通过。publisher-plan 报 Incomplete Node check，publisher-source 尚未执行。未发生实际游戏发布。先前 3 个定向用例通过不能代替整组回执。

## 可见失败及首个阻断点

| 组别 | 数量 | 已观察到的直接错误 | 先查什么 |
|---|---:|---|---|
| A | 8 | 正式执行请指定预览中的完整 master 提交 | src/releasePublisherCore.js:201–205 的 createPlan 和 server.js:401–409 的请求处理。区分明确拒绝非法 SHA 的测试和需要先建立有效提交的下游测试。 |
| B | 8 | Git 无法识别 origin 仓库 | src/releasePublisherCore.js:2255–2270 的 remoteMaster。逐案核对临时仓库初始化、origin 和 refs/heads/master。第 9、10 条为预期错误与实际 Git 错误不匹配。 |
| C | 1 | 无法确认游戏远端 master | 复核第 8 条的 Git 替身是否响应 ls-remote，返回完整 SHA 和 refs/heads/master。与远端不存在分别记录。 |

行号对应受检树的 test/releasePublisherCore.test.js。用例名描述预期覆盖的场景，当前日志未证明这些场景中的生产动作实际失败。

| 编号 | 组别 | 行号 | 原始用例名 |
|---:|---|---:|---|
| 1 | A | 2789 | B gate failure prevents A Compose changes and leaves acceptance pending |
| 2 | A | 2808 | ambiguous B acceptance requires recovery and never invokes A rollback |
| 3 | A | 2827 | cutover helper refusal or lost submission receipt never rolls back an untouched A service |
| 4 | A | 2845 | test mode blocks operating-system publication commands when no runner is injected |
| 5 | A | 2865 | execute can be cancelled before running commands |
| 6 | B | 2979 | release history supports pagination and deletion |
| 7 | B | 3019 | detects deployable target changes and blocks unchanged or rollback releases |
| 8 | C | 3080 | reconciles only the archived healthy game release and retains later successful baselines |
| 9 | B | 3116 | allows a dry-run pre-push plan for a proposed fast-forward commit |
| 10 | B | 3190 | blocks diverged game plans before resolving migration blobs missing from the target |
| 11 | B | 3232 | uses an observing committed game target as the next production baseline |
| 12 | B | 3283 | does not trust a recovery-required game target without explicit hold evidence |
| 13 | A | 3447 | build engine preflight runs in the build environment and failure blocks build and production |
| 14 | A | 3481 | resource admission precedes expensive work and preserves final cutover safety guards |
| 15 | A | 3497 | proven pre-submit failure compensates config without service rollback or SQL; unknown fails closed |
| 16 | B | 3892 | Steam release pairs ticket tests and runtime DNS validation with a guarded update |
| 17 | B | 3939 | guild B schedules observed A and archive prerequisites before the offline migration boundary |

## 需要向用户报告的决策点

以下均为候选代码的静态线索。请沿调用链核实，不要把函数定义当成已执行的动作，也不要把本地硬编码默认视为用户批准。

| 编号 | 位置 | 观察与待裁决问题 |
|---|---|---|
| D1 | server.js:401–409，src/releasePublisherCore.js:201–209、1724、2255–2270 | 锁定游戏 master 是用户要求。要求调用方手动传入完整 SHA、实时查询远端和首次写入前复核属于具体实现。哪些是身份核验，哪些额外限制应由资材明确声明？ |
| D2 | src/gameExecution.js:108–123，src/releasePublisherCore.js:2308、2829–2882 | 清单提供成功状态和证据字段，发布器自行查找最近记录、阻断待恢复记录、判断差异方向与是否可发布。历史选择规则和准入决定应由哪份资材提供？ |
| D3 | src/releasePublisherCore.js:47–84、264–280、2765–2788 | 发布器内置必选检查和已知检查，按迁移、JPA、文件路径判断切换策略和数据库影响。哪些规则缺少游戏资材授权，哪些与仓库固定安全门禁重叠？ |
| D4 | src/releasePublisherCore.js:280–305、978–1016，src/gameExecution.js:67–100 | 发布器先构造步骤，再强制清单覆盖这些步骤并校验固定顺序及写入边界。分别说明哪些动作由清单直接点名，哪些是发布器额外要求。 |
| D5 | src/gameExecution.js:20–49，src/releasePublisherCore.js:1808–1815 | 清单声明结果，但解析器只接受特定状态和停止策略，执行端根据写入与取消状态选择结果。区分协议能力限制和自主失败决策，查明谁决定重试、补偿和回滚。 |
| D6 | src/releasePublisherCore.js:1136、3716、3760 | 仍有致命故障判断、自动回滚判断和回滚命令构造函数。核实可达入口及调用条件。当前没有本批实际自动回滚的证据。 |

## 调查方法与交付格式

1. 逐条追踪测试输入、调用入口、首个失败点、未到达的断言。区分夹具缺失、协议变化、真实实现缺陷和证据不足。分别保留对未合并候选、分叉、待恢复基线及提交前补偿的旧预期，列出与新要求的冲突，不能直接改成通过。
2. 对照 [执行清单示例](../design/game-execution.example.json)、[插件标准](../design/release-plugin-producer-v1.md)及 [操作手册](../release-plugin-handbook.md)，逐项追踪资材字段到解析、计划绑定、实际执行和历史写入。示例不代表游戏 master 已接入。若需跨仓证据，列出缺失文件及用途后停止相关调查。
3. 先交付用户裁决表。每行包括编号、代码位置、触发输入、资材字段或缺口、发布器实际决定、是否可达、影响、可选处理及风险、需要用户决定的问题。不得替用户批准任何例外。
4. 再交付 17 条用例对照表及最小复现建议。给出隔离 Git 夹具要求、需要保留的拒绝与成功路径、受影响检查、可复用回执和停止条件。禁止重跑相同输入、全量套件或生产操作。缺少完整日志时标明未知范围，不推算总失败数。
