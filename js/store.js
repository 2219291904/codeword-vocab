import { formatLocalDate, addDays, computeNextProgress } from './srs.js';

const STORAGE_KEY = 'codeword_state_v1';

const DEFAULT_FEATURE_COUNTS = {
  study: 0,
  review: 0,
  quiz: 0,
  vocab: 0,
  audio: 0,
  records: 0,
  stats: 0,
};

function createEmptyState() {
  return {
    version: 1,
    progress: {},
    records: [],
    meta: {
      openCount: 0,
      activeDates: [],
      featureCounts: { ...DEFAULT_FEATURE_COUNTS },
      dailyGoal: 10,
      accent: 'en-US',
      createdAt: new Date().toISOString(),
    },
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyState();
    const parsed = JSON.parse(raw);
    const base = createEmptyState();
    return {
      version: 1,
      progress: parsed.progress && typeof parsed.progress === 'object' ? parsed.progress : {},
      records: Array.isArray(parsed.records) ? parsed.records : [],
      meta: {
        ...base.meta,
        ...(parsed.meta || {}),
        featureCounts: {
          ...DEFAULT_FEATURE_COUNTS,
          ...((parsed.meta && parsed.meta.featureCounts) || {}),
        },
        activeDates: Array.isArray(parsed.meta?.activeDates) ? parsed.meta.activeDates : [],
      },
    };
  } catch (err) {
    console.warn('读取本地存储失败，将使用初始状态：', err);
    return createEmptyState();
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('保存本地存储失败：', err);
  }
}

export function markAppOpen(state) {
  state.meta.openCount = (state.meta.openCount || 0) + 1;
  saveState(state);
}

export function incrementFeature(state, key) {
  if (!state.meta.featureCounts) state.meta.featureCounts = { ...DEFAULT_FEATURE_COUNTS };
  state.meta.featureCounts[key] = (state.meta.featureCounts[key] || 0) + 1;
  saveState(state);
}

export function recordStudyEvent(state, { word, mode, result, durationMs }) {
  const now = new Date();
  const dateStr = formatLocalDate(now);
  const next = computeNextProgress(state.progress[word.id], result, dateStr);
  const { nextIntervalDays, ...progressFields } = next;

  state.progress[word.id] = progressFields;

  const record = {
    id: `rec_${now.getTime()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: now.toISOString(),
    date: dateStr,
    wordId: word.id,
    word: word.word,
    meaning: word.meaning,
    category: word.category,
    mode, // 'new' | 'review' | 'quiz'
    result, // 'known' | 'fuzzy' | 'unknown'
    correct: result === 'known',
    durationMs: Math.max(300, Math.round(durationMs || 0)),
    nextIntervalDays,
  };

  state.records.unshift(record);

  if (!state.meta.activeDates.includes(dateStr)) {
    state.meta.activeDates.push(dateStr);
    state.meta.activeDates.sort();
  }

  saveState(state);
  return { record, progress: progressFields, nextIntervalDays };
}

export function getStreakDays(state, todayStr = formatLocalDate()) {
  const activeSet = new Set(state.records.map((r) => r.date));
  if (activeSet.size === 0) return 0;

  let cursor = activeSet.has(todayStr) ? todayStr : addDays(todayStr, -1);
  if (!activeSet.has(cursor)) return 0;

  let streak = 0;
  while (activeSet.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function updateSettings(state, patch) {
  state.meta = { ...state.meta, ...patch };
  saveState(state);
}

export function clearLearningData(state) {
  state.progress = {};
  state.records = [];
  state.meta.activeDates = [];
  saveState(state);
}

export function exportRecordsCsv(records) {
  const header = ['时间', '日期', '单词', '释义', '分类', '模式', '结果', '耗时(秒)', '下次复习(天)'];
  const modeMap = { new: '新学', review: '复习', quiz: '快测' };
  const resultMap = { known: '认识', fuzzy: '模糊', unknown: '不认识' };

  const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = records.map((r) => {
    const t = new Date(r.timestamp);
    const timeStr = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}:${String(t.getSeconds()).padStart(2, '0')}`;
    return [
      timeStr,
      r.date,
      r.word,
      r.meaning,
      r.category,
      modeMap[r.mode] || r.mode,
      resultMap[r.result] || r.result,
      (r.durationMs / 1000).toFixed(1),
      r.nextIntervalDays ?? 1,
    ]
      .map(escape)
      .join(',');
  });

  return '\uFEFF' + [header.map(escape).join(','), ...rows].join('\n');
}
