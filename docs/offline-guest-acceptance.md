# 隔离 Windows 来宾验收

本工具只验证一次固定发布器升级和一次独立中断回退。云端单测不能证明 Windows 通过。每次只做表中一项，看到预期结果后由独立审核方决定是否签发下一项授权。未通过任一项立即停留在原状态，保全来宾磁盘及日志。禁止在真实宿主、联网机器、已有安装或应用仓运行。

## 先确认能否验收

外部维护方须核实并锁定虚拟机配置，全程禁止热接网卡、宿主目录映射、共享剪贴板、增强会话、来宾文件传送、PowerShell Direct、网络代理、外部存储和其他写入者。用虚拟光驱单向输入。只在来宾关机后离线导出审计证据，不挂接宿主目录。不得携带现场历史、密钥、登录资料、审批或应用。来宾内探测无法证明管理程序可信，也不能防范管理方在运行中更换设备。外部无法证明隔离或授权来源时不要启动。

按可核验条件准入。已实现的硬件检查针对 Hyper-V。[微软标准 .wsb 配置](https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-configure-using-wsb-file)可禁用网络，未提供 D、E 两个独立只读光驱的配置。MappedFolders 属于禁止的宿主映射。标准 .wsb 不满足准入条件。虚拟机 UUID、独立磁盘、交互令牌和真实 SCM 均须另行核实。可以在同一虚拟机从干净快照分别启动 success 与 recovery。快照必须早于 Build。每次使用新 run、独立授权和独立记录。外部登记 run 保证不重放，回滚快照会同时回滚客体内记录。相同硬件 UUID 可以复用。先保存上次证据，禁止在上次完成的安装上继续模拟另一种场景。

## 真实依赖

* 专用 Windows x64，系统和 C 卷标签均为 RH-OFFLINE，非域成员。Microsoft Corporation 的 Virtual Machine，一个 Msft Virtual Disk，C 为 NTFS。仅有 C、D、E 三个逻辑盘。D、E 为只读光驱，标签分别为 RH-GUEST-D 和 RH-GUEST-E。来宾传输、增强会话和虚拟机会话三项服务须可查且已停止。不存在 C:\workspace、安装根、迁移工具目录、同名服务或占用 8787 的监听。
* 唯一可用适配器是 Microsoft KM-TEST Loopback Adapter。仅手工配置 192.168.20.218/32，无 IPv6 外部地址、网关、DNS 或默认路由。只允许本机回环、固定主机地址及标准本地多播和广播路由。不能接入虚拟交换机或实际网段。外部须预先确认无任何映射，工具不替用户修改网络。
* 本地专用分离令牌管理员，UAC 开启，普通桌面登录，控制台会话不变。所有提升进程必须同一 SID。用户目录使用 ASCII 简名。默认提升创建的文件归 Administrators 或 SYSTEM。需要 SCM、CIM、NetAdapter、NetTCPIP、创建本地符号链接和联接点权限，Windows PowerShell 5.1、.NET Framework 4.x、64 位 PowerShell 7.4 以上、可信 Node 和 Git for Windows。固定程序分别在 C:\Program Files 下的 PowerShell\7\pwsh.exe、nodejs\node.exe 和 Git\cmd\git.exe。用户和系统 PATH、临时目录、模块和 Git 系统配置均须独立核准，不允许替代程序、配置注入或任何应用授权环境。
* 同 SID 的 Git 全局配置只含三条 safe.directory，使用正斜杠，分别为 C:/Program Files/RHospitalPublisher、该根下 .service/releases/896575e3cd72 和 .service/releases/7128beed11c7 的完整路径。由外部单独审批并预置，工具不添加信任。
* 审核方独立提供原始材料和摘要。D 根放置下表文件，不加载任何主机共享目录。脚本和协议文件均使用 Git 原始字节。固定命令里的 C:\workspace\hospital-backend 只占位，禁止创建。

| D 盘文件 | 身份 |
| --- | --- |
| guest-tool.ps1 | 本分支 scripts/offline-guest-acceptance.ps1 的原字节，改文件名不改内容 |
| old-host.exe | 仅供旧树 896575e3。独立可信 Windows 构建机按基准 scripts/build-windows-service.ps1 用 Framework64 编译真实 service/RHospitalReleaseConsoleService.cs，源 blob 为 8bed48b037a16fe2d86944a23c98363b75951e8a，审核方提供二进制 SHA256 |
| RHospitalReleaseConsoleService.build.exe | 仅供正式 Prepare 安装到新树。按正式 7128beed 同一构建脚本独立编译，源 blob 为 86522ee6224f1649cb6e9619f1959840650d17a1。禁止复用旧 EXE 或旧摘要 |
| old-build.json、new-build.json | 分别按[正式双宿主协议](protected-upgrade.md)提供 publisher-host-build/v1 独立构建证明，角色 old、new。两份 buildId、内容指纹、产物摘要和证明摘要各自不同，构建者和复核者分离 |
| publisher.bundle | 仅含 refs/heads/master 的自包含完整 Git 包，头 7128beed11c7bc9b150c86144530932e7923e196，树 f11bb3a6fdbb8e22fc2e3c7e091e49ea2aaa8f66，包含祖先 896575e3cd721b221a6f720a676b9f9d8a100b8e。不得使用来宾分支、增量包或浅克隆。独立审核历史及包摘要。Build 在空仓验证包、完整对象、修复提交 bd77d2ee 的祖先关系、两侧源码与构建脚本及回执的 31 条路径 |
| protected-upgrade.ps1 | 原版 3a97b7cc7365d7d4a175fe8ae7827b414ab08c9f68cb68e65283587de5ea7dce |
| protected-runtime.ps1 | 原版 11703e8461af65c1a5f67393943f91f2e7dc5e22438b0a33562201f3dafd6be5 |
| release-source.json | 已有正式原生回执原文，1821 字节，无尾换行，98f75d5879cd6faef05c706c3a7504bb02784a5cf2a91893596fb1483e6d12de。不得自造通过记录 |

## 两类独立材料

E 盘每次提供由外部独立核准的 guest.json。通过可信独立渠道取得其原始小写 SHA256 和工具原始摘要，执行前先独立比对，禁止把待核文件现场算出的摘要当作审批。脚本校验摘要及绑定字段，不签发材料，不提供签名验证或外部登记服务。审核者须能证明签发来源、运行编号唯一、操作人员权限及介质完整性。

guest.json 为无重复键 UTF-8 对象，恰好包含下列字段。除 expires 为 Unix 秒整数外均为字符串。

| 字段 | 值 |
| --- | --- |
| protocol、run、vm、sid | publisher-offline-guest/v2、本次小写 UUID v4、来宾 Win32_ComputerSystemProduct 的小写 UUID、实际本地交互 SID |
| scenario、step、expires | success 或 recovery，本次单项操作的精确名称，到期时间须覆盖操作窗口 |
| oldHost、newHost、oldBuild、newBuild | 按顺序绑定旧 EXE、新 EXE、旧证明、新证明的原始小写 SHA256，每步均必填 |
| harness、bundle、git、node | 分别为来宾工具、离线包、Git 和 Node 原始字节的小写 SHA256 |
| approval | Inspect 与 Build 为空字符串，之后均绑定同一来宾专用 upgrade.json 原始 SHA256 |
| token、incident | 仅 Rollback 使用真实保留令牌与 interrupted.json 原始 SHA256，其他步骤均为空字符串 |

仅 Import 时 E 根同时放置独立审批的来宾专用 upgrade.json，协议为 publisher-upgrade/v2，禁止复制现场审批。严格遵循[原版升级协议](protected-upgrade.md)，使用本次来宾的 SID、状态、工具和版本证据。success 的 rollback 为 false，recovery 为 true。Build 输出 baseline.json 中的旧内容指纹、配置、历史及状态摘要，审核方据此复核。两侧构建证明在 Inspect 前就须齐全。两侧内容指纹需要在同版本 Windows、Node、区域设置及 core.autocrlf=false 的可信独立检出上，分别用对应提交的 src/publisherVersion.js 的 publisherContentHash 计算。不可用 Git 树替代。formal 字段须有独立正式审核依据。缺少任一材料就停止。授权不能从一个场景转给另一个场景。

## 单项操作

每次由可信的新 PowerShell 进程从本地控制台执行。以下只示范第一项，approved 来自外部审核方。后续每次按表更换 Step 和本项许可摘要，不串联。不得手工使用内部 Worker 参数。

~~~powershell
& 'C:\Program Files\PowerShell\7\pwsh.exe' -NoProfile -NonInteractive -File D:\guest-tool.ps1 -Step Inspect -PermitSha256 $approved
~~~

| Step | 身份 | 独立判断 |
| --- | --- | --- |
| Inspect | 普通 | 检查隔离、光盘、空白范围、SID 和 Git 信任，不试写 |
| Build | 提升 | 只在空白客体建库、分离旧树、合成历史及封印、空任务、无凭据诊断占位、两个证据目录与链接。安装并启动手动 LocalSystem 服务。核对旧进程链、监听、Git 版本、空闲、状态未变。核验 baseline.json 后再申请升级审批 |
| Import | 提升 | 独占复制审核材料，不覆盖，不切换 |
| Check | 普通 | 原版只读 Check 应显示 prepared=False |
| Prepare | 提升 | 真实旧服务不变，准备新树，核对 prepared.json |
| Check | 普通 | 重新核准只读 Check，应为 prepared=True，记录输出后方可审批下一项 |
| Switch | 提升，仅 success | 原版持锁切换。核对完整 ACQUIRE、BARRIER、UNBARRIER、RELEASE VERIFIED 序列，新提交、未绑定、状态摘要与完成锁 |
| Interrupt | 提升，仅 recovery | 独立子进程同步接收真实退役屏障行并抛出专用异常。只能出现 RETAINED 和令牌及摘要。保留停服现场，外部审核 interrupted.json 和事务原件 |
| Rollback | 提升，仅 recovery | 必须取得中断之后单独签发的许可。复核子进程与旧进程链退出、停服、无监听、原锁、原记录、屏障及状态。调用原版 Rollback，核对原锁进入完成目录、恢复旧进程和状态 |
| Verify | 普通 | 原版只读 Check。成功场景须指向新提交且 unprepared=true。回退场景 Check 报告的是已准备的候选，须同时核对 completed.json 的 live.commit 为旧提交及原版旧服务实测 |

## 证据和限制

在来宾 C:\Program Files\RHospitalMigration\GuestEvidence 独占保存试验记录，标记 OFFLINE-SYNTHETIC-ONLY。另保留外部许可、普通 Check 与 Verify 原始输出、原版安装根 upgrade 加令牌目录、原锁或完成锁、状态原件和服务日志。合成迁移封印只标识试验来源，不能用于证明真实迁移。根目录及代码只读，运行 SID 仅在 .service 本层有建目录权，CREATOR OWNER Modify 仅继承，历史、任务和日志按原协议限文件写入。

中断点固定在原版移动 retired.guard 后、调用 Activate 前。只验证这一处可恢复中断，不证明断电、强杀或新服务启动后故障。顺序异常、超时、退出不明、PID 复用、证据漂移或审批过期均停止，不杀进程、不删锁、不伪造凭证、不自动重试。审核失败或验收结束后由外部关机隔离并保存证据，按独立流程销毁或恢复干净快照。禁止将来宾服务接入任何实际网络。
