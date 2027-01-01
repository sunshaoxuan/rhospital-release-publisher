# 受保护运行与交接手册

本批只交付工具，现场尚未验证。以下每节是一项独立操作，停下来核对结果再决定是否继续。禁止串联自动执行。迁移 VERIFIED 和 896575e3 的未绑定状态不能证明新能力已上线。

## 一次性准备工具目录

用独立可信克隆按交付提交提取 scripts/protected-runtime.ps1 原始 blob。PowerShell 7.4 以上可用 git cat-file blob 的原生输出直接重定向到不存在的文件。按交付 SHA256 复核，禁止经过字符串转换。工具固定存于 C:\Program Files\RHospitalMigration\ProtectedRuntime，管理员与 SYSTEM 持有，运行用户仅 RX。使用可信的 64 位 pwsh -NoProfile 新进程，不运行共享目录内的程序。以下参数取自独立审批记录，不能以本次未核验输出自行填充。

仅供管理员审阅。先独立核准运行用户 SID、可信本地普通文件路径 $source 和原始摘要 $expected。不得从共享位置、链接或可被其他账户替换的目录取文件。旧授权环境须先按独立审批处置。使用运行用户同一 SID 的提升会话。以下入口仅从已核对的同一份内存字节新建工具目录和工具，不接触服务、安装根或绑定。

~~~powershell
$bytes = [IO.File]::ReadAllBytes($source)
$hash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant()
if ($hash -cne $expected) { throw '工具摘要不符' }
$reviewed = [scriptblock]::Create([Text.UTF8Encoding]::new($false,$true).GetString($bytes))
& $reviewed -Action PrepareTools -UserSid $runSid -ToolBytes $bytes -ToolSha256 $expected
~~~

只接受 TOOLS_PREPARED 与相同摘要。旧目录只检查祖先所有者和有效写权，不改 ACL。TrustedInstaller 仅按系统祖先处理。Users 和应用包的只读规则不进入新目录。子目录关闭继承。目录已存在、链接、摘要或 ACL 不符均停止，保留残留物人工审查。后续 approved-binding.json 与 approved-execution.json 也只由管理员在这个新目录用 CreateNew 放入已审批原始字节，所有者限 SYSTEM 或管理员组，运行用户只读。禁止覆盖、硬链接与重解析点。

## 只读检查

~~~powershell
& 'C:\Program Files\RHospitalMigration\ProtectedRuntime\protected-runtime.ps1' -Commit $publisherCommit -UserSid $runSid -HostSha256 $hostDigest -ContentHash $runtimeContentHash -HistorySha256 $historyDigest
~~~

默认 Check 仅允许运行用户非提升会话。检查进程、用户、机器三个环境范围，仅读取键名并报告冲突。发现 RELEASE_PUBLISHER_ADMIN_AUTHORIZATION 即停止，空值也按存在处理。由环境责任人单独裁决，工具不清理。核对固定根、迁移封印、分离 Git、服务命令、SID、监听及父子进程、版本和空闲、历史、锁、ACL 与已装载模式。已绑定另提供 BindingSha256，有执行审批再提供 ExecutionSha256。只访问 version 和 jobs/active 两个 GET，不试写、不调用驱动、计划或执行。CHECKED 只表示静态检查通过。旧版本缺少 protectedRuntime 或未准备目录均会阻断就绪，须先经独立发布流程安装支持版本。新版本的宿主、日志、诊断、任务文件和运行用户应沿用已审迁移布局。不得把旧版本重新指向新状态。

## 维护窗口

独占窗口，先隔离其他入口与写入者，留独立只读备份，针对完整提交、内容、宿主、历史、SID 和操作取得审批。服务固定 RHospitalReleaseConsole、LocalSystem 独立宿主、交互运行用户、192.168.20.218:8787。维护需要同一 SID 的授权提升会话，工具不会提权。身份不符立即停止。每次只执行下表一项，在上述参数上显式增加 -Action。所有材料均由独立渠道审批并保护，工具没有签名、生成授权、授予账户角色或应用操作功能。

| Action | 条件与结果 |
| --- | --- |
| Prepare | 单独准备目录。无材料时保持未绑定。 |
| Install | 仅未绑定。预置工具目录 approved-binding.json，传入 -BindingSha256。可合并首次目录准备、安装和受管重载。成功只开放计划。 |
| Enable | 仅 plan。独立审批人核对真实计划后另交 approved-execution.json，同时传入两个材料摘要。重载后仍需原执行证明。 |
| Reload | 按固定摘要重新核查和重载，保持原绑定模式。 |
| Revoke | 核对已装文件摘要，停服后把原件移动到本次受保护证据目录并重载到 none。保留历史和工作区。 |

文件字段与请求见[协议](design/release-plugin-producer-v1.md)。授权、信任及其父目录必须单独受保护，驱动、采集器、逐条 review 证据和公钥沿用原交接契约。启动时由发布器验证授权、签名和证据。任何一步失败均不得将工具静态检查当作签名验收。只在 VERIFIED 且同版本同进程链、空闲、模式一致时结束维护。执行审批和绑定须在到期前安排撤销。

## 数据边界与中断

根和代码目录无新增运行用户写权。.service 仅本层 CreateDirectories，CREATOR OWNER 的 Modify 仅 InheritOnly。worktrees 仅本层建目录、后代 Modify。history 仅本层建文件、文件通过 ObjectInherit 与 InheritOnly 继承 Modify。历史原件原子替换、归档和未决标记都使用文件继承，禁止仅给子目录 ContainerInherit。两个目录均位于 .service，由管理员持有，不复用预占目录。任务锁仍为 .service/publisher-operation.lock。维护在锁内复核空闲、停服、再核对和重载。维护记录存于安装根本次 maintenance 加随机标识的目录，运行用户只读。

唯一历史原件同卷移动到 .service/history/.release-history.json，安装根同名路径变为绝对文件链接，分离版本的旧链接仍指安装根。首装标记留在根下。交接归档 .admin-reviewed-v1、未决 .admin-v2-pending 和原子临时文件只在原件旁生成。保留旧字节，禁止清空、删除、诊断覆写或历史迁移。运行账户对状态文件有操作权限，仍须保留独立只读备份和签名摘要。

遇到 BLOCKED、锁残留、归档已消费、孤立临时文件、重载超时或未决记录，立即隔离入口并保留锁、原件、摘要、任务及日志。核对服务是否已停、锁 token、文件身份与核准前后字节。若移动已完成而根链接尚未创建，原件仍在 history，禁止建立空历史或复制覆盖。若启动失败或审批到期导致服务不可用，在线工具不会强行接管。由独立事故审批决定仅补齐缺失链接、恢复已核准的服务状态或离线隔离绑定。禁止自动删锁、删标记、重放交接或直接回退旧版本。重启后重新只读检查。
