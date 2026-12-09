/* Núcleo de AstroVault: cifrado, generador, fuerza y códigos 2FA.
 *
 * - La clave se deriva de la contraseña maestra con PBKDF2-SHA256 (600 000 iteraciones, sal aleatoria de 16 bytes).
 * - La bóveda se cifra con AES-256-GCM (IV aleatorio de 12 bytes en cada guardado). GCM autentica los datos:
 *   una contraseña equivocada o un archivo manipulado no se descifran.
 * - La CryptoKey no es exportable: ni la clave ni la contraseña maestra se guardan nunca.
 */
import { WORDS_ES, WORDS_EN } from './words.js';

const enc = new TextEncoder();
const dec = new TextDecoder();
export const KDF_ITERATIONS = 600000;
const AAD = enc.encode('astrovault:v1');

export const toB64 = (buf) => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
export const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));

export async function deriveKey(password, salt, iterations = KDF_ITERATIONS) {
  const base = await crypto.subtle.importKey('raw', enc.encode(String(password).normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
/** Crea una clave nueva (sal nueva) para una contraseña maestra. */
export async function newKey(password) {
  const salt = randomBytes(16);
  return { key: await deriveKey(password, salt), kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: KDF_ITERATIONS, salt: toB64(salt) } };
}
export async function seal(obj, key, kdf) {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: AAD }, key, enc.encode(JSON.stringify(obj)));
  return { format: 'astrovault', v: 1, kdf, iv: toB64(iv), ct: toB64(ct), saved: new Date().toISOString() };
}
/** Descifra un blob. Si la contraseña no es la buena, lanza «BAD_PASSWORD». */
export async function open(blob, password) {
  if (!blob || blob.format !== 'astrovault' || !blob.kdf?.salt) throw new Error('NOT_A_VAULT');
  const key = await deriveKey(password, fromB64(blob.kdf.salt), blob.kdf.iterations || KDF_ITERATIONS);
  return { key, kdf: blob.kdf, data: await openWithKey(blob, key) };
}
export async function openWithKey(blob, key) {
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(blob.iv), additionalData: AAD }, key, fromB64(blob.ct));
    return JSON.parse(dec.decode(pt));
  } catch { throw new Error('BAD_PASSWORD'); }
}

/* ---------- Aleatorio sin sesgo */
export function randInt(n) {
  const max = Math.floor(0x100000000 / n) * n; const a = new Uint32Array(1);
  do crypto.getRandomValues(a); while (a[0] >= max);
  return a[0] % n;
}
const shuffle = (arr) => { for (let i = arr.length - 1; i > 0; i--) { const j = randInt(i + 1); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };

export const SETS = { lower: 'abcdefghijklmnopqrstuvwxyz', upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', digits: '0123456789', symbols: '!@#$%^&*()-_=+[]{};:,.?/~' };
const AMBIGUOUS = /[Il1O0o|`'"]/g;
/** Contraseña aleatoria: siempre incluye al menos un carácter de cada grupo elegido. */
export function generatePassword({ length = 20, lower = true, upper = true, digits = true, symbols = true, avoidAmbiguous = false } = {}) {
  let groups = Object.entries({ lower, upper, digits, symbols }).filter(([, on]) => on).map(([k]) => SETS[k]);
  if (!groups.length) groups = [SETS.lower];
  if (avoidAmbiguous) groups = groups.map((g) => g.replace(AMBIGUOUS, ''));
  const all = groups.join('');
  const out = groups.map((g) => g[randInt(g.length)]);
  while (out.length < length) out.push(all[randInt(all.length)]);
  return { value: shuffle(out.slice(0, Math.max(length, groups.length))).join(''), bits: Math.round(length * Math.log2(all.length)) };
}
/** Frase de contraseña: palabras al azar de una lista. */
export function generatePassphrase({ words = 5, sep = '-', capitalize = true, number = true, lang = 'es' } = {}) {
  const list = lang === 'en' ? WORDS_EN : WORDS_ES;
  const w = Array.from({ length: words }, () => list[randInt(list.length)]).map((x) => (capitalize ? x[0].toUpperCase() + x.slice(1) : x));
  let bits = words * Math.log2(list.length);
  if (number) { const i = randInt(w.length); w[i] += randInt(10); bits += Math.log2(10 * w.length); }
  return { value: w.join(sep), bits: Math.round(bits) };
}

/* ---------- Fuerza (estimación prudente) */
const COMMON = ['123456', '123456789', 'qwerty', 'password', '12345678', '111111', '123123', '1234567890', '1234567', 'qwerty123', '000000', '1q2w3e', 'abc123', 'password1',
  'iloveyou', 'admin', 'contraseña', 'contrasena', 'teamo', 'hola123', 'qwertyuiop', '654321', '666666', '987654321', 'dragon', 'monkey', 'letmein', 'football', 'futbol', 'barcelona',
  'realmadrid', 'princesa', 'superman', 'batman', 'welcome', 'login', 'master', 'sunshine', 'passw0rd', 'secreto', 'mariposa', 'tequiero', 'estrella', 'carlos', 'daniel', 'pokemon', 'starwars'];
export function strength(pw) {
  if (!pw) return { score: 0, bits: 0, label: 'Vacía' };
  const s = String(pw); const low = s.toLowerCase();
  let pool = 0;
  if (/[a-z]/.test(s)) pool += 26; if (/[A-Z]/.test(s)) pool += 26; if (/\d/.test(s)) pool += 10; if (/[^a-zA-Z0-9]/.test(s)) pool += 33;
  let bits = s.length * Math.log2(pool || 1);
  // Penalizaciones: repeticiones, secuencias, teclado, palabras muy usadas, fechas
  const uniq = new Set(s).size; if (uniq < s.length / 2) bits *= 0.6;
  if (/(.)\1{2,}/.test(s)) bits -= 10;
  if (/(0123|1234|2345|3456|4567|5678|6789|abcd|bcde|cdef|qwer|wert|asdf|sdfg|zxcv|yxcv)/i.test(s)) bits -= 15;
  if (/(19|20)\d{2}/.test(s)) bits -= 6;
  const stripped = low.replace(/[^a-zñ]/g, '');
  if (COMMON.some((c) => low === c || stripped === c.replace(/[^a-zñ]/g, '') && stripped.length > 3)) bits = Math.min(bits, 10);
  if (COMMON.some((c) => c.length > 4 && low.includes(c))) bits -= 18;
  // «Palabra + números» (Verano2019, Maria123!) es el patrón más típico y de los primeros que se prueban
  if (/^[a-zñáéíóú]{3,12}[\d\W_]{1,6}$/i.test(s) || /^[\d\W_]{1,6}[a-zñáéíóú]{3,12}$/i.test(s)) bits = Math.min(bits, 30);
  bits = Math.max(0, Math.round(bits));
  const score = bits < 28 ? 0 : bits < 40 ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4;
  return { score, bits, label: ['Muy débil', 'Débil', 'Aceptable', 'Fuerte', 'Muy fuerte'][score] };
}

/* ---------- Códigos de verificación (TOTP, RFC 6238) */
function base32(s) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; const clean = String(s).toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0; let val = 0; const out = [];
  for (const ch of clean) { const i = A.indexOf(ch); if (i < 0) throw new Error('BAD_SECRET'); val = (val << 5) | i; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return new Uint8Array(out);
}
export function parseTotp(input) {
  const s = String(input || '').trim(); if (!s) return null;
  if (/^otpauth:\/\//i.test(s)) {
    const u = new URL(s); const p = u.searchParams;
    return { secret: (p.get('secret') || '').toUpperCase(), digits: +(p.get('digits') || 6), period: +(p.get('period') || 30), algorithm: (p.get('algorithm') || 'SHA1').toUpperCase(), issuer: p.get('issuer') || decodeURIComponent(u.pathname.slice(1)).split(':')[0] };
  }
  return { secret: s.toUpperCase().replace(/\s/g, ''), digits: 6, period: 30, algorithm: 'SHA1' };
}
export async function totp(input, now = Date.now()) {
  const t = parseTotp(input); if (!t?.secret) return null;
  const key = base32(t.secret); if (!key.length) throw new Error('BAD_SECRET');
  const counter = Math.floor(now / 1000 / t.period);
  const msg = new Uint8Array(8); let c = counter; for (let i = 7; i >= 0; i--) { msg[i] = c & 255; c = Math.floor(c / 256); }
  const hash = { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512' }[t.algorithm] || 'SHA-1';
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', k, msg));
  const o = mac[mac.length - 1] & 15;
  const bin = ((mac[o] & 127) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3];
  return { code: String(bin % 10 ** t.digits).padStart(t.digits, '0'), remaining: t.period - (Math.floor(now / 1000) % t.period), period: t.period };
}
