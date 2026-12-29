import { useState } from "react";
import { getTodayVerse } from "../lib/dailyVerses";
import { useSettings } from "../context/AppSettingsContext";

export default function DailyVerseCard({ streak = 0 }) {
  const { t, lang } = useSettings();
  const [copied, setCopied] = useState(false);
  const verse = getTodayVerse();
  const text = lang === "ar" ? verse.ar : verse.en;
  const refText = lang === "ar" ? verse.refAr : verse.refEn;

  const copyVerse = async () => {
    try {
      await navigator.clipboard.writeText(`«${text}» (${refText}) — خدمة الرياضة بمصر`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  return (
    <section className="card p-4 sm:p-5 bg-gradient-to-l from-gold-500/15 via-white to-teal-900/5 dark:from-gold-500/15 dark:via-[#1E1417] dark:to-teal-900/20 border border-gold-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="space-y-1.5 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] font-body font-bold px-2.5 py-0.5 rounded-full bg-gold-500/25 text-teal-950 dark:text-gold-400">
            📖 {t("آية اليوم", "Verse of the Day")}
          </span>
          <span className="text-[11px] font-body opacity-65">{refText}</span>
        </div>
        <p className="font-display font-bold text-sm sm:text-base text-teal-950 dark:text-sand-50 leading-7">
          « {text} »
        </p>
      </div>

      <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
        <div className={`px-3 py-1.5 rounded-xl text-xs font-body font-bold whitespace-nowrap ${
          streak > 0
            ? "bg-teal-900 text-gold-400 shadow-sm"
            : "bg-sand-100 dark:bg-white/10 opacity-70"
        }`}>
          {streak > 0
            ? `🔥 ${t(`${streak} حضور متتالي`, `${streak} streak`)}`
            : `🌱 ${t("ابدأ سلسلتك باللقاء الجاي", "Start your streak")}`}
        </div>
        <button
          type="button"
          onClick={copyVerse}
          className="text-[11px] font-body font-bold text-teal-900 dark:text-gold-400 hover:underline px-2 py-0.5"
        >
          {copied ? `✅ ${t("تم النسخ", "Copied")}` : `📋 ${t("نسخ الآية", "Copy verse")}`}
        </button>
      </div>
    </section>
  );
}
