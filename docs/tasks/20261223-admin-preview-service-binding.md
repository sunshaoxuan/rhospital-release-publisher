# 受管 8787 后台只读预览入口

13:43:43 UTC 起，master 6838d5558d1c4e09ca8511d410f3a7d4fab6e89b，codex/admin-preview-service-binding。实现 6 分钟，验证 6 分钟。仅 scripts/run-release-console.ps1、直接消费者 test/releasePublisherCore.test.js、中文操作手册和本记录。服务宿主 CreateEnvironmentBlock 不继承服务变量，启动器在正式工作树和端口读取安装根单字段文件，仅进程内设置只读预览路径。无绑定沿用现状，不配置授权和全局环境。
先核对生成布局、语法、注册输入、命令和超时，再核对调用链与隔离。临时 Git 和 PowerShell 子进程替代实际服务，验证有效、缺失、非正式、冲突、畸形和不安全路径。原生提交仅 documents 和 publisher-plan，推送复用。失效先记录，超时只跟踪原进程。适用检查通过合并并核对远端，服务更新留给 PM。不触及现场、账户、生产、授权、安装、应用或其他仓库。

双检一，策略 5c2df6ca9bad155efeb3a26abc4aa97b01c126ed 已登记启动脚本与核心测试。documents 30 秒，publisher-plan 在 Linux 420 秒，由 node 单并发执行原登记文件。输入齐全，PowerShell 7.4.19 解析和 JS 语法通过。双检二，测试只在自建临时分离工作树启动脚本并拦截 node，不运行服务或读取现场材料。未变更宿主、其他目标和授权契约。Windows ACL 与服务实际环境留给 PM。
重验一。新增测试隔离子进程未配置可写 XDG 路径，PowerShell 初始化失败。仅修正 test/releasePublisherCore.test.js 临时目录环境，git commit 依原生映射重验 publisher-plan 和变更记录静检，保留其他输入有效结果。
