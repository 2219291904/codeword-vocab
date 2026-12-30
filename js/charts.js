import { formatLocalDate, getLastNDates } from './srs.js';

export function renderProgressRing(percent, size = 68, stroke = 6) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;
  return `
    <div class="progress-ring-wrap" style="width:${size}px;height:${size}px;">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="transform:rotate(-90deg);">
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#EFECE6" stroke-width="${stroke}"></circle>
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#2E5BFF" stroke-width="${stroke}"
          stroke-linecap="round" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}"></circle>
      </svg>
      <div class="progress-ring-label">${clamped}%</div>
    </div>
  `;
}

export function renderSevenDayChart(records) {
  const today = formatLocalDate();
  const dates = getLastNDates(7);
  const counts = dates.map((d) => {
    const dayRecords = records.filter((r) => r.date === d);
    return { date: d, count: dayRecords.length };
  });
  const maxCount = Math.max(1, ...counts.map((c) => c.count));

  return `
    <div class="bar-chart" role="img" aria-label="近 7 天学习记录柱状图">
      ${counts
        .map((item) => {
          const isToday = item.date === today;
          const heightPct = item.count === 0 ? 0 : Math.max(10, Math.round((item.count / maxCount) * 100));
          const shortLabel = isToday ? '今日' : item.date.slice(5).replace('-', '/');
          return `
            <div class="bar-col">
              <span class="bar-val">${item.count > 0 ? item.count : ''}</span>
              <div class="bar-track" title="${item.date}：${item.count} 条记录">
                <div class="bar-fill ${isToday ? 'today' : ''} ${item.count === 0 ? 'zero' : ''}" style="height:${heightPct}%"></div>
              </div>
              <span class="bar-label ${isToday ? 'today' : ''}">${shortLabel}</span>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

export function renderFrequencyBars(items, barClass = '') {
  const max = Math.max(1, ...items.map((x) => x.value));
  return `
    <div class="freq-list">
      ${items
        .map((item) => {
          const pct = item.value === 0 ? 0 : Math.max(4, Math.round((item.value / max) * 100));
          return `
            <div class="freq-item">
              <div class="freq-head">
                <span class="freq-name">${item.label}</span>
                <span class="freq-count">${item.display ?? item.value}</span>
              </div>
              <div class="freq-track">
                <div class="freq-fill ${barClass}" style="width:${item.pctOverride ?? pct}%"></div>
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}
