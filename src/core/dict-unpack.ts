/**
 * 上游 base.json.gz 解包与音韵字段推导 —— 与 Qwert-ly/xtext docs/script.js 保持一致
 *
 * 新格式（2026-12-21 起）：
 *   base.json.gz  → [y, chars][]（按拟音分组，chars 按 Unicode 码点展开后与 extra 一一对应）
 *   extra.json.gz → { m?, s?, q?, d?, n?, c?, e? }[]（s/q 已迁入 extra）
 * 旧格式（兼容保留）：
 *   base.json.gz  → { z, y?, p?, a?, s?, q? }[]
 */

export interface RawBase {
  z?: string;
  y?: string;
  p?: string;
  a?: string;
  s?: number;
  q?: number;
}

export interface RawExtra {
  c?: string;
  m?: string;
  d?: [string, string[]];
  e?: string;
  n?: string;
  s?: number;
  q?: number;
}

const VALID_MEDIALS = new Set(['', 'r', 'ˤ', 'ˤr']);

const INITIAL_TO_XSY = new Map<string, string>([
  ['p', 'P'], ['pʰ', 'P'], ['b', 'P'],
  ['m', 'M'], ['m̥', 'M'],
  ['t', 'T'], ['st', 'T'], ['tʰ', 'T'], ['d', 'T'],
  ['n', 'N'], ['n̥', 'N'],
  ['ts', 'TS'], ['tsʰ', 'TS'], ['dz', 'TS'], ['s', 'TS'],
  ['l', 'L'], ['l̥', 'L'], ['sl', 'L'], ['ml', 'L'],
  ['r', 'R'], ['r̥', 'R'], ['C.r', 'R'],
  ['j', 'J'], ['j̊', 'J'], ['kj', 'J'], ['kʰj', 'J'], ['mj', 'J'], ['sj', 'J'], ['hj', 'J'],
  ['k', 'K'], ['kʰ', 'K'], ['g', 'K'],
  ['ŋ', 'NG'], ['ŋ̊', 'NG'],
  ['h', 'H'],
  ['ʔ', 'Q'],
  ['w', 'W'], ['ẘ', 'W'], ['kw', 'W'], ['kʰw', 'W'], ['gw', 'W'], ['ŋw', 'W'], ['ŋ̊w', 'W'], ['ʔw', 'W'],
]);

const VOWEL_TO_XSY: Record<string, string> = {
  a: 'A', ia: 'A', e: 'E', i: 'I', ə: 'Y', u: 'U', o: 'O',
};

const CODA_TO_XSY: Record<string, string> = {
  open: '', w: 'W', wk: 'W', p: 'P', ps: 'P',
  ŋ: 'NG', k: 'K', n: 'N', r: 'R', s: 'T', t: 'T', j: 'J', m: 'M',
};

const IPA_TO_PINYIN_RE = /[ŋẘəʔˤʰ\u030a\u0325]/g;
const IPA_TO_PINYIN_MAP: Record<string, string> = {
  'ŋ': 'ng', 'ẘ': 'wh', 'ə': 'y', 'ʔ': 'q', 'ˤ': "'",
  'ʰ': 'h', '\u030a': 'h', '\u0325': 'h',
};

/** 从拟音 y 推导拼音 p 与谐声域 a */
export function derivePinyinAndDomain(rawY: string): { p: string; a: string } {
  const y = rawY.trim();
  if (!y || y.endsWith('?')) return { p: '', a: '' };
  const m = y.match(/^([^aeiouə]+)(ia|[aeiouə])(.*)$/);
  if (!m) return { p: '', a: '' };
  const [, onset, vowel, rawTail] = m;
  const tail = rawTail.replace(/\?$/, '');

  let initial = onset;
  let medCode = '';
  const rPrefix = ['C.r', 'r̥', 'r'].find(prefix => onset.startsWith(prefix));
  if (rPrefix) {
    initial = rPrefix;
    medCode = onset.slice(rPrefix.length);
  } else {
    const m2 = onset.match(/^(.+?)(ˤ?r?)$/);
    if (m2) [, initial, medCode] = m2;
  }

  let coda = tail || 'open';
  const toneMark = tail.slice(-1);
  if (toneMark === 'ʔ' || toneMark === 'h') {
    coda = tail.slice(0, -1) || 'open';
  }

  const xsyInit = INITIAL_TO_XSY.get(initial);
  const xsyVowel = VOWEL_TO_XSY[vowel];
  const xsyCoda = CODA_TO_XSY[coda];
  if (!xsyInit || !xsyVowel || xsyCoda === undefined || !VALID_MEDIALS.has(medCode)) {
    return { p: '', a: '' };
  }

  const p = y.replace(IPA_TO_PINYIN_RE, ch => IPA_TO_PINYIN_MAP[ch]);
  return { p, a: xsyInit + xsyVowel + xsyCoda };
}

/**
 * 将上游 base.json.gz 解包为标准 RawBase[]。
 * 同时兼容新版 [y, chars][] 紧凑数组与旧版对象数组。
 */
export function unpackBaseData(raw: unknown): RawBase[] {
  if (!Array.isArray(raw)) throw new Error('base.json.gz 根节点必须为数组');
  if (!raw.length) return [];

  const metaCache = new Map<string, { y: string; p: string; a: string }>();
  const getMeta = (rawY: unknown) => {
    const y = typeof rawY === 'string' ? rawY : '';
    let meta = metaCache.get(y);
    if (!meta) {
      const { p, a } = derivePinyinAndDomain(y);
      meta = { y, p, a };
      metaCache.set(y, meta);
    }
    return meta;
  };

  const makeItem = (z: string, meta: { y: string; p: string; a: string }, overrides?: RawBase): RawBase => {
    const p = overrides?.p || meta.p;
    const a = overrides?.a || meta.a;
    const item: RawBase = { z };
    if (meta.y) item.y = meta.y;
    if (p) item.p = p;
    if (a) item.a = a;
    if (overrides?.s !== undefined) item.s = overrides.s;
    if (overrides?.q !== undefined) item.q = overrides.q;
    return item;
  };

  if (Array.isArray(raw[0])) {
    const out: RawBase[] = [];
    for (const entry of raw) {
      if (!Array.isArray(entry) || entry.length < 2) {
        throw new Error('base.json.gz 紧凑格式条目无效');
      }
      const [rawY, chars] = entry;
      if (typeof chars !== 'string' && !Array.isArray(chars)) {
        throw new Error('base.json.gz 字头字段格式无效');
      }
      const meta = getMeta(rawY);
      // 按 Unicode 码点遍历（支持扩展区汉字代理对）
      for (const z of chars) {
        if (typeof z === 'string' && z) out.push(makeItem(z, meta));
      }
    }
    return out;
  }

  return raw.map((r: RawBase) => {
    if (!r || typeof r !== 'object') return r;
    return makeItem(r.z ?? '', getMeta(r.y), r);
  });
}
