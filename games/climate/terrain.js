// 惑星の地形: 球面上の Perlin ノイズで大陸と山脈を作り、ブラシで盛る・削る。
// 格子は緯度経度 2° (NX = 180, NY = 90)。j = 0 が北端の行、i = 0 が経度 -180°。
(function (root) {
  'use strict';
  const NX = 180, NY = 90, N = NX * NY, DEG = Math.PI / 180;
  const LAT = new Float64Array(NY), LON = new Float64Array(NX);
  for (let j = 0; j < NY; j++) LAT[j] = (90 - (j + 0.5) * 2) * DEG;
  for (let i = 0; i < NX; i++) LON[i] = (-180 + (i + 0.5) * 2) * DEG;

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // improved Perlin noise (3D), permutation from the seed
  function makeNoise(seed) {
    const rnd = mulberry32(seed), p = new Uint8Array(512), perm = [];
    for (let i = 0; i < 256; i++) perm.push(i);
    for (let i = 255; i > 0; i--) { const k = Math.floor(rnd() * (i + 1)); [perm[i], perm[k]] = [perm[k], perm[i]]; }
    for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    const lerp = (t, a, b) => a + t * (b - a);
    const grad = (h, x, y, z) => {
      const g = h & 15, u = g < 8 ? x : y, v = g < 4 ? y : g === 12 || g === 14 ? x : z;
      return ((g & 1) ? -u : u) + ((g & 2) ? -v : v);
    };
    return function (x, y, z) {
      const X = Math.floor(x) & 255, Y = Math.floor(y) & 255, Z = Math.floor(z) & 255;
      x -= Math.floor(x); y -= Math.floor(y); z -= Math.floor(z);
      const u = fade(x), v = fade(y), w = fade(z);
      const A = p[X] + Y, AA = p[A] + Z, AB = p[A + 1] + Z, B = p[X + 1] + Y, BA = p[B] + Z, BB = p[B + 1] + Z;
      return lerp(w, lerp(v, lerp(u, grad(p[AA], x, y, z), grad(p[BA], x - 1, y, z)), lerp(u, grad(p[AB], x, y - 1, z), grad(p[BB], x - 1, y - 1, z))),
        lerp(v, lerp(u, grad(p[AA + 1], x, y, z - 1), grad(p[BA + 1], x - 1, y, z - 1)), lerp(u, grad(p[AB + 1], x, y - 1, z - 1), grad(p[BB + 1], x - 1, y - 1, z - 1))));
    };
  }

  const xyz = (j, i) => [Math.cos(LAT[j]) * Math.cos(LON[i]), Math.cos(LAT[j]) * Math.sin(LON[i]), Math.sin(LAT[j])];
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  // kind: 'random' 大陸がいくつか / 'super' 超大陸ひとつ / 'islands' 小さな島々 / 'water' 島が少しだけ / 'ocean' 陸なし
  function generate(seed, kind) {
    const n1 = makeNoise(seed), n2 = makeNoise(seed + 101), n3 = makeNoise(seed + 202);
    if (kind === 'ocean') {
      const e = new Float64Array(N);
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const [x, y, z] = xyz(j, i); e[j * NX + i] = -3800 + 600 * n3(x * 3, y * 3, z * 3); }
      return e;
    }
    const rnd = mulberry32(seed + 7);
    const fbm = (n, x, y, z, oct) => { let s = 0, a = 1, f = 1, t = 0; for (let o = 0; o < oct; o++) { s += a * n(x * f, y * f, z * f); t += a; a *= 0.5; f *= 2; } return s / t; };
    const small = kind === 'islands' || kind === 'water', freq = small ? 3.2 : 1.5;
    const cz = 2 * rnd() - 1, cl = 2 * Math.PI * rnd(), c = [Math.sqrt(1 - cz * cz) * Math.cos(cl), Math.sqrt(1 - cz * cz) * Math.sin(cl), cz];
    const base = new Float64Array(N), ridge = new Float64Array(N), detail = new Float64Array(N);
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const [x, y, z] = xyz(j, i), k = j * NX + i;
      let b = fbm(n1, x * freq + 11, y * freq + 3, z * freq + 7, 5);
      if (kind === 'super') b = 0.45 * b + 0.9 * Math.exp(-(((1 - (x * c[0] + y * c[1] + z * c[2])) / 0.55) ** 2));
      base[k] = b;
      ridge[k] = (1 - Math.abs(fbm(n2, x * 2.6 + 5, y * 2.6 + 9, z * 2.6 + 1, 3))) ** 4;
      detail[k] = fbm(n3, x * 7, y * 7, z * 7, 3);
    }
    const land = kind === 'islands' ? 0.18 : kind === 'water' ? 0.05 : 0.3;
    const sorted = Float64Array.from(base).sort(), s = sorted[Math.floor((1 - land) * N)], span = sorted[N - 1] - s, deep = s - sorted[0];
    const elev = new Float64Array(N);
    for (let k = 0; k < N; k++) {
      const b = base[k] - s;
      elev[k] = b > 0
        ? 40 + 800 * Math.pow(b / span, 1.5) + 3800 * Math.pow(ridge[k], 3.5) * smooth(0.03, 0.3, b / span) + 250 * detail[k]
        : -200 - 5200 * Math.pow(-b / deep, 0.6) + 300 * detail[k];
    }
    return elev;
  }

  // brush: a Gaussian bump of `amount` metres, radius r (km) along the sphere
  function brush(elev, lat, lon, rKm, amount) {
    const s = rKm / 6371, c = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const [x, y, z] = xyz(j, i), d = Math.acos(Math.min(1, x * c[0] + y * c[1] + z * c[2]));
      if (d > 3 * s) continue;
      const k = j * NX + i;
      elev[k] = Math.max(-9000, Math.min(9000, elev[k] + amount * Math.exp(-((d / s) ** 2))));
    }
  }

  root.Terrain = { NX, NY, N, LAT, LON, generate, brush, mulberry32 };
})(typeof window !== 'undefined' ? window : globalThis);
