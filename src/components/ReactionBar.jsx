import { useEffect, useMemo, useState } from "react";
import { getCachedPublicMembers, subscribePublicMembers } from "../lib/publicMembersStore";
import { useSettings } from "../context/AppSettingsContext";

const EXTRA_PICKER_EMOJIS = [
  "🎂", "🎉", "🥳", "🎈", "🎁", "🎊", "🍰", "🧁",
  "❤️", "🧡", "💛", "💚", "💙", "💜", "🤍", "💖",
  "🥰", "😍", "🤗", "🥹", "😂", "🤩", "😎", "🫶",
  "👏", "🙌", "🤲", "🙏", "✨", "🌟", "⭐", "💫",
  "🔥", "🌹", "💐", "🌺", "👑", "🏆", "💪", "🤝",
  "🎵", "🎶", "📸", "🥂", "😇", "💯",
];

/**
 * شريط التفاعلات (Reactions) القابل لإعادة الاستخدام:
 * - يعرض الإيموجي وعدد المتفاعلين.
 * - يدعم `allowCustom` لإضافة أي إيموجي غير محدود (من مكتبة ضخمة أو كتابة أي إيموجي من الكيبورد!).
 * - يجلب الاسم والصورة والفريق الحقيقي لكل شخص من reactionNames ثم publicMembers.
 * - آمن 100%: لا يكشف أي بيانات خاصة (الاسم والصورة والفريق فقط).
 */
export default function ReactionBar({
  reactions = {},
  reactionNames = {},
  emojis = ["❤️", "👍", "🙏", "🔥"],
  currentUserId,
  onToggle,
  compact = false,
  allowCustom = false,
}) {
  const { t } = useSettings();
  const [modalOpen, setModalOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [customEmoji, setCustomEmoji] = useState("");
  const [activeEmoji, setActiveEmoji] = useState("all");
  const [publicMembers, setPublicMembers] = useState(() => getCachedPublicMembers());

  useEffect(() => subscribePublicMembers(setPublicMembers), []);

  // كل الإيموجيات الظاهرة = الافتراضية + أي إيموجي مخصص تفاعل به أي شخص فعلياً
  const allEmojis = useMemo(() => {
    const list = [...emojis];
    const seen = new Set(list);
    if (reactions && typeof reactions === "object") {
      Object.keys(reactions).forEach((em) => {
        const arr = reactions[em];
        if (!seen.has(em) && Array.isArray(arr) && arr.length > 0) {
          seen.add(em);
          list.push(em);
        }
      });
    }
    return list;
  }, [emojis, reactions]);

  const entries = useMemo(() => {
    const list = [];
    allEmojis.forEach((em) => {
      const uids = Array.isArray(reactions?.[em]) ? reactions[em] : [];
      uids.forEach((uid) => {
        const directMeta = reactionNames?.[uid];
        const dirMeta = publicMembers?.[uid];
        const name = (typeof directMeta === "string" ? directMeta : directMeta?.name) || dirMeta?.name || t("عضو في الخدمة", "Member");
        const photoURL = (typeof directMeta === "object" ? directMeta?.photoURL : "") || dirMeta?.photoURL || "";
        const teamName = (typeof directMeta === "object" ? directMeta?.teamName : "") || dirMeta?.teamName || "";
        list.push({ uid, emoji: em, name, photoURL, teamName });
      });
    });
    return list;
  }, [reactions, reactionNames, publicMembers, allEmojis, t]);

  const totalCount = entries.length;
  const uniqueUsersCount = new Set(entries.map((e) => e.uid)).size;
  const filteredEntries = activeEmoji === "all" ? entries : entries.filter((e) => e.emoji === activeEmoji);

  const pickCustomEmoji = (em) => {
    const cleaned = String(em || "").trim();
    if (!cleaned) return;
    // نأخذ أول إيموجي/رمز فقط حتى لو المستخدم كتب أكتر من واحد، مع دعم الإيموجيات المركبة
    const token = cleaned.split(/\s+/)[0].slice(0, 16);
    if (!token) return;
    onToggle(token);
    setCustomEmoji("");
    setPickerOpen(false);
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5 relative">
        {allEmojis.map((em) => {
          const arr = Array.isArray(reactions?.[em]) ? reactions[em] : [];
          const active = currentUserId ? arr.includes(currentUserId) : false;
          return (
            <button
              key={em}
              type="button"
              onClick={() => onToggle(em)}
              className={`${compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs"} rounded-full font-bold border transition ${
                active
                  ? "bg-gold-500/25 border-gold-500 text-teal-950 dark:text-gold-400"
                  : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10 opacity-85 hover:opacity-100"
              }`}
            >
              {em} {arr.length > 0 ? arr.length : ""}
            </button>
          );
        })}

        {allowCustom && (
          <button
            type="button"
            onClick={() => setPickerOpen((o) => !o)}
            title={t("إضافة أي رياكت تاني", "Add any reaction")}
            className={`${compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs"} rounded-full font-bold border border-dashed border-gold-500/70 bg-gold-500/10 text-teal-950 dark:text-gold-400 hover:bg-gold-500/25 transition`}
          >
            ➕
          </button>
        )}

        {totalCount > 0 && (
          <button
            type="button"
            onClick={() => { setActiveEmoji("all"); setModalOpen(true); }}
            className={`${compact ? "text-[10px] px-2 py-0.5" : "text-[11px] px-2.5 py-1"} rounded-full bg-teal-900/10 dark:bg-white/10 text-teal-900 dark:text-gold-400 font-body font-bold hover:opacity-80 transition`}
          >
            👥 {t(`${uniqueUsersCount} متفاعل`, `${uniqueUsersCount} reacted`)}
          </button>
        )}

        {allowCustom && pickerOpen && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setPickerOpen(false)}>
            <div className="card max-w-sm w-full p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between border-b border-ink/10 dark:border-white/10 pb-2">
                <h4 className="font-display font-bold text-sm text-teal-950 dark:text-gold-400">
                  {t("اختار أو اكتب أي رياكت 🎉", "Pick or type any reaction")}
                </h4>
                <button type="button" onClick={() => setPickerOpen(false)} className="text-sm opacity-70 hover:opacity-100">✕</button>
              </div>

              <div className="grid grid-cols-8 gap-1.5 max-h-48 overflow-y-auto">
                {EXTRA_PICKER_EMOJIS.map((em) => {
                  const active = currentUserId ? (Array.isArray(reactions?.[em]) && reactions[em].includes(currentUserId)) : false;
                  return (
                    <button
                      key={em}
                      type="button"
                      onClick={() => pickCustomEmoji(em)}
                      className={`text-xl p-1.5 rounded-xl hover:bg-gold-500/20 transition ${active ? "bg-gold-500/30 ring-1 ring-gold-500" : ""}`}
                    >
                      {em}
                    </button>
                  );
                })}
              </div>

              <div className="flex gap-2 pt-2 border-t border-ink/10 dark:border-white/10">
                <input
                  value={customEmoji}
                  onChange={(e) => setCustomEmoji(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      pickCustomEmoji(customEmoji);
                    }
                  }}
                  placeholder={t("أو اكتب أي إيموجي من كيبوردك...", "Or type any emoji...")}
                  className="field-input text-sm py-1.5 flex-1"
                />
                <button
                  type="button"
                  onClick={() => pickCustomEmoji(customEmoji)}
                  disabled={!customEmoji.trim()}
                  className="bg-teal-900 text-sand-50 px-3.5 py-1.5 rounded-xl text-xs font-bold disabled:opacity-40"
                >
                  {t("إرسال", "Add")}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setModalOpen(false)}>
          <div className="card max-w-sm w-full p-5 space-y-4 max-h-[80vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-ink/10 dark:border-white/10 pb-2.5">
              <h3 className="font-display font-bold text-sm text-teal-950 dark:text-gold-400">
                {t(`الناس اللي عملوا رياكت (${uniqueUsersCount})`, `Who Reacted (${uniqueUsersCount})`)}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-sm opacity-70 hover:opacity-100">✕</button>
            </div>

            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
              <button
                type="button"
                onClick={() => setActiveEmoji("all")}
                className={`px-2.5 py-1 rounded-full text-xs font-bold border ${
                  activeEmoji === "all" ? "bg-teal-900 text-sand-50 border-teal-900" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"
                }`}
              >
                {t("الكل", "All")} ({totalCount})
              </button>
              {allEmojis.map((em) => {
                const count = (Array.isArray(reactions?.[em]) ? reactions[em] : []).length;
                if (count === 0) return null;
                return (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setActiveEmoji(em)}
                    className={`px-2.5 py-1 rounded-full text-xs font-bold border ${
                      activeEmoji === em ? "bg-gold-500 text-teal-950 border-gold-600" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"
                    }`}
                  >
                    {em} {count}
                  </button>
                );
              })}
            </div>

            <ul className="divide-y divide-ink/5 dark:divide-white/10 overflow-y-auto flex-1 pr-1">
              {filteredEntries.map((item, idx) => (
                <li key={`${item.uid}_${item.emoji}_${idx}`} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {item.photoURL ? (
                      <img src={item.photoURL} alt="" className="w-9 h-9 rounded-full object-cover border border-gold-500 shrink-0" />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-teal-900/10 text-teal-900 dark:text-gold-400 flex items-center justify-center font-bold text-xs shrink-0">
                        {item.name?.[0] || "؟"}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="font-body font-bold text-xs truncate">{item.name}</p>
                      {item.teamName && (
                        <p className="font-body text-[10px] opacity-55 truncate">{t("فريق", "Team")} {item.teamName}</p>
                      )}
                    </div>
                  </div>
                  <span className="text-lg shrink-0">{item.emoji}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
