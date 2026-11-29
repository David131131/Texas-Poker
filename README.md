# Texas-Poker · Noir Room

6 人桌德州扑克网页游戏 · **单人对抗 5 个 AI** · 服务端权威判定

界面风格为 **Noir Room**（黑色电影 / Art Deco）：墨黑底、暖琥珀顶光、黄铜细线、玻璃片 UI、亚麻纹理卡牌。

![牌桌预览](docs/screenshot-table.jpg)

摊牌结算（牌型、赢家高亮、分池）：

![摊牌结算](docs/screenshot-showdown.jpg)

移动端竖屏：

<img src="docs/screenshot-mobile.jpg" width="320" alt="移动端竖屏" />

---

## 快速开始

```bash
npm install

# 开发模式（前端 5173 + 服务端 8787，热更新）
npm run dev

# 单端口演示（构建后由服务端直接托管 dist）
npm run demo        # → http://localhost:8787

# 仅启动服务端（需先 npm run build）
npm start
```

打开 <http://localhost:8787>，输入昵称坐下即可。想跳过大厅直接入座，访问 `/?auto=1`。

## 玩法

- 6 人桌：你 + 5 个有独立人格的 AI（松紧/激进度/诈唬率各不同）
- No-Limit Hold'em，盲注 5/10，起始筹码 1000
- 完整下注轮、最小加注、不足额 all-in 不重开加注、边池分层、平局余数给按钮左侧
- 每手结束后 5 秒自动开下一手
- 筹码为**纯虚拟道具**，无充值、无提现、无兑换

## 技术结构

```
shared/
  types.ts      卡牌编码、玩家/状态类型、对客户端视图类型
  evaluate.ts   7 选 5 牌型评估（7462 等价类思路，无依赖）
  engine.ts     纯函数规则引擎：状态机 / 边池 / 结算（服务端与测试共用）
  bots.ts       AI 决策：起手牌评分 + 牌型强度 + 底池赔率 + 人格参数
server/
  index.ts      HTTP 静态托管 + WebSocket 网关 + AI 调度
src/
  App.tsx       大厅 / 牌桌 / 操作栏 / 结算条
  components/   PokerTable、PlayingCard
  useGame.ts    WebSocket 客户端
  sound.ts      WebAudio 合成音效（无素材文件）
  styles.css    Noir 视觉系统
tests/
  evaluate.test.ts  12 项牌型测试
  engine.test.ts    5 项规则测试（含 300 手 AI 对打筹码守恒）
```

**设计原则**：引擎是纯函数，`applyAction(state, seat, action)` 只依赖输入。因此同一份代码既跑在服务端，也被单元测试用 300 手随机对局做模糊验证。

## 测试

```bash
npm test        # 17 项，含 300 手 AI 对打筹码守恒
npm run typecheck
```

## 已实现 / 未实现

| 已实现 | 未实现（v1.1） |
|---|---|
| 完整规则 + 边池 + 摊牌 | 账号系统 / 战绩持久化 |
| 服务端权威 + 断线重连 | 语音房 |
| 超时/离线自动托管 | 观战与手牌回放 |
| Noir 视觉、发牌/摊牌动效 | 锦标赛（SNG） |
| WebAudio 环境音效 | Provably Fair 可验证洗牌 |
| 移动端竖屏布局 | 反作弊系统 |

## 合规

本项目**仅用于技术演示与朋友间娱乐**。所有筹码为虚拟道具，不具备任何货币价值，不支持充值、提现或转让。请勿用于任何形式的赌博。

## 文档

- [四版项目计划书](docs/PROJECT-PLANS.md)
- [两周 Vibe Coding 计划](docs/NOIR-ROOM-2WEEK-PLAN.md)
- [四版画风预览](docs/style-preview.html)
