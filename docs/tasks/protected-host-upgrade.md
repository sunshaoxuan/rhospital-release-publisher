# 双宿主升级冻结记录

远端 master f0284e8d1c65468626421405add3d59a17fe8eb6 包含 bd77d2ee，基线树 d4806e1a57fbb8de3f9ac271f93024218bb96068。从此建立 codex/protected-host-upgrade。范围仅 scripts/protected-upgrade.ps1、test/protectedUpgrade.test.js、docs/protected-upgrade.md 和本记录。直接消费者为受管首升、独立审批交接及其离线测试。保留 896575e3 封印、固定运行库和原有检查，分离旧新宿主，不改运行时、构建脚本、来宾或审批。不执行真实维护、应用、PR、合并或部署。

先核实两侧 Git 身份、启动固定值、选项、语法和测试依赖。仅由原生 git commit 触发 documents 和 publisher-upgrade，限时 30 和 180 秒，预计一分钟内。测试只抽取 PowerShell 判定函数、模拟材料和 SCM 输入，不启动服务或执行维护。失败、未知范围、超时停止定位，记录失效输入后最小重跑，推送复用有效回执。后续独立正式门禁、构建审核和隔离 Windows 验收不在本分支执行。
