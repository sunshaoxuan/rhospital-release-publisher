# 发布器保护根迁移工具冻结记录

2026-12-28 07:19 UTC，master 896575e3cd721b221a6f720a676b9f9d8a100b8e。仅离线制作 scripts/protected-migration.ps1 及其专用辅助源、test/protectedMigration.test.js 和隔离夹具、src/changeValidationPolicy.js 与对应选择测试、中文迁移手册及本记录。直接消费者为管理员。保持现有服务、更新器、应用协议和绑定边界不动。预计实现 18 分钟，原生验证 4 分钟。
先核对 SCM、锁、屏障、状态写入、链接、更新和权限边界，再静态检查语法与选择。原生 git commit 负责文档、policy、runner 及迁移独立叶子，push 只核对身份及复用有效证据。双检覆盖输入闭包与正反例，不跑产品全套。仅使用合成目录与替身，不调用现场命令，不签发授权、提权、改现场权限、访问应用、部署、合并或建 PR。身份、范围或互斥无法保证即拒绝对应动作，保留证据。仅实际阻塞项可记录后定向修复。远端分支确认后停止。
\n07:26 UTC，廉价前检发现 Clean 与 PowerShell 7 命名块冲突，已改 AssertCleanTree。只重读受影响的脚本语法，不重复选择检查。双检一确认 documents 30 秒、publisher-migration、publisher-policy、publisher-runner 各 180 秒，代码与夹具只选择独立叶子。\n
双检二，迁移叶子只加载 PowerShell 函数和句柄类型，临时文件模拟旧结构，SCM、监听和权限主体不访问现场。自身独立验证输入、完整退出协议、错误范围、字节变化和服务时序，不读取历史测试证据。两个角色分开，旧根原生锁和屏障仅普通用户创建，管理员只读旧根。原生提交按暂存树验证，身份和结果见门禁回执及交付回复。未实测 Windows 原生 ACL、SCM、重启或更新，后续更新预建日志权限见手册。

07:29 UTC，迁移夹具在 Verify 写封存记录时缺少准备记录 state，实际 Prepare 已提供。仅补夹具模拟的 state，git commit 重验迁移和本记录变化的文档，policy、runner 首次执行，保留其他有效回执。

07:29 UTC，policy 16/17，共享 runner 消费者精确列表缺新增迁移组。仅更新对应测试期待，git commit 复用 migration PASS，重验 policy 及本行文档，runner 首次执行。

07:32 UTC，39280a81 现场输入失效。旧安装 .service 唯一非活动 admin-preview-8787.json.preview-backup-20261224 误被拒绝，安装 LF 1020 与运行 CRLF 1061 原始摘要不同。仅改 scripts/protected-migration.ps1、专属夹具、手册和本记录，必要时调整专属检查输入。核对固定摘要、备份限定、ACL 继承、普通用户 Fence 及工作树洁净度。预计实现 6 分钟、门禁 2 分钟。只做语法和范围前检，git commit 执行受影响叶子，推送复用原有 policy、runner 与其余有效 PASS，远端同分支核对后停止。不运行现场动作或更新器。

07:33 UTC，真实配置正例需在隔离叶子内读取已提交的 release-publisher.config.json，登记 src/changeValidationPolicy.js 和选择断言 test/changeValidationPolicy.test.js。保留配置原有消费者，新增专属叶子。策略输入变化使 policy、runner 回执失效，随 git commit 一次复核，不运行产品链。两个受测提交配置 blob 都是 1020 字节 LF，转换配置样本所得 1061 字节 CRLF 摘要与现场吻合。

07:33 UTC，隔离 Git 夹具发现 worktree add 会复制 config.worktree 的 false，运行配置成为 LF。改为共享 true，仅主根检出使用命令级 false。仅在新建隔离克隆按更改的命令核对三处原始 SHA256 和 status，保留既有提交 blob 的核对。

07:35 UTC，双检确认文档与迁移、策略、执行器三叶，固定配置仅作为夹具输入，未调用其他产品验收。隔离 Git 克隆安装根 LF、双运行 CRLF 三处摘要相符，包含首装及归档排除时 status 均无输出。现场 Windows 权限仍需本机核验。

2027-01-01 05:44 UTC，a8b11bd0 的旧证据单跳假设失效，Plain 在 a6d00c10be50 拒绝第二跳。PM 核实两条固定 43 节点链共 84 个空 Print Name 的目录挂载点。本批仅改 scripts/protected-migration.ps1、test/fixtures/protectedMigration.ps1、test/protectedMigration.test.js、中文迁移手册和本记录。保持 Plain、四个文件链接与新根单跳、原生锁、封存回退不变。预计实现 6 分钟、验证 2 分钟。先核对清单、语法、选择与数据流，仅 git commit 运行受影响的 documents 与 publisher-migration，累计推送复用有效回执。原始缓冲、祖先、持有身份、顺序或终点异常即停。仅隔离夹具，禁止现场、提权、PR、合并。远端同分支核对后停止。

05:47 UTC，双检一确认 documents 30 秒和 publisher-migration 180 秒。双检二核对仅夹具可写临时 Junction，生产函数只读重解析记录，身份摘要只进入旧根核准，文件清单只从固定终点取得。Linux 合成字节及身份，Windows 非提升实测须本机执行。

2027-01-01 06:21 UTC，5995cf78 已过管理员 Preflight，Prepare 第 608 行 Plain 拒绝本机 Git 双硬链接。仅为固定的 git.exe 和 git-lfs.exe 增加专用身份校验及非提升只读 GitCheck。限制 scripts/protected-migration.ps1、专属离线夹具及其 Node 入口、手册和本记录。核对 Prepare 的 ACL、可信 Git 检出和编译调用，不放宽 Plain、审批、锁或切换。预计实现 6 分钟、验证 2 分钟。先做语法、影响和离线调用链双检，git commit 仅触发迁移与文档，累计推送复用有效回执。身份或范围异常即停，不碰现场、不提权、不迁移、不改 Git 安装或系统权限，不提交 PR 或上线。核对同分支后停止。

06:24 UTC，双检一确认 documents 30 秒、publisher-migration 180 秒。双检二核对 GitCheck 只读专用分支和 GitAt 前后固定身份，无现场调用。隔离本地裸仓经同参数克隆、配置、主树和双分离树检出、配置字节与洁净状态通过。仅替换 Git 路径及 Windows 路径比较，未触碰实际安装。两提交编译脚本语法通过，宿主源码一致，使用 PowerShell 随附 .NET 引用离线编译成功，未运行。实际 Windows Framework64、ACL、Git 签名与网络凭据未验。提交基线 5995cf78，累计推送文档基线 896575e3，gate source 仅补累计文档差异，复用其余有效回执。

2027-01-01 06:29 UTC，5da4273d 在双宿主编译后因无序 map 先复制 .runtime-status/game.json 而失败。仅改 scripts/protected-migration.ps1、迁移专用夹具及 Node 入口、手册和本记录。修正生产复制顺序和路径，限制只读失败清单及独立核准的同父原子封存，仅本次精确空状态形态。复核后续 ACL、链接、Git、锁与日志，禁止操作现场、提权、修改服务/应用或自动恢复。预计实现 9 分钟、验证 2 分钟。先核对固定提交文件清单与语法及选择，git commit 负责文档和迁移叶子，累计基线仅补文档并复用已有有效回执，任何身份、范围、权限或漂移异常停止。推送同分支即停。

06:34 UTC，双检一确认 documents 30 秒和 publisher-migration 180 秒，语法及格式通过。双检二核对生产复制、状态权限、链接、固定 Git 清洁检查、空日志、准备屏障及封存边界。离线固定检出样本 1739 项的 FailureWalk、FailureShape 和 FailureRefs 通过，替身只提供文件摘要与大小，未读取现场 ACL。失败目录只读和隔离不运行其 Git 或程序。Windows 原生无覆盖改名、ACL 与实际占用尚未验证。累计推送相对 896575e3 仅补文档基线差异，保留其他有效回执。
