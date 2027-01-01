# 受管发布器迁至保护根

本工具仅供获得现场维护批准的管理员使用。本次交付只做离线模拟。没有启动应用、授权绑定、修改旧 master、签名、自动恢复或自动提权功能。不要在共享目录启动管理员终端、Git、脚本或程序。不要把以下命令串成无人值守脚本。每一步查看结果再继续。

## 信任与前提

* 从独立可信渠道取得已审阅的 scripts/protected-migration.ps1，按交接的 SHA256 用 Get-FileHash 核对。由管理员预先放在 C:\Program Files\RHospitalMigration，工具及目录仅 SYSTEM、Administrators 或 TrustedInstaller 可写，运行用户只读。不得从旧目录复制。用全新的 64 位 PowerShell 7.4 或更高版本，使用 -NoProfile。从该可信目录运行。确认系统盘本地 NTFS、系统工具、模块搜索路径、临时目录、Git for Windows、Git Credential Manager、Framework64 v4 编译器及交互用户的 Node、Git、PowerShell 路径和配置可信。Git 凭据需已能非交互只读访问指定远端。清除影响运行的覆盖环境，核对交互用户与机器均无后台授权、路径覆盖、Git 重定向或 Node 注入。不得关闭证书检查或给共享根加 safe.directory。
* 仅接受 RHospitalReleaseConsole 独立 LocalSystem 宿主，运行用户按域名反斜线用户名和 SID 核准。唯一监听地址 192.168.20.218:8787，宿主、Windows PowerShell、Node 父子关系须匹配。项目参数固定 C:\workspace\hospital-backend，仅比较字符串。旧根 C:\workspace\rhospital-release-publisher 保持 master 265664d 前缀，完整值纳入核准摘要。旧运行目录 .service\releases\5362f22c34a8，宿主 .service\RHospitalReleaseConsoleService.build.exe。工具不调用旧根 Git，不运行旧程序，不迁移旧程序文件。旧进程自行响应版本与任务 GET。旧目录不具备信任，需安排独占维护窗口、隔离其他写入者及访问入口，保留旧根与独立只读备份。若无法落实，停止。
* 新安装 C:\Program Files\RHospitalPublisher 必须不存在。新 master 和运行工作树固定 896575e3cd721b221a6f720a676b9f9d8a100b8e，树 a056971a59f6dfd689f296378fc5e19c2e8ee58c。回退工作树固定 5362f22c34a831fecadd151e66e29787d5a7c338。只从 sunshaoxuan/rhospital-release-publisher 全新 HTTPS 克隆，在两份分离工作树各自编译。两个运行目录共享新根状态。既有 update-publisher.ps1 未更改。
* 运行用户保持原交互会话，确认 Git 信任精确指向新根及两个完整分离工作树路径。受保护目录由管理员组持有，必要时由运行用户在受信个人 Git 配置中逐个添加这三个精确 safe.directory，禁止通配符。保持原认证令牌、诊断凭据所属用户及机器。工具不解密 CLIXML、不读取应用或更新令牌。若需变更凭据或其他环境，另行审批。新根只给运行用户读取和执行，允许写历史、任务、预建 release-console.log、证据目录及创建原生锁目录，宿主程序、service-host.log、Git、代码、诊断、迁移记录、首装标记与归档不授予运行用户写权限。不得扩大到整个 .service。

## 取得原始工具和核准现场差异

Git for Windows 的工作区检出可能自动换行。请从独立可信克隆取得原始 blob，在可信目录的 PowerShell 7.4 以上新进程运行。先核准工具提交和工具 SHA256，两者均来自交接记录。此处工具提交与要安装的发布器提交不同。命令中的目录必须已按上文保护，不得使用旧根。

~~~powershell
$trusted = 'C:\Program Files\RHospitalMigration\review'
$rev = '<核准的工具提交完整哈希>'
$expected = '<核准的脚本原始SHA256>'
$tool = 'C:\Program Files\RHospitalMigration\protected-migration.ps1'
if (Test-Path -LiteralPath $tool) { throw '目标已存在，请先单独审查' }
& 'C:\Program Files\Git\cmd\git.exe' -C $trusted cat-file blob "$($rev):scripts/protected-migration.ps1" > $tool
if ($LASTEXITCODE -ne 0 -or (Get-FileHash -LiteralPath $tool -Algorithm SHA256).Hash -ne $expected) { throw '停止使用该工具' }
~~~

必须直接使用原生命令的标准输出重定向，不能经过管道、Out-File、字符串变量或合并错误流。再次核查文件所有者及 ACL。

* 唯一允许的旧备份是旧安装根 .service\admin-preview-8787.json.preview-backup-20261224。必须为单链接普通文件，facts 中记录其原始摘要或 absent，不进入复制清单。出现、删除或字节改变均使旧核准失效。活动绑定、其他备份名称及其他位置一律拒绝。
* 安装根 release-publisher.config.json 固定 LF 1020 字节，SHA256 为 c57c154c9e8f9a647169f1eb8fc7ca6cfcbb77cad00623a18f22300f8abf4471。运行配置 runtime/release-publisher.config.json 固定 CRLF 1061 字节，SHA256 为 94fb787e97e7c80870dc499ac53aefdd9d4e2aec2c31f632ed23c1ece3e18216。两项均进入 files 和状态指纹。新根只在主树首次检出时禁用自动换行，两份运行树用 Git 的 CRLF 检出。配置禁止从共享根覆盖，状态文件一律按原始字节处理。
* C:\ 根仅对 Authenticated Users 允许创建子目录这一写入例外。工具目录、文件和其他祖先无此例外。新 .service 的创建目录权限仅本级生效，Creator Owner 的 Modify 只继承到子项。普通用户 Fence 读取受保护迁移记录、锁归属和新屏障，不能改新屏障或宿主日志。GuardedClean 只在准备阶段创建新屏障前及移除新屏障后执行，保留完整 Git 状态检查。更换工具后必须重新核准指纹。

## 普通用户只读核对 Git

在可信目录中独立核对原始脚本摘要后，用非提升的 64 位 PowerShell 7.4 或更高版本调用下列命令。仅 GitCheck 允许从已核准的可信副本独立运行。不得在共享旧根运行。省略 Action 会进入管理员 Preflight。

~~~powershell
& 'C:\Program Files\PowerShell\7\pwsh.exe' -NoProfile -NonInteractive -File '.\protected-migration.ps1' -Action GitCheck
~~~

要求退出码 0、action 为 GitCheck、result 为 PASS，launchers 含两个名称。此动作不执行 Git，不读写迁移记录，不获取迁移互斥量，不访问 SCM、旧安装、新安装或应用，不接收 Approved 和 UserSid。它不代替管理员预检。只读检查失败时保留错误，禁止用提权、修复链接或重装 Git 的方式绕过。

* 唯一双硬链接例外为 C:\Program Files\Git\cmd 下的 git.exe 和 git-lfs.exe。要求两个精确长文件名、同一卷、同一创建时间、链接数恰为 2、长度 46464 字节、文件 ID 0x000000000000000000040000000761f4。其他文件继续使用原单链接检查。
* 文件版本必须为 2.50.1.windows.1，原始 SHA256 为 C954FCC8E65A38450895CA65D308ECAEE63F044D16494B5385FAA5E036A3FACB，Authenticode 状态为 Valid，签名证书指纹为 3EB14A3AEF84B7153E139397F0A49E2FAC662B0E。输出 key 按卷、文件 ID、创建时间、SHA256 排列。升级、替换或增加硬链接均须停止并独立复核。
* 工具以不跟随重解析点且拒绝共享写入和删除的句柄固定两个文件，核对祖先、所有者及 ACL。管理员流程在每次 Git 调用前后复核句柄、磁盘文件身份、原始摘要和权限，工作树检查完成后再次验证签名和版本。只启动 git.exe。GitCheck 不验证远端访问、凭据、编译器、服务或运行用户实际令牌。

## 本次 Prepare 失败目录的独立处置

仅适用于 5da4273d 在复制 .runtime-status/game.json 前中断的这一份目录。先核准新版工具的原始摘要，在保护目录内使用已有管理员窗口。保持维护窗口独占，暂停其他管理员操作并关闭失败目录内的终端、编辑器和文件查看器。执行位置不能在失败目录内。以下各行分开执行。把尖括号替换为经独立确认的实际值。

### 第一步，只读清点

~~~powershell
& 'C:\Program Files\PowerShell\7\pwsh.exe' -NoProfile -NonInteractive -File 'C:\Program Files\RHospitalMigration\protected-migration.ps1' -Action ListFailed -UserSid '<运行用户SID>'
~~~

只读结果从标准输出返回。若需要保留，使用终端的安全记录功能，将完整 JSON 保存在受保护的独立审查位置，不得写入任一安装根。清单含路径、身份和权限信息，应限制读取。工具不在失败根执行 Git，不启动宿主，不写锁或迁移记录。检查退出码 0、count 为 1739，检查 facts、files 和 approval，不能自动把输出传给下一步。

* 旧根必须仍为 5362f22c34a8 分离树、LocalSystem 宿主 PID 6204、唯一服务和监听进程链。要求空闲、没有锁、屏障、活动绑定或未决状态。旧安装和证据指纹也纳入审查。
* 只接受 C:\Program Files\RHospitalPublisher。核对祖先及每一项的文件身份、ACL 和原始内容摘要。三棵树的固定检出清单分别对应 504、504、503 个跟踪文件。检查 .git 布局、HEAD、工作树双向指针及仅含首装和归档两行的 info/exclude。拒绝额外对象、链接、复制出的状态文件、绑定、锁、屏障或 migration.json 等阶段记录。
* .service 下只能有空 evidence 和 releases。运行目录仅 896575e3cd72 和 5362f22c34a8，两处 .service 各只有 17920 字节的 RHospitalReleaseConsoleService.build.exe 与空 release-console.log。核对宿主摘要、清单和当次失败记录。独立审批人核准本次 approval 后才可继续。它与正常 Preflight 的 fingerprint 分开使用。

### 第二步，仅在另获批准后隔离

~~~powershell
& 'C:\Program Files\PowerShell\7\pwsh.exe' -NoProfile -NonInteractive -File 'C:\Program Files\RHospitalMigration\protected-migration.ps1' -Action IsolateFailed -UserSid '<运行用户SID>' -FailureApproval '<独立核准的64位小写approval>'
~~~

此步有写入。工具两次复核清单、旧服务和批准摘要。保持父目录句柄，最后释放妨碍改名的后代及原根句柄，以不跟随链接的改名句柄复验根身份。只允许在同一父目录、同一卷中无覆盖改名为 C:\Program Files\RHospitalPublisher.failed-5da4273d。成功返回 ISOLATED 及目标身份。不删除、合并、修复或复制目录，不修改旧根或 SCM。

隔离目录完整保留作审计。其 .git 工作树指针仍记录原位置，禁止在封存目录运行 Git、启动宿主或复用其中内容。若退出非零、目录被占用、目标存在或未收到 ISOLATED，先只读核对两个位置和文件身份，维持旧服务，停止后转人工复核。禁止手工覆盖、改回、清理、自动重试或继续准备。封存目录不得作为回退源。

### 第三步，隔离成功后重新预检

~~~powershell
& 'C:\Program Files\PowerShell\7\pwsh.exe' -NoProfile -NonInteractive -File 'C:\Program Files\RHospitalMigration\protected-migration.ps1' -Action Preflight
~~~

确认新根空缺和旧服务正常，重新核准输出后才能按下文单独 Prepare。禁止复用本次隔离摘要。新复制流程先核对全部源路径、父目录、大小写冲突、目的地及文件摘要，再以逐级父先子后的顺序创建新目录并独占新建文件。遇到重名或缺失父目录立即停止。

## 分阶段执行

两个角色均在各自可信控制台设置下列变量。每次调用使用独立进程，退出码非零立即停止。默认 Preflight 由已有管理员窗口执行，仅检查和打印，不创建目录、锁、回执或更改服务。

~~~powershell
$ps7 = 'C:\Program Files\PowerShell\7\pwsh.exe'
$tool = 'C:\Program Files\RHospitalMigration\protected-migration.ps1'
Set-Location 'C:\Program Files\RHospitalMigration'
& $ps7 -NoProfile -NonInteractive -File $tool
~~~

核对输出 sid、fingerprint、state 和 files。将已独立核准的旧主分支、SCM、完整运行源、旧宿主及各文件摘要同可信备份核对，禁止直接把未核准的现场输出自动传给后续动作。没有可核对依据时停止。两个窗口均以核准的真实值替换以下占位符。

~~~powershell
$pin = @('-Approved','<核准的64位小写fingerprint>','-UserSid','<交互用户SID>')
~~~

1. 管理员准备。期望 PREPARED。旧服务仍运行。核对新根 .service\migration.json 中的身份、状态摘要和两份新宿主摘要。新根已锁定。此时由运行用户确认仅在新根与运行工作树执行的只读 Git 版本查询能读到预期 HEAD。未满足前不得继续。

~~~powershell
& $ps7 -NoProfile -NonInteractive -File $tool -Action Prepare @pin
~~~

2. 原交互用户在非提升窗口建立旧锁及屏障。期望 FENCED。这是唯一正常写旧根的阶段，使用与宿主相同的 publisher-operation.lock\owner.json 和 publisher-update-令牌.guard 协议。不得用管理员替代。禁止其他维护者同时执行。

~~~powershell
& $ps7 -NoProfile -NonInteractive -File $tool -Action Fence @pin
~~~

3. 管理员切换。再次核对旧屏障已被版本接口看见、无在途、PID 和原始文件摘要。仅在旧服务已停、端口空闲后改同一 SCM 项。为避免启动时捕获脏版本，在停机状态撤新屏障，保留新根 update 锁。期望 STARTED_LOCKED。此结果只代表已启动，尚未开放。

~~~powershell
& $ps7 -NoProfile -NonInteractive -File $tool -Action Switch @pin
~~~

4. 监听就绪后管理员验证。核对启动身份、端口、版本、协议、任务空闲、原始状态和宿主。成功后先创建 migration.json.sealed 再释放新锁，期望 VERIFIED。保留旧锁和旧屏障，禁止再启动旧根。保留迁移记录用于审计。

~~~powershell
& $ps7 -NoProfile -NonInteractive -File $tool -Action Verify @pin
~~~

## 停止与恢复

* 准备失败时旧服务不变。保留不完整目标待管理员审查，禁止合并目录或覆盖重做。若仅已 Fence，且没有 migration.json.started，原 PID 和配置均未变，原普通用户可执行下列取消命令，期望 CANCELLED。它只解除本批旧屏障和锁，新根继续隔离。

~~~powershell
& $ps7 -NoProfile -NonInteractive -File $tool -Action CancelFence @pin
~~~

* 若 Switch 停机前失败且原服务仍以相同 PID 运行，查清原因后可显式再次 Switch。若已停机或新服务启动失败且有 started，先确认无孤立进程、无其他监听者、无写入、两端锁完整。管理员可执行下列回退命令。仅使用新根重新编译的 5362f22c34a8，重新读取同一套数据，不复制旧状态，不启动旧根。期望 STARTED_LOCKED，监听就绪后再单独执行 Verify。配置失败且仍停机时，排除故障后可再次显式 Rollback。

~~~powershell
& $ps7 -NoProfile -NonInteractive -File $tool -Action Rollback @pin
~~~

* 服务刚启动尚未就绪时可等待后再次显式 Verify。已有 sealed、任何状态增删或字节变化、任务不空、版本或锁不符、无法证明服务身份时禁止回退。保留双根和现场日志，隔离入口，转人工按最新状态向前恢复。若 sealed 后锁释放失败也按已开放处理，绝不能手工删锁或把 SCM 指回共享位置。
* 拒绝任何未决后台标记、已有绑定、未知状态或非原生空任务文件。三个 JSON 文件使用直达安装根的绝对文件符号链接，诊断链接直达安装根 .service\semantic-diagnostics.clixml。旧 .runtime-status 和 .supplemental-verifications 分别使用下列固定链。只遍历实际物理目录，逐文件按原始字节复制到新 .service\evidence 后重新建链接。保留 .release-history.json.admin-first-install 和可选 .release-history.json.admin-reviewed-v1。安装根和运行配置按下文的两个独立摘要核对。旧日志、历史工作树留在原地，禁止向新根导入旧 Git 或宿主。
* 后续更新仍由管理员通过新根正式更新流程进行。每份新分离树需预置运行用户精确 Git 信任和仅 release-console.log 的写权限。现有更新器不会自动预建该 ACL，未安排可信管理员在启动前完成日志配置时禁止直接更新。禁止把程序目录整体改为可写。归档历史如需在根目录创建或原子替换文件，须先解决该独立写权限需求，不能扩大运行用户对程序根的写权限。

## 旧证据链核准

每条链从旧安装根 .service\releases\5362f22c34a8 起，按下列次序经过 42 个目录挂载点。第 43 个节点 1283dd0937fa 的两个同名子目录必须为实体目录。禁止用系统递归浏览旧链接，禁止修链、缩短、跳转或更改 ACL。

~~~text
5362f22c34a8
a6d00c10be50
70306b8081ae
6838d5558d1c
38073124e264
ea087b650250
89ebc4b37d18
699da0895ae0
61a72de2469d
7654ea74d288
d7caa0bab055
a303537584b1
f3dfc74ff24f
4acc6ebc578e
5ef32885d0e5
c14d57364d5b
575ee02f922e
d202254c9db4
32baa2a0d691
b344963725fc
0615f476d176
7995f370e840
7b592dfb562d
842e34ebbad5
e10f35c23898
bedb7e44565a
3bed315d60dd
441b4b3a3ef6
47c7673bed98
e194b3c1fb1c
771205872ca1
88b4496778ac
e7d3ec2219c2
13666881d589
8a7fce06a96e
577ea9dc3497
05102e46039a
96f41ec9b7ac
864c645bba88
bd0d796dbaeb
21f0999c7b90
e28033497cfb
1283dd0937fa
~~~

每跳在原生不跟随句柄上读 FSCTL_GET_REPARSE_POINT。只接受 0xa0000003，SubstituteOffset 为零，Substitute 是以 \??\C:\workspace\rhospital-release-publisher\.service\releases\ 开头、下一节点 ID 和同名证据目录结尾的精确绝对路径。PrintOffset 等于 Substitute 字节数加 2，PrintLength 为零，末尾两个 UTF-16 零。其他形式即使解析结果相同也停止。

工具分开核对各层实体祖先、每个挂载点和两个终点。持有句柄并重新按路径打开比对卷序号、文件索引、创建时间和原始数据。facts.evidenceChain 记录含路径、下一跳和稳定身份的摘要，进入核准指纹。更换工具后重新核准，不得沿用旧摘要。只在两条链均验证后从固定实体终点枚举，枚举和复制前后复核。新根仍只接受直达新证据目录的单跳 Junction，四个文件符号链接保持直达要求。

## 离线验证

在独立可信开发目录中用普通非提升用户执行，需 Node、PowerShell 7.4 以上，Windows 临时目录须在本地 NTFS 实体路径下。不要在现场目录运行。无需传入现场文件或 SID。

~~~powershell
node --test test/protectedMigration.test.js
~~~

Windows 夹具在新临时目录生成 84 个空 Print Name 的真实 Junction，调用工具的原生句柄读取和复核代码。成功输出应含 links=4 junctions=84 gitPair=2 orderedCopy=1 quarantine=1 native=True，四个文件链接使用替身。Linux 使用合成重解析原始字节、模拟身份和四个实际文件符号链接，输出 native=False。复制夹具直接调用生产复制函数，使用子项在前的嵌套目录。隔离夹具模拟审批和同父改名，不执行现场入口或原生隔离改名。反例包含路径碰撞、清单漂移、目标占用、错误标签、长度、偏移、尾部、越界、回环、跳过、错名及身份变化。运行失败时保留报错，禁止提权重试。夹具不调用工具入口、真实 SCM、克隆、迁移或 ACL 写入，不能证明现场权限、真实进程和服务切换成功。
