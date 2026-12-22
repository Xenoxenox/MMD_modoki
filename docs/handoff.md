# 新会话任务：MMD_modoki · feat/mcp-physics-observation

请用中文沟通，直接推进本地分支开发。目标仓库：https://github.com/Xenoxenox/MMD_modoki 。上一会话完成了服装修复、实测和上游只读调研，**没有创建分支或修改 Modoki 源码**。不要重新换装。未授权向远端推送、发布或替换用户安装的播放器。

## 从这里开始

1. 读 `/mnt/f/modal-goo/workplaces/Claret_Silentcode/Modoki-retro.html` 的 **C、E、G** 节（可提取 `#am-source`）。C 是首个改动范围，E 是测试入口，G 是已核对的源码链接。A、B 是本地验收建议，不是本分支的改动范围。
2. 确认已有检出及其远端；若无，独立克隆上游，不在 `modal-goo` 或模型交付目录初始化 Git。先核对当前默认分支、仓库规则、`package.json` 和已有同名分支，再创建或续用 `feat/mcp-physics-observation`。记录实际基线。上次调研提交 `7c22cf50ebb1042962075b35a57bf7904abb99f5` 不是本机安装版的版本证明。
3. 从 `src/main/automation/app-bridge.ts` 的序列采集前后读数追到 `src/automation/editor-bridge.ts`、`src/physics/physics-runtime-controller.ts` 和实际物理后端。先确认各后端能否观察到**已完成的模拟步**，再沿现有契约实现可选、只读诊断及测试。同步检查 MCP 输入校验、响应序列化、帮助和调用方，确保外部客户端真正收到字段。

## 首个改动的完成条件

- 保持原调用、JPEG、索引和丢样语义兼容。请求诊断时，能区分「时间轴暂停但模拟推进」「可观测而未推进」「物理关闭」「后端无法观测」。未知不填 0。跨场景或重置不能误算差值。渲染结束、调度次数、时间轴帧和模拟步不是同一信号；步数增加也不证明收敛。
- 沿用权限、目标、场景代次、互斥和撤权丢弃机制。采集不能改变播放或物理状态，不暴露模型内容。首批不改 Bullet 默认值，不加自动预滚、图像打分或硬编码服装阈值。
- 用合成资产或上游已有测试数据，覆盖上述状态、默认调用兼容和撤权。按当前仓库命令跑相关单测、类型检查和 `test/e2e/mcp-viewport-sequence.spec.mjs`，记录实测后端和未覆盖项。验收必须指向分支构建；用户正在用的 MCP 不是分支验证。报告分支、基线、改动、检查结果和限制。

## 背景与证据（按需）

用户发现静帧漏掉了头巾、后摆持续抽搐。旧版时间轴暂停在第 0 帧仍在动；服装修复后画面稳定，但旧接口不能排除模拟冻结。大幅跳帧瞬态是另一种现象。案例目录同复盘文件：`logs/hold_vmd.json` 是现有响应样本；`output/reports/mmd_modoki_validation.md` 记录对照、顺播和跳帧边界。仅本地查阅，不上传模型、动作、纹理、截图或含本机路径的日志。新会话不依赖原 Python 内核、旧实例 ID 或 revision。

## Suggested skills（建议技能）

- `ponytail`：开始代码改动时复用现有接口和测试设施。
- `modoki-physics-regression`：做 Modoki 时序验收时使用。操作 MCP 前先读 `help://eval/mmd_modoki`，首调 `mmd_get_context`，只使用获授权的测试场景。
- `diagnosing-bugs`：后端步数与画面矛盾时建立最小复现。
