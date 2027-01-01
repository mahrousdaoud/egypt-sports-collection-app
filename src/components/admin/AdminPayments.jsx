import { useEffect, useState } from "react";
import { collection, doc, onSnapshot, orderBy, query, updateDoc, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { useAuth } from "../../context/AuthContext";
import { useSettings } from "../../context/AppSettingsContext";

const MONTH_AR = ["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"];
const MONTH_EN = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const yearMonths = (y) => Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, "0")}`);

export default function AdminPayments() {
  const { isSuperAdmin, adminTeamIds, adminSchoolIds, pledgeOfficerTeamIds, mergedTeams } = useAuth();
  const { t, lang } = useSettings();
  const [students, setStudents] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [year, setYear] = useState(new Date().getFullYear());
  const [teamFilter, setTeamFilter] = useState("");
  const [cashInput, setCashInput] = useState("");
  const [instapayInput, setInstapayInput] = useState("");

  const allowedTeamIds = Array.from(new Set([...adminTeamIds, ...pledgeOfficerTeamIds]));

  useEffect(() => {
    const done = (s) => {
      const x = s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((m) => !m.blocked && m.approvalStatus !== "rejected");
      setStudents(x);
      setSelectedId((p) => p || x[0]?.id || "");
    };
    if (isSuperAdmin) return onSnapshot(query(collection(db, "students"), orderBy("name", "asc")), done);
    if (allowedTeamIds.length > 0) return onSnapshot(query(collection(db, "students"), where("teamId", "in", allowedTeamIds.slice(0, 10))), done);
    if (adminSchoolIds.length > 0) return onSnapshot(query(collection(db, "students"), where("schoolId", "in", adminSchoolIds.slice(0, 10))), done);
  }, [isSuperAdmin, allowedTeamIds.join(","), adminSchoolIds.join(",")]);

  const activeTeamId = teamFilter || (isSuperAdmin ? mergedTeams[0]?.id : allowedTeamIds[0]);
  const activeTeam = mergedTeams.find((tm) => tm.id === activeTeamId);

  useEffect(() => {
    setCashInput(activeTeam?.cashNumber || "");
    setInstapayInput(activeTeam?.instapayAddress || "");
  }, [activeTeam?.id, activeTeam?.cashNumber, activeTeam?.instapayAddress]);

  const savePaymentInfo = async () => {
    if (!activeTeam) return;
    await updateDoc(doc(db, "teams", activeTeam.id), {
      cashNumber: cashInput.trim(),
      instapayAddress: instapayInput.trim(),
    }).catch((err) => alert(err.message));
    alert(t("تم حفظ بيانات الدفع ✓", "Payment info saved ✓"));
  };

  const visible = students.filter((s) => !teamFilter || s.teamId === teamFilter);
  const selected = visible.find((s) => s.id === selectedId) || visible[0];
  const months = yearMonths(year);
  const paid = new Set(selected?.paidMonths || []);
  const monthNames = lang === "ar" ? MONTH_AR : MONTH_EN;

  const toggle = async (m) => {
    if (!selected) return;
    const x = new Set(selected.paidMonths || []);
    x.has(m) ? x.delete(m) : x.add(m);
    await updateDoc(doc(db, "students", selected.id), { paidMonths: [...x] });
  };

  return (
    <div className="space-y-5">
      {/* رقم الكاش وإنستا باي الخاص بالفريق */}
      {activeTeam && (
        <div className="card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display font-bold text-teal-950 dark:text-gold-400">
              💳 {t(`أرقام دفع التعهد — فريق ${activeTeam.name}`, `Payment Info — ${activeTeam.name}`)}
            </h3>
            {(isSuperAdmin || allowedTeamIds.length > 1) && (
              <select value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)} className="field-input w-auto text-xs py-1.5">
                <option value="">{t("كل الفرق المتاحة", "All allowed teams")}</option>
                {mergedTeams.filter((tm) => isSuperAdmin || allowedTeamIds.includes(tm.id)).map((tm) => (
                  <option key={tm.id} value={tm.id}>{tm.name}</option>
                ))}
              </select>
            )}
          </div>
          <div className="grid sm:grid-cols-3 gap-2.5 items-end">
            <div>
              <label className="text-xs font-body font-bold block mb-1">{t("رقم فودافون كاش / كاش", "Cash Number")}</label>
              <input dir="ltr" value={cashInput} onChange={(e) => setCashInput(e.target.value)} placeholder="01xxxxxxxxx" className="field-input text-xs py-2" />
            </div>
            <div>
              <label className="text-xs font-body font-bold block mb-1">{t("إنستا باي (InstaPay)", "InstaPay")}</label>
              <input dir="ltr" value={instapayInput} onChange={(e) => setInstapayInput(e.target.value)} placeholder="user@instapay" className="field-input text-xs py-2" />
            </div>
            <button onClick={savePaymentInfo} className="bg-teal-900 text-sand-50 py-2 rounded-xl text-xs font-body font-bold">
              {t("حفظ أرقام الدفع", "Save Payment Info")}
            </button>
          </div>
        </div>
      )}

      <div className="grid md:grid-cols-3 gap-5">
        <div className="card p-4 h-fit">
          <h3 className="font-display font-bold text-teal-950 dark:text-gold-400 mb-3">{t("أعضاء الفريق", "Members")} ({visible.length})</h3>
          <ul className="space-y-1 max-h-96 overflow-y-auto">
            {visible.map((s) => (
              <li key={s.id}>
                <button
                  onClick={() => setSelectedId(s.id)}
                  className={`w-full text-right px-3 py-2 rounded-lg text-sm font-body transition ${
                    selected?.id === s.id ? "bg-teal-900 text-sand-50 font-bold" : "hover:bg-sand-100 dark:hover:bg-white/5"
                  }`}
                >
                  {s.name}
                  <span className="text-[11px] opacity-70 block">{s.teamName} · {(s.paidMonths || []).length} {t("شهر", "mo")}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="md:col-span-2 card p-5">
          {selected ? (
            <>
              <div className="flex justify-between items-center">
                <div>
                  <h3 className="font-display font-bold text-teal-950 dark:text-gold-400">{selected.name}</h3>
                  <p className="text-xs text-ink/50 dark:text-sand-100/50 font-body">{selected.teamName}</p>
                </div>
                <div className="flex gap-2 items-center">
                  <button onClick={() => setYear((y) => y - 1)} className="px-2.5 py-1 border rounded-lg">‹</button>
                  <span className="font-body text-sm font-bold">{year}</span>
                  <button onClick={() => setYear((y) => y + 1)} className="px-2.5 py-1 border rounded-lg">›</button>
                </div>
              </div>
              <p className="text-xs text-ink/50 dark:text-sand-100/50 font-body my-4">
                {t("التعهد المدفوع:", "Paid:")} <b>{months.filter((m) => paid.has(m)).length}</b> / 12
              </p>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {months.map((m, i) => (
                  <button
                    key={m}
                    onClick={() => toggle(m)}
                    className={`px-2 py-2.5 rounded-lg text-xs font-body font-bold border transition ${
                      paid.has(m) ? "bg-good/15 border-good text-good" : "bg-bad/5 border-bad/30 text-bad"
                    }`}
                  >
                    {paid.has(m) ? "✓ " : ""}{monthNames[i]}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="text-ink/40 font-body">{t("اختر عضو", "Select a member")}</p>
          )}
        </div>
      </div>
    </div>
  );
}
