# 发版插件操作手册

应用 Node 检查失败时，在对应步骤日志查看 `Application check failed` 后的 `reason`、`exit` 和可用的脱敏证据。`timeout` 表示子进程超时，`output-limit` 表示输出超限，退出码为零仍须核对末行完成协议。未收集到的证据不能当作通过。摘要不保存原始输出，也不能恢复旧记录中丢失的日志。

本手册配套[发版插件标准 v1](design/release-plugin-producer-v1.md)，用于游戏和论坛发版方。每次操作明确目标、完整候选 SHA、版本、环境和授权边界。本文命令和请求仅为以后在相应授权下使用的模板；文档整理只做文档检查，不授权测试、构建、服务更新或生产发布。

## 发布器自身开发与交付

发布器自身遵循[项目云端开发策略](../AGENTS.md#发布器云端开发策略强制)。本地 PM 制定需求、设计、开发方案及验收标准并派单。Codex 云端从 `master` 开发，执行受影响单测和适用候选检查，提交以 `master` 为目标的 PR。检查通过后直接合并 PR，核对远端合并提交，按正式流程发版，再由本机对实际发布版本做黑盒验收。交付已进入远端 `master`，或会话目标已有测试验收通过证据时，可归档对应会话。PM 会话保留。

发布器采用快速迭代。每批代码完成后立即提交候选并走原生检查，合并后核对远端 master，随即通过正式更新流程发布，核对实际运行版本并在本机黑盒验收。阻塞问题立即最小修复，复用有效证据，重跑受影响项后继续集成发布。更新期间保持现场任务、锁、状态和恢复保护，禁止联动游戏或论坛发版。单独的文档变更只做静态检查。

## 一、交付物

交付应用插件、业务叶子和完整输入声明；提供任务差异与直接消费者、适用发布评估、版本化 SQL、功能/视觉等必要验收、原生门禁证据和产物摘要。任务记录写明有界路径、检查并集、预算、冻结点、最小重跑范围和最终意图矩阵。普通业务变化使用已有能力时，只提交应用修改。

## 二、一次性机器配置

以标准工作区布局为例，先确认可信发布器 CLI、实际可启动工具和锁文件依赖，再配置应用本地 Git：

```powershell
git -C C:/workspace/hospital-backend config --local release.publisherExecutable C:/workspace/rhospital-release-publisher/scripts/validate-plugin-candidate.mjs
git -C C:/workspace/hospital-backend config --local release.pluginContextFile C:/workspace/hospital-backend/.git/release-plugin-context.json
```

第二条是可信文件位置示例，先创建和审阅实际文件。worktree 共用公共 Git 配置，`.git` 可能是文件；公共目录用 `git rev-parse --path-format=absolute --git-common-dir` 查询。配置不提交应用仓库，不含任何生产凭据。

可信文件示意，所有占位路径须换成本机实际路径，未使用工具可省略：

```json
{
  "tools": {
    "node": "C:/approved-tools/node.exe",
    "git": "C:/approved-tools/git.exe",
    "powershell": "C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe",
    "java": "C:/approved-jdk/bin/java.exe",
    "cmd": "C:/Windows/System32/cmd.exe",
    "python": "C:/approved-python/python3.13.exe",
    "docker": "C:/approved-tools/docker.exe"
  },
  "dockerHost": "npipe:////./pipe/dockerDesktopLinuxEngine",
  "dependencyRoot": "C:/workspace/hospital-backend/node_modules",
  "environment": {
    "SystemRoot": "C:/Windows",
    "TEMP": "C:/approved-temp",
    "TMP": "C:/approved-temp",
    "LANG": "C.UTF-8",
    "TZ": null,
    "NODE_ENV": null,
    "MAVEN_OPTS": null,
    "MAVEN_ARGS": null,
    "MAVEN_SKIP_RC": null
  }
}
```

原生门禁使用当前 Node，正式命令可使用配置的 Node 绝对路径，必须核对两入口工具身份一致。其他工具只由实际请求者消费。核心创建无凭据 Docker 配置；工具可启动性由现有准入检查，文件存在不能代替它。不要为了诊断 Python 路径先重跑 Maven。

`--context-file`、`RHOSPITAL_RELEASE_PLUGIN_CONTEXT_FILE` 和 Git 配置同时存在时必须解析到同一文件。持久配置贯穿原生门禁与服务，避免仅在交互终端注入变量。等待已有验证结束后再修改配置，冻结相关工具及消费者。

## 三、业务修改与冻结

1. 确定任务基线、专用 `codex/<task-slug>` 分支和其他工作保护范围。
2. 追踪业务变化及直接消费者，补必要断言，更新应用映射、完整输入、工具、依赖及迁移声明。
3. 更新适用发布评估和 CHANGELOG。发布评估被单元拥有时也须显式映射。
4. 先核对 JSON、路径/导入、能力、工具、结果字段和选中集合。未知影响先补分析，不扩大到全产品回归。
5. 合批完成全部修改并冻结实际暂存候选、依赖、命令和语义环境。门禁拥有的检查交给原生门禁，不预跑副本。

现行游戏使用 `source`。接入其他阶段或直接 `maven-test` 前核对标准支持表，字段能解析不能证明正式阶段已接线。

## 四、提交、Source、推送

| 阶段 | 基线与职责 |
| --- | --- |
| 原生提交 | 默认实际 HEAD 到精确暂存树，执行或复用相关检查，结束核对暂存输入 |
| 开发 Source | 明确任务祖先基线到精确暂存候选，共用通用执行器 |
| 推送 | 实际远端基线到待推送完整提交，核对真实回执和远端；缺证据即拒绝，不补跑业务检查 |
| 推送后 | 核对远端 master 精确交付 SHA；游戏 `--validate-remote` 当前只做身份核对 |
| 正式 Source | 实际生产基线到冻结发布提交，以累计差异选择并复用匹配证据 |

保留原生钩子，核对 `core.hooksPath=.githooks`。普通 `git commit` 和推送均保持钩子启用。游戏工作区洁净时可用 `scripts/Push-VerifiedMaster.ps1`；有其他活动修改时先保护原工作，不为满足洁净条件清理他人文件。推送后身份核对模板：

先将 `$deliveredCommit` 设置为已交付的真实 40 位 SHA，再执行：

```powershell
node scripts/validate-release-candidate-commit.mjs --validate-remote $deliveredCommit
```

身份核对不重复完整预检。禁止跳过钩子、更改钩子路径、制造回执或改写旧 PASS。

已授权开发 Source 时使用通用 CLI，先将变量替换为真实路径和完整任务基线：

```powershell
& $node $publisherCli --repository-root $applicationRoot --phase source --baseline $taskBaseline --target game --manifest release/publisher/game.json --context-file $trustedContextFile
```

CLI 还支持 `--commit`、`--remote`、`--workspace`、`--receipts`、`--dependencies-root`、`--artifact-root`。`source` 验证暂存树，正式精确提交使用 `release-source`。旧独立预检聚合不能替代当前入口。

## 五、生产动作前验证

普通 `dryRun=true` 只预览计划，`completedStepKeys` 为空。单独请求且资材允许的隔离演练成功后，清单仅包含实际完成的演练步骤。`dry-run-checked` 不能作为门禁通过的证据。核对旧版本记录时也要排除仅预览的步骤。

仅在已授权发版前验证时执行，包含必要本地构建及现场只读检查；本次文档整理不得启动。确认服务实际版本、能力、空闲状态、可信配置和生产基线。服务更新是独立维护动作，需要相应授权及系统权限。

用 `POST /api/plan` 读取计划，核对候选、版本、必需步骤、唯一迁移集合和首个 `productionAction`。请求模板：

```json
{
  "releaseTarget": "game",
  "appTag": "<本次版本号>",
  "gitBranch": "origin/master",
  "gitCommit": "<冻结的40位提交SHA>",
  "includeStackDeploy": true,
  "dryRun": false,
  "boundary": "before-production"
}
```

替换占位值且计划审阅完成后，才将同一请求交给 `POST /api/execute` 并记录唯一 job。`dryRun=false` 使前缀真实执行，必须保留 `boundary=before-production`。当前游戏首个生产动作通常为 `publish-image`，每次以实际计划核对，不写死目标或绕过步骤。

### 游戏指定分支

以下仅为离线样例。保留上面模板的 `boundary=before-production`，将 `gitBranch` 换为 `origin/codex/game-wave1-20270101`，将 `gitCommit` 换为 `cac604c5b69973da4dc888a700ce3e81bb3eadb3`。使用完整计划接口，核对返回的 `gameSource`、执行清单及生产基线。候选必须已在本地且仍是指定远端分支头。缺失、漂移或只提供 latest 时停止，不会改用 master。

仅在独立获准执行时，原请求还须带回计划的 `gameSourceDigest`。生产前成功须见 `BEFORE_PRODUCTION_PASS`、`productionActions=0` 和实际 `stoppedBefore`。失败或缺少证据即停止，不删除边界重试。将来正式发布须另获授权，再以 `boundary=production` 重新计划、核对和提交，禁止沿用生产前摘要。默认 master 流程照旧。

需运行支持上述契约的发布器。旧版拒绝非主分支时，没有受支持的独立完整生产前入口。插件 CLI 只验 Source，隔离验收脚本只验夹具，均不能代替受管执行。本批不启动现场验证。

请求准入后，任务编号可在隔离工作树准备期间返回。此时 `RUNNING` 且 `plan=null` 表示计划尚未开始。准备期间取消会等待 Git 结束并清理已创建的工作树，不启动计划。清理完成前仍占用任务锁。

跟踪原 job，超时报告实际卡点，不并行重启同输入。最终核对 `BEFORE_PRODUCTION_PASS`、`productionActions=0`、实际 `stoppedBefore`、检查 `selected/executed/reused/pending`、取消/失败及隔离树清理。必需单元 pending 不能判为通过。

正式 Source 复用拥有输入匹配的回执。现行游戏 `test-game-backend` 在 scoped Source 通过后只编译打包，不重复测试；镜像、迁移包、现场只读准入和生产门禁保持独立职责。全产品回归仅允许有全局影响证据或明确用户要求。

## 六、生产授权与交付

前缀通过后交付候选、版本、job、计数、产物摘要、风险和待执行步骤。前缀 PASS 不授予生产权限。获得明确生产授权后，按当前正式计划和环境手册执行上传、备份、迁移、切换、回滚保护及上线后验收，重新核对时效条件。离线结果不能替代数据库执行、备份和现场运行。环境记录归 `C:/workspace/rhospital`。

最终意图矩阵逐项核对用户目标及后续纠正，引用真实证据，区分代码推送、局部通过、生产前前缀通过和生产已部署。保留源码、迁移、正式证据及必要归档，清理自身临时资源，保护其他任务与唯一测试环境。

## 七、失败处理

### 游戏资材和环境运维

游戏资材只描述游戏候选、迁移和检查。游戏评估和插件声明 Meelok 维护、历史容器清理或灾备镜像轮转时，发布器拒绝生成计划。这些事项由环境运维独立处理。

Meelok 迁离游戏主服后，正式游戏计划只核验游戏所需的资源。普通发布在构建前要求至少 2 GiB 实际可用内存，正式切换前再次核验该门槛。发布依次准备镜像和静态资源、备份、执行适用的迁移、切换和运行验收。历史 Meelok 维护记录保留供审计。生产前验证仍停在首个生产动作之前。

### 本次候选的资材身份

首次生成计划前先读取实时生产版本和对应提交，按该基线到目标提交计算本目标运行路径，并将应用影响评估及插件迁移声明收敛到这份差异。旧版本已应用的SQL不得继续作为新候选迁移。资材应同时保存版本、生产基线、候选提交与树、评估标识、插件及发布器版本，禁止沿用其他候选报告。

网关地址由发布环境提供。发布器使用 `RELEASE_PUBLISHER_GATEWAY_STATIC_CONFIG` 指向受控的 `rhospital/release/game-static-gateways.json`，把同一份清单交给静态分发、浏览器前置检查、上线验收及需要直连网关的恢复复核。当前清单为 V.PS 和 VMISS；服务应使用绝对路径。浏览器检查忽略旧节点 IP 环境变量，缺少清单或双网关身份无效时拒绝执行。

前链报告和生产执行各自记录实际镜像身份。OCI索引或清单摘要、镜像配置ID、归档SHA256属于不同对象，分别绑定。BuildKit证明变化可能使索引摘要改变；保留前链归档原身份，另存实际上传归档，并逐镜像比较平台、配置与有序层摘要。只有这些输入完全一致时可保留相关业务PASS，不能将新索引冒称旧索引，也不能凭相同tag宣称等价。现场镜像及静态资源门禁仍须执行。

旧服务使用标签时，备份阶段解析唯一同仓库摘要，核对其镜像ID并绑定完整服务快照。上线前检查和恢复检查共用该回执；后续标签、摘要或服务配置变化拒绝。恢复提交固定已复核摘要并携带实时服务版本，拒绝并发冲突，禁止降级为可变标签恢复。当前版本已健康且用户明确保留时不得回滚。

切换确认仅对明确的瞬时SSH断连只读重试一次，沿用原总时限。持续连接未知时保留目标现场并进入恢复复核，不据此判断应用失败，不重新部署。明确运行失败仍须符合原有恢复决策。历史失败保持原记录；后续现场健康证据作为独立记录，不能把未完成的整个任务改写为成功。

| 现象 | 最小处理 |
| --- | --- |
| `UNMAPPED_PLUGIN_CHANGE` | 应用补真实映射和输入，拥有的文档同样覆盖，不在发布器登记业务路径 |
| `PLUGIN_TOOL_NOT_CALLABLE` / 工具缺失 | 核对实际绝对路径、角色和版本，只更新相关配置，保留无关消费者回执 |
| `PLUGIN_CONTEXT_SOURCE_MISMATCH` | 统一持久配置与显式来源，不私补正式入口没有的环境 |
| 能力不支持/未授予 | 核对支持表，确需新通用能力时独立适配，禁止伪造授权 |
| `MISSING_PLUGIN_RECEIPT` / `MISSING_DOCUMENT_RECEIPT` | 回到原生提交或已授权 Source 补对应缺失结果，推送不补测 |
| 结果不完整、失败、取消或超时 | 保留原始失败和有界诊断，修复真实叶子，不把部分成功写成 PASS |
| 输入/依赖/产物漂移 | 记录失效输入、依赖关系、受影响检查、最小重跑命令及可复用结果，只重跑实际消费者 |
| 生产步骤失败 | 停止后续动作，按实际恢复边界处理，前缀缓存不能代替现场恢复证据 |

用现有 `identityParts` 区分定义、输入、内核、工具、依赖、上下文和产物。提交身份单独核对，整体 SHA 变化、写回执和无关文档变化不自动废弃所有业务 PASS。历史证据保留原身份，禁止重绑后声称验证新行为。

今后统一遵循标准与本手册。历史任务及固定提交只作为原范围证据，不成为全部发版通用前置条件。纯文档变更仅做文档静态检查，不为验证规则文字运行产品测试。

## 八、本机发布器服务启用

已迁移至受保护根的 896575e3 仅使用[受审升级手册](protected-upgrade.md)。其他原有布局在源码与相关原生门禁完成并交付后，核对服务空闲，使用现有scripts/update-publisher.ps1和已验收的精确CandidateCommit更新。本机管理员执行和日志管道使用PowerShell7；Windows PowerShell5.1在重定向原生stderr时可能将Git普通进度视作终止错误。此类错误先核对服务是否停止、锁是否释放及候选工作树是否实际生成，不盲目重放更新；仅在确认本次未启用目录干净且未被服务引用时清理它。

更新后核对ACQUIRE/BARRIER/UNBARRIER/RELEASE完整、historyPreserved=true、实际运行提交、UP_TO_DATE和空闲。文档回执提交晚于运行候选，二者分别记录；不为启用相同代码重跑测试。发布器服务更新不能触发游戏重新部署、回滚或改写历史失败。

## 九、业务发布策略与准备工具

应用维护 release/publisher/game-policy.json 及声明源文件。策略缺失、文件未声明或协议不支持均在计划前拒绝。规范见[应用发布策略 v1](design/application-release-policy-v1.md)。通过应用 scripts/validation/release/prepare-plugin.mjs 生成或检查业务叶子；--add-node-tests 接收显式ID、tests、timeoutSeconds、extraInputs、dependencies、tools和coverage，--write yes经SDK校验后安装到应用清单。已有单元用--unit检查，--baseline与--candidate进行精确提交离线比对。动态访问文件必须显式列入extraInputs。该工具不会启动生产链、重跑产品全量或更改历史证据。

## 游戏执行清单的预览与停机条件

按[游戏 master 执行清单 v2](design/release-plugin-producer-v1.md#游戏-master-执行清单-v2)准备游戏提交。游戏资材必须明确给出 baseline.commit、授权模式、准入门禁、执行步骤、成功证据和中断处理。在游戏提交中显式填写 gatewayProbePath，本次使用 /sw.js。预览核对 route-check 的 --probe-path 与提交一致。两个网关须各自命中唯一条目并分别通过 HTTPS HEAD。缺失、歧义、410、非本地对象或响应头不合格均停止，禁止换样、重试或重新公开工程日志。先确认示例占位值已替换，检查键与影响评估一致。发布器只执行当前模式声明的动作，不能为不完整的资材推断业务检查、重试、补偿或回滚。发现自主逻辑时停止相关动作并报告用户裁决。刷新远端引用，确认发布环境的 RELEASE_PUBLISHER_GATEWAY_STATIC_CONFIG 指向存在的绝对文件路径。保持“最新提交”即可。关闭 dry run 后，控制台自动锁定本次 origin/master 预览的完整 SHA，按钮旁显示短提交号和镜像。核对计划后直接点击“执行流程”。正式请求只发送锁定的完整 SHA，不接受 latest。执行前和首次生产写入前再次核对提交，漂移后重新预览。旧提交缺少清单、基线证据不足或现场待恢复时停止，由应用负责人核实资材或现场恢复记录，不可修改历史绕过检查。

### 双网关静态资源差异回执

网关需要 SSH、SCP、Python 3.9 以上标准库以及支持原子硬链接的本地文件系统，无常驻进程。原有演练工具依赖保留。清点顺序扫描对象，分块读取，压缩后一次返回。单份 TSV、解压后的清点 JSON 和 SSH 输出各限 64 MiB。每次仅生成当前网关的差异包。清点失败禁止退回全包。临时目录 .delta-* 在安装结束清理，传输中断可能留有现场，禁止直接据此判定对象可用。

控制台步骤日志和历史按网关显示候选与复用项数和字节。复用包括跨路径和包内去重。新增、变化相对该端最新清单，缺失指同一摘要条目丢失，损坏指实际摘要与对象目录前缀不符，冲突指候选位置已有不同正文。需上传文件数按完整 SHA256 去重。压缩前为待传正文总字节，压缩后为 gzip 文件长度。实传正文和清单按 SCP 成功文件长度分别计量，中断无法确认时显示未知。查询返回按编码后的 SSH 输出计量。以上不含命令、握手和协议开销。节省原文为候选字节减待传原文，比例以候选字节为分母，空分母不计算。

读取异常、摘要不符或不可变冲突时查看对应端错误并按资材停止。人工授权重新发送时重新清点已安装内容。移除条目不删除历史对象。既有回滚选择、逐文件双网关 HTTPS 和浏览器验收仍按原有资材与固定门禁执行。

### 游戏预览提示现场恢复未完成

提交列表刷新、版本变化分析和计划生成分别显示结果。服务端报告现场恢复未完成时，控制台清空旧预览，停止生成游戏计划并禁用执行，包括演练模式。变更输入和切换目标不能清除本页已收到的游戏阻断。论坛保持独立。页面不根据历史选择基线或生成可执行步骤。

先在「发布预览」的「恢复复核」中核对历史 ID、镜像 TAG、提交和失败步骤。「查看发布历史」定位原记录。只读视图在最近 100 条中查找最近的非演练游戏记录，只有明确的正式待恢复记录才展示详情。切换与迁移分别依据完成证据，迁移数量只读取迁移步骤的 database_migrations_applied 输出。证据缺失或记录不匹配时保留待核对状态。

「只读刷新」只读取历史与部署验收状态。健康快照、补验收凭证及原失败记录分别核对。历史中的切换完成不能证明当前版本验收通过。由负责人依据现场证据与应用资材裁决后续处理。此视图不运行检查、不修改历史、不解锁、不重试、不补偿、不回滚。正式恢复流程完成后重新打开页面，以服务端重新核对结果为准。

### 正式恢复操作

只读刷新和只读差异不生成可执行计划。按[接入规范](tasks/game-recovery-review.md)预装受信材料后，在恢复复核中点击「校验声明」「核对现场并预览」。核对事故、复用键、旧检查器、网关和数据库，导出查看状态与证据中的 record。独立审批人签署 review 后才可点击「按授权执行复核」。观察进度及六段结果。确认 RECOVERY_VERIFIED 后由审批人另签 decide，再点击「按授权完成裁决」。把 RECOVERED 的 record 及 subject 交游戏方，完成第二批声明后刷新页面。正式请求使用预览返回的 recoveryTicket，首次写入前再次核实并一次消费。禁止直接修改历史、信任显示文字、替代检查器或自动补跑。不具备可信采集与授权时保持阻断。

### 20261215 静态交付末步独立补验（仅本次）

PM 正式更新并核对在用发布器版本、空闲状态和用户授权后，在该版本的工作树运行以下 PowerShell 命令。仅填交接核对值。历史摘要沿用 historyProof 对单条记录缩进两格并加末尾 LF 的 SHA-256，任务号取 projectRoot 末段。报告名仅允许安装根 .service 内 standalone-20261215-加十三位时间戳的 .json 文件，摘要取原文件字节。游戏 Git 位于安装根同级 hospital-backend。

~~~powershell
node .\src\standaloneReview.js --historyId $historyId --historySha256 $historySha256 --jobId $jobId --baseline $baseline --report $reportName --reportSha256 $reportSha256 --approval ACCEPT-20261215-BASELINE
if ($LASTEXITCODE) { throw '登记失败，核查现有记录与输入，禁止重试发布' }
Invoke-RestMethod "$uri/api/recovery" -Method Post -Headers @{'X-Recovery'='v1'} -ContentType application/json -Body '{"op":"status"}'
~~~

核对 RECOVERED、historyId、baseline 全值和原历史不变，刷新控制台。旧资材仍应拒绝计划。保留原报告和 .service 下独占创建的 accepted-standalone-20261215.json 及首次正式写前追加的 .consumed 文件。依赖安装目录权限保护，损坏或中断须停查，禁止删除重置。无需签章、采集、登录、部署或重跑迁移。此次登记不证明数据库事务或完整镜像来源。

给游戏侧的最简提示：仅更新 master 的 game-execution.json v2 基线至 PM 返回的完整 baseline，保留 EXECUTED 和完成证据，按该基线差异更新 release/release-impact.json 与 game.json 的 migrations，仅列核实未执行的新增 SQL。保持旧 SQL 不变，不加恢复文件，不执行发布。

## 管理后台隔离接入

应用按[后台协议](design/release-plugin-producer-v1.md)提交三份声明和检查。发布器控制台选择管理后台，使用环境授权的版本号和 master 候选。普通 dry run 仅预览。要执行隔离演练，应用须声明 fixture，环境另行授权并勾选后台演练。执行使用预览的完整提交与隔离工作树。回执在历史中按 admin 区分，记录源码提交、树、插件和执行摘要、检查身份、JAR SHA256、镜像 ID、部署及恢复结果。演练状态 DRY_RUN 不产生正式基线。正式首装仅通过下述受管接口，控制台演练不授予正式权限。

环境在应用仓库外配置 RELEASE_PUBLISHER_ADMIN_AUTHORIZATION，指向受保护 JSON 文件绝对路径。字段如下。

| 字段 | 约束 |
| --- | --- |
| protocol、target、mode | admin-environment/v1、admin、fixture。production 首装须满足下述扩展 |
| candidate、comparison、tag | 完整 master 提交、独立比较提交、后台版本 |
| runtime | 与应用对象完全一致，8081 和 /internal/health 仅为示例 |
| noHistory、previous | 首次 true 和 null。后续 false 和含 target、commit、image、imageId 的旧后台身份 |
| migrationOwner | 无迁移为 null，有授权迁移为 admin |
| driver、driverSha256 | 环境拥有的独立 Node 文件绝对真实路径与小写 SHA256。禁止应用提供，禁止请求指定 |

适配器由当前 Node 直接启动，在候选工作树读取 stdin 单一 JSON，stdout 仅返回 JSON，单次上限 300 秒和 64 KiB。请求的 protocol 为 admin-action/v1，逐项原样回传 protocol、requestId、action、target、mode、commit，另含 state 为 PASS 及 evidence。请求还含 tree、image、runtime、previous、build、packageArgs、migrations、database 以及已生成的 jarSha256、imageId。环境须独立校验身份并将操作限制于后台，夹具必须物理隔离。文件模拟器 test/fixtures/admin/driver.cjs 仅用于单测。

| action | evidence 与环境责任 |
| --- | --- |
| admin-package | jarSha256。执行 packageArgs，发布器读取实际 JAR 复核 |
| admin-image | image、imageId、jarSha256。只构建指定后台镜像 |
| admin-preflight | service、previous、backupReady、ledgerClean。检查实际实例、备份、共享账本 |
| admin-migrate | exclusive 为 true，applied 为有序 file、sha256 对象数组。由环境在同一数据库互斥锁下原子核对并记账，重复或并发必须拒绝 |
| admin-deploy | service、imageId、deploymentId。以 requestId 标识本次部署，首次须排他创建 |
| admin-health | service、imageId、port、path、status。核对实际部署与 HTTP |
| admin-rollback | 回传部署的 deploymentId 作为请求约束，removeNew 为 true 时只撤销匹配的新服务并返回 service、imageId、deploymentId、absent 为 true。后续仅恢复 previous，按健康响应复核 |

写入前重新核对。只有已确认部署后健康失败才执行声明的后台恢复。写入结果未知、取消、恢复失败应人工核对，禁止自动重试。安装级任务锁和已有回执检查不能替代跨实例数据库锁。待联调包括真实 Maven 与镜像构建、受保护的环境驱动、服务和健康端口、共享迁移唯一执行者与锁、首次正式批准、后台资源及访问控制。游戏独立模式需为 hospital_catalog_changed 预留支持 LISTEN 的 PostgreSQL 会话及连接池容量，通知不带道具或个人数据，保留目录版本轮询。此工作不配置路由或更新线上发布器。

## 独立游戏镜像验收

先核实实际执行的发布器支持[嵌套归档契约](design/application-release-policy-v1.md#镜像归档与兼容矩阵)，旧发布器会拒绝对象。更新发布器时一并交付 src/GameImageArchive.java，运行镜像保留可启动源文件的 JDK 和 javap。应用方按[JSON 示例](design/game-image-paths.example.json)对照候选应用 JAR 填写顶层、共享库和排除项。声明保持与实际装配一致，禁止为绕过检查改用其他布局。

在已获授权的生产前验证中核对 validate-game-image 的目录版本、迁移包和原成功标记，确认 before-production 停在计划中的首个生产动作之前。提示 missing entry 时按报错的外层或具体库核对路径。库匹配数异常时检查版本命名和重复依赖。出现 forbidden entry 或 conflicting source 时检查后台残留和重复打包。版本、字段或索引错误时核对声明来源的真实编译产物。不得仅凭源码或归档列表放行，也不自动重试、改装配参数或切换版本。


### 正式首装交接，仅准备

本批只提供受管接口与离线样例。未启用正式授权，未交付现场驱动。参见[协议和八项拓扑证明](design/release-plugin-producer-v1.md)与[合成报文](design/admin-first-install.example.json)。样例摘要、路径和身份不可用于现场。

1. 环境方独立确认可读的历史数组、无后台正式记录及未决任务，保护安装锁、历史、任务文件和历史同目录的首装占用文件。仅在另行批准后才可配置外部授权和驱动。缺失、损坏、非数组历史不能当作空历史。禁止手工清空或以演练成功代替正式记录。
2. 独立 POST /api/plan 使用样例 plan 字段，显式 releaseTarget 为 admin，adminFirstInstall 和 includeStackDeploy 为 true，dryRun 为 false，锁定 appTag 与完整 gitCommit。使用完整响应，预览只读，不启动驱动。核对 adminPreviewDigest、树、授权摘要、无生产基线、全部输入和步骤。
3. 另获首装执行批准后，POST /api/execute 按原参数附上本次 adminPreviewDigest。受管进程在安装任务锁内复核，以独占方式创建历史文件名加 .admin-first-install 的持久记录，隔离工作树内复核远端、源码、制品、驱动、授权和历史。通过 GET /api/jobs/{id} 查任务。不得另开命令直跑或并发重发。
4. 预检和部署分别检查同一既有环境、独立容器、内部网络、同库、共享资源可达、未建新环境、数据库端口不公开、资源端口不公开。逐项对照 adminReceipt 的 preflightTopology 和 deployTopology。核实无旧实例和残留、排他创建、部署身份与健康身份相同。只有正式健康通过且完整历史原子落盘才建立后台基线。中断、持久化失败、撤销或任何不确定结果均保留占用，转人工核实，禁止自动重试或删除占用文件。
5. 首装和切流分别授权。首次从游戏移除管理功能前，由游戏方在游戏资材中声明后台已接管的验收证据。首装回执本身不授权移除、切流或游戏发布。真实拓扑、环境驱动排他性、权限及路由仍待现场独立核验。

### 无执行权的后台首装预览

先核对[独立协议](design/release-plugin-producer-v1.md)与[样例](design/admin-first-install.example.json)。本批只交付代码，未配置服务、授权或真实材料。

1. 由环境方独立保护只读材料及驱动。RELEASE_PUBLISHER_ADMIN_PREVIEW 仅指向应用之外、无链接的规范文件，限制写权限，Windows 由安装方核对 ACL。该模式不配置 RELEASE_PUBLISHER_ADMIN_AUTHORIZATION。保留原安装历史、任务和占用记录，不清空、不改名、不修改链接。
2. 仅使用 readOnlyPlan 请求完整 /api/plan。核对响应中 adminReadOnlyPreview 为 true、executionAllowed 和 siteVerified 为 false，核对完整提交、树、镜像、比较祖先、全部输入、拓扑声明和驱动摘要。只读摘要仅供比对，不能用于执行。任何正式操作须另行批准并按正式协议重新预览。
3. 未显式指定 RELEASE_PUBLISHER_HISTORY_FILE 时，受管版本目录 .service/releases/提交前12位 下的 .release-history.json 必须直接指向本安装根同名普通文件。按 Git 公共目录、分离 HEAD 和工作树反向登记复核。首装检查同时阻断运行目录和安装根的占用。正式首装持久化只在安装根原子写历史，保留运行目录链接。显式指定的历史须是普通文件。
4. 遇到未知旧记录，先只读核对历史文件 SHA256、原始字段名、类型、步数、动作顺序、计时、镜像和提交对应关系。8 步另核日志第 3、4、11、12 项的分支、短提交及 Git 输出和两条完整命令。将脱敏差异与对应生成器提交交给维护方，不补写目标或时间。遇到链接异常，仅核对链接本身、目标、Git 公共目录和工作树登记。证据不足继续阻断。

### 受管 8787 的只读预览路径

Windows 服务为用户进程单独创建环境。正式启动脚本 scripts/run-release-console.ps1 在端口 8787 且自身位于安装根下的 .service/releases/提交前12位 时，支持读取安装根的 .service/admin-preview-8787.json。脚本核对 Git 公共目录、分离 HEAD 与目录名。其他端口、其他布局或无绑定时保持原启动行为。此入口无需设置用户或系统变量。

绑定文件为 UTF-8 单字段 JSON，最大 16 KiB。示例仅说明字段，不代表现场路径或授权。

```json
{"previewFile":"C:\\protected\\admin-preview.json"}
```

previewFile 为应用目录和版本目录之外、已存在的规范本地绝对路径，内容仍为独立 admin-preview/v1 只读材料。安装方须保护两个文件及父目录写权限，仅允许受信维护身份修改。脚本拒绝链接、额外或重复字段、无效路径、Windows 常见公共组写权限及已有预览或执行授权变量冲突。绑定存在但核验失败会停止本次启动，不能回退至正式执行。

仅本次 PowerShell 进程及其子进程获得 RELEASE_PUBLISHER_ADMIN_PREVIEW。绑定在启动脚本进入循环前读取一次，不设置 RELEASE_PUBLISHER_ADMIN_AUTHORIZATION，不改变只读请求、材料校验或执行门禁。此代码交付不创建现场绑定，不启动或更新服务。受管启用和 Windows 权限核对由 PM 另行处理。

### 受管 8787 正式首装绑定交接（默认关闭）

本批仅交付代码与[离线样例](design/admin-first-install.example.json)，保持只读，不创建或启用绑定。正式更新由 PM 接续，更新不授予首装权限。真实材料、启用、现场操作和切流均需独立授权。

* 仅安装根 .service/releases/提交前12位 的分离工作树、8787 启动器支持安装根 .service/admin-first-install-8787.json。与 admin-preview-8787.json、已有后台授权或预览变量互斥。无绑定时保留原流程。单独授权文件采用无 BOM 的 UTF-8。绑定、授权和驱动须为独立规范文件，无链接，父目录受保护。Windows 文件所有者和允许访问主体限 SYSTEM、管理员组与服务对应用户。不得把真实材料存入仓库、日志或请求。
* 启动器仅向当前进程树传递绑定原始 SHA256，变量名 RELEASE_PUBLISHER_ADMIN_INSTALL_PIN。Node 启动即移除，仅在正式首装内部读取固定文件。授权路径不会注入全局或其他目标。绑定、授权、驱动替换或摘要漂移会阻断，禁止回退。原授权仍须满足[首装契约](design/release-plugin-producer-v1.md)，默认八项，独立范围必须明确声明并分别提供快照证据。
* 首装计划仍为原有 POST /api/plan 正文。受管执行仅接受服务本机非浏览器直接 POST /api/execute，无查询参数。使用监听 IP 和端口作为 Host，连接两端 IP 必须相同，Content-Type 为 application/json。禁止浏览器来源、Referer、Sec-Fetch 和代理转发头。不得通过代理或远程控制台代发。
* 仅此绑定下的执行请求另带 X-RHospital-Admin-Install。密钥为 ASCII 文本 `admin-install-key/v1`、单个 LF 字节和受保护授权文件原始字节顺序拼接后的 SHA256 二进制值。消息为 ASCII 文本 `POST /api/execute`、单个 LF 字节和本次 64 位小写 adminPreviewDigest，无尾换行。请求头取 HMAC-SHA256 小写十六进制。正文仍携带原摘要和候选。计划摘要本身无权执行。调用证明必须保密，不记录、不转发，不能替代本机访问控制和文件保护。
* 仅在隔离环境验证了接口、文件驱动及启动参数。真实 Windows ACL、服务用户、现场快照可信度和数据库私网认证均须现场另验。绑定不是切流或修改数据库配置的许可。

受管正式首装的独立授权顶层另须包含 expiresAt，格式为 UTC YYYY-MM-DDTHH:mm:ss.sssZ，纳入原始文件摘要。示例 installAuthorizationFields 仅展示新增字段，示例时间已过期。绑定仍仅有两个字段。Node 启动、计划、执行及每次授权复核均须早于到期时间，部署调用前再次检查。到期不续期、不自动重发，已发出的动作不会被强行中断，写入后复核失效时保留占用并人工复核。授权窗口须覆盖健康、回滚及登记。未绑定的 v1 授权不增字段。

### 后台镜像与 JAR 回执冲突

选基线时检查全部留存后台正式成功回执。正式 admin-image 返回后立即核对 imageId 与 jarSha256，冲突时停止，不进入预检。迁移、部署前重新读取，健康完成及登记成功前再核对。写入后发现冲突须人工复核，不能记为成功。演练、非成功和其他目标不充当正式成功证据，未决保护仍生效。旧记录矛盾时只读核对原始镜像与制品凭据，不覆盖历史，不自动重试或回滚。已不在留存历史中的内容不在比对范围。

### 独立 rhospital-admin 站点交接（默认关闭）

参见[独立后台执行标准](design/release-plugin-producer-v1.md)及[字段示例](design/admin-source-v2.example.json)。此交付不配置服务、不发放授权。应用选择构建内容与测试，运维提供已验证、能隔离执行并核对制品的固定驱动。真实环境尚未验证。

1. 受信运维在应用与发布器之外保护独立授权文件、驱动及其父目录，限制读取写入，禁止软硬链接。授权为示例 authorization 单独的 UTF-8 JSON。正式服务只使用下面的四字段绑定，禁止通过继承环境直接提供授权。与旧授权、首装绑定、只读材料互斥。无需修改全局环境变量。仅运维可信 Git 配置、凭据和目录可用，禁止应用控制 Git 配置或过滤器。Unix 授权文件限属主读取，Windows ACL 由启动器与运行时检查，现场仍须独立核验。
2. root 是独立完整克隆的规范绝对路径，origin 为精确 HTTPS 仓库地址，末段 rhospital-admin 或 rhospital-admin.git。离线测试可用同名规范绝对本地仓库。运维提前同步对象。candidate 与 tree 为 origin/master 的完整提交及其树，tag 为新标签。driver 和 driverSha256 固定外部驱动及原始摘要，expiresAt 为 UTC ISO 毫秒时间，nonce 为每次独立随机 32 字节的小写十六进制。授权必须明确 production、admin 和 topology。既有共享历史必须可读。只允许无正式后台记录时 firstInstall 为 true 且 previous 为 null。升级需 firstInstall 为 false，previous 精确提供上次成功的 sourceId、commit、image、imageId、artifactSha256。同源须为严格祖先。普通 v2 遇到旧源、历史矛盾、未决或来源不明只报告。仅下节独立授权的受审交接可引用明确处置的旧记录。不能清空历史、手工补写成功或自动跨源恢复。
3. 将示例 request 作为 POST /api/plan 正文。POST /api/changes 使用同一正文时按独立源分析。dryRun 为 false 描述待执行计划，计划请求不启动驱动。执行只能在单独获准后使用 POST /api/execute，原正文仅追加 planDigest 取自本次计划。仅服务本机直接 application/json，禁止代理与浏览器。沿用上文 X-RHospital-Admin-Install 证明算法，原始材料换为独立 v2 授权字节，消息末段换为 planDigest。新授权或历史、候选变化须重新预览。请求不能指定源、目录、分支、命令、驱动或步骤。
4. 服务复用同一任务锁、任务存储和规范历史。独立源创建、核对与清理同一任务分离工作树。写入前独占历史文件旁 .admin-v2-pending，成功落盘才解除。中断、部署或登记异常保留证据并停止，不自动重试或跨源回滚。遇到旧源历史须另行裁决来源交接，普通 v2 不提供迁移或清理入口。

### 既有服务的独立源交接（默认禁用）

遵循[受审交接标准](design/release-plugin-producer-v1.md)与[字段示例](design/admin-handover.example.json)。仅新增发布器验证能力，未授予任何现场操作权限。

1. 人工只读核对完整历史、较早未决和所有镜像冲突。区分已完成服务与仍在途的任务。逐条形成可审计的处置材料。另由独立运维采集旧服务、环境、实例、镜像及运行制品，核定新归档摘要。不能证明即停止，禁止用旧驱动回执推算。
2. 在独立受保护目录准备限时授权及审批。受管启动器从固定绑定获取 trust 规范绝对路径和文件原始摘要，禁止从继承环境、请求、仓库或驱动读取。审批人与独立观测方分开持钥。保护文件、父目录及所有祖先，禁止链接和非受信写入，敏感文件仅属主可读。Windows 还核验所有者及允许主体。采集器与驱动分目录，不允许退役驱动复用。服务启动即移除这些变量。完整签名材料及原始凭据不得写入任务日志。
3. 仅另获正式批准后才可沿用独立源本机请求契约。计划不执行采集。执行持有安装锁，首个动作前在规范历史旁独占创建 .admin-reviewed-v1 原始字节档案，永久保留并消费本次交接机会。新记录从数组头部追加，保留旧记录及原有尾部字节，不截断。保留模式下共享历史禁删、禁清空、禁改写诊断，其他目标追加也不淘汰旧证据。旧首装占用不删除。
4. 失败不自动重试。交接消费后任何异常都需人工复核，写入阶段异常还保留 .admin-v2-pending。禁止通过删档、清标记、伪造成功或重新首装恢复。成功后保留原 trust、证据与采集器用于历史核验。下一次授权去掉 handoverId，previous 回到同源成功身份，baseline 使用已成功的独立仓提交。历史签名仍按原观测时刻核对，不能用已过期审批再交接。

仅合成离线验证。发布器核验签名、摘要、结构与时序，无法代替人工判断处置材料真实性。独立采集端、签名服务、实际环境内互斥比较和替换、凭据隔离与 Windows 权限仍须独立现场核验。没有这些条件就不能授权。

### 受管 8787 独立源绑定

仅限安装根 .service/releases/提交前12位 的正式分离工作树，启动器只识别安装根 .service/admin-v2-8787.json。未配置时不授予独立源执行权限。正式入口须同时有授权和信任材料。无交接信任材料的库级首装演练不能通过服务环境变量启用。旧预览绑定、旧首装绑定、已有授权、预览、首装摘要、独立源或信任环境变量均不得与新绑定并存。受管历史沿用本安装的规范链接。

绑定为 UTF-8 JSON，至多 16384 字节，字段顺序不限，精确包含 authorizationFile、authorizationSha256、trustFile、trustSha256。两个不同的外部规范绝对路径须在安装、应用和独立源目录之外。两项摘要均为对应文件原始字节 SHA256 的 64 位小写十六进制。拒绝重复字段、额外字段、链接、非受信所有者或权限。保护所有祖先目录，Windows 文件及直接父目录的所有者与允许主体仅限 SYSTEM、管理员组、本服务用户。真实材料不可放入仓库、控制台请求或任务日志。

仅启动服务时传给 Node 的四个变量为 RELEASE_PUBLISHER_ADMIN_V2_FILE、RELEASE_PUBLISHER_ADMIN_V2_SHA256、RELEASE_PUBLISHER_ADMIN_TRUST_FILE、RELEASE_PUBLISHER_ADMIN_TRUST_SHA256。Node 在调用 Git 或其他子进程前清除变量，独立核对运行目录、绑定与文件身份。替换同内容文件也须停止。每轮复核全部受保护文件及直接父目录，Windows 每轮通过一次 PowerShell 批量核验，进程输入只含路径，不包含文件内容。不同轮次不复用 ACL 结论。采集器启动前另验自身，部署前独立复核和 15 秒新鲜度要求不变。

仅当独立站点确实无数据库依赖且不要求 API 在线时才可由运维选择[专属拓扑](design/release-plugin-producer-v1.md)，其余旧拓扑保持原语义。此批仅提供代码和合成验证，未启用现场绑定。

### 受保护安装

固定 8787 使用[受保护运行与交接手册](protected-runtime.md)。只读检查、计划、独立执行审批分别验收。旧授权环境阻断受管启动。工作树、历史和锁位置不得由请求或环境覆盖。原有非保护安装流程保持不变。
