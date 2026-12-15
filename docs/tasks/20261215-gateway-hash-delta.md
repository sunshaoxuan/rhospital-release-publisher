# 双网关差异传输

基线 master f3dfc74ff24ffc58a6b2e6084a19c4a7f6b55a3f，应用参考 03a734dd29ba833a3242a2fdfe86770fa91ebd1b 仅作背景，范围来自镜像 TSV。只在发布器分支工作。

冻结范围与时间预算（分钟）
1. scripts/game-static-assets.mjs 和同目录远端 Python 助手，stage 与隔离演练共享清点、差异、校验与安装，20。直接消费者为原有步骤日志、正式结果及历史 stepSummary.logs，public/app.js 渲染。保留步骤顺序、失败停止、固定门禁、逐文件 HTTPS、浏览器验收和历史版本。无应用动作。
2. test/gameStaticAssets*.test.js、test/changeValidationPolicy.test.js、src/changeValidationPolicy.js 及标准、手册、本记录、docs/evidence，15。双检登记的 publisher-plan（脚本、演练、实际计划调用）、publisher-console（日志和历史）、publisher-policy 和 publisher-runner（输入闭包变动）、documents。语法、绑定和选项先检，再审独立调用、失败隔离及正反例。仅临时目录、回环 SSH 和隔离浏览器。覆盖空、同、增删改、跨路径、两端差异、损坏、丢失、中断手动重发、回滚、伪造与链接。独立捕获包并对照原 tar。
3. 原生提交候选检查 15，推送和 PR 及合并核对 10，正式更新按手册另核环境。未知影响、越界、资材冲突、检查失败或超时停止受影响动作。失败先登记，按源码、命令、策略、环境复用未失效 PASS。不得重复执行全套。PM 负责本机黑盒。

前检发现 .githooks 的两个脚本为 100644 且本地未配置，纳入原文件执行位并设置仓库 hooksPath，脚本内容不变。首轮核对 node --experimental-vm-modules --test --test-concurrency=1，按 policy 登记的 plan 420 秒、console/policy/runner 各 180 秒、documents 30 秒。二轮核对 Python 助手只由 SSH stdin 调用，演练测试只依赖内置库和已登记脚本，UI 直接消费现有步骤证据，不读取其他功能回执。回环传输独立于原生单测。

直接消费者补充 test/releaseConsole.test.js 核对正式结果 plan.steps.logs 和历史 stepSummary.logs 的相同回执渲染，归原 publisher-console，无扩面。隔离 sshd 首次连接因系统 SSH 配置所有权和 /tmp 上级权限失败，改用夹具独立客户端配置、固定主机密钥和临时目录，单独核对 ssh -F config 的 Python 版本后执行首次传输，未重复产品测试。

## 观测与复用

[传输证据](../evidence/20261215-gateway/transfer.json) 由本机回环两个 OpenSSH 端口、独立根、固定密钥产生。每次 SCP 成功后在接收端直接读文件，校对清单原字节和解压后按预期顺序拼接的正文，记录大小和 SHA256，再核对回执。旧包用 tar -czf 对同一候选目录实测。单位 B，旧包为每端，新值为正文加清单，均不含 SSH 控制流量。合计节省按两个旧包与两个新传输文件总长比较。

|场景|旧包每端|A 正文 + 清单|B 正文 + 清单|双端节省|
|:--|--:|--:|--:|--:|
|首次|13809|12983 + 398|12983 + 398|856|
|零变化|13809|0 + 398|0 + 398|26822|
|同大小 JS 变化|13813|74 + 398|74 + 398|26682|
|A 缺 JS，B 缺其余三项|13811|74 + 398|12926 + 398|13826|

[浏览器记录](../evidence/20261215-gateway/browser.json) 与[历史截图](../evidence/20261215-gateway/history.png) 来自 Chromium 和运行中的发布器。用 buildHistoryEntry 写入临时历史，其他应用查询拦截为夹具。三组共六条渲染通过，控制台和页面错误为空。未访问应用或生产服务。正式更新需要 Windows 服务与管理员环境，云机 Linux 无 pwsh、Win32_Service。

首次提交 policy 测试第 25 行沿用旧数组下标，误将 Python 输入当作 Node 入口。改为逐一核对两个测试入口及助手排除。git commit 只重验 policy 和记录变动的 documents，其余未运行，传输与浏览器 PASS 保留。

本机接续获授权。云端树 0a650e358068c35ee340dd272ce0e2a97c2f9508，Linux 原生 publisher-plan 163 通过、2 失败、3 跳过，依赖 Windows 路径、PowerShell 与进程接口。Windows Python 无 geteuid，限临时夹具映射本机 stat UID，Linux 网关权限校验原样保留。环境与夹具变化交原生 git commit 按登记范围验证，预计 15 分钟，失败停止。云端回环传输及 Chromium PASS 复用。

Windows 首次提交时夹具写入失败，publisher-plan 167/168，唯一失败为 test/gameStaticAssets.test.js 的 os.geteuid。已核对夹具适配落盘，仅更改测试及本记录。git commit 重验原生最小组 publisher-plan 和 documents，预计 12–15 分钟，保留 policy、runner、console 及云端回环和 UI PASS。

第二次 Windows 提交 publisher-plan 167/168，回滚夹具调用 utime(follow_symlinks=False) 不受 Windows 支持。仅测试适配，强制核对 no-follow 参数和普通单链接文件。git commit 重验 publisher-plan 与 documents，预计 14 分钟，保留 policy、runner、console 及 Linux 实测 PASS。
