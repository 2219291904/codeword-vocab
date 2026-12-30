import { loadWords, getCategories, pickDistractors } from './data.js';
import {
  formatLocalDate,
  getWordStatus,
  isDueToday,
  SRS_INTERVALS,
} from './srs.js';
import {
  loadState,
  markAppOpen,
  incrementFeature,
  recordStudyEvent,
  getStreakDays,
  updateSettings,
  clearLearningData,
  exportRecordsCsv,
} from './store.js';
import { speakWord } from './speech.js';
import {
  renderProgressRing,
  renderSevenDayChart,
  renderFrequencyBars,
} from './charts.js';

const MODE_LABELS = { new: '新学', review: '复习', quiz: '快测' };
const RESULT_LABELS = { known: '认识', fuzzy: '模糊', unknown: '不认识' };
const RESULT_BADGE = { known: 'badge-success', fuzzy: 'badge-warn', unknown: 'badge-danger' };
const FEATURE_LABELS = {
  study: '开始学习 / 新词',
  review: '复习旧词',
  quiz: '快速自测',
  vocab: '词库浏览',
  audio: '语音朗读',
  records: '学习记录回看',
  stats: '统计页面查看',
};

const app = {
  words: [],
  categories: [],
  state: loadState(),
  tab: 'study', // 'study' | 'vocab' | 'records' | 'stats'
  studyView: 'home', // 'home' | 'session' | 'summary'
  session: null,
  lastSummary: null,
  vocabFilter: { query: '', category: '全部', status: 'all', expandedId: null, limit: 40 },
  recordsDate: 'ALL',
  confirmClear: false,
  timerHandle: null,
};

let toastTimer = null;

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

function formatDuration(ms) {
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${(ms / 1000).toFixed(1)}s`;
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}分${String(sec).padStart(2, '0')}秒`;
}

function formatDurationCompact(ms) {
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const min = Math.floor(totalSec / 60);
  if (min < 60) return `${min}m`;
  const hr = (min / 60).toFixed(1);
  return `${hr}h`;
}

function formatTimeHMS(iso) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

function stopCardTimer() {
  if (app.timerHandle) {
    clearInterval(app.timerHandle);
    app.timerHandle = null;
  }
}

function startCardTimer() {
  stopCardTimer();
  app.timerHandle = setInterval(() => {
    const el = document.getElementById('card-timer');
    if (!el || !app.session || app.session.current?.answered) return;
    const elapsed = Math.min(120000, Date.now() - app.session.cardStartMs);
    el.textContent = `${(elapsed / 1000).toFixed(1)}s`;
  }, 100);
}

function getOverviewStats() {
  const today = formatLocalDate();
  const todayRecords = app.state.records.filter((r) => r.date === today);
  const uniqueTodayWords = new Set(todayRecords.map((r) => r.wordId)).size;
  const dueWords = app.words.filter((w) => isDueToday(app.state.progress[w.id], today));
  const newWords = app.words.filter((w) => getWordStatus(app.state.progress[w.id]) === 'new');
  const learningWords = app.words.filter((w) => getWordStatus(app.state.progress[w.id]) === 'learning');
  const masteredWords = app.words.filter((w) => getWordStatus(app.state.progress[w.id]) === 'mastered');
  const goal = app.state.meta.dailyGoal || 10;
  const streak = getStreakDays(app.state, today);

  return {
    today,
    todayRecords,
    uniqueTodayWords,
    dueWords,
    newWords,
    learningWords,
    masteredWords,
    goal,
    goalPct: Math.min(100, Math.round((uniqueTodayWords / Math.max(1, goal)) * 100)),
    streak,
  };
}

function renderTopbar() {
  const pills = document.getElementById('topbar-pills');
  if (!pills) return;
  const streak = getStreakDays(app.state);
  pills.innerHTML = `
    <span class="mini-pill" title="连续使用天数">连续 <strong>${streak}</strong> 天</span>
    <span class="mini-pill" title="累计打开次数">打开 <strong>${app.state.meta.openCount}</strong></span>
  `;
}

function updateNavActive() {
  document.querySelectorAll('#bottom-nav .nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === app.tab);
  });
}

function handleSpeak(wordText, rate = 0.95) {
  incrementFeature(app.state, 'audio');
  const res = speakWord(wordText, { lang: app.state.meta.accent || 'en-US', rate });
  if (!res.ok) showToast(res.reason);
}

function createSessionItems(kind, singleWord = null) {
  const today = formatLocalDate();
  const goal = app.state.meta.dailyGoal || 10;

  if (singleWord) {
    return [{ word: singleWord, mode: getWordStatus(app.state.progress[singleWord.id]) === 'new' ? 'new' : 'review', phase: 'learn', style: 'quiz' }];
  }

  const due = app.words.filter((w) => isDueToday(app.state.progress[w.id], today));
  const unseen = app.words.filter((w) => getWordStatus(app.state.progress[w.id]) === 'new');
  const learned = app.words.filter((w) => getWordStatus(app.state.progress[w.id]) !== 'new');

  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  if (kind === 'review') {
    const picked = due.slice(0, Math.min(goal, 15));
    return picked.map((w) => ({ word: w, mode: 'review', phase: 'test', style: 'quiz' }));
  }

  if (kind === 'new') {
    const picked = unseen.slice(0, Math.min(goal, 15));
    return picked.map((w) => ({ word: w, mode: 'new', phase: 'learn', style: 'quiz' }));
  }

  if (kind === 'quiz') {
    // 快速 5 词自测：优先抽已学词，不足则从新词补齐
    const pool = [...shuffle(learned).slice(0, 5)];
    if (pool.length < 5) {
      pool.push(...shuffle(unseen).slice(0, 5 - pool.length));
    }
    return pool.map((w) => ({ word: w, mode: 'quiz', phase: 'test', style: 'quiz' }));
  }

  // daily：复习旧词（最多占一半）+ 今日新词
  const duePick = due.slice(0, Math.max(1, Math.floor(goal / 2)));
  const newPick = unseen.slice(0, Math.max(0, goal - duePick.length));
  const combined = [
    ...duePick.map((w) => ({ word: w, mode: 'review', phase: 'test', style: 'quiz' })),
    ...newPick.map((w) => ({ word: w, mode: 'new', phase: 'learn', style: 'quiz' })),
  ];
  return combined;
}

function startSession(kind, singleWord = null) {
  const items = createSessionItems(kind, singleWord);
  if (items.length === 0) {
    showToast(kind === 'review' ? '今天暂无待复习旧词，去学新词吧' : '词库已全部学完，可以试试快速自测');
    return;
  }

  if (kind === 'review') incrementFeature(app.state, 'review');
  else if (kind === 'quiz') incrementFeature(app.state, 'quiz');
  else incrementFeature(app.state, 'study');

  app.session = {
    kind,
    queue: items,
    index: 0,
    totalOriginal: items.length,
    results: [],
    cardStartMs: Date.now(),
    current: null,
  };
  app.tab = 'study';
  app.studyView = 'session';
  prepareCurrentCard();
  updateNavActive();
  render();
}

function prepareCurrentCard() {
  if (!app.session) return;
  const item = app.session.queue[app.session.index];
  if (!item) return;
  app.session.cardStartMs = Date.now();
  app.session.current = {
    phase: item.phase, // 'learn' | 'test'
    style: item.style || 'quiz', // 'quiz' | 'flip'
    revealed: false,
    answered: false,
    selectedId: null,
    chosenResult: null,
    nextIntervalDays: 1,
    durationMs: 0,
    options: pickDistractors(app.words, item.word, 3),
  };
  if (item.phase === 'test') {
    startCardTimer();
  } else {
    stopCardTimer();
  }
}

function submitCardResult(result) {
  if (!app.session || !app.session.current || app.session.current.answered) return;
  const item = app.session.queue[app.session.index];
  const elapsedMs = Math.max(400, Math.min(120000, Date.now() - app.session.cardStartMs));
  stopCardTimer();

  const { nextIntervalDays } = recordStudyEvent(app.state, {
    word: item.word,
    mode: item.mode,
    result,
    durationMs: elapsedMs,
  });

  app.session.current.answered = true;
  app.session.current.chosenResult = result;
  app.session.current.nextIntervalDays = nextIntervalDays;
  app.session.current.durationMs = elapsedMs;

  app.session.results.push({
    word: item.word,
    mode: item.mode,
    result,
    durationMs: elapsedMs,
    nextIntervalDays,
    requeued: Boolean(item.requeued),
  });

  // 答错 / 不认识：本轮末尾自动重排队一次，强化即时记忆
  if (result === 'unknown' && !item.requeued) {
    app.session.queue.push({
      word: item.word,
      mode: 'review',
      phase: 'test',
      style: 'quiz',
      requeued: true,
    });
  }

  renderTopbar();
  render();
}

function advanceSession() {
  if (!app.session) return;
  app.session.index += 1;
  if (app.session.index >= app.session.queue.length) {
    stopCardTimer();
    const results = app.session.results;
    const totalMs = results.reduce((sum, r) => sum + r.durationMs, 0);
    const knownCount = results.filter((r) => r.result === 'known').length;
    const fuzzyCount = results.filter((r) => r.result === 'fuzzy').length;
    const unknownCount = results.filter((r) => r.result === 'unknown').length;
    const reviewTomorrow = [];
    const seenIds = new Set();
    for (const r of results) {
      if (r.result !== 'known' && !seenIds.has(r.word.id)) {
        seenIds.add(r.word.id);
        reviewTomorrow.push(r.word);
      }
    }
    app.lastSummary = {
      kind: app.session.kind,
      total: results.length,
      uniqueWords: new Set(results.map((r) => r.word.id)).size,
      accuracy: results.length ? Math.round((knownCount / results.length) * 100) : 0,
      totalMs,
      knownCount,
      fuzzyCount,
      unknownCount,
      reviewTomorrow,
    };
    app.session = null;
    app.studyView = 'summary';
    render();
    return;
  }
  prepareCurrentCard();
  render();
}

function renderStudyHome() {
  const ov = getOverviewStats();
  const hour = new Date().getHours();
  const greeting = hour < 12 ? '早上好' : hour < 18 ? '下午好' : '晚上好';

  return `
    <section class="card hero-card">
      <div class="hero-top">
        <div>
          <div class="hero-greeting">${greeting} · ${ov.today}</div>
          <h1 class="hero-title">${ov.uniqueTodayWords >= ov.goal ? '今日目标已完成' : '开始今天的软工词汇'}</h1>
          <p class="hero-desc">
            词库共 <strong>${app.words.length}</strong> 词。每轮按“看词输入 → 自测回忆 → 即时反馈”完成闭环，自动写入本地学习记录。
          </p>
        </div>
        ${renderProgressRing(ov.goalPct)}
      </div>

      <div class="hero-metrics">
        <div class="hero-metric">
          <div class="hero-metric-val">${ov.uniqueTodayWords}/${ov.goal}</div>
          <div class="hero-metric-label">今日已练词</div>
        </div>
        <div class="hero-metric">
          <div class="hero-metric-val">${ov.dueWords.length}</div>
          <div class="hero-metric-label">待复习旧词</div>
        </div>
        <div class="hero-metric">
          <div class="hero-metric-val">${ov.newWords.length}</div>
          <div class="hero-metric-label">剩余新词</div>
        </div>
      </div>

      <button type="button" class="btn-primary" data-action="start-daily">
        开始今日学习（${ov.goal} 词）
      </button>
    </section>

    <div class="quick-actions">
      <button type="button" class="action-tile" data-action="start-new">
        <span class="action-tile-title">只背新词</span>
        <span class="action-tile-sub">先看释义再自测</span>
      </button>
      <button type="button" class="action-tile" data-action="start-review">
        <span class="action-tile-title">复习旧词</span>
        <span class="action-tile-sub">待复习 ${ov.dueWords.length} 词</span>
      </button>
      <button type="button" class="action-tile" data-action="start-quiz">
        <span class="action-tile-title">快速自测</span>
        <span class="action-tile-sub">5 词四选一速刷</span>
      </button>
    </div>

    <section class="card card-compact">
      <div class="srs-strip">
        <span>间隔重复复习梯度</span>
        <div class="srs-dots">
          ${SRS_INTERVALS.map((d) => `<span class="srs-step">${d}天</span>`).join('')}
        </div>
      </div>
      <p class="hero-desc" style="margin-top:8px;font-size:12px;">
        答对推进下一阶段；答错或点“不认识”将重置为次日复习，并在本轮结束前重新出现一次。
      </p>
    </section>

    <section class="card card-compact">
      <div class="section-header" style="margin-bottom:8px;">
        <h2 class="section-title">当前学习进度</h2>
        <span class="section-sub">共 ${app.state.records.length} 条记录</span>
      </div>
      <div class="stacked-bar">
        <div class="stacked-seg-mastered" style="width:${(ov.masteredWords.length / app.words.length) * 100}%"></div>
        <div class="stacked-seg-learning" style="width:${(ov.learningWords.length / app.words.length) * 100}%"></div>
      </div>
      <div class="legend-row">
        <span><span class="legend-dot" style="background:var(--success)"></span>已掌握 ${ov.masteredWords.length}</span>
        <span><span class="legend-dot" style="background:var(--accent)"></span>学习中 ${ov.learningWords.length}</span>
        <span><span class="legend-dot" style="background:var(--surface-muted);border:1px solid var(--border-strong)"></span>未学习 ${ov.newWords.length}</span>
      </div>
    </section>
  `;
}

function renderSessionView() {
  const s = app.session;
  const item = s.queue[s.index];
  const cur = s.current;
  const w = item.word;
  const progressPct = Math.round(((s.index + (cur.answered ? 1 : 0)) / s.queue.length) * 100);
  const modeLabel = item.requeued ? '错词重练' : (MODE_LABELS[item.mode] || '学习');

  const topRow = `
    <div class="session-head">
      <button type="button" class="icon-btn" data-action="exit-session" aria-label="返回首页">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
      </button>
      <div class="progress-track"><div class="progress-fill" style="width:${progressPct}%"></div></div>
      <span class="session-counter">${s.index + 1} / ${s.queue.length}</span>
    </div>
  `;

  if (cur.phase === 'learn') {
    return `
      ${topRow}
      <section class="card word-card">
        <div class="word-card-meta">
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <span class="badge badge-accent">${esc(modeLabel)} · 输入</span>
            <span class="badge badge-neutral">${esc(w.category)}</span>
          </div>
          <span class="timer-chip">第 1/2 步：先看懂</span>
        </div>

        <div class="word-main">
          <h1 class="word-text">${esc(w.word)}</h1>
          <div class="phonetic-row">
            <span class="phonetic">${esc(w.phonetic)}</span>
            <button type="button" class="audio-btn" data-action="speak" data-word="${esc(w.word)}" data-rate="0.95">朗读</button>
            <button type="button" class="audio-btn ghost" data-action="speak" data-word="${esc(w.word)}" data-rate="0.7">慢速</button>
          </div>
        </div>

        <div class="meaning-box">
          <div class="meaning-main">
            <span class="pos-tag">${esc(w.pos)}</span>${esc(w.meaning)}
          </div>
          <p class="example-en">${esc(w.example)}</p>
          <p class="example-zh">${esc(w.exampleZh)}</p>
        </div>

        <button type="button" class="btn-primary" data-action="enter-test">记住了，进入自测 →</button>
      </section>
    `;
  }

  // Test phase: 四选一 或 翻转自评
  let bodyHtml = '';
  let footerHtml = '';

  if (cur.style === 'quiz') {
    bodyHtml = `
      <div class="quiz-options">
        ${cur.options
          .map((opt, idx) => {
            let cls = 'quiz-option';
            if (cur.answered) {
              if (opt.id === w.id) cls += ' correct';
              else if (opt.id === cur.selectedId) cls += ' wrong';
            }
            return `
              <button type="button" class="${cls}" data-action="quiz-pick" data-opt-id="${esc(opt.id)}" ${cur.answered ? 'disabled' : ''}>
                <span class="quiz-option-key">${idx + 1}</span>
                <span>${esc(opt.pos)} ${esc(opt.meaning)}</span>
              </button>
            `;
          })
          .join('')}
      </div>
    `;

    if (cur.answered) {
      const ok = cur.chosenResult === 'known';
      footerHtml = `
        <div class="feedback-banner ${ok ? 'ok' : 'bad'}">
          <span>${ok ? '回答正确！' : `答错了，正确释义：${esc(w.meaning)}`}</span>
          <span class="tabular">${ok ? `${cur.nextIntervalDays} 天后复习` : item.requeued ? '次日再复习' : '已加入本轮重练'}</span>
        </div>
        <div class="meaning-box">
          <p class="example-en">${esc(w.example)}</p>
          <p class="example-zh">${esc(w.exampleZh)}</p>
        </div>
        <button type="button" class="btn-primary" data-action="next-card">
          ${s.index + 1 >= s.queue.length ? '完成并查看结算' : '下一词 →'}
        </button>
      `;
    } else {
      footerHtml = `
        <div style="display:flex;justify-content:center;">
          <button type="button" class="btn-secondary btn-sm" data-action="quiz-dont-know">我不认识，直接看答案</button>
        </div>
      `;
    }
  } else {
    // Flip style
    if (!cur.revealed && !cur.answered) {
      bodyHtml = `
        <div class="empty-state" style="padding:26px 16px;">
          <p class="empty-desc">先在心里回忆这个词的中文意思，再点击下方按钮核对。</p>
        </div>
      `;
      footerHtml = `<button type="button" class="btn-primary" data-action="reveal-card">显示释义与例句</button>`;
    } else {
      bodyHtml = `
        <div class="meaning-box">
          <div class="meaning-main">
            <span class="pos-tag">${esc(w.pos)}</span>${esc(w.meaning)}
          </div>
          <p class="example-en">${esc(w.example)}</p>
          <p class="example-zh">${esc(w.exampleZh)}</p>
        </div>
      `;
      if (!cur.answered) {
        footerHtml = `
          <div class="rating-row">
            <button type="button" class="rate-btn rate-unknown" data-action="rate" data-result="unknown">
              不认识<span>次日重现</span>
            </button>
            <button type="button" class="rate-btn rate-fuzzy" data-action="rate" data-result="fuzzy">
              模糊<span>1天后复习</span>
            </button>
            <button type="button" class="rate-btn rate-known" data-action="rate" data-result="known">
              认识<span>按曲线推进</span>
            </button>
          </div>
        `;
      } else {
        const cls = cur.chosenResult === 'known' ? 'ok' : cur.chosenResult === 'fuzzy' ? 'warn' : 'bad';
        footerHtml = `
          <div class="feedback-banner ${cls}">
            <span>已记录：${RESULT_LABELS[cur.chosenResult]}</span>
            <span class="tabular">下次复习：${cur.nextIntervalDays} 天后</span>
          </div>
          <button type="button" class="btn-primary" data-action="next-card">
            ${s.index + 1 >= s.queue.length ? '完成并查看结算' : '下一词 →'}
          </button>
        `;
      }
    }
  }

  return `
    ${topRow}
    <section class="card word-card">
      <div class="word-card-meta">
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          <span class="badge ${item.requeued ? 'badge-danger' : 'badge-accent'}">${esc(modeLabel)} · 自测</span>
          <span class="badge badge-neutral">${esc(w.category)}</span>
        </div>
        <span class="timer-chip" id="card-timer">${((cur.answered ? cur.durationMs : Math.min(120000, Date.now() - s.cardStartMs)) / 1000).toFixed(1)}s</span>
      </div>

      ${
        !cur.answered
          ? `
        <div class="mode-switch">
          <button type="button" class="${cur.style === 'quiz' ? 'active' : ''}" data-action="switch-style" data-style="quiz">四选一快测</button>
          <button type="button" class="${cur.style === 'flip' ? 'active' : ''}" data-action="switch-style" data-style="flip">翻转自评</button>
        </div>
      `
          : ''
      }

      <div class="word-main">
        <h1 class="word-text">${esc(w.word)}</h1>
        <div class="phonetic-row">
          <span class="phonetic">${esc(w.phonetic)}</span>
          <button type="button" class="audio-btn" data-action="speak" data-word="${esc(w.word)}" data-rate="0.95">朗读</button>
          <button type="button" class="audio-btn ghost" data-action="speak" data-word="${esc(w.word)}" data-rate="0.7">慢速</button>
        </div>
      </div>

      ${bodyHtml}
      ${footerHtml}
    </section>
  `;
}

function renderSummaryView() {
  const sum = app.lastSummary;
  if (!sum) return renderStudyHome();
  const title = sum.accuracy >= 80 ? '这组完成得很稳！' : sum.accuracy >= 50 ? '不错，薄弱词已排好复习' : '已完成本轮，明天继续巩固';

  return `
    <section class="card hero-card">
      <div class="summary-hero">
        <div class="summary-emoji">${sum.accuracy >= 80 ? '🎯' : '📘'}</div>
        <h1 class="hero-title">${title}</h1>
        <p class="hero-desc">本轮共产生 <strong>${sum.total}</strong> 条真实学习记录，已持久保存到本地存储。</p>
      </div>

      <div class="summary-stats">
        <div class="hero-metric">
          <div class="hero-metric-val">${sum.accuracy}%</div>
          <div class="hero-metric-label">认识/正确率</div>
        </div>
        <div class="hero-metric">
          <div class="hero-metric-val">${sum.uniqueWords}</div>
          <div class="hero-metric-label">本轮词数</div>
        </div>
        <div class="hero-metric">
          <div class="hero-metric-val">${formatDurationCompact(sum.totalMs)}</div>
          <div class="hero-metric-label">总耗时</div>
        </div>
      </div>

      <div class="legend-row" style="justify-content:center;">
        <span class="badge badge-success">认识 ${sum.knownCount}</span>
        <span class="badge badge-warn">模糊 ${sum.fuzzyCount}</span>
        <span class="badge badge-danger">不认识 ${sum.unknownCount}</span>
      </div>

      <div class="btn-row">
        <button type="button" class="btn-outline" data-action="go-tab" data-tab="records">看记录明细</button>
        <button type="button" class="btn-outline" data-action="go-tab" data-tab="stats">看统计页</button>
      </div>
      <button type="button" class="btn-primary" data-action="back-home">返回学习首页</button>
    </section>

    ${
      sum.reviewTomorrow.length > 0
        ? `
      <section class="card card-compact">
        <div class="section-header">
          <h2 class="section-title">已安排明日重现（${sum.reviewTomorrow.length} 词）</h2>
        </div>
        <div class="summary-list">
          ${sum.reviewTomorrow
            .map(
              (w) => `
            <div class="summary-item">
              <div class="summary-item-left">
                <div class="summary-item-word">${esc(w.word)}</div>
                <div class="summary-item-meaning">${esc(w.pos)} ${esc(w.meaning)}</div>
              </div>
              <button type="button" class="audio-btn ghost" data-action="speak" data-word="${esc(w.word)}">朗读</button>
            </div>
          `
            )
            .join('')}
        </div>
      </section>
    `
        : ''
    }
  `;
}

function renderVocabTab() {
  const f = app.vocabFilter;
  const q = f.query.trim().toLowerCase();

  const filtered = app.words.filter((w) => {
    if (f.category !== '全部' && w.category !== f.category) return false;
    const status = getWordStatus(app.state.progress[w.id]);
    if (f.status !== 'all' && status !== f.status) return false;
    if (q) {
      return (
        w.word.toLowerCase().includes(q) ||
        w.meaning.toLowerCase().includes(q) ||
        (w.category || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const shown = filtered.slice(0, f.limit);
  const statusMap = { new: ['未学', 'badge-neutral'], learning: ['学习中', 'badge-accent'], mastered: ['已掌握', 'badge-success'] };

  return `
    <input type="search" class="search-input" id="vocab-search" placeholder="搜索英文单词、中文释义或分类..." value="${esc(f.query)}" />

    <div class="chip-row">
      ${['全部', ...app.categories]
        .map((c) => `<button type="button" class="chip ${f.category === c ? 'active' : ''}" data-action="vocab-cat" data-cat="${esc(c)}">${esc(c)}</button>`)
        .join('')}
    </div>

    <div class="chip-row">
      ${[
        ['all', `全部状态 (${app.words.length})`],
        ['new', '未学习'],
        ['learning', '学习中'],
        ['mastered', '已掌握'],
      ]
        .map(([val, label]) => `<button type="button" class="chip ${f.status === val ? 'active' : ''}" data-action="vocab-status" data-status="${val}">${esc(label)}</button>`)
        .join('')}
    </div>

    <div class="section-sub" style="padding:0 2px;">共匹配 ${filtered.length} 个词条（独立文件 <code>data/words.json</code> 维护）</div>

    <div class="vocab-list">
      ${
        shown.length === 0
          ? `<div class="empty-state"><p class="empty-title">没有找到匹配词条</p><p class="empty-desc">换个关键词或筛选条件试试。</p></div>`
          : shown
              .map((w) => {
                const p = app.state.progress[w.id];
                const st = getWordStatus(p);
                const [stLabel, stCls] = statusMap[st];
                const expanded = f.expandedId === w.id;
                return `
                  <article class="vocab-item">
                    <div class="vocab-item-top" data-action="toggle-vocab" data-id="${esc(w.id)}" style="cursor:pointer;">
                      <div style="min-width:0;">
                        <div class="vocab-word-line">
                          <span class="vocab-word">${esc(w.word)}</span>
                          <span class="vocab-phonetic">${esc(w.phonetic)}</span>
                        </div>
                        <div class="vocab-meaning">${esc(w.pos)} ${esc(w.meaning)}</div>
                      </div>
                      <div class="vocab-actions">
                        <span class="badge ${stCls}">${stLabel}</span>
                        <button type="button" class="audio-btn ghost" data-action="speak" data-word="${esc(w.word)}" style="min-height:28px;padding:0 8px;">读</button>
                      </div>
                    </div>
                    ${
                      expanded
                        ? `
                      <div class="vocab-detail">
                        <p class="example-en">${esc(w.example)}</p>
                        <p class="example-zh">${esc(w.exampleZh)}</p>
                        <div class="vocab-detail-foot">
                          <span class="section-sub">${esc(w.category)}${p ? ` · 已练 ${p.reps} 次 · 下次 ${p.nextReview}` : ' · 尚未练习'}</span>
                          <button type="button" class="btn-secondary btn-sm" data-action="practice-word" data-id="${esc(w.id)}">练这个词</button>
                        </div>
                      </div>
                    `
                        : ''
                    }
                  </article>
                `;
              })
              .join('')
      }
    </div>

    ${
      filtered.length > shown.length
        ? `<button type="button" class="btn-outline" data-action="vocab-more" style="width:100%;">加载更多（还有 ${filtered.length - shown.length} 条）</button>`
        : ''
    }
  `;
}

function renderRecordsTab() {
  const all = app.state.records;
  if (all.length === 0) {
    return `
      <div class="empty-state">
        <h2 class="empty-title">还没有学习记录</h2>
        <p class="empty-desc">完成一次学习或快速自测后，这里会按天记录你的时间、单词、结果和耗时，刷新或重开也不会丢。</p>
        <button type="button" class="btn-primary" style="max-width:220px;" data-action="start-quiz">立即做 5 词快测</button>
      </div>
    `;
  }

  const dates = Array.from(new Set(all.map((r) => r.date))).sort().reverse();
  const activeDate = app.recordsDate !== 'ALL' && !dates.includes(app.recordsDate) ? 'ALL' : app.recordsDate;
  const shown = activeDate === 'ALL' ? all : all.filter((r) => r.date === activeDate);
  const okCount = shown.filter((r) => r.result === 'known').length;
  const totalMs = shown.reduce((s, r) => s + r.durationMs, 0);
  const accuracy = shown.length ? Math.round((okCount / shown.length) * 100) : 0;

  return `
    <div class="section-header" style="margin-bottom:0;">
      <div>
        <h1 class="section-title" style="font-size:18px;">学习记录明细</h1>
        <span class="section-sub">含时间、内容、结果与耗时 · 可按天回看</span>
      </div>
      <div style="display:flex;gap:6px;">
        <button type="button" class="btn-outline btn-sm" data-action="export-csv">导出 CSV</button>
        <button type="button" class="btn-secondary btn-sm btn-danger-ghost" data-action="clear-data">${app.confirmClear ? '确认清空？' : '清空'}</button>
      </div>
    </div>

    <div class="chip-row">
      <button type="button" class="chip ${activeDate === 'ALL' ? 'active' : ''}" data-action="records-date" data-date="ALL">全部 (${all.length})</button>
      ${dates
        .map((d) => {
          const cnt = all.filter((r) => r.date === d).length;
          return `<button type="button" class="chip ${activeDate === d ? 'active' : ''}" data-action="records-date" data-date="${d}">${d === formatLocalDate() ? `今日 ${d.slice(5)}` : d} (${cnt})</button>`;
        })
        .join('')}
    </div>

    <div class="summary-strip">
      <div class="strip-box">
        <div class="strip-val">${shown.length}</div>
        <div class="strip-lbl">记录条数</div>
      </div>
      <div class="strip-box">
        <div class="strip-val">${accuracy}%</div>
        <div class="strip-lbl">掌握/正确率</div>
      </div>
      <div class="strip-box">
        <div class="strip-val">${formatDurationCompact(totalMs)}</div>
        <div class="strip-lbl">累计耗时</div>
      </div>
    </div>

    <div class="record-list">
      ${shown
        .map(
          (r) => `
        <article class="record-row">
          <div class="record-left">
            <div class="record-word-line">
              <span class="record-word">${esc(r.word)}</span>
              <span class="record-meaning">${esc(r.meaning)}</span>
            </div>
            <div class="record-meta">
              <span>${r.date} ${formatTimeHMS(r.timestamp)}</span>
              <span>${esc(MODE_LABELS[r.mode] || r.mode)}</span>
              <span>${esc(r.category)}</span>
            </div>
          </div>
          <div class="record-right">
            <span class="badge ${RESULT_BADGE[r.result] || 'badge-neutral'}">${RESULT_LABELS[r.result] || r.result}</span>
            <span class="record-duration">${formatDuration(r.durationMs)} · +${r.nextIntervalDays ?? 1}天</span>
          </div>
        </article>
      `
        )
        .join('')}
    </div>
  `;
}

function renderStatsTab() {
  const ov = getOverviewStats();
  const records = app.state.records;
  const totalMs = records.reduce((s, r) => s + r.durationMs, 0);
  const okCount = records.filter((r) => r.result === 'known').length;
  const overallAcc = records.length ? Math.round((okCount / records.length) * 100) : 0;

  const fc = app.state.meta.featureCounts || {};
  const featureItems = Object.entries(FEATURE_LABELS).map(([k, label]) => ({
    label,
    value: fc[k] || 0,
    display: `${fc[k] || 0} 次`,
  }));

  const catItems = app.categories.map((cat) => {
    const wordsInCat = app.words.filter((w) => w.category === cat);
    const touched = wordsInCat.filter((w) => (app.state.progress[w.id]?.reps || 0) > 0).length;
    const pct = wordsInCat.length ? Math.round((touched / wordsInCat.length) * 100) : 0;
    return {
      label: cat,
      value: touched,
      pctOverride: pct,
      display: `${touched} / ${wordsInCat.length}（${pct}%）`,
    };
  });

  return `
    <div class="section-header" style="margin-bottom:0;">
      <div>
        <h1 class="section-title" style="font-size:18px;">学习统计与使用痕迹</h1>
        <span class="section-sub">全部数据均由真实本地记录实时算出</span>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">总学习次数</div>
        <div class="kpi-value">${records.length}</div>
        <div class="kpi-sub">认识/正确率 ${overallAcc}%</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">累计学习耗时</div>
        <div class="kpi-value">${formatDurationCompact(totalMs)}</div>
        <div class="kpi-sub">今日 ${ov.todayRecords.length} 条记录</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">连续使用天数</div>
        <div class="kpi-value">${ov.streak} 天</div>
        <div class="kpi-sub">累计活跃 ${new Set(records.map((r) => r.date)).size} 天</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">应用打开次数</div>
        <div class="kpi-value">${app.state.meta.openCount}</div>
        <div class="kpi-sub">本地持久化保存</div>
      </div>
    </div>

    <section class="card card-compact">
      <div class="section-header">
        <h2 class="section-title">近 7 天学习柱状图</h2>
        <span class="section-sub">单位：记录条数</span>
      </div>
      ${renderSevenDayChart(records)}
      ${
        records.length === 0
          ? `<p class="hero-desc" style="text-align:center;margin-top:8px;">暂无数据，去完成一组学习后柱状图就会实时点亮。</p>`
          : ''
      }
    </section>

    <section class="card card-compact">
      <div class="section-header">
        <h2 class="section-title">词库总进度</h2>
        <span class="section-sub">${ov.learningWords.length + ov.masteredWords.length} / ${app.words.length} 已接触</span>
      </div>
      <div class="stacked-bar">
        <div class="stacked-seg-mastered" style="width:${(ov.masteredWords.length / app.words.length) * 100}%"></div>
        <div class="stacked-seg-learning" style="width:${(ov.learningWords.length / app.words.length) * 100}%"></div>
      </div>
      <div class="legend-row">
        <span><span class="legend-dot" style="background:var(--success)"></span>已掌握 ${ov.masteredWords.length}</span>
        <span><span class="legend-dot" style="background:var(--accent)"></span>学习中 ${ov.learningWords.length}</span>
        <span><span class="legend-dot" style="background:var(--surface-muted);border:1px solid var(--border-strong)"></span>未学习 ${ov.newWords.length}</span>
      </div>
    </section>

    <section class="card card-compact">
      <div class="section-header">
        <h2 class="section-title">各功能使用频次</h2>
        <span class="section-sub">真实交互统计</span>
      </div>
      ${renderFrequencyBars(featureItems)}
    </section>

    <section class="card card-compact">
      <div class="section-header">
        <h2 class="section-title">分类学习覆盖率</h2>
        <span class="section-sub">6 大软工主题</span>
      </div>
      ${renderFrequencyBars(catItems, 'green')}
    </section>

    <section class="card card-compact">
      <div class="section-header">
        <h2 class="section-title">学习偏好设置</h2>
      </div>
      <div class="setting-row">
        <div>
          <div class="setting-label">每日学习目标</div>
          <div class="setting-sub">影响每组今日学习词数</div>
        </div>
        <div class="pill-group">
          ${[5, 10, 15, 20]
            .map((n) => `<button type="button" class="pill-opt ${ov.goal === n ? 'active' : ''}" data-action="set-goal" data-goal="${n}">${n}</button>`)
            .join('')}
        </div>
      </div>
      <div class="setting-row">
        <div>
          <div class="setting-label">默认朗读口音</div>
          <div class="setting-sub">调用 Web Speech API</div>
        </div>
        <div class="pill-group">
          <button type="button" class="pill-opt ${(app.state.meta.accent || 'en-US') === 'en-US' ? 'active' : ''}" data-action="set-accent" data-accent="en-US">美音</button>
          <button type="button" class="pill-opt ${app.state.meta.accent === 'en-GB' ? 'active' : ''}" data-action="set-accent" data-accent="en-GB">英音</button>
        </div>
      </div>
    </section>

    <p class="foot-note">
      所有学习进度、明细与使用痕迹均保存在当前浏览器的 <code>localStorage</code> 中，关闭重开不会丢失。
    </p>
  `;
}

function render() {
  const main = document.getElementById('main-content');
  if (!main) return;
  renderTopbar();
  updateNavActive();

  if (app.tab === 'study') {
    if (app.studyView === 'session' && app.session) main.innerHTML = renderSessionView();
    else if (app.studyView === 'summary') main.innerHTML = renderSummaryView();
    else main.innerHTML = renderStudyHome();
  } else if (app.tab === 'vocab') {
    main.innerHTML = renderVocabTab();
    const search = document.getElementById('vocab-search');
    if (search) {
      search.addEventListener('input', (e) => {
        app.vocabFilter.query = e.target.value;
        app.vocabFilter.limit = 40;
        const pos = e.target.selectionStart;
        render();
        const nextInput = document.getElementById('vocab-search');
        if (nextInput) {
          nextInput.focus();
          try { nextInput.setSelectionRange(pos, pos); } catch (_) {}
        }
      });
    }
  } else if (app.tab === 'records') {
    main.innerHTML = renderRecordsTab();
  } else if (app.tab === 'stats') {
    main.innerHTML = renderStatsTab();
  }
}

function switchTab(nextTab) {
  if (nextTab !== 'study') stopCardTimer();
  app.tab = nextTab;
  app.confirmClear = false;
  if (nextTab === 'study' && app.studyView === 'session' && !app.session) {
    app.studyView = 'home';
  }
  if (nextTab === 'vocab') incrementFeature(app.state, 'vocab');
  if (nextTab === 'records') incrementFeature(app.state, 'records');
  if (nextTab === 'stats') incrementFeature(app.state, 'stats');
  render();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function bindEvents() {
  document.getElementById('bottom-nav').addEventListener('click', (e) => {
    const btn = e.target.closest('.nav-btn');
    if (!btn) return;
    switchTab(btn.dataset.tab);
  });

  document.getElementById('main-content').addEventListener('click', (e) => {
    const target = e.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;

    if (action === 'speak') {
      e.stopPropagation();
      handleSpeak(target.dataset.word, Number(target.dataset.rate) || 0.95);
      return;
    }
    if (action === 'start-daily') return startSession('daily');
    if (action === 'start-new') return startSession('new');
    if (action === 'start-review') return startSession('review');
    if (action === 'start-quiz') return startSession('quiz');
    if (action === 'exit-session') {
      stopCardTimer();
      app.session = null;
      app.studyView = 'home';
      render();
      return;
    }
    if (action === 'back-home') {
      app.studyView = 'home';
      render();
      return;
    }
    if (action === 'go-tab') return switchTab(target.dataset.tab);
    if (action === 'enter-test') {
      if (!app.session) return;
      app.session.current.phase = 'test';
      app.session.cardStartMs = Date.now();
      startCardTimer();
      render();
      return;
    }
    if (action === 'switch-style') {
      if (!app.session || app.session.current.answered) return;
      app.session.current.style = target.dataset.style;
      app.session.current.revealed = false;
      render();
      return;
    }
    if (action === 'quiz-pick') {
      if (!app.session || app.session.current.answered) return;
      const optId = target.dataset.optId;
      const targetWord = app.session.queue[app.session.index].word;
      app.session.current.selectedId = optId;
      const isCorrect = optId === targetWord.id;
      submitCardResult(isCorrect ? 'known' : 'unknown');
      return;
    }
    if (action === 'quiz-dont-know') {
      if (!app.session || app.session.current.answered) return;
      app.session.current.selectedId = '__none__';
      submitCardResult('unknown');
      return;
    }
    if (action === 'reveal-card') {
      if (!app.session) return;
      app.session.current.revealed = true;
      render();
      return;
    }
    if (action === 'rate') {
      submitCardResult(target.dataset.result);
      return;
    }
    if (action === 'next-card') {
      advanceSession();
      return;
    }
    if (action === 'vocab-cat') {
      app.vocabFilter.category = target.dataset.cat;
      app.vocabFilter.limit = 40;
      render();
      return;
    }
    if (action === 'vocab-status') {
      app.vocabFilter.status = target.dataset.status;
      app.vocabFilter.limit = 40;
      render();
      return;
    }
    if (action === 'toggle-vocab') {
      const id = target.dataset.id;
      app.vocabFilter.expandedId = app.vocabFilter.expandedId === id ? null : id;
      render();
      return;
    }
    if (action === 'practice-word') {
      const w = app.words.find((x) => x.id === target.dataset.id);
      if (w) startSession('single', w);
      return;
    }
    if (action === 'vocab-more') {
      app.vocabFilter.limit += 50;
      render();
      return;
    }
    if (action === 'records-date') {
      app.recordsDate = target.dataset.date;
      app.confirmClear = false;
      render();
      return;
    }
    if (action === 'export-csv') {
      const csv = exportRecordsCsv(app.state.records);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `codeword-records-${formatLocalDate()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('已导出 CSV 学习记录');
      return;
    }
    if (action === 'clear-data') {
      if (!app.confirmClear) {
        app.confirmClear = true;
        render();
        setTimeout(() => {
          if (app.confirmClear) {
            app.confirmClear = false;
            if (app.tab === 'records') render();
          }
        }, 4000);
        return;
      }
      clearLearningData(app.state);
      app.confirmClear = false;
      app.recordsDate = 'ALL';
      showToast('已清空本地学习记录');
      render();
      return;
    }
    if (action === 'set-goal') {
      updateSettings(app.state, { dailyGoal: Number(target.dataset.goal) });
      showToast(`每日目标已设为 ${target.dataset.goal} 词`);
      render();
      return;
    }
    if (action === 'set-accent') {
      updateSettings(app.state, { accent: target.dataset.accent });
      showToast(`已切换为${target.dataset.accent === 'en-GB' ? '英式' : '美式'}发音`);
      render();
      return;
    }
  });

  // 桌面端快捷键
  window.addEventListener('keydown', (e) => {
    if (app.tab !== 'study' || app.studyView !== 'session' || !app.session) return;
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    const cur = app.session.current;

    if (e.key === ' ') {
      e.preventDefault();
      if (cur.phase === 'learn') {
        cur.phase = 'test';
        app.session.cardStartMs = Date.now();
        startCardTimer();
        render();
      } else if (cur.answered) {
        advanceSession();
      } else if (cur.style === 'flip' && !cur.revealed) {
        cur.revealed = true;
        render();
      }
      return;
    }

    if (cur.phase === 'test' && cur.style === 'quiz' && !cur.answered) {
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < cur.options.length) {
        const picked = cur.options[idx];
        const targetWord = app.session.queue[app.session.index].word;
        cur.selectedId = picked.id;
        submitCardResult(picked.id === targetWord.id ? 'known' : 'unknown');
      }
    }
  });
}

async function init() {
  markAppOpen(app.state);
  bindEvents();
  try {
    app.words = await loadWords();
    app.categories = getCategories(app.words);
    render();
  } catch (err) {
    console.error(err);
    const main = document.getElementById('main-content');
    main.innerHTML = `
      <div class="empty-state">
        <h2 class="empty-title">词库加载失败</h2>
        <p class="empty-desc">${esc(err.message)}。请通过线上链接或本地 HTTP 服务打开（例如 <code>python -m http.server</code>），避免直接双击打开 HTML 文件。</p>
      </div>
    `;
  }
}

init();
