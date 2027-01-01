# 受审升级批次冻结

从专用分支 a564ef86807855ee6f5fc6072c567f718d2808bc 开始。限定 scripts/protected-upgrade.ps1、test/protectedUpgrade.test.js、src/changeValidationPolicy.js、test/changeValidationPolicy.test.js、升级手册、通用手册和本记录。受影响消费者为迁移后固定宿主的维护者、受保护启动与未准备状态的只读探针。复用固定摘要的运行维护工具校验，不改变旧工具、业务决策、发布协议或线上状态。
先核对服务链、Git 布局、锁与旧屏障、脚本语法和选择范围。原生 git commit 跑 documents、publisher-policy、publisher-runner 及新增独立 publisher-upgrade 叶子。仅合成离线正反例，覆盖审批漂移、版本与进程、身份、路径、状态与封印、任务、日志、停止及回退条件。预计 1 至 3 分钟，文档上限 30 秒，其余单组 180 秒。失败或超时先记录，按拥有输入复用 PASS。推送只核对提交和有效回执。禁止现场升级、改权限、初始化绑定或执行应用。
