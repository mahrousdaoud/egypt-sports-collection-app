/**
 * قفل التطبيق اختيارياً بالبصمة / Face ID باستخدام WebAuthn المدمج في المتصفح
 * - يعمل مجاناً 100% بدون مكتبات خارجية.
 * - أندرويد: البصمة / قفل الجهاز.
 * - آيفون (iOS 16+): Face ID / Touch ID.
 * - اختياري تماماً لكل مستخدم من صفحة (حسابي).
 */

const keyEnabled = (uid) => `rabita_bio_enabled_${uid}`;
const keyCredId = (uid) => `rabita_bio_cred_${uid}`;
const keySessionUnlocked = (uid) => `rabita_bio_unlocked_${uid}`;

function bufferToBase64Url(buf) {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBuffer(b64url) {
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

export async function isBiometricSupported() {
  try {
    if (typeof window === "undefined" || !window.PublicKeyCredential) return false;
    if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== "function") return false;
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export function isBiometricEnabled(uid) {
  if (!uid || typeof localStorage === "undefined") return false;
  try {
    return localStorage.getItem(keyEnabled(uid)) === "1" && !!localStorage.getItem(keyCredId(uid));
  } catch {
    return false;
  }
}

export function isSessionUnlocked(uid) {
  if (!uid || typeof sessionStorage === "undefined") return false;
  try {
    return sessionStorage.getItem(keySessionUnlocked(uid)) === "1";
  } catch {
    return false;
  }
}

export function markSessionUnlocked(uid) {
  if (!uid || typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(keySessionUnlocked(uid), "1");
  } catch {}
}

export function disableBiometricLock(uid) {
  if (!uid) return;
  try {
    localStorage.removeItem(keyEnabled(uid));
    localStorage.removeItem(keyCredId(uid));
    sessionStorage.removeItem(keySessionUnlocked(uid));
  } catch {}
}

export async function enableBiometricLock(uid, userName = "عضو") {
  if (!uid) throw new Error("يجب تسجيل الدخول أولاً");
  const supported = await isBiometricSupported();
  if (!supported) {
    throw new Error("جهازك أو متصفحك الحالي لا يدعم قفل البصمة / Face ID.");
  }

  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const userIdBytes = new TextEncoder().encode(uid.slice(0, 32));

  const credential = await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: "خدمة الرياضة بمصر" },
      user: {
        id: userIdBytes,
        name: userName || uid,
        displayName: userName || "عضو الخدمة",
      },
      pubKeyCredParams: [
        { type: "public-key", alg: -7 },   // ES256
        { type: "public-key", alg: -257 }, // RS256
      ],
      authenticatorSelection: {
        authenticatorAttachment: "platform",
        userVerification: "required",
      },
      timeout: 60000,
    },
  });

  if (!credential?.rawId) throw new Error("لم يتم إكمال تسجيل البصمة.");
  localStorage.setItem(keyCredId(uid), bufferToBase64Url(credential.rawId));
  localStorage.setItem(keyEnabled(uid), "1");
  markSessionUnlocked(uid);
  return true;
}

export async function verifyBiometricLock(uid) {
  const credB64 = localStorage.getItem(keyCredId(uid));
  if (!credB64) throw new Error("لا توجد بصمة مسجلة على هذا الجهاز.");

  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);

  await navigator.credentials.get({
    publicKey: {
      challenge,
      allowCredentials: [
        {
          type: "public-key",
          id: base64UrlToBuffer(credB64),
        },
      ],
      userVerification: "required",
      timeout: 60000,
    },
  });

  markSessionUnlocked(uid);
  return true;
}
