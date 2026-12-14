# RHospital Release Publisher Rules

## 发版插件文档标准（强制）

- 以后游戏和论坛发版统一遵循[中文发版插件标准 v1](docs/design/release-plugin-producer-v1.md)和[中文操作手册](docs/release-plugin-handbook.md)。修改协议或通用能力时同步更新文档，字段可解析与实际执行能力分别核对。
- 普通业务检查、映射和输入闭包归应用插件，使用已有能力时不得向发布器新增业务登记。历史设计、事故和阶段任务只保留原范围证据，不作为当前操作要求。
- 文档任务只执行相关静态检查，不运行产品套件、构建、服务更新或生产动作。原生检查、回执复用、生产前停止及实际生产授权按手册分阶段执行。

## 游戏发布决策权与报告（强制）

- 游戏发布器只执行游戏 `master` 指定提交的发版资材所声明的动作、测试、门禁、顺序和结果处理。不得自行选择、追加、跳过、推断或改写发布决策，包括基线、重试、补偿和回滚。资材缺失或冲突时停止受影响动作并报告，禁止自行补默认策略。
- 发现已有或拟新增的自主逻辑，先向用户报告代码位置、触发条件、资材依据、实际行为、影响及待裁决问题。由用户决定是否允许及适用范围。未裁决前不得自行保留为例外、删除安全检查、改测试认可该行为或发布相关变更。与既有固定门禁要求冲突时同样上报，不得绕过。快速迭代不替代用户裁决。
- 游戏发布动作与发布器自身开发验证分开记录。调查参见[发布器失败调查 Prompt](docs/tasks/20261214-publisher-investigation-prompt.md)。

## 发布器云端开发策略（强制）

- 本地 PM 会话负责需求、设计、开发方案、验收标准、云端派单与进度跟踪。项目中的开发要求一律作为 Codex 云端派单处理。发布后的黑盒验收在本机进行，持续保留 PM 会话管理其他会话。
- 云端从项目发布主分支 `master` 建立专用 `codex/<task-slug>` 分支，负责实现、文档同步、受影响单测和候选验证，并提交指向 `master` 的 PR。云端单测和适用合并检查通过后，直接合并该 PR，核对远端合并提交，并启动发布器发版流程。发版沿用项目正式门禁；发布完成后以实际发布版本供本机进行黑盒验收。保留原生钩子和其他任务分支，仅清理已合并的任务分支。
- 会话对应交付已进入远端 `master`，或该会话目标已有明确的测试验收通过证据，即可归档。涉及后续验收或其他尚待落实的独立工作时，在对应的在办会话中继续跟踪。归档前核对提交、验收记录及后续交付关系。

## 发布器快速迭代与持续交付（强制）

- 发布器每批开发完成后，立即进入原生提交、推送、PR 合并和正式发版流程。适用检查通过并核对远端 master 后立即发布，不攒批次、不等待重复确认。用户指定本地开发时沿用同一交付要求。
- 发现阻塞问题立即定位并最小修复，记录失效输入，只重跑受影响检查，保留其他有效结果。现场失败先按正式恢复流程保护在途任务与状态，再修复并重新集成发布。核对实际运行版本并完成本机黑盒验收后才算交付。
- 仅限发布器自身。不得绕过原生钩子、正式安全门禁或启动应用发版。纯文档批次仍只做静态检查。

## Source Validation

- Source rebuild and its related commit/push/release checks use the explicit task baseline or actual production baseline according to their stage. Execute only affected tests, reject unknown scope, and never fall back to full Maven/npm/product suites. Formal release retains migration, image identity, pre-deploy, runtime and rollback safety. Existing unconditional full-backend wording below is superseded for this workflow.

## Verification Freeze And Rerun Stop Rule (Mandatory)

- 执行前冻结本批变更路径、直接消费者、检查清单、预计耗时和停止条件。先完成廉价前检；由原生提交或发布门禁负责的检查交给该门禁执行，不先预跑同一套。
- 开始正式验证后停止顺手优化和追加审查。只有具体证据证明问题直接阻止本批验收时才最小修复；独立问题记录到下一批，不得自行连续开启追加批次推迟交付。新用户要求明确分批处理。
- 每次重复验证前，在原任务记录用一行写明失效输入、依赖关系、受影响检查、最小重跑命令和仍可复用的 PASS。相同有效输入禁止重跑；纯文档、规则、回执和格式修改只做相关静态检查。
- 证据按检查实际拥有的源码、依赖、命令、执行策略和相关环境复用。汇总状态、整仓树或无关全局文件变化不能单独成为其他检查重跑的理由；提交、推送、写回执和最终复核不重复执行相同验证。禁止为本规则新增可执行门禁。
- 已有运行只跟踪原进程。超过预计耗时先报告真实进度和卡点，停止启动额外检查；禁止重启同输入检查或扩大到全产品求通过。全产品回归须有明确授权或可证明的全局影响，存在门禁和保险起见均不足以构成理由。
- 本批必需项通过后立即交付，仅收尾原生提交、推送和本任务清理。用户质疑耗时或范围时，立即停止新增验证，说明已完成、进行中和剩余项并收窄范围。规则冲突须明确说明，禁止绕过原生钩子、伪造 PASS 或省略真实生产安全检查。

## Bounded Impact-Based Testing Rule (Mandatory)

- 改哪里就测哪里。日常开发、提交和推送以本次任务基线到候选的实际变更选择检查；生产基线到发布候选的累计差异用于正式发版，禁止把全部未发版功能自动带入每次局部修改。
- 执行前写明变更路径、受影响行为与公共契约、直接消费者、选中检查、扩展理由、预计耗时和停止条件。共享契约变化可扩展到明确受影响的消费者；测试脚本互相调用、历史回执相互引用不能成为产品影响范围扩张的依据。
- 每个功能验收器必须是有明确输入和成功协议的叶子检查。禁止调用其他功能的完整验收、递归启动预检、为了获取源码哈希而运行其他验收器，或把无关历史截图和回执变成当前修改的前置条件。共享源码身份读取使用纯函数。
- 先检查选中范围的语法、配置、绑定、依赖和计划，再编译或执行耗时测试。纯文档、注释和不改变行为的格式修改只做相关静态检查；不默认触发 Maven 全套、npm 全套、Docker 构建或游戏功能验收。
- 开发阶段运行必要的针对性测试；提交阶段验证受影响行为与必要编译；推送阶段核对实际提交、有效证据、范围覆盖与远端身份。同一稳定输入的昂贵检查取并集执行一次，禁止按子任务、提交阶段和推送阶段重复执行。
- 证据复用须匹配检查拥有的源码及测试输入、依赖、命令、策略和相关环境，并验证完整真实 PASS。暂存候选与实际提交的相关输入一致时保留对应结果；无关文档或其他功能变化不使该结果失效。提交、树、基线和远端身份仍分别核对，禁止伪造或改写历史 PASS。
- 正式发版完整执行或复用候选范围内选中的后端与业务检查，并保留构建产物验证和现场门禁；Source通过后Maven只编译打包，不重复测试。全产品回归仅允许有证据的全局影响或用户明确要求，并须提前记录理由。数据库执行、备份、部署和现场运行结果不可用离线测试替代。
- 失败后只修复并复测受影响检查，保留其他有效结果。新增需求、新发现的真实依赖或输入变化先更新有界计划；超时或未知影响应停止并定位，禁止自动追加测试直到覆盖全产品。
- 测试选择必须有正例和反例：应选项不遗漏，无关测试失败不牵连当前验收，重复项只执行一次，未映射影响不能被当成无须测试；无法确定时先补齐影响分析。
- 本规则优先于本文件旧的无条件全量条款。现存可执行门禁的适配属于单独实现范围；规则写入仅做静态核对，不启动旧全量验证规则文字，不临时使用跳过钩子或伪造证据的方式提交。尚未适配时明确报告规则与实现的差距。

## Repository Boundary

0. HARD EXECUTION BOUNDARY: Work in this repository may modify, validate and publish only the release publisher itself. Never modify game/application repositories, application release assessments, migrations, scheduler records or production data. Never start a game/application production release, cutover or rollback from this task. Publisher verification uses local tests and isolated fixtures; it must not trigger application publication. A dependency or gate failure does not expand this scope. Stop and report any work requiring another repository or production mutation. Earlier task plans or release authorizations do not override this boundary.
1. This repository owns the release publisher engine, release-state behavior, CheckList validation, release UI, and publisher tests.
2. Application-specific impact assessments belong in `C:\workspace\hospital-backend\release\release-impact.json`.
3. Production environment facts and runbooks belong in `C:\workspace\rhospital`.

## Release Impact CheckList Rule

1. A game or forum runtime change must not enter a formal release plan unless the target commit contains a fresh release impact assessment that exactly covers the production-baseline diff.
2. The publisher must validate the assessment identifier, changed paths, code impact, database impact, risk level, CheckList decision, required checks, and reasons before any build or production action.
3. Core safety checks remain publisher-owned and mandatory. Preserve impact-selected game Source validation, backend compilation/packaging, pre-deploy CheckList and final runtime checks, plus forum source validation, preflight and final runtime checks. The current test-game-backend step packages only after scoped validation.
4. Application business checks referenced by an assessment belong to its admitted release plugin. Publisher generic capabilities and fixed safety steps remain publisher-owned. Validate changed executable behavior under the bounded rule; documentation-only work uses static checks.
5. Database-related runtime changes must declare database impact. Changed migration scripts must keep the migration safety gate and select `apply-database-migrations`.
6. Release history must retain the assessment identifier, risk, database impact, decision, covered runtime paths, and selected checks for audit.
7. Missing, stale, incomplete, excessive, unknown, or unavailable CheckList declarations must fail closed during plan creation.

## Verification Rule

1. Publisher changes must pass the tests selected from their actual module and public-contract impact before commit. Full `npm test` is reserved for formal publisher release, evidenced global impact or an explicit user requirement; documentation-only changes use static checks. Apply the bounded rule and record the selection.
2. CheckList-gate changes must include successful and failing tests for game and forum paths where applicable.
3. UI changes require a running release console, browser inspection, console inspection, and screenshot evidence before completion.

## Independent Validation And Double Check (Mandatory)

1. Select feature checks from actual candidate impact under the bounded rule. Empty applicable feature selection is valid. At formal release, backend, migration, pre-deploy and final runtime checks retain their safety requirements; routine commit/push checks use their own bounded responsibilities.
2. A feature validator owns its business evidence. It must not invoke another feature's full acceptance, inherit its PASS, require its historical screenshots, or acquire current source hashes by running its validator. Source identity helpers must be pure, path-scoped and read-only.
3. Historical integration commits, local container IDs, captured image IDs, test ports and developer-machine state must never become universal release prerequisites. A runtime check must target the selected candidate in the designated release environment.
4. Register publisher check entrypoints and owned inputs in src/changeValidationPolicy.js. Application check entrypoints and success protocols belong to the application's committed release plugin manifest. Broad npm aggregates, recursive preflight calls, unknown checks, extra inputs and duplicate inputs must fail closed. Shared-behavior regression tests require a concrete caller/data-flow reason and the smallest sufficient scope.
5. Double Check has two rounds. First compare selected keys, commands, timeouts and registered entrypoints before execution. Then independently review transitive calls and evidence reads, and verify success plus unrelated-feature failure isolation. A second execution of the same broad test chain does not satisfy Double Check.
6. Add positive and negative regression tests for every changed check: exact selection, missing/extra/duplicate selection, success-protocol completeness, relevant-source drift and unrelated-evidence unavailability. Registering an entrypoint alone does not prove transitive independence.
7. Execute an applicable expensive check once for unchanged owned inputs across development/commit/push. Changes invalidate only results that consume those inputs. Commit/push/remote identity and coverage checks stay explicit; authentic scoped evidence may be reused, and runtime/production checks retain their separate authority. Never rerun a feature chain merely to reread source hashes.
8. Final review must record candidate and policy identities, affected features, retained safety checks, removed dependencies, actual test results and unresolved risks. Automated green results do not waive the independent scope review.
