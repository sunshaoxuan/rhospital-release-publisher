# 游戏 master 执行器本地接管（2026-12-14）

用户授权本地续做，原会话已停写。基线 6b8295111472c4e40f9f16bf9a93cd6cc26d17f1，分支 codex/master-release-executor。保留既有 AGENTS 和手册云端规则草稿，禁止跨仓、部署和真实生产执行。

冻结范围为 server.js、src/{releasePublisherCore,gameExecution,gameRetryBaseline,changeValidationPolicy}.js、src/publisherGateInputs.json、test/releasePublisherCore.test.js、插件标准、手册和示例。直接消费者为分析、预览、执行、历史、备份与论坛分流。游戏只读取 origin/master 完整提交声明，保留身份、构建、迁移、备份、切换与现场验收约束。历史恢复未决不允许猜测或自动重试。

先做语法、配置、策略绑定与调用链核对，约 30 秒。开发检查为 node --test --test-name-pattern="master executor|enforces the same release impact assessment gate for forum" test/releasePublisherCore.test.js，隔离 Git 和模拟命令，预算 90 秒。检查正反例、漂移、证据、写入失败和论坛隔离。提交门禁的策略、运行器、计划、源码、控制台和恢复检查不预跑。失败只修直接阻塞项，未知影响、超时或涉及应用仓库立即停止。无真实发布授权。

## 本地开发验收

本机候选按下列 SHA-256 标识。Node 语法、执行清单与检查绑定、git diff --check 通过（Git 提示部分文件将在检出时转换换行）。直接消费者核对结果为 publisher-policy、publisher-runner、publisher-console、publisher-source 各 180 秒，publisher-recovery 300 秒，publisher-plan 420 秒。检查映射已核对，未执行提交门禁。

复核读取链路为临时 Git origin、提交内清单、独立历史和模拟命令。未调用其他业务验收器或真实生产写入。取消从旧运维目录取默认网关和从任意历史推断重试，保留独立的数据库、构建、切换、现场与恢复安全约束。上述选择命令 3/3 PASS（22.97 秒），覆盖游戏两类计划、前缀停止、写入故障与恢复阻断、缺失及冲突证据、提交漂移和论坛评估。应用 master 接入、旧测试夹具兼容性、原生提交门禁与正式环境黑盒未验收。当前仅为本地候选。

- server.js 5085CF95A8A07716A818F4BCB0F0A100FC3A7760192D7A1561CD91BA6C139DC8
- src/releasePublisherCore.js 572D67F4591C9ED80D2E59AEFE2830E7064ECACB28B16D417BF0DE227ED29BD6
- src/gameExecution.js B911FF1F8F985C0D1BCEB5FB818AA1B0A965D9AE32FDDB5320E91B511E049ED4
- src/gameRetryBaseline.js 18E5BDD2AE2F33AD35851A8B5071B031166011A85DCBC1B00BB6CC0723B1391B
- src/changeValidationPolicy.js 8509A8B594EF9ED0908743E8AA8F0BCD6BBF1398C89B12D34FD3F275461ABF8D
- src/publisherGateInputs.json 2EC82868EF2CAF0DDF72B105EE93A37671093C76C4F05D590EF2AB42669D7A84
- test/releasePublisherCore.test.js 204A0758703C8CBC6F85A2FA9D05D8013405F43E71746B7F5F623D78D28138AB
- docs/design/game-execution.example.json B610C752BA63D9DD6F6BFB59D52761368C4FDA14CDF5E448AF913E98EDC6D8D8
- docs/design/release-plugin-producer-v1.md 1B6B6BEE8A9DAB1D203A524E7863A3C68AAF0B9FB9CC735ED39F06CAFBA184DB
- docs/release-plugin-handbook.md 6393E0CAC777289B34AA6E0B086088F825A444288F805A7BD01C22E08DE78C84

## 快速迭代交付批次

用户要求开发后立即发版。沿用上述代码路径和消费者，新增 AGENTS.md 与手册快速交付规则。原生提交按暂存树隔离执行上述六组及文档静态检查，预计 3–8 分钟，每组以上述原生超时为限。上轮三个开发用例只覆盖部分输入，不能替代完整原生组回执。合并与发布仅在提交门禁通过、远端身份一致、运行服务空闲且具备正式更新条件后进行。隔离组失败按失败证据更新本记录，超时停止扩展。

## 首轮提交阻塞

控制台用例仍要求自主回滚、使用无 origin 的目录。增加 test/releaseConsole.test.js、test/helpers/applicationPolicyFixture.js 两个直接测试消费者，使用临时仓库与真实提交，验证单节点和待命计划。失效输入为控制台断言与共享资材夹具，影响 console 及尚未运行的恢复、计划、源码检查，最小重跑为 git commit 原生门禁，复用 policy、runner PASS，任务记录更新后只重算 documents。
恢复组 39 通过、2 失败。新增 test/gameSupplementalVerification.test.js 的隔离网关文件与缺失反例，替代已移除的默认网关依赖。仅 recovery 组输入失效，原生组不提供单例回执，git commit 复用 policy、runner、console，重算文档，继续未运行组。

## 原生提交门禁停点

本轮受检暂存树 ebdf4417e199e795ba637602ff7dafe4c175eae1，策略对象 95f1af6eec4cf3bab98fd2f56d9b89120b8a3bb4。documents、publisher-policy、publisher-runner、publisher-console、publisher-recovery 均已有原生 PASS，恢复组耗时 234.339 秒。publisher-plan 失败，publisher-source 尚未执行。提交、推送、合并、发布、黑盒验收均未完成。

原生运行器只保留失败输出末尾 24000 字符，本轮可见 17 条，无法证明是完整列表。累计超过原定 8 分钟，按验证冻结规则停在范围定位，不对相同输入重跑，不改变准入或删减测试。可见失败分为临时仓库缺少 origin/master 或明确 SHA、未合并候选旧准入预期、历史恢复与自动补偿的旧预期。涉及测试数据、历史决策与现场恢复三类不同契约。后续需要按契约分开迁移夹具，保留身份漂移、提交拒绝、未决恢复、备份与切换隔离反例。不能以批量替换断言、允许工作区回退或跳过钩子完成发布。

### 本轮原生输出中可见的失败用例

- B gate failure prevents A Compose changes and leaves acceptance pending (228.3139ms)
- ambiguous B acceptance requires recovery and never invokes A rollback (217.7812ms)
- cutover helper refusal or lost submission receipt never rolls back an untouched A service (221.6637ms)
- test mode blocks operating-system publication commands when no runner is injected (207.7771ms)
- execute can be cancelled before running commands (227.5579ms)
- release history supports pagination and deletion (507.8536ms)
- detects deployable target changes and blocks unchanged or rollback releases (2129.5578ms)
- reconciles only the archived healthy game release and retains later successful baselines (803.3898ms)
- allows a dry-run pre-push plan for a proposed fast-forward commit (2271.6325ms)
- blocks diverged game plans before resolving migration blobs missing from the target (2700.2379ms)
- uses an observing committed game target as the next production baseline (2810.5197ms)
- does not trust a recovery-required game target without explicit hold evidence (2156.696ms)
- build engine preflight runs in the build environment and failure blocks build and production (181.7031ms)
- resource admission precedes expensive work and preserves final cutover safety guards (190.407ms)
- proven pre-submit failure compensates config without service rollback or SQL; unknown fails closed (169.6232ms)
- Steam release pairs ticket tests and runtime DNS validation with a guarded update (2988.344ms)
- guild B schedules observed A and archive prerequisites before the offline migration boundary (3143.1459ms)
