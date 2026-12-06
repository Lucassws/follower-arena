/**
 * Matemática determinística.
 *
 * Math.sin, Math.cos, Math.atan2, Math.exp, Math.log, Math.pow e Math.hypot NÃO têm
 * resultado garantido pela especificação do JavaScript: podem variar na última casa entre
 * Node, Chrome e versões diferentes do V8. Numa simulação com milhares de colisões essa
 * diferença cresce até mudar o campeão.
 *
 * Aqui tudo é feito só com + − × ÷, Math.sqrt, Math.round e Math.floor, que o padrão
 * IEEE 754 garante idênticos em qualquer máquina. Precisão ~1e-12: mais que suficiente.
 */

const PI = Math.PI;
const HALF_PI = PI / 2;
const TAU = PI * 2;
const LN2 = Math.LN2;
const SQRT3 = Math.sqrt(3);
const TAN_PI_12 = 2 - SQRT3; // tan(15°)

/** Reduz para [-π, π]. */
export function wrapAngle(x: number): number {
  return x - TAU * Math.round(x / TAU);
}

/** Seno (série de Taylor após redução para [-π/2, π/2]). */
export function dsin(x: number): number {
  let a = wrapAngle(x);
  if (a > HALF_PI) a = PI - a;
  else if (a < -HALF_PI) a = -PI - a;
  const a2 = a * a;
  // a − a³/3! + a⁵/5! − … até a¹⁷
  let term = a;
  let sum = a;
  for (let k = 1; k <= 8; k++) {
    term = (-term * a2) / ((2 * k) * (2 * k + 1));
    sum += term;
  }
  return sum;
}

export function dcos(x: number): number {
  return dsin(x + HALF_PI);
}

/** Arco-tangente com redução por identidades e série para |x| ≤ tan(15°). */
export function datan(x: number): number {
  if (x !== x) return x;
  const neg = x < 0;
  let v = neg ? -x : x;
  let offset = 0;
  if (v > 1) {
    v = 1 / v;
    offset = HALF_PI;
  }
  let shift = 0;
  if (v > TAN_PI_12) {
    v = (v * SQRT3 - 1) / (v + SQRT3);
    shift = PI / 6;
  }
  const v2 = v * v;
  let term = v;
  let sum = v;
  for (let k = 1; k <= 12; k++) {
    term = -term * v2;
    sum += term / (2 * k + 1);
  }
  let r = sum + shift;
  if (offset) r = offset - r;
  return neg ? -r : r;
}

export function datan2(y: number, x: number): number {
  if (x > 0) return datan(y / x);
  if (x < 0) return y >= 0 ? datan(y / x) + PI : datan(y / x) - PI;
  if (y > 0) return HALF_PI;
  if (y < 0) return -HALF_PI;
  return 0;
}

/** e^x */
export function dexp(x: number): number {
  if (x > 700) return Infinity;
  if (x < -700) return 0;
  const k = Math.round(x / LN2);
  const r = x - k * LN2; // |r| ≤ ln2/2
  let term = 1;
  let sum = 1;
  for (let i = 1; i <= 18; i++) {
    term = (term * r) / i;
    sum += term;
  }
  // multiplica por 2^k com operações exatas
  let scale = 1;
  const step = k > 0 ? 2 : 0.5;
  for (let i = 0; i < Math.abs(k); i++) scale *= step;
  return sum * scale;
}

/** ln(x) para x > 0 */
export function dlog(x: number): number {
  if (!(x > 0)) return x === 0 ? -Infinity : NaN;
  let m = x;
  let e = 0;
  while (m >= 2) {
    m /= 2;
    e++;
  }
  while (m < 1) {
    m *= 2;
    e--;
  }
  // ln(m) = 2·atanh((m−1)/(m+1)), com m ∈ [1, 2)
  const s = (m - 1) / (m + 1);
  const s2 = s * s;
  let term = s;
  let sum = s;
  for (let k = 1; k <= 20; k++) {
    term *= s2;
    sum += term / (2 * k + 1);
  }
  return 2 * sum + e * LN2;
}

/** base^exp para base > 0 */
export function dpow(base: number, exp: number): number {
  if (exp === 0) return 1;
  if (base === 0) return 0;
  return dexp(exp * dlog(base));
}

export function dhypot(x: number, y: number): number {
  return Math.sqrt(x * x + y * y);
}
