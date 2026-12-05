// ケッペンの気候区分（Peel ほか 2007 の基準）。月平均気温 T[12] (°C) と月降水量 P[12] (mm) から記号を返す。
// 夏の半年 = 気温の高い 6 か月（惑星ごとに季節の時期が違うため）。
(function (root) {
  'use strict';
  const CODES = ['Af', 'Am', 'Aw', 'BWh', 'BWk', 'BSh', 'BSk', 'Csa', 'Csb', 'Csc', 'Cwa', 'Cwb', 'Cwc', 'Cfa', 'Cfb', 'Cfc',
    'Dsa', 'Dsb', 'Dsc', 'Dsd', 'Dwa', 'Dwb', 'Dwc', 'Dwd', 'Dfa', 'Dfb', 'Dfc', 'Dfd', 'ET', 'EF'];
  // 日本の地図帳の配色: 熱帯は赤、乾燥帯は橙と黄、温帯は緑、亜寒帯は青と紫、寒帯は水色と白
  const COLORS = {
    Af: '#b4101e', Am: '#e2382c', Aw: '#f4908a', BWh: '#d86a00', BWk: '#eda14a', BSh: '#f2c81e', BSk: '#f6e48a',
    Csa: '#a6a800', Csb: '#c3c84a', Csc: '#dcdf8e', Cwa: '#3fae78', Cwb: '#78c99c', Cwc: '#aee0c0',
    Cfa: '#1f8a34', Cfb: '#6abf3c', Cfc: '#a4d880', Dsa: '#b03c96', Dsb: '#c868b0', Dsc: '#da98cc', Dsd: '#e8c4e2',
    Dwa: '#6a32b8', Dwb: '#8a5cd0', Dwc: '#ab8ae0', Dwd: '#cbb6ee', Dfa: '#1c46c0', Dfb: '#3a72dc', Dfc: '#6c9ee8', Dfd: '#a2c2f2',
    ET: '#b6dce6', EF: '#ffffff',
  };
  const NAMES = {
    Af: '熱帯雨林気候', Am: '熱帯モンスーン気候', Aw: 'サバナ気候',
    BWh: '砂漠気候（暑い）', BWk: '砂漠気候（寒い）', BSh: 'ステップ気候（暑い）', BSk: 'ステップ気候（寒い）',
    Csa: '地中海性気候', Csb: '地中海性気候（夏が涼しい）', Csc: '地中海性気候（夏が短い）',
    Cwa: '温暖冬季少雨気候', Cwb: '温暖冬季少雨気候（夏が涼しい）', Cwc: '温暖冬季少雨気候（夏が短い）',
    Cfa: '温暖湿潤気候', Cfb: '西岸海洋性気候', Cfc: '西岸海洋性気候（夏が短い）',
    Dsa: '亜寒帯夏季少雨気候', Dsb: '亜寒帯夏季少雨気候', Dsc: '亜寒帯夏季少雨気候', Dsd: '亜寒帯夏季少雨気候（冬が極寒）',
    Dwa: '亜寒帯冬季少雨気候', Dwb: '亜寒帯冬季少雨気候', Dwc: '亜寒帯冬季少雨気候', Dwd: '亜寒帯冬季少雨気候（冬が極寒）',
    Dfa: '亜寒帯湿潤気候', Dfb: '亜寒帯湿潤気候', Dfc: '亜寒帯湿潤気候', Dfd: '亜寒帯湿潤気候（冬が極寒）',
    ET: 'ツンドラ気候', EF: '氷雪気候',
  };
  const GROUP = { A: '熱帯', B: '乾燥帯', C: '温帯', D: '亜寒帯（冷帯）', E: '寒帯' };

  function classify(T, P) {
    let Tmax = -1e9, Tmin = 1e9, MAT = 0, MAP = 0, n10 = 0;
    for (let m = 0; m < 12; m++) { Tmax = Math.max(Tmax, T[m]); Tmin = Math.min(Tmin, T[m]); MAT += T[m] / 12; MAP += P[m]; if (T[m] >= 10) n10++; }
    const order = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].sort((a, b) => T[b] - T[a]), summer = new Set(order.slice(0, 6));
    let Ps = 0, Psmin = 1e9, Psmax = 0, Pwmin = 1e9, Pwmax = 0, Pdry = 1e9;
    for (let m = 0; m < 12; m++) {
      Pdry = Math.min(Pdry, P[m]);
      if (summer.has(m)) { Ps += P[m]; Psmin = Math.min(Psmin, P[m]); Psmax = Math.max(Psmax, P[m]); }
      else { Pwmin = Math.min(Pwmin, P[m]); Pwmax = Math.max(Pwmax, P[m]); }
    }
    const Pw = MAP - Ps;
    const Pth = Ps >= 0.7 * MAP ? 2 * MAT + 28 : Pw >= 0.7 * MAP ? 2 * MAT : 2 * MAT + 14;
    if (Tmax < 10) return Tmax > 0 ? 'ET' : 'EF';
    if (MAP < 10 * Pth) return (MAP < 5 * Pth ? 'BW' : 'BS') + (MAT >= 18 ? 'h' : 'k');
    if (Tmin >= 18) return Pdry >= 60 ? 'Af' : Pdry >= 100 - MAP / 25 ? 'Am' : 'Aw';
    const g = Tmin > 0 ? 'C' : 'D';
    const s = Psmin < 40 && Psmin < Pwmax / 3 ? 's' : Pwmin < Psmax / 10 ? 'w' : 'f';
    const t = Tmax >= 22 ? 'a' : n10 >= 4 ? 'b' : g === 'D' && Tmin < -38 ? 'd' : 'c';
    return g + s + t;
  }

  root.Koppen = { CODES, COLORS, NAMES, GROUP, classify };
})(typeof window !== 'undefined' ? window : globalThis);
