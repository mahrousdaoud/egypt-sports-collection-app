import { useEffect, useMemo, useState } from "react";
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";
import TopBar from "../components/TopBar";
import { sendAppNotification } from "../lib/notifications";

export default function Tournaments({ embedded = false }) {
  const { mergedTeams, isSuperAdmin, isTeamAdmin, profile } = useAuth();
  const { t } = useSettings();
  const [tournaments, setTournaments] = useState([]);
  const [matches, setMatches] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [showTForm, setShowTForm] = useState(false);
  const [showMForm, setShowMForm] = useState(false);
  const [editingMatch, setEditingMatch] = useState(null);
  const [tForm, setTForm] = useState({ name: "", sport: "كرة قدم", season: String(new Date().getFullYear()) });
  const [mForm, setMForm] = useState({ teamA: "", teamB: "", date: "", location: "", scoreA: "", scoreB: "", status: "upcoming", fairPlayTeam: "" });

  const canManage = isSuperAdmin || isTeamAdmin;

  useEffect(() => {
    const u1 = onSnapshot(query(collection(db, "tournaments"), orderBy("createdAt", "desc")), (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setTournaments(list);
      if (list.length && !selectedId) setSelectedId(list[0].id);
    });
    const u2 = onSnapshot(collection(db, "matches"), (snap) => {
      setMatches(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return () => { u1(); u2(); };
  }, []);

  const currentTournament = tournaments.find((x) => x.id === selectedId) || tournaments[0] || null;
  const currentMatches = useMemo(() => {
    if (!currentTournament) return [];
    return matches
      .filter((m) => m.tournamentId === currentTournament.id)
      .sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  }, [matches, currentTournament?.id]);

  // حساب جدول الترتيب تلقائياً من المباريات المنتهية
  const standings = useMemo(() => {
    const table = {};
    const ensure = (name) => {
      if (!name) return null;
      if (!table[name]) {
        table[name] = { name, played: 0, won: 0, draw: 0, lost: 0, gf: 0, ga: 0, pts: 0, fairPlay: 0 };
      }
      return table[name];
    };

    currentMatches.forEach((m) => {
      const a = ensure(m.teamA);
      const b = ensure(m.teamB);
      if (m.fairPlayTeam) {
        const fp = ensure(m.fairPlayTeam);
        if (fp) fp.fairPlay += 1;
      }
      if (m.status !== "finished" || m.scoreA === "" || m.scoreB === "" || m.scoreA == null || m.scoreB == null) return;
      const sa = Number(m.scoreA);
      const sb = Number(m.scoreB);
      if (Number.isNaN(sa) || Number.isNaN(sb) || !a || !b) return;
      a.played += 1; b.played += 1;
      a.gf += sa; a.ga += sb;
      b.gf += sb; b.ga += sa;
      if (sa > sb) { a.won += 1; a.pts += 3; b.lost += 1; }
      else if (sb > sa) { b.won += 1; b.pts += 3; a.lost += 1; }
      else { a.draw += 1; b.draw += 1; a.pts += 1; b.pts += 1; }
    });

    return Object.values(table).sort((x, y) =>
      y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf || y.fairPlay - x.fairPlay
    );
  }, [currentMatches]);

  const createTournament = async (e) => {
    e.preventDefault();
    if (!tForm.name.trim()) return;
    const refDoc = await addDoc(collection(db, "tournaments"), {
      name: tForm.name.trim(),
      sport: tForm.sport.trim() || "كرة قدم",
      season: tForm.season.trim() || String(new Date().getFullYear()),
      createdBy: profile?.name || "",
      createdAt: serverTimestamp(),
    });
    await sendAppNotification({
      title: `🏆 بطولة جديدة: ${tForm.name.trim()}`,
      body: `${tForm.sport} · موسم ${tForm.season} — تابع جدول المباريات والترتيب الآن!`,
      targetTeamId: "all",
      targetTeamName: "كل الفرق",
      type: "tournament",
      link: "/tournaments",
      createdBy: profile?.name || "",
    });
    setSelectedId(refDoc.id);
    setTForm({ name: "", sport: "كرة قدم", season: String(new Date().getFullYear()) });
    setShowTForm(false);
  };

  const deleteTournament = async (tr) => {
    if (!confirm(t(`حذف البطولة "${tr.name}" وكل مبارياتها؟`, `Delete "${tr.name}" and its matches?`))) return;
    const linked = matches.filter((m) => m.tournamentId === tr.id);
    await Promise.all([
      ...linked.map((m) => deleteDoc(doc(db, "matches", m.id)).catch(() => {})),
      deleteDoc(doc(db, "tournaments", tr.id)),
    ]);
    setSelectedId("");
  };

  const saveMatch = async (e) => {
    e.preventDefault();
    if (!currentTournament || !mForm.teamA.trim() || !mForm.teamB.trim()) return;
    const payload = {
      tournamentId: currentTournament.id,
      teamA: mForm.teamA.trim(),
      teamB: mForm.teamB.trim(),
      date: mForm.date || "",
      location: mForm.location.trim(),
      scoreA: mForm.scoreA === "" ? null : Number(mForm.scoreA),
      scoreB: mForm.scoreB === "" ? null : Number(mForm.scoreB),
      status: mForm.status,
      fairPlayTeam: mForm.fairPlayTeam || "",
    };
    if (editingMatch) {
      await updateDoc(doc(db, "matches", editingMatch.id), payload);
    } else {
      await addDoc(collection(db, "matches"), { ...payload, createdAt: serverTimestamp() });
      await sendAppNotification({
        title: `⚽ مباراة جديدة: ${payload.teamA} × ${payload.teamB}`,
        body: `${currentTournament.name}${payload.date ? ` · ${payload.date.replace("T", " ")}` : ""}`,
        targetTeamId: "all",
        targetTeamName: "كل الفرق",
        type: "tournament",
        link: "/tournaments",
        createdBy: profile?.name || "",
      });
    }
    setEditingMatch(null);
    setShowMForm(false);
    setMForm({ teamA: "", teamB: "", date: "", location: "", scoreA: "", scoreB: "", status: "upcoming", fairPlayTeam: "" });
  };

  const openEditMatch = (m) => {
    setEditingMatch(m);
    setMForm({
      teamA: m.teamA || "",
      teamB: m.teamB || "",
      date: m.date || "",
      location: m.location || "",
      scoreA: m.scoreA ?? "",
      scoreB: m.scoreB ?? "",
      status: m.status || "upcoming",
      fairPlayTeam: m.fairPlayTeam || "",
    });
    setShowMForm(true);
  };

  const content = (
    <div className="space-y-5">
      <div className="bg-gradient-to-l from-teal-950 via-teal-900 to-teal-800 text-sand-50 rounded-xl2 p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 shadow-md">
        <div>
          <h2 className="font-display font-extrabold text-xl sm:text-2xl text-gold-400">
            🏆 {t("البطولات والدوري والمباريات", "Tournaments & Matches")}
          </h2>
          <p className="font-body text-xs sm:text-sm text-teal-100/80 mt-1">
            {t("جدول المباريات، النتائج، ترتيب الدوري تلقائياً، وجائزة الروح الرياضية.", "Fixtures, live scores, auto-standings, and Fair Play awards.")}
          </p>
        </div>
        {canManage && (
          <div className="flex gap-2 flex-wrap">
            <button onClick={() => setShowTForm(true)} className="bg-gold-500 text-teal-950 px-3.5 py-2 rounded-xl text-xs font-bold shadow">
              + {t("بطولة جديدة", "New Tournament")}
            </button>
            {currentTournament && (
              <button
                onClick={() => { setEditingMatch(null); setMForm({ teamA: "", teamB: "", date: "", location: "", scoreA: "", scoreB: "", status: "upcoming", fairPlayTeam: "" }); setShowMForm(true); }}
                className="bg-white/15 hover:bg-white/25 text-sand-50 px-3.5 py-2 rounded-xl text-xs font-bold"
              >
                + {t("إضافة مباراة", "Add Match")}
              </button>
            )}
          </div>
        )}
      </div>

      {tournaments.length === 0 ? (
        <div className="card p-10 text-center space-y-2">
          <p className="text-3xl">🏆</p>
          <p className="text-sm opacity-50 font-body">{t("لا توجد بطولات مضافة حالياً.", "No tournaments yet.")}</p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2 items-center">
            {tournaments.map((tr) => (
              <div key={tr.id} className="flex items-center gap-1">
                <button
                  onClick={() => setSelectedId(tr.id)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition ${
                    currentTournament?.id === tr.id
                      ? "bg-teal-900 text-sand-50 border-teal-900"
                      : "bg-white dark:bg-[#1E1417] border-ink/10 dark:border-white/10"
                  }`}
                >
                  🏆 {tr.name} ({tr.season})
                </button>
                {canManage && currentTournament?.id === tr.id && (
                  <button onClick={() => deleteTournament(tr)} className="text-bad text-xs font-bold px-1.5">✕</button>
                )}
              </div>
            ))}
          </div>

          {standings.length > 0 && (
            <section className="card p-5 overflow-x-auto">
              <h3 className="font-display font-bold text-teal-950 dark:text-gold-400 mb-3">
                📊 {t("ترتيب الدوري", "Standings")} — {currentTournament?.name}
              </h3>
              <table className="w-full text-xs font-body text-start">
                <thead>
                  <tr className="border-b border-ink/10 dark:border-white/10 opacity-70">
                    <th className="py-2 px-2 text-start">#</th>
                    <th className="py-2 px-2 text-start">{t("الفريق", "Team")}</th>
                    <th className="py-2 px-1 text-center">{t("لعب", "P")}</th>
                    <th className="py-2 px-1 text-center">{t("ف", "W")}</th>
                    <th className="py-2 px-1 text-center">{t("ت", "D")}</th>
                    <th className="py-2 px-1 text-center">{t("خ", "L")}</th>
                    <th className="py-2 px-1 text-center">{t("له/عليه", "GF:GA")}</th>
                    <th className="py-2 px-1 text-center">{t("فارق", "GD")}</th>
                    <th className="py-2 px-2 text-center">{t("نقاط", "Pts")}</th>
                    <th className="py-2 px-1 text-center">🤝</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink/5 dark:divide-white/5">
                  {standings.map((row, idx) => (
                    <tr key={row.name} className={idx === 0 ? "bg-gold-500/10 font-bold" : ""}>
                      <td className="py-2 px-2">{idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : idx + 1}</td>
                      <td className="py-2 px-2 font-bold">{row.name}</td>
                      <td className="py-2 px-1 text-center">{row.played}</td>
                      <td className="py-2 px-1 text-center text-good font-bold">{row.won}</td>
                      <td className="py-2 px-1 text-center">{row.draw}</td>
                      <td className="py-2 px-1 text-center text-bad">{row.lost}</td>
                      <td className="py-2 px-1 text-center" dir="ltr">{row.gf}:{row.ga}</td>
                      <td className="py-2 px-1 text-center" dir="ltr">{row.gf - row.ga}</td>
                      <td className="py-2 px-2 text-center font-extrabold text-teal-900 dark:text-gold-400">{row.pts}</td>
                      <td className="py-2 px-1 text-center">{row.fairPlay > 0 ? `${row.fairPlay}` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          <section className="card p-5 space-y-3">
            <h3 className="font-display font-bold text-teal-950 dark:text-gold-400">
              📅 {t("المباريات والنتائج", "Matches & Scores")} ({currentMatches.length})
            </h3>
            {currentMatches.length === 0 ? (
              <p className="text-xs opacity-50">{t("لم تُضف مباريات في هذه البطولة بعد.", "No matches scheduled yet.")}</p>
            ) : (
              <div className="grid md:grid-cols-2 gap-3">
                {currentMatches.map((m) => (
                  <div key={m.id} className="bg-sand-50 dark:bg-white/5 rounded-xl p-4 border border-ink/5 dark:border-white/10 space-y-2">
                    <div className="flex items-center justify-between text-[10px] font-bold opacity-65">
                      <span>{m.date ? m.date.replace("T", " · ") : t("موعد غير محدد", "TBD")}{m.location ? ` · 📍 ${m.location}` : ""}</span>
                      <span className={`px-2 py-0.5 rounded-full ${
                        m.status === "live" ? "bg-bad/15 text-bad" : m.status === "finished" ? "bg-good/15 text-good" : "bg-teal-900/10 dark:bg-white/10"
                      }`}>
                        {m.status === "live" ? t("مباشر", "Live") : m.status === "finished" ? t("انتهت", "Finished") : t("قادمة", "Upcoming")}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-sm font-display font-bold">
                      <span className="flex-1 text-start truncate">{m.teamA}</span>
                      <span className="px-3 py-1 rounded-lg bg-teal-900 text-gold-400 text-sm font-extrabold" dir="ltr">
                        {m.scoreA ?? "-"} : {m.scoreB ?? "-"}
                      </span>
                      <span className="flex-1 text-end truncate">{m.teamB}</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      {m.fairPlayTeam ? (
                        <span className="text-good font-bold">🤝 {t("روح رياضية:", "Fair Play:")} {m.fairPlayTeam}</span>
                      ) : <span />}
                      {canManage && (
                        <div className="flex gap-2">
                          <button onClick={() => openEditMatch(m)} className="text-teal-900 dark:text-gold-400 font-bold">✏️ {t("نتيجة/تعديل", "Edit")}</button>
                          <button onClick={() => deleteDoc(doc(db, "matches", m.id))} className="text-bad font-bold">{t("حذف", "Del")}</button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {showTForm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowTForm(false)}>
          <form onSubmit={createTournament} className="card max-w-md w-full p-6 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display font-bold text-lg text-teal-950 dark:text-gold-400">{t("إنشاء بطولة جديدة", "New Tournament")}</h3>
            <input value={tForm.name} onChange={(e) => setTForm({ ...tForm, name: e.target.value })} required placeholder={t("مثال: دوري الصيف للخدمة", "e.g., Summer Ministry League")} className="field-input" />
            <div className="grid grid-cols-2 gap-2">
              <input value={tForm.sport} onChange={(e) => setTForm({ ...tForm, sport: e.target.value })} placeholder={t("الرياضة", "Sport")} className="field-input" />
              <input value={tForm.season} onChange={(e) => setTForm({ ...tForm, season: e.target.value })} placeholder={t("السنة", "Season")} className="field-input" />
            </div>
            <div className="flex gap-2 pt-2">
              <button className="flex-1 bg-gold-500 text-teal-950 py-2.5 rounded-xl font-bold text-sm">{t("إنشاء البطولة", "Create")}</button>
              <button type="button" onClick={() => setShowTForm(false)} className="px-4 border rounded-xl text-sm">{t("إلغاء", "Cancel")}</button>
            </div>
          </form>
        </div>
      )}

      {showMForm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowMForm(false)}>
          <form onSubmit={saveMatch} className="card max-w-md w-full p-6 space-y-3 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display font-bold text-lg text-teal-950 dark:text-gold-400">
              {editingMatch ? t("تحديث نتيجة المباراة", "Update Match") : t("إضافة مباراة جديدة", "Add Match")}
            </h3>
            <datalist id="rabita-team-names">
              {mergedTeams.map((tm) => <option key={tm.id} value={tm.name} />)}
            </datalist>
            <div className="grid grid-cols-2 gap-2">
              <input list="rabita-team-names" value={mForm.teamA} onChange={(e) => setMForm({ ...mForm, teamA: e.target.value })} required placeholder={t("الفريق الأول", "Team A")} className="field-input text-xs" />
              <input list="rabita-team-names" value={mForm.teamB} onChange={(e) => setMForm({ ...mForm, teamB: e.target.value })} required placeholder={t("الفريق الثاني", "Team B")} className="field-input text-xs" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input type="datetime-local" value={mForm.date} onChange={(e) => setMForm({ ...mForm, date: e.target.value })} className="field-input text-xs" />
              <input value={mForm.location} onChange={(e) => setMForm({ ...mForm, location: e.target.value })} placeholder={t("الملعب", "Field / Venue")} className="field-input text-xs" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input type="number" min="0" value={mForm.scoreA} onChange={(e) => setMForm({ ...mForm, scoreA: e.target.value })} placeholder={t("أهداف 1", "Score A")} className="field-input text-xs" />
              <input type="number" min="0" value={mForm.scoreB} onChange={(e) => setMForm({ ...mForm, scoreB: e.target.value })} placeholder={t("أهداف 2", "Score B")} className="field-input text-xs" />
              <select value={mForm.status} onChange={(e) => setMForm({ ...mForm, status: e.target.value })} className="field-input text-xs">
                <option value="upcoming">{t("قادمة", "Upcoming")}</option>
                <option value="live">{t("مباشر", "Live")}</option>
                <option value="finished">{t("انتهت", "Finished")}</option>
              </select>
            </div>
            <div>
              <label className="field-label">🤝 {t("جائزة الروح الرياضية (اختياري)", "Fair Play Award (optional)")}</label>
              <select value={mForm.fairPlayTeam} onChange={(e) => setMForm({ ...mForm, fairPlayTeam: e.target.value })} className="field-input text-xs">
                <option value="">{t("بدون", "None")}</option>
                {mForm.teamA && <option value={mForm.teamA}>{mForm.teamA}</option>}
                {mForm.teamB && <option value={mForm.teamB}>{mForm.teamB}</option>}
              </select>
            </div>
            <div className="flex gap-2 pt-2">
              <button className="flex-1 bg-teal-900 text-sand-50 py-2.5 rounded-xl font-bold text-sm">{t("حفظ", "Save")}</button>
              <button type="button" onClick={() => setShowMForm(false)} className="px-4 border rounded-xl text-sm">{t("إلغاء", "Cancel")}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );

  if (embedded) return content;
  return (
    <div className="min-h-screen bg-sand-50 dark:bg-[#120B0D] pb-12">
      <TopBar title={t("البطولات — خدمة الرياضة بمصر", "Tournaments — Egypt Sports Coalition")} />
      <main className="max-w-6xl mx-auto px-4 py-6">{content}</main>
    </div>
  );
}
