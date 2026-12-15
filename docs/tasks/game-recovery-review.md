# 游戏切换后末步复核 v1

## 冻结与验收

发布器基线 d7caa0bab055e35f1fda8e53fcbf83c0c03f7278，分支 codex/game-recovery-review。PM 确认 0.2.0+d7caa0ba 和本机 31/32。云端只读 PM 附件与发布器 Git。首个失败网关和根因未知。仅支持已切换且唯一失败末步为旧静态交付的游戏事故。保留原执行策略、论坛路径、迁移校验、构建和所有正式安全门禁。

范围为 src 下 gameRecovery、recoveryProtocol、recoveryRunner、releasePublisherCore、changeValidationPolicy，scripts/recovery-observer.cjs，server.js，public 下 app.js、index.html、styles.css，test 下 gameRecovery 与 changeValidationPolicy 测试和 fixtures/recovery.json，标准、手册、变更日志、本记录及隔离截图。先做语法、映射、输入、命令、差异检查，再由原生提交钩子运行 documents、publisher-policy、publisher-runner、publisher-console、publisher-recovery、publisher-plan、publisher-source。共享核心直接进入控制台、恢复、Source 和计划。复核测试使用游戏 e9154dc0 的声明与联合夹具字段投影，补充实际临时 Git、签名与子进程。无其他功能验收链、历史截图依赖或生产动作。预算开发验证 15～25 分钟，原生每组按策略时限，未知范围、超时或失败停止定位，仅重算失效输入。原生推送复用。PM 独立负责 Windows 更新、运行版本和本机黑盒。

## 安装和信任边界

只在受信安装中使用。要求 Node 支持 module.registerHooks（22.15+ 或 24 LTS）、Git 具备完整事故对象、标准 Windows Chrome。固定库为发布器 git-common-dir 的上级下 .service/recovery-v1，不能放在版本工作树、链接或应用目录。由运维预装以下普通文件并用系统 ACL 保护。安装与签署角色独立，发布器服务账户可创建新记录，禁止删除、替换旧记录。采用不可回退存储和外部审计备份。若管理员可改写整个库与密钥，本机签名链不能抵抗整体回退。

- publisher.key 为服务专属 Ed25519 PKCS8 PEM，approval.pem 和 observer.pem 为不同的 Ed25519 SPKI 公钥，私钥留在审批机和独立现场采集端。禁止在应用提交、请求、日志或页面粘贴私钥或认证内容。
- gateways.json 为旧宿主 schemaVersion 1 配置，gateways 严格按声明顺序，每项 id 和独立 IPv4 host。browser-token 为旧宿主只读保护引用。授权前审查旧宿主、就绪表达式、受信域名、该配置和采集器，禁止替换旧判断。
- 发布器只接受固定环回 POST http://127.0.0.1:18789/v1/observe 的独立运维签章。运维在环境侧提供只读采集端，不能把测试值、人工输入、健康采样或候选声明回显当作现场真值。未提供采集端、归档或独立授权时阻断。接口超时 120 秒，响应上限 32 MiB。不得为生成证明执行 SQL 或启动部署。现场采集可用受信的连续采集快照，时间须为实际观察时间，不能对旧数据重签刷新。
- 签名封套严格为 {payload,signature}。对 payload 递归按对象键 JS 默认排序，数组保持顺序，JSON.stringify 紧凑 UTF8，无换行。Ed25519 直接签字节，标准 Base64。摘要 hash 为同样规范的 SHA256 小写十六进制，原始文件按原字节。历史摘要按持久库中该条的字段顺序 JSON.stringify(entry,null,2) 加 LF。签章同时绑定原始归档摘要，归档需保留未改动的历史文件、执行回执与旧日志。历史前缀只作冲突检查。
- 下述验证与签署可在隔离审批端使用发布器源中的 sign、verify、hash。示例变量由可信渠道传入，禁止对未知输入自动签署。

~~~js
const {sign,verify}=require('./src/gameRecovery');
const {hash}=require('./src/changeValidationReceipts');
const crypto=require('node:crypto');
function approve(record, publisherPublic, offlineKey, purpose, approvalId, issuer, notBefore, expiresAt, maxAgeSeconds) {
  const p=verify(record,publisherPublic);
  if(!({review:'RECOVERY_READY',decide:'RECOVERY_VERIFIED'}[purpose]===p.state))throw Error('scope');
  return sign({protocol:'game-recovery-approval/v1',purpose,subject:hash(record),
    approvalId,issuer,nonce:crypto.randomBytes(32).toString('hex'),notBefore,expiresAt,maxAgeSeconds},offlineKey);
}
~~~

用户分别批准用途、签发方和时窗后，运维将独立封套写入 review.json 或 decide.json。时间为 Unix 整秒，起始含、结束不含。复核、裁决与下一计划写入须在相关有效期和最大证据年龄内。过期后不得延签旧观察。approvalId、issuer 为 1 至 128 位字母数字或 _.-，nonce 为随机 32 字节小写 hex。审批需核验完整 subject、事故、实际执行器及声明，不得仅核对页面文字。

## 现场接口和证据

请求 JSON 为 {protocol:"game-recovery-observation/v1",challenge,binding,historyId,nextSql}。challenge 每次随机 32 字节 hex。binding 包含 declarationSha256、reviewerBuild、reviewerCommit、nodeSha256、historySha256。响应为上述签名封套，下面给出可执行的封装代码。函数参数必须由独立采集系统核实，现场验收方应对照环境手册、原始归档与构建签章，不能使用声明填充实测值。

~~~js
function attest(request,observedAt,site,original,database,gateways,observerPrivateKey) {
  return sign({request,observedAt,site,original,database,gateways},observerPrivateKey);
}
~~~

- site 与[完整字段示例](../../test/fixtures/recovery.json)同形。两镜像分别验证归档、OCI 摘要、平台、配置、全部有序层和来源提交。composeSha256 取实际生产编排原字节，instances 是全部当前实例的唯一有序 ID，rolloutId 标识当前切换，须确认无后续切换。原始签署归档摘要 originalReceiptSha256 关联完整发布器 SHA、切换时间、构建推送、两条原始事务回执和通过步骤证据。businessStateSha256 为游戏明确批准的去敏业务状态投影摘要。不得传玩家数据。
- original 为独立原始归档核实得到的 incident 全字段，加 cutoverCommitted=true、reusable 为仍满足复用条件的全部原完成键、receiptSha256 为原签章摘要。原版本、任务、树、切换、迁移、预部署、最终运行或 Prd2 合同任一无法重建或不再适用时拒绝签发。
- database 精确为 {databaseId,imageConfig,imageSql,ledger,unapplied,businessStateSha256}。imageConfig 对应运行镜像配置，imageSql 是不可变镜像 SHA256SUMS 对应的 applied 数组，ledger 为当次实际提交的 migrationReceipts。逐条核对原回执、台账、真实结构与业务兼容性。unapplied 为核实未执行的 nextSql。未知、重复、异哈希或已生效均停止。
- gateways 顺序与配置一致。每项为 {gateway,manifest,objects}。manifest 为该站点实测旧 manifest.tsv 全文，每行 20 位前缀、完整 SHA256、十进制大小、公开路径，以制表符分隔。采集端必须按内容地址逐个验证本地对象和受信域名的实际 HTTPS GET，无重定向。objects 同序每项为 {path,objectSha256,httpsSha256,size,status,cache,source,type}，size 为两份内容实测一致的字节数，status 为数字 200，cache 取 X-Cache，source 取 X-Asset-Source，type 取 Content-Type。禁止响应头全集、查询串、认证信息。发布器逐项验签比对后以 proof-摘要.json 归档。
- 旧执行器只从 Git 对象读取。发布器使用旧 wrapper 和 runner，旧 wrapper 只提取已固定的策略输入至临时目录。诊断预载仅观察子进程完成行和旧宿主 runChromeProbe 结果，未获批准不得启动。只接受两个网关按 cold、warm、steam 各一次、旧 FirstFloor 就绪判据和旧缓存预算全部通过，子进程末行必须是本次完整六段标记，外层标记及 JSON 必须分别匹配。WebGL 或子进程提前退出时未观测项不得推断。历史记录保持原状。
- 服务重启后读取签名链。异常中断保留安装互斥锁，由运维先排查遗留进程和锁所有者，不自动解锁。确认无活动进程并按安装规程处理遗留锁后，新预览将中断标为失败，须重新签署。已消费后不可复用。只能重新调查新的事故。

## 可直接转交游戏开发会话的 Prompt

请只在 hospital-backend 按仓库规则从核实的远端 master 创建独立分支。先读 AGENTS.md 和 docs/tasks/game-recovery-20261215 全部交接、联合夹具与原策略，起始资料来自 e9154dc0c59e06c00998921a39a4304be871febb。禁止操作生产、执行 SQL、浏览器登录、重发、回滚或更改发布器。第一批只准备恢复声明、原证据核验规则、插件映射和隔离测试。使用发布器本文件及 test/fixtures/recovery.json 作为 v1 完整结构示例，禁止提交其模拟站点、假回执、时钟或授权。缺少任何真实资料时列明所缺项并停止正式声明，保留测试交付。

在 release/publisher/game-recovery.json 提交 UTF8 无 BOM、JSON.stringify(data,null,2) 加一个 LF 的文件。严格采用示例字段，不增删。协议 game-recovery-declaration/v1，mode 为 AUTHORIZED_REVIEW_ONLY，productionWrites=false。以 PM 受信历史、归档和完整 Git 重新计算 incident、inputs、applied。可在有两份可信对象的隔离工作区调用发布器 src/recoveryProtocol.expected(gameRoot,publisherRoot,historyEntry,publisherCommit) 生成固定部分，另加 site、nextSql。确认任务 1797313313375-e2ba8f9750778、历史 2026-12-15T06:08:28.182Z-20261215、游戏 7afd9f3e381333b83855c13db69b857a9104167a、树 64b97900508c461f1c1a6b460d7baff7c8a7ab07、发布器 4acc6ebc578e4ed4472ac0d5a39c00919d766c81。只批准最后一步 verify-game-static-delivery 和 application.static-delivery，明确审批旧检查器的 publisher-phase-observer/v1 诊断采集，无权改为新规则。核对 31 个复用键和证据有效条件，旧策略 ownedInputHash 按 LF，其余 Git 输入按原字节。两份 SQL 路径与哈希见示例，须另核对镜像、原始回执、台账、策略表、审计、账号、日档、时段和商品 1026。提供去敏业务状态投影、顺序、摘要规范和兼容性验收给独立采集方。nextSql 只允许 scripts/migration/20261215_balance_christmas_rewards.sql，先确认未执行并评估管理员编辑、启用和已有领取保护。把新协议文件及测试纳入应用插件精确映射，运行联合正例和 29 个反例，交付 master 完整 SHA 和声明原字节 SHA256。第一批不得提前改生产基线或补签历史。

第二批必须等用户授权现场复核及独立裁决完成。通过独立渠道核实发布器公钥，用上述 verify 验签控制台 record，要求 state 为 RECOVERED，核对 original、site、verification、两次审批、声明摘要、有效期和精确 baseline。保留声明原字节不动。提交 release/publisher/game-recovery-receipt.json，严格为 {"protocol":"game-recovery-reference/v1","receipt":"签名封套的规范 SHA256","baseline":"裁决完整 SHA"}。更新 game-execution.json v2 的 baseline.commit 为裁决 commit，保留常规 status EXECUTED 契约，completed 覆盖原 final-runtime-check、game-prd2-runtime-contract 和新增 verify-game-static-delivery，独立引用提供恢复依据。重新计算实际候选差异和新的 release/release-impact.json assessmentId、数据库影响、必需检查与理由，game.json migrations 仅包含本次确认的新 SQL。保留两份旧 SQL 原字节及所有现有安全门禁。按新候选执行 node scripts/validation/release/prepare-plugin.mjs --baseline <裁决完整SHA> --candidate <候选完整SHA> --unit <拥有单元>，核实受影响 Source、打包、镜像、预部署、切换、最终运行和双网关要求。仅交付候选材料和原生验证结果，不启动发版。漂移、过期或冲突时停止并报告。

首轮 console 31/32，active 端点 VM 隔离环境未提供新增的 recoveryProgress。范围补充 test/releaseJobStore.test.js，注入空闲和复核占用。git commit 仅重算 documents、console 并继续未运行组，复用 policy、runner。

第二轮 recovery 75/82，真实非 root 测试文件被 secure_file 拒绝。范围补充 test/gameDeploymentTransaction.test.js，仅在隔离样本验证真实拒绝后模拟该临时目录的 root 属主，生产逻辑不变。git commit 重算 documents、recovery，继续 plan、source，复用 policy、runner、console。

第三轮 plan 163/168。Linux 路径、缺少 PowerShell、POSIX 隔离命令和 Windows 文件锁跳过导致门禁阻断。范围补充 test/releasePublisherCore.test.js 和 test/chromeTargetLifecycle.test.js，使用真实 PowerShell 7.4.19、已有隔离 shim、Linux flock，保留 Windows 分支和零跳过要求。git commit 重算 documents、plan，继续 source，复用 policy、runner、console、recovery。

隔离控制台首次使用空配置，config 返回 400。补齐隔离别名注册且移除现场采样目标，仅重跑 python .qa/check.py，原生七组结果仍有效。

交付复核：候选 de6ae37f487f0c53d9c3bf75c35eaef862062168，策略 blob 981a18b2d060f2a1c92c9c7c42806d231bcf5edd。原生 documents 通过，policy 13、runner 10、console 32、recovery 82、plan 168、source 7，全通过且零跳过。复查调用链仅从 Git 物化旧执行器及其直接依赖，独立审批与现场验签，禁用一般恢复命令和任意路径。既有计划、事务、数据库、镜像、现场和论坛安全检查保留。Linux 适配仅限隔离测试，不替代 Windows 验收。

隔离运行 0.2.0+de6ae37f。Chromium 检查按钮禁用、事故展示和不可执行差异，页面异常 0，控制台只有预期 /api/changes 400 恢复阻断。[隔离截图](../evidence/game-recovery-review.png)。未连接游戏现场。新增截图和本记录只影响 documents，git commit 原生静态检查后以任务基线执行 source 复用六组及核对合并范围的文档回执。待 Windows 正式升级、本机黑盒、应用声明、受信归档、运维采集与分次独立授权。
