# 游戏镜像嵌套归档检查

冻结基线 ea087b650250421513cdc296d2d3d6942c9bbf32，专用分支 codex/nested-game-image。实现预计 18 分钟，验证预计 6 分钟。超时先报告并跟踪原进程。缺失真实工具、声明冲突、检查失败时停止受影响动作并定位，先登记失效输入再做最小复验。禁止跨仓库、生产采样、构建应用、发布或部署。PM 接续本机发布器更新。

范围为 src/applicationReleasePolicy.js 预检、src/releasePublisherCore.js 生成镜像命令、src/GameImageArchive.java 只读核验、src/changeValidationPolicy.js 与相关输入登记、test/applicationReleasePolicy.test.js、test/releasePublisherCore.test.js 及必要的直接消费者测试。中文标准、应用策略和兼容矩阵、手册、JSON 示例及本记录同步。保留应用声明的步骤顺序、SSO 和资源要求、TAG、完整迁移清单、生产配置、真实 javap 目录版本及字段索引核验。旧数组平铺，新对象显式声明，禁止推断业务归属。

廉价前检核对语法、输入、命令与超时。原生提交按已有映射选择 policy、runner、admin、console、recovery、plan、source 及静态文档。核心被各自的计划创建和候选验证调用，嵌套测试归现有策略测试叶子。合成 JAR 运行实际生成的 shell，固定夹具根路径隔离，覆盖新旧通过、顶层及库排除、SSO、重复歧义、坏包、路径冲突、版本、字段、索引和临时目录清理。真实计划以隔离适配器核对 before-production 停机边界。双检回执与无关证据隔离，推送核对候选和远端基线并复用有效 PASS，不跑全套。完成草稿 PR 后按本次授权合并核对树。

双检一。JS、Python 语法，Java 11 API 编译，差异空白及所有登记输入存在性通过。实际选择静态 documents 30 秒，原生 node --experimental-vm-modules --test --test-concurrency=1 运行 policy、runner、admin、console、recovery、plan、source，分别为 1、1、1、2、8、6、1 个文件，上限分别为 180、180、180、180、300、420、180 秒。使用隔离 OpenJDK 21.0.13 工具和 PowerShell 7.4.19。
双检二。Java 核验器由游戏镜像命令生成函数直接读取，已登记计划、控制台、恢复和 Source 的隔离输入。admin 只按既有共享核心映射执行，不读取游戏镜像夹具。示例和 Python 合成器仅登记在 plan。两类夹具命令均位于 publish-image 之前。容器验收在本地临时导入纯工具镜像，用单独名称、禁拉取和无网络参数，原封运行生成的 sh 负载。负例包含未声明库内的后台类。仅将容器回执摘要保留在 docs/evidence/20261221-game-image/。原生测试用临时根目录替代容器 /app，不调用任何生产适配器。

容器实测。旧数组平铺与 version 1 独立装配的原始容器内命令均返回 0，真实 javap 读取 MARKER_VERSION 为 20，逐项字段和索引检查通过，迁移清单为 1 项，保留原 PASS 标记。未点名的 BOOT-INF/lib/other.jar 放入 x/Admin.class 后返回 1 并指出外层、库和禁入类。临时镜像均已清理。证据只对应合成产物，不代表已验证应用 cda7585f、实际镜像或正式环境。

首轮 plan 172/173，before-production 与声明校验通过。新增测试分配目录的前缀不符合 test/helpers/ownedFixtures.js 的 release-publisher- 约束，尚未执行本项 shell。仅改 test/releasePublisherCore.test.js 的临时目录名。git commit 重验 documents、plan 并继续未运行的 source，复用 policy、runner、admin、console、recovery 和隔离容器证据。
