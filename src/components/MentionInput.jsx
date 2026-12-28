import { useEffect, useMemo, useRef, useState } from "react";
import { subscribePublicMembers } from "../lib/publicMembersStore";
import { useSettings } from "../context/AppSettingsContext";

/**
 * حقل كتابة ذكي يدعم المنشن (@) والهاشتاج (#) في أي مكان:
 * - اكتب @ أو # لعرض قائمة (@الكل + كل الأعضاء بالاسم والصورة والفريق).
 * - أو اضغط زر @ منشن السريع.
 */
export default function MentionInput({
  value,
  onChange,
  placeholder = "",
  multiline = false,
  rows = 3,
  required = false,
  className = "field-input",
  showButton = true,
}) {
  const { t } = useSettings();
  const [members, setMembers] = useState({});
  const [queryText, setQueryText] = useState(null); // null = مغلق
  const [triggerChar, setTriggerChar] = useState("@");
  const [triggerStart, setTriggerStart] = useState(-1);
  const inputRef = useRef(null);

  useEffect(() => subscribePublicMembers(setMembers), []);

  const suggestions = useMemo(() => {
    if (queryText === null) return [];
    const q = queryText.trim().toLowerCase();
    const list = [
      {
        userId: "__all__",
        name: t("الكل", "everyone"),
        teamName: t("إشعار لجميع الأعضاء", "Notify everyone"),
        photoURL: "",
        isAll: true,
      },
      ...Object.values(members).sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar")),
    ];
    if (!q) return list.slice(0, 12);
    return list.filter((m) => (m.name || "").toLowerCase().includes(q) || (m.teamName || "").toLowerCase().includes(q)).slice(0, 12);
  }, [members, queryText, t]);

  const detectTrigger = (val, cursorPos) => {
    const before = val.slice(0, cursorPos);
    const match = before.match(/(?:^|\s)([@#])([^\s@#]*)$/);
    if (match) {
      setTriggerChar(match[1]);
      setQueryText(match[2] || "");
      setTriggerStart(before.length - match[2].length - 1);
    } else {
      setQueryText(null);
      setTriggerStart(-1);
    }
  };

  const handleChange = (e) => {
    const val = e.target.value;
    onChange(val);
    detectTrigger(val, e.target.selectionStart ?? val.length);
  };

  const insertMention = (item) => {
    const token = `${triggerChar}${item.name} `;
    const curVal = value || "";
    const el = inputRef.current;
    const cursorPos = el?.selectionStart ?? curVal.length;
    let nextVal;
    if (triggerStart >= 0 && queryText !== null) {
      nextVal = curVal.slice(0, triggerStart) + token + curVal.slice(cursorPos);
    } else {
      const prefix = curVal && !curVal.endsWith(" ") ? " " : "";
      nextVal = curVal + prefix + token;
    }
    onChange(nextVal);
    setQueryText(null);
    setTriggerStart(-1);
    setTimeout(() => el?.focus(), 0);
  };

  const openPickerButton = () => {
    setTriggerChar("@");
    setQueryText("");
    setTriggerStart(-1);
    inputRef.current?.focus();
  };

  return (
    <div className="relative flex-1 w-full">
      <div className="relative flex items-start gap-1.5 w-full">
        {multiline ? (
          <textarea
            ref={inputRef}
            value={value}
            onChange={handleChange}
            onBlur={() => setTimeout(() => setQueryText(null), 180)}
            rows={rows}
            required={required}
            placeholder={placeholder}
            className={`${className} resize-none`}
          />
        ) : (
          <input
            ref={inputRef}
            type="text"
            value={value}
            onChange={handleChange}
            onBlur={() => setTimeout(() => setQueryText(null), 180)}
            required={required}
            placeholder={placeholder}
            className={className}
          />
        )}
        {showButton && (
          <button
            type="button"
            onMouseDown={(e) => { e.preventDefault(); openPickerButton(); }}
            title={t("عمل منشن لشخص أو للكل (@)", "Mention someone or @all")}
            className="shrink-0 px-2.5 py-1.5 rounded-xl bg-gold-500/20 hover:bg-gold-500/35 text-teal-950 dark:text-gold-400 text-xs font-bold border border-gold-500/40"
          >
            @
          </button>
        )}
      </div>

      {queryText !== null && suggestions.length > 0 && (
        <div className="absolute z-50 left-0 right-0 mt-1 bg-white dark:bg-[#1E1417] border border-teal-900/15 dark:border-white/15 rounded-xl shadow-2xl max-h-56 overflow-y-auto divide-y divide-ink/5 dark:divide-white/5">
          {suggestions.map((m) => (
            <button
              key={m.userId}
              type="button"
              onMouseDown={(e) => { e.preventDefault(); insertMention(m); }}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-right hover:bg-sand-50 dark:hover:bg-white/10 transition"
            >
              {m.isAll ? (
                <div className="w-7 h-7 rounded-full bg-gold-500 text-teal-950 flex items-center justify-center text-xs font-bold shrink-0">📢</div>
              ) : m.photoURL ? (
                <img src={m.photoURL} alt="" className="w-7 h-7 rounded-full object-cover border border-gold-500 shrink-0" />
              ) : (
                <div className="w-7 h-7 rounded-full bg-teal-900/10 text-teal-900 dark:text-gold-400 flex items-center justify-center text-xs font-bold shrink-0">
                  {m.name?.[0] || "؟"}
                </div>
              )}
              <div className="min-w-0 text-start">
                <p className="font-body font-bold text-xs text-teal-950 dark:text-gold-400 truncate">
                  {triggerChar}{m.name}
                </p>
                {m.teamName && (
                  <p className="font-body text-[10px] opacity-55 truncate">{m.isAll ? m.teamName : `${t("فريق", "Team")} ${m.teamName}`}</p>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
