import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { collection, getDocs } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";

export default function GlobalSearchModal({ open, onClose }) {
  const { isSuperAdmin, isTeamAdmin, isSchoolAdmin } = useAuth();
  const { t } = useSettings();
  const navigate = useNavigate();
  const [qText, setQText] = useState("");
  const [loading, setLoading] = useState(false);
  const [pool, setPool] = useState({ meetings: [], devotionals: [], drills: [], reports: [], media: [], members: [] });
  const canSearchMembers = isSuperAdmin || isTeamAdmin || isSchoolAdmin;

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    Promise.all([
      getDocs(collection(db, "meetings")).catch(() => ({ docs: [] })),
      getDocs(collection(db, "devotionals")).catch(() => ({ docs: [] })),
      getDocs(collection(db, "drills")).catch(() => ({ docs: [] })),
      getDocs(collection(db, "reports")).catch(() => ({ docs: [] })),
      getDocs(collection(db, "mediaLibrary")).catch(() => ({ docs: [] })),
      canSearchMembers ? getDocs(collection(db, "students")).catch(() => ({ docs: [] })) : Promise.resolve({ docs: [] }),
    ]).then(([m, d, dr, r, me, st]) => {
      setPool({
        meetings: m.docs.map((x) => ({ id: x.id, ...x.data() })),
        devotionals: d.docs.map((x) => ({ id: x.id, ...x.data() })),
        drills: dr.docs.map((x) => ({ id: x.id, ...x.data() })),
        reports: r.docs.map((x) => ({ id: x.id, ...x.data() })),
        media: me.docs.map((x) => ({ id: x.id, ...x.data() })),
        members: st.docs.map((x) => ({ id: x.id, ...x.data() })).filter((x) => !x.blocked && x.approvalStatus !== "rejected"),
      });
      setLoading(false);
    });
  }, [open, canSearchMembers]);

  const results = useMemo(() => {
    const q = qText.trim().toLowerCase();
    if (!q) return [];
    const hits = [];
    pool.meetings.forEach((x) => {
      if (`${x.title} ${x.location || ""} ${x.notes || ""}`.toLowerCase().includes(q)) {
        hits.push({ id: `m_${x.id}`, icon: "📅", title: x.title, sub: x.location || t("لقاء / حدث", "Event"), link: "/?tab=meetings" });
      }
    });
    pool.devotionals.forEach((x) => {
      if (`${x.title} ${x.verse || ""} ${x.body || ""}`.toLowerCase().includes(q)) {
        hits.push({ id: `d_${x.id}`, icon: "📖", title: x.title, sub: t("تأمل يومي", "Reflection"), link: "/devotionals" });
      }
    });
    pool.drills.forEach((x) => {
      if (`${x.title} ${x.rules || ""} ${x.equipment || ""}`.toLowerCase().includes(q)) {
        hits.push({ id: `dr_${x.id}`, icon: "⚽", title: x.title, sub: t("لعبة / تدريب", "Drill"), link: "/drills" });
      }
    });
    pool.reports.forEach((x) => {
      if (`${x.title} ${x.text || ""}`.toLowerCase().includes(q)) {
        hits.push({ id: `r_${x.id}`, icon: "📑", title: x.title, sub: t("تقرير", "Report"), link: "/reports" });
      }
    });
    pool.media.forEach((x) => {
      if (`${x.title} ${x.content || ""}`.toLowerCase().includes(q)) {
        hits.push({ id: `me_${x.id}`, icon: x.type === "hymn" ? "🎵" : "🎓", title: x.title, sub: t("المكتبة", "Media Library"), link: "/media" });
      }
    });
    pool.members.forEach((x) => {
      if (`${x.name} ${x.phone || ""} ${x.teamName || ""}`.toLowerCase().includes(q)) {
        hits.push({ id: `st_${x.id}`, icon: "👤", title: x.name, sub: `${t("فريق", "Team")} ${x.teamName || "—"}`, link: "/admin?tab=students" });
      }
    });
    return hits.slice(0, 20);
  }, [qText, pool, t]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-start justify-center p-4 pt-16" onClick={onClose}>
      <div className="card max-w-lg w-full p-4 space-y-3 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <input
            autoFocus
            value={qText}
            onChange={(e) => setQText(e.target.value)}
            placeholder={t("ابحث في اللقاءات، التأملات، الألعاب، التقارير، الترانيم...", "Search meetings, reflections, drills, reports...")}
            className="field-input flex-1 text-sm"
          />
          <button onClick={onClose} className="px-3 py-2 text-sm font-bold opacity-70 hover:opacity-100">✕</button>
        </div>

        {loading && <p className="text-xs opacity-50 text-center py-3">{t("جاري تحميل البيانات للبحث...", "Loading...")}</p>}

        {!loading && qText.trim() && (
          <div className="max-h-80 overflow-y-auto divide-y divide-ink/5 dark:divide-white/10">
            {results.map((r) => (
              <button
                key={r.id}
                onClick={() => { onClose(); navigate(r.link); }}
                className="w-full text-start px-3 py-2.5 flex items-center gap-3 hover:bg-sand-50 dark:hover:bg-white/5 rounded-lg transition"
              >
                <span className="text-lg">{r.icon}</span>
                <div className="min-w-0">
                  <p className="font-bold text-xs sm:text-sm truncate">{r.title}</p>
                  <p className="text-[11px] opacity-55 truncate">{r.sub}</p>
                </div>
              </button>
            ))}
            {results.length === 0 && (
              <p className="text-xs opacity-50 text-center py-5">{t("لا توجد نتائج مطابقة.", "No matching results.")}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
