# 离线来宾验收冻结记录

远端 master ae623b6daf5ff68399d984e370b4c6127cd65969，树 14201265e6f2f8868386ec57f28294d87c5add32。只提交 codex/offline-guest-acceptance。范围为 scripts/offline-guest-acceptance.ps1、test/offlineGuestAcceptance.test.js、src/changeValidationPolicy.js、test/changeValidationPolicy.test.js、docs/offline-guest-acceptance.md 与本记录。禁止修改正式工具、运行时和审批，不发 PR、不合并、不部署、不接触任何现场或应用。

仅支持无外接网卡的专用 Hyper-V Windows 来宾，按虚拟硬件及隔离实证准入，不按 Sandbox 名称判断。成功与同步中断回退必须为独立试验，允许同一 VM 恢复空白快照后重用硬件标识，每次独立编号、授权和证据。外部负责 VM 隔离、只读介质、授权、宿主构建、Git 信任和升级审批。来宾脚本只消费原始材料，用合成状态和真实 SCM 对接固定原版接口。云端仅解析脚本、运行纯判定及合成管道正反例，不启动来宾入口或实际服务。真实 Windows 验收留待外部。

原生选择 documents 30 秒、publisher-policy、publisher-runner、publisher-guest 各 180 秒，预计一分钟内。策略和执行器消费者来自新增有界测试注册。来宾组读取自身脚本、测试及原版升级脚本的中断点，不依赖现场、应用或其他测试结果。先检查选择、语法、传递输入及失败隔离，正式检查由 git commit 触发，再用推送回执核对。未映射、超时或失败停止定位，按实际失效输入记载后最小重试，保留有效 PASS。
