import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase";
import { triggerBackgroundPush } from "./pushNotifications";

/**
 * إرسال إشعار ذكي مع رابط مباشر (Deep Link) لفتح مكان الإشعار عند الضغط عليه:
 * - targetTeamId = "all" -> يصل لجميع أعضاء التطبيق
 * - targetTeamId = "super_admin" -> يصل للأدمن العام فقط
 * - targetTeamId = "<teamId>" -> يصل لأعضاء وقادة هذا الفريق فقط
 * - targetUserId = "<uid>" -> إشعار خاص لشخص معين فقط (مثل قبول أو رفض اعتذاره)
 */
export async function sendAppNotification({
  title,
  body,
  targetTeamId = "all",
  targetTeamName = "كل الفرق",
  targetUserId = null,
  targetRole = null,
  type = "general",
  createdBy = "النظام",
  link = "/",
}) {
  try {
    await addDoc(collection(db, "notifications"), {
      title,
      body,
      targetTeamId: targetUserId ? "user" : (targetTeamId || "all"),
      targetTeamName: targetUserId ? "إشعار خاص" : (targetTeamId && targetTeamId !== "all" ? targetTeamName : "كل الفرق"),
      targetUserId: targetUserId || null,
      targetRole: targetRole || null,
      type,
      createdBy,
      link: link || "/",
      readBy: [],
      createdAt: serverTimestamp(),
    });

    // إرسال إشعار Push خارج التطبيق (عبر OneSignal + Vercel Serverless المجاني إن تم إعداده)
    triggerBackgroundPush({
      title,
      body,
      targetTeamId: targetUserId ? "user" : (targetTeamId || "all"),
      targetUserId,
      link: link || "/",
    });
  } catch (err) {
    console.error("Failed to create notification:", err);
  }
}
