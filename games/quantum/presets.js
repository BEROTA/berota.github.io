// Example circuits. Each column is a string with one character per qubit (q0 first):
// - empty, H X Y Z S T gates, s = S-dagger, t = T-dagger, C control dot, W swap end, M measurement.
// io (classical circuits only): wires that take inputs and wires read as outputs, for the truth table.
(function (root) {
  'use strict';
  root.QP = [
    { group: 'classic', name: 'NOT', n: 1, input: '0', cols: ['X'],
      tip: 'X で 0 と 1 が入れかわる', io: { ins: [0], outs: [[0, 'NOT']] } },
    { group: 'classic', name: 'XOR', n: 2, input: '10', cols: ['CX'],
      tip: 'q1 に q0 XOR q1。q1 = 0 ならコピー', io: { ins: [0, 1], outs: [[1, 'XOR']] } },
    { group: 'classic', name: 'AND', n: 3, input: '110', cols: ['CCX'],
      tip: 'q2 に q0 AND q1（トフォリ）', io: { ins: [0, 1], outs: [[2, 'AND']] } },
    { group: 'classic', name: 'OR', n: 3, input: '100', cols: ['XX-', 'CCX', 'XXX'],
      tip: 'q2 に q0 OR q1。NOT と AND で作る', io: { ins: [0, 1], outs: [[2, 'OR']] } },
    { group: 'classic', name: '半加算器', n: 3, input: '110', cols: ['CCX', 'CX-'],
      tip: 'q1 に和、q2 に繰り上がり', io: { ins: [0, 1], outs: [[1, '和'], [2, '繰上']] } },
    { group: 'classic', name: '全加算器', n: 4, input: '1110', cols: ['CC-X', 'CX--', '-CCX', '-CX-'],
      tip: 'q2 に和、q3 に繰り上がり', io: { ins: [0, 1, 2], outs: [[2, '和'], [3, '繰上']] } },
    { group: 'classic', name: '入れかえ', n: 2, input: '10', cols: ['CX', 'XC', 'CX'],
      tip: 'CNOT 3 つで q0 と q1 を交換', io: { ins: [0, 1], outs: [[0, 'q0'], [1, 'q1']] } },

    { group: 'quantum', name: '重ね合わせ', n: 1, input: '0', cols: ['H'],
      tip: '0 と 1 が半々。測ると毎回どちらか' },
    { group: 'quantum', name: '干渉', n: 1, input: '0', cols: ['H', 'H'],
      tip: 'H 2 回で 0 に戻る。1 の振幅が打ち消し合う' },
    { group: 'quantum', name: '位相', n: 1, input: '0', cols: ['H', 'Z', 'H'],
      tip: 'Z は確率を変えない。それでも最後は 1' },
    { group: 'quantum', name: '量子並列', n: 3, input: '000', cols: ['HH-', 'CCX', 'CX-'],
      tip: '半加算器に 4 通りの入力を同時に入れる' },
    { group: 'quantum', name: 'ベル状態', n: 2, input: '00', cols: ['H-', 'CX'],
      tip: 'q0 と q1 が必ずそろう。球は中心' },
    { group: 'quantum', name: 'GHZ 状態', n: 3, input: '000', cols: ['H--', 'CX-', 'C-X'],
      tip: '3 つが必ずそろう' },
    { group: 'quantum', name: 'ドイチュ・ジョザ', n: 4, input: '0001', cols: ['HHHH', 'C--X', '-C-X', '--CX', 'HHH-', 'MMM-'],
      tip: '1 回の問い合わせで判定。000 以外なら均衡' },
    { group: 'quantum', name: 'ベルンシュタイン・ヴァジラニ', n: 4, input: '0001', cols: ['HHHH', 'C--X', '--CX', 'HHH-', 'MMM-'],
      tip: '隠した 101 が 1 回で出る' },
    { group: 'quantum', name: 'グローバー探索', n: 3, input: '000',
      cols: ['HHH', '-X-', 'CCZ', '-X-', 'HHH', 'XXX', 'CCZ', 'XXX', 'HHH', '-X-', 'CCZ', '-X-', 'HHH', 'XXX', 'CCZ', 'XXX', 'HHH'],
      tip: '|101⟩ の振幅が 1 周ごとに育つ' },
    { group: 'quantum', name: 'テレポーテーション', n: 3, input: '000', cols: ['H--', 'T--', 'H--', '-H-', '-CX', 'CX-', 'H--', 'MM-', '-CX', 'C-Z'],
      tip: 'q0 の状態が q2 に移る。球を比べる' },
    { group: 'quantum', name: '超高密度符号', n: 2, input: '00', cols: ['H-', 'CX', 'X-', 'Z-', 'CX', 'H-'],
      tip: 'q0 だけ操作して 2 ビット 11 を送る' },
    { group: 'quantum', name: '量子フーリエ変換', n: 3, input: '001', cols: ['H--', 'SC-', 'T-C', '-H-', '-SC', '--H', 'W-W'],
      tip: '確率は全部同じ。位相が 45° ずつ回る' },
  ];

  // formulas for the classical -> quantum section: [button name, formula]
  root.QF = [
    ['AND', 'a & b'],
    ['OR', 'a | b'],
    ['多数決', 'a&b | b&c | c&a'],
    ['パリティ', 'a ^ b ^ c'],
    ['SAT', '(a|b) & (~a|c) & (~b|~c)'],
    ['定値', '(a|b|c) & ~a & ~b & ~c'],
    ['均衡', 'a ^ b&c'],
  ];
})(typeof window !== 'undefined' ? window : globalThis);
