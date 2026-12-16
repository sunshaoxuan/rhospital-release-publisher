# admin 独立目标交接

精确基线 61a72de2469d945a938b2b184eee22531cd6ca04。用户范围止于发布器代码、隔离夹具、文档和草稿 PR。不得接触生产、其他仓库、路由或自动发版。无正式首发基线裁决。待确认首发、环境参数、应用归属及联调证据。

冻结范围。src/adminRelease.js、src/releasePublisherCore.js、server.js、public/app.js 与 index.html 负责独立目标、历史隔离、声明校验、预览、执行与回执。复用 src/releasePlugin*.js 和 scripts/validate-plugin-candidate.mjs，按直接调用需要扩展，禁止改变游戏与论坛策略。src/changeValidationPolicy.js 登记输入和 test/adminRelease.test.js，按需调整 test/changeValidationPolicy.test.js、test/releaseConsole.test.js。同步中文标准、手册、Schema、最小示例与本记录。

实现预算 20 分钟，验证 5 分钟。语法、注册和选项前检后，隔离浏览器和原生钩子按实际路径执行。新增独立 admin 叶子验证正反例、基线、迁移互斥、回滚及回执。公共核心直接消费者依现有 policy 选择 console、plan、source、recovery，候选与策略变化按映射选 plugin、policy、runner，文档静态检查。复核入口、超时、输入及无关证据隔离。不预跑相同检查，不运行全套。失败、超时、授权或规则冲突停止受影响动作并报告，先登记输入再最小重验，复用有效 PASS，保留原生钩子和补丁。

接续范围确认。游戏开发已确认首次显式声明、完整输入闭包、独立授权、确认无历史、失败只撤新增后台。正式首发机制待用户批准。补充 test/helpers/adminFixture.js、test/fixtures/admin/driver.cjs、docs/design/admin*.example.json 和 docs/evidence/20261216-admin/。隔离 Docker 在无网络容器使用静态探针、模拟制品和导入镜像，单独核对哨兵容器和适配器调用。浏览器使用回环控制台与隔离 API。

第一轮核对。语法、差异空白和输入存在性通过。原生 node 测试按 policy、runner、admin、console、recovery、plugin、plan、source 顺序，分别 1、1、1、2、8、1、6、1 个文件。Linux 上限依次 180、180、180、180、300、180、420、180 秒，文档静态 30 秒。第二轮核对。核心直接加载后台模块，候选执行器按目标延迟加载，后台叶子使用临时 Git、独立历史及文件驱动，不读取游戏截图或历史业务证据。只在独立授权和演练勾选下执行夹具，正常预览无写入。游戏固定步骤、论坛和恢复逻辑保留，未新增自动连发。

隔离实测。见 docs/evidence/20261216-admin/docker.json。Source 通过，真实 Docker 导入模拟制品镜像，以无网络后台容器内 HTTP 探针获得 200。游戏哨兵 ID、镜像 ID 和静态 SHA256 前后一致，A、B 适配器动作均 0。仅清理本次夹具。运行中的发布控制台用 Chromium 检查选择、勾选、计划、历史镜像身份，API 使用夹具计划和回执，浏览器无错误。见同目录 browser.json、preview.png、history.png。未验证真实应用构建、数据库、环境驱动、生产连通、路由和实际回滚。联调协议及待确认项见中文操作手册。

原生提交首轮候选树 b59e5ff03fbd685cffa752413a203b32f4a80063，策略 blob d489b4140a502a3e09286ba3d53d99b9f094fe4b。文档、policy、runner、admin 六项、console、recovery、plugin 通过。plan 168/171，三项 spawn powershell ENOENT，source 尚未执行。临时补入微软 Debian PowerShell 7.4.19（包 SHA256 bbd6fdb8e97bd7533b21cb01d7ca876a084bf485fb46f26fd3f70e775f089fc2）。最小重验 git commit，任务记录更新影响文档，原生 runner 将 PATH 纳入所有 Node 叶子的回执身份，补入运行时后旧环境回执无法复用，复用隔离 Docker 与浏览器证据。未绕过钩子或修改失败测试。
