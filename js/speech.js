// Web Speech API 朗读封装（自动降级）
export function isSpeechSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

export function speakWord(text, { lang = 'en-US', rate = 0.95 } = {}) {
  if (!isSpeechSupported()) {
    return { ok: false, reason: '当前浏览器不支持语音朗读' };
  }
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang;
    utter.rate = rate;

    const voices = window.speechSynthesis.getVoices();
    const exact = voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase());
    const fallback = voices.find((v) => v.lang.toLowerCase().startsWith('en'));
    if (exact || fallback) utter.voice = exact || fallback;

    window.speechSynthesis.speak(utter);
    return { ok: true };
  } catch (err) {
    console.warn('语音播报失败：', err);
    return { ok: false, reason: '发音播放失败，请稍后重试' };
  }
}
