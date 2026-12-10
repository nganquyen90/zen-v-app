/**
 * Optional 4-digit PIN for the journal, for children who share a device with siblings.
 * Stored on the device only, as a salted SHA-256 hash per account.
 */
const key = (uid: string) => `zenv_journal_pin_${uid}`;

async function hash(pin: string, salt: string) {
  const data = new TextEncoder().encode(`${salt}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function hasPin(uid: string) {
  return !!localStorage.getItem(key(uid));
}

export async function setPin(uid: string, pin: string) {
  const salt = crypto.getRandomValues(new Uint32Array(2)).join('-');
  localStorage.setItem(key(uid), JSON.stringify({ salt, hash: await hash(pin, salt) }));
}

export async function checkPin(uid: string, pin: string) {
  try {
    const saved = JSON.parse(localStorage.getItem(key(uid)) || 'null');
    return !!saved && saved.hash === (await hash(pin, saved.salt));
  } catch {
    return false;
  }
}

export function removePin(uid: string) {
  localStorage.removeItem(key(uid));
}
