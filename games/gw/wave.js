// Gravitational waves of a circular compact binary, in units G = c = M = 1 (M = total mass).
// Inspiral: leading-order post-Newtonian (quadrupole) orbit, analytic in time.
// Black holes: from the ISCO the GW frequency rises smoothly to the ringdown frequency and the amplitude
// peaks; then the l = m = 2 quasi-normal mode of the final black hole (fits of Berti, Cardoso & Will 2006).
// Final spin and radiated energy from fits to numerical relativity for non-spinning binaries.
// Two neutron stars: the inspiral ends when the stars touch, and the signal dies out within two cycles.
(function (root) {
  'use strict';
  const MSUN_S = 4.925491e-6;     // G Msun / c^3 [s]
  const MSUN_KM = 1.476625;       // G Msun / c^2 [km]
  const MPC_KM = 3.085678e19;
  const TAU0 = 1500;              // the run starts this long before the formal coalescence time
  const NS_MAX = 3, NS_KM = 12;   // bodies below 3 Msun are neutron stars of radius 12 km

  const softplus = (s) => (s > 30 ? s : Math.log1p(Math.exp(s)));
  const logistic = (s) => 1 / (1 + Math.exp(-s));

  function make(m1, m2) {
    const Msun = m1 + m2, eta = m1 * m2 / (Msun * Msun), tc = TAU0;
    const ns = m1 < NS_MAX && m2 < NS_MAX;
    const Th = (t) => eta * (tc - t) / 5;
    const inspPhase = (t) => -(2 / eta) * Math.pow(Th(t), 0.625);
    const inspOmega = (t) => 2 * Math.pow(Math.pow(Th(t), -0.25) / 4, 1.5);
    const inspAmp = (t) => eta * Math.pow(Th(t), -0.25);
    const inspSep = (t) => 4 * Math.pow(Th(t), 0.25);
    const tAtSep = (a) => tc - 5 * Math.pow(a / 4, 4) / eta;

    // end of the inspiral: ISCO (x = 1/6), or contact of two neutron stars if that comes first
    const aEnd = ns ? Math.max(6, 2 * NS_KM / (Msun * MSUN_KM)) : 6;
    const tIsco = tAtSep(aEnd);
    const wi = inspOmega(tIsco), Ai = inspAmp(tIsco), Phii = inspPhase(tIsco);
    let phase, omega, amp, sep, tPeak, af, Mf, erad, wq, tauq;

    if (ns) {
      // the signal stops: constant frequency, decay over about two cycles
      tPeak = tIsco;
      tauq = 2 * (2 * Math.PI / wi);
      erad = eta / (2 * aEnd);                 // binding energy of the orbit at contact
      Mf = 1 - erad; af = 0; wq = wi;
      phase = (t) => (t <= tIsco ? inspPhase(t) : Phii + wi * (t - tIsco));
      omega = (t) => (t <= tIsco ? inspOmega(t) : wi);
      amp = (t) => (t <= tIsco ? inspAmp(t) : Ai * Math.exp(-(t - tIsco) / tauq));
      sep = (t) => (t < tIsco ? inspSep(t) : 0);
    } else {
      af = eta * (2 * Math.sqrt(3) - 3.871 * eta + 4.028 * eta * eta);
      erad = 0.0559745 * eta + 0.580951 * eta ** 2 - 0.960673 * eta ** 3 + 3.35241 * eta ** 4;
      Mf = 1 - erad;
      wq = (1.5251 - 1.1568 * Math.pow(1 - af, 0.1292)) / Mf;    // ringdown angular frequency
      const Q = 0.7 + 1.4187 * Math.pow(1 - af, -0.499);
      tauq = 2 * Q / wq;                                         // ringdown damping time
      const D = 12 * Math.sqrt(0.25 / eta);                      // ISCO to peak amplitude
      const w = D / 4, Ap = 1.4 * Ai;
      tPeak = tIsco + D;
      const L0 = logistic((tIsco - tPeak) / w), sp0 = softplus((tIsco - tPeak) / w);
      phase = (t) => {
        if (t <= tIsco) return inspPhase(t);
        const dt = t - tIsco, S = w * (softplus((t - tPeak) / w) - sp0);
        return Phii + wi * dt + (wq - wi) / (1 - L0) * (S - L0 * dt);
      };
      omega = (t) => (t <= tIsco ? inspOmega(t) : wi + (wq - wi) * (logistic((t - tPeak) / w) - L0) / (1 - L0));
      amp = (t) => {
        if (t <= tIsco) return inspAmp(t);
        if (t <= tPeak) { const u = (t - tIsco) / D; return Ai + (Ap - Ai) * u * u * (3 - 2 * u); }
        return Ap * Math.exp(-(t - tPeak) / tauq);
      };
      sep = (t) => (t >= tPeak ? 0 : t <= tIsco ? inspSep(t) : Math.pow(omega(t) / 2, -2 / 3));
    }

    // time at which the GW frequency is f [Hz] (capped at the end of the inspiral)
    function tAtFreq(f) {
      const om = 2 * Math.PI * f * Msun * MSUN_S;
      if (om >= wi) return tIsco;
      return tc - 5 * Math.pow(4 * Math.pow(om / 2, 2 / 3), -4) / eta;
    }

    return {
      m1, m2, Msun, eta, ns, q1: m1 / Msun, q2: m2 / Msun, tc, tIsco, tPeak, af, Mf, erad, wq, tauq,
      nsR: NS_KM / (Msun * MSUN_KM),          // neutron-star radius in length units
      phase, omega, amp, sep, tAtFreq,
      // polarisations seen with cos(inclination) = ci (1 = face-on), per unit M / R
      hp: (t, ci) => amp(t) * (1 + ci * ci) / 2 * Math.cos(phase(t)),
      hx: (t, ci) => amp(t) * ci * Math.sin(phase(t)),
      sec: Msun * MSUN_S,                    // seconds per time unit
      km: Msun * MSUN_KM,                    // km per length unit
      strain: (dMpc) => Msun * MSUN_KM / (dMpc * MPC_KM),   // physical h per unit amp
    };
  }

  root.GW = { make, NS_MAX };
})(typeof window !== 'undefined' ? window : globalThis);
