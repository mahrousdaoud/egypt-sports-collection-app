import { useEffect, useState } from "react";
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";
import TopBar from "../components/TopBar";
import ReactionBar from "../components/ReactionBar";
import { smartUploadFile } from "../lib/fileUtils";

export default function Memories({ embedded = false }) {
  const { user, profile, isSuperAdmin, isTeamAdmin } = useAuth();
  const { t } = useSettings();
  const [albums, setAlbums] = useState([]);
  const [photos, setPhotos] = useState([]);
  const [activeAlbumId, setActiveAlbumId] = useState("");
  const [showAlbumForm, setShowAlbumForm] = useState(false);
  const [showPhotoForm, setShowPhotoForm] = useState(false);
  const [lightbox, setLightbox] = useState(null);
  const [saving, setSaving] = useState(false);
  const [file, setFile] = useState(null);
  const [aForm, setAForm] = useState({ title: "", year: String(new Date().getFullYear()), description: "" });
  const [pForm, setPForm] = useState({ caption: "", externalUrl: "" });

  const canManageAlbums = isSuperAdmin || isTeamAdmin;

  useEffect(() => {
    const u1 = onSnapshot(query(collection(db, "memoryAlbums"), orderBy("createdAt", "desc")), (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setAlbums(list);
      if (list.length && !activeAlbumId) setActiveAlbumId(list[0].id);
    });
    const u2 = onSnapshot(query(collection(db, "memoryPhotos"), orderBy("createdAt", "desc")), (snap) => {
      setPhotos(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return () => { u1(); u2(); };
  }, []);

  const currentAlbum = albums.find((a) => a.id === activeAlbumId) || albums[0] || null;
  const albumPhotos = currentAlbum ? photos.filter((p) => p.albumId === currentAlbum.id) : [];

  const createAlbum = async (e) => {
    e.preventDefault();
    if (!aForm.title.trim()) return;
    const docRef = await addDoc(collection(db, "memoryAlbums"), {
      title: aForm.title.trim(),
      year: aForm.year.trim() || String(new Date().getFullYear()),
      description: aForm.description.trim(),
      createdBy: profile?.name || "",
      createdAt: serverTimestamp(),
    });
    setActiveAlbumId(docRef.id);
    setAForm({ title: "", year: String(new Date().getFullYear()), description: "" });
    setShowAlbumForm(false);
  };

  const deleteAlbum = async (al) => {
    if (!confirm(t(`حذف الألبوم "${al.title}" وكل صوره؟`, `Delete album "${al.title}" and all photos?`))) return;
    const linked = photos.filter((p) => p.albumId === al.id);
    await Promise.all([
      ...linked.map((p) => deleteDoc(doc(db, "memoryPhotos", p.id)).catch(() => {})),
      deleteDoc(doc(db, "memoryAlbums", al.id)),
    ]);
    setActiveAlbumId("");
  };

  const addPhoto = async (e) => {
    e.preventDefault();
    if (!currentAlbum || (!file && !pForm.externalUrl.trim())) return;
    setSaving(true);
    try {
      let imageUrl = pForm.externalUrl.trim();
      if (file) {
        const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const uploaded = await smartUploadFile(file, `memories/${currentAlbum.id}/${Date.now()}_${safe}`);
        imageUrl = uploaded.url;
      }
      await addDoc(collection(db, "memoryPhotos"), {
        albumId: currentAlbum.id,
        imageUrl,
        caption: pForm.caption.trim(),
        authorId: user?.uid || "",
        authorName: profile?.name || "",
        reactions: {},
        reactionNames: {},
        createdAt: serverTimestamp(),
      });
      setFile(null);
      setPForm({ caption: "", externalUrl: "" });
      setShowPhotoForm(false);
    } catch (err) {
      alert(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleReaction = async (photo, emoji) => {
    if (!user) return;
    const reactions = { ...(photo.reactions || {}) };
    const reactionNames = { ...(photo.reactionNames || {}) };
    const set = new Set(reactions[emoji] || []);
    if (set.has(user.uid)) set.delete(user.uid);
    else set.add(user.uid);
    reactions[emoji] = Array.from(set);
    reactionNames[user.uid] = {
      name: profile?.name || user.displayName || "عضو",
      photoURL: profile?.photoURL || "",
      teamName: profile?.teamName || "",
    };
    await updateDoc(doc(db, "memoryPhotos", photo.id), { reactions, reactionNames }).catch(() => {});
  };

  const content = (
    <div className="space-y-5">
      <div className="bg-gradient-to-l from-teal-950 via-teal-900 to-teal-800 text-sand-50 rounded-xl2 p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 shadow-md">
        <div>
          <h2 className="font-display font-extrabold text-xl sm:text-2xl text-gold-400">
            📸 {t("ألبوم ذكريات الخدمة", "Ministry Memories Album")}
          </h2>
          <p className="font-body text-xs sm:text-sm text-teal-100/80 mt-1">
            {t("صور البطولات والمؤتمرات واللقاءات محفوظة ومنظمة بدل ما تضيع في الشات.", "Photos from tournaments, camps, and meetings organized by event & year.")}
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {canManageAlbums && (
            <button onClick={() => setShowAlbumForm(true)} className="bg-gold-500 text-teal-950 px-3.5 py-2 rounded-xl text-xs font-bold shadow">
              + {t("ألبوم جديد", "New Album")}
            </button>
          )}
          {currentAlbum && (
            <button onClick={() => setShowPhotoForm(true)} className="bg-white/15 hover:bg-white/25 text-sand-50 px-3.5 py-2 rounded-xl text-xs font-bold">
              📷 {t("إضافة صورة", "Add Photo")}
            </button>
          )}
        </div>
      </div>

      {albums.length === 0 ? (
        <div className="card p-10 text-center space-y-2">
          <p className="text-3xl">📸</p>
          <p className="text-sm opacity-50">{t("لا توجد ألبومات بعد.", "No albums yet.")}</p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {albums.map((al) => (
              <div key={al.id} className="flex items-center gap-1">
                <button
                  onClick={() => setActiveAlbumId(al.id)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition ${
                    currentAlbum?.id === al.id
                      ? "bg-teal-900 text-sand-50 border-teal-900"
                      : "bg-white dark:bg-[#1E1417] border-ink/10 dark:border-white/10"
                  }`}
                >
                  📁 {al.title} ({al.year}) · {photos.filter((p) => p.albumId === al.id).length}
                </button>
                {canManageAlbums && currentAlbum?.id === al.id && (
                  <button onClick={() => deleteAlbum(al)} className="text-bad text-xs font-bold px-1.5">✕</button>
                )}
              </div>
            ))}
          </div>

          {currentAlbum?.description && (
            <p className="text-xs font-body opacity-70">{currentAlbum.description}</p>
          )}

          {albumPhotos.length === 0 ? (
            <div className="card p-8 text-center text-xs opacity-50">{t("الألبوم فاضي — أضف أول صورة!", "No photos yet — add the first one!")}</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {albumPhotos.map((ph) => (
                <figure key={ph.id} className="card overflow-hidden flex flex-col">
                  <button type="button" onClick={() => setLightbox(ph)} className="bg-sand-50 dark:bg-white/5 h-56 overflow-hidden">
                    <img src={ph.imageUrl} alt={ph.caption || ""} className="w-full h-full object-cover hover:scale-105 transition duration-300" />
                  </button>
                  <figcaption className="p-3 space-y-2 flex-1 flex flex-col justify-between">
                    <div>
                      {ph.caption && <p className="text-xs font-body font-bold">{ph.caption}</p>}
                      <p className="text-[10px] opacity-55">{ph.authorName}</p>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <ReactionBar
                        reactions={ph.reactions}
                        reactionNames={ph.reactionNames}
                        emojis={["❤️", "🔥", "👏"]}
                        currentUserId={user?.uid}
                        onToggle={(em) => toggleReaction(ph, em)}
                        compact
                      />
                      {(ph.authorId === user?.uid || canManageAlbums) && (
                        <button onClick={() => confirm(t("حذف الصورة؟", "Delete photo?")) && deleteDoc(doc(db, "memoryPhotos", ph.id))} className="text-[10px] text-bad font-bold">
                          {t("حذف", "Del")}
                        </button>
                      )}
                    </div>
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
        </>
      )}

      {lightbox && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4" onClick={() => setLightbox(null)}>
          <div className="max-w-3xl w-full space-y-3 text-center" onClick={(e) => e.stopPropagation()}>
            <img src={lightbox.imageUrl} alt="" className="max-h-[80vh] mx-auto rounded-xl object-contain" />
            {lightbox.caption && <p className="text-white text-sm font-body">{lightbox.caption}</p>}
            <button onClick={() => setLightbox(null)} className="bg-white/20 text-white px-4 py-1.5 rounded-xl text-xs font-bold">
              {t("إغلاق ✕", "Close ✕")}
            </button>
          </div>
        </div>
      )}

      {showAlbumForm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowAlbumForm(false)}>
          <form onSubmit={createAlbum} className="card max-w-md w-full p-6 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display font-bold text-lg text-teal-950 dark:text-gold-400">{t("إنشاء ألبوم ذكريات", "New Album")}</h3>
            <input value={aForm.title} onChange={(e) => setAForm({ ...aForm, title: e.target.value })} required placeholder={t("مثال: مؤتمر الصيف 2026", "e.g., Summer Camp 2026")} className="field-input" />
            <input value={aForm.year} onChange={(e) => setAForm({ ...aForm, year: e.target.value })} placeholder={t("السنة", "Year")} className="field-input" />
            <textarea rows={2} value={aForm.description} onChange={(e) => setAForm({ ...aForm, description: e.target.value })} placeholder={t("وصف قصير (اختياري)", "Short note (optional)")} className="field-input resize-none" />
            <div className="flex gap-2">
              <button className="flex-1 bg-gold-500 text-teal-950 py-2.5 rounded-xl font-bold text-sm">{t("إنشاء", "Create")}</button>
              <button type="button" onClick={() => setShowAlbumForm(false)} className="px-4 border rounded-xl text-sm">{t("إلغاء", "Cancel")}</button>
            </div>
          </form>
        </div>
      )}

      {showPhotoForm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowPhotoForm(false)}>
          <form onSubmit={addPhoto} className="card max-w-md w-full p-6 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display font-bold text-lg text-teal-950 dark:text-gold-400">{t(`إضافة صورة إلى "${currentAlbum?.title}"`, "Add Photo")}</h3>
            <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-xs w-full" />
            <input type="url" dir="ltr" value={pForm.externalUrl} onChange={(e) => setPForm({ ...pForm, externalUrl: e.target.value })} placeholder={t("أو رابط صورة خارجي (https://...)", "Or image URL")} className="field-input text-xs" />
            <input value={pForm.caption} onChange={(e) => setPForm({ ...pForm, caption: e.target.value })} placeholder={t("تعليق على الصورة (اختياري)", "Caption (optional)")} className="field-input text-xs" />
            <div className="flex gap-2">
              <button disabled={saving} className="flex-1 bg-teal-900 text-sand-50 py-2.5 rounded-xl font-bold text-sm">{saving ? t("جاري الرفع...", "Uploading...") : t("حفظ الصورة", "Save Photo")}</button>
              <button type="button" onClick={() => setShowPhotoForm(false)} className="px-4 border rounded-xl text-sm">{t("إلغاء", "Cancel")}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );

  if (embedded) return content;
  return (
    <div className="min-h-screen bg-sand-50 dark:bg-[#120B0D] pb-12">
      <TopBar title={t("ألبوم الذكريات — خدمة الرياضة بمصر", "Memories — Egypt Sports Coalition")} />
      <main className="max-w-6xl mx-auto px-4 py-6">{content}</main>
    </div>
  );
}
