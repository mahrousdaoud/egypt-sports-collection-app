import { useEffect, useState } from "react";
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from "firebase/firestore";
import { db, isAdminEmail } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";
import TopBar from "../components/TopBar";
import { sendAppNotification } from "../lib/notifications";
import { formatArabicDate, getTelLink, getWhatsAppLink } from "../lib/constants";

export default function Suggestions({ embedded = false }) {
  const { user, profile } = useAuth();
  const { t, lang } = useSettings();
  const isOwner = !!user && isAdminEmail(user.email);

  const [items, setItems] = useState([]);
  const [studentsMap, setStudentsMap] = useState({});
  const [type, setType] = useState("suggestion");
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [sentOk, setSentOk] = useState(false);

  // الأدمن العام الرئيسي فقط (صاحب التطبيق) يشوف كل الرسائل وأسماء أصحابها — محدش تاني خالص
  useEffect(() => {
    if (!isOwner) return;
    const u1 = onSnapshot(query(collection(db, "suggestions"), orderBy("createdAt", "desc")), (snap) =>
      setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    const u2 = onSnapshot(collection(db, "students"), (snap) => {
      const map = {};
      snap.docs.forEach((d) => { map[d.id] = { id: d.id, ...d.data() }; });
      setStudentsMap(map);
    });
    return () => { u1(); u2(); };
  }, [isOwner]);

  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim() || !user) return;
    setSaving(true);
    try {
      await addDoc(collection(db, "suggestions"), {
        type,
        text: text.trim(),
        anonymous: false,
        authorId: user.uid,
        authorName: profile?.name || user.displayName || "",
        teamName: profile?.teamName || "",
        status: "new",
        createdAt: serverTimestamp(),
      });
      await sendAppNotification({
        title: type === "complaint"
          ? `⚠️ شكوى خاصة من ${profile?.name || "عضو"}`
          : type === "thanks"
            ? `❤️ رسالة شكر من ${profile?.name || "عضو"}`
            : `💡 اقتراح جديد من ${profile?.name || "عضو"}`,
        body: text.trim().slice(0, 100),
        targetTeamId: "super_admin",
        type: "suggestion",
        link: "/suggestions",
        createdBy: profile?.name || "",
      });
      setText("");
      setSentOk(true);
      setTimeout(() => setSentOk(false), 3500);
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const content = (
    <div className="space-y-5">
      <div className="bg-gradient-to-l from-teal-950 via-teal-900 to-teal-800 text-sand-50 rounded-xl2 p-5 sm:p-6 shadow-md">
        <h2 className="font-display font-extrabold text-xl sm:text-2xl text-gold-400">
          💌 {t("صندوق الاقتراحات والشكاوى الخاص", "Private Suggestions & Complaints Box")}
        </h2>
        <p className="font-body text-xs sm:text-sm text-teal-100/80 mt-1">
          {t(
            "كل رسالة واسم صاحبها بيوصلوا للأدمن العام الرئيسي فقط — لا تظهر لأي قائد فريق أو عضو أو أدمن آخر أبداً.",
            "Every message and sender name goes strictly to the primary Super Admin only — never visible to anyone else."
          )}
        </p>
      </div>

      <form onSubmit={submit} className="card p-5 space-y-3">
        <div className="flex flex-wrap gap-2">
          {[
            ["suggestion", `💡 ${t("اقتراح", "Suggestion")}`],
            ["complaint", `⚠️ ${t("شكوى", "Complaint")}`],
            ["thanks", `❤️ ${t("كلمة شكر", "Appreciation")}`],
          ].map(([k, l]) => (
            <button
              key={k}
              type="button"
              onClick={() => setType(k)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border ${type === k ? "bg-teal-900 text-sand-50 border-teal-900" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"}`}
            >
              {l}
            </button>
          ))}
        </div>
        <textarea
          rows={4}
          required
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("اكتب اقتراحك أو شكوتك أو ملاحظتك بكل صراحة ومحبة...", "Share your feedback honestly...")}
          className="field-input resize-none"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-body opacity-70">
            🔒 {t(
              "رسالتك واسمك يراهما الأدمن العام الرئيسي فقط للمتابعة والرد عليك عند الحاجة.",
              "Only the primary Super Admin can see your message and name."
            )}
          </p>
          <button disabled={saving} className="bg-gold-500 text-teal-950 px-5 py-2 rounded-xl text-xs font-bold shadow">
            {saving ? t("جاري الإرسال...", "Sending...") : t("إرسال للأدمن العام", "Send Privately")}
          </button>
        </div>
        {sentOk && (
          <p className="text-xs font-bold text-good">
            ✅ {t("تم إرسال رسالتك بسرية تامة للأدمن العام الرئيسي فقط. شكراً لمشاركتك!", "Message delivered privately to the primary Super Admin. Thank you!")}
          </p>
        )}
      </form>

      {isOwner && (
        <section className="card p-5 space-y-3">
          <h3 className="font-display font-bold text-teal-950 dark:text-gold-400">
            📥 {t(`الرسائل الواردة لك فقط (${items.length})`, `Owner-Only Inbox (${items.length})`)}
          </h3>
          {items.length === 0 ? (
            <p className="text-xs opacity-50">{t("لا توجد رسائل حالياً.", "No messages yet.")}</p>
          ) : (
            <div className="space-y-2.5">
              {items.map((it) => {
                const sender = studentsMap[it.authorId];
                const displayName = it.authorName || sender?.name || t("حساب محذوف", "Deleted account");
                const displayTeam = it.teamName || sender?.teamName || "—";
                const phone = sender?.whatsapp || sender?.phone || "";
                return (
                  <div key={it.id} className={`rounded-xl p-4 border text-sm space-y-2 ${it.status === "reviewed" ? "bg-sand-50 dark:bg-white/5 border-ink/5 dark:border-white/10 opacity-80" : "bg-gold-500/10 border-gold-500/40"}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        {sender?.photoURL ? (
                          <img src={sender.photoURL} alt="" className="w-8 h-8 rounded-full object-cover border border-gold-500 shrink-0" />
                        ) : (
                          <span className="w-8 h-8 rounded-full bg-teal-900 text-sand-50 flex items-center justify-center font-bold text-xs shrink-0">
                            {displayName[0] || "؟"}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="font-bold text-teal-950 dark:text-gold-400 truncate">
                            {it.type === "complaint" ? "⚠️ شكوى" : it.type === "thanks" ? "❤️ شكر" : "💡 اقتراح"} · {displayName}
                          </p>
                          <p className="text-[11px] opacity-60 truncate">
                            {t("فريق", "Team")} {displayTeam}
                            {it.anonymous ? ` · ${t("(أُرسلت قديماً كرسالة سرية)", "(older private msg)")}` : ""}
                          </p>
                        </div>
                      </div>
                      <span className="opacity-55 text-[11px]">{formatArabicDate(it.createdAt, lang)}</span>
                    </div>
                    <p className="whitespace-pre-wrap leading-7">{it.text}</p>
                    <div className="flex flex-wrap items-center gap-3 text-xs font-bold pt-1">
                      <button onClick={() => updateDoc(doc(db, "suggestions", it.id), { status: it.status === "reviewed" ? "new" : "reviewed" })} className="text-good">
                        {it.status === "reviewed" ? t("إرجاع كجديد", "Mark unread") : `✓ ${t("تمت المراجعة", "Mark reviewed")}`}
                      </button>
                      {sender?.phone && (
                        <a href={getTelLink(sender.phone)} className="text-teal-900 dark:text-gold-400">📞 {t("اتصال", "Call")}</a>
                      )}
                      {phone && (
                        <a href={getWhatsAppLink(phone, `أهلاً ${displayName}، بخصوص رسالتك في صندوق الاقتراحات والشكاوى`)} target="_blank" rel="noreferrer" className="text-good">💬 {t("واتساب", "WhatsApp")}</a>
                      )}
                      <button onClick={() => confirm(t("حذف الرسالة؟", "Delete?")) && deleteDoc(doc(db, "suggestions", it.id))} className="text-bad">
                        {t("حذف", "Delete")}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );

  if (embedded) return content;
  return (
    <div className="min-h-screen bg-sand-50 dark:bg-[#120B0D] pb-12">
      <TopBar title={t("صندوق الاقتراحات — خدمة الرياضة بمصر", "Suggestions — Egypt Sports Coalition")} />
      <main className="max-w-4xl mx-auto px-4 py-6">{content}</main>
    </div>
  );
}
