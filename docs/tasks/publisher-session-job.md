# 发布器 Windows 宿主跨会话修复

冻结远端 master ae623b6daf5ff68399d984e370b4c6127cd65969，独立 codex/publisher-session-job。范围仅 service/RHospitalReleaseConsoleService.cs、test/releasePublisherCore.test.js 和本验收记录。896575e3 与本基线使用同一宿主源码 blob 8bed48b037a16fe2d86944a23c98363b75951e8a。只提交并推送本分支，不操作现场、应用、来宾分支、升级工具、PR 或部署。

直接消费者为 Framework64 服务构建、宿主生命周期、既有 publisher-plan 服务测试。先做语法、候选输入及原生选择检查。测试仅编译宿主并通过合成进程、令牌和作业边界验证跨会话、残留子树、失败及停止竞态，不启动服务。原生 git commit 负责 documents 和 publisher-plan，限时 30 和 420 秒，预计 1 至 2 分钟，推送复用有效回执。失败、未知选择或超时停止定位，按失效输入记录最小重试。禁止运行全套及重复来宾测试。

## 依据与边界

[微软 AssignProcessToJobObject 文档](https://learn.microsoft.com/en-us/windows/win32/api/jobapi2/nf-jobapi2-assignprocesstojobobject)要求作业内进程与作业同会话。旧服务 OnStart 创建一次作业，注销后同用户换会话仍复用，符合分配拒绝现象，但仅凭错误码无法断言唯一原因。按 [Job Objects](https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects) 的终止与记账语义，先终止旧作业，限时查询 ActiveProcesses 为零再允许替换，不能把主进程退出或作业句柄信号当成全树清空。

启动时逐次创建匿名且不可继承的 kill-on-close 作业。沿用 WTS 交互令牌和预期账户筛选，不放宽权限，不增加脱离作业选项。挂起创建后按原句柄分配，核对会话后才恢复。分配失败时直接终止未纳管的挂起进程并等待，已分配的失败由该次作业清理。未确认退出或清空时保留所有权，禁止启动下一代。停服时仍关闭作业，清理未确认须独立排查。退出回调只处理当前实例，停服、清理、替换在同一把锁下处理。单纯断开 RDP 且原进程仍存活时不抢占。

## 独立 Windows 验收

仅供另行审批的隔离 Windows 环境。每项单独核对，失败即停。不得使用现场状态、凭据或应用。云端测试用合成接口编译执行生产生命周期主体，不能验证 Windows 内核行为。

1. 使用目标机 Framework64 编译并独立记录二进制摘要。按原服务配置核对 SCM 身份、预期用户及首次交互会话，确认唯一监听和宿主、PowerShell、Node 进程链。
2. 保持宿主 PID 不变，注销原会话，确认旧树退出。让同一用户登录另一 RDP 会话，核对新 runner 日志、PID、令牌 SID、会话与唯一监听，确认无连续分配拒绝。错误用户不得接管。
3. 在隔离故障测试环境观察分配失败、恢复失败和主进程退出后的残留子树。不得有未纳管进程执行、遗留监听或两代重叠。查询失败期间不得启动下一代。
4. 分别在挂起分配期间和退出回调到达时请求停止。核实无重启、无旧回调关闭新作业、无残余子进程及句柄增长。复核非正常宿主退出时的内核关闭清理。

## 受管升级影响

旧源码原始 SHA256 为 a801d7c71fccf50677d53b6e511e0a63bca414f0acd9e0519bb8df54809df60d。候选源码 blob 为 86522ee6224f1649cb6e9619f1959840650d17a1，原始 SHA256 为 053f902b70827d824a8eeeef1512e2594f1d65ce965062c30e7b101a539b8a02。正式 protected-upgrade.ps1 的 CandidateIdentity 固定旧源码，PrepareTree 复制旧宿主，现有流程会拒绝此源码，单独替换源码也不会更新已安装程序。后续须独立审查构建、宿主二进制身份、升级与回退对称性及重新审批。此次未改任何固定值。
