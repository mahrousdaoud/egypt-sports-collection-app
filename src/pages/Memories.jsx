import { useEffect, useState } from "react";
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";
import TopBar from "../components/TopBar";
import ReactionBar from "../components/ReactionBar";
import { detectFileType, smartUploadFile } from "../lib/fileUtils";

function parseMediaSource(url = "", explicitType = "") {
  const clean = String(url || "").trim();
  if (!clean) return { kind: "none", src: "" };

  // YouTube (watch?v=, youtu.be/, shorts/, embed/)
  const ytMatch = clean.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{6,})/);
  if (ytMatch) {
    return { kind: "iframe", isVideo: true, src: `https://www.youtube.com/embed/${ytMatch[1]}` };
  }

  // Google Drive file link -> preview iframe
  const driveMatch = clean.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([a-zA-Z0-9_-]+)/);
  if (driveMatch) {
    return { kind: "iframe", isVideo: true, src: `https://drive.google.com/file/d/${driveMatch[1]}/preview` };
  }

  // Inline video data URL أو رابط فيديو مباشر
  if (
    explicitType === "video" ||
    clean.startsWith("data:video/") ||
    /\.(mp4|mov|webm|m4v|avi|mkv|3gp)(\?|$)/i.test(clean)
  ) {
    return { kind: "video", isVideo: true, src: clean };
  }

  return { kind: "image", isVideo: false, src: clean };
}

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
  const [files, setFiles] = useState([]);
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
    if (!confirm(t(`حذف الألبوم "${al.title}" وكل محتوياته؟`, `Delete album "${al.title}" and all items?`))) return;
    const linked = photos.filter((p) => p.albumId === al.id);
    await Promise.all([
      ...linked.map((p) => deleteDoc(doc(db, "memoryPhotos", p.id)).catch(() => {})),
      deleteDoc(doc(db, "memoryAlbums", al.id)),
    ]);
    setActiveAlbumId("");
  };

  const handleFilePick = (e) => {
    const selected = Array.from(e.target.files || []);
    setFiles(selected);
  };

  const addMedia = async (e) => {
    e.preventDefault();
    if (!currentAlbum || (!files.length && !pForm.externalUrl.trim())) return;
    setSaving(true);
    try {
      if (files.length > 0) {
        for (const f of files) {
          const safe = f.name.replace(/[^a-zA-Z0-9._-]/g, "_");
          const uploaded = await smartUploadFile(f, `memories/${currentAlbum.id}/${Date.now()}_${safe}`);
          const mediaType = uploaded.isVideo || detectFileType(f.name, f.type) === "video" ? "video" : "image";
          await addDoc(collection(db, "memoryPhotos"), {
            albumId: currentAlbum.id,
            imageUrl: uploaded.url,
            mediaType,
            fileName: uploaded.fileName || f.name,
            caption: pForm.caption.trim(),
            authorId: user?.uid || "",
            authorName: profile?.name || "",
            reactions: {},
            reactionNames: {},
            createdAt: serverTimestamp(),
          });
        }
      } else {
        const ext = pForm.externalUrl.trim();
        const parsed = parseMediaSource(ext);
        await addDoc(collection(db, "memoryPhotos"), {
          albumId: currentAlbum.id,
          imageUrl: ext,
          mediaType: parsed.isVideo ? "video" : "image",
          caption: pForm.caption.trim(),
          authorId: user?.uid || "",
          authorName: profile?.name || "",
          reactions: {},
          reactionNames: {},
          createdAt: serverTimestamp(),
        });
      }
      setFiles([]);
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

  const hasLargeVideoSelected = files.some(
    (f) => detectFileType(f.name, f.type) === "video" && f.size > 650 * 1024
  );

  const content = (
    <div className="space-y-5">
      <div className="bg-gradient-to-l from-teal-950 via-teal-900 to-teal-800 text-sand-50 rounded-xl2 p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 shadow-md">
        <div>
          <h2 className="font-display font-extrabold text-xl sm:text-2xl text-gold-400">
            📸 {t("ألبوم ذكريات الخدمة (صور وفيديوهات)", "Ministry Memories (Photos & Videos)")}
          </h2>
          <p className="font-body text-xs sm:text-sm text-teal-100/80 mt-1">
            {t("ارفع صور أو فيديوهات من أندرويد أو آيفون أو اللاب — أو أضف رابط فيديو YouTube / Google Drive.", "Upload photos or videos from Android, iPhone, or laptop — or paste a YouTube / Drive link.")}
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {canManageAlbums && (
            <button onClick={() => setShowAlbumForm(true)} className="bg-gold-500 text-teal-950 px-3.5 py-2 rounded-xl text-xs font-bold shadow">
              + {t("ألبوم جديد", "New Album")}
            </button>
          )}
          {currentAlbum && (
            <button onClick={() => { setFiles([]); setPForm({ caption: "", externalUrl: "" }); setShowPhotoForm(true); }} className="bg-white/15 hover:bg-white/25 text-sand-50 px-3.5 py-2 rounded-xl text-xs font-bold">
              📷 {t("إضافة صورة / فيديو", "Add Photo / Video")}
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
            <div className="card p-8 text-center text-xs opacity-50">{t("الألبوم فاضي — أضف أول صورة أو فيديو!", "No items yet — add the first photo or video!")}</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {albumPhotos.map((ph) => {
                const media = parseMediaSource(ph.imageUrl, ph.mediaType);
                return (
                  <figure key={ph.id} className="card overflow-hidden flex flex-col">
                    <div className="relative bg-black/5 dark:bg-white/5 h-56 overflow-hidden flex items-center justify-center">
                      {media.kind === "video" ? (
                        <video
                          src={media.src}
                          controls
                          playsInline
                          preload="metadata"
                          className="w-full h-full object-contain bg-black"
                        />
                      ) : media.kind === "iframe" ? (
                        <iframe
                          src={media.src}
                          title={ph.caption || "Video"}
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                          className="w-full h-full border-0"
                        />
                      ) : (
                        <button type="button" onClick={() => setLightbox(ph)} className="w-full h-full">
                          <img src={media.src} alt={ph.caption || ""} className="w-full h-full object-cover hover:scale-105 transition duration-300" />
                        </button>
                      )}
                      {media.isVideo && (
                        <span className="absolute top-2 right-2 bg-black/70 text-white text-[10px] font-bold px-2 py-0.5 rounded-full pointer-events-none">
                          🎥 {t("فيديو", "Video")}
                        </span>
                      )}
                    </div>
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
                        <div className="flex items-center gap-2 shrink-0">
                          {media.isVideo && (
                            <button type="button" onClick={() => setLightbox(ph)} className="text-[10px] text-teal-900 dark:text-gold-400 font-bold">
                              ⛶ {t("تكبير", "Expand")}
                            </button>
                          )}
                          {(ph.authorId === user?.uid || canManageAlbums) && (
                            <button onClick={() => confirm(t("حذف العنصر؟", "Delete item?")) && deleteDoc(doc(db, "memoryPhotos", ph.id))} className="text-[10px] text-bad font-bold">
                              {t("حذف", "Del")}
                            </button>
                          )}
                        </div>
                      </div>
                    </figcaption>
                  </figure>
                );
              })}
            </div>
          )}
        </>
      )}

      {lightbox && (() => {
        const media = parseMediaSource(lightbox.imageUrl, lightbox.mediaType);
        return (
          <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4" onClick={() => setLightbox(null)}>
            <div className="max-w-4xl w-full space-y-3 text-center" onClick={(e) => e.stopPropagation()}>
              {media.kind === "video" ? (
                <video src={media.src} controls autoPlay playsInline className="max-h-[80vh] w-full mx-auto rounded-xl bg-black" />
              ) : media.kind === "iframe" ? (
                <div className="aspect-video w-full rounded-xl overflow-hidden bg-black">
                  <iframe
                    src={media.src}
                    title={lightbox.caption || "Video"}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="w-full h-full border-0"
                  />
                </div>
              ) : (
                <img src={media.src} alt="" className="max-h-[80vh] mx-auto rounded-xl object-contain" />
              )}
              {lightbox.caption && <p className="text-white text-sm font-body">{lightbox.caption}</p>}
              <button onClick={() => setLightbox(null)} className="bg-white/20 text-white px-4 py-1.5 rounded-xl text-xs font-bold">
                {t("إغلاق ✕", "Close ✕")}
              </button>
            </div>
          </div>
        );
      })()}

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
          <form onSubmit={addMedia} className="card max-w-md w-full p-6 space-y-3 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display font-bold text-lg text-teal-950 dark:text-gold-400">
              {t(`إضافة صور أو فيديو إلى "${currentAlbum?.title}"`, "Add Photos or Video")}
            </h3>
            <div>
              <label className="field-label">{t("اختر صورة/صور أو فيديو من جهازك (أندرويد / آيفون / لاب)", "Pick photos or video from your device")}</label>
              <input
                type="file"
                accept="image/*,video/*"
                multiple
                onChange={handleFilePick}
                className="text-xs w-full"
              />
              {files.length > 0 && (
                <div className="mt-2 space-y-1 text-[11px] text-teal-900 dark:text-gold-400">
                  {files.map((f, i) => (
                    <p key={i}>
                      {detectFileType(f.name, f.type) === "video" ? "🎥" : "📸"} {f.name} ({f.size > 1024 * 1024 ? `${(f.size / (1024 * 1024)).toFixed(1)} MB` : `${Math.round(f.size / 1024)} KB`})
                    </p>
                  ))}
                </div>
              )}
              {hasLargeVideoSelected && (
                <p className="mt-2 text-[11px] bg-gold-500/15 border border-gold-500/40 text-teal-950 dark:text-gold-400 rounded-xl p-2.5 leading-5">
                  {t(
                    "⚠️ الفيديو ده أكبر من 650KB — على خطة Firebase المجانية (بدون Storage) ارفعه على Google Drive أو YouTube (غير مدرج) وحط رابطه بالأسفل وهيتعرض جوه الألبوم مباشرة!",
                    "⚠️ This video exceeds the 650KB free Firestore limit. Upload it to Google Drive or unlisted YouTube and paste the link below — it will play inline!"
                  )}
                </p>
              )}
            </div>
            <div>
              <label className="field-label">{t("أو رابط فيديو YouTube / Google Drive أو صورة", "Or YouTube / Google Drive / Image URL")}</label>
              <input
                type="url"
                dir="ltr"
                value={pForm.externalUrl}
                onChange={(e) => setPForm({ ...pForm, externalUrl: e.target.value })}
                placeholder="https://youtube.com/... أو https://drive.google.com/..."
                className="field-input text-xs"
              />
            </div>
            <input
              value={pForm.caption}
              onChange={(e) => setPForm({ ...pForm, caption: e.target.value })}
              placeholder={t("تعليق / وصف (اختياري)", "Caption (optional)")}
              className="field-input text-xs"
            />
            <div className="flex gap-2 pt-1">
              <button disabled={saving} className="flex-1 bg-teal-900 text-sand-50 py-2.5 rounded-xl font-bold text-sm disabled:opacity-50">
                {saving ? t("جاري الرفع...", "Uploading...") : t("حفظ في الألبوم", "Save to Album")}
              </button>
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
