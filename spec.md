# spec.md — 需求规格与学习方法调研

## 1. 改造目标（从通用制卡到英语专项交付）
在原有个人 **Paper FSRS** 基础上完成四项大改：
1. **聚焦英语学习**：默认移除日语牌库，将 `data/words.json` 的 324 个软工核心英语词自动拆分为 **6 个主题包**（算法与结构、后端与网络、前端与工程、AI 与数据、系统与安全、通用高频，各 54 词）。
2. **三步闭环 + 每日分组上限**：设置默认每组 **10 词**（可调 5 / 10 / 15 / 20），新词严格走完 **学习输入 → 四选一快测 / 纸感挖空翻转自评 → 本轮结算页**；答错或点 `Again` 本轮重练一次并重置 FSRS 短周期。
3. **免 API Key 可用**：内置 324 词与手动新增词卡完全无需 Key；原 AI 文本摘录制卡折叠收进「可选高级功能」，避免评审打开时点到报错。
4. **独立「记录」与「统计」双页**：拆分成两张清晰、适合手机截图的独立视图，完整覆盖作业要求的记录明细与真实统计。

---

## 2. 学习方法调研与选型

| 学习方法 | 核心原理 | 优点 | 局限 | 在本项目中的作用 |
| --- | --- | --- | --- | --- |
| **1. 间隔重复（FSRS）** | 依据难度 `D`、稳定性 `S` 和当前可提取率 `R` 动态计算下次复习时间 | 记忆留存率高，比固定天数更贴合个体遗忘曲线，天然可量化 | 脱离语境易死记硬背 | **主路径（调度内核）** |
| **2. 语境习得（Context & Cloze）** | 在真实技术例句中理解与挖空回忆目标词 | 学会实际工程用法，兼顾阅读与主动回忆 | 缺乏周期调度时易遗忘 | **输入与翻转测试层** |
| **3. 词根词缀法（Morphology）** | 通过前缀/词根/后缀联想同源词 | 成批拓展词汇量 | 专业术语语义特化多（如 `deadlock`、`hydration`） | **辅助补充（可记入 Markdown 手记）** |

**选型理由**：采用 **FSRS 间隔重复 + 语境挖空/四选一自测** 的组合路径，既保留原 Paper FSRS 的算法优势，又能让用户一眼走完“输入 → 练习 → 反馈结算”的学习闭环。

---

## 3. 数据结构（`localStorage`）
- `paper_decks_meta_v2`：6 个主题牌库元数据
- `paper_deck_v2_<id>`：各主题词卡数组（含 `word`、`furigana`、`meaning`、`quote`、`cloze_quote`、`exampleZh`、`note` 及 FSRS 字段 `state/d/s/reps/lapses/last_review/next_review`）
- `paper_records_v2`：逐条真实学习记录，包含 `id`、`timestamp`、`date`、`deckId`、`deckName`、`cardId`、`word`、`meaning`、`mode`（`new`/`review`/`quiz`）、`result`（`again`/`hard`/`good`/`easy`）、`durationMs`、`nextIntervalLabel`
- `paper_activity_v2`：按本地日期汇总的复习次数（驱动 14 天热力图）
- `paper_meta_v2`：`openCount`（打开次数）与 `featureCounts`（各功能使用频次）
- `paper_settings_v2`：每组词数、美/英音偏好、音效、自动朗读及可选 AI Key
