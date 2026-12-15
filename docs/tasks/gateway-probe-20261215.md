# 游戏网关取样路径 · 20261215

基线 7995f370e8408ce4bfe9268fe6e36511db660cbd，分支 codex/gateway-probe-material。云端容器不可用，用户指定独立本地开发交付。游戏任务 1797289220025-2e338b4f88607 在网关清单首行探测得到 410，原记录保留。用户裁决由游戏显式指定 /sw.js，发布器不选备用样本，不重试，不部署游戏。

同批处理 src/gameExecution.js 解析、src/releasePublisherCore.js 绑定和 scripts/game-static-assets.mjs 路由命令，更新示例、双模式夹具、两份中文文档与日志。只影响前置探测。核对缺失、注入字符、非首行精确匹配、不同网关哈希、歧义、410 立即阻断及无回退。沿用原有 TLS、LOCAL、gate-object、类型及作用域验证。游戏清单在独立仓库提交。未授权游戏生产写入。

src/changeValidationPolicy.js 将脚本及 test/gameStaticAssets.test.js 纳入已有 publisher-plan 及输入，核对选择与去重。先检查语法、映射、清单和差异，再冻结暂存树交原生钩子。文档、policy、runner、console、recovery、plan、source 共用一次候选，直接消费者含 gameExecution 和共享夹具。预算 15 分钟，按原生分组超时，失败只处理失效范围，其他回执复用。PR 合并后以已核实提交执行受控服务更新，检查空闲、屏障、历史和运行版本。以新游戏候选验证生产前边界。
失效输入为 Windows 计划组 420 秒时限。首轮树 90f61caa 的核心 121 例在第 2445 行 transport.json 夹具时超时，未产出完整 Node 回执。仅该平台计划组改为 900 秒并锁定测试，保持原成功协议、用例集合及生产时限。git commit 原生重算 documents、policy、runner、plan 并继续未执行 source，复用 console 和 recovery，预计 12–18 分钟。
