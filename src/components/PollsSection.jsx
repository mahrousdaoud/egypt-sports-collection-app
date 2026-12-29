import { useEffect, useState } from "react";
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";
import { sendAppNotification } from "../lib/notifications";

export default function PollsSection() {
  const { user, profile, mergedTeams, isSuperAdmin, isTeamAdmin, isSchoolAdmin } = useAuth();
  const { t } = useSettings();
  const [polls, setPolls] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [scope, setScope] = useState("all");
  const [saving, setSaving] = useState(false);

  const canCreate = isSuperAdmin || isTeamAdmin || isSchoolAdmin;

  useEffect(() => {
    if (!user || !profile) return;
    const q = query(collection(db, "polls"), orderBy("createdAt", "desc"));
    return onSnapshot(q, (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((p) => !p.teamId || p.teamId === "all" || p.teamId === profile.teamId || isSuperAdmin);
      setPolls(list);
    });
  }, [user, profile?.teamId, isSuperAdmin]);

  const addOption = () => {
    if (options.length < 6) setOptions([...options, ""]);
  };

  const createPoll = async (e) => {
    e.preventDefault();
    const cleanOpts = options.map((o) => o.trim()).filter(Boolean);
    if (!question.trim() || cleanOpts.length < 2) return;
    setSaving(true);
    try {
      const targetTeam = scope === "all" ? null : mergedTeams.find((tm) => tm.id === scope);
      await addDoc(collection(db, "polls"), {
        question: question.trim(),
        options: cleanOpts,
        votes: {}, // { [userId]: optionIndex }
        teamId: scope === "all" ? "all" : (targetTeam?.id || scope),
        teamName: scope === "all" ? "كل الفرق" : (targetTeam?.name || ""),
        closed: false,
        authorId: user.uid,
        authorName: profile?.name || "",
        createdAt: serverTimestamp(),
      });
      await sendAppNotification({
        title: `📊 استطلاع رأي جديد من ${profile?.name || "الإدارة"}`,
        body: question.trim().slice(0, 100),
        targetTeamId: scope === "all" ? "all" : (targetTeam?.id || scope),
        targetTeamName: scope === "all" ? "كل الفرق" : (targetTeam?.name || ""),
        type: "poll",
        link: "/?tab=community",
        createdBy: profile?.name || "",
      });
      setQuestion("");
      setOptions(["", ""]);
      setShowForm(false);
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const vote = async (poll, optionIdx) => {
    if (!user || poll.closed) return;
    await updateDoc(doc(db, "polls", poll.id), {
      [`votes.${user.uid}`]: optionIdx,
    }).catch(() => {});
  };

  const toggleClose = async (poll) => {
    await updateDoc(doc(db, "polls", poll.id), { closed: !poll.closed }).catch(() => {});
  };

  const removePoll = async (poll) => {
    if (!confirm(t("حذف الاستطلاع ده؟", "Delete this poll?"))) return;
    await deleteDoc(doc(db, "polls", poll.id));
  };

  if (!polls.length && !canCreate) return null;

  return (
    <section className="card p-5 space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h3 className="font-display font-bold text-teal-950 dark:text-gold-400">
            📊 {t("استطلاعات الرأي السريعة", "Quick Polls")}
          </h3>
          <p className="text-xs font-body opacity-60">
            {t("صوّت بضغطة واحدة في قرارات الفريق واللقاءات.", "Vote on team and meeting decisions.")}
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowForm((s) => !s)}
            className="bg-gold-500 text-teal-950 px-3.5 py-1.5 rounded-xl text-xs font-bold shadow-sm"
          >
            {showForm ? t("إغلاق", "Close") : `+ ${t("استطلاع جديد", "New Poll")}`}
          </button>
        )}
      </div>

      {showForm && canCreate && (
        <form onSubmit={createPoll} className="bg-sand-50 dark:bg-white/5 p-4 rounded-xl border border-ink/5 dark:border-white/10 space-y-3">
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            required
            placeholder={t("مثال: ميعاد اللقاء الجاي إيه الأنسب؟", "e.g., Best day for next meeting?")}
            className="field-input text-sm"
          />
          <div className="space-y-2">
            {options.map((opt, idx) => (
              <div key={idx} className="flex gap-2">
                <input
                  value={opt}
                  onChange={(e) => setOptions(options.map((o, i) => (i === idx ? e.target.value : o)))}
                  placeholder={t(`اختيار ${idx + 1}`, `Option ${idx + 1}`)}
                  required={idx < 2}
                  className="field-input text-xs py-1.5"
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setOptions(options.filter((_, i) => i !== idx))}
                    className="text-bad text-xs font-bold px-2"
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
            {options.length < 6 && (
              <button type="button" onClick={addOption} className="text-xs font-bold text-teal-900 dark:text-gold-400">
                + {t("إضافة اختيار آخر", "Add option")}
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <select value={scope} onChange={(e) => setScope(e.target.value)} className="field-input text-xs py-1.5 w-auto">
              <option value="all">📢 {t("كل الفرق", "All Teams")}</option>
              {mergedTeams.map((tm) => <option key={tm.id} value={tm.id}>⚽ {tm.name}</option>)}
            </select>
            <button disabled={saving} className="bg-teal-900 text-sand-50 px-4 py-2 rounded-xl text-xs font-bold">
              {saving ? t("جاري النشر...", "Publishing...") : t("نشر الاستطلاع", "Publish Poll")}
            </button>
          </div>
        </form>
      )}

      <div className="space-y-3">
        {polls.map((p) => {
          const votesMap = p.votes || {};
          const totalVotes = Object.keys(votesMap).length;
          const myVote = votesMap[user?.uid];
          const canManage = p.authorId === user?.uid || isSuperAdmin;
          return (
            <div key={p.id} className="bg-sand-50 dark:bg-white/5 rounded-xl p-4 border border-ink/5 dark:border-white/10 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-display font-bold text-sm text-teal-950 dark:text-gold-400">{p.question}</p>
                  <p className="text-[10px] opacity-55">
                    {p.authorName} · {p.teamName || t("كل الفرق", "All Teams")} · {totalVotes} {t("صوت", "votes")}
                    {p.closed && ` · 🔒 ${t("مغلق", "Closed")}`}
                  </p>
                </div>
                {canManage && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button type="button" onClick={() => toggleClose(p)} className="text-[11px] font-bold text-teal-900 dark:text-gold-400">
                      {p.closed ? t("فتح", "Open") : t("إغلاق", "Close")}
                    </button>
                    <button type="button" onClick={() => removePoll(p)} className="text-[11px] font-bold text-bad">
                      {t("حذف", "Del")}
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                {(p.options || []).map((opt, idx) => {
                  const count = Object.values(votesMap).filter((v) => v === idx).length;
                  const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                  const selected = myVote === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={p.closed}
                      onClick={() => vote(p, idx)}
                      className={`w-full text-start relative overflow-hidden rounded-xl border px-3 py-2 text-xs font-body transition ${
                        selected
                          ? "border-gold-500 bg-gold-500/10 font-bold"
                          : "border-ink/10 dark:border-white/10 bg-white dark:bg-[#1E1417] hover:border-teal-900/40"
                      }`}
                    >
                      <div
                        className={`absolute inset-y-0 ${selected ? "bg-gold-500/25" : "bg-teal-900/10 dark:bg-white/10"} transition-all`}
                        style={{ width: `${pct}%`, insetInlineStart: 0 }}
                      />
                      <div className="relative flex items-center justify-between gap-2">
                        <span>{selected ? "✓ " : ""}{opt}</span>
                        <span className="font-bold opacity-80 shrink-0">{pct}% ({count})</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
        {polls.length === 0 && (
          <p className="text-xs opacity-45 text-center py-2">{t("لا توجد استطلاعات حالياً.", "No polls yet.")}</p>
        )}
      </div>
    </section>
  );
}
