# 发版插件标准 v1

应用 Node 检查失败时，发布器将退出码、信号、超时、输出超限、进程错误和末行协议错误分开记录。可从单行 `<名称>_evidence=<JSON>` 提取网关、主机、路由、失败样本数和最多四条 HTTP 状态与资源文件名。仅输出允许的字段和错误特征，失败摘要上限 3000 字符。诊断字段不参与成功判定。

任务受理与插件执行分开。发布器可在隔离工作树准备完成前返回任务编号，插件不得把任务受理、工作树创建或清理当作检查通过。准备期间取消的任务不会进入插件执行阶段。

执行结果约定：`DRY_RUN` 中的 `dry-run-checked` 仅标识预览范围，不计入 `completedStepKeys`。普通预览返回空清单，显式授权且成功执行的隔离演练只返回该演练步骤的键。插件不得用预览结果代替门禁回执。

协议标识：`release-plugin/v1`。本文件是游戏及论坛发版方的现行插件标准，日常操作遵循[发版插件操作手册](../release-plugin-handbook.md)。[JSON Schema](release-plugin-v1.schema.json)和[最小结构示例](release-plugin-v1.example.json)供结构核对。运行时由闭合的 v1 解释器执行语义准入，Schema 未由发布器动态加载，结构可描述的内容不代表执行能力已经授予。

## 1. 职责与交付

| 所有者 | 必须维护的内容 |
| --- | --- |
| 发版方 | 已提交清单、业务检查程序、影响映射、完整输入闭包、业务断言、迁移 SQL、发布影响评估及功能验收证据 |
| 发布器 | 通用协议、候选身份、能力准入、显式上下文、去重、回执、互斥、取消、超时及固定生产安全步骤 |
| 环境维护方 | 受控目标、凭据引用、数据库角色、备份、上传、切换、回滚及现场运行条件 |

新增普通业务检查使用现有能力时，只修改应用清单与程序，无须改动或更新发布器服务。新增通用 runner、协议或阶段适配能力时，双方分别交付兼容候选。禁止在发布器重新登记游戏道具、玩法、Java 类名或业务路径。

游戏清单固定为 `release/publisher/game.json`，论坛为 `release/publisher/forum.json`。检查程序及迁移均在应用仓库。发布器从精确的 40 位 Git 提交对象读取输入；原生门禁把实际暂存树表示为独立候选对象，并在结束时复核 HEAD 和暂存树。交付明确目标、版本、完整候选 SHA、基线和实际差异，清单不嵌入自身 SHA。

插件不能替换固定安全步骤，不能携带凭据、远程目标或内联脚本正文。脚本属于受信任仓库可执行代码；路径和 argv 校验不构成操作系统级安全沙箱。

## 2. 清单字段

根对象必须且只能有以下六个字段：

| 字段 | 约束 |
| --- | --- |
| `apiVersion` | 固定 `release-plugin/v1` |
| `pluginId` | 稳定应用命名空间，例如 `hospital.game` |
| `target` | 与调用方目标一致，现行发布目标为 `game`、`forum` |
| `coverage` | 非空影响映射数组 |
| `units` | 1 至 128 个独立检查单元 |
| `migrations` | 本次正式生产差异涉及的已提交 `.sql` 路径；无迁移填 `[]` |

ID 长度 1 至 100，仅使用小写字母、数字、点和连字符，首字符须为字母或数字。字段和协议值区分大小写，禁止额外字段。

### 2.1 影响映射

每个 `coverage` 项必须有 `paths`、`prefixes`、`units`。前两者分别为精确 Git 文件路径和以 `/` 结尾的目录前缀，至少一个非空；`units` 非空并引用已定义 ID。覆盖路径/前缀不能重复，多个规则命中时取并集，每个单元只选一次。

未知变化立即拒绝，不能推断为无须检查或自动扩大到全产品回归。单元拥有的文档/元数据也须有映射，例如游戏的 `release/release-impact.json` 映射到 producer 合同。检查程序不得借文档分类逃避其真实拥有输入。

没有被单元拥有的根 `AGENTS.md`、`README.md`、`CHANGELOG.md`，以及 `docs/`、`release/evidence/` 内 Markdown/JSON，可交给核心静态文档检查；`docs/evidence/` 内 PNG/JPG/JPEG 可作为静态证据。运行图片必须显式映射，其他路径不能仅凭扩展名认定已被文档门禁接纳。

清单自身变化使用元数据增量选择，必须有明确祖先基线。首次引入选中全部单元；随后按单元定义、覆盖规则差异选择，并选中显式拥有清单的消费者。禁止用覆盖清单自身的总规则触发所有业务检查。当前解释器拒绝直接删除单元，删除或重命名须独立设计原子迁移并先确认通用准入支持。

### 2.2 单元与完整输入

| 字段 | 必需性与含义 |
| --- | --- |
| `id` | 必需；稳定且唯一 |
| `phase` | 必需；见阶段支持表 |
| `requires` | 必需；能力列表，含 `engine-context@1` 及对应 runner 能力 |
| `inputs` | 必需；完整、非空、无重复的已提交文件闭包 |
| `run` | 必需；执行种类、入口/参数、超时及结果协议 |
| `tools`、`images` | 使用 `local-tools@1` 时必需；不用镜像也填 `images: []` |
| `dependencies` | 使用 `node-dependencies@1` 时必需；精确包名 |

输入包含入口、传递导入、测试、资源、配置和实际消费的锁文件。每个 worker 仅获得本单元声明的源码与依赖导出，禁止依赖其他单元偶然带入文件。单元是具有独立成功协议的叶子，不调用其他功能完整验收、递归预检或其他验收器获取摘要。共享检查使用同一 ID 去重；编译、迁移等独立失败域分别签名，避免单项失败重复重检查。

### 2.3 当前阶段与 runner 支持

| 阶段 | 当前边界 |
| --- | --- |
| `source` | 现行游戏接入阶段，执行或复用检查 |
| `artifact` | 共用执行器可消费显式 `artifactRoot`。当前正式 Source 默认新建空产物目录，未提供本次后续构建产物；接入前必须确认受控产物阶段和目录已接线 |
| `pre-deploy`、`post-deploy` | 在生产动作前执行器中保持 `pending`。使用前须完成对应受控阶段接入，不能凭前缀 PASS 宣称这些单元通过 |

| `run.kind` | 专有字段 | `protocol` | 当前支持 |
| --- | --- | --- | --- |
| `node-test` | `entrypoints`，精确测试文件数组 | `tap-v1` | 可用，要求 `node-test@1` |
| `node-module` | `entrypoint`、字符串数组 `args` | `check-result-v1` | 可用，要求 `node-module@1` |
| `maven-test` | `testClasses` | `junit-xml-v1` | 仅结构预留；当前不授予 `maven-test@1`，执行前拒绝 |

`run` 还须有整数 `timeoutSeconds`，范围 1 至 3600。入口必须属于本单元输入。`args` 为字面 argv，最多 64 项，每项最多 4096 字符，无控制字符。Node 测试由核心提供 VM modules、TAP reporter 和文件串行执行。现行 JVM 检查使用应用自有 `node-module` 包装 Maven wrapper，并核对完整 Surefire 结果。

### 2.4 工具、依赖和资源限制

当前能力目录为 `engine-context@1`、`node-test@1`、`node-module@1`、`local-tools@1`、`node-dependencies@1`。声明不等于授予，选中集合的准入先于文档/业务回执读取。

`tools` 是 `node`、`git`、`powershell`、`java`、`python`、`docker`、`cmd` 的非空唯一子集，只列实际消费者。核心构造所选工具 PATH 和 Java/cmd 环境，先做最小可调用检查。未使用工具的变化不使其他单元失效。工具文件可读不能代替实际可启动证明。

非空 `images` 要求 Docker 工具，镜像为明确的本地测试引用。核心绑定本地 Linux daemon 及镜像 ID，创建无凭据 Docker 配置。禁止任意远程 endpoint。

Node 依赖要求输入包含 `package.json`、`package-lock.json`，从显式 `dependencyRoot` 读取已安装且锁文件版本匹配的包。核心递归复制其 `dependencies` 闭包并绑定字节，拒绝链接或版本漂移。

| 资源 | 上限 |
| --- | --- |
| 清单 | 1 MiB |
| 覆盖规则 / 单元 | 1024 / 128 |
| 每单元输入 / 不同导出文件 | 4096 / 16384 |
| 单个拥有文件 / 导出总内容 | 8 MiB / 128 MiB |
| 路径 | 512 字符，仅字母、数字、下划线、点、连字符和 `/`；禁止绝对路径、空段、`.`、`..`、通配符和链接 |
| Node 依赖闭包 | 最多 128 包；每包最多 64 MiB、16384 文件 |

超限应修正实际闭包或独立评估通用能力，禁止截断输入或以全量测试代替准入。

## 3. 显式上下文

程序从核心创建的绝对路径 `RELEASE_CONTEXT_FILE` 读取 `release-context/v1` JSON。worker 字段为 `apiVersion`、`candidateRoot`、`checkRoot`、`artifactRoot`、`target`、`unitId`、`inputDigest`、`environment`、`tools`。当前候选根和检查根须一致。脚本不从临时目录名推导业务，不搜索或导入本机发布器，不修改候选输入。

可信主机配置由应用本地 Git 配置 `release.pluginContextFile` 指向。`--context-file` 和 `RHOSPITAL_RELEASE_PLUGIN_CONTEXT_FILE` 是显式来源断言，多个来源必须指向同一真实文件；歧义、无效文件、链接或冲突拒绝。配置留在机器受控位置，不提交应用仓库，不含凭据。

配置内容为 `tools` 的绝对工具路径、本地 `dockerHost`、已安装依赖 `dependencyRoot` 及 `environment`。环境仅允许 `SystemRoot`、`TEMP`、`TMP`、`TZ`、`LANG`、`NODE_ENV`、`MAVEN_OPTS`、`MAVEN_ARGS`、`MAVEN_SKIP_RC`。可信文件可用 `null` 清除继承值，最终 worker 只得到准入后的字符串；空值和缺失状态不可擅自互换。

核心清除隐含环境，构造所选工具设置。外部 `NODE_OPTIONS` 不被接纳，核心 bootstrap 自身的设置用于嵌套 Node 传播。TEMP/TMP 和导出目录属于临时位置，相关语义环境、工具及能力绑定回执。业务程序不得自行修补环境掩盖缺少授权。该机制不承诺文件系统或网络强隔离。

## 4. 结果与回执

`node-test` 须有唯一完整 TAP 汇总：`tests=pass>0`，`fail/skipped/cancelled/todo` 全为 0，且无真实 SKIP/TODO 指令或失败项。

`node-module` stdout 只能是一个 JSON 对象，且只能有以下十个字段；诊断写 stderr：

```json
{
  "protocol": "check-result-v1",
  "unitId": "feature.contract",
  "state": "PASS",
  "inputDigest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "checks": 3,
  "passed": 3,
  "failed": 0,
  "skipped": 0,
  "cancelled": 0,
  "todo": 0
}
```

这只是字段形状，真实 ID/digest 取自上下文，计数来自实际检查，不能照抄签发 PASS。要求安全整数 `checks=passed>0`，其他计数全为 0。非零退出、信号、超时、额外字段、缺失结果或身份不匹配均失败。

回执绑定单元定义、拥有输入、执行内核、相关工具/依赖/语义环境及适用产物。整体清单摘要、候选 SHA 和阶段是审计信息，不能单独使不相关单元失效。HMAC 只用于受信任本地存储，不承诺跨机器移植；禁止复制密钥、改写旧 PASS 或把未签名部分成功伪造为完整结果。工具可调用性始终重新准入。

| 结果 | 证明范围 |
| --- | --- |
| 计划预览 / `DRY_RUN` | 计划或相应只读检查，没有真实完整发布链执行证明 |
| `PREFIX_PASS` | 共用插件执行器的受限前缀，仍须核对 `pending` |
| CLI `release-candidate-validation/v1` | `state=PASS`、`scope=before-production`、`prefixState=PREFIX_PASS`；记录身份和 `selected/executed/reused/pending` |
| `BEFORE_PRODUCTION_PASS` | 正式引擎完成生产前步骤，`productionActions=0` 且记录 `stoppedBefore` |
| 正式生产发布 | 另有生产授权，并完成实际备份、迁移、上传、切换及上线后门禁 |

## 5. 迁移和发布评估

`migrations` 与正式计划从真实生产差异解析的列表必须一致，不能列入全部历史迁移或漏掉本次 SQL。声明不授权执行。数据库相关变化还须更新应用 `release/release-impact.json`：新评估 ID、精确累计运行路径、代码/数据库影响、风险、检查决策及必需检查理由。引用须解析为固定安全步骤或已准入插件单元。

游戏业务运行检查由本次评估 `requiredChecks` 显式声明。游戏资材描述游戏候选产物、逻辑发布类型、迁移和检查。游戏评估和插件使用 Meelok 维护、历史容器清理或灾备镜像轮转步骤 ID 时拒绝准入。发布器通过受控环境配置解析生产源站、网关和凭据引用，并保留游戏发布的身份、资源、备份、迁移、切换与恢复安全门禁。

SQL 须版本化、幂等、可验证，满足实际引擎、短期切换/回滚与对象归属要求。保留 `apply-database-migrations`、备份、现场兼容性和最终运行门禁。生产游戏关卡以生产数据库为权威，本地目录和种子不得覆盖已初始化目录。环境细则归 `C:/workspace/rhospital`。

## 6. 最小清单示例

```json
{
  "apiVersion": "release-plugin/v1",
  "pluginId": "example.game",
  "target": "game",
  "coverage": [
    {"paths": ["src/feature.mjs", "src/test/js/feature.test.mjs"], "prefixes": [], "units": ["feature.contract"]}
  ],
  "units": [
    {
      "id": "feature.contract",
      "phase": "source",
      "requires": ["engine-context@1", "node-test@1"],
      "inputs": ["src/feature.mjs", "src/test/js/feature.test.mjs"],
      "run": {"kind": "node-test", "entrypoints": ["src/test/js/feature.test.mjs"], "timeoutSeconds": 60, "protocol": "tap-v1"}
    }
  ],
  "migrations": []
}
```

使用前替换为真实已提交路径并补齐闭包，不能直接作为游戏完整清单。完整实例在 `C:/workspace/hospital-backend/release/publisher/game.json`。

## 7. 生效与维护

以后发版必须遵循本标准和操作手册。普通业务变化在应用更新清单、程序、适用评估和日志；协议或通用能力变化同步维护标准与手册并独立验证兼容性。纯文档整理只做相关静态检查，不修改 Schema、清单、执行器、历史回执或生产状态。

静态实现依据：`src/releasePlugin.js`、`releasePluginContext.js`、`releasePluginRunner.js`、`releasePluginCandidate.js`、`releasePublisherCore.js` 和 `scripts/validate-plugin-candidate.mjs`。历史事故及取舍见[改造任务记录](../tasks/20261117-release-plugin-architecture.md)，历史阶段说明不作为当前操作指令。

## 8. 应用业务发布策略

生产业务声明和程序由精确应用候选的 game-policy.json 拥有，闭合契约、归属、输入及结果身份见[应用发布策略 v1](application-release-policy-v1.md)。普通业务使用既有通用能力只改应用；协议新增能力单独升级发布器。准备工具、候选输入、产物等价与现场安全结论分别保留身份。

## 游戏执行清单 v2

游戏提交应同时包含 [执行清单示例](game-execution.example.json) 对应的 `release/publisher/game-execution.json`、应用策略 game-policy.json、插件 game.json 和本次影响评估。游戏插件 game.json 必须在 coverage 中将 release/publisher/game-execution.json 映射到负责校验它的单元，并在该单元 inputs 中纳入清单。未映射时 Source 会以 UNMAPPED_PLUGIN_CHANGE 阻断，发布器不代为登记。示例适用于在线切换、带迁移和启动签名检查的场景。只有在目标提交已可从本地 Git 对象库读取、且 SHA 与 origin 的指定完整分支头完全一致时才允许生成计划。清单不接受命令、凭据或远端地址。

默认来源仍为 origin/master。游戏其他分支须显式提交 gitBranch 为 origin/分支、gitCommit 为 40 位小写十六进制 SHA、boundary 为 before-production 或 production。只匹配 origin 唯一地址下精确 refs/heads/分支，不接受本地跟踪引用代替远端证据。gameSource 包含 gitBranch、gitCommit、candidateTree、originSha256、boundary。gameSourceDigest 是以上字段加 baseline 的规范化对象 SHA256。摘要只用于一致性检查，不授予权限。

完整计划和执行复核同一来源，任务使用同仓库的受管分离工作树，逐步核对锁、HEAD、索引及跟踪文件。Source 命令同时传入 `--commit`、`--git-branch`、`--game-boundary`、`--game-source-digest`。即使外层选择 production，插件自身仍止于 before-production。文档和单元回执按摘要隔离，报告须带回来源、摘要、基线、候选提交与树。生产前停止或正式写入前复核远端和生产基线。写入后漂移进入恢复复核，禁止自动换版。

- gatewayProbePath 是游戏指定的单一公开资源路径，必填，如 /sw.js。以 / 开头，最长 512 字符，分段只用 ASCII 字母、数字、下划线、连字符和非段首的点，禁止连续点、空段、编码、查询串和片段。不得填写源站地址、/assets 路由前缀或哈希参数。每个网关都从最新线上 TSV 的第四列精确匹配唯一条目，使用该网关的哈希。旧清单缺失声明时拒绝，不推断首行或备用资源。
- 执行清单 version 必须为 2，插件自身仍使用 release-plugin/v1。baseline.commit 必须替换为游戏资材指定的真实生产基线完整 SHA，示例中的 40 个 a 仅作占位。发布器只核对与最新完整部署记录及验收证据的一致性，不会回退选择其他提交。控制台的“最新提交”在正式预览时解析并锁定，执行请求仅携带该完整 SHA。预览、变更分析和执行资材的提交必须一致。指定远端分支头漂移时停止并重新预览，禁止自动换版或重试。首次写入前再次核对该基线、检出提交和指定远端分支头。
- admission.direction 支持 forward，modes 声明授权的 image 或 deploy 模式，guards 按给定顺序执行 cutover-contract、jpa-schema、database-impact 三项安全核对，checks 必须与影响评估中 requiredChecks 的键集合完全相同，含适用的插件单元。冲突或缺失即阻断，不能靠发布器替应用追加。
- scope.paths 和 prefixes 声明运行路径及目录，迁移目录必须覆盖。baseline 指定完整部署的成功状态与完成步骤。keys 要求 completedStepKeys，keys-or-summary 仅允许旧记录缺少该字段时按 stepSummary 中的 done 读取。最近一次部署证据不完整或存在更新的未恢复记录时阻断。
- prepare 加 image 或 deploy 决定执行顺序。cutover 可为 online、technology 或 codegraph，standby 指定待命要求。rehearsal 为 null 时禁止演练，指定 rehearse-game-static-assets 时只能用于隔离演练。无迁移时同步移除迁移兼容和应用步骤及对应的检查声明，无签名契约时同步移除启动检查及其 marker。必须满足执行器的固定安全约束，不能省略源验证、后端打包、镜像身份、适用的迁移、备份、部署前检查和最终验收。未知、重复、越过写入边界或能力不匹配的声明阻断计划。
- results 只支持示例中的命令、插件协议、状态和停止策略。markers 按步骤指定输出行首唯一的成功标记，切换与运行验收均需提供。插件另行核对候选前缀结果。写入开始后失败或取消按 RECOVERY_REQUIRED 保留现场，不自动重试或回滚。写入前中断按 interrupt 记录。发现旧暂停重试凭据时禁止改走其他部署路径。历史保留实际提交、生产基线、准入门禁、声明步骤、清单 SHA-256 和完成步骤。论坛不读取游戏执行清单。

### 双网关预置的传输契约

应用在镜像 /frontend-assets/manifest.tsv 声明全部公开资源。每行按制表符分隔 20 位小写公开摘要、64 位小写 SHA256、十进制字节数、唯一的绝对公开路径。公开摘要为完整摘要前 20 位。对象位于 objects/{公开摘要}/assets{公开路径}。拒绝链接、空段、点段、连续点、反斜线、控制字符、百分号、冒号、查询和片段。发布器不筛选文件类型，也不增加应用检查或更改执行清单。

stage 和隔离演练使用相同传输实现。SSH 逐端读取历史对象完整实际摘要，两个清点都成功后才传输。正文按清单顺序仅保留每个缺少的完整摘要的首份，使用 gzip 串流，不接受包内路径。独立发送原始清单，远端复核清单、包和逐文件摘要，以不可覆盖方式安装，再复验全体对象并原子创建 manifests/{tag}.tsv。同标签仅允许相同清单刷新时间。历史对象和其他版本保留。原 gateway_static_stage=PASS 和演练标记不变。gateway_static_delta= 后接每网关一行 JSON，随正式 plan.steps[].logs 和历史 stepSummary[].logs 保存，仅供审计。

### 已切换游戏的末步恢复协议 v1

[恢复声明、签章接口与应用接入规范](../tasks/game-recovery-review.md)定义独立的 game-recovery-declaration/v1 与 game-recovery-reference/v1。仅支持旧静态交付末步。字段可解析仅代表材料可读。真实执行另需原始签章、受信现场采集器、固定旧 Git 输入和独立授权。裁决回执不改变执行 v2 的普通成功状态或历史。下一计划仅接受声明原字节、裁决引用、已恢复基线、最新影响评估和未执行迁移全部匹配的部署。

### 20261215 独立补验裁决的适用边界

本次已切换且仅静态交付末步失败的事故，按用户明确授权使用[手册](../release-plugin-handbook.md)的本机一次性登记，免用上一节的签章、采集和两个恢复 JSON。独立报告须覆盖两网关各 cold、warm、steam，允许 launched 未观测到首层。它仅补足这一步，不能证明完整包装器执行、镜像来源、数据库事务或代替现场门禁。

独立状态 RECOVERED 与原始 RECOVERY_REQUIRED 并存。游戏 master 仍须在 game-execution.json v2 以 baseline.commit 明确指定登记的完整提交，baseline.status 沿用 EXECUTED，completed 各项须有原完成证据或本次末步补验。独立更新 release/release-impact.json，game.json 的 migrations 只按依赖顺序列出相对该基线的全部新增迁移，先核实未执行。禁止改写旧文件和更名复用旧哈希。正式部署首次写前复核并消费一次。无自动选版、重试或降级，其他事故保持原门禁。

## admin 独立目标 v1（待联调）

后台和游戏使用同一应用 Git，分别选择目标、版本和基线。注册入口为 release/publisher/admin.json，pluginId 为 hospital.admin，target 为 admin。执行声明为 release/publisher/admin-execution.json，影响评估为 release/release-impact.json 中的 targets.admin。参考 [插件](admin.example.json)、[执行声明](admin-execution.example.json)、[影响评估](admin-impact.example.json)。这三份文件描述小型夹具，应用必须换成实际输入、检查和运行参数。applications/targets.json 和应用拆分说明仅供归属复核。

执行声明采用闭合字段，version 为 1。scope 的 owned、shared、other 均含 paths 精确路径和 prefixes 目录前缀。路径必须唯一归属，未映射或冲突时报错并指明文件，重命名两端分别检查。other 只表示本目标忽略。owned 和 shared 的在树文件须全部进入 Source 单元 inputs，包含打包入口、依赖、检查文件与两份声明。每个变化通过 coverage 映射，插件清单变更沿用 v1 元数据选择。影响评估文件本身不计入 coveredRuntimePaths。示例将该文件映射给检查单元，实际接入时可沿用文档静态检查。后台当前仅支持 source 单元。现场核验由 runtime 的 service、image、port、health、status 和 assets 声明。业务验证如需要额外现场协议须先扩展后接入。

隔离首次演练显式声明 firstInstall 和 fixture 均为 true，baseline 为 null，rollback 为 remove-new-admin-on-health-failure。发布器核对无后台正式历史、环境 noHistory 为 true、previous 为 null、独立授权比较提交为候选祖先。首次按完整目标输入和本次归属变化取并集，全部进入覆盖评估和选择。未获独立正式首装授权时继续阻断，不允许以游戏、演练或手填记录补基线。后续 firstInstall 为 false，baseline 写 last-admin-success 或上一成功完整提交。环境必须锁定同一后台提交、旧镜像名及 ID。失败策略可显式选 stop 或 previous-admin-on-health-failure。历史中断或待恢复需要人工核实。

steps 顺序见模板，requiredChecks 精确包含这些步骤及入选 Source 单元，逐项说明理由。回滚是条件分支。无迁移时 database 为 none。有迁移时仅允许后续版本，脚本在 owned 范围且为本次变更，插件 migrations 按执行顺序列出，database 为 exclusive-ledger-forward-only，在 admin-preflight 后插入 admin-migrate 并登记影响评估。共享库脚本仅交给一个目标，另一目标不得再声明执行，环境须确认唯一执行者和共享账本。禁止恢复共享库快照。未落实跨目标互斥前不得授权迁移。

后台在 Source 成功后按 build.maven 数组执行，末尾追加 -DskipTests，制品、Dockerfile 和根上下文按模板锁定。后台管理模板、编辑器和 /admin-assets/ 随镜像交付。公共物品图及 /img/store-item-icons/ 是共享读取路径。过渡期 combined 仍消费的旧后台资源必须保留游戏影响。共享输入按两个生产基线分别评估，禁止连发。游戏继续用根 Dockerfile，协同验收前维持 combined，后续显式 GAME_ASSEMBLY=game 时两阶段必须一致，产物 applications/hospital-game/target/hospital-game.jar。后台不传该参数。

## 游戏镜像类与资源归属

游戏提交在 release/publisher/game-policy.json 的 catalog.imagePaths 声明实际装配。旧数组使用平铺路径。新布局必须使用[闭合对象示例](game-image-paths.example.json)，按[应用发布策略和兼容矩阵](application-release-policy-v1.md#镜像归档与兼容矩阵)声明 top、nested、absent 和 classSource。保留 application-release-policy/v1 和原 validate-game-image 步骤。

独立游戏装配由游戏方确认实际产物。将 ForumSsoController 和 ForumSsoDatabaseUpgradeService 列在 top，将 CatalogDatabaseUpgradeService 和 ForumProvisioningService 按实际相对路径列在共享库 entries。classSource 与 Catalog 所在的 jar 选择器一致。独立装配的后台控制器和模板逐项列在 absent，不能沿用平铺策略中与之冲突的必需项。发布器按候选读取，不根据仓库结构或装配名称推断归属。


### admin 正式首装扩展

[离线请求、执行声明、环境授权和动作回执样例](admin-first-install.example.json)使用虚构身份。应用沿用 v1，firstInstall 为 true，baseline 为 null，fixture 为 false，database 为 none，插件 migrations 为空数组，rollback 固定为 remove-new-admin-on-health-failure。影响声明 databaseImpact 为 none。独立授权 comparison 必须是候选严格祖先，只参与归属比较。生产基线保持 null。覆盖全部 owned、shared 和插件输入，叠加实际归属变化，预览和 Source 重算必须选中全部后台单元。不得继承游戏或演练版本。

仅正式首装扩展 admin-environment/v1，增加 firstInstall 为 true、tree 为完整 Git 树、image 为 hospital-admin 加冒号和授权 tag、topology 为下表的封闭对象。mode 为 production，noHistory 为 true，previous 与 migrationOwner 均为 null。candidate 必须精确等于远端 master，runtime 同执行声明。driver 和授权由安装环境独立保护，校验 driverSha256。镜像构建绑定本次制品 SHA256 和授权镜像名，后续使用实际不可变 imageId。

仅正式首装的 admin-action/v1 请求增加 firstInstall 为 true 和 topology。admin-preflight 在原有 evidence 上增加 instanceAbsent、residueAbsent，均必须为 true，previous 必须为 null。admin-deploy 在环境互斥区内重新探测实例、残留、镜像及以下八项，全部通过才可原子排他创建，禁止替换或复用已有实例。其 evidence 增加 exclusiveCreated 为 true，deploymentId 精确等于该动作 requestId。两步 evidence 都必须独立提供 topology，字段值逐一为布尔 true。缺失、额外或不符均阻断。驱动须根据受保护的现场事实采集，禁止照抄请求。

| topology 字段 | 必须核实的现场事实 |
| --- | --- |
| sameExistingEnvironment | 后台与游戏使用同一既有环境 |
| separateContainers | 后台独立容器，不替换或改写游戏容器 |
| internalNetwork | 通过内部网络访问数据库和内部资源 |
| sameDatabase | 连接游戏正在使用的同一数据库 |
| requiredResourcesReachable | 从目标网络可访问所需共享资源 |
| noNewEnvironment | 未新建整套环境 |
| databasePortsPrivate | 不公开数据库端口 |
| resourcePortsPrivate | 不公开内部资源端口 |

admin-health 请求和 evidence 增加部署返回的 deploymentId。admin-rollback 沿用该 ID 和 removeNew 为 true。驱动撤销前须原子核实本次创建归属和镜像，仅允许移除该新增实例，回执确认 absent 为 true。只有完整 PASS 信封中服务、镜像、端口、路径和部署身份全部匹配且 HTTP 状态明确为 400 至 599 才按声明撤销。PASS 表示完成探测，健康通过另需命中声明的成功状态。超时、中断、取消、错配、状态不明均停止人工复核。样例中撤销回执属于独立的 503 分支，不能接在成功路径后执行。

### admin 首装无执行权预览

仅用于首装材料核对。[合成报文](admin-first-install.example.json)中的 readOnlyPlan、readOnlyMaterial、readOnlyResponseFields 分别为完整请求、独立材料和响应关键字段。不得把样例当作授权或现场记录。

* 仅 POST /api/plan，无查询参数。严格七字段为 releaseTarget 取 admin，adminFirstInstall、adminReadOnlyPreview、includeStackDeploy 均为 true，dryRun 为 false，gitCommit 为远端 master 的完整提交，appTag 为材料指定版本。dryRun 区分应用夹具，执行权由独立协议隔离。拒绝路径、驱动、历史、环境覆盖、摘要及其他字段。
* 服务进程只从 RELEASE_PUBLISHER_ADMIN_PREVIEW 指定的规范绝对路径读取独立受保护的普通文件。协议 admin-preview/v1，mode 为 read-only。其余封闭字段沿用正式首装材料，含 firstInstall、target、candidate、tree、comparison、tag、image、runtime、previous、noHistory、migrationOwner、topology、driver 和 driverSha256。驱动仅按路径读文件核对摘要，不启动。材料和驱动均不得由应用提供。禁止与 RELEASE_PUBLISHER_ADMIN_AUTHORIZATION 同时配置用于正式后台操作。只读模式不回退到正式授权，正式授权也不接受预览材料。
* 按相同候选、严格祖先、全量输入、影响声明、历史、占用和八项拓扑声明检查，保持 baseline 为 null。校验任务及更新锁空闲，不获取写锁，不建立任务和发布工作树，不运行 Source、驱动或现场探测。响应协议 admin-readonly-plan/v1，executionAllowed 与 siteVerified 均为 false。返回步骤名、输入、检查、声明的拓扑和身份供人工核对。adminReadOnlyDigest 以 readonly-v1: 开头，摘要域为 admin-readonly-plan/v1，覆盖独立材料、原历史数组、候选、执行声明及检查。响应不提供 adminPreviewDigest、执行配置和授权摘要。
* 只读请求、响应和摘要均不得交给 /api/execute。移除标记、改写摘要名或去掉前缀不产生执行权限。正式首装仍要求独立执行授权和新取得的正式预览摘要。升级须有后台成功基线，演练须有独立夹具。不得把预览当成授权、现场验收、接管或切流证明。

### 首装对早期历史的只读识别

仅在首装检查中，对完全没有 releaseTarget 键的记录核对历史生成器。7329fbf 引入历史，30b8ac7 增加计时，ae6085d 增加提交和逐步摘要，ff52cf9 引入多目标。只接受对应封闭结构，原对象保留在原数组位置，不加目标、不改写、不删除、不建立基线。不能按日期、版本或记录数量放行。

共同证据包括 EXECUTED、dryRun 为 false、规范创建时间与版本组成的 id、8 或 10 位数字版本、精确镜像 hospital-backend 加冒号和版本、C:\workspace\hospital-backend、完整步数与部署开关、原生时间和来源字段。8 步只认 master 最新提交、无部署、最慢步骤为编译应用产物、原生 12 条日志含状态、短提交、获取和更新命令及匹配的 Git 输出。9 步无部署，14 步追加 SSH、编排、部署和运行核对。两者均需完整提交、匹配的 8 位短提交、全部 done、步骤顺序、动作类型、耗时及精确 Docker 构建命令一致。未知格式或冲突停止，不推定为游戏。原生结构识别不能代替受保护历史的来源和完整性管理。

### 受管正式首装绑定与独立拓扑范围（默认关闭）

仅供离线核对。[合成样例](admin-first-install.example.json)中 installBinding 是安装根 .service/admin-first-install-8787.json 的完整结构，installTopologyV2 只表示可选 topology 对象。示例值不授予权限。不得提交实际材料。

绑定文件只接受 authorizationFile 和 authorizationSha256。前者为受保护的规范外部绝对路径，后者为授权文件原始字节的 64 位小写十六进制 SHA256。授权仍为 admin-environment/v1，必须明确 production、admin、firstInstall 和 noHistory 为 true，previous 和 migrationOwner 为 null。沿用原双重候选核对、全量输入、database 为 none、migrations 为空数组、排他创建、健康及撤销要求。此绑定不能用于演练、只读、升级、其他目标或授权路径覆盖。

原 topology 为不含 scope 的封闭八项，含 databasePortsPrivate 为 true。原有预览、夹具和非绑定入口只接受原契约。仅独立受管正式首装的已固定授权可显式将整个 topology 替换为以下封闭对象。禁止自动选择、降级、字段混搭、值未知或把未通过的旧全机端口检查记为通过。

| 字段 | 要求 |
| --- | --- |
| scope | 精确为 admin-install/v2 |
| sameExistingEnvironment、separateContainers、internalNetwork、sameDatabase、requiredResourcesReachable、noNewEnvironment、resourcePortsPrivate | 保留原七项含义，逐项为 true |
| databasePortsUnchangedAndPrivatePath | 后台仅经既有私网路径访问数据库，安装未新增数据库端口发布。必须为 true，不能据此证明全机数据库端口私有 |
| authenticatedSameDatabase | 在目标网络通过认证确认是游戏同一数据库，必须为 true |
| hostNetworkUnchanged、accessControlsUnchanged | 主机网络、访问控制均未修改，逐项为 true |
| beforeSha256、afterSha256 | 同口径安装前后快照各自的 64 位小写十六进制 SHA256，必须相等且匹配批准值 |

授权预先固定既有状态摘要和预期不变的结果摘要。环境方定义并保留稳定排序、无时间戳或凭据的快照，包含既有数据库身份与私网访问路径、数据库对外发布映射、主机网络及访问控制。驱动每次独立采集，不得复述请求。admin-action/v1 预检在只读核验前后分别采样；部署在互斥区内创建前复核，创建后再次采集并独立验证认证和同库。公网、身份不明、缺证或任何变化均阻断，不允许修改旧环境、主机网络、端口或访问控制来满足声明。发布器不新增现场网络探测。

请求和两步 evidence 仍使用 topology。发布器逐项比对完整授权和回执，deploymentId、健康与撤销门禁不变。受管历史 adminReceipt 保留 installationDigest（授权文件原始摘要）、authorizedTopology、preflightTopology 和 deployTopology，成功基线校验再次比对。两个版本均不得从一项通过推定另一项通过。

受管正式首装的独立授权顶层另须包含 expiresAt，格式为 UTC YYYY-MM-DDTHH:mm:ss.sssZ，纳入原始文件摘要。示例 installAuthorizationFields 仅展示新增字段，示例时间已过期。绑定仍仅有两个字段。Node 启动、计划、执行及每次授权复核均须早于到期时间，部署调用前再次检查。到期不续期、不自动重发，已发出的动作不会被强行中断，写入后复核失效时保留占用并人工复核。授权窗口须覆盖健康、回滚及登记。未绑定的 v1 授权不增字段。

### 后台正式镜像回执一致性

同一不可变 imageId 的 jarSha256 必须一致。发布器对当前保留的全部后台正式成功回执建立对应关系，包括早于最新基线的记录。只计入 admin、dryRun 为 false、EXECUTED、完整部署及健康成功的 production 后台回执。不同镜像 ID 独立核对，同 ID 同摘要可重复，版本号等原门禁仍有效。未决记录继续按原规则阻断。无新增协议字段或驱动动作。

## 独立后台站点执行协议 admin-execution/v2

[离线对接示例](admin-source-v2.example.json)是字段集合。各段分别放置，不能把整个示例作为授权或应用声明。示例入口和端口仅用于展示，实际由应用声明，示例授权已过期。v1 保留原路径、字段、校验与回滚。v2 只支持明确配置的独立源，不自动识别或降级。

### 应用提供的三个文件

* 将 plugin 放入 release/publisher/admin.json。沿用 release-plugin/v1，target 为 admin，migrations 为空。每个单元只含 id、phase、requires、inputs、run。仅 source 阶段，能力恰为 engine-context@1 与 node-test@1，run.kind 为 node-test，protocol 为 tap-v1，超时 1 至 3600 秒。入口必须属于本单元输入。所有候选文件含声明和影响文件必须各自命中唯一 coverage 规则，规则指定的每个单元都须拥有该文件。只允许当前树存在的路径与有效前缀。所有声明的检查交给固定驱动，发布器不导入应用模块或执行 npm、Maven、任意脚本。驱动必须在独立沙箱内完成受信检查，无法隔离时拒绝，不能在发布器宿主上执行仓库命令。
* 将 execution 放入 release/publisher/admin-execution.json。protocol 为 admin-execution/v2，target 为 admin。baseline 为上次同源成功的完整提交，显式首装才可填 null。steps 必须按示例逐项声明六个受限动作，不补步骤、不接受命令字段。build.kind 为 site-archive，artifact 为未纳入 Git 的单个非空 .tar.gz 归档，dockerfile 为已提交文件，二者都位于 context 子目录。路径均从工作树根起算，只允许字母数字、下划线、点、短横线及目录分隔符 /，不含空段、上级路径、链接、设备名、Git 控制路径或大小写别名。只允许普通 Git 文件，禁止子模块。runtime.service 固定 hospital-admin，port 为 1 至 65535，health 为站内绝对路径，status 为 200 至 299。database 仅 none，rollback 仅 stop。此版本不支持迁移、跨源恢复或自动回滚。
* 将 impact 放入 release/release-impact.json。每次提交更新 assessmentId，首次覆盖除影响文件外的整个树，后续覆盖同源基线到候选的实际差异，含删除及重命名两端。databaseImpact 为 none。requiredChecks 精确包含六项固定步骤和所有单元 ID，不得遗漏或重复，原因按现有标准填写。发布器按授权提交读取 Git 对象并复核影响评估。以上声明不接收运维路径或驱动参数。

### 固定驱动的 admin-action/v2

运维预置独立受信 .cjs，发布器按授权摘要核对，以当前 Node 直接运行，cwd 为独立分离工作树。单次 300 秒，标准输出不超过 65536 字节。stdin 一份 JSON，每步包含 protocol 为 admin-action/v2、随机 requestId、action、target 为 admin、mode 为 production、commit、tree、sourceId、image、previous、firstInstall、topology、build、runtime、planDigest。image 为 hospital-admin 加冒号和授权 tag。sourceId 为授权 origin 精确 UTF-8 字符串的 SHA256。仅 admin-source 另带 plugin。制品、镜像、部署生成后后续请求依次带 artifactSha256、imageId、deploymentId。无 shell、包管理器参数、授权文件或请求侧路径。

stdout 只返回 JSON，精确回显 protocol、requestId、action、target、mode、commit，另有 state 为 PASS 和以下 evidence 对象。字段不得增减，失败应非零退出，禁止输出凭据。驱动须独立验证实际结果，不能复制输入代替测量。所有 SHA256 均为小写 64 位十六进制，imageId 为 sha256: 后接同格式摘要。

| action | evidence 精确字段与语义 |
| --- | --- |
| admin-source | sourceId、tree、manifestDigest、checks。manifestDigest 为 plugin 对象递归按键升序后 JSON.stringify 紧凑 UTF-8 的 SHA256，数组保序。checks 按 units 顺序逐项返回仅含 id 和 state 为 PASS 的对象 |
| admin-package | artifact 为声明路径，artifactSha256 为归档原始字节摘要。沙箱只可导出这一文件，不得留下依赖目录或修改源码 |
| admin-image | image、imageId、artifactSha256。使用指定上下文与 Dockerfile 在隔离环境构建，核对实际镜像及其制品，不得在宿主执行 Dockerfile 指令 |
| admin-preflight | previous、topology、backupReady 和 ledgerClean 均须核实，后两项为 true。首装另须 instanceAbsent 和 residueAbsent 均为 true |
| admin-deploy | deploymentId 等于本步 requestId，另含 topology、exclusiveCreated、imageId、artifactSha256。exclusiveCreated 与 firstInstall 布尔值一致。部署前在互斥区复核，首装排他创建，升级只替换 previous 指向的同源实例 |
| admin-health | deploymentId、imageId、artifactSha256、service、port、health、status。以实际运行实例和实测 HTTP 结果核对声明 |

topology 使用前述八项或显式 admin-install/v2 完整证据结构，预检与部署各自验证。归档解析、镜像内制品核对和现场事实由受信驱动负责。处理归档须拒绝绝对路径、逃逸、链接和设备条目。发布器不会解包，检查工作树文件集合、Git blob、归档字节与逐步回执。正式 admin-release/v2 使用 artifactSha256，不伪造 jarSha256。同一不可变镜像在留存正式成功记录中的摘要必须一致。健康不符、身份不明或写入后失去证据均进入人工复核。

## 既有后台独立源交接 reviewed-handover/v1

[完整字段示例](admin-handover.example.json)配合[独立源三份声明](admin-source-v2.example.json)使用。示例已过期，公钥、签名和证据为无效占位值。仅适用于既有服务。普通 v2、首装和 v1 不享有交接权限。无自动覆盖、迁移或回滚。

**候选与审批。** 新源 execution.baseline 必须精确为 reviewed-handover/v1，沿用原六步、禁止迁移、rollback 为 stop。新仓无旧仓 Git 祖先，影响评估覆盖候选整树，排除 release/release-impact.json 自身，插件仍覆盖全部输入。普通 HTTP 请求及本机持有证明不变。受保护 admin-environment/v2 授权增加 handoverId，firstInstall 为 false，previous 为旧运行实证的 service、environment、instanceId、imageId、artifactSha256，不能拿旧提交或标签推定。imageId 为不可变 sha256 标识，旧制品摘要取运行实例真实文件。

**独立信任文件。** 另由可信运维固定 trust 的路径和原始 SHA256。approverKey 与 observerKey 为不同的 Ed25519 公钥，DER SPKI 标准 Base64，collector 是外部受保护 .cjs，collectorSha256 为原始摘要。签名消息为对象递归按键升序、数组保序、JSON.stringify 紧凑 UTF-8 的 SHA256 小写十六进制字符串的 64 个 ASCII 字节。用 Ed25519 直接签名，signature 为 128 位小写十六进制。审批签 approval，实测签 body。两把私钥均不得进入应用、发布器材料、执行驱动或 HTTP。独立采集器应由受控签名服务持钥，只对真实观测签名。不得由发布驱动提供实测结果。

| approval 字段 | 必须精确绑定的事实 |
| --- | --- |
| protocol、id、reviewer、issuedAt、expiresAt | 协议名、与 handoverId 相同的独立随机 32 字节十六进制值、审核人标识、UTC 毫秒起止时间。起点含、终点不含，另验当前授权有效期 |
| authorizationDigest、sourceId、candidate、tree、image、artifactSha256 | 授权文件原始 SHA256、origin 字符串 SHA256、新仓完整提交及树、完整镜像标签、部署前已独立核定的归档原始 SHA256 |
| previous、retiredDriverSha256、collectorSha256、observerKey | 旧运行五项身份、退役驱动摘要、独立采集程序摘要和公钥。采集器、新驱动和退役驱动摘要互异 |
| historyDigest、historyBytesSha256、markerDigest | 完整原始历史数组的规范摘要、原始文件字节摘要、旧首装占用文件原始摘要。无占用必须为 null，有占用必须关联已完成的正式首装预览 |
| decisions | 按原数组顺序逐条列出所有正式后台 v1 记录。id 与 status 保持原值，recordDigest 为整条记录规范摘要，disposition 为明确处置，evidenceSha256 为独立复核材料原始摘要。每份非空材料与 trust 同目录，文件名为该摘要加 .review |
| conflicts | 按镜像首次出现顺序列出全部矛盾。统计旧正式记录中每个已知 imageId 的 jarSha256，再纳入 previous 的运行制品摘要。每个多摘要镜像对应一个对象，digests 去重并按升序排列。无冲突也必须给空数组 |

处置值逐条固定。EXECUTED 为 retired，ERROR 和 CANCELLED 为 verified-no-pending，RECOVERY_REQUIRED 为 resolved，ROLLED_BACK 为 verified-restored。后续成功不能消除早期未决。缺少独立处置证明、未知或在途状态、INTERRUPTED、无成功历史、标识重复、来源不清、冲突漏项均拒绝。旧镜像与旧运行实例镜像的全部 ID 禁止作为新源镜像复用。受审历史只作为隔离证据，不充当部署基线。

**独立运行采集。** 计划仅做静态核对。执行时，在 Source 前、部署前和健康后分别以 before、deploy、after 调用独立采集器。Node 直接启动，工作目录为采集器所在目录，不传授权、驱动参数、预期镜像、预期制品、实例或凭据。stdin 为示例 observationRequest，approvalDigest 为 approval 的规范摘要，challenge 为每次新生成的 32 字节随机十六进制。stdout 仅含 body 与 signature，限 16 KiB，15 秒。body 回显 protocol、approvalDigest、phase、challenge，另含 observedAt、runtime、deploymentId。时间须在本次调用窗口和批准期内。前两次 runtime 严格等于 previous 且 deploymentId 为 null。末次要求相同环境与服务、不同的实测实例、实际新镜像 ID、核定新制品摘要及本次部署身份。采集须直接读取受控运行环境，缺少独立身份、不可读取制品或多实例不明确均失败。自报 PASS 无效。

**部署约束。** 仅交接的 admin-deploy 输入新增 guard，含 approvalDigest、完整第二次签名响应的规范摘要 observationDigest 和 expected 旧运行五项身份。新受信驱动必须在环境互斥区内对真实当前实例逐项比较后才可替换，漂移时拒绝。部署 evidence 额外回传相同 guard。新制品必须与预核定值相同。成功 admin-release/v2 回执另含 handover.approvalDigest 和按序三份 observations。后续同源升级恢复普通提交基线，仍校验交接边界、原始档案、签名和同源前序链，不会重新赋予跨源权限。

### 独立后台无数据库拓扑 admin-api-only/v1

仅 admin-environment/v2 可显式选择以下封闭对象，适用于已审交接与后续同源发布。原八项和 admin-install/v2 完整声明仍可用。v1 不接受此对象，禁止拼接旧字段、缺项、真值转换或自动回退。

```json
{
  "scope": "admin-api-only/v1",
  "sameExistingEnvironment": true,
  "separateContainers": true,
  "internalNetwork": true,
  "noNewEnvironment": true,
  "resourcePortsPrivate": true,
  "databaseAccess": false,
  "apiAvailabilityRequired": false
}
```

执行声明 database 与影响评估 databaseImpact 均须为 none，插件 migrations 为空。不得连接数据库或将游戏、API 可用性作为前置条件。保留本站的健康检查、目标隔离、备份、账本和部署身份门禁。驱动在 admin-preflight、admin-deploy 分别核实并返回与授权完全相等的 topology。admin-release/v2 留存 database 为 none 及两次拓扑回执，后续选取基线时检查历史中的正式 v2 成功记录，包含已审交接边界。旧拓扑的既有回执不要求补写新字段。更改授权需重新固定原始摘要，交接须重新审批，禁止修改已有签名或历史。

[交接示例](admin-handover.example.json)的 authorization.topology 和 binding 展示此格式。示例为无效离线占位材料，binding 单独存放，禁止把整份示例作为授权。

### 受保护 8787 的独立后台协议

固定安装 C:\Program Files\RHospitalPublisher。GET /api/version 增加 protectedRuntime 数字 1 和 adminBinding 枚举 none、plan、execute。该值仅表示已装载的材料，不能代替实时复核。无字段的版本不支持本流程。原非保护布局继续使用原协议。

计划仅允许本机直接 POST http://192.168.20.218:8787/api/plan，Host 与端口一致，Content-Type 为 application/json，不带查询串、浏览器来源、代理头或执行证明。正文恰好六项。releaseTarget 为 admin，adminProtocol 为 admin-execution/v2，gitCommit 为核准的独立源完整 master 提交，appTag 为授权 tag，dryRun 为 false，includeStackDeploy 为 true。后两项描述正式候选，计划请求不会启动驱动。禁止通过 changes 或摘要视图代办。响应核对协议、目标、提交、标签、config.sourceId、config.tree、影响评估、步骤及 64 位小写十六进制 planDigest。任何漂移停止。仅计划的调用者不需要持有授权原文。

固定 .service/admin-v2-8787.json 保持原四字段，authorizationFile、authorizationSha256、trustFile、trustSha256。两份独立外部文件以原始字节核对，不可来自应用或安装目录。此绑定只开计划。执行仍要求既有本机调用、原始授权证明、完整计划复算、操作锁、交接签名和部署实证。受保护模式另须独立核准的 .service/admin-execute-8787.json。只接受按 protocol、commit、bindingSha256、planDigest、expiresAt 顺序的紧凑 UTF-8 JSON，无 BOM 和尾换行。protocol 固定 admin-execute/v1，commit 为运行发布器完整提交，bindingSha256 为四项绑定文件原字节 SHA256，expiresAt 为含毫秒的 UTC ISO 时间。执行请求仅在六项上增加 planDigest。工具不签发任何材料。执行审批失效、缺失或不匹配均不可执行。安装及维护边界见[运行手册](../protected-runtime.md)。
