/**
 * إشعارات خارج التطبيق (Web / PWA + OneSignal اختياري مجاني 100%)
 * - بدون أي إعدادات إضافية: تُظهر إشعارات خارجية حقيقية على الموبايل/الكمبيوتر بأيقونة وصوت واهتزاز.
 * - مع مفاتيح OneSignal المجانية في Vercel: توصل الإشعارات حتى لو التطبيق مقفول والموبايل مقفول!
 */

const ONESIGNAL_APP_ID = import.meta.env.VITE_ONESIGNAL_APP_ID || "";
let oneSignalInitialized = false;

export function getNotificationPermission() {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission; // "default" | "granted" | "denied"
}

export function isOneSignalConfigured() {
  return !!ONESIGNAL_APP_ID;
}

export async function initOneSignalIfConfigured({ userId, teamId, isSuperAdmin } = {}) {
  if (!ONESIGNAL_APP_ID || typeof window === "undefined") return;
  try {
    if (!oneSignalInitialized) {
      oneSignalInitialized = true;
      window.OneSignalDeferred = window.OneSignalDeferred || [];
      window.OneSignalDeferred.push(async function (OneSignal) {
        try {
          await OneSignal.init({
            appId: ONESIGNAL_APP_ID,
            allowLocalhostAsSecureOrigin: true,
            // عزل Service Worker الخاص بـ OneSignal حتى لا يتعارض مع /sw.js الخاص بالتطبيق
            serviceWorkerPath: "push/onesignal/OneSignalSDKWorker.js",
            serviceWorkerParam: { scope: "/push/onesignal/" },
          });
          if (userId) {
            await OneSignal.login(String(userId)).catch(() => {});
            await OneSignal.User.addTags({
              userId: String(userId),
              teamId: String(teamId || "none"),
              isSuperAdmin: isSuperAdmin ? "1" : "0",
            }).catch(() => {});
          }
          // لو العضو سمح بالإشعارات قبل كده، نؤكد اشتراكه في OneSignal تلقائياً
          if (getNotificationPermission() === "granted") {
            await OneSignal.User.PushSubscription.optIn().catch(() => {});
          }
        } catch (err) {
          console.warn("OneSignal.init error:", err);
        }
      });

      await new Promise((resolve, reject) => {
        if (document.querySelector('script[data-onesignal-sdk="1"]')) return resolve();
        const s = document.createElement("script");
        s.src = "https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js";
        s.defer = true;
        s.dataset.onesignalSdk = "1";
        s.onload = resolve;
        s.onerror = reject;
        document.head.appendChild(s);
      });
    } else if (window.OneSignalDeferred) {
      window.OneSignalDeferred.push(async function (OneSignal) {
        if (userId) {
          await OneSignal.login(String(userId)).catch(() => {});
          await OneSignal.User.addTags({
            userId: String(userId),
            teamId: String(teamId || "none"),
            isSuperAdmin: isSuperAdmin ? "1" : "0",
          }).catch(() => {});
        }
        if (getNotificationPermission() === "granted") {
          await OneSignal.User.PushSubscription.optIn().catch(() => {});
        }
      });
    }
  } catch (err) {
    console.warn("OneSignal init skipped:", err);
  }
}

export async function requestPhoneNotificationPermission(userMeta = {}) {
  if (getNotificationPermission() === "unsupported") {
    return "unsupported";
  }

  let perm = getNotificationPermission();
  if (ONESIGNAL_APP_ID) {
    await initOneSignalIfConfigured(userMeta);
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 5000);
      window.OneSignalDeferred = window.OneSignalDeferred || [];
      window.OneSignalDeferred.push(async function (OneSignal) {
        try {
          await OneSignal.Notifications.requestPermission();
          await OneSignal.User.PushSubscription.optIn().catch(() => {});
        } catch {
          // نرجع لـ Notification API العادية بالأسفل
        } finally {
          clearTimeout(timer);
          resolve();
        }
      });
    });
    perm = getNotificationPermission();
  }

  if (perm === "default") {
    perm = await Notification.requestPermission();
  }

  if (perm === "granted") {
    await showLocalOsNotification({
      title: "تم تفعيل إشعارات خدمة الرياضة بمصر 🔔",
      body: "ستصلك إشعارات التأملات واللقاءات والأحداث والمنشن والتقارير فوراً حتى لو التطبيق مغلق.",
      link: "/",
      tag: "rabita-welcome",
    });
  }
  return perm;
}

export async function showLocalOsNotification({ title, body, link = "/", tag = "rabita-notif" }) {
  if (getNotificationPermission() !== "granted") return;
  try {
    const opts = {
      body: body || "",
      icon: "/logo.png",
      badge: "/logo.png",
      dir: "rtl",
      lang: "ar",
      vibrate: [200, 100, 200],
      tag,
      renotify: true,
      data: { url: link || "/" },
    };
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && reg.showNotification) {
        await reg.showNotification(title || "خدمة الرياضة بمصر", opts);
        return;
      }
    }
    const n = new Notification(title || "خدمة الرياضة بمصر", opts);
    n.onclick = () => {
      window.focus();
      if (link) window.location.href = link;
    };
  } catch (err) {
    console.warn("Local notification failed:", err);
  }
}

export async function getPushDiagnostics() {
  const result = {
    permission: getNotificationPermission(),
    hasClientAppId: Boolean(ONESIGNAL_APP_ID),
    serverConfigured: null,
    oneSignalSubscribed: false,
    subscriptionId: null,
  };
  try {
    const r = await fetch("/api/send-push");
    if (r.ok) {
      const data = await r.json();
      result.serverConfigured = Boolean(data.configured);
      result.serverHasAppId = Boolean(data.hasAppId);
      result.serverHasApiKey = Boolean(data.hasApiKey);
    }
  } catch {
    result.serverConfigured = null;
  }
  if (ONESIGNAL_APP_ID && typeof window !== "undefined" && window.OneSignalDeferred) {
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 2500);
      window.OneSignalDeferred.push(function (OneSignal) {
        try {
          result.oneSignalSubscribed = Boolean(OneSignal?.User?.PushSubscription?.optedIn);
          result.subscriptionId = OneSignal?.User?.PushSubscription?.id || null;
        } catch {}
        clearTimeout(timer);
        resolve();
      });
    });
  }
  return result;
}

/**
 * استدعاء دالة السيرفر المجانية على Vercel لإرسال إشعار Push حقيقي للجميع (أو لفريق/شخص محدد)
 * حتى لو التطبيق مغلق تماماً. لو OneSignal غير مُعدّ بعد تتجاهل الطلب بهدوء بدون أخطاء.
 */
export async function triggerBackgroundPush({ title, body, targetTeamId = "all", targetUserId = null, link = "/" }) {
  try {
    if (typeof window === "undefined") return null;
    const res = await fetch("/api/send-push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        body,
        targetTeamId,
        targetUserId,
        link,
        origin: window.location.origin,
      }),
    });
    return await res.json().catch(() => null);
  } catch {
    return null;
  }
}
