# 双宿主来宾验收冻结记录

基线 origin/master 7128beed11c7bc9b150c86144530932e7923e196，正式树 f11bb3a6fdbb8e22fc2e3c7e091e49ea2aaa8f66，专用分支 codex/offline-guest-host-v2。仅移植 04dc5cd57f391861e044d245048b470ab3af6af2 的 scripts/offline-guest-acceptance.ps1、test/offlineGuestAcceptance.test.js、src/changeValidationPolicy.js、test/changeValidationPolicy.test.js、docs/offline-guest-acceptance.md 和本记录。适配双产物、来宾许可、两侧来源、完整包、真实中断回退与环境限制。正式脚本、审批、运行时和旧分支不动，不合并、不部署、不启动来宾、服务或应用。

直接消费者为来宾脚本及其隔离回归、原生策略与执行器。先核实固定输入、脚本解析、选择和传递依赖。documents 30 秒，publisher-policy、publisher-runner、publisher-guest 各 180 秒。预期一分钟内。策略和执行器复用仍有效的原生回执。仅 git commit 调度正式验证，推送核对回执。失败、未知范围或超时停止定位，记录失效输入及最小重试。云端仅合成接口、静态顺序与同步管道测试，不能代替 Windows 实证。
