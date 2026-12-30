// 独立词库加载与检索模块
export async function loadWords() {
  const res = await fetch('./data/words.json', { cache: 'no-cache' });
  if (!res.ok) {
    throw new Error(`加载词库失败（HTTP ${res.status}）`);
  }
  const list = await res.json();
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error('词库文件格式不正确或为空');
  }
  return list;
}

export function getCategories(words) {
  const seen = new Set();
  const list = [];
  for (const w of words) {
    if (w.category && !seen.has(w.category)) {
      seen.add(w.category);
      list.push(w.category);
    }
  }
  return list;
}

export function pickDistractors(words, targetWord, count = 3) {
  const poolSame = words.filter((w) => w.id !== targetWord.id && w.category === targetWord.category);
  const poolOther = words.filter((w) => w.id !== targetWord.id && w.category !== targetWord.category);
  const shuffle = (arr) => {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };
  const candidates = [...shuffle(poolSame), ...shuffle(poolOther)];
  const picked = [];
  const meanings = new Set([targetWord.meaning]);
  for (const w of candidates) {
    if (!meanings.has(w.meaning)) {
      meanings.add(w.meaning);
      picked.push(w);
    }
    if (picked.length >= count) break;
  }
  return shuffle([targetWord, ...picked]);
}
