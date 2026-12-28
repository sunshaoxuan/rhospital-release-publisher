# 发布器保护根迁移工具冻结记录

2026-12-28 07:19 UTC，master 896575e3cd721b221a6f720a676b9f9d8a100b8e。仅离线制作 scripts/protected-migration.ps1 及其专用辅助源、test/protectedMigration.test.js 和隔离夹具、src/changeValidationPolicy.js 与对应选择测试、中文迁移手册及本记录。直接消费者为管理员。保持现有服务、更新器、应用协议和绑定边界不动。预计实现 18 分钟，原生验证 4 分钟。
先核对 SCM、锁、屏障、状态写入、链接、更新和权限边界，再静态检查语法与选择。原生 git commit 负责文档、policy、runner 及迁移独立叶子，push 只核对身份及复用有效证据。双检覆盖输入闭包与正反例，不跑产品全套。仅使用合成目录与替身，不调用现场命令，不签发授权、提权、改现场权限、访问应用、部署、合并或建 PR。身份、范围或互斥无法保证即拒绝对应动作，保留证据。仅实际阻塞项可记录后定向修复。远端分支确认后停止。
\n07:26 UTC，廉价前检发现 Clean 与 PowerShell 7 命名块冲突，已改 AssertCleanTree。只重读受影响的脚本语法，不重复选择检查。双检一确认 documents 30 秒、publisher-migration、publisher-policy、publisher-runner 各 180 秒，代码与夹具只选择独立叶子。\n
双检二，迁移叶子只加载 PowerShell 函数和句柄类型，临时文件模拟旧结构，SCM、监听和权限主体不访问现场。自身独立验证输入、完整退出协议、错误范围、字节变化和服务时序，不读取历史测试证据。两个角色分开，旧根原生锁和屏障仅普通用户创建，管理员只读旧根。原生提交按暂存树验证，身份和结果见门禁回执及交付回复。未实测 Windows 原生 ACL、SCM、重启或更新，后续更新预建日志权限见手册。

07:29 UTC，迁移夹具在 Verify 写封存记录时缺少准备记录 state，实际 Prepare 已提供。仅补夹具模拟的 state，git commit 重验迁移和本记录变化的文档，policy、runner 首次执行，保留其他有效回执。

07:29 UTC，policy 16/17，共享 runner 消费者精确列表缺新增迁移组。仅更新对应测试期待，git commit 复用 migration PASS，重验 policy 及本行文档，runner 首次执行。
