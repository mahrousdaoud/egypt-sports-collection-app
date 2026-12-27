import { useEffect, useMemo, useState } from "react";
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/AppSettingsContext";
import TopBar from "../components/TopBar";
import { INVENTORY_CATEGORIES, getInventoryStatus } from "../lib/constants";

export default function Warehouse({ embedded = false }) {
  const { profile, mergedTeams, isWarehouseMember } = useAuth();
  const { t, lang } = useSettings();
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [teamFilter, setTeamFilter] = useState("");
  const [editing, setEditing] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    name: "",
    category: "balls",
    quantity: 1,
    availableQty: 1,
    teamId: "",
    notes: "",
  });

  useEffect(() => {
    const q = query(collection(db, "inventory"), orderBy("name", "asc"));
    return onSnapshot(q, (snap) => setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
  }, []);

  const stats = useMemo(() => {
    let totalUnits = 0;
    let availableUnits = 0;
    let outCount = 0;
    let lowCount = 0;
    items.forEach((it) => {
      const q = Number(it.quantity || 0);
      const a = Number(it.availableQty ?? q);
      totalUnits += q;
      availableUnits += a;
      const st = getInventoryStatus(a, q);
      if (st.key === "out") outCount += 1;
      else if (st.key === "low") lowCount += 1;
    });
    return { totalItems: items.length, totalUnits, availableUnits, outCount, lowCount };
  }, [items]);

  const filtered = items.filter((it) => {
    const st = getInventoryStatus(it.availableQty ?? it.quantity, it.quantity);
    const matchSearch = `${it.name} ${it.notes || ""} ${it.teamName || ""}`.toLowerCase().includes(search.toLowerCase());
    const matchCat = !categoryFilter || it.category === categoryFilter;
    const matchSt = !statusFilter || st.key === statusFilter;
    const matchTeam = !teamFilter || it.teamId === teamFilter;
    return matchSearch && matchCat && matchSt && matchTeam;
  });

  const openNew = () => {
    setEditing(null);
    setForm({ name: "", category: "balls", quantity: 1, availableQty: 1, teamId: "", notes: "" });
    setShowForm(true);
  };

  const openEdit = (it) => {
    setEditing(it);
    setForm({
      name: it.name || "",
      category: it.category || "other",
      quantity: Number(it.quantity || 0),
      availableQty: Number(it.availableQty ?? it.quantity ?? 0),
      teamId: it.teamId || "",
      notes: it.notes || "",
    });
    setShowForm(true);
  };

  const saveItem = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const team = mergedTeams.find((x) => x.id === form.teamId);
    const payload = {
      name: form.name.trim(),
      category: form.category,
      quantity: Math.max(0, Number(form.quantity || 0)),
      availableQty: Math.max(0, Math.min(Number(form.quantity || 0), Number(form.availableQty ?? 0))),
      teamId: form.teamId || "all",
      teamName: team?.name || t("المخزن العام", "Central Warehouse"),
      notes: form.notes.trim(),
      updatedBy: profile?.name || "",
      updatedAt: serverTimestamp(),
    };
    if (editing) await updateDoc(doc(db, "inventory", editing.id), payload);
    else await addDoc(collection(db, "inventory"), payload);
    setShowForm(false);
  };

  const adjustQty = async (it, delta) => {
    const maxQ = Number(it.quantity || 0);
    const next = Math.max(0, Math.min(maxQ, Number(it.availableQty ?? maxQ) + delta));
    await updateDoc(doc(db, "inventory", it.id), {
      availableQty: next,
      updatedBy: profile?.name || "",
      updatedAt: serverTimestamp(),
    });
  };

  const removeItem = async (it) => {
    if (confirm(t(`متأكد إنك عايز تحذف "${it.name}" من المخزن؟`, `Delete "${it.name}" from warehouse?`))) {
      await deleteDoc(doc(db, "inventory", it.id));
    }
  };

  const body = (
    <div className="space-y-5">
      {/* Header & Warehouse Dashboard Stats */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-extrabold text-xl text-teal-950 dark:text-gold-400">
            📦 {t("مخزن الأدوات والمعدات", "Equipment Warehouse")}
          </h2>
          <p className="font-body text-xs text-ink/60 dark:text-sand-100/60 mt-0.5">
            {t("ابحث عن أي أداة وشوف المتوفر والخلصان في لحظتها.", "Search any item and check availability instantly.")}
          </p>
        </div>
        {isWarehouseMember && (
          <button onClick={openNew} className="bg-teal-900 hover:bg-teal-800 text-sand-50 px-4 py-2.5 rounded-xl font-body text-xs font-bold shadow">
            + {t("إضافة أداة جديدة", "Add Item")}
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <WStat label={t("إجمالي الأصناف", "Total Items")} value={stats.totalItems} tone="neutral" />
        <WStat label={t("إجمالي الكمية", "Total Units")} value={stats.totalUnits} tone="neutral" />
        <WStat label={t("المتوفر الآن", "Available Units")} value={stats.availableUnits} tone="good" />
        <WStat label={t("قريب يخلص", "Low Stock")} value={stats.lowCount} tone="gold" />
        <WStat label={t("خلصان", "Out of Stock")} value={stats.outCount} tone="bad" />
      </div>

      {/* Filters */}
      <div className="card p-4 grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("ابحث باسم الأداة أو المكان...", "Search item or location...")}
          className="field-input text-xs py-2"
        />
        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="field-input text-xs py-2">
          <option value="">{t("كل التصنيفات", "All Categories")}</option>
          {INVENTORY_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>{lang === "ar" ? c.ar : c.en}</option>
          ))}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="field-input text-xs py-2">
          <option value="">{t("كل الحالات", "All Statuses")}</option>
          <option value="available">{t("متوفر", "Available")}</option>
          <option value="low">{t("قريب يخلص", "Low stock")}</option>
          <option value="out">{t("خلصان", "Out of stock")}</option>
        </select>
        <select value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)} className="field-input text-xs py-2">
          <option value="">{t("كل الأماكن والفرق", "All Teams")}</option>
          <option value="all">{t("المخزن العام", "Central")}</option>
          {mergedTeams.map((tm) => (
            <option key={tm.id} value={tm.id}>{tm.name}</option>
          ))}
        </select>
      </div>

      {/* Items Table */}
      <div className="card overflow-x-auto">
        <table className="w-full text-sm font-body">
          <thead className="bg-sand-100 dark:bg-white/5 text-xs">
            <tr>
              <th className="text-right p-3">{t("الأداة", "Item")}</th>
              <th className="text-right p-3">{t("التصنيف", "Category")}</th>
              <th className="text-right p-3">{t("المكان / الفريق", "Team")}</th>
              <th className="text-right p-3">{t("المتوفر / الكلي", "Avail / Total")}</th>
              <th className="text-right p-3">{t("الحالة", "Status")}</th>
              {isWarehouseMember && <th className="text-right p-3">{t("إدارة", "Actions")}</th>}
            </tr>
          </thead>
          <tbody>
            {filtered.map((it) => {
              const cat = INVENTORY_CATEGORIES.find((c) => c.id === it.category);
              const av = Number(it.availableQty ?? it.quantity ?? 0);
              const tot = Number(it.quantity || 0);
              const st = getInventoryStatus(av, tot);
              return (
                <tr key={it.id} className="border-t border-ink/5 dark:border-white/10">
                  <td className="p-3">
                    <p className="font-bold text-teal-950 dark:text-sand-50">{it.name}</p>
                    {it.notes && <p className="text-[11px] text-ink/55 dark:text-sand-100/55">{it.notes}</p>}
                  </td>
                  <td className="p-3 text-xs whitespace-nowrap">{cat ? (lang === "ar" ? cat.ar : cat.en) : "—"}</td>
                  <td className="p-3 text-xs whitespace-nowrap">{it.teamName || t("المخزن العام", "Central")}</td>
                  <td className="p-3 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      {isWarehouseMember && (
                        <button onClick={() => adjustQty(it, -1)} className="w-6 h-6 rounded bg-sand-100 dark:bg-white/10 font-bold text-xs">−</button>
                      )}
                      <span className="font-bold text-xs">{av} / {tot}</span>
                      {isWarehouseMember && (
                        <button onClick={() => adjustQty(it, 1)} className="w-6 h-6 rounded bg-sand-100 dark:bg-white/10 font-bold text-xs">+</button>
                      )}
                    </div>
                  </td>
                  <td className="p-3 whitespace-nowrap">
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${st.cls}`}>
                      {lang === "ar" ? st.ar : st.en}
                    </span>
                  </td>
                  {isWarehouseMember && (
                    <td className="p-3 whitespace-nowrap">
                      <div className="flex gap-2 text-xs font-bold">
                        <button onClick={() => openEdit(it)} className="text-teal-900 dark:text-gold-400">{t("تعديل", "Edit")}</button>
                        <button onClick={() => removeItem(it)} className="text-bad">{t("حذف", "Delete")}</button>
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
            {!filtered.length && (
              <tr>
                <td colSpan={isWarehouseMember ? 6 : 5} className="p-8 text-center text-ink/40 dark:text-sand-100/40 text-sm">
                  {t("لا توجد أدوات مسجلة مطابقة للبحث حالياً.", "No matching items found.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Add / Edit Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowForm(false)}>
          <form onSubmit={saveItem} className="card max-w-md w-full p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display font-bold text-lg text-teal-950 dark:text-gold-400">
              {editing ? t("تعديل أداة", "Edit Item") : t("إضافة أداة جديدة للمخزن", "Add Warehouse Item")}
            </h3>
            <div>
              <label className="field-label">{t("اسم الأداة", "Item Name")}</label>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required placeholder={t("مثال: كرات قدم مقاس 5", "e.g., Football Size 5")} className="field-input" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="field-label">{t("التصنيف", "Category")}</label>
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="field-input text-xs">
                  {INVENTORY_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{lang === "ar" ? c.ar : c.en}</option>)}
                </select>
              </div>
              <div>
                <label className="field-label">{t("الفريق / المخزن", "Team / Location")}</label>
                <select value={form.teamId} onChange={(e) => setForm({ ...form, teamId: e.target.value })} className="field-input text-xs">
                  <option value="">{t("المخزن العام", "Central")}</option>
                  {mergedTeams.map((tm) => <option key={tm.id} value={tm.id}>{tm.name}</option>)}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="field-label">{t("إجمالي الكمية", "Total Qty")}</label>
                <input type="number" min="0" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} className="field-input" required />
              </div>
              <div>
                <label className="field-label">{t("المتوفر حالياً", "Available Qty")}</label>
                <input type="number" min="0" value={form.availableQty} onChange={(e) => setForm({ ...form, availableQty: e.target.value })} className="field-input" required />
              </div>
            </div>
            <div>
              <label className="field-label">{t("ملاحظات", "Notes")}</label>
              <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="field-input resize-none" placeholder={t("الحالة، العهدة، مكان الحفظ...", "Condition, custody, shelf...")} />
            </div>
            <div className="flex gap-2">
              <button className="flex-1 bg-teal-900 text-sand-50 py-2.5 rounded-xl font-body font-bold text-sm">{t("حفظ", "Save")}</button>
              <button type="button" onClick={() => setShowForm(false)} className="px-4 border border-ink/15 dark:border-white/15 rounded-xl font-body text-sm">{t("إلغاء", "Cancel")}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );

  if (embedded) return body;
  return (
    <div className="min-h-screen bg-sand-50 dark:bg-[#120B0D] pb-12">
      <TopBar title={t("المخزن — خدمة الرياضة بمصر", "Warehouse — Egypt Sports Coalition")} />
      <main className="max-w-6xl mx-auto px-4 py-6">{body}</main>
    </div>
  );
}

function WStat({ label, value, tone }) {
  const color = tone === "good" ? "text-good" : tone === "bad" ? "text-bad" : tone === "gold" ? "text-gold-600 dark:text-gold-400" : "text-teal-900 dark:text-sand-50";
  return (
    <div className="card p-4 text-center">
      <p className={`font-display font-extrabold text-2xl ${color}`}>{value}</p>
      <p className="font-body text-ink/60 dark:text-sand-100/60 text-xs mt-1">{label}</p>
    </div>
  );
}
