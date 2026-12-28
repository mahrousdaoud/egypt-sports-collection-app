import { useEffect, useState } from "react";
import { arrayRemove, arrayUnion, collection, doc, onSnapshot, orderBy, query, setDoc, updateDoc } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { useAuth } from "../../context/AuthContext";
import { DEFAULT_TEAMS, getTelLink, getWhatsAppLink, normalizeArabicTeamName } from "../../lib/constants";
import { sendAppNotification } from "../../lib/notifications";

export default function AdminAccess() {
  const { isSuperAdmin, profile, teams, mergedTeams } = useAuth();
  const [students, setStudents] = useState([]);
  const [search, setSearch] = useState("");
  const [teamFilter, setTeamFilter] = useState("");
  const [busyId, setBusyId] = useState("");
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    if (!isSuperAdmin) return;
    return onSnapshot(query(collection(db, "students"), orderBy("name", "asc")), (s) =>
      setStudents(s.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
  }, [isSuperAdmin]);

  if (!isSuperAdmin) {
    return <p className="text-sm font-body text-ink/50">هذه الصفحة مخصصة للأدمن العام فقط.</p>;
  }

  const missingDefaults = DEFAULT_TEAMS.filter(
    (def) => !teams.some((t) => normalizeArabicTeamName(t.name) === normalizeArabicTeamName(def.name))
  );

  const seedDefaultTeams = async () => {
    if (!missingDefaults.length) return;
    setSeeding(true);
    try {
      await Promise.all(
        missingDefaults.map((def) =>
          setDoc(doc(db, "teams", def.id), {
            name: def.name,
            cashNumber: def.cashNumber || "",
            adminIds: [],
          })
        )
      );
    } catch (err) {
      alert("تعذر إضافة الفرق الأساسية: " + err.message);
    } finally {
      setSeeding(false);
    }
  };

  const resolveRealTeamId = async (teamIdOrKey, teamName = "") => {
    const byId = teams.find((t) => t.id === teamIdOrKey);
    if (byId) return byId;
    const byName = teams.find((t) => normalizeArabicTeamName(t.name) === normalizeArabicTeamName(teamName));
    if (byName) return byName;
    const def = DEFAULT_TEAMS.find((d) => d.id === teamIdOrKey || normalizeArabicTeamName(d.name) === normalizeArabicTeamName(teamName));
    if (def) {
      await setDoc(doc(db, "teams", def.id), { name: def.name, cashNumber: def.cashNumber || "", adminIds: [] });
      return { id: def.id, name: def.name };
    }
    return null;
  };

  const approveLeader = async (student) => {
    setBusyId(student.id);
    try {
      const targetTeam = await resolveRealTeamId(
        student.requestedAdminTeamId || student.teamId,
        student.requestedAdminTeamName || student.teamName
      );
      if (!targetTeam) {
        alert("من فضلك اضغط على زر تجهيز الفرق الأساسية أولاً.");
        return;
      }
      await updateDoc(doc(db, "students", student.id), {
        accountRole: "leader",
        leaderApprovalStatus: "approved",
        adminTeamIds: arrayUnion(targetTeam.id),
        adminTeamId: targetTeam.id,
        teamId: targetTeam.id,
        teamName: targetTeam.name,
      });
      await updateDoc(doc(db, "teams", targetTeam.id), {
        adminIds: arrayUnion(student.id),
      }).catch(() => {});
      await sendAppNotification({
        title: `🎉 تم تفعيل صلاحيتك كأدمن فريق ${targetTeam.name}`,
        body: `مرحباً ${student.name}! تم منحك صلاحية إدارة فريق ${targetTeam.name} بالكامل. افتح لوحة الأدمن الآن.`,
        targetTeamId: targetTeam.id,
        targetTeamName: targetTeam.name,
        type: "leader_approved",
        createdBy: profile?.name || "الأدمن العام",
      });
    } catch (err) {
      alert("حصل خطأ: " + err.message);
    } finally {
      setBusyId("");
    }
  };

  const rejectLeader = async (student) => {
    setBusyId(student.id);
    try {
      await updateDoc(doc(db, "students", student.id), {
        leaderApprovalStatus: "rejected",
        accountRole: "member",
      });
    } catch (err) {
      alert("حصل خطأ: " + err.message);
    } finally {
      setBusyId("");
    }
  };

  const toggleTeamAdmin = async (student, team) => {
    setBusyId(`${student.id}_${team.id}`);
    try {
      const realTeam = await resolveRealTeamId(team.id, team.name);
      if (!realTeam) return;
      const currentAdminIds = Array.from(new Set([
        ...(student.adminTeamIds || []),
        ...(student.adminTeamId ? [student.adminTeamId] : []),
      ]));
      const hasAccess = currentAdminIds.includes(realTeam.id);

      if (hasAccess) {
        const nextIds = currentAdminIds.filter((id) => id !== realTeam.id);
        await updateDoc(doc(db, "students", student.id), {
          adminTeamIds: arrayRemove(realTeam.id),
          adminTeamId: nextIds[0] || null,
          accountRole: nextIds.length > 0 ? "leader" : "member",
        });
        await updateDoc(doc(db, "teams", realTeam.id), {
          adminIds: arrayRemove(student.id),
        }).catch(() => {});
      } else {
        await updateDoc(doc(db, "students", student.id), {
          adminTeamIds: arrayUnion(realTeam.id),
          adminTeamId: realTeam.id,
          accountRole: "leader",
          leaderApprovalStatus: "approved",
        });
        await updateDoc(doc(db, "teams", realTeam.id), {
          adminIds: arrayUnion(student.id),
        }).catch(() => {});
        await sendAppNotification({
          title: `🛡️ تم منحك صلاحية أدمن فريق ${realTeam.name}`,
          body: `يمكنك الآن إدارة أعضاء وحضور واعتذارات فريق ${realTeam.name} من لوحة الأدمن.`,
          targetTeamId: realTeam.id,
          targetTeamName: realTeam.name,
          type: "leader_approved",
          createdBy: profile?.name || "الأدمن العام",
        });
      }
    } catch (err) {
      alert("تعذر تحديث الصلاحية: " + err.message);
    } finally {
      setBusyId("");
    }
  };

  const pendingJoinRequests = students.filter((s) => s.approvalStatus === "pending");
  const pendingRequests = students.filter((s) => s.leaderApprovalStatus === "pending");

  const approveJoin = async (student) => {
    setBusyId(`join_${student.id}`);
    try {
      await updateDoc(doc(db, "students", student.id), { approvalStatus: "approved" });
      await sendAppNotification({
        title: `🎉 تم قبول انضمامك إلى خدمة الرياضة بمصر`,
        body: `أهلاً بك يا ${student.name} في فريق ${student.teamName}! يمكنك الآن استخدام كل مميزات المنصة.`,
        targetUserId: student.id,
        type: "join_approved",
        link: "/?tab=home",
        createdBy: profile?.name || "الأدمن العام",
      });
    } catch (err) {
      alert("حصل خطأ: " + err.message);
    } finally {
      setBusyId("");
    }
  };

  const rejectJoin = async (student) => {
    if (!confirm(`متأكد إنك عايز ترفض طلب دخول "${student.name}"؟`)) return;
    setBusyId(`join_${student.id}`);
    try {
      await updateDoc(doc(db, "students", student.id), { approvalStatus: "rejected" });
    } catch (err) {
      alert("حصل خطأ: " + err.message);
    } finally {
      setBusyId("");
    }
  };
  const filtered = students.filter((s) => {
    const matchesSearch = `${s.name} ${s.email} ${s.phone} ${s.teamName}`.toLowerCase().includes(search.toLowerCase());
    const matchesTeam = !teamFilter || s.teamId === teamFilter;
    return matchesSearch && matchesTeam;
  });

  return (
    <div className="space-y-6">
      {/* تجهيز الفرق الأساسية الخمسة لو ناقصة */}
      {missingDefaults.length > 0 && (
        <div className="bg-gold-500/15 border border-gold-500/40 rounded-xl2 p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-display font-bold text-sm text-teal-950">تجهيز الفرق الخمسة الأساسية</p>
            <p className="font-body text-xs text-ink/70 mt-0.5">
              فرق غير مضافة بعد في قاعدة البيانات: {missingDefaults.map((d) => d.name).join("، ")}
            </p>
          </div>
          <button
            onClick={seedDefaultTeams}
            disabled={seeding}
            className="bg-teal-900 text-sand-50 px-4 py-2 rounded-xl text-xs font-body font-bold"
          >
            {seeding ? "جاري التجهيز..." : "➕ إضافة الفرق الأساسية الآن"}
          </button>
        </div>
      )}

      {/* طلبات الانضمام الجديدة للتطبيق (بوابة الموافقة) */}
      <section className="card p-5 border border-gold-500/40 space-y-3">
        <div>
          <h3 className="font-display font-bold text-teal-950 dark:text-gold-400">
            🔐 طلبات الانضمام الجديدة للتطبيق ({pendingJoinRequests.length})
          </h3>
          <p className="font-body text-xs opacity-60 mt-0.5">
            أي شخص يدخل باللينك ويسجل بياناته بيقف عند شاشة الانتظار لحد ما توافق عليه أو ترفضه هنا.
          </p>
        </div>

        {pendingJoinRequests.length === 0 ? (
          <p className="text-sm font-body opacity-45 bg-sand-50 dark:bg-white/5 rounded-xl p-4 text-center">
            لا توجد طلبات انضمام معلقة حالياً ✅
          </p>
        ) : (
          <div className="grid md:grid-cols-2 gap-3">
            {pendingJoinRequests.map((s) => (
              <div key={s.id} className="bg-sand-50 dark:bg-white/5 border border-gold-500/40 rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-3">
                  {s.photoURL ? (
                    <img src={s.photoURL} alt="" className="w-12 h-12 rounded-full object-cover border-2 border-gold-500" />
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-teal-900 text-sand-50 flex items-center justify-center font-bold">{s.name?.[0]}</div>
                  )}
                  <div className="min-w-0">
                    <p className="font-body font-bold text-sm truncate">{s.name}</p>
                    <p className="font-body text-xs opacity-75">
                      فريق <b>{s.teamName}</b> {s.schoolName ? `· ${s.schoolName}` : ""} · {s.memberStatus === "old_member" ? "عضو قديم" : "عضو جديد"}
                    </p>
                    <p className="font-body text-[11px] opacity-60" dir="ltr">{s.phone} · {s.email}</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => approveJoin(s)}
                    disabled={busyId === `join_${s.id}`}
                    className="flex-1 bg-good text-white py-2 rounded-lg text-xs font-body font-bold"
                  >
                    ✅ قبول الدخول
                  </button>
                  <button
                    onClick={() => rejectJoin(s)}
                    disabled={busyId === `join_${s.id}`}
                    className="bg-bad/15 text-bad border border-bad/30 px-3 py-2 rounded-lg text-xs font-body font-bold"
                  >
                    ✕ رفض
                  </button>
                  {s.phone && <a href={getTelLink(s.phone)} className="bg-teal-900 text-white px-2.5 py-2 rounded-lg text-xs">📞</a>}
                  {(s.whatsapp || s.phone) && (
                    <a href={getWhatsAppLink(s.whatsapp || s.phone, `أهلاً ${s.name}، بخصوص طلب انضمامك لخدمة الرياضة بمصر`)} target="_blank" rel="noreferrer" className="bg-good/15 text-good px-2.5 py-2 rounded-lg text-xs font-bold">💬</a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* طلبات صلاحيات أدمن الفريق المعلقة */}
      <section className="card p-5">
        <h3 className="font-display font-bold text-teal-950 mb-1">
          طلبات أدمن الفرق الجديدة ({pendingRequests.length})
        </h3>
        <p className="font-body text-xs text-ink/55 mb-4">
          أي شخص يختار أثناء التسجيل "أدمن فريق" يظهرلك هنا عشان تديله الأكسيس أو ترفضه.
        </p>

        {pendingRequests.length === 0 ? (
          <p className="text-sm font-body text-ink/40 bg-sand-50 rounded-xl p-4 text-center">
            لا توجد طلبات معلقة حالياً ✅
          </p>
        ) : (
          <div className="grid md:grid-cols-2 gap-3">
            {pendingRequests.map((s) => (
              <div key={s.id} className="bg-sand-50 border border-gold-500/40 rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-3">
                  {s.photoURL ? (
                    <img src={s.photoURL} alt="" className="w-11 h-11 rounded-full object-cover border-2 border-gold-500" />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-teal-900 text-sand-50 flex items-center justify-center font-bold">{s.name?.[0]}</div>
                  )}
                  <div className="min-w-0">
                    <p className="font-body font-bold text-sm text-teal-950 truncate">{s.name}</p>
                    <p className="font-body text-xs text-teal-900 font-semibold">
                      يطلب صلاحية: <b>أدمن فريق {s.requestedAdminTeamName || s.teamName}</b>
                    </p>
                    <p className="font-body text-[11px] text-ink/55" dir="ltr">{s.phone}</p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => approveLeader(s)}
                    disabled={busyId === s.id}
                    className="flex-1 bg-good text-white py-2 rounded-lg text-xs font-body font-bold"
                  >
                    ✅ موافقة ومنح الأكسيس
                  </button>
                  <button
                    onClick={() => rejectLeader(s)}
                    disabled={busyId === s.id}
                    className="bg-bad/15 text-bad border border-bad/30 px-3 py-2 rounded-lg text-xs font-body font-bold"
                  >
                    رفض
                  </button>
                  {s.phone && (
                    <a href={getTelLink(s.phone)} className="bg-teal-900 text-white px-2.5 py-2 rounded-lg text-xs">📞</a>
                  )}
                  {(s.whatsapp || s.phone) && (
                    <a href={getWhatsAppLink(s.whatsapp || s.phone, `أهلاً ${s.name}، بخصوص طلب صلاحية أدمن فريق ${s.requestedAdminTeamName || s.teamName}`)} target="_blank" rel="noreferrer" className="bg-good/15 text-good px-2.5 py-2 rounded-lg text-xs font-bold">💬</a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ملخص أدمن كل فريق */}
      <section className="card p-5">
        <h3 className="font-display font-bold text-teal-950 mb-4">الأدمن المسؤول عن كل فريق</h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {mergedTeams.map((t) => {
            const teamAdmins = students.filter((s) =>
              (s.adminTeamIds || []).includes(t.id) || s.adminTeamId === t.id
            );
            const membersCount = students.filter((s) => s.teamId === t.id).length;
            return (
              <div key={t.id} className="bg-sand-50 rounded-xl p-4 border border-teal-900/10">
                <div className="flex items-center justify-between mb-2">
                  <p className="font-display font-bold text-sm text-teal-950">فريق {t.name}</p>
                  <span className="text-[11px] font-body text-ink/60">{membersCount} عضو</span>
                </div>
                {teamAdmins.length > 0 ? (
                  <div className="space-y-1.5">
                    {teamAdmins.map((a) => (
                      <div key={a.id} className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg text-xs font-body border border-gold-500/30">
                        <span className="font-bold text-teal-950 truncate">⭐ {a.name}</span>
                        <button
                          onClick={() => toggleTeamAdmin(a, t)}
                          className="text-bad font-bold text-[11px] whitespace-nowrap mr-2"
                        >
                          سحب
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs font-body text-ink/40">لا يوجد أدمن مفعّل بعد</p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* منح / سحب صلاحية أدمن لأي عضو */}
      <section className="card p-5 space-y-4">
        <div className="flex flex-wrap gap-3 items-center justify-between">
          <div>
            <h3 className="font-display font-bold text-teal-950">إدارة صلاحيات جميع الأعضاء</h3>
            <p className="font-body text-xs text-ink/55">اضغط على أي فريق بجوار اسم العضو لمنحه أو سحب صلاحية أدمن هذا الفريق.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالاسم أو الموبايل..."
              className="field-input w-48 py-1.5 text-xs"
            />
            <select value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)} className="field-input w-auto py-1.5 text-xs">
              <option value="">كل الفرق</option>
              {mergedTeams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs font-body">
            <thead className="bg-sand-100">
              <tr>
                <th className="text-right p-3">العضو</th>
                <th className="text-right p-3">فريقه</th>
                <th className="text-right p-3">منح/سحب صلاحية أدمن الفريق</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s) => {
                const currentIds = new Set([
                  ...(s.adminTeamIds || []),
                  ...(s.adminTeamId ? [s.adminTeamId] : []),
                ]);
                return (
                  <tr key={s.id} className="border-t border-ink/5">
                    <td className="p-3 whitespace-nowrap">
                      <p className="font-bold text-teal-950">{s.name}</p>
                      <p className="text-[11px] text-ink/50" dir="ltr">{s.phone}</p>
                    </td>
                    <td className="p-3 whitespace-nowrap">{s.teamName}</td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1.5">
                        {mergedTeams.map((t) => {
                          const active = currentIds.has(t.id);
                          const isBusy = busyId === `${s.id}_${t.id}`;
                          return (
                            <button
                              key={t.id}
                              disabled={isBusy}
                              onClick={() => toggleTeamAdmin(s, t)}
                              className={`px-2.5 py-1 rounded-lg font-bold transition border whitespace-nowrap ${
                                active
                                  ? "bg-gold-500 text-teal-950 border-gold-600 shadow-sm"
                                  : "bg-sand-50 text-ink/60 border-ink/10 hover:bg-sand-100"
                              }`}
                            >
                              {active ? `✓ أدمن ${t.name}` : `+ ${t.name}`}
                            </button>
                          );
                        })}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
