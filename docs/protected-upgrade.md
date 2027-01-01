# 固定保护根的首次受审升级

本流程只从已封印的 896575e3cd721b221a6f720a676b9f9d8a100b8e 切到经独立批准、通过正式发布门禁的发布器 master。工具不执行应用、签发审批、修改 Git 信任、修改旧工具 ACL、自动提权或联网拉取。不得把任务分支作为正式候选。每次只做一项，核对结果并保留证据后再决定下一项。未通过 Windows 验收前禁用于现场。

## 交接要求

沿用[一次性工具目录准备](protected-runtime.md)。管理员从独立受审渠道按原始 SHA256 核验脚本与材料，放入 C:\Program Files\RHospitalMigration\ProtectedRuntime。只用普通单链接文件，以 CreateNew 独占写入，不覆盖已有文件。所有者为管理员组或 SYSTEM，运行用户只读。不得从共享目录启动程序、读取代码或执行命令。使用同一交互 SID 的可信 64 位 PowerShell 7.4 以上新进程，NoProfile，当前目录必须是这个工具目录。可信主机、Git for Windows、Node、系统模块及干净的用户配置和临时目录由维护方独立核准。检查环境中的旧授权，先按独立审批解决冲突。

| 文件 | 核验条件 |
| --- | --- |
| protected-runtime.ps1 | a564ef86 原始文件，SHA256 固定 11703e8461af65c1a5f67393943f91f2e7dc5e22438b0a33562201f3dafd6be5。只加载限定函数。 |
| protected-upgrade.ps1 | 按本次交付的提交和原始摘要独立审查。 |
| publisher.bundle | 由可信正式克隆交付的单一 refs/heads/master 包，须与经审批的远端完整提交一致。安装端只解包对象，不移动安装根 master。 |
| release-source.json | 原生 changeValidationGit.gate 在正式干净候选上以 publisher 和 release-source、基线 896575e3 完整值返回的原始结果。state 为 PASS，candidateTree 与 policyIdentity 均为候选树，保留 changedPaths、selectedKeys、checks 和 baseline。 |
| upgrade.json | 独立审批记录，原始 SHA256 经独立渠道交接。审批人负责核对实际远端 master、完整原生测试及发布回执。不得用自行构造的 PASS、云端单测或本工具结果代替正式门禁。 |

upgrade.json 恰有以下字段。protocol 为 publisher-upgrade/v1，repository 为 https://github.com/sunshaoxuan/rhospital-release-publisher.git，baseline 为上述完整旧提交，master、tree 分别为正式提交和树的 40 位小写值，sid 为交互账户 SID，expires 为整数 Unix 秒，formal 为 PASS，rollback 为明确布尔值。其余十项为小写 SHA256。host 为旧宿主，oldContent 和 newContent 为两份 Windows 检出的 publisherVersion 内容指纹，history 为历史原件，bundle、source、tool 分别为包、原生回执及升级工具原字节，git 为 C:\Program Files\Git\cmd\git.exe，gitConfig 为安装根 .git/config，snapshot 为下述清单。版本指纹不得用 Git 树摘要替代。审批必须在整个维护和预留恢复期间有效。

snapshot 按原字节计算。每行为相对名、等号、文件 SHA256。安装根的 .release-history.json、.release-jobs.json、.release-history-migrations.json、.release-history.json.admin-first-install 以及 .service/semantic-diagnostics.clixml、.service/migration.json、.service/migration.json.sealed 必须存在。另从 .service/evidence 下收录 .runtime-status 与 .supplemental-verifications 两目录内全部子项，名称从这两个目录名起算，分隔符用 /，子目录值为 /，不收录两个顶层目录自身。全部行按 Ordinal 排序，以单个 NUL 连接，不加尾分隔，UTF-8 无 BOM 取 SHA256。任务文件须为空数组加 LF。禁止旧版指向已迁移历史，存在 history、worktrees、绑定、归档、未决、临时文件或证据链接异常均停止。

## 默认只读核对

交互运行用户须事先按独立审批精确信任安装根、旧树及新树完整绝对路径。用户全局 safe.directory 不能使用通配或重置，禁止对共享根放行。新树位于安装根 .service\releases 下，目录名为正式提交前 12 位。普通用户在可信目录单独调用。

~~~powershell
.\protected-upgrade.ps1 -ApprovalSha256 $approved
~~~

Check 只读，拒绝提升，不试写。准备前 prepared=False 表示还没有候选树。准备后需以普通用户再次取得 prepared=True。已经完成切换但尚未进行状态迁移时，CHECKED 要求新版本的 protectedRuntime 为 1 且 adminBinding 为 none。只访问固定 8787 的 version 和 jobs/active，绝不调用应用检查、计划或执行。

## 经批准的单项维护

独占维护窗口，隔离入口和其他写入者，保留独立备份。以下为互相独立的命令参数，均需显式审批，工具不会自动进入下一项。

| 参数 | 边界与停止条件 |
| --- | --- |
| -Action Prepare | 旧服务保持运行。检查离线包、祖先、变更路径和受审启动文件的 Git blob。准备唯一新分离树并复制同一宿主，预建 release-console.log，仅该文件增加运行用户 Write。沿用三份状态链接、诊断链接和两个证据联接点。拒绝预占和脏树。 |
| -Action Switch | 只接受已准备树。先获取原生 update 锁，再创建旧运行树独占版本屏障。须得到 UNCOMMITTED_CHANGES、相同内容指纹、原宿主 PID 和空闲。停服并确认监听消失后转存本次屏障，继续持锁。再次核实原件和候选才改 SCM，启动后核实进程链、身份、UP_TO_DATE、内容指纹、未绑定、空闲和状态摘要。仅 RELEASE VERIFIED 后才算完成。 |
| -Action Rollback -Token 本次令牌 | 只供明确批准回退且切换中断的事务。原操作进程须已退出，记录、未释放的原锁及退役屏障须匹配。只接受精确的已停服务或可确认空闲且身份一致的新服务。恢复前再次验证旧树与全部原状态。禁止在状态已迁移、已成功释放、身份或任务不明时回退。 |

失败立即保留锁、屏障、树、日志、令牌和安装根 upgrade 加令牌的审计目录。启动超时且无法确认任务时不得强停或猜测回退，需要独立事故复核。未完成 Prepare 前的新版只要求能响应只读探针，发布动作仍由锁及运行目录检查阻止。核对新版后才可另按运行手册审批准备历史和工作区。原 update-publisher.ps1 不用于此布局。
