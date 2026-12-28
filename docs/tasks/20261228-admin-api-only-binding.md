# 后台 v2 受管绑定与 API 专属拓扑

06:56 UTC 冻结。远端 master 5362f22c34a831fecadd151e66e29787d5a7c338，codex/admin-api-only-binding。预计实现 12 分钟，原生门禁 8 分钟。仅发布器离线合成夹具，不接触应用、真实材料、现场、生产和服务，不建 PR、不合并。仅推送当前分支。
范围 scripts/run-release-console.ps1 受管启动，server.js 服务入口，src/adminRelease.js 与 src/adminSourceV2.js 的 v2 拓扑、身份和复核，src/adminHandover.js 单轮批量 ACL，src/releasePublisherCore.js 的复核直接调用。仅现有 test/adminSourceV2.test.js、test/helpers/adminFixture.js、test/releasePublisherCore.test.js、test/fixtures/admin 下合成证明，中文标准、手册、示例和任务记录。保留 v1、旧拓扑、步骤、签名、交接、锁、未决与 15 秒边界。
廉价语法、策略映射、超时和调用隔离双检。预计 documents、admin、console、recovery、plugin、plan、source。原生提交执行、推送按输入复用，不跑全套。失败先登记最小失效依赖，超时仅跟踪原进程。

双检一，策略 8be2c2cf893bc6eaf70b0f34634af326a72dcd44 未变。原生 Node 单并发，文档 30 秒，admin、console、plugin、source 各 180 秒，recovery 300 秒，Linux plan 420 秒。14 条路径已登记，入口、输入、重复和依赖检查通过。PowerShell 解析与 JS 语法通过。
双检二，受管入口、进程隔离、三处拓扑与历史边界、ACL 批量传输及独立采集时序分别检查。无信任文件的首装只用库级合成测试，正式交接与升级用临时分离工作树和回环 HTTP。41 份复核材料用真实 PowerShell 进程与合成 ACL 主体，真实 Windows 权限待本机核验。原有独占历史读取已在每次 verify 内重新核对信任文件，仅删除同轮重复读取，保持工作树核验前后及采集后复核。

07:04 UTC，admin 49/50，41 份 ACL 合成测试第一次 load 失败。先以两个普通路径单独定位 PowerShell 批量读取及回执，不执行产品验证；修复后仅 git commit 复核失效输入，文档仅因本记录更新重验，其他组未运行。

07:04 UTC，定位合成 GetOwner 错返字符串，实际 SID 使用 .Value。仅修 test/adminSourceV2.test.js 模拟 SID 对象，两路径返回 ACL:2。git commit 仅重验 admin 和本记录文档；其余首次检查继续，不变更产品 ACL。

07:09 UTC，plan 173/174，8787 临时材料前缀不符合 ownedFixtures 白名单，仅修正测试前缀，产品代码不变。验证预计增加 2 分钟。git commit 复核 plan 和新增记录所在文档，复用 admin、console、recovery、plugin，继续未执行的 source，遇失败只定位对应输入。
