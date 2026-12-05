// Standard Model particle data: masses (GeV), lifetimes (s), branching ratios (PDG, rounded).
// Decay modes carry a Feynman-diagram spec (feynman.js) and an explanation key (NOTES).
(function (SM) {
  'use strict';

  SM.C = 2.99792458e8;          // m/s
  SM.HBAR = 6.582119569e-25;    // GeV s
  SM.L_STRING = 1.5e-15;        // m: colour string breaks at this length (QCD simplification)

  const BASE = [];
  const P = (o) => BASE.push(o);

  // ---------- leptons ----------
  P({ id: 'e-', anti: 'e+', sym: 'e⁻', asym: 'e⁺', name: '電子', aname: '陽電子', kind: 'lepton', m: 0.000511, q: -1, spin: '1/2', L: [1, 0, 0] });
  P({ id: 'mu-', anti: 'mu+', sym: 'μ⁻', asym: 'μ⁺', name: 'ミュー粒子', aname: '反ミュー粒子', kind: 'lepton', m: 0.105658, q: -1, spin: '1/2', L: [0, 1, 0], tau: 2.19698e-6,
    decays: [
      { br: 1, out: ['e-', 'nu_e~', 'nu_mu'], dia: { t: 'chain', in: 'mu-', a: 'nu_mu', v: 'W-', out2: ['e-', 'nu_e~'] }, note: 'mu', force: 'weak' },
    ] });
  P({ id: 'tau-', anti: 'tau+', sym: 'τ⁻', asym: 'τ⁺', name: 'タウ粒子', aname: '反タウ粒子', kind: 'lepton', m: 1.77686, q: -1, spin: '1/2', L: [0, 0, 1], tau: 2.903e-13,
    decays: [
      { br: 0.1782, out: ['e-', 'nu_e~', 'nu_tau'], dia: { t: 'chain', in: 'tau-', a: 'nu_tau', v: 'W-', out2: ['e-', 'nu_e~'] }, note: 'tau_lep', force: 'weak' },
      { br: 0.1739, out: ['mu-', 'nu_mu~', 'nu_tau'], dia: { t: 'chain', in: 'tau-', a: 'nu_tau', v: 'W-', out2: ['mu-', 'nu_mu~'] }, note: 'tau_lep', force: 'weak' },
      { br: 0.1082, out: ['pi-', 'nu_tau'], dia: { t: 'chain', in: 'tau-', a: 'nu_tau', v: 'W-', out2: ['pi-'] }, note: 'tau_had', force: 'weak' },
      { br: 0.2549, out: ['pi-', 'pi0', 'nu_tau'], dia: { t: 'chain', in: 'tau-', a: 'nu_tau', v: 'W-', out2: ['pi-', 'pi0'] }, note: 'tau_rho', force: 'weak' },
      { br: 0.0926, out: ['pi-', 'pi0', 'pi0', 'nu_tau'], dia: { t: 'chain', in: 'tau-', a: 'nu_tau', v: 'W-', out2: ['pi-', 'pi0', 'pi0'] }, note: 'tau_had', force: 'weak' },
      { br: 0.0899, out: ['pi-', 'pi-', 'pi+', 'nu_tau'], dia: { t: 'chain', in: 'tau-', a: 'nu_tau', v: 'W-', out2: ['pi-', 'pi-', 'pi+'] }, note: 'tau_had', force: 'weak' },
      { br: 0.0070, out: ['K-', 'nu_tau'], dia: { t: 'chain', in: 'tau-', a: 'nu_tau', v: 'W-', out2: ['K-'] }, note: 'tau_k', force: 'weak' },
    ] });
  P({ id: 'nu_e', anti: 'nu_e~', sym: 'ν_e', asym: 'ν̄_e', name: '電子ニュートリノ', aname: '反電子ニュートリノ', kind: 'nu', m: 0, q: 0, spin: '1/2', L: [1, 0, 0] });
  P({ id: 'nu_mu', anti: 'nu_mu~', sym: 'ν_μ', asym: 'ν̄_μ', name: 'ミューニュートリノ', aname: '反ミューニュートリノ', kind: 'nu', m: 0, q: 0, spin: '1/2', L: [0, 1, 0] });
  P({ id: 'nu_tau', anti: 'nu_tau~', sym: 'ν_τ', asym: 'ν̄_τ', name: 'タウニュートリノ', aname: '反タウニュートリノ', kind: 'nu', m: 0, q: 0, spin: '1/2', L: [0, 0, 1] });

  // ---------- quarks (current masses; they never fly free: see hadronize in sim.js) ----------
  P({ id: 'u', anti: 'u~', sym: 'u', asym: 'ū', name: 'アップクォーク', kind: 'quark', m: 0.0022, q: 2 / 3, spin: '1/2', B: 1 / 3, fl: 'u' });
  P({ id: 'd', anti: 'd~', sym: 'd', asym: 'd̄', name: 'ダウンクォーク', kind: 'quark', m: 0.0047, q: -1 / 3, spin: '1/2', B: 1 / 3, fl: 'd' });
  P({ id: 's', anti: 's~', sym: 's', asym: 's̄', name: 'ストレンジクォーク', kind: 'quark', m: 0.095, q: -1 / 3, spin: '1/2', B: 1 / 3, fl: 's' });
  P({ id: 'c', anti: 'c~', sym: 'c', asym: 'c̄', name: 'チャームクォーク', kind: 'quark', m: 1.27, q: 2 / 3, spin: '1/2', B: 1 / 3, fl: 'c' });
  P({ id: 'b', anti: 'b~', sym: 'b', asym: 'b̄', name: 'ボトムクォーク', kind: 'quark', m: 4.18, q: -1 / 3, spin: '1/2', B: 1 / 3, fl: 'b' });
  P({ id: 't', anti: 't~', sym: 't', asym: 't̄', name: 'トップクォーク', kind: 'quark', m: 172.5, q: 2 / 3, spin: '1/2', B: 1 / 3, fl: 't', width: 1.42,
    decays: [
      { br: 1, out: ['b', 'W+'], dia: { t: 'vtx', in: 't', out: ['b', 'W+'] }, note: 't', force: 'weak' },
    ] });

  // ---------- gauge bosons and Higgs ----------
  P({ id: 'g', anti: 'g', sym: 'g', name: 'グルーオン', kind: 'gluon', m: 0, q: 0, spin: '1' });
  P({ id: 'gamma', anti: 'gamma', sym: 'γ', name: '光子', kind: 'photon', m: 0, q: 0, spin: '1' });
  const W_DECAYS = [
    { br: 0.1071, out: ['e+', 'nu_e'], dia: { t: 'vtx', in: 'W+', out: ['e+', 'nu_e'] }, note: 'w_lep', force: 'weak' },
    { br: 0.1063, out: ['mu+', 'nu_mu'], dia: { t: 'vtx', in: 'W+', out: ['mu+', 'nu_mu'] }, note: 'w_lep', force: 'weak' },
    { br: 0.1138, out: ['tau+', 'nu_tau'], dia: { t: 'vtx', in: 'W+', out: ['tau+', 'nu_tau'] }, note: 'w_lep', force: 'weak' },
    { br: 0.3170, out: ['u', 'd~'], dia: { t: 'vtx', in: 'W+', out: ['u', 'd~'] }, note: 'w_had', force: 'weak' },
    { br: 0.3170, out: ['c', 's~'], dia: { t: 'vtx', in: 'W+', out: ['c', 's~'] }, note: 'w_had', force: 'weak' },
    { br: 0.0170, out: ['u', 's~'], dia: { t: 'vtx', in: 'W+', out: ['u', 's~'] }, note: 'w_cab', force: 'weak' },
    { br: 0.0170, out: ['c', 'd~'], dia: { t: 'vtx', in: 'W+', out: ['c', 'd~'] }, note: 'w_cab', force: 'weak' },
  ];
  P({ id: 'W+', anti: 'W-', sym: 'W⁺', asym: 'W⁻', name: 'W ボソン', aname: 'W ボソン', kind: 'boson', m: 80.377, q: 1, spin: '1', width: 2.085, decays: W_DECAYS });
  P({ id: 'W+*', anti: 'W-*', sym: 'W⁺*', asym: 'W⁻*', name: '仮想 W', aname: '仮想 W', kind: 'boson', m: 80.377, q: 1, spin: '1', width: 2.085, virtual: true, decays: W_DECAYS });
  const Z_DECAYS = [
    { br: 0.03363, out: ['e-', 'e+'], dia: { t: 'vtx', in: 'Z', out: ['e-', 'e+'] }, note: 'z_ll', force: 'weak' },
    { br: 0.03366, out: ['mu-', 'mu+'], dia: { t: 'vtx', in: 'Z', out: ['mu-', 'mu+'] }, note: 'z_ll', force: 'weak' },
    { br: 0.03370, out: ['tau-', 'tau+'], dia: { t: 'vtx', in: 'Z', out: ['tau-', 'tau+'] }, note: 'z_ll', force: 'weak' },
    { br: 0.0667, out: ['nu_e', 'nu_e~'], dia: { t: 'vtx', in: 'Z', out: ['nu_e', 'nu_e~'] }, note: 'z_nn', force: 'weak' },
    { br: 0.0667, out: ['nu_mu', 'nu_mu~'], dia: { t: 'vtx', in: 'Z', out: ['nu_mu', 'nu_mu~'] }, note: 'z_nn', force: 'weak' },
    { br: 0.0667, out: ['nu_tau', 'nu_tau~'], dia: { t: 'vtx', in: 'Z', out: ['nu_tau', 'nu_tau~'] }, note: 'z_nn', force: 'weak' },
    { br: 0.116, out: ['u', 'u~'], dia: { t: 'vtx', in: 'Z', out: ['u', 'u~'] }, note: 'z_qq', force: 'weak' },
    { br: 0.116, out: ['c', 'c~'], dia: { t: 'vtx', in: 'Z', out: ['c', 'c~'] }, note: 'z_qq', force: 'weak' },
    { br: 0.156, out: ['d', 'd~'], dia: { t: 'vtx', in: 'Z', out: ['d', 'd~'] }, note: 'z_qq', force: 'weak' },
    { br: 0.156, out: ['s', 's~'], dia: { t: 'vtx', in: 'Z', out: ['s', 's~'] }, note: 'z_qq', force: 'weak' },
    { br: 0.151, out: ['b', 'b~'], dia: { t: 'vtx', in: 'Z', out: ['b', 'b~'] }, note: 'z_bb', force: 'weak' },
  ];
  P({ id: 'Z', anti: 'Z', sym: 'Z', name: 'Z ボソン', kind: 'boson', m: 91.1876, q: 0, spin: '1', width: 2.4952, decays: Z_DECAYS });
  P({ id: 'Z*', anti: 'Z*', sym: 'Z*', name: '仮想 Z', kind: 'boson', m: 91.1876, q: 0, spin: '1', width: 2.4952, virtual: true, decays: Z_DECAYS });
  P({ id: 'H', anti: 'H', sym: 'H', name: 'ヒッグス粒子', kind: 'higgs', m: 125.1, q: 0, spin: '0', width: 0.00407,
    decays: [
      { br: 0.581, out: ['b', 'b~'], dia: { t: 'vtx', in: 'H', out: ['b', 'b~'] }, note: 'h_bb', force: 'yukawa' },
      { br: 0.1075, out: ['W+', 'W-*'], dia: { t: 'vtx', in: 'H', out: ['W+', 'W-*'] }, note: 'h_ww', force: 'weak' },
      { br: 0.1075, out: ['W-', 'W+*'], dia: { t: 'vtx', in: 'H', out: ['W-', 'W+*'] }, note: 'h_ww', force: 'weak' },
      { br: 0.0818, out: ['g', 'g'], dia: { t: 'loop', in: 'H', loop: 't', out: ['g', 'g'] }, note: 'h_gg', loop: true, force: 'strong' },
      { br: 0.0627, out: ['tau-', 'tau+'], dia: { t: 'vtx', in: 'H', out: ['tau-', 'tau+'] }, note: 'h_ff', force: 'yukawa' },
      { br: 0.0288, out: ['c', 'c~'], dia: { t: 'vtx', in: 'H', out: ['c', 'c~'] }, note: 'h_ff', force: 'yukawa' },
      { br: 0.0264, out: ['Z', 'Z*'], dia: { t: 'vtx', in: 'H', out: ['Z', 'Z*'] }, note: 'h_zz', force: 'weak' },
      { br: 0.00227, out: ['gamma', 'gamma'], dia: { t: 'loop', in: 'H', loop: 'W, t', out: ['gamma', 'gamma'] }, note: 'h_aa', loop: true, force: 'em' },
      { br: 0.00154, out: ['Z', 'gamma'], dia: { t: 'loop', in: 'H', loop: 'W, t', out: ['Z', 'gamma'] }, note: 'h_za', loop: true, force: 'em' },
      { br: 0.000218, out: ['mu-', 'mu+'], dia: { t: 'vtx', in: 'H', out: ['mu-', 'mu+'] }, note: 'h_mumu', force: 'yukawa' },
    ] });

  // ---------- hadrons (q = quark content shown in the info card) ----------
  P({ id: 'pi+', anti: 'pi-', sym: 'π⁺', asym: 'π⁻', name: 'パイ中間子', aname: 'パイ中間子', kind: 'meson', m: 0.13957, q: 1, spin: '0', tau: 2.6033e-8, qc: 'u d̄', aqc: 'd ū',
    decays: [
      { br: 0.999877, out: ['mu+', 'nu_mu'], dia: { t: 'annih', in: 'pi+', q: ['u', 'd~'], v: 'W+', out: ['mu+', 'nu_mu'] }, note: 'pi_mu', force: 'weak' },
      { br: 0.000123, out: ['e+', 'nu_e'], dia: { t: 'annih', in: 'pi+', q: ['u', 'd~'], v: 'W+', out: ['e+', 'nu_e'] }, note: 'pi_e', force: 'weak' },
    ] });
  P({ id: 'pi0', anti: 'pi0', sym: 'π⁰', name: 'パイ中間子', kind: 'meson', m: 0.134977, q: 0, spin: '0', tau: 8.52e-17, qc: '(u ū − d d̄)/√2',
    decays: [
      { br: 0.98823, out: ['gamma', 'gamma'], dia: { t: 'loop', in: 'pi0', loop: 'u, d', out: ['gamma', 'gamma'] }, note: 'pi0', loop: true, force: 'em' },
      { br: 0.01174, out: ['e-', 'e+', 'gamma'], dia: { t: 'blob', in: 'pi0', label: 'γ*', out: ['e-', 'e+', 'gamma'] }, note: 'pi0_dalitz', loop: true, force: 'em' },
    ] });
  P({ id: 'K+', anti: 'K-', sym: 'K⁺', asym: 'K⁻', name: 'K 中間子', aname: 'K 中間子', kind: 'meson', m: 0.493677, q: 1, spin: '0', tau: 1.2380e-8, qc: 'u s̄', aqc: 's ū',
    decays: [
      { br: 0.6356, out: ['mu+', 'nu_mu'], dia: { t: 'annih', in: 'K+', q: ['u', 's~'], v: 'W+', out: ['mu+', 'nu_mu'] }, note: 'k_lep', force: 'weak' },
      { br: 0.2067, out: ['pi+', 'pi0'], dia: { t: 'blob', in: 'K+', label: '弱', out: ['pi+', 'pi0'] }, note: 'k_had', force: 'weak' },
      { br: 0.0558, out: ['pi+', 'pi+', 'pi-'], dia: { t: 'blob', in: 'K+', label: '弱', out: ['pi+', 'pi+', 'pi-'] }, note: 'k_had', force: 'weak' },
      { br: 0.0507, out: ['pi0', 'e+', 'nu_e'], dia: { t: 'spec', in: 'K+', Q: 's~', q: 'u~', sp: ['u'], v: 'W+', out2: ['e+', 'nu_e'], outH: 'pi0' }, note: 'k_semi', force: 'weak' },
      { br: 0.0335, out: ['pi0', 'mu+', 'nu_mu'], dia: { t: 'spec', in: 'K+', Q: 's~', q: 'u~', sp: ['u'], v: 'W+', out2: ['mu+', 'nu_mu'], outH: 'pi0' }, note: 'k_semi', force: 'weak' },
      { br: 0.0176, out: ['pi+', 'pi0', 'pi0'], dia: { t: 'blob', in: 'K+', label: '弱', out: ['pi+', 'pi0', 'pi0'] }, note: 'k_had', force: 'weak' },
    ] });
  P({ id: 'K0S', anti: 'K0S', sym: 'K⁰_S', name: 'K 中間子', kind: 'meson', m: 0.497611, q: 0, spin: '0', tau: 8.954e-11, qc: '(d s̄ + s d̄)/√2',
    decays: [
      { br: 0.692, out: ['pi+', 'pi-'], dia: { t: 'blob', in: 'K0S', label: '弱', out: ['pi+', 'pi-'] }, note: 'k0s', force: 'weak' },
      { br: 0.307, out: ['pi0', 'pi0'], dia: { t: 'blob', in: 'K0S', label: '弱', out: ['pi0', 'pi0'] }, note: 'k0s', force: 'weak' },
    ] });
  P({ id: 'K0L', anti: 'K0L', sym: 'K⁰_L', name: 'K 中間子', kind: 'meson', m: 0.497611, q: 0, spin: '0', tau: 5.116e-8, qc: '(d s̄ − s d̄)/√2',
    decays: [
      { br: 0.2028, out: ['pi-', 'e+', 'nu_e'], dia: { t: 'blob', in: 'K0L', label: '弱', out: ['pi-', 'e+', 'nu_e'] }, note: 'k0l_semi', force: 'weak' },
      { br: 0.2028, out: ['pi+', 'e-', 'nu_e~'], dia: { t: 'blob', in: 'K0L', label: '弱', out: ['pi+', 'e-', 'nu_e~'] }, note: 'k0l_semi', force: 'weak' },
      { br: 0.1352, out: ['pi-', 'mu+', 'nu_mu'], dia: { t: 'blob', in: 'K0L', label: '弱', out: ['pi-', 'mu+', 'nu_mu'] }, note: 'k0l_semi', force: 'weak' },
      { br: 0.1352, out: ['pi+', 'mu-', 'nu_mu~'], dia: { t: 'blob', in: 'K0L', label: '弱', out: ['pi+', 'mu-', 'nu_mu~'] }, note: 'k0l_semi', force: 'weak' },
      { br: 0.1952, out: ['pi0', 'pi0', 'pi0'], dia: { t: 'blob', in: 'K0L', label: '弱', out: ['pi0', 'pi0', 'pi0'] }, note: 'k0l_3pi', force: 'weak' },
      { br: 0.1254, out: ['pi+', 'pi-', 'pi0'], dia: { t: 'blob', in: 'K0L', label: '弱', out: ['pi+', 'pi-', 'pi0'] }, note: 'k0l_3pi', force: 'weak' },
    ] });
  P({ id: 'eta', anti: 'eta', sym: 'η', name: 'イータ中間子', kind: 'meson', m: 0.547862, q: 0, spin: '0', tau: 5.02e-19, qc: 'u ū, d d̄, s s̄ の混合',
    decays: [
      { br: 0.3941, out: ['gamma', 'gamma'], dia: { t: 'loop', in: 'eta', loop: 'u, d, s', out: ['gamma', 'gamma'] }, note: 'eta_aa', loop: true, force: 'em' },
      { br: 0.3268, out: ['pi0', 'pi0', 'pi0'], dia: { t: 'blob', in: 'eta', label: '強', out: ['pi0', 'pi0', 'pi0'] }, note: 'eta_3pi', force: 'strong' },
      { br: 0.2292, out: ['pi+', 'pi-', 'pi0'], dia: { t: 'blob', in: 'eta', label: '強', out: ['pi+', 'pi-', 'pi0'] }, note: 'eta_3pi', force: 'strong' },
      { br: 0.0422, out: ['pi+', 'pi-', 'gamma'], dia: { t: 'blob', in: 'eta', label: '電磁', out: ['pi+', 'pi-', 'gamma'] }, note: 'eta_ppa', loop: true, force: 'em' },
    ] });
  P({ id: 'p', anti: 'p~', sym: 'p', asym: 'p̄', name: '陽子', aname: '反陽子', kind: 'baryon', m: 0.938272, q: 1, spin: '1/2', B: 1, qc: 'u u d', aqc: 'ū ū d̄' });
  P({ id: 'n', anti: 'n~', sym: 'n', asym: 'n̄', name: '中性子', aname: '反中性子', kind: 'baryon', m: 0.939565, q: 0, spin: '1/2', B: 1, tau: 878.4, qc: 'u d d', aqc: 'ū d̄ d̄',
    decays: [
      { br: 1, out: ['p', 'e-', 'nu_e~'], dia: { t: 'spec', in: 'n', Q: 'd', q: 'u', sp: ['u', 'd'], v: 'W-', out2: ['e-', 'nu_e~'], outH: 'p' }, note: 'n', force: 'weak' },
    ] });
  // baryons made only from three placed quarks (sim.js formBaryon)
  P({ id: 'Delta++', anti: 'Delta--~', sym: 'Δ⁺⁺', asym: 'Δ̄⁻⁻', name: 'デルタ粒子', aname: '反デルタ粒子', kind: 'baryon', m: 1.232, q: 2, spin: '3/2', B: 1, width: 0.117, qc: 'u u u', aqc: 'ū ū ū',
    decays: [{ br: 1, out: ['p', 'pi+'], dia: { t: 'blob', in: 'Delta++', label: '強', out: ['p', 'pi+'] }, note: 'delta', force: 'strong' }] });
  P({ id: 'Delta-', anti: 'Delta+~', sym: 'Δ⁻', asym: 'Δ̄⁺', name: 'デルタ粒子', aname: '反デルタ粒子', kind: 'baryon', m: 1.232, q: -1, spin: '3/2', B: 1, width: 0.117, qc: 'd d d', aqc: 'd̄ d̄ d̄',
    decays: [{ br: 1, out: ['n', 'pi-'], dia: { t: 'blob', in: 'Delta-', label: '強', out: ['n', 'pi-'] }, note: 'delta', force: 'strong' }] });
  P({ id: 'Lambda', anti: 'Lambda~', sym: 'Λ', asym: 'Λ̄', name: 'ラムダ粒子', aname: '反ラムダ粒子', kind: 'baryon', m: 1.115683, q: 0, spin: '1/2', B: 1, tau: 2.632e-10, qc: 'u d s', aqc: 'ū d̄ s̄',
    decays: [
      { br: 0.639, out: ['p', 'pi-'], dia: { t: 'blob', in: 'Lambda', label: '弱', out: ['p', 'pi-'] }, note: 'hyperon', force: 'weak' },
      { br: 0.358, out: ['n', 'pi0'], dia: { t: 'blob', in: 'Lambda', label: '弱', out: ['n', 'pi0'] }, note: 'hyperon', force: 'weak' },
    ] });
  P({ id: 'Sigma+', anti: 'Sigma-~', sym: 'Σ⁺', asym: 'Σ̄⁻', name: 'シグマ粒子', aname: '反シグマ粒子', kind: 'baryon', m: 1.18937, q: 1, spin: '1/2', B: 1, tau: 8.018e-11, qc: 'u u s', aqc: 'ū ū s̄',
    decays: [
      { br: 0.5157, out: ['p', 'pi0'], dia: { t: 'blob', in: 'Sigma+', label: '弱', out: ['p', 'pi0'] }, note: 'hyperon', force: 'weak' },
      { br: 0.4831, out: ['n', 'pi+'], dia: { t: 'blob', in: 'Sigma+', label: '弱', out: ['n', 'pi+'] }, note: 'hyperon', force: 'weak' },
    ] });
  P({ id: 'Sigma-', anti: 'Sigma+~', sym: 'Σ⁻', asym: 'Σ̄⁺', name: 'シグマ粒子', aname: '反シグマ粒子', kind: 'baryon', m: 1.197449, q: -1, spin: '1/2', B: 1, tau: 1.479e-10, qc: 'd d s', aqc: 'd̄ d̄ s̄',
    decays: [{ br: 1, out: ['n', 'pi-'], dia: { t: 'blob', in: 'Sigma-', label: '弱', out: ['n', 'pi-'] }, note: 'hyperon', force: 'weak' }] });
  const dSpec = (inp, out2, outH, sp) => ({ t: 'spec', in: inp, Q: 'c', q: 's', sp: [sp], v: 'W+', out2, outH });
  P({ id: 'D0', anti: 'D0~', sym: 'D⁰', asym: 'D̄⁰', name: 'D 中間子', aname: 'D 中間子', kind: 'meson', m: 1.86484, q: 0, spin: '0', tau: 4.101e-13, qc: 'c ū', aqc: 'c̄ u',
    decays: [
      { br: 0.0395, out: ['K-', 'pi+'], dia: dSpec('D0', ['pi+'], 'K-', 'u~'), note: 'd_had', force: 'weak' },
      { br: 0.144, out: ['K-', 'pi+', 'pi0'], dia: dSpec('D0', ['pi+', 'pi0'], 'K-', 'u~'), note: 'd_had', force: 'weak' },
      { br: 0.0823, out: ['K-', 'pi+', 'pi+', 'pi-'], dia: dSpec('D0', ['pi+', 'pi+', 'pi-'], 'K-', 'u~'), note: 'd_had', force: 'weak' },
      { br: 0.0353, out: ['K-', 'e+', 'nu_e'], dia: dSpec('D0', ['e+', 'nu_e'], 'K-', 'u~'), note: 'd_semi', force: 'weak' },
      { br: 0.0341, out: ['K-', 'mu+', 'nu_mu'], dia: dSpec('D0', ['mu+', 'nu_mu'], 'K-', 'u~'), note: 'd_semi', force: 'weak' },
    ] });
  P({ id: 'D+', anti: 'D-', sym: 'D⁺', asym: 'D⁻', name: 'D 中間子', aname: 'D 中間子', kind: 'meson', m: 1.86966, q: 1, spin: '0', tau: 1.040e-12, qc: 'c d̄', aqc: 'c̄ d',
    decays: [
      { br: 0.0938, out: ['K-', 'pi+', 'pi+'], dia: { t: 'blob', in: 'D+', label: '弱', out: ['K-', 'pi+', 'pi+'] }, note: 'd_had', force: 'weak' },
      { br: 0.0146, out: ['K0S', 'pi+'], dia: dSpec('D+', ['pi+'], 'K0S', 'd~'), note: 'd_had', force: 'weak' },
      { br: 0.0146, out: ['K0L', 'pi+'], dia: dSpec('D+', ['pi+'], 'K0L', 'd~'), note: 'd_had', force: 'weak' },
      { br: 0.0436, out: ['K0S', 'e+', 'nu_e'], dia: dSpec('D+', ['e+', 'nu_e'], 'K0S', 'd~'), note: 'd_semi', force: 'weak' },
      { br: 0.0436, out: ['K0L', 'e+', 'nu_e'], dia: dSpec('D+', ['e+', 'nu_e'], 'K0L', 'd~'), note: 'd_semi', force: 'weak' },
      { br: 0.0438, out: ['K0S', 'mu+', 'nu_mu'], dia: dSpec('D+', ['mu+', 'nu_mu'], 'K0S', 'd~'), note: 'd_semi', force: 'weak' },
      { br: 0.0438, out: ['K0L', 'mu+', 'nu_mu'], dia: dSpec('D+', ['mu+', 'nu_mu'], 'K0L', 'd~'), note: 'd_semi', force: 'weak' },
    ] });
  const bSpec = (inp, out2, outH, sp) => ({ t: 'spec', in: inp, Q: 'b', q: 'c', sp: [sp], v: 'W-', out2, outH });
  const bModes = (inp, D, sp) => [
    { br: 0.105, out: [D, 'e-', 'nu_e~'], dia: bSpec(inp, ['e-', 'nu_e~'], D, sp), note: 'b_semi', force: 'weak' },
    { br: 0.105, out: [D, 'mu-', 'nu_mu~'], dia: bSpec(inp, ['mu-', 'nu_mu~'], D, sp), note: 'b_semi', force: 'weak' },
    { br: 0.025, out: [D, 'tau-', 'nu_tau~'], dia: bSpec(inp, ['tau-', 'nu_tau~'], D, sp), note: 'b_semi', force: 'weak' },
    { br: 0.25, out: [D, 'pi-'], dia: bSpec(inp, ['pi-'], D, sp), note: 'b_had', force: 'weak' },
    { br: 0.25, out: [D, 'pi-', 'pi0'], dia: bSpec(inp, ['pi-', 'pi0'], D, sp), note: 'b_had', force: 'weak' },
    { br: 0.265, out: [D, 'pi-', 'pi+', 'pi-'], dia: bSpec(inp, ['pi-', 'pi+', 'pi-'], D, sp), note: 'b_had', force: 'weak' },
  ];
  P({ id: 'B-', anti: 'B+', sym: 'B⁻', asym: 'B⁺', name: 'B 中間子', aname: 'B 中間子', kind: 'meson', m: 5.27934, q: -1, spin: '0', tau: 1.638e-12, qc: 'b ū', aqc: 'b̄ u',
    decays: bModes('B-', 'D0', 'u~') });
  P({ id: 'B0~', anti: 'B0', sym: 'B̄⁰', asym: 'B⁰', name: 'B 中間子', aname: 'B 中間子', kind: 'meson', m: 5.27965, q: 0, spin: '0', tau: 1.519e-12, qc: 'b d̄', aqc: 'b̄ d',
    decays: bModes('B0~', 'D+', 'd~') });

  // ---------- build antiparticles ----------
  const CONJ = {};
  for (const d of BASE) { CONJ[d.id] = d.anti; CONJ[d.anti] = d.id; }
  const conj = (id) => (id in CONJ ? CONJ[id] : id);
  SM.conj = conj;

  function conjSpec(x) {
    if (typeof x === 'string') return conj(x);
    if (Array.isArray(x)) return x.map(conjSpec);
    if (x && typeof x === 'object') {
      const o = {};
      for (const k in x) o[k] = (k === 't' || k === 'label' || k === 'loop') ? x[k] : conjSpec(x[k]);
      return o;
    }
    return x;
  }

  // vertices of each force in the lowest-order diagram: e electromagnetic, w weak, s strong (Yukawa: none)
  const VX = { pi0_dalitz: { e: 3 }, eta_ppa: { e: 1 }, h_za: { e: 1, w: 1 }, h_gg: { s: 2 } };
  function vertices(d, m) {
    if (VX[m.note]) return VX[m.note];
    if (m.force === 'weak') return { w: m.dia.t === 'vtx' && d.kind !== 'higgs' ? 1 : 2 };   // W, Z, t -> one vertex; W exchange -> two
    if (m.force === 'em') return { e: 2 };
    if (m.force === 'strong') return { s: 1 };
    return {};
  }

  const DEF = {};
  for (const d of BASE) {
    const L = d.L || [0, 0, 0];
    const base = Object.assign({ B: 0, L, tau: Infinity }, d);
    if (d.width && !d.tau) base.tau = SM.HBAR / d.width;
    if (base.decays) {
      const tot = base.decays.reduce((s, m) => s + m.br, 0);
      base.decays = base.decays.map((m) => Object.assign({}, m, { br: m.br / tot, vx: vertices(d, m) }));
    }
    DEF[d.id] = base;
    if (d.anti !== d.id) {
      DEF[d.anti] = Object.assign({}, base, {
        id: d.anti, anti: d.id, sym: d.asym, asym: d.sym, name: d.aname || ('反' + d.name), aname: d.name,
        q: -base.q, B: -base.B, L: L.map((v) => -v), qc: d.aqc || d.qc, aqc: d.qc, isAnti: true,
        decays: base.decays && base.decays.map((m) => Object.assign({}, m, { out: m.out.map(conj), dia: conjSpec(m.dia) })),
      });
    }
  }
  SM.DEF = DEF;

  // flavour of a quark id ('u', 'b~' ...) and whether it is an antiquark
  SM.flavor = (id) => id.replace('~', '');
  SM.isAntiQuark = (id) => id.endsWith('~');
  SM.isColored = (id) => DEF[id] && (DEF[id].kind === 'quark' || DEF[id].kind === 'gluon');

  // meson made of quark flavour qf and antiquark flavour af (QCD simplification: no vector mesons; strings make no baryons)
  SM.meson = function (qf, af) {
    const key = qf + af;
    const k0 = () => (Math.random() < 0.5 ? 'K0S' : 'K0L');
    switch (key) {
      case 'uu': case 'dd': return Math.random() < 0.12 ? 'eta' : 'pi0';
      case 'ss': return 'eta';
      case 'ud': return 'pi+';
      case 'du': return 'pi-';
      case 'us': return 'K+';
      case 'su': return 'K-';
      case 'ds': case 'sd': return k0();
      case 'cu': return 'D0';
      case 'uc': return 'D0~';
      case 'cd': case 'cs': return 'D+';
      case 'dc': case 'sc': return 'D-';
      case 'bu': case 'bc': return 'B-';
      case 'ub': case 'cb': return 'B+';
      case 'bd': case 'bs': return 'B0~';
      case 'db': case 'sb': return 'B0';
      default: return 'pi0';
    }
  };

  // explanation texts; {X} parent, {0},{1}.. products, {v} internal boson, {a},{b} incoming
  SM.NOTES = {
    mu: '{X} が {v} を出して {2} になり、{v} は {0} と {1} になります。この {v} は質量の足りない仮想粒子です。',
    tau_lep: '{X} が {v} を出して ν_τ になり、{v} はレプトンの組になります。μ の崩壊と同じ形です。',
    tau_had: '{v} がクォークの組になり、中間子として出てきます。ハドロンに崩壊できるレプトンは τ だけです。',
    tau_rho: '{X} で最も多い崩壊です。{v} が ρ 中間子を経て π と π⁰ になります。',
    tau_k: '{v} が s を含む組になると K が出ます。世代をまたぐ変化はカビボ抑制で少なくなります。',
    w_lep: 'W は荷電レプトンと同じ世代のニュートリノの組になります。どの世代も約 11% です。',
    w_had: 'クォークの組は色が 3 つある分だけ多く、全体の約 2/3 です。クォークはすぐにジェットになります。',
    w_cab: '世代をまたぐクォークの組への崩壊です。同じ世代の組の約 1/20 です。',
    z_ll: 'Z は同じ種類の粒子と反粒子の組になります。荷電レプトンの組は各 3.4% です。',
    z_nn: 'Z の約 20% はニュートリノの組です。この割合から、軽いニュートリノは 3 種類と分かりました。',
    z_qq: 'Z の約 70% はクォークの組になり、2 本のジェットになります。',
    z_bb: 'Z → b b̄ は 15% です。B 中間子は数 mm 飛んでから崩壊し、ずれた崩壊点で見分けられます。',
    h_bb: 'ヒッグス粒子の結合は質量に比例します。最も多いのは b クォークの組で、約 58% です。',
    h_ff: '軽い粒子の組ほど少なくなります。τ の組は 6.3%、c の組は 2.9% です。',
    h_mumu: 'H → μμ は 0.02% で、H → ττ の約 1/300 です。',
    h_ww: '片方の W は質量の足りない仮想粒子 W* です。2 番目に多い崩壊で、約 21% です。',
    h_zz: '片方の Z は仮想粒子です。4 つのレプトンになる崩壊は、ヒッグス粒子の発見に使われました。',
    h_gg: 'トップクォークのループを通して、2 つのグルーオンになります。',
    h_aa: 'W とトップクォークのループを通して、2 つの光子になります。0.2% と少数ですが、発見に使われました。',
    h_za: 'ループを通した崩壊です。0.15% です。',
    t: 'トップクォークの寿命は約 5×10⁻²⁵ s です。ハドロンになる前に b と W⁺ に崩壊します。',
    pi_mu: '{X} の 2 つのクォークが対消滅して {v} になり、{0} と {1} になります。',
    pi_e: 'e への崩壊は μ への崩壊の約 1 万分の 1 です。ヘリシティ抑制と呼ばれます。',
    pi0: 'クォークのループを通して 2 つの光子になります。π⁺ より 10⁸ 倍以上速い崩壊です。',
    pi0_dalitz: '片方の光子が仮想光子 γ* になり、電子と陽電子の組になります。約 1.2% です。',
    k_lep: '{X} の 2 つのクォークが対消滅して {v} になり、{0} と {1} になります。',
    k_had: '弱い相互作用で s が u に変わり、π になります。',
    k_semi: '重いほうのクォークが {v} を出して軽いクォークになり、{v} はレプトンの組になります。',
    k0s: 'K⁰_S は 2 つの π に崩壊します。寿命は 9×10⁻¹¹ s です。',
    k0l_semi: 'K⁰_L は CP 対称性で 2π への崩壊が抑えられ、寿命は K⁰_S の約 500 倍です。',
    k0l_3pi: 'K⁰_L は 3 つの π にも崩壊します。',
    eta_aa: 'クォークのループを通して 2 つの光子になります。約 39% です。',
    eta_3pi: 'u と d の質量差で起こる、強い相互作用の崩壊です。',
    eta_ppa: '光子を出す電磁相互作用の崩壊です。',
    n: 'd クォークが W⁻ を出して u に変わり、中性子が陽子になります。β 崩壊です。',
    d_had: 'c クォークが W⁺ を出して s に変わります。K を含む崩壊が多くなります。',
    d_semi: 'c → s で出た W⁺ がレプトンの組になります。',
    b_semi: 'b クォークが W⁻ を出して c に変わります。B は数 mm 飛んでから崩壊し、b タグに使われます。',
    b_had: 'b → c で出た W⁻ がクォークの組になり、π などになります。',
    delta: '強い相互作用ですぐに崩壊します。寿命は約 6×10⁻²⁴ s です。',
    hyperon: 's クォークが弱い相互作用で u に変わり、崩壊します。',
    baryon: '3 つのクォークが色のひもでつながり、{0} になります。足りないエネルギーはひもから出ます。',
    hadronize: '{a} と {b} の間の色のひもが切れ、新しいクォークの組ができます。これを繰り返して中間子のジェットになります。',
    had_alone: '{a} は単独では取り出せません。ひもが切れてできたクォークと組になり、ジェットになります。',
    ll_nn: 'Z を通してニュートリノの組になります。検出器には何も残りません。',
    ll_qqg: '片方のクォークがグルーオンを出し、ジェットが 3 本になります。1979 年のグルーオン発見の反応です。',
    aa_qq: '2 つの光子からクォークの組ができ、ジェットになります。',
    ll_ff: '{a} と {b} が対消滅して γ* か Z になり、新しい粒子と反粒子の組を作ります。',
    ll_qq: '{a} と {b} が対消滅して γ* か Z になり、クォークの組を作ります。',
    ll_Z: '衝突エネルギーが 91 GeV に近いと Z が共鳴で作られ、反応が数百倍に増えます。',
    ll_aa: '{a} と {b} が対消滅して 2 つの光子になります。',
    ll_bhabha: '{a} と {b} が光子を交換して大きく散乱します。バーバー散乱です。',
    ll_ww: '{a} と {b} がニュートリノを交換して W⁺ と W⁻ になります。',
    ll_zz: '{a} と {b} が電子を交換して Z の組になります。',
    ll_zh: '{a} と {b} が仮想的な Z を経て、Z とヒッグス粒子になります。',
    ll_tt: '{a} と {b} が対消滅して t と t̄ になります。どちらも b と W に崩壊します。',
    aa_ll: '2 つの光子から粒子と反粒子の組ができます。ブライト・ホイーラー過程です。',
    compton: '電荷を持つ粒子が光子を散乱します。コンプトン散乱です。',
  };

  SM.FORCE = { weak: '弱い相互作用', em: '電磁相互作用', strong: '強い相互作用', yukawa: 'ヒッグス（湯川）結合' };
})(window.SM = window.SM || {});
