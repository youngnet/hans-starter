# 公园游戏样板执行计划

执行来源：2026-11-06 会话中确认的平板优先 2D 游戏 App 方案。首项交付是一只小兔子、一个公园、水花木三字，在网页及原生测试工程中跑通一轮。

约束：复用 300 字课程与 v1 学习含义；普通拖拽不产生认字答对记录；无提示首答须有有效题目音频、未看提示、未重试；退出、后台、静音取消旧音频；支持点击替代拖拽和减少动画。Spine 在获得可用源工程和授权后接入，当前提供可替换角色渲染接口，不把程序动画称作 Spine。

## 执行清单

- [x] 任务状态、恢复校验与学习记录测试；`src/game/contracts.ts` 为共享协议，`session.ts` 为纯状态机。
- [x] Phaser 场景与角色代理：`src/game/engine/`；`ParkSceneProps` 输入任务、完成、暂停和减少动画；只通过 `onAction` 回传物件操作。
- [x] 活动容器和页面入口：`WorldActivity.tsx` 管理认字题、提示、音频取消、暂停、休息和奖励；不直接由引擎修改学习状态。
- [x] 持久化适配：完整快照同时包含原结构学习状态和场景状态，兼容旧键，并验证刷新后不重复记题。
- [x] Capacitor 双平台测试工程：Android、iOS 工程生成并同步，iOS Preferences 隐私清单纳入工程。
- [x] 定向测试、完整测试、生产构建、平板与手机浏览器 smoke、独立审查。
- [x] 最新 Android 安装包构建与原生设备核验；iOS 依赖下载阻塞与平板真机条件单独记录。

## 验证

状态测试覆盖错误任务事件无效、仅显字产生 exposure、没有有效题目音频不作 independent、提示和重试分类、重复点击去重、损坏存储恢复和重进题目丢弃过期音频证据。

集成测试覆盖完整三字流程、从首页和小游戏进入/退出、刷新恢复、静音/音频失败/切后台、奖励只解锁一次、旧进度兼容。

运行 `npm test` 与 `npm run build`。浏览器核验 1024×768、1280×800、390×844 及触控拖拽。原生编译使用本机 Xcode 与 Android SDK；编译或模拟器验证不能代替真机性能验收。

## 已取得的验收证据（2026-11-06）

- `npm test`：14 个测试文件、113 项测试通过，包含原有学习回归、新公园任务、快照恢复与原生启动读取失败保护。
- `npm run app:sync`：TypeScript 与 Vite 生产构建成功，Android/iOS 同步成功。Vite 仍提示主包和 Phaser 分包超过 500 kB；Phaser 在进入场景时动态加载，尚未做平板真机内存与帧率验收。
- 浏览器：1024×768 完整三字流程；真实触控拖拽和点击均先播放约 0.8–0.95 秒动作，再进入字卡。校验有效音频首答、错误后辅助完成、静音陪读、刷新不重复接触、退出重进清除旧音频证明、奖励只加一轮。追加复验鼠标拖拽，以及动画中途暂停后不产生接触记录，均通过。
- 布局：1024×768、1280×800、390×844 均无横向溢出，任务与认字页可在上述视口内展示；没有捕获到页面脚本错误。机器报告见 `output/park-smoke-report.json`，截图见 `output/park-task-tablet.png`、`output/park-task-1280.png`、`output/park-task-390.png`、`output/park-quiz-tablet.png` 与 `output/park-complete-tablet.png`。
- 独立只读审查发现的嵌套损坏进度覆盖恢复记录问题已修复，并新增 legacy/native backup 回退测试；损坏主记录不会再覆盖完好原生备份。
- Android：最终网页构建同步后，`ANDROID_HOME=/Users/youngnet/Library/Android/sdk ./gradlew assembleDebug --console=plain` 成功。安装包为 `android/app/build/outputs/apk/debug/app-debug.apk`，46,855,841 字节，SHA-256 为 `60c49e9052e0dce865e3736acdec31c8165aa46b9049c5543fa87e69ef02f2e1`。
- Android 真机：已安装并启动于连接的 OnePlus 7 Pro（GM1910，Android 12，WebView 103，CSS 视口 360×746）。通过 App 自身的 WebView 检查接水、听音、认字，直接读取原生 Preferences 确认水字无提示首答已保存；结束本次测试 App 进程并冷启动后，恢复到第二个任务，水字记录不重复。报告见 `output/park-native-report.json`。旧版 WebView 调试截图未可靠合成 Canvas，单独导出并检查 `output/park-native-canvas.png`，确认原画背景和角色已真实绘制；不把调试截图中的简化底图当作完整画面的证据。本轮原生逻辑交互使用调试协议，不能代替平板上的人工触控与性能验收。
- iOS：Xcode 构建未成功完成，Swift Package Manager 下载官方 `capacitor-swift-pm` 8.6.0 时持续连接超时，随后单独连接诊断也超时。工程与隐私清单通过 `plutil -lint`，不等同于编译或真机通过。

## 后续范围

本轮仅交付公园、水花木三个字的可试玩样板。动物与家庭场景、正式 Spine 动画、跨设备同步、商店签名与上架不在本轮完成范围。iPad/Android 平板的真机性能、触感和新引导音频的人工试听仍需验收；当前程序校验不代表已完成这些体验验证。
