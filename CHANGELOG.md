## 2026-12-15 游戏网关前置探测

- 游戏执行清单 v2 必须声明 gatewayProbePath。发布器按每台网关最新清单唯一匹配指定路径，保留内容哈希、TLS、响应来源、类型及服务工作线程作用域核验。缺失、歧义或探测失败立即停止，不换样或重试。

## 2026-11-26 游戏正式发布顺序

- Meelok 迁离游戏主服后，删除游戏发布中的 Meelok 状态检查、停机和恢复，以及依赖 Meelok 的资源准入路径。游戏切换前继续检查实际可用内存。

- 发布器在同机主生产源站切换游戏前暂停 Meelok。游戏通过最终验收后按快照恢复 Meelok。切换状态未知或发布器中断时保留快照待核对。游戏资材继续只声明游戏自身事项。

## 2026-11-24 游戏资材范围纠正

- 游戏资材仅声明游戏候选、迁移及检查。撤销游戏资材和新发布计划中的 Meelok 状态与维护、容器清理和灾备镜像轮转能力。保留内存准入和历史任务恢复。

## 2026-11-24 发布资材与网关边界

- 正式游戏计划按影响评估显式选择可选业务运行检查、同机维护、容器清理和灾备镜像同步。保留发布身份、资源准入、迁移、切换及恢复安全步骤。
- 静态资源浏览器验收与分发共用发布器的网关环境清单。V.PS 与 VMISS 由清单解析，移除 Riven 地址默认值。

## 2026-11-21 游戏发布基线与灾备镜像

- 依据已归档的现场补验，更正游戏 2026111701 的生产基线匹配，保留原始发布历史和严格影响评估。
- 游戏正式发布完成后，将生产健康实例的精确镜像同步到 GreenCloud 灾备机。校验归档与镜像身份后，定向清理同仓库的旧标签，仅保留本次镜像。灾备异常进入发布历史警告，已经完成的游戏发布保持成功。

## 2026-11-18 应用发布策略与准备工具边界

- 业务迁移、数据库审计、格式类、调度语义、启动探测及浏览器业务场景迁回应用候选策略。发布器以精确提交和拥有输入闭包执行通用检查，保留固定安全步骤、凭据、阶段顺序和恢复阈值。新增普通HTTP或Node业务检查无需修改发布器。应用准备工具提前检查结果协议、传递依赖、生产基线、迁移集合和类型化产物身份；只验证直接消费者，不操作线上游戏。

- 两仓源码与定向验收已交付，本机发布器已受控启用3bed315，核对UP_TO_DATE、空闲、历史记录保留及锁屏障完整释放。复用原验收，仅补启用现场核对，无游戏操作。

# 变更记录

## 2026-11-18 发布器身份修复启用

- 受控更新启用已验收441b4b3候选，核对运行版本、UP_TO_DATE、空闲及历史保留，游戏2026111701继续健康运行。管理员日志管道使用PowerShell7，避免Windows PowerShell5.1将Git进度stderr误作终止错误；复用七组验收，未重跑业务测试或游戏发布。

## 2026-11-17 发版资材与恢复身份

- 切换确认的瞬时SSH连接故障在原总时限内只读重试一次，持续无法确认时保留目标版本并要求复核；部署命令不重放，明确运行失败仍按原安全策略处理。
- 回滚兼容性检查使用备份已绑定的镜像摘要、配置ID和完整服务快照；上线前提前检查，标签或摘要漂移拒绝。实际恢复使用摘要固定的完整配置及服务版本并发保护，保持原备份和历史记录。
- 操作手册明确生产基线、迁移声明、源码及产物各自身份和构建证明变化后的等价核对，已有有效业务验收按输入复用。

## 2026-11-17 部署状态采样与历史归属修复

- 只读采样使用独立镜像配置ID，接受合法的标签引用及仓库摘要引用；检测采样期间服务或镜像身份变化，旧缓存重新采样。
- 当前部署状态与历史执行结果改为独立区域，采样失败附安全错误分类及上次成功时间，历史显示执行时间、首次失败步骤与允许公开的错误码，保留原记录。
- 状态采样及视图的既有回归登记为独立检查组，按实际消费者选择，不运行产品全量。

## 2026-11-17 控制台页签与按需详情

- 同一候选的计划源文件通过Git批量读取，请求内共享目录、启动契约、清单、编排和迁移内容。每次请求保留分支与准入核对，执行重新生成计划。

- 页面分为发布概览、检查与日志、发布历史。阶段操作直接定位具体步骤，详情只渲染当前步骤，长命令折叠，日志有界展示并可下载完整输出。
- 计划预览与后台任务提供摘要，选中后才读取对应详情；预览缓存固定容量和有效期，只服务查看，执行仍重新核对当前输入。相同进行中请求合并，旧响应与过期步骤响应拒绝，历史延迟加载。
- 界面测试归入独立控制台消费者，页面小改无需重复后端安全测试；真实发布与工作内核保持各自门禁。本批只使用隔离控制台验收，服务与生产动作由独立发布任务控制。

## 2026-11-17 Formal Plugin Consumer C2

- 中文发版插件标准和操作手册统一维护当前字段、能力与阶段支持、结果协议、工具上下文、拥有输入复用、迁移及生产授权边界；规范入口清除改造阶段待办，README和AGENTS要求今后统一执行。历史事故及任务证据保持原身份，文档变更仅做静态检查。

- 正式游戏及论坛Source使用应用清单和统一候选CLI，支持生产操作前停止、精确计数、必需单元与迁移声明核对。可信上下文可由仓库本地Git配置持久提供，显式来源冲突拒绝。清单修改包含显式拥有清单的消费者。
- 移除迁入应用的业务登记、专用验收模块和旧预检聚合，发布器原生门禁保持本仓库按影响选择。保留生产后端、数据库、镜像、备份、现场运行与回滚安全。源码交付与服务启用分别记录。
- 通用准入在业务执行与缓存读取前验证所选工具在受控环境中的可调用性，提前暴露解释器错误；文档识别包含证据PNG/JPG/JPEG，运行图片仍须声明覆盖。迁移声明与计划实际databaseMigrations逐项核对。


## 2026-11-17 Plugin Native Contract C1

- Add the committed generic candidate CLI, real staged-tree identity, dynamic document admission, explicitly granted local tools/images and locked dependency exports. Keep precheck/formal worker execution shared, strip ambient environment in nested Node children, and report scoped candidate PASS with exact counts. C1 is the producer handoff checkpoint; real server atomic switching and replaced legacy registry removal remain C2. No service activation, application check or production operation is included.

## 2026-11-17 Plugin Consumer Batch A

- Add an isolated release-plugin/v1 consumer, explicit release-context/v1 admission before cache, shared before-production Node execution, owned-input signed receipts and data-only fixture extension. Reuse the existing worktree fixture and bounded native checks. Publish producer fields and remaining tool/staged/server migration requirements. Existing server, application data and production are unchanged; source delivery does not activate the service.

## 2026-11-17 发布失败检讨与插件协议设计

- 记录20261117正式Source检查的上下文失配及预检查就绪判断缺口；明确发版方持有业务插件数据、发布器持有通用执行和安全能力，定义统一入口、上下文、回执复用及不增加日常重复测试的迁移验收条件。本轮仅完成调查与设计，运行代码和服务未修改，游戏发布未重试。

## 2026-11-16 关卡编辑器奖励页签检查

- 为编辑器奖励页签登记当前奖励与工作台叶子检查及实际模块依赖，保留共享机关消费者检查；未知路径继续拒绝，不依赖历史视觉回执。

## 2026-11-16 Source定向验证与专项分支

- 影响门禁支持独立codex专项分支及显式任务基线Source验证，固定已提交策略并复用真实输入绑定的检查结果。登记中秋、万圣节、生化建筑图片的逐路径尺寸及透明度检查，未知新素材须登记来源与预算；仅修改图片不牵连整套后端。正式候选增加源码影响检查并去重已覆盖Node测试，保留迁移、生产切换、健康、回滚和真实提交/远端检查。专项完成验收后合并master并删除开发分支。

## 2026-11-16 生化危机物品图标检查

- 登记物品1025图标、默认解析器、迁移和路由测试的独立检查归属；源码快照包括必要JVM编译闭包、所选目录测试的两张类路径素材及前端直接消费者，执行两个指定JVM测试类、图标路由与隔离PostgreSQL升级正反例。工具与镜像身份进入证据绑定，未改输入复用真实PASS；保留共享目录原消费者检查、未知路径拒绝和生产发布边界。

## 2026-11-14 菌落正常启动独立检查

- 发布评估可选择独立的verify-bacteria-normal-startup，仅执行现有正常启动与退出确认叶子，避免引入无关盖板验收；保留精确合同、未知及遗漏拒绝、重复去重和生产安全门禁，并覆盖独立选择与失败隔离反例。

## 2026-11-14 JPEG运行证据

- 文档门禁识别docs/evidence下真实jpg/jpeg证据，以二进制起止签名校验替代文本编码读取；保留未知格式及运行素材路径拒绝，补齐选择去重、伪装和截断反例。图片实际解码与视觉验收仍由对应功能证据负责。

## 2026-11-14 与非门类型提示检查

- 既有冻结编辑器叶子覆盖Editor中的块类型提示及真实渲染行为回归，正式关卡检查登记同一测试；保持重复去重、未知输入拒绝与无关功能隔离。

## 2026-11-14 手机医院入口检查

- 医院HUD当前行为叶子补齐可收起手机入口的源码、菜单状态与生命周期、触屏几何反例、原入口权限及场景焦点检查，显式绑定既有pngjs和读取素材；正式HUD检查加入同一检查集合，保持发布安全门禁及既有预算。
- 补齐生化人物生成源图的精确输入归属，为本次合成及只读证据工具登记独立30秒语法检查；图片与历史运行回执继续按各自用途保存。

## 2026-11-13 生化人物背光输入补齐

- 生化交换演出叶子覆盖重制人物前景、背景合成及按需加载输入，增加主体保护与正常场景集成检查，显式绑定既有pngjs锁定依赖及测试读取的楼层PNG字节，保留60秒预算和原发布安全门禁。

## 2026-11-13 冻结块编辑检查

- 登记冻结块示意图编辑及多块原子应用的独立当前行为检查，覆盖同列多块、重复修改、解除、重入、无解拒绝和身份校验；正式设计器检查包含同一测试，保留原生门禁和生产现场验收。

## 2026-11-13 JVM 门禁清单同步

- 移除菌落检查编译输入及皮肤检查触发路径中已删除的 Resident 启动配置类，补齐现有皮肤数据库策略和礼包编译依赖。保留已迁移到数据库策略的配置测试、原有测试选择及缺失输入阻断；增加清单和历史路径拒绝回归。礼包清单核对完整，保持原样。

## 2026-11-13 生化交换动效定向检查

- 为角色背光与交换机演出登记独立当前行为叶子检查，覆盖两种动态偏好、普通稀有时序、原始回执、重复点击及关闭恢复。提交与推送复用精确输入回执，保持后台、数据库及正式现场发布门禁。

## 2026-11-13 可配置礼包局部检查

- 注册独立礼包JVM检查，覆盖开包、后台配置、固定礼包回归及购买交易限制；精确绑定输入和工具身份，拒绝失败、跳过和陈旧Surefire结果，推送复用有效签名回执。
- 支持受限的测试方法选择，按实际类解析完整Surefire结果，覆盖应用构建中历史夹具换行修复的两个失败方法，非法选择器拒绝。
- 礼包检查按实际JVM依赖导出隔离快照，包含必需的测试夹具，剔除未被选中测试读取的整套图片、字体与预览资源，防止超过快照缓冲上限；完整正式发布检查范围保留。

## 2026-11-13

- 发布器失败历史保留最近有效状态及错误，等待心跳单独限量，长输出保留首尾；命令总超时附带末段输出。SSH 使用非交互认证、10 秒连接及保活检测；切换和最终观察的每次 Docker 读取限定 15 秒，超时明确记录探针位置并失败。保留镜像、版本、SSO、Secret、迁移校验、健康副本、旧任务归零及回退安全条件，保持现有 Swarm 观察策略。

- 菌落实验室运营任意关测试使用独立 JVM 叶子，按六个直接修改路径触发，验证完整具名 Surefire 结果并绑定编译输入与工具身份；提交执行，推送复用有效结果。保留普通玩家规则及正式发版完整检查。

皮肤管理叶子验证覆盖41类测试，包含导航入口与数据库奖励配置契约，并显式绑定该契约读取的账本迁移与只读oracle。

- 为皮肤与主题奖励后台注册独立的本次变更检查，显式触发路径与编译依赖分离；验证选中 JVM 消费者的完整 Surefire 结果、前端语法及 PostgreSQL18.6 迁移协议，绑定 Java、Python 和数据库镜像身份。保留现有提交、推送和生产发布门禁。
- 运行截图按文档证据做 PNG 格式静态校验，图片文档修改不触发 JVM 检查；视觉判定继续由实际运行截图审查承担。

## 2026-11-12

- 增加验证冻结与停止强规则：固定检查范围和预算，禁止验证中连续追加批次；重跑须说明具体失效输入与最小范围，复用有效结果；规则变更只做静态核对，达标后立即交付。

- 发布门禁重审并拆分历史审计：21 个本地功能检查采用当前行为清单，历史回执与截图审计改为显式手动执行；提交和推送保留精确输入签名复用。注册的产物校验 CLI 按退出状态确认成功，允许成功时无输出；Node 行为测试仍须完整完成协议，失败退出、信号和执行错误继续阻断。仅在选中色块工坊的 dry run 中，只读核对目标版本服务端校验器与当前源码清单，提前发现漏打包，不执行行为测试、构建或历史审计。关系图与交易池按影响选择现场检查，移除 SSO 历史祖先要求；版本门禁仅检查实际运行源码、脚本和服务文件，文档、任务草稿及显式手动历史审计不再阻断动作，更新锁屏障继续生效。保留构建、迁移、备份、热滚与恢复安全边界。

- Implement bounded daily change validation in the actual master hooks: select explicit owned checks from the task/integration diff, reject unmapped changes, export immutable staged inputs, deduplicate checks and reuse complete locally signed PASS only when owned inputs, policy, tools and environment match. Push verifies candidate/remote ancestry and requires valid receipts without rerunning tests. Split the design aggregate into an explicit leaf manifest; publisher schedules shared leaves once. Formal release retains full backend, database, backup and runtime gates. Initial mappings cover documents, Resident SQL admission and validation tooling; other runtime changes require an explicit check owner. Repair the real monitor/bridge consumer of changed validation-tool sources while preserving exact runtime/artifact binding and original receipts. Preserve the exact original raw predecessor JSON checksum using its directory-local -text rule; keep the unrelated root attributes unchanged. Attribute-only changes run four configuration checks, including rejection of the prior cross-feature global rule. Run the actual evidence leaf in its owned daily checks; reject old publisher runners that cannot execute the separated leaf plan. No production release, publisher-service activation or database engine upgrade. Native commit/push and migration-only hooks passed; documentation-only delivery records select static checks.

- Run the Resident ledger's exact version/schema/owner precondition from candidate migration bytes in the bounded READ ONLY compatibility transaction before image upload. Reject missing, duplicate, unsafe or ambiguous blocks during plan generation; retain candidate SHA binding and nonresident/forum checks. Preserve the current PostgreSQL18.6 engine; upgrades require a separate authorized project. No game release retry is included.
- Align the isolated concurrency VM fixture with the existing operation-lock dependency and asynchronous execution signature; retain production locking behavior and dedicated lock tests.

## 2026-10-27

- Permit a guarded user-started retry from a paused failed rollout using the exact healthy old task as the recovery/database baseline, without a preliminary service rollback or history reset.
- Keep failed observed and healthy recovery specifications distinct; bind retry and recovery submissions to image identities and service versions with compare-and-swap.
- Compare the candidate's full supported runtime policy and normalize Compose's exact octal signing permission without accepting broader permissions.

## 2026-10-26

- Run the candidate's fail-fast Spring login signing checker before cutover, then recheck its bound receipt without logging credentials.
- Retain original image identities and add reviewed, version-checked service-only recovery plans for zero-migration releases, including verified legacy tag-only snapshots.
- Stream local preflight progress and distinguish startup configuration failures, recovery planning and confirmed restoration.

## 2026-10-25

本工程仅允许修改、验证和发布发布器自身，禁止修改游戏及生产数据、启动游戏生产发布。发布器交付合并 master 上已有的前置提交方向安全校验，保留现行配置读取与全部本地检查预算；通过发布器完整测试后推送 master 并更新控制台服务。

公会 B 停写门禁按现有生产配置读取应用数据库角色，优先采用 SPRING_DATASOURCE_USERNAME，未配置时读取 secret。缺失或空角色在停写标记和缩容之前阻断；新增真实嵌套 shell 正例、secret 换行处理及失败前置回归。

发布器全量门禁在 Windows 两次遇到候选回执原子替换 EPERM，补充仅限该写入点的 1 秒有界重试。保持旧回执、操作锁与单次远端验收语义，持续失败仍阻断；新增瞬时、持续、未知错误和清理错误回归。

针对公会迁移计划生成失败，核实本机发布器缺少已存在的公会 B 支持提交，合并现有受保护流程并保留本地五个文档提交。补充专用停写、调度只读归档核验、整库备份和兼容回滚说明，以及 UP_TO_DATE 仅表示本地运行同步的边界。本次验收限定发布器测试、版本加载与只读计划生成，生产发布仍须单独授权。

CodeGraph 公会 B 专用发布检查核验实际 A 镜像的持久化回调、旧实例退出和旧周奖励任务已归档排空；调度只读检查包含工作流及重试状态，保存精确观察记录。发布边界复用停写、整库备份、SQL及镜像摘要回执、迁移与最终运行检查，任何未知、残留或漂移均阻断；迁移后回滚只接收不可变的兼容 A 或 B 镜像，保留规范化数据与索引。B 与科技或房间首次迁移分开发布，确保 A 前置条件。补充真实类文件验证、生成脚本执行、失败恢复和计划顺序回归。本次只做代码、测试和候选交付，未连接生产、调度或执行发布。

## 2026-10-22

原游戏后端构建步骤的命令链增加本机 Linux 引擎就绪检查，与后续构建共用目标参数及执行环境，限时30秒验证服务端连接及 OSType。不可用、超时、非 Linux 或空输出立即退出并阻断构建；保留步骤编号、完整 Maven 测试、build 缓存、inspect 及全部强制发布门禁，无 context 切换、远端构建、数据清理或发布重试。补充引擎状态、目标一致性和失败阻断测试；环境恢复与真实构建结果独立记录。

## 2026-10-21

房间目录迁移复用现有停写切换门禁：识别独立房间迁移，先验证目标镜像具备房间目录能力，再停写、备份和迁移；以独立房间格式标记绑定回执。回滚同时检查房间数据库格式与镜像能力，拒绝仅支持旧科技格式的镜像。保留科技成对迁移约束及无关迁移流程，未执行生产迁移或发布。

## 2026-10-20

菌落机会库存迁移增加专项背包备份：仅对应1815转1805迁移，先导出public.t_backpack自定义格式备份并验证校验和及恢复目录，执行SQL前再次校验。缺失、损坏或备份失败会阻断迁移。其他迁移及论坛流程保持，未执行生产发布。

修复 Chrome 探针退出及 profile 清理：通过浏览器 CDP 端点正常关闭，必要时限时终止本次进程树，等待关闭事件后异步清理并重试临时文件锁。保留原始探针异常、堆栈和采集结果，清理错误单独记录并阻断验收及复测；补充生命周期、错误回执、Windows 实际文件锁和共享关系图探针回归。发布门禁及致命回滚条件保持，未重新发布或操作生产环境。

## 2026-10-19

科技目录与监察快照迁移增加专用停写边界：绑定目标镜像及SQL摘要，保留原服务快照，停止任务后拒绝残留数据库会话，执行整库自定义格式备份并核验目录与校验和。后续迁移、CheckList和部署须匹配停写回执；进入边界后的失败统一要求恢复复核，禁止自动恢复旧写入者。后续回滚在任何数据或服务变更前，核验实际PreviousSpec和不可变镜像的新格式能力。普通游戏及论坛流程保持，双节点科技格式切换拒绝未经验证的路径。迁移安全规则仅豁免保护性BEFORE TRUNCATE触发器声明，实际清表仍拒绝。本任务仅本地实现与验证，未执行生产发布。

## 2026-10-15

修复发布器演练缓存提前返回导致后续请求跳过分支归属校验的问题，游戏和论坛每次请求均先校验候选准入。移除组合预检的旧20项容量限制，保留编码大小、唯一检查名及注册入口校验；外层时限覆盖全部选中检查的独立时间预算和60秒启动汇总余量，保留3600秒最小值。补充缓存复用拒绝、完整注册组合、无效清单和时限回归。各玩法成功协议、180秒洗手间时限及核心发布安全门禁保持，未执行生产发布。

明确发布器职责：负责可用性、候选准入、注册门禁执行、结果校验及发布安全；游戏进程负责实现、整合和合规候选交接。未满足的已实现要求由对应门禁阻断，证据缺项与实际门禁结果分别记录。开发临时文件清理保持独立，本次职责确认未授权生产发布。

复核 Docker 恢复后的洗手间候选交接：本地 master 已整合 20b8f724，42 项候选验收与只读证据校验通过，45 项来源摘要一致。记录原提交门禁、默认远端分支尚未同步及累积候选的 Safari 真机缺项，区分候选验收、发布器计划和未执行的生产门禁；历史失败与独立清理 BLOCKED 保留。仅更新发布器任务及交接回执，未修改游戏或启动生产发布。

补充发布器可用性任务边界：正常游戏发布保留候选影响与核心安全验收；开发 QA 目录清理单独记录 BLOCKED，不新增生产发布前置条件。复核既有生产容器清理的删除失败警告及健康失败阻断行为，相关模拟测试通过。运行代码与游戏证据保持，未启动生产发布。

## 2026-10-14

注册洗手间独立检查 verify-toilet-market，固定两项 Node 测试、独立证据校验器及180秒共享预算。精确校验命令、输入、选择和完整成功标记，使用完整非零 TAP/spec 计数拒绝失败、跳过、取消、TODO及缺失输出。该 key 通过两个固定 Node 进程执行，测试失败时停止后续证据校验。现有 /api/version 返回精确注册契约及运行内策略核验结果，供游戏整合进程区分注册通过与游戏最终验收状态。其他玩法、论坛和核心发布安全门禁保持。未启动游戏发布。

## 2026-10-10

新增独立 verify-bacteria-authoritative-challenges 发布检查，精确执行完整路径、数据脱敏、并发培养皿、3倍速、结算时序及本功能来源绑定证据。拒绝遗漏、额外、重复入口与不完整成功输出，保留后端、迁移、部署前和最终运行门禁。

## 2026-10-09

新增独立verify-bacteria-gates检查，精确执行门动画、颜色保密及最终来源证据，候选影响评估选中后才执行。补充独立选择、入口缺失与污染、完成协议回归，保留全部发布安全检查。

## 2026-10-07
新增独立菌落实验室排行榜检查 verify-bacteria-ranking，精确核对本功能测试入口、来源与四视口模态证据；只在影响声明选中时运行，保留完整后端、迁移、部署前和最终运行门禁。 重启防护测试总预算包含同步Git测试仓库准备和启动，调整为180秒，内部60秒退出界限及409拒绝、退出码75和无发布任务断言保持。 独立范围与完整首轮及失败项定向复核记录见docs/evidence/bacteria-ranking-20261007-policy-review.md。
加载容错、医院HUD和故障上报注册为独立可选发布检查，本候选按实际变更分别选择，保留相关行为与证据核验；修正HUD命令入口执行及计划步骤超时一致性。正式发布汇总预检通过后，后续专项步骤核对本轮执行清单并展示已完成结果，避免重复执行；失败预检继续阻断。

发布器加入独立校验强规则和Double Check：计划生成、执行入口及精确候选预检核对适用检查、命令、超时和已注册入口，拒绝未知、额外、遗漏、重复、汇总或递归入口。各功能独立验收自身业务证据，TAP和既有JSON成功协议分别校验完整输出；空专项集合正常通过。区域门禁移除设计器、实验室、聊天、HUD和故障上报汇总链，保留盖板及队列相关行为与确定性机制测试。规则要求独立复核内部调用和证据读取，以相关漂移拒绝、无关失败隔离完成第二轮验收。候选身份、核心后端、部署前、最终运行、权限、经济一致性和迁移门禁保持。未执行生产发布。

## 2026-10-05

SMTP 发件探针使用 Python 标准库按响应顺序执行 EHLO、校验证书的 STARTTLS、既有 AUTH PLAIN、MAIL FROM 和 RSET；不发送邮件。认证拒绝立即失败，不自动切换认证机制掩盖原始状态码。仅报告阶段、状态码或错误类型，移除账号诊断输出，补充可执行行为测试。SMTP 主机、账号和 Secret 均保持原配置。正式候选7d94300b在A执行无邮件探针通过；早期本地latest配置身份不同导致的535结果不归属于该候选，也不代表线上邮件故障。

正式游戏发布默认沿用A单节点路径，保留全部核心安全门禁，B接口与配置缺陷不阻断A发布。请求显式设置布尔值 requireStandbyCandidate: true 时启用双节点候选分发和失败关闭门禁：同一镜像ID导出一次并向A/B上传同一归档，B镜像、配置及Secret版本通过后允许A切换。A全部最终检查成功后原子提交B已验收接管标记，A失败及回滚保持上一标记；标记提交结果不明确时进入RECOVERY_REQUIRED并禁止自动回滚。候选重试绑定原镜像、共享锁契约、独立操作所有者和版本化私有配置，B保持应用及业务任务停止、数据库不迁移不提升；缺少已验收基线时拒绝预置。控制台新增独立备用接管验收阶段，增加本地行为测试和节点协议文档；现有基础设施缺少节点接口，双节点模式会被门禁阻断，真实双节点部署尚未验收。A单节点发布不更新B已验收标记。

## 2026-10-04

游戏镜像配置检查统一识别 LF 与 CRLF 行尾，仍精确要求生产 Secret 导入项且拒绝额外配置。修复正式镜像已包含正确配置却在版本校验步骤被误判的问题，补充真实镜像和错误配置回归。
全流程隔离验收接管 npm 命令，避免模拟执行时误读当前应用工作区的包脚本。
登录验收前置检查增加双前置真实内容寻址对象探针，路由配置漂移会在构建和镜像上传前阻断。

## 2026-10-03

游戏数据库操作统一连接现行35433主库，校验在线应用数据源、数据库系统标识、端口和可写角色；迁移、备份、兼容性与回滚均使用同一入口并拒绝旧库。正式合同沿用恢复后的Steam登录与SnailJob配置文件Secret、Firebase和数据库密码，共14个映射；强制prod、SnailJob启用、Steam正式模式及论坛SSO开启，保留New Relic和Stripe认证检查。发布前从目标提交生成完整正式编排，精确匹配已验收恢复服务Spec指纹后允许本次配置交接；任何额外现场变化均停止。更新编排和部署前与备份的完整Spec再次核对，回滚校验Docker PreviousSpec并恢复真实发布前配置，保持SnailJob和现行数据源；支持rollback_completed完成态，失败目标没有健康实例时仍按服务数据源及数据库身份核验回滚。Secret使用显式目标名，DNS随目标编排发布，补充实际渲染、快照、漂移拒绝及脚本语法测试，合并同日更新日志。

活动查询增加 busy 状态，覆盖发布运行、恢复、取消和终态清理。应用提交与推送可用发布器已提交的隔离策略进行只读计划验证，发布器无关未提交文件不进入验证。正式发布的版本一致性、全局串行和核心检查保持。


目标镜像必须加载受控配置树及必需的Steam、SnailJob文件，不内置Stripe凭据；拒绝环境、JVM和启动命令覆盖，正式运行合同执行不扣款的Stripe认证GET。保留游戏及论坛既有核心门禁。


Steam 登录修复增加配对的 verify-game-steam-auth 与 verify-game-steam-runtime 门禁，缺少任一检查拒绝计划。发布前从原健康游戏任务只读核验既有验票 Secret 可访问合作方接口；正式目标提交携带游戏服务DNS，使用Compose结构化渲染并保留其他服务和生命周期配置，发布后验证任务 DNS、嵌入解析、内部服务发现及 OpenID 可达。无效票据探针不替代真实登录验收，密钥不进入参数或日志。现有后端、数据库、前置和最终运行门禁保持。


## 2026-10-01

新增特需病例图谱独立发布检查 verify-game-special-clinic-atlas，选中后在前置证据检查与镜像构建前验证完整表单原子发布、真实 PostgreSQL 并发回滚、固定关闭提交区及非零处方道具置顶的源码绑定证据；缺失、失败或未知步骤继续拒绝发布，现有游戏和论坛核心门禁保留。

## 2026-09-30

新增虚空馈赠与额外金币收入专用发布检查，在构建前校验完整奖励模式、验证码绑定、真实数据库并发与回滚、四视口像素几何及源码摘要；缺失或失败证据阻止发布。

新增客户端指纹观察与建筑皮肤缺图回退发布门禁，影响评估选择后在构建前运行相应行为测试。

## 2026-09-28

发布计划生成阶段核对目标迁移中新建表和序列的 owner 对齐操作，允许已执行的建表迁移由后续版本化修复迁移补正；缺少修复时在生产迁移前拒绝目标提交。

药剂实验室发布检查增加批量合成状态与四视口像素几何测试，记录测试文件摘要并纳入原有最终证据校验。

## 2026-09-27

新增菌落实验室主画面入口样式发布检查，执行入口交互与响应式单测，并核对真实容器截图、浏览器像素边界、源码摘要和最终意图回执。未知检查名及证据失效会阻止发布。

生图配置入库发布增加旧私有文件保护：切换前备份持久卷文件，目标版本通过最终运行检查后比对并清理，自动回滚恢复缺失文件。缺少清理检查的生图数据库迁移发布计划会被拒绝。

## 2026-09-25

发布分支列表存在 `origin/master` 时优先使用远端引用，隐藏落后的本地 `master` 选项，避免“最新提交”指向未更新的本地检出。

本地环境知识库目录更名为 `C:\workspace\rhospital` 后，静态资源网关配置的默认查找路径同步更新，发布计划测试验证新路径；操作文档引用已更新。

## 2026-09-23

新增疫区出战扣费和洗点流程发布检查，执行扫荡及请求重试测试，校验真实PostgreSQL退款迁移、三种视口的运行截图与像素边界、最终源码和用户意图回执。检查失败或证据缺失时阻止发布。

## 2026-09-22

新增医道会入口资格门禁发布检查，执行未达标拦截、正式成员准入、快速连点、超时和场景取消回归；聚合预检及镜像构建前均执行，检查失败或测试缺失阻止发布。

新增可执行的区域盖板及手机实验台发布检查，运行编辑器、游戏规则、逐格倒计数、服务端揭盖前隐藏、并发培养皿及响应式坐标回归，并要求最终真实容器截图、像素几何、源码和用户意图回执一致。同一检查补充背景色均衡拆分、四线路分布、胜负分支证明与真实编辑器保存重开证据。检查在完整后端测试之后、镜像构建之前执行；未知检查名称继续拒绝。

## 2026-09-19

药剂历史子模态发布验收增加发展史模块与模态行为测试指纹；包含该功能的候选执行模态、历史和配方回归，并拒绝缺少或过期的验收摘要。既有未包含该功能的发布目标继续使用原检查。


## 2026-09-18

4. 总进度阶段改为按发布计划的实际顺序连续聚合，动态 CheckList 不再追加到固定阶段末尾。页面刷新后会从服务端恢复当前活动任务及其步骤、日志和计时，后台发布不受浏览器刷新影响。

3. 辅助分类恢复使用现有本地 Qwen 服务。TypeSafe 托管 Jev 不再是运行依赖，发布器继续只发送固定结构化信号并校验单 token 候选概率。

1. 发布结果增加执行证据诊断，分别显示成功提示、首次失败、目标版本保留、回滚完成与回滚失败，并在日志裁剪前保留诊断字段。历史记录增加“复核发布结果”入口。
2. 接入 OpenJev 式 Qwen 候选 logprobs 辅助分类，只发送固定结构化信号；超时、缺失候选和无效结果显示不可用，原始状态及发布回滚门禁保持由执行证据决定。Windows 诊断凭据支持当前账户 DPAPI 加密存储。

## 2026-09-13

1. Git 发布源码读取缓冲提高到 16 MiB，支持包含完整关卡种子的迁移文件；进程读取失败只报告错误码。增加 2 MiB 已提交文件读取及失败分支回归测试。


## 2026-09-11

3. 新增 `verify-bacteria-result-ui` 专用发布检查，在后端测试后、镜像构建前验证菌落结算状态、动作边界、真实容器弹窗几何与最终源码摘要。服务健康与通用静态交付检查不再承担此 UI 验收职责。

2. 新增可选发布检查 `verify-design-level-packages`，在后端测试后、镜像构建前执行色块工坊格式与量化测试、每份至少两个细菌约束、真实决策路径与唯一性证明、共享规则独立参考测试、全关卡包解法和难度与运行时目录一致性校验。

1. 新增可选发布检查 `verify-game-potion-lab`，在后端构建完成后、镜像制作前运行材料编辑状态测试，并校验药剂实验室源码摘要及编辑、失败历史、PostgreSQL、回归、视觉和最终意图验收证据。缺失、失败、文件越界或内容漂移均阻止发布。

## 2026-09-08

1. 新增Tomcat安全升级的成对检查verify-game-tomcat-image及verify-game-tomcat-runtime：从固定发布提交读取tomcat.version，要求10.1.59及以上10.1补丁；上传镜像前与最终生产健康容器内均检查core、el、websocket三个JAR版本及数量，拒绝缺失、重复和混合旧版。生产检查仅列出JAR内容，不发送漏洞请求；增加真实Shell正反例及发布步骤顺序测试。

## 2026-09-07

2. 新增急救医院防刷的成对发布门禁：构建前验证正常与历史回放、数据库并发、浏览器、Nginx和受控测试身份的文件证据及被测源文件摘要；切换后通过现有受控凭据执行只读生产协议检查。证据缺失、漂移、越界、源覆盖错误或缺少成对步骤时失败关闭，凭据仅经SSH标准输入传递，门禁自身不启用Gate配置。生产业务合同的初始化日志检查改为对唯一健康目标容器执行20秒有界读取，避免Swarm聚合日志命令挂起拖住验收；临时日志在退出时清理，其他合同检查继续保留。

1. 游戏真实登录验收的 Chrome 软件 WebGL 启动方式从旧式 `--use-gl=swiftshader` 更新为 Chromium 当前支持的 SwANGLE 组合 `--use-gl=angle --use-angle=swiftshader-webgl --enable-unsafe-swiftshader`。该调整消除受控 Chrome 在 Phaser 创建真实 framebuffer 时反复报告 `Framebuffer Unsupported` 的环境误报，保留双前置冷缓存、暖缓存、Steam、FirstFloor、资源响应、缓存头、网络和运行时错误的全部失败关闭门禁。启动参数契约测试与 20260907 生产双前置六探针真实验收均已通过。

## 2026-08-28

1. 游戏发布影响评估新增可选的 `verify-game-smtp-sender` 生产门禁。目标提交选择该检查时，发布器先要求 `spring.mail.username` 与 `mail.verify.from` 完全一致；发布后在唯一健康目标容器内读取既有 `spring.mail.password` Secret，通过 STARTTLS 完成 SMTP AUTH 与 MAIL FROM，并在 DATA 前退出会话。检查只记录 SMTP 响应码与 PASS 标记，不输出密码或认证载荷。成功和发件身份错配测试覆盖步骤注册、可执行计划与失败关闭行为。

## 2026-08-25

1. 修复 Windows PowerShell 通过真实 OpenSSH stdin 传递 Base64 时附加 CRLF，导致生产端 `base64: invalid input` 的问题。远端解码前会移除 CR 和 LF，真实 OpenSSH 无破坏探针与超长脚本测试覆盖该路径。
2. 游戏生产 Compose 门禁升级为解析后的完整运行合同。发布器在镜像上传和 Stack deploy 前要求 `hospital-backend` 为 1 副本、`start-first`、`failure_action: pause`、生产 profile、文件型 New Relic 与 Firebase 配置、22 个精确 Secret 映射，并确认每个 Docker Secret 存在。最终 Prd2 运行合同再次核对同一组 Swarm Secret 映射，阻止不完整 Compose 清空运行时凭据。
3. 生产事故恢复已将 `hospital-backend:20260825`、`IMAGE_TAG=20260825`、1 副本和完整 Secret 映射同步到运行服务与 Compose。修复过程使用 start first 保持旧健康任务承载请求，Compose 修改完成后没有再次触发 Stack deploy。
4. Windows 发布器自动重启集成测试的子进程等待窗口扩展到 30 秒，适配临时 Git 仓库状态计算在高负载环境下超过 10 秒的情况；退出码、重启日志、请求拒绝和空任务文件断言保持不变。
5. `deploy-stack` 在调用 Docker 前再次渲染并验证完整 Compose，要求更新与回滚均为 start-first 和 failure pause、1 副本、健康检查、停止宽限期和 22 个 Secret 完整，同时确认至少一个旧健康容器仍在服务。deploy 提交后立即检查副本仍为 1且健康容器没有归零。零副本负向测试确认该场景不会调用 `docker stack deploy`。

## 2026-08-24

1. `GAME_PRD2` 成为唯一游戏生产发布目标，`FORUM_PRD2` 继续作为唯一论坛生产发布目标，两者指向 `92.113.124.185`。发布器删除退役主机注册、请求级目标覆盖、路径覆盖、目标环境变量 fallback、IDEA Run Configuration 读取写回和保存 TAG API。页面改为只读展示生产连接参数，配置缺失、映射不一致、目标主机偏离当前生产或请求携带目标字段时失败关闭。游戏 Compose 和最终服务必须把 `SNAIL_JOB_SERVER_HOST`、`SNAIL_JOB_HOST` 与 `HOST_IP` 明确设为当前生产。本地历史通过版本化、幂等、可回滚的 v2 migration 清除退役连接标识并保留其余审计字段。Prd2 发布门禁继续覆盖数据库主角色、论坛、生产 Secret、持久化防火墙、Firebase 初始化、论坛 SSO、支付回调拒绝、SnailJob 和 New Relic。Windows 自动重启测试保留 Git `index.lock` 有界重试。

## 2026-08-20

1. 发布器新增按游戏与论坛目标选择生产 Docker Server 的仓库配置。论坛目标使用 `FORUM_PRD2` 和 `92.113.124.185`，Compose 目录为 `/opt/1panel/apps/flarum/flarum`。页面切换目标时同步刷新 Docker Server、SSH 目标和目标服务器摘要，配置加载序号门禁阻止较早请求覆盖当前目标。

## 2026-08-16

1. 修复管理员关系图发布验收在 `DOMContentLoaded` 阶段直接调用 `requestSubmit()` 导致默认 GET 提交和 `/relations?` 循环刷新的误报。初始加载与刷新 pending 门禁改为点击仍处于禁用状态的查询按钮，以浏览器真实控件行为确认不会发出搜索请求；图就绪后的正常邮箱查询继续通过表单提交。医院选择后的场景取证会持续等待所选节点、概览对象、聚焦连线、方向箭头和标签全部同步，避免旧的 ready 快照或重建中间态覆盖有效证据。页面未就绪时会先报告根因并停止无关业务断言，失败日志新增当前 URL、页面就绪状态、关系页文档响应次数、关系图响应次数与状态、网络错误数和运行时错误数等脱敏证据。单元测试补充真实 DOM 时序约束、选择后场景同步约束、刷新阶段禁用控件约束、级联错误收敛和循环刷新证据覆盖。

## 2026-08-10

1. 正式游戏发布计划新增 `verify-relations-release`，复用受控管理员 token、Chrome CDP、WebGL 探针和双前置直连能力，真实验收 `/relations` 页面按邮箱、医院名和院长名查询同一家至少有一条明确关系的医院、查询提交后仍需明确点击结果、搜索在初始加载与刷新完整 pending 窗口保持禁用且阻止提前查询、医院查询接口与图接口的邮箱隔离、唯一原点主节点、全关关系与隐藏孤立节点后的刷新保持，并捕获 HTTP、网络、控制台和运行时错误。关系图载荷同时强制医院 ID 唯一、医院节点标识规范、节点类型仅限医院与公会，拒绝院长、具名角色独立节点及旧身份关系回归。发布探针捕获页面首次关系 API 响应的克隆载荷，并使用驱动页面渲染的同一响应交叉校验初始完整场景，避免 24 小时时间窗自然过期造成独立请求计数漂移；渲染节点、渲染连线、概览逻辑连线和实际几何线段必须与首次响应总数严格一致。明确选择后的聚焦逻辑连线必须等于所选医院关系数，实际精细线对象、方向箭头对象和详情计数分别匹配对应逻辑计数。筛选全关和刷新阶段都要求场景同步，实际关系几何与聚焦对象归零，并保留单个空概览对象和主节点标签。debug 全局句柄不可用时使用 dataset 快照；刷新完成以成功请求周期、控件状态和响应后 dataset 更新序号为准，响应前残留的动画帧与引擎回调不能完成验收。所有阶段的场景证据缺失时失败关闭。实际 Sprite 标签必须匹配预期集合且不超过 `120 + 公会节点数 + 1 个主节点`。正式计划的步骤摘要和验收说明同步覆盖这些门禁，成功和失败契约测试覆盖节点口径、首次 API 与场景总量、自然过期漂移、dataset fallback、请求及快照顺序、各阶段真实场景对象、全量概览线、自适应标签、聚焦连线与箭头、详情计数、三字段查询、邮箱泄露、显式选择、连续加载门禁、主节点位置、刷新保持及浏览器错误门禁。

## 2026-08-07

1. 游戏正式发布在最终运行、双前置静态资源和管理员交易池验收全部通过后，新增服务级历史容器清理。清理只选择 `hospital_stack_hospital-backend` 标记且状态为 `Exited` 的容器，保留当前运行容器、全部镜像和其他服务容器。单个旧容器删除失败记录 `WARNING` 并继续，清理后的目标镜像、Swarm 更新状态、运行副本和健康副本复核继续失败关闭。发布失败、取消、自动回退和 `RECOVERY_REQUIRED` 路径不会进入清理步骤。

## 2026-08-06

1. 数据库 migration 安全门允许同一脚本以 `ADD COLUMN IF NOT EXISTS` 新增的列继续执行 `SET DEFAULT` 与 `SET NOT NULL`，支持幂等回填后的完整约束收口。对既有列的默认值或非空修改，以及删列、改类型、重命名和截断操作继续失败关闭；正反契约测试覆盖允许边界。
2. 论坛发版影响评估支持 `固定数据库影响分类: 详细说明`，发布计划与历史分别保留规范分类和说明，当前中文搜索升级可以正常生成计划。论坛源码门禁加入 `ForumSearchMigrationContractTest`。生产 Compose 修改进入执行边界后，失败、取消或发布器重启统一记录 `RECOVERY_REQUIRED`。游戏数据库分类、迁移必选步骤、切换观察和自动恢复回归测试继续通过。Windows 自动重启测试的临时目录清理重试窗口延长到十秒，覆盖子进程退出后的延迟句柄释放。
3. 论坛初始化脚本语法检查从当前 Git for Windows 安装目录解析 Git Bash，避开 Windows 系统 Bash 与不可用的 WSL 服务入口。论坛源码门禁继续在镜像构建和全部生产动作之前执行。
4. 论坛顶部阶段流程把 `backup-forum-release` 归入“数据安全与迁移”，与实际生产切换前的执行顺序一致。正常论坛发布的回滚证据阶段显示为“记录论坛恢复入口”，避免成功发布时出现“致命故障恢复”变绿的误导。

## 2026-08-05

1. 游戏真实登录验收前置条件新增离线 WebGL 2 framebuffer 能力探针，使用正式 Chrome 与 SwiftShader 参数记录 renderer、WebGL version、viewport、devicePixelRatio、纹理尺寸和 framebuffer 状态。全部 CDP 请求新增独立硬超时，Chrome 启动、调试端口、WebSocket 和请求卡住时可以在限定时间内终止并清理进程与 profile。`Framebuffer Unsupported`、CDP 超时、目标关闭和浏览器进程异常使用全新 profile 隔离复测一次；应用错误、资源错误、网络错误和重复基础设施异常继续失败关闭。真实生产双前置六探针续验通过，Riven 与 VMISS 的冷缓存、暖缓存和 Steam 路径均一次成功。

## 2026-08-04

1. 补齐游戏真实登录验收的 Windows 服务运行配置：正式发布计划从 `release-publisher.config.json` 读取受控 token 文件路径，并作为 `--auth-token-file` 参数显式传给前置检查和发布后验收，消除 Windows 服务未加载用户注册表配置时无法读取用户级环境变量的问题；独立命令继续支持 `RHOSPITAL_RELEASE_AUTH_TOKEN_FILE`。token 前置检查增加游戏签发格式和至少两小时剩余有效期校验，并移动到代码切换与构建之前。缺少、无效或临近到期的受控 token 会在改变工作区版本、耗时构建和全部生产动作前立即停止，日志继续隐藏 token 内容。真实浏览器验收失败时新增页面状态、失败请求 URL、浏览器运行错误和失败响应摘要；New Relic 收集端 `bam.nr-data.net` 的遥测失败单独记录。目标副本全部健康且旧版本运行任务为零后进入新版本观察期，页面立即刷新生产镜像。观察失败时连续三轮复核双前置、发布器直连、生产主机本地认证业务心跳、数据库读写和目标服务；只有全部业务心跳失败且数据库正常才允许自动回退，单点、未知原因、发布器网络异常、数据库故障、取消和服务重启均保留目标版本。Swarm继续使用`pause`。流程总览合并为准备、批量构建、交付、前置资源、数据安全、生产切换、全链路观察和致命恢复八个阶段，恢复步骤只在触发时出现；Docker构建阶段一次执行完整Maven测试和产物编译，后续目标复用缓存。
2. 发布器页面根滚动区固定保留纵向滚动槽，并使用高对比度滚动条。页面内容超过窗口高度时，滚动条会持续提示下方仍有步骤详情或构造历史。

## 2026-08-03

1. 游戏正式发布新增强制前置步骤 `validate-game-static-delivery-prerequisites`，在构建和全部生产动作前检查 Node.js、受控登录 token 文件、Chrome、双前置 IP、网页与 Steam 域名及数值限制。凭据或环境缺失时发布会在镜像上传、前置写入、数据库备份、迁移和 Swarm 切换前停止；检查日志只记录可用性，不输出 token。发布后真实登录验收继续保持失败关闭。
2. Windows 服务宿主改为枚举活动、已连接及断开的 Windows 用户会话，优先选择与安装用户匹配的活动会话，并继续保留物理控制台兜底。发布器运行在 RDP 会话时，Node 受控退出后可以重新取得正确用户令牌并恢复局域网监听。
3. 已完成热滚和最终运行校验、且自动回滚复核明确输出 `HOLD_TARGET` 的健康目标版本，现在会作为下一次发布的生产基线；后置附加验收失败不再让后续计划重复覆盖已经上线的运行文件。计划生成失败时，流程区直接显示具体错误和“尚未执行发布动作”，同时停止所有遗留转圈状态。Windows 自动重启测试的临时目录清理增加占用重试，避免已完成断言被短暂文件句柄占用误报为流程失败。

## 2026-08-02

1. 远程前置演练新增已加载 Nginx/OpenResty `/assets/` 路由检查和现有对象 HTTPS 探针，生产主机演练会在临时目录文件操作通过后确认本地对象根目录、`X-Cache=LOCAL` 与 `X-Asset-Source=gate-object` 已生效；预置动作和静态校验日志同时转发 PASS 标记，并在 HTTP 失败时记录服务端与响应头证据，页面说明同步反映路由检查范围。
2. 生产双前置真实对象验收发现 Nginx `try_files` 直接拼接 HASH 目录会丢失对象键。运维模板改为在 `root` 中使用已校验 HASH 后，发布器远程演练同步检查该路径形式和 `try_files $uri`，并继续以 HTTPS 200、`LOCAL` 与 `gate-object` 作为最终证据。

## 2026-07-31

1. 游戏发布新增内容寻址静态资源交付链。目标提交先构建独立资源清单与对象镜像，再按运维仓库双前置清单向 Riven、VMISS 增量预置并逐文件复算完整 SHA-256；应用切换前逐地址要求 HTTP 200、`X-Cache=LOCAL` 与 `X-Asset-Source=gate-object`，Service Worker 额外要求根作用域许可。任一文件失败时禁止更新 Compose 和执行 Swarm 热滚，旧 HASH 对象保持可读。
2. 游戏发版影响评估新增强制步骤 `verify-game-static-assets-predeploy`，发布计划与单元测试同步覆盖构建、预置、验证和生产动作分类。本次只修改发布器源码与配置读取逻辑，没有执行镜像上传、前置写入或生产发布。

## 2026-09-18 门牌场景验收

新增可执行 verify-game-doorplate-ui 发布门禁，执行空地场景生命周期、门牌导航和聊天回归，并校验当前源码与最终本地容器视觉证据摘要。未知检查名继续拒绝。

## 游戏恢复复核 v1

增加切换后静态交付末步的独立复核、受信现场签章、分次授权、历史保护和一次性恢复基线。协议与游戏交接见 docs/tasks/game-recovery-review.md。
