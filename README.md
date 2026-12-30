# 纸感制卡系统 | Paper FSRS

基于个人原有 **Paper FSRS** 制卡工具升级而成的移动端友好英语/多语种间隔重复学习应用。保留纸感流动视觉、FSRS 算法、Markdown 个人手记、语音朗读与 AI 摘录能力，同时补齐了内置 324 词独立词库、移动端适配、逐条学习记录明细与真实统计视图。

## 主要功能
- **开箱即用独立词库**：首次打开自动从 `data/words.json` 导入 **324 条**软件工程核心英语词汇到 `English` 牌库（含音标、释义、分类、例句与中译），无需先配 API Key。
- **FSRS 学习闭环**：语境挖空回忆 → 揭晓音标/发音/三维标签/原文/手记 → `Again / Hard / Good / Easy` 四档评分 + 卡片滑动动效 + `Z` 键撤销。
- **学习记录与统计**：新增独立 `📊 记录` 页，展示累计复习次数、累计耗时、连续使用天数、应用打开次数、**近 7 天真实复习柱状图**、各功能使用频次、按天筛选明细列表与 **CSV 导出**。
- **多牌库与 AI 制卡（可选）**：支持自定义牌库及维度，配置 API Key（Gemini / OpenAI / DeepSeek / Qwen）后可粘贴文章或截图自动提取制卡。
- **全本地持久化**：所有卡片进度、学习记录、热力图与设置均存于 `localStorage`，刷新/重开不丢失，并支持 JSON 全量备份与恢复。

## 线上入口与仓库
- 线上访问（手机可直接打开）：https://2219291904.github.io/codeword-vocab/
- GitHub 仓库：https://github.com/2219291904/codeword-vocab

## 过程文档
- [agent.md](./agent.md)：结构与开发规范
- [spec.md](./spec.md)：需求规格、3 种学习方法调研与数据结构
- [ui-spec.md](./ui-spec.md)：3 个 UI 设计参考与响应式规范
- [state.md](./state.md)：迭代进度与部署状态

## 本地预览
```bash
python -m http.server 8000
```
访问 `http://localhost:8000` 即可。
