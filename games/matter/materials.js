// Elements and materials for the matter simulator.
// Material values follow the PDG "Atomic and nuclear properties" tables:
// rho g/cm3, I eV, X0 and lamI g/cm2 (radiation length, nuclear interaction length),
// Ec MeV (critical energy, Rossi definition), RM cm (Moliere radius),
// dens = Sternheimer density-effect parameters (-C, x0, x1, a, k, delta0); left out where
// the general Sternheimer-Peierls rule is used instead.
// mig cm and cap MeV: migration length of a slow neutron before capture, and the capture gamma energy
// (both rough, used only by the simplified neutron model).
(function (root) {
  'use strict';
  // Z, A, K-shell edge (keV)
  const EL = {
    H: [1, 1.008, 0.0136], C: [6, 12.011, 0.2838], N: [7, 14.007, 0.4016], O: [8, 15.999, 0.532],
    Na: [11, 22.99, 1.0721], Mg: [12, 24.305, 1.305], Al: [13, 26.982, 1.5596], Si: [14, 28.085, 1.8389],
    Ar: [18, 39.948, 3.2029], K: [19, 39.098, 3.6074], Ca: [20, 40.078, 4.0381], Fe: [26, 55.845, 7.112],
    Cu: [29, 63.546, 8.9789], I: [53, 126.904, 33.169], Cs: [55, 132.905, 35.985], W: [74, 183.84, 69.525],
    Pb: [82, 207.2, 88.005],
  };

  const MAT = [
    { id: 'air', name: '空気', rho: 1.205e-3, gas: true, comp: [['N', 0.755267], ['O', 0.231781], ['Ar', 0.012827], ['C', 0.000124]],
      I: 85.7, X0: 36.62, lamI: 90.1, Ec: 87.92, dens: [10.5961, 1.7418, 4.2759, 0.10914, 3.3994, 0], mig: 3000, cap: 10.8 },
    { id: 'water', name: '水', rho: 1.0, comp: [['H', 0.111894], ['O', 0.888106]],
      I: 75.0, X0: 36.08, lamI: 83.3, Ec: 78.33, RM: 9.77, dens: [3.5017, 0.24, 2.8004, 0.09116, 3.4773, 0], mig: 4, cap: 2.22 },
    { id: 'scint', name: 'プラスチックシンチレータ', short: 'シンチ', rho: 1.032, comp: [['H', 0.0853], ['C', 0.9147]],
      I: 64.7, X0: 43.83, lamI: 81.5, Ec: 93.1, dens: [3.1997, 0.1464, 2.4855, 0.16101, 3.2393, 0], mig: 4, cap: 2.22 },
    { id: 'si', name: 'ケイ素', rho: 2.329, comp: [['Si', 1]],
      I: 173, X0: 21.82, lamI: 108.4, Ec: 40.19, RM: 4.944, dens: [4.4355, 0.2015, 2.8716, 0.14921, 3.2546, 0.14], mig: 25, cap: 4.9 },
    { id: 'lar', name: '液体アルゴン', rho: 1.396, comp: [['Ar', 1]],
      I: 188, X0: 19.55, lamI: 119.7, Ec: 32.84, RM: 9.043, dens: [5.2146, 0.2, 3.0, 0.19559, 3.0, 0], mig: 40, cap: 6.1 },
    { id: 'fe', name: '鉄', rho: 7.874, comp: [['Fe', 1]],
      I: 286, X0: 13.84, lamI: 132.1, Ec: 21.68, RM: 1.719, dens: [4.2911, -0.0012, 3.1531, 0.1468, 2.9632, 0.12], mig: 12, cap: 7.6 },
    { id: 'cu', name: '銅', rho: 8.96, comp: [['Cu', 1]],
      I: 322, X0: 12.86, lamI: 137.3, Ec: 19.42, RM: 1.568, dens: [4.419, -0.0254, 3.2792, 0.14339, 2.9044, 0.08], mig: 12, cap: 7.9 },
    { id: 'pb', name: '鉛', rho: 11.35, comp: [['Pb', 1]],
      I: 823, X0: 6.37, lamI: 199.6, Ec: 7.43, RM: 1.602, dens: [6.2018, 0.3776, 3.8073, 0.09359, 3.1608, 0.14], mig: 25, cap: 7.4 },
    { id: 'w', name: 'タングステン', rho: 19.3, comp: [['W', 1]],
      I: 727, X0: 6.76, lamI: 191.9, Ec: 7.97, RM: 0.9327, dens: [5.4059, 0.2167, 3.496, 0.15509, 2.8447, 0.14], mig: 8, cap: 6.2 },
    { id: 'pbwo4', name: 'PbWO₄', rho: 8.3, comp: [['Pb', 0.455347], ['W', 0.404011], ['O', 0.140642]],
      I: 600.7, X0: 7.39, lamI: 168.3, Ec: 9.64, RM: 1.959, mig: 15, cap: 6.5 },
    { id: 'csi', name: 'CsI', rho: 4.51, comp: [['Cs', 0.511549], ['I', 0.488451]],
      I: 553.1, X0: 8.39, lamI: 171.5, Ec: 11.17, RM: 3.531, dens: [6.2807, 0.0395, 3.3353, 0.25381, 2.6657, 0], mig: 20, cap: 6.5 },
    { id: 'concrete', name: 'コンクリート', rho: 2.3,
      comp: [['H', 0.01], ['C', 0.001], ['O', 0.529107], ['Na', 0.016], ['Mg', 0.002], ['Al', 0.033872],
        ['Si', 0.337021], ['K', 0.013], ['Ca', 0.044], ['Fe', 0.014]],
      I: 135.2, X0: 26.57, lamI: 99.9, mig: 10, cap: 3.5 },
  ];

  // derived values: electron density, Z/A, mean Z, cm lengths, density-effect parameters where not given
  for (const m of MAT) {
    let za = 0, zw = 0, nat = 0;
    m.els = m.comp.map(([s, w]) => {
      const [Z, A, EK] = EL[s];
      za += w * Z / A; nat += w / A; zw += w * Z * Z / A;
      return { s, Z, A, EK: EK * 1e-3, w, n: m.rho * w / A * 6.02214076e23 };
    });
    m.ZA = za;
    m.nel = m.rho * za * 6.02214076e23;
    m.Zmean = za / nat;
    m.Zeff = zw / za;
    m.X0cm = m.X0 / m.rho;
    m.lamIcm = m.lamI / m.rho;
    if (!m.Ec) m.Ec = (m.gas ? 710 / (m.Zeff + 0.92) : 610 / (m.Zeff + 1.24));
    if (!m.RM) m.RM = 21.2052 * m.X0cm / m.Ec;
    if (!m.dens) {
      // Sternheimer-Peierls: plasma energy from the electron density
      const hwp = 28.816 * Math.sqrt(m.rho * za);
      const C = 2 * Math.log(m.I / hwp) + 1;
      let x0, x1;
      if (m.I < 100) { x1 = 2; x0 = C < 3.681 ? 0.2 : 0.326 * C - 1.0; }
      else { x1 = 3; x0 = C < 5.215 ? 0.2 : 0.326 * C - 1.5; }
      const k = 3, a = (C - 4.606 * x0) / Math.pow(x1 - x0, k);
      m.dens = [C, x0, x1, a, k, 0];
    }
  }

  root.MATS = MAT;
  root.ELEMS = EL;
})(typeof window !== 'undefined' ? window : globalThis);
