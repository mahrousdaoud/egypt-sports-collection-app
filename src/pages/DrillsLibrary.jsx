import { useEffect, useState } from "react";
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";
import TopBar from "../components/TopBar";
import { smartUploadFile } from "../lib/fileUtils";

const CATEGORIES = [
  { id: "icebreaker", ar: "🧊 كسر جليد", en: "🧊 Icebreaker" },
  { id: "warmup", ar: "🏃 إحماء", en: "🏃 Warm-up" },
  { id: "team_game", ar: "👥 ألعاب جماعية", en: "👥 Team Game" },
  { id: "football", ar: "⚽ كرة قدم", en: "⚽ Football" },
  { id: "volleyball", ar: "🏐 كرة طائرة", en: "🏐 Volleyball" },
  { id: "spiritual", ar: "📖 لعبة + تأمل روحي", en: "📖 Spiritual + Game" },
];

const STARTER_DRILLS = [
  { title: "سباق التمرير بالأقماع", category: "warmup", duration: "10 دقايق", equipment: "8 أقماع + 2 كرة", rules: "يقف كل فريق في صف، ويجري كل لاعب بالتناوب بين الأقماع ثم يمرر الكرة لزميله. أول فريق يكمّل يكسب.", lesson: "الاعتماد المتبادل والعمل الجماعي في جسد المسيح." },
  { title: "دائرة الأسماء والكورة", category: "icebreaker", duration: "10 دقايق", equipment: "كرة خفيفة", rules: "الكل يقف في دائرة، اللي معاه الكرة يقول اسمه وهواية ويرميها لشخص تاني ويناديه باسمه.", lesson: "قبول كل شخص جديد في الفريق والاهتمام بالآخرين." },
  { title: "تحدي حارس المرمى (بلا أيدي)", category: "football", duration: "15 دقيقة", equipment: "كرة قدم + مرميين صغيرين", rules: "تقسيمة 5 ضد 5 على مرميين صغيرين وبدون لمس الكرة باليد، والفريق اللي يمرر 5 تمريرات متتالية يأخذ نقطة.", lesson: "الالتزام بالقواعد والتعاون بدل الفردية." },
  { title: "شد الحبل الروحي (التوازن)", category: "team_game", duration: "10 دقايق", equipment: "حبل طويل + شريط منتصف", rules: "فريقين متساويين، والتركيز على التزامن والهتاف الموحد مش القوة الفردية فقط.", lesson: "الوحدة تصنع القوة (مزمور 133)." },
  { title: "كرة الطائرة بالبالونة", category: "volleyball", duration: "12 دقيقة", equipment: "2 بالونة + شريط وسط", rules: "ممنوع البالونة تلمس الأرض، وكل لاعب ليه لمسة واحدة فقط قبل ما ينتقل اللعب لزميله.", lesson: "كل واحد فينا ليه دور مهم لا يُستغنى عنه." },
  { title: "الثقة — قائد الطريق", category: "spiritual", duration: "15 دقيقة", equipment: "عصابة عين + أقماع", rules: "ثنائيات: واحد معصوب العين والتاني يوجّهه بالصوت فقط لتجاوز الأقماع بدون لمسها.", lesson: "الإيمان يعني نثق في صوت الرب حتى لو الطريق مش واضح." },
];

export default function DrillsLibrary({ embedded = false }) {
  const { user, profile, isSuperAdmin, isTeamAdmin, isSchoolAdmin } = useAuth();
  const { t, lang } = useSettings();
  const [drills, setDrills] = useState([]);
  const [cat, setCat] = useState("all");
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [file, setFile] = useState(null);
  const [form, setForm] = useState({ title: "", category: "team_game", duration: "", equipment: "", rules: "", lesson: "", videoLink: "" });

  const canManage = isSuperAdmin || isTeamAdmin || isSchoolAdmin;

  useEffect(() => {
    const q = query(collection(db, "drills"), orderBy("createdAt", "desc"));
    return onSnapshot(q, (snap) => setDrills(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
  }, []);

  const seedStarter = async () => {
    if (!confirm(t("إضافة 6 ألعاب وتدريبات جاهزة كبداية للمكتبة؟", "Add 6 starter games?"))) return;
    await Promise.all(
      STARTER_DRILLS.map((d) =>
        addDoc(collection(db, "drills"), {
          ...d,
          videoLink: "",
          imageUrl: "",
          authorId: user?.uid || "",
          authorName: profile?.name || "إدارة الخدمة",
          createdAt: serverTimestamp(),
        })
      )
    );
  };

  const addDrill = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.rules.trim()) return;
    setSaving(true);
    try {
      let imageUrl = "";
      if (file) {
        const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const uploaded = await smartUploadFile(file, `drills/${Date.now()}_${safe}`);
        if (uploaded.isImage) imageUrl = uploaded.url;
      }
      await addDoc(collection(db, "drills"), {
        title: form.title.trim(),
        category: form.category,
        duration: form.duration.trim(),
        equipment: form.equipment.trim(),
        rules: form.rules.trim(),
        lesson: form.lesson.trim(),
        videoLink: form.videoLink.trim(),
        imageUrl,
        authorId: user?.uid || "",
        authorName: profile?.name || "",
        createdAt: serverTimestamp(),
      });
      setForm({ title: "", category: "team_game", duration: "", equipment: "", rules: "", lesson: "", videoLink: "" });
      setFile(null);
      setShowForm(false);
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const catLabel = (id) => {
    const f = CATEGORIES.find((c) => c.id === id);
    return f ? (lang === "ar" ? f.ar : f.en) : id;
  };

  const filtered = drills.filter((d) => {
    if (cat !== "all" && d.category !== cat) return false;
    return `${d.title} ${d.rules} ${d.equipment} ${d.lesson}`.toLowerCase().includes(search.toLowerCase());
  });

  const content = (
    <div className="space-y-5">
      <div className="bg-gradient-to-l from-teal-950 via-teal-900 to-teal-800 text-sand-50 rounded-xl2 p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 shadow-md">
        <div>
          <h2 className="font-display font-extrabold text-xl sm:text-2xl text-gold-400">
            ⚽ {t("مكتبة الألعاب والتدريبات", "Drills & Games Library")}
          </h2>
          <p className="font-body text-xs sm:text-sm text-teal-100/80 mt-1">
            {t("بنك أفكار جاهز للخدام والمدارس: كسر جليد، إحماء، تمارين، وألعاب مرتبطة بتأمل روحي.", "Ready-to-use games, warm-ups, drills, and spiritual object lessons.")}
          </p>
        </div>
        {canManage && (
          <div className="flex gap-2 flex-wrap">
            {drills.length === 0 && (
              <button onClick={seedStarter} className="bg-white/15 hover:bg-white/25 text-sand-50 px-3.5 py-2 rounded-xl text-xs font-bold">
                ✨ {t("تحميل 6 ألعاب جاهزة", "Load 6 Starter Games")}
              </button>
            )}
            <button onClick={() => setShowForm(true)} className="bg-gold-500 text-teal-950 px-4 py-2 rounded-xl text-xs font-bold shadow">
              + {t("إضافة لعبة/تمرين", "Add Drill")}
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("ابحث باسم اللعبة أو الأداة...", "Search games or equipment...")} className="field-input max-w-xs text-xs" />
        <button onClick={() => setCat("all")} className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${cat === "all" ? "bg-teal-900 text-sand-50 border-teal-900" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"}`}>{t("الكل", "All")}</button>
        {CATEGORIES.map((c) => (
          <button key={c.id} onClick={() => setCat(c.id)} className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${cat === c.id ? "bg-gold-500 text-teal-950 border-gold-600" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"}`}>
            {lang === "ar" ? c.ar : c.en}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="card p-10 text-center text-sm opacity-50">{t("لا توجد ألعاب مطابقة.", "No games found.")}</div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filtered.map((d) => (
            <article key={d.id} className="card p-5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-gold-500/20 text-teal-950 dark:text-gold-400 mb-1">
                    {catLabel(d.category)}
                  </span>
                  <h3 className="font-display font-bold text-base text-teal-950 dark:text-gold-400">{d.title}</h3>
                  <p className="text-[11px] opacity-60">
                    {d.duration ? `⏱ ${d.duration}` : ""}{d.duration && d.equipment ? " · " : ""}{d.equipment ? `🧰 ${d.equipment}` : ""}
                  </p>
                </div>
                {canManage && (
                  <button onClick={() => confirm(t("حذف اللعبة؟", "Delete?")) && deleteDoc(doc(db, "drills", d.id))} className="text-bad text-xs font-bold">
                    {t("حذف", "Del")}
                  </button>
                )}
              </div>
              {d.imageUrl && <img src={d.imageUrl} alt={d.title} className="max-h-48 w-full object-contain rounded-xl bg-sand-50 dark:bg-white/5" />}
              <p className="text-xs sm:text-sm font-body leading-6 whitespace-pre-wrap">{d.rules}</p>
              {d.lesson && (
                <div className="bg-teal-900/5 dark:bg-white/5 border-r-2 border-gold-500 px-3 py-2 rounded-lg text-xs">
                  <b className="text-teal-950 dark:text-gold-400">📖 {t("الدرس الروحي:", "Spiritual lesson:")}</b> {d.lesson}
                </div>
              )}
              {d.videoLink && (
                <a href={d.videoLink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-900 dark:text-gold-400 underline">
                  🎬 {t("مشاهدة الشرح / الفيديو", "Watch video")}
                </a>
              )}
            </article>
          ))}
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowForm(false)}>
          <form onSubmit={addDrill} className="card max-w-md w-full p-6 space-y-3 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display font-bold text-lg text-teal-950 dark:text-gold-400">{t("إضافة لعبة أو تدريب", "Add Drill / Game")}</h3>
            <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required placeholder={t("اسم اللعبة", "Game name")} className="field-input" />
            <div className="grid grid-cols-2 gap-2">
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="field-input text-xs">
                {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{lang === "ar" ? c.ar : c.en}</option>)}
              </select>
              <input value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })} placeholder={t("المدة (مثال: 10 دقايق)", "Duration")} className="field-input text-xs" />
            </div>
            <input value={form.equipment} onChange={(e) => setForm({ ...form, equipment: e.target.value })} placeholder={t("الأدوات المطلوبة (أقماع، كورة...)", "Equipment needed")} className="field-input text-xs" />
            <textarea rows={3} value={form.rules} onChange={(e) => setForm({ ...form, rules: e.target.value })} required placeholder={t("شرح خطوات اللعبة وقواعدها...", "How to play...")} className="field-input resize-none text-xs" />
            <input value={form.lesson} onChange={(e) => setForm({ ...form, lesson: e.target.value })} placeholder={t("الهدف / الدرس الروحي (اختياري)", "Spiritual takeaway (optional)")} className="field-input text-xs" />
            <input type="url" dir="ltr" value={form.videoLink} onChange={(e) => setForm({ ...form, videoLink: e.target.value })} placeholder="https://youtube.com/..." className="field-input text-xs" />
            <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-xs w-full" />
            <div className="flex gap-2 pt-1">
              <button disabled={saving} className="flex-1 bg-teal-900 text-sand-50 py-2.5 rounded-xl font-bold text-sm">{saving ? t("جاري الحفظ...", "Saving...") : t("حفظ", "Save")}</button>
              <button type="button" onClick={() => setShowForm(false)} className="px-4 border rounded-xl text-sm">{t("إلغاء", "Cancel")}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );

  if (embedded) return content;
  return (
    <div className="min-h-screen bg-sand-50 dark:bg-[#120B0D] pb-12">
      <TopBar title={t("مكتبة الألعاب — خدمة الرياضة بمصر", "Drills Library — Egypt Sports Coalition")} />
      <main className="max-w-6xl mx-auto px-4 py-6">{content}</main>
    </div>
  );
}
