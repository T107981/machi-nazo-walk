// 掲示板・制作者モードに書く文章の、簡単なチェック。
// ★ これは「はじめの網」です。言葉のリストは足りない前提で、本番ではサーバー側のチェックと通報の確認が必要です。

function norm(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .replace(/[\s​　・、。,.!?！？「」『』()（）\-ー~〜_*＊…]/g, '');
}

// 読みの似た別の言葉に当たりにくいものを選んでいます（足していく前提）
const NG_WORDS = [
  '死ね', '死んでしまえ', '死んで', '殺す', '殺して', 'ころす', '消えろ', 'きえろ', 'くたばれ', '自殺しろ',
  'きもい', 'うざい', 'ばか', 'あほ', '馬鹿', 'ぶす', 'でぶ', 'ちんこ', 'まんこ', 'せっくす', 'おっぱい',
].map(norm);

export type Check = { ok: true } | { ok: false; reason: string };

export function checkText(text: string): Check {
  const n = norm(text);
  if (NG_WORDS.some((w) => w !== '' && n.includes(w))) {
    return { ok: false, reason: 'ふさわしくない言葉が含まれています。言い方を変えてみてください。' };
  }
  const t = text.normalize('NFKC');
  if (/https?:\/\/|www\.|\b[\w-]+\.(com|jp|net|org|io|me|co)\b/i.test(t)) {
    return { ok: false, reason: 'URLは書けません。' };
  }
  if (/[\w.+-]+@[\w-]+\.[\w.-]+/.test(t)) {
    return { ok: false, reason: 'メールアドレスは書けません。' };
  }
  if (/0\d{1,4}[-\s]?\d{1,4}[-\s]?\d{3,4}/.test(t) || /\d{10,}/.test(t)) {
    return { ok: false, reason: '電話番号など、個人が分かる番号は書けません。' };
  }
  return { ok: true };
}

/** 検索用：表記ゆれをそろえる */
export function searchNorm(text: string): string {
  return norm(text);
}
