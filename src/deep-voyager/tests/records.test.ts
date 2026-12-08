// 設定から読む表示用記録の検証、モード分離、図鑑の蓄積、1KB以内の保存量を確認する。
import { describe, expect, it } from 'vitest';
import { CELESTIALS, type CelestialKind } from '../src/config/celestials';
import { addRecord, readRecords, serializeRecords, unlockKinds, type GameRecords } from '../src/ui/records';

describe('表示用の記録と図鑑', () => {
  it.each([undefined, null, 1, 'records', [], {}, { v: 0 }, { v: 4 }, { v: '3' }])(
    '未保存・不正な形式・未知の版は空の記録として読む: %j', (value) => {
      expect(readRecords(value)).toEqual({ v: 3, deep: [], survey: [], catalog: [], shinyCatalog: [] });
    },
  );

  it('v1の旧スコアは両モードとも破棄し、図鑑の形状だけ移行する', () => {
    const old = {
      v: 1, deep: [12, 2], survey: [10000, 222],
      catalog: ['cat-star', 'square-star', 'star'], shinyCatalog: [],
    };
    const migrated = readRecords(old);
    expect(migrated).toEqual({
      v: 3, deep: [], survey: [], catalog: ['cat-star', 'triangle-star', 'star'], shinyCatalog: [],
    });
    expect(old.catalog).toEqual(['cat-star', 'square-star', 'star']);
    const next = addRecord(migrated, 'survey', 600);
    expect(readRecords(JSON.parse(JSON.stringify(next)))).toEqual(next);
    expect(next.survey).toEqual([600]);
    expect(next.catalog).not.toContain('square-star');
  });

  it('v2から探索記録と図鑑を引き継ぎ、旧深宇宙スコアだけを破棄する', () => {
    const old = {
      v: 2, deep: [1e20, 12], survey: [100, 600, 222],
      catalog: ['triangle-star', 'square-star', 'cat-star'], shinyCatalog: [],
    };
    const migrated = readRecords(old);
    expect(migrated).toEqual({
      v: 3, deep: [], survey: [600, 222, 100],
      catalog: ['triangle-star', 'square-star', 'cat-star'], shinyCatalog: [],
    });
    const next = addRecord(migrated, 'deep', 5);
    expect(readRecords(JSON.parse(JSON.stringify(next)))).toEqual(next);
    expect(next.deep).toEqual([5]);
    expect(next.survey).toEqual(migrated.survey);
    expect(next.catalog).toEqual(migrated.catalog);
    expect(old.deep).toEqual([1e20, 12]);
    expect(old.survey).toEqual([100, 600, 222]);
  });

  it('v3の正八面体と正四面体を別々の発見として保存する', () => {
    const records = readRecords({ v: 3, deep: [], survey: [600],
      catalog: ['triangle-star', 'square-star'], shinyCatalog: [] });
    expect(records.catalog).toEqual(['triangle-star', 'square-star']);
    expect(readRecords(JSON.parse(JSON.stringify(records)))).toEqual(records);
  });

  it('有効な数値だけを降順で残し、小数・巨大な距離・0点も記録できる', () => {
    const records = readRecords({
      v: 3,
      deep: [NaN, 0.0001, 1e80, Infinity, -Infinity, -1, 0, -0, '100', null, true],
      survey: [100, 40, 100, 20],
      catalog: [], shinyCatalog: [],
      extra: '取り込まない',
    });
    expect(records).toEqual({
      v: 3, deep: [1e80, 0.0001, 0, 0], survey: [100, 100, 40, 20], catalog: [], shinyCatalog: [],
    });
    expect(Object.is(records.deep[3], -0)).toBe(false);
  });

  it('過大な履歴からも末尾の好記録を見落とさず各モードの上位10件を残す', () => {
    const history = Array.from({ length: 1_000 }, (_, index) => index);
    const records = readRecords({ v: 3, deep: history, survey: [...history].reverse() });
    const best = [999, 998, 997, 996, 995, 994, 993, 992, 991, 990];
    expect(records.deep).toEqual(best);
    expect(records.survey).toEqual(best);
    expect(history[0]).toBe(0);
  });

  it('壊れた欄だけを空にし、図鑑は既知の種類を初めて見つけた順に重複なく残す', () => {
    expect(readRecords({
      v: 3,
      deep: { score: 10 },
      survey: [20],
      catalog: ['cat-star', 'star', 'cat-star', 'unknown', 1, null, 'black-hole', '__proto__'], shinyCatalog: [],
    })).toEqual({
      v: 3, deep: [], survey: [20], catalog: ['cat-star', 'star', 'black-hole'], shinyCatalog: [],
    });
    expect(readRecords({ v: 3, deep: [1], survey: null, catalog: 'star' }))
      .toEqual({ v: 3, deep: [1], survey: [], catalog: [], shinyCatalog: [] });
  });

  it('継承された欄やアクセサーを記録として読み込まない', () => {
    const inherited = Object.assign(Object.create({ deep: [999], catalog: ['star'], shinyCatalog: [] }), { v: 3 });
    expect(readRecords(inherited)).toEqual({ v: 3, deep: [], survey: [], catalog: [], shinyCatalog: [] });
    expect(readRecords(Object.create({ v: 3, deep: [999] })).deep).toEqual([]);
    const accessors = Object.defineProperty({ v: 3 }, 'deep', {
      get() { throw new Error('アクセサーを呼び出さない'); },
    });
    expect(() => readRecords(accessors)).not.toThrow();
    expect(readRecords(accessors).deep).toEqual([]);
  });

  it('記録を追加しても元の設定や別モード、図鑑を変えない', () => {
    const original: GameRecords = { v: 3, deep: [10, 4], survey: [40], catalog: ['star'], shinyCatalog: [] };
    Object.freeze(original.deep);
    Object.freeze(original.survey);
    Object.freeze(original.catalog);
    Object.freeze(original);
    const deep = addRecord(original, 'deep', 7);
    expect(deep).toEqual({ v: 3, deep: [10, 7, 4], survey: [40], catalog: ['star'], shinyCatalog: [] });
    const survey = addRecord(deep, 'survey', 80);
    expect(survey.deep).toEqual([10, 7, 4]);
    expect(survey.survey).toEqual([80, 40]);
    expect(deep.survey).toEqual([40]);
    expect(original.deep).toEqual([10, 4]);
    expect(deep.deep).not.toBe(original.deep);
    expect(deep.catalog).not.toBe(original.catalog);
  });

  it('追加した同点は別のプレイとして残し、11件目の低い記録は残さない', () => {
    let records = readRecords(undefined);
    for (let score = 1; score <= 10; score += 1) records = addRecord(records, 'deep', score);
    records = addRecord(records, 'deep', 10);
    records = addRecord(records, 'deep', 0);
    expect(records.deep).toEqual([10, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
    expect(records.survey).toEqual([]);
  });

  it.each([NaN, Infinity, -Infinity, -1])('不正な点数の追加を無視する: %j', (score) => {
    const records: GameRecords = { v: 3, deep: [1], survey: [2], catalog: ['star'], shinyCatalog: [] };
    expect(addRecord(records, 'deep', score)).toEqual(records);
  });

  it('図鑑の解放は既存と新発見の種類をまとめ、点数には触れない', () => {
    const records: GameRecords = { v: 3, deep: [1e30], survey: [20], catalog: ['star'], shinyCatalog: [] };
    const kinds: readonly CelestialKind[] = Object.freeze(['cat-star', 'star', 'white-dwarf']);
    const next = unlockKinds(records, kinds);
    expect(next).toEqual({
      v: 3, deep: [1e30], survey: [20], catalog: ['star', 'cat-star', 'white-dwarf'], shinyCatalog: [],
    });
    expect(records.catalog).toEqual(['star']);
    expect(unlockKinds(next, ['cat-star'])).toEqual(next);
    expect(unlockKinds(next, ['invalid' as CelestialKind])).toEqual(next);
  });

  it('同じ天体でも通常と色違いはそれぞれ発見したページだけを解放する', () => {
    const previous = readRecords({ v: 3, deep: [123.5], survey: [400], catalog: ['cat-star'] });
    const shiny = unlockKinds(previous, [], ['star', 'cat-star', 'cat-star']);
    expect(shiny.catalog).toEqual(['cat-star']);
    expect(shiny.shinyCatalog).toEqual(['star', 'cat-star']);
    const normal = unlockKinds(shiny, ['star']);
    expect(normal.catalog).toEqual(['cat-star', 'star']);
    expect(normal.shinyCatalog).toEqual(shiny.shinyCatalog);
    expect(normal.deep).toEqual([123.5]);
    expect(normal.survey).toEqual([400]);
    expect(previous.shinyCatalog).toEqual([]);
    expect(unlockKinds(normal, [], ['invalid' as CelestialKind])).toEqual(normal);
  });

  it('色違いの保存を読み直しても両ページと既存スコアを保持する', () => {
    const records = unlockKinds(readRecords({ v: 3, deep: [1e30], survey: [400], catalog: ['cat-star'] }),
      ['star'], ['rainbow-star', 'cat-star', 'star']);
    const saved = serializeRecords(records);
    expect(saved.v).toBe(3);
    expect(saved.deep).toEqual(records.deep);
    expect(saved.survey).toEqual(records.survey);
    expect(saved.catalog).toEqual([6, 0]);
    expect(saved).not.toHaveProperty('shinyCatalog');
    expect(readRecords(JSON.parse(JSON.stringify(saved)))).toEqual(records);
    expect(addRecord(records, 'deep', 10).shinyCatalog).toEqual(records.shinyCatalog);
  });

  it('色違いデータがない既存v3と不正な追加欄を読んでも、通常の図鑑やスコアを消さない', () => {
    const previous = { v: 3, deep: [12.5], survey: [400], catalog: ['cat-star'] };
    for (const shiny of [undefined, null, -1, 1.5, 2 ** 50, 2 ** 50 + 1, Number.MAX_SAFE_INTEGER,
      '1', Infinity, NaN, {}]) {
      const records = readRecords({ ...previous, shiny });
      expect(records).toEqual({ ...previous, shinyCatalog: [] });
    }
    expect(readRecords({ ...previous, shiny: 1 }).shinyCatalog).toEqual(['star']);
    const accessor = Object.defineProperty({ ...previous }, 'shiny', {
      get() { throw new Error('アクセサーを呼び出さない'); },
    });
    expect(readRecords(accessor)).toEqual({ ...previous, shinyCatalog: [] });
  });

  it('最大件数の長い指数表記と通常・色違い全140種を含めても保存量は1KB未満で復元できる', () => {
    const scores = [Number.MAX_VALUE, 1.2345678901234568e80, 9.876543210987654e79,
      8.765432109876543e78, 7.654321098765432e77, 6.543210987654321e76,
      5.432109876543211e75, 4.321098765432109e74, 3.210987654321098e73,
      2.109876543210987e72];
    const records = readRecords({ v: 3, deep: scores, survey: scores,
      catalog: CELESTIALS.map(({ kind }) => kind), shinyCatalog: CELESTIALS.map(({ kind }) => kind) });
    expect(records.deep).toHaveLength(10);
    expect(records.survey).toHaveLength(10);
    expect(records.catalog).toHaveLength(70);
    expect(records.shinyCatalog).toHaveLength(70);
    const saved = serializeRecords(records);
    expect(saved.catalog).toEqual(Array.from({ length: 70 }, (_, index) => index));
    // 50種類目までは shiny、51種類目からは shiny2 に入れる
    expect(saved.shiny).toBe(1_125_899_906_842_623);
    expect(saved.shiny2).toBe(1_048_575);
    const serialized = JSON.stringify(saved);
    expect(new TextEncoder().encode(serialized).byteLength).toBeLessThan(1_024);
    expect(readRecords(JSON.parse(serialized))).toEqual(records);
  });

  it('小さい固定小数の最長級表記を20件保存しても通常・色違い全図鑑と1KB以内に収まる', () => {
    const scores = Array.from({ length: 10 }, (_, i) => 0.0000010000000000000002 + i * 1e-21);
    const records = readRecords({ v: 3, deep: scores, survey: scores,
      catalog: CELESTIALS.map(({ kind }) => kind), shinyCatalog: CELESTIALS.map(({ kind }) => kind) });
    const serialized = JSON.stringify(serializeRecords(records));
    expect(records.deep).toHaveLength(10);
    expect(records.survey).toHaveLength(10);
    expect(records.shinyCatalog).toHaveLength(70);
    expect(new TextEncoder().encode(serialized).byteLength).toBeLessThan(1_024);
    expect(readRecords(JSON.parse(serialized))).toEqual(records);
  });

  it('旧v3の通常20種と色違い20bitを新50種の保存へ移しても発見順とスコアを失わない', () => {
    const originalKinds = ['star', 'brown-dwarf', 'blue-star', 'ring-star', 'sunflower-star',
      'white-dwarf', 'cat-star', 'triangle-star', 'square-star', 'red-giant',
      'american-star', 'donut-star', 'death-star', 'neutron-star', 'cyber-star',
      'mutant-star', 'crystal-star', 'kero-star', 'black-hole', 'rainbow-star'] as const;
    const previous = { v: 3, deep: [12.5, 0], survey: [400, 0],
      catalog: [...originalKinds].reverse(), shiny: 1_048_575 };
    const migrated = readRecords(previous);
    expect(migrated.catalog).toEqual(previous.catalog);
    expect(migrated.shinyCatalog).toEqual(originalKinds);
    expect(migrated.shinyCatalog).not.toContain('red-dwarf');
    const saved = serializeRecords(migrated);
    expect(saved.v).toBe(3);
    expect(saved.catalog).toEqual(Array.from({ length: 20 }, (_, index) => 19 - index));
    expect(saved.shiny).toBe(previous.shiny);
    const restored = readRecords(JSON.parse(JSON.stringify(saved)));
    expect(restored).toEqual(migrated);
    expect(readRecords(JSON.parse(JSON.stringify(serializeRecords(restored))))).toEqual(migrated);
    expect(previous.catalog).toEqual([...originalKinds].reverse());
  });

  it('保存番号31・32・49は32bit境界を越えても通常と色違いを混同せず往復する', () => {
    const records = unlockKinds(readRecords({ v: 3, deep: [1e80], survey: [4500] }),
      ['dyson-sphere', 'jellyfish-star', 'ribbon-star', 'star'],
      ['ribbon-star', 'dyson-sphere', 'star', 'jellyfish-star']);
    const saved = serializeRecords(records);
    expect(saved.catalog).toEqual([49, 31, 32, 0]);
    expect(saved.shiny).toBe(562_956_395_872_257);
    expect(Number.isSafeInteger(saved.shiny)).toBe(true);
    for (let repeat = 0, value: unknown = saved; repeat < 3; repeat += 1) {
      const restored = readRecords(value);
      expect(restored).toEqual(records);
      value = JSON.parse(JSON.stringify(serializeRecords(restored)));
    }
    expect(readRecords({ v: 3, catalog: [31], shiny: 4_294_967_296 })).toMatchObject({
      catalog: ['jellyfish-star'], shinyCatalog: ['ribbon-star'],
    });
    expect(readRecords({ v: 3, catalog: [49], shiny: 562_949_953_421_312 })).toMatchObject({
      catalog: ['dyson-sphere'], shinyCatalog: ['dyson-sphere'],
    });
  });

  it('追加した20種類（地球など）の色違いは shiny2 に入り、shiny2 の無い古い保存も読める', () => {
    const records = unlockKinds(readRecords({ v: 3 }), ['earth', 'sun'], ['earth', 'gas-giant', 'star']);
    const saved = serializeRecords(records);
    expect(saved.catalog).toEqual([69, 67]);
    expect(saved.shiny).toBe(1);
    expect(saved.shiny2).toBe(2 ** 19 + 1);
    expect(readRecords(JSON.parse(JSON.stringify(saved)))).toEqual(records);
    expect(serializeRecords(readRecords({ v: 3, catalog: [0], shiny: 1 }))).not.toHaveProperty('shiny2');
  });

  it('新しい通常図鑑の不正な番号を除外し、旧版の番号は解釈せず、継承した色違いも無視する', () => {
    expect(readRecords({ v: 3, deep: [12.5], survey: [400],
      catalog: [49, -1, 70, 0, 0, NaN, Infinity, 1.5, 32], shiny: 2 ** 50, shiny2: 2 ** 20,
    })).toEqual({ v: 3, deep: [12.5], survey: [400],
      catalog: ['dyson-sphere', 'star', 'ribbon-star'], shinyCatalog: [] });
    expect(readRecords({ v: 3, catalog: ['star', 0, 49] }).catalog).toEqual(['star']);
    expect(readRecords({ v: 2, catalog: [0, 32, 'star'], shiny: 1 })).toMatchObject({
      catalog: ['star'], shinyCatalog: [],
    });
    const inherited = Object.assign(Object.create({ shiny: 1, shinyCatalog: ['star'] }), { v: 3 });
    expect(readRecords(inherited).shinyCatalog).toEqual([]);
  });
});
