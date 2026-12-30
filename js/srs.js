// 间隔重复调度算法（1, 2, 4, 7, 15 天）
export const SRS_INTERVALS = [1, 2, 4, 7, 15];

export function formatLocalDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return formatLocalDate(dt);
}

export function getLastNDates(n = 7, endDate = new Date()) {
  const dates = [];
  for (let i = n - 1; i >= 0; i--) {
    const dt = new Date(endDate);
    dt.setHours(12, 0, 0, 0);
    dt.setDate(dt.getDate() - i);
    dates.push(formatLocalDate(dt));
  }
  return dates;
}

export function computeNextProgress(prev, result, todayStr = formatLocalDate()) {
  const current = prev || {
    stage: 0,
    reps: 0,
    lapses: 0,
    lastReview: null,
    nextReview: todayStr,
    mastered: false,
  };

  let nextStage = current.stage;
  let lapses = current.lapses;
  let nextIntervalDays = 1;

  if (result === 'known') {
    const intervalIdx = Math.min(current.stage, SRS_INTERVALS.length - 1);
    nextIntervalDays = SRS_INTERVALS[intervalIdx];
    nextStage = Math.min(current.stage + 1, SRS_INTERVALS.length);
  } else if (result === 'fuzzy') {
    // 模糊保持当前阶段，但安排次日重现强化
    nextIntervalDays = 1;
    nextStage = Math.max(0, current.stage);
  } else {
    // 不认识 / 答错：阶段归零，次日重现
    nextIntervalDays = 1;
    nextStage = 0;
    lapses += 1;
  }

  return {
    stage: nextStage,
    reps: current.reps + 1,
    lapses,
    lastReview: todayStr,
    nextReview: addDays(todayStr, nextIntervalDays),
    mastered: nextStage >= SRS_INTERVALS.length,
    nextIntervalDays,
  };
}

export function getWordStatus(progress) {
  if (!progress || progress.reps === 0) return 'new';
  if (progress.mastered || progress.stage >= SRS_INTERVALS.length) return 'mastered';
  return 'learning';
}

export function isDueToday(progress, todayStr = formatLocalDate()) {
  if (!progress || progress.reps === 0) return false;
  return progress.nextReview <= todayStr;
}
