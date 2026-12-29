import { useEffect, useState } from "react";
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, Timestamp, updateDoc } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";
import { sendAppNotification } from "../lib/notifications";
import { smartUploadFile } from "../lib/fileUtils";
import ReactionBar from "./ReactionBar";
import MentionInput from "./MentionInput";
import MentionText from "./MentionText";
import { hasAllMention, notifyMentions } from "../lib/mentions";
import PollsSection from "./PollsSection";

const EMOJIS = ["❤️", "👍", "🙏", "🔥"];

export default function CommunityGroup() {
  const { user, profile, mergedTeams, isSuperAdmin, isTeamAdmin } = useAuth();
  const { t, lang } = useSettings();
  const [posts, setPosts] = useState([]);
  const [postText, setPostText] = useState("");
  const [postFile, setPostFile] = useState(null);
  const [postScope, setPostScope] = useState("all"); // "all" أو teamId محدد (ديرمواس، ملوي، الجمعية، غروب، شروق...)
  const [filterTeam, setFilterTeam] = useState("all_visible");
  const [posting, setPosting] = useState(false);

  useEffect(() => {
    if (!user || !profile) return;
    return onSnapshot(query(collection(db, "teamPosts")), (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((p) => !p.scope || p.scope === "all" || p.teamId === profile.teamId || isSuperAdmin)
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      setPosts(list);
    });
  }, [user, profile?.teamId, isSuperAdmin]);

  const publishPost = async (e) => {
    e.preventDefault();
    if (!postText.trim() && !postFile) return;
    setPosting(true);
    try {
      let attachmentUrl = "";
      let attachmentName = "";
      let isImage = false;
      const isGlobal = postScope === "all";
      const targetTeam = !isGlobal ? mergedTeams.find((tm) => tm.id === postScope) : null;

      if (postFile) {
        const safe = postFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const uploaded = await smartUploadFile(
          postFile,
          `teamPosts/${isGlobal ? "all" : postScope}/${user.uid}/${Date.now()}_${safe}`
        );
        attachmentUrl = uploaded.url;
        attachmentName = uploaded.fileName;
        isImage = uploaded.isImage;
      }

      await addDoc(collection(db, "teamPosts"), {
        teamId: isGlobal ? (profile.teamId || null) : targetTeam?.id || postScope,
        schoolId: profile.schoolId || null,
        teamName: isGlobal ? (profile.teamName || "") : (targetTeam?.name || ""),
        scope: isGlobal ? "all" : "team",
        authorId: user.uid,
        authorName: profile.name,
        authorPhoto: profile.photoURL || "",
        text: postText.trim(),
        imageUrl: isImage ? attachmentUrl : "",
        fileUrl: !isImage ? attachmentUrl : "",
        fileName: !isImage ? attachmentName : "",
        reactions: {},
        createdAt: Timestamp.now(),
      });

      const mentionsAll = hasAllMention(postText.trim());

      await sendAppNotification({
        title: mentionsAll
          ? `📣 @all — ${isGlobal ? `منشور عام من ${profile.name}` : `فريق ${targetTeam?.name || ""}`}`
          : (isGlobal ? `منشور عام من ${profile.name}` : `منشور جديد لفريق ${targetTeam?.name || ""}`),
        body: postText.trim() ? postText.trim().slice(0, 100) : (isImage ? "شارك صورة جديدة" : `شارك ملف: ${attachmentName}`),
        targetTeamId: isGlobal ? "all" : (targetTeam?.id || postScope),
        targetTeamName: isGlobal ? "كل الفرق" : (targetTeam?.name || ""),
        type: mentionsAll ? "mention" : "post",
        link: "/?tab=community",
        createdBy: profile.name,
      });

      await notifyMentions({
        text: postText.trim(),
        authorId: user.uid,
        authorName: profile.name,
        contextTitle: isGlobal ? "منشور عام" : `منشور لفريق ${targetTeam?.name || ""}`,
        link: "/?tab=community",
        skipAll: true,
      });

      setPostText("");
      setPostFile(null);
      const fi = document.getElementById("post-file-input");
      if (fi) fi.value = "";
    } catch (err) {
      alert(err.message);
    } finally {
      setPosting(false);
    }
  };

  const togglePostReaction = async (post, emoji) => {
    if (!user) return;
    const reactions = { ...(post.reactions || {}) };
    const reactionNames = { ...(post.reactionNames || {}) };
    const list = new Set(reactions[emoji] || []);
    if (list.has(user.uid)) list.delete(user.uid);
    else list.add(user.uid);
    reactions[emoji] = Array.from(list);
    reactionNames[user.uid] = {
      name: profile?.name || user.displayName || "عضو",
      photoURL: profile?.photoURL || "",
      teamName: profile?.teamName || "",
    };
    await updateDoc(doc(db, "teamPosts", post.id), { reactions, reactionNames }).catch(() => {});
  };

  const deletePost = async (post) => {
    if (!confirm(t("متأكد إنك عايز تحذف المنشور ده؟", "Delete this post?"))) return;
    await deleteDoc(doc(db, "teamPosts", post.id));
  };

  const visiblePosts = posts.filter((p) => {
    if (filterTeam === "all_visible") return true;
    if (filterTeam === "global") return !p.scope || p.scope === "all";
    return p.scope === "team" && p.teamId === filterTeam;
  });

  return (
    <div className="space-y-5">
      <PollsSection />
      <section className="card p-5 space-y-5">
      <div>
        <h2 className="font-display font-bold text-teal-950 dark:text-gold-400">
          💬 {t("مجموعة خدمة الرياضة بمصر", "Community Group")}
        </h2>
        <p className="text-xs font-body opacity-60">
          {t("انشر للكل أو لأي فريق محدد (ديرمواس، ملوي، الجمعية، غروب، شروق...) مع صور وملفات وتفاعل وردود على الكومنتات.", "Post to all members or any specific team, attach images or files, react and reply to comments.")}
        </p>
      </div>

      <form onSubmit={publishPost} className="space-y-3 bg-sand-50 dark:bg-white/5 p-4 rounded-xl border border-ink/5 dark:border-white/10">
        <MentionInput
          multiline
          rows={3}
          value={postText}
          onChange={setPostText}
          placeholder={t("اكتب تأمل، إعلان، أو كلمة تشجيع... (استخدم @ أو # للمنشن مثل @all)", "Write a message... (use @ or # to mention, e.g. @all)")}
          className="field-input"
        />

        {/* اختيار النطاق: عام لكل الفرق أو أي فريق بالاسم */}
        <div className="space-y-1.5">
          <p className="text-xs font-body font-bold opacity-75">{t("يظهر عند:", "Visible to:")}</p>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setPostScope("all")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                postScope === "all" ? "bg-gold-500 text-teal-950 border-gold-600 shadow-sm" : "bg-white dark:bg-[#1E1417] border-ink/10 dark:border-white/10"
              }`}
            >
              📢 {t("عام لكل الفرق", "All Teams")}
            </button>
            {mergedTeams.map((tm) => (
              <button
                key={tm.id}
                type="button"
                onClick={() => setPostScope(tm.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                  postScope === tm.id ? "bg-teal-900 text-sand-50 border-teal-900 shadow-sm" : "bg-white dark:bg-[#1E1417] border-ink/10 dark:border-white/10"
                }`}
              >
                ⚽ {t(`فريق ${tm.name} فقط`, `${tm.name} only`)}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-2 items-center pt-1">
          <input
            id="post-file-input"
            type="file"
            accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt"
            onChange={(e) => setPostFile(e.target.files?.[0] || null)}
            className="text-xs font-body flex-1"
          />
          <button disabled={posting} className="bg-teal-900 text-sand-50 px-5 py-2 rounded-xl font-bold text-sm disabled:opacity-50">
            {posting ? t("جاري النشر...", "Posting...") : t("نشر", "Post")}
          </button>
        </div>
        {postFile && <p className="text-xs text-teal-900 dark:text-gold-400">📎 {postFile.name}</p>}
      </form>

      {/* فلتر المنشورات */}
      <div className="flex flex-wrap gap-1.5">
        <button onClick={() => setFilterTeam("all_visible")} className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${filterTeam === "all_visible" ? "bg-teal-900 text-sand-50 border-teal-900" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"}`}>{t("الكل", "All")}</button>
        <button onClick={() => setFilterTeam("global")} className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${filterTeam === "global" ? "bg-gold-500 text-teal-950 border-gold-600" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"}`}>📢 {t("العام فقط", "Public")}</button>
        {mergedTeams.filter((tm) => isSuperAdmin || tm.id === profile?.teamId).map((tm) => (
          <button key={tm.id} onClick={() => setFilterTeam(tm.id)} className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${filterTeam === tm.id ? "bg-teal-900 text-sand-50 border-teal-900" : "bg-sand-50 dark:bg-white/5 border-ink/10 dark:border-white/10"}`}>
            {tm.name}
          </button>
        ))}
      </div>

      <div className="space-y-5">
        {visiblePosts.map((p) => {
          const canDelete = p.authorId === user?.uid || isSuperAdmin || (isTeamAdmin && p.teamId === profile?.teamId);
          return (
            <article key={p.id} className="border-t border-ink/10 dark:border-white/10 pt-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  {p.authorPhoto ? (
                    <img src={p.authorPhoto} alt="" className="w-9 h-9 rounded-full object-cover border border-gold-500" />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-teal-900/10 text-teal-900 dark:text-gold-400 flex items-center justify-center text-xs font-bold">{p.authorName?.[0]}</div>
                  )}
                  <div>
                    <p className="font-bold text-sm">{p.authorName}</p>
                    <p className="text-[10px] opacity-55">
                      {p.teamName ? `${t("فريق", "Team")} ${p.teamName}` : ""} · {p.createdAt?.toDate?.().toLocaleString(lang === "ar" ? "ar-EG" : "en-US")}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${p.scope === "team" ? "bg-gold-500/20 text-teal-950 dark:text-gold-400" : "bg-teal-900/10 dark:bg-white/10"}`}>
                    {p.scope === "team" ? `⚽ ${p.teamName}` : t("📢 عام للجميع", "📢 Public")}
                  </span>
                  {canDelete && (
                    <button onClick={() => deletePost(p)} className="text-bad text-xs font-bold hover:underline">
                      {t("حذف", "Delete")}
                    </button>
                  )}
                </div>
              </div>

              {p.text && <p className="font-body whitespace-pre-wrap leading-7 text-sm"><MentionText text={p.text} /></p>}
              {p.imageUrl && <img src={p.imageUrl} alt="" className="max-h-80 w-full object-contain rounded-xl bg-sand-50 dark:bg-white/5" />}
              {p.fileUrl && (
                <a
                  href={p.fileUrl}
                  download={p.fileUrl.startsWith("data:") ? (p.fileName || "file") : undefined}
                  target={p.fileUrl.startsWith("data:") ? undefined : "_blank"}
                  rel={p.fileUrl.startsWith("data:") ? undefined : "noreferrer"}
                  className="inline-flex items-center gap-2 bg-sand-50 dark:bg-white/10 border border-ink/10 dark:border-white/15 px-3 py-2 rounded-xl text-xs font-bold text-teal-900 dark:text-gold-400"
                >
                  📄 {p.fileName || t("تحميل الملف المرفق", "Download file")}
                </a>
              )}

              {/* شريط الرياكت على المنشور + قائمة أسماء المتفاعلين للجميع */}
              <div className="pt-1">
                <ReactionBar
                  reactions={p.reactions}
                  reactionNames={p.reactionNames}
                  emojis={EMOJIS}
                  currentUserId={user?.uid}
                  onToggle={(em) => togglePostReaction(p, em)}
                />
              </div>

              {/* الكومنتات والردود والرياكت */}
              <PostComments post={p} user={user} profile={profile} isSuperAdmin={isSuperAdmin} t={t} lang={lang} />
            </article>
          );
        })}
        {!visiblePosts.length && <p className="text-sm opacity-45 text-center py-4">{t("لسه مفيش منشورات هنا.", "No posts yet.")}</p>}
      </div>
    </section>
    </div>
  );
}

function PostComments({ post, user, profile, isSuperAdmin, t, lang }) {
  const [comments, setComments] = useState([]);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState(null); // comment object

  useEffect(() => {
    const q = query(collection(db, "teamPosts", post.id, "comments"), orderBy("createdAt", "asc"));
    return onSnapshot(q, (snap) => setComments(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
  }, [post.id]);

  const sendComment = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    const isReply = !!replyTo;
    await addDoc(collection(db, "teamPosts", post.id, "comments"), {
      authorId: user.uid,
      authorName: profile?.name || "",
      authorPhoto: profile?.photoURL || "",
      text: text.trim(),
      parentId: replyTo ? (replyTo.parentId || replyTo.id) : null,
      replyToName: replyTo ? replyTo.authorName : "",
      reactions: {},
      reactionNames: {},
      createdAt: Timestamp.now(),
    });
    if (post.authorId && post.authorId !== user.uid) {
      await sendAppNotification({
        title: isReply ? `↩️ رد جديد من ${profile?.name}` : `💬 تعليق جديد من ${profile?.name}`,
        body: text.trim().slice(0, 90),
        targetUserId: post.authorId,
        type: "comment",
        link: "/?tab=community",
        createdBy: profile?.name || "",
      });
    }
    await notifyMentions({
      text: text.trim(),
      authorId: user.uid,
      authorName: profile?.name || user.displayName || "عضو",
      contextTitle: "تعليق في المجموعة",
      link: "/?tab=community",
      excludeUserIds: post.authorId ? [post.authorId] : [],
    });
    setText("");
    setReplyTo(null);
    setOpen(true);
  };

  const toggleCommentReaction = async (c, emoji) => {
    const reactions = { ...(c.reactions || {}) };
    const reactionNames = { ...(c.reactionNames || {}) };
    const set = new Set(reactions[emoji] || []);
    if (set.has(user?.uid)) set.delete(user.uid);
    else set.add(user.uid);
    reactions[emoji] = Array.from(set);
    reactionNames[user.uid] = {
      name: profile?.name || user.displayName || "عضو",
      photoURL: profile?.photoURL || "",
      teamName: profile?.teamName || "",
    };
    await updateDoc(doc(db, "teamPosts", post.id, "comments", c.id), { reactions, reactionNames }).catch(() => {});
  };

  const deleteComment = async (c) => {
    await deleteDoc(doc(db, "teamPosts", post.id, "comments", c.id));
  };

  const rootComments = comments.filter((c) => !c.parentId);
  const repliesOf = (id) => comments.filter((c) => c.parentId === id);

  return (
    <div className="bg-sand-50 dark:bg-white/5 rounded-xl p-3 space-y-2.5">
      <button type="button" onClick={() => setOpen((o) => !o)} className="text-xs font-body font-bold text-teal-900 dark:text-gold-400">
        💬 {open ? t("إخفاء التعليقات", "Hide comments") : t(`التعليقات (${comments.length})`, `Comments (${comments.length})`)}
      </button>

      {open && (
        <div className="space-y-2.5">
          {rootComments.map((c) => (
            <div key={c.id} className="space-y-1.5">
              <CommentItem
                c={c}
                user={user}
                isSuperAdmin={isSuperAdmin}
                onReact={toggleCommentReaction}
                onReply={() => setReplyTo(c)}
                onDelete={() => deleteComment(c)}
                t={t}
                lang={lang}
              />
              <div className="mr-6 ml-2 space-y-1.5 border-r-2 border-gold-500/30 pr-3">
                {repliesOf(c.id).map((r) => (
                  <CommentItem
                    key={r.id}
                    c={r}
                    user={user}
                    isSuperAdmin={isSuperAdmin}
                    onReact={toggleCommentReaction}
                    onReply={() => setReplyTo(c)}
                    onDelete={() => deleteComment(r)}
                    t={t}
                    lang={lang}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {replyTo && (
        <div className="flex items-center justify-between text-[11px] bg-gold-500/15 px-2.5 py-1 rounded-lg">
          <span>↩️ {t(`رد على ${replyTo.authorName}`, `Replying to ${replyTo.authorName}`)}</span>
          <button type="button" onClick={() => setReplyTo(null)} className="text-bad font-bold">✕</button>
        </div>
      )}

      <form onSubmit={sendComment} className="flex gap-2 items-center">
        <MentionInput
          value={text}
          onChange={setText}
          placeholder={replyTo ? t("اكتب ردك... (@ للمنشن)", "Write a reply... (@ to mention)") : t("اكتب تعليق أو @all أو #هاشتاج...", "Write a comment, @all, or #hashtag...")}
          className="field-input text-xs py-1.5"
        />
        <button className="bg-teal-900 text-sand-50 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0">
          {t("إرسال", "Send")}
        </button>
      </form>
    </div>
  );
}

function CommentItem({ c, user, isSuperAdmin, onReact, onReply, onDelete, t }) {
  const canDel = c.authorId === user?.uid || isSuperAdmin;
  return (
    <div className="bg-white dark:bg-[#1E1417] rounded-xl p-2.5 text-xs space-y-1.5 border border-ink/5 dark:border-white/10">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-teal-950 dark:text-gold-400">
          {c.authorName}
          {c.replyToName && <span className="opacity-55 font-normal"> ↩ {c.replyToName}</span>}
        </span>
        {canDel && <button type="button" onClick={onDelete} className="text-bad text-[10px] font-bold">{t("حذف", "Del")}</button>}
      </div>
      <p className="leading-5 whitespace-pre-wrap"><MentionText text={c.text} /></p>
      <div className="flex flex-wrap items-center gap-2">
        <ReactionBar
          reactions={c.reactions}
          reactionNames={c.reactionNames}
          emojis={["❤️", "👍"]}
          currentUserId={user?.uid}
          onToggle={(em) => onReact(c, em)}
          compact
        />
        <button type="button" onClick={onReply} className="text-[11px] font-bold text-teal-900 dark:text-gold-400 hover:underline px-1.5">
          ↩ {t("رد", "Reply")}
        </button>
      </div>
    </div>
  );
}
