// Funciones estadísticas puras, compartidas por todos los gráficos.

export function regresion(pts) {
  const n = pts.length;
  if (n < 2) return null;
  let sx = 0, sy = 0, sxy = 0, sx2 = 0;
  for (const p of pts) { sx += p.x; sy += p.y; sxy += p.x * p.y; sx2 += p.x * p.x; }
  const den = n * sx2 - sx * sx;
  if (!den) return null;
  const m = (n * sxy - sx * sy) / den, b = (sy - m * sx) / n, media = sy / n;
  let tot = 0, res = 0;
  for (const p of pts) { tot += (p.y - media) ** 2; res += (p.y - m * p.x - b) ** 2; }
  const r2 = tot ? 1 - res / tot : 1;
  return { m, b, r2, r2adj: n > 2 ? 1 - (1 - r2) * (n - 1) / (n - 2) : r2 };
}

export function mediana(vals) {
  if (!vals.length) return null;
  const s = [...vals].sort((a, b) => a - b), k = s.length >> 1;
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
}

/** pares [[valor, peso]]: el valor donde se junta la mitad del peso total. */
export function medianaPonderada(pares) {
  const s = pares.filter(([, w]) => w > 0).sort((a, b) => a[0] - b[0]), mitad = s.reduce((t, [, w]) => t + w, 0) / 2;
  let acum = 0;
  return s.find(([, w]) => (acum += w) >= mitad)?.[0] ?? null;
}

export function mediaSigma(vals) {
  const mu = vals.reduce((a, b) => a + b, 0) / vals.length;
  return { mu, sigma: Math.sqrt(vals.reduce((s, v) => s + (v - mu) ** 2, 0) / vals.length) };
}

/** Interpola en una curva ordenada [{x,y}]. de='x' → devuelve y; de='y' → devuelve x. Fuera de rango: el extremo. */
export function interpolar(curva, valor, de = 'x') {
  if (!curva.length) return null;
  const a = de === 'y' ? 'x' : 'y', fin = curva[curva.length - 1];
  if (valor <= curva[0][de]) return curva[0][a];
  if (valor >= fin[de]) return fin[a];
  const i = curva.findIndex((p, k) => k < curva.length - 1 && p[de] <= valor && valor <= curva[k + 1][de]);
  const p = curva[i], q = curva[i + 1];
  return p[a] + (q[de] === p[de] ? 0 : (valor - p[de]) / (q[de] - p[de])) * (q[a] - p[a]);
}

export const valorEnPercentil = (ordenados, pct) =>
  ordenados[Math.min(Math.round(pct / 100 * (ordenados.length - 1)), ordenados.length - 1)];

// Acumulada normal estándar (Abramowitz-Stegun 7.1.26)
function normCdf(z) {
  const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return 0.5 * (1 + (z < 0 ? -erf : erf));
}

/** Curva percentil → valor suavizada (kernel gaussiano), sin salirse del rango real de los datos. */
export function curvaPercentiles(ordenados) {
  const n = ordenados.length, { sigma } = mediaSigma(ordenados);
  const h = Math.max(1.06 * sigma * n ** -0.2, 1e-6);
  const min = ordenados[0], max = ordenados[n - 1];
  const cdf = x => ordenados.reduce((s, xi) => s + normCdf((x - xi) / h), 0) / n;
  const c0 = cdf(min), span = cdf(max) - c0 || 1;
  const acum = [{ x: 0, y: 0 }];
  if (min > 0) acum.push({ x: min, y: 0 });
  for (let i = 0; i <= 200; i++) {
    const x = min + i * (max - min) / 200;
    acum.push({ x, y: Math.min(100, Math.max(0, (cdf(x) - c0) / span * 100)) });
  }
  return Array.from({ length: 101 }, (_, pct) => ({ x: pct, y: interpolar(acum, pct, 'y') }));
}

export function logNormal(ordenados, n = 300) {
  const pos = ordenados.filter(v => v > 0);
  if (pos.length < 2) return [];
  const logs = pos.map(Math.log), mu = logs.reduce((a, b) => a + b, 0) / logs.length;
  const sig = Math.sqrt(logs.reduce((a, v) => a + (v - mu) ** 2, 0) / (logs.length - 1));
  if (!sig) return [];
  const x0 = pos[0] * 0.5, paso = (pos[pos.length - 1] * 1.15 - x0) / n;
  return Array.from({ length: n + 1 }, (_, i) => {
    const x = x0 + i * paso;
    return { x, y: Math.exp(-0.5 * ((Math.log(x) - mu) / sig) ** 2) / (x * sig * Math.sqrt(2 * Math.PI)) };
  });
}

const gauss = u => Math.exp(-0.5 * u * u) / Math.sqrt(2 * Math.PI);

/** Densidad por kernel, en las mismas unidades que un histograma en % con bins de ancho `bw`. */
export function kde(ordenados, bw, n = 120) {
  const { sigma } = mediaSigma(ordenados), N = ordenados.length;
  const h = Math.max(1.06 * sigma * N ** -0.2, bw * 0.1);
  const x0 = Math.max(0, ordenados[0] - 2 * sigma), paso = (ordenados[N - 1] + 2 * sigma - x0) / n;
  return Array.from({ length: n }, (_, i) => {
    const x = x0 + (i + 0.5) * paso;
    return { x, y: ordenados.reduce((s, xi) => s + gauss((x - xi) / h), 0) / (N * h) * bw * 100 };
  });
}

export const curvaNormal = ({ mu, sigma }, bw, x0, x1, n = 120) => Array.from({ length: n }, (_, i) => {
  const x = x0 + (i + 0.5) * (x1 - x0) / n;
  return { x, y: gauss((x - mu) / sigma) / sigma * bw * 100 };
});

// Inversa de la acumulada normal (Acklam)
function probit(p) {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572, 1];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416, 1];
  const pol = (k, x) => k.reduce((s, v) => s * x + v, 0);
  if (p > 0.02425 && p < 0.97575) { const q = p - 0.5, r = q * q; return pol(a, r) * q / pol(b, r); }
  const q = Math.sqrt(-2 * Math.log(Math.min(p, 1 - p))), v = pol(c, q) / pol(d, q);
  return p < 0.5 ? v : -v;
}

/** Ajuste normal sobre la curva de percentiles; el R² compara entre P5 y P95. */
export function ajusteNormal(ordenados, curva) {
  const { mu, sigma } = mediaSigma(ordenados);
  if (ordenados.length < 3 || !sigma) return null;
  const teorica = p => mu + sigma * probit(p / 100);
  const tramo = curva.slice(5, 96), media = tramo.reduce((s, p) => s + p.y, 0) / tramo.length;
  let res = 0, tot = 0;
  for (const p of tramo) { res += (p.y - teorica(p.x)) ** 2; tot += (p.y - media) ** 2; }
  return {
    mu, sigma, r2: tot ? Math.max(0, 1 - res / tot) : 1,
    curva: Array.from({ length: 99 }, (_, i) => ({ x: i + 1, y: teorica(i + 1) })),
  };
}

/** pares [[valor, peso]]. Los valores fuera de [min,max] van al bin del extremo. */
export function histograma(pares, nBins, min, max) {
  const bw = (max - min) / nBins || 1, conteo = new Array(nBins).fill(0);
  for (const [v, w] of pares) conteo[Math.min(Math.max(Math.floor((v - min) / bw), 0), nBins - 1)] += w;
  return { bw, bins: conteo.map((n, i) => ({ x: min + (i + 0.5) * bw, n })) };
}
