# agent.md — 协作与开发规范

## 项目简介
- **项目名称**：CodeWord · 软工核心英语词汇
- **目标用户**：软件工程 / 计算机相关专业学生及备考四六级、阅读技术文档的个人学习者
- **核心形态**：移动端优先的零构建静态 Web 应用（HTML + CSS + ES Modules + JSON），可直接部署至 GitHub Pages
- **开发者**：单人独立完成（`2219291904`）

## 目录与模块分工
| 路径 | 职责 | 约束 |
| --- | --- | --- |
| `index.html` | 单页应用骨架、底部导航、弹窗与卡片容器 | 语义化 HTML5，移动端 `viewport-fit=cover` |
| `css/styles.css` | 全局设计令牌、浅色纸感主题、响应式布局、交互动画 | 不依赖外部 CDN / 字体，确保国内手机秒开 |
| `data/words.json` | 独立词库文件（320+ 条软件工程核心英语词汇） | 纯数据维护，增删词条无需修改业务代码 |
| `js/data.js` | 词库加载、分类聚合与检索 | 通过 `fetch` 读取 JSON，兼容部署子路径 |
| `js/srs.js` | 间隔重复（1/2/4/7/15 天）调度算法 | 纯函数，便于测试与验证 |
| `js/store.js` | `localStorage` 状态读写、学习记录、使用痕迹 | 所有写入立即持久化，刷新/重开不丢失 |
| `js/speech.js` | Web Speech API 英美音朗读封装 | 浏览器不支持时降级提示，不阻塞主流程 |
| `js/charts.js` | 近 7 天柱状图、掌握环图、功能频次条形图 | 原生 SVG / CSS 渲染，无第三方图表库 |
| `js/app.js` | 页面路由、学习闭环状态机、事件绑定与结算 | 仅调用底层模块，不直接拼接存储键名 |

## 代码与提交规范
1. **数据与逻辑分离**：学习内容只放在 `data/words.json`，不得硬编码在 JS 中。
2. **真实记录原则**：严禁预置伪造的学习历史记录；所有统计指标必须由 `localStorage` 中的真实操作记录实时计算。
3. **无外部脆弱依赖**：不引入需要 npm 构建或可能被网络拦截的 CDN 资源。
4. **Git 提交格式**：采用清晰的语义化提交信息，如 `docs: add spec and design docs`、`feat: add 320-word bank and SRS engine`、`feat: implement mobile study UI and charts`、`chore: configure GitHub Pages`。
5. **收尾更新**：每完成一个关键模块或部署动作，同步更新 `state.md`。
