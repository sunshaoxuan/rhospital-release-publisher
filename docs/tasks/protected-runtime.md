# 受保护运行批次冻结

基线 origin/master 896575e3cd721b221a6f720a676b9f9d8a100b8e。仅参考 f55dfce7。限定 server.js、src 下 protectedRuntime、releaseWorktree、releasePublisherCore、adminHandover、adminSourceV2、standaloneReview、gameRetryBaseline、changeValidationPolicy，scripts 下启动、自检维护、历史迁移与恢复入口，test/protectedRuntime.test.js、协议和手册。直接消费者为受管服务、计划和执行、历史读写、交接与恢复。工作树改用固定子目录，根入口链接到唯一原件，首装标记留根，隔离执行批准。旧布局和应用决策保持原样。
先核对语法、路径映射、检查入口和超时。原生提交钩子一次执行 documents、publisher-policy、runner、admin、console、recovery、plugin、plan、source。后五类共享核心或工作树契约。只用合成正反例，覆盖路径、身份、漂移、封存、未决、权限分离和旧布局。预计 3 至 8 分钟，单组按策略 30/180/300/420 秒。未知范围、失败或超时停止定位，保留有效回执。推送仅复核回执及远端身份。无全套、应用、现场或发布操作。
前检 PowerShell 缓存默认只读，切换 XDG 至 /tmp 后执行两份脚本 ParseFile，尚无门禁回执。

前检补充直接消费者 test/changeValidationPolicy.test.js 的精确入口断言，登记既有 test/releaseHistoryMigration.test.js 与新工具测试，纳入同一 admin 组。两个脚本按 PowerShell AST 验证。应用驱动与外部站点仅用本地夹具替身，原 Source、影响评估、签名、部署与恢复门禁保留。
计划组的 gameImageFixture.py 缺少 javac 命令。原 PATH 内补本机 OpenJDK 21 的 jdk.compiler 与 jdk.jdeps 标准 Main 入口。git commit 触发计划组复测和首次 Source，文档因本行失效，其余 policy、runner、admin、console、recovery、plugin 回执有效。

## f7c75572 本机复核后的最小修复冻结

失效输入为旧工具父目录继承的只读主体与 history 误用 ContainerInherit 数值 1，实际 ObjectInherit 为 2。限定 scripts/protected-runtime.ps1、scripts/run-release-console.ps1、test/protectedRuntime.test.js、docs/protected-runtime.md 和本记录。直接影响管理员一次性准备、固定输入解析、状态 ACL 创建、Facts 和启动验权。保留其他门禁与原有回执。先做 AST、语法和选择核对，git commit 原生执行 documents、publisher-admin、publisher-plan，预计 2 至 4 分钟，超时或失败即定位。只用合成祖先、严格子目录、历史子文件继承、拒绝覆盖与链接正反例，不执行 Windows 维护。推送仅核对回执及远端身份。
