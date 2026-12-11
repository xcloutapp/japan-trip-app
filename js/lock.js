// The trip details are stored locked (encrypted) so the public website shows nothing private.
// The family code unlocks them on the phone. The code is remembered on that phone only.
import { kvGet, kvSet } from './store.js';

const KEY = 'familyCode';

export const normalise = (c) => String(c || '').trim().toLowerCase().replace(/\s+/g, '');

export function savedCode() {
  try { return localStorage.getItem(KEY); } catch { return null; }
}
export function forgetCode() {
  try { localStorage.removeItem(KEY); } catch { /* private mode */ }
  kvSet('tripKey', null);
}

const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// Opens a locked ticket picture (made by tools/encrypt-file.mjs) and returns a link the page can show.
let fileKey = null;
export async function openFile(trip, src) {
  if (!fileKey) fileKey = await crypto.subtle.importKey('raw', fromB64(trip.fileKey), 'AES-GCM', false, ['decrypt']);
  const buf = new Uint8Array(await (await fetch(src)).arrayBuffer());
  const tlen = buf[0];
  const type = new TextDecoder().decode(buf.slice(1, 1 + tlen));
  const iv = buf.slice(1 + tlen, 13 + tlen);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, fileKey, buf.slice(13 + tlen));
  return URL.createObjectURL(new Blob([plain], { type }));
}

// Locks and opens pictures shared in Messages, with the same family file key, so the online
// database only ever holds scrambled bytes. Locked form: base64 of (12-byte iv + AES-GCM data).
let sealKey = null;
const toB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
async function sk(trip) {
  if (!sealKey) sealKey = await crypto.subtle.importKey('raw', fromB64(trip.fileKey), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return sealKey;
}
export async function sealBlob(trip, blob) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await sk(trip), await blob.arrayBuffer()));
  const all = new Uint8Array(12 + c.length);
  all.set(iv); all.set(c, 12);
  return toB64(all);
}
export async function openSealed(trip, b64, type = 'image/jpeg') {
  const all = fromB64(b64);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, await sk(trip), all.slice(12));
  return new Blob([plain], { type });
}

export async function unlock(rawCode, remember) {
  const code = normalise(rawCode);
  let box;
  try {
    const res = await fetch('data/trip.enc.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('http');
    box = await res.json();
  } catch {
    throw new Error('offline');
  }
  // Turning the code into a key is slow on purpose (to stop guessing), so this phone keeps the
  // finished key (it can't be read back out) and reuses it until the trip data or the code changes.
  const tag = `${box.salt}|${box.iter}|${code}`;
  const kept = await kvGet('tripKey');
  let plain = null;
  if (kept && kept.tag === tag && kept.key) {
    try { plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(box.iv) }, kept.key, fromB64(box.data)); } catch { plain = null; }
  }
  if (!plain) {
    const enc = new TextEncoder();
    const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: fromB64(box.salt), iterations: box.iter, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']
    );
    try {
      plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(box.iv) }, key, fromB64(box.data));
    } catch {
      throw new Error('wrong code');
    }
    kvSet('tripKey', { tag, key });
  }
  if (remember) {
    try { localStorage.setItem(KEY, code); } catch { /* private mode */ }
  }
  return JSON.parse(new TextDecoder().decode(plain));
}
