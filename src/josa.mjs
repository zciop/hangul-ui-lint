// josa.mjs — Korean particle (조사) selection based on the final consonant
// (받침) of the preceding syllable. Pure Unicode arithmetic on the Hangul
// syllable block (U+AC00..U+D7A3): (code - 0xAC00) % 28 === 0 means no 받침.

export const HANGUL_START = 0xac00;
export const HANGUL_END = 0xd7a3;

export function isHangulSyllable(ch) {
  if (!ch) return false;
  const c = ch.charCodeAt(0);
  return c >= HANGUL_START && c <= HANGUL_END;
}

export function countHangul(text) {
  let n = 0;
  for (const ch of text || '') {
    if (isHangulSyllable(ch)) n++;
  }
  return n;
}

/** 받침 index of a Hangul syllable: 0 = none, 8 = ㄹ, otherwise 1..27. null if not Hangul. */
export function batchimIndex(ch) {
  if (!isHangulSyllable(ch)) return null;
  return (ch.charCodeAt(0) - HANGUL_START) % 28;
}

export function hasBatchim(ch) {
  const i = batchimIndex(ch);
  return i === null ? null : i !== 0;
}

// Longest particles first so that '으로' wins over '로', '이에요' over '이'.
export const PARTICLES = [
  '이에요', '으로', '은', '는', '이', '가', '을', '를', '과', '와', '로', '예요',
];

/**
 * Evaluate a word + particle pair.
 * Returns null when the pair is valid (or cannot be judged), otherwise
 * { expected, reason }.
 */
export function evaluateParticle(word, particle) {
  if (!word) return null;
  const last = word[word.length - 1];
  const bi = batchimIndex(last);
  if (bi === null) return null;
  const none = bi === 0;
  const rieul = bi === 8;
  switch (particle) {
    case '은': return none ? { expected: '는', reason: '받침 없음' } : null;
    case '는': return none ? null : { expected: '은', reason: '받침 있음' };
    case '이': return none ? { expected: '가', reason: '받침 없음' } : null;
    case '가': return none ? null : { expected: '이', reason: '받침 있음' };
    case '을': return none ? { expected: '를', reason: '받침 없음' } : null;
    case '를': return none ? null : { expected: '을', reason: '받침 있음' };
    case '과': return none ? { expected: '와', reason: '받침 없음' } : null;
    case '와': return none ? null : { expected: '과', reason: '받침 있음' };
    case '으로': return (none || rieul) ? { expected: '로', reason: none ? '받침 없음' : '받침 ㄹ' } : null;
    case '로': return (none || rieul) ? null : { expected: '으로', reason: '받침 있음(ㄹ 제외)' };
    case '이에요': return none ? { expected: '예요', reason: '받침 없음' } : null;
    case '예요': return none ? null : { expected: '이에요', reason: '받침 있음' };
    default: return null;
  }
}

// A standalone Hangul word (2+ syllables) followed by a particle and then a
// word boundary (space, punctuation, end of string). The 2+ syllable minimum
// and the word-boundary lookarounds keep verb endings like "먹는"/"하는" out.
const PARTICLE_RE = new RegExp(
  `(?<![가-힣])([가-힣]{2,})(${PARTICLES.join('|')})(?![가-힣])`,
  'g',
);

/**
 * Scan a piece of Korean text for particle mismatches.
 * Returns [{ index, word, particle, expected, reason, matched }]
 */
export function findJosaMismatches(text) {
  const out = [];
  if (!text) return out;
  PARTICLE_RE.lastIndex = 0;
  let m;
  while ((m = PARTICLE_RE.exec(text)) !== null) {
    const [matched, wordRaw, particleRaw] = m;
    let word = wordRaw;
    let particle = particleRaw;
    let adjusted = false;
    // The greedy word class can swallow the first syllable of a two-syllable
    // particle: "학교으로" parses as word "학교으" + "로". Re-split to prefer
    // "으로" when the word ends with "으".
    if (particle === '로' && word.length >= 2 && word.endsWith('으')) {
      word = word.slice(0, -1);
      particle = '으로';
      adjusted = true;
    }
    const verdict = evaluateParticle(word, particle);
    if (verdict) {
      out.push({
        index: m.index,
        word,
        particle,
        expected: verdict.expected,
        reason: verdict.reason,
        matched: word + particle,
        adjusted,
      });
    }
  }
  return out;
}
