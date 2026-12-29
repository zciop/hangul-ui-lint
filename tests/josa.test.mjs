import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  batchimIndex, hasBatchim, isHangulSyllable, countHangul, evaluateParticle, findJosaMismatches,
} from '../src/josa.mjs';

test('batchimIndex: none = 0, ㄱ = 1, ㄹ = 8, 비한글 = null', () => {
  assert.equal(batchimIndex('가'), 0);
  assert.equal(batchimIndex('하'), 0);
  assert.equal(batchimIndex('각'), 1);
  assert.equal(batchimIndex('갈'), 8);
  assert.equal(batchimIndex('값'), 18); // 값 = ㄱㅏㅂㅅ → 종성 ㅄ (index 18)
  assert.equal(isHangulSyllable('a'), false);
  assert.equal(batchimIndex('A'), null);
  assert.equal(hasBatchim('가'), false);
  assert.equal(hasBatchim('각'), true);
});

test('countHangul counts syllable blocks only', () => {
  assert.equal(countHangul('한글 UI 123'), 2);
  assert.equal(countHangul('abc'), 0);
});

test('evaluateParticle: valid pairs return null', () => {
  const valid = [
    ['사람', '은'], ['사람', '이'], ['사람', '을'], ['사람', '과'], ['사람', '으로'],
    ['고양이', '는'], ['고양이', '가'], ['고양이', '를'], ['고양이', '와'], ['고양이', '로'],
    ['친구', '를'], ['학교', '로'], ['서울', '로'], ['서울', '은'], ['책', '을'], ['책', '이'],
    ['집', '으로'], ['학생', '이에요'], ['고양이', '예요'],
  ];
  for (const [w, p] of valid) {
    assert.equal(evaluateParticle(w, p), null, `${w}${p} should be valid`);
  }
});

test('evaluateParticle: mismatches return the expected particle', () => {
  const cases = [
    ['사람', '는', '은'], ['고양이', '은', '는'],
    ['고양', '를', '을'], ['친구', '을', '를'],
    ['학생', '가', '이'], ['고양이', '이', '가'],
    ['책', '와', '과'], ['친구', '과', '와'], ['책', '과', null], ['책', '와', '과'],
    ['서울', '으로', '로'], ['학교', '으로', '로'], ['집', '로', '으로'],
    ['학생', '예요', '이에요'], ['고양이', '이에요', '예요'],
  ];
  for (const [w, p, expected] of cases) {
    const v = evaluateParticle(w, p);
    if (expected === null) assert.equal(v, null);
    else {
      assert.ok(v, `${w}${p} should mismatch`);
      assert.equal(v.expected, expected);
    }
  }
});

test('findJosaMismatches: real sentences', () => {
  const bad = findJosaMismatches('고양를 위한 간식, 학생가 좋아하는 이야기. 학교으로 가는 길');
  assert.deepEqual(bad.map((m) => m.word + m.particle), ['고양를', '학생가', '학교으로']);
  assert.deepEqual(bad.map((m) => m.word + m.expected), ['고양을', '학생이', '학교로']);

  const good = findJosaMismatches('사장님이 추천하는 빵이에요. 서울로 가는 길, 학생은 웃었다.');
  assert.deepEqual(good, []);

  const custom = findJosaMismatches('마음으로 시작하는 하루');
  assert.deepEqual(custom, []);
  const custom2 = findJosaMismatches('서울으로 떠나요');
  assert.equal(custom2.length, 1);
  assert.equal(custom2[0].expected, '로');
});

test('findJosaMismatches ignores verb endings and 1-syllable words', () => {
  for (const s of ['준비하는 빵', '고양이', '먹는 것', '할 수는 있어요', '그것은 사과', '빵을 먹는']) {
    assert.deepEqual(findJosaMismatches(s), [], s);
  }
});
