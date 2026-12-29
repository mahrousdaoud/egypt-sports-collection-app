import { useEffect, useState } from "react";
import { addDoc, collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, updateDoc, where } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";

const QUICK_TASKS = [
  "⚽ كورة وأدوات",
  "💧 مياه وضيافة",
  "📸 تصوير",
  "🎽 تحكيم",
  "📋 تنظيم",
  "🙏 صلاة وبداية",
  "🎵 ترانيم",
];

/**
 * قائمة توزيع مهام اللقاء/الحدث — الأدمن يضيف المهام وأي عضو يحجز المهمة بضغطة واحدة
 */
export default function MeetingTasks({ meetingId, meetingTitle = "" }) {
  const { user, profile, isSuperAdmin, isTeamAdmin, isSchoolAdmin } = useAuth();
  const { t } = useSettings();
  const [tasks, setTasks] = useState([]);
  const [open, setOpen] = useState(false);
  const [newTask, setNewTask] = useState("");
  const canManage = isSuperAdmin || isTeamAdmin || isSchoolAdmin;

  useEffect(() => {
    if (!meetingId) return;
    const q = query(collection(db, "meetingTasks"), where("meetingId", "==", meetingId));
    return onSnapshot(q, (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
      setTasks(list);
    });
  }, [meetingId]);

  const addTask = async (title) => {
    const clean = (title || newTask).trim();
    if (!clean) return;
    await addDoc(collection(db, "meetingTasks"), {
      meetingId,
      meetingTitle,
      title: clean,
      assigneeId: null,
      assigneeName: "",
      assigneePhoto: "",
      createdAt: serverTimestamp(),
    });
    setNewTask("");
  };

  const toggleClaim = async (task) => {
    if (!user) return;
    const isMine = task.assigneeId === user.uid;
    if (task.assigneeId && !isMine && !canManage) return;
    await updateDoc(doc(db, "meetingTasks", task.id), {
      assigneeId: isMine || (task.assigneeId && canManage) ? null : user.uid,
      assigneeName: isMine || (task.assigneeId && canManage) ? "" : (profile?.name || user.displayName || "عضو"),
      assigneePhoto: isMine || (task.assigneeId && canManage) ? "" : (profile?.photoURL || ""),
    }).catch(() => {});
  };

  const removeTask = async (task) => {
    await deleteDoc(doc(db, "meetingTasks", task.id));
  };

  if (!tasks.length && !canManage) return null;

  return (
    <div className="mt-2 pt-2 border-t border-ink/5 dark:border-white/10">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="text-[11px] font-body font-bold text-teal-900 dark:text-gold-400 flex items-center gap-1"
      >
        📋 {open ? t("إخفاء مهام اليوم", "Hide tasks") : t(`توزيع المهام (${tasks.filter((x) => x.assigneeId).length}/${tasks.length})`, `Volunteer tasks (${tasks.filter((x) => x.assigneeId).length}/${tasks.length})`)}
      </button>

      {open && (
        <div className="mt-2 space-y-2 bg-sand-50 dark:bg-white/5 rounded-xl p-3 border border-ink/5 dark:border-white/10">
          {tasks.length === 0 ? (
            <p className="text-[11px] opacity-55">{t("لم تُضف مهام لهذا اللقاء بعد.", "No tasks yet.")}</p>
          ) : (
            <ul className="space-y-1.5">
              {tasks.map((tk) => {
                const isMine = tk.assigneeId === user?.uid;
                const takenByOther = tk.assigneeId && !isMine;
                return (
                  <li key={tk.id} className="flex items-center justify-between gap-2 bg-white dark:bg-[#1E1417] rounded-lg px-2.5 py-1.5 border border-ink/5 dark:border-white/10 text-xs">
                    <div className="min-w-0">
                      <p className="font-bold truncate">{tk.title}</p>
                      {tk.assigneeName && (
                        <p className="text-[10px] text-good font-bold truncate">✓ {tk.assigneeName}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={takenByOther && !canManage}
                        onClick={() => toggleClaim(tk)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition ${
                          isMine
                            ? "bg-gold-500 text-teal-950"
                            : takenByOther
                              ? canManage
                                ? "bg-bad/10 text-bad"
                                : "bg-sand-100 dark:bg-white/10 opacity-50 cursor-not-allowed"
                              : "bg-teal-900 text-sand-50"
                        }`}
                      >
                        {isMine
                          ? t("إلغاء مهمتي", "Release")
                          : takenByOther
                            ? (canManage ? t("فك الحجز", "Clear") : t("محجوزة", "Taken"))
                            : `🤚 ${t("هقوم بيها", "I'll do it")}`}
                      </button>
                      {canManage && (
                        <button type="button" onClick={() => removeTask(tk)} className="text-bad text-[11px] font-bold px-1">
                          ✕
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {canManage && (
            <div className="space-y-1.5 pt-1 border-t border-ink/5 dark:border-white/10">
              <div className="flex flex-wrap gap-1">
                {QUICK_TASKS.map((qt) => (
                  <button
                    key={qt}
                    type="button"
                    onClick={() => addTask(qt)}
                    className="text-[10px] px-2 py-0.5 rounded-full bg-white dark:bg-[#1E1417] border border-ink/10 dark:border-white/10 hover:border-gold-500"
                  >
                    + {qt}
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                <input
                  value={newTask}
                  onChange={(e) => setNewTask(e.target.value)}
                  placeholder={t("أو اكتب مهمة مخصصة...", "Custom task...")}
                  className="field-input text-xs py-1 flex-1"
                />
                <button
                  type="button"
                  onClick={() => addTask()}
                  className="bg-teal-900 text-sand-50 px-3 py-1 rounded-lg text-xs font-bold"
                >
                  {t("إضافة", "Add")}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
