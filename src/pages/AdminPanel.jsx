import { useState } from "react";
import { Plus, Trash2, ShieldCheck, Users, Tag, Ruler, Clock, CheckCircle, XCircle, RefreshCw, Zap, ArrowUpCircle, ArrowDownCircle, BellOff, Search, UserPlus, Eye, EyeOff, Pencil, UserCheck } from "lucide-react";
import { format } from "date-fns";
import { Toast, useToast, Field, inputCls, Modal, SaveBtn } from "../components/ui";

const TABS = [
  { id:"categories", label:"Categories",   icon:Tag       },
  { id:"units",      label:"Units",        icon:Ruler     },
  { id:"events",     label:"Event Master", icon:Zap        },
  { id:"alerts",     label:"Alert Exceptions", icon:BellOff },
  { id:"requests",   label:"Requests",     icon:UserCheck },
  { id:"users",      label:"Users",        icon:Users     },
  { id:"logs",       label:"Login Report", icon:Clock     },
];

// ── Master list editor (Categories / Units) ───────────────────
function MasterList({ items, onAdd, onToggle, onDelete, noun }) {
  const [newName, setNewName] = useState("");
  const [saving,  setSaving]  = useState(false);
  const [busyId,  setBusyId]  = useState(null);
  const [toast,   showToast]  = useToast();

  const handleAdd = async () => {
    const name = newName.trim();
    if (!name) return;
    const exists = items.some(i => i.name.toLowerCase() === name.toLowerCase());
    if (exists) { showToast(`"${name}" already exists`, "error"); return; }
    setSaving(true);
    try {
      await onAdd(name);
      setNewName("");
      showToast(`${noun} added!`);
    } catch { showToast(`Error adding ${noun}`, "error"); }
    finally   { setSaving(false); }
  };

  const handleToggle = async (item) => {
    setBusyId(item.id);
    try { await onToggle(item.id, { active: !(item.active !== false) }); }
    catch { showToast("Error updating status", "error"); }
    finally { setBusyId(null); }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Delete "${item.name}"? This cannot be undone.`)) return;
    setBusyId(item.id);
    try { await onDelete(item.id); showToast(`${noun} deleted`); }
    catch { showToast(`Error deleting ${noun}`, "error"); }
    finally { setBusyId(null); }
  };

  return (
    <div className="space-y-4">
      <Toast toast={toast}/>
      <div className="flex gap-3">
        <input value={newName} onChange={e => setNewName(e.target.value)}
          placeholder={`New ${noun} name…`}
          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); handleAdd(); } }}
          className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400"/>
        <button onClick={handleAdd} disabled={saving || !newName.trim()}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-50 transition-all"
          style={{background:"linear-gradient(135deg,#0f766e,#0d9488)"}}>
          <Plus size={15}/>{saving ? "Adding…" : `Add ${noun}`}
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        {items.length === 0 ? (
          <div className="py-10 text-center text-slate-400 text-sm">
            No {noun.toLowerCase()}s yet — add your first one above
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold text-xs uppercase tracking-wide">
                <th className="text-left px-5 py-3.5">#</th>
                <th className="text-left px-5 py-3.5">{noun} Name</th>
                <th className="text-left px-5 py-3.5">Status</th>
                <th className="text-left px-5 py-3.5">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, idx) => (
                <tr key={item.id} className="border-b border-slate-50 hover:bg-slate-50/60 transition-colors">
                  <td className="px-5 py-3.5 text-slate-400 text-xs">{idx+1}</td>
                  <td className="px-5 py-3.5 font-semibold text-slate-800">{item.name}</td>
                  <td className="px-5 py-3.5">
                    {item.active !== false
                      ? <span className="flex items-center gap-1 text-xs font-semibold text-emerald-600 bg-emerald-50 px-2 py-1 rounded-lg w-fit"><CheckCircle size={11}/>Active</span>
                      : <span className="flex items-center gap-1 text-xs font-semibold text-slate-400 bg-slate-100 px-2 py-1 rounded-lg w-fit"><XCircle size={11}/>Inactive</span>
                    }
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex gap-2">
                      <button onClick={() => handleToggle(item)} disabled={busyId === item.id}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50
                          ${item.active !== false
                            ? "bg-slate-100 text-slate-600 hover:bg-slate-200"
                            : "bg-emerald-50 text-emerald-600 hover:bg-emerald-100"
                          }`}>
                        {item.active !== false ? "Deactivate" : "Activate"}
                      </button>
                      <button onClick={() => handleDelete(item)} disabled={busyId === item.id}
                        className="p-1.5 rounded-lg hover:bg-red-50 text-red-400 transition-colors disabled:opacity-50">
                        <Trash2 size={14}/>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ── Event Master tab — name + type (Add/Less) ──────────────────
function EventMaster({ events, onAdd, onToggle, onDelete }) {
  const [name,   setName]   = useState("");
  const [type,   setType]   = useState("Add");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [toast,  showToast] = useToast();

  const handleAdd = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const exists = events.some(e => e.name.toLowerCase() === trimmed.toLowerCase());
    if (exists) { showToast(`"${trimmed}" already exists`, "error"); return; }
    setSaving(true);
    try {
      await onAdd(trimmed, type);
      setName("");
      showToast("Event added!");
    } catch { showToast("Error adding event", "error"); }
    finally   { setSaving(false); }
  };

  const handleToggle = async (item) => {
    setBusyId(item.id);
    try { await onToggle(item.id, { active: !(item.active !== false) }); }
    catch { showToast("Error updating status", "error"); }
    finally { setBusyId(null); }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Delete "${item.name}"? This cannot be undone.`)) return;
    setBusyId(item.id);
    try { await onDelete(item.id); showToast("Event deleted"); }
    catch { showToast("Error deleting event", "error"); }
    finally { setBusyId(null); }
  };

  return (
    <div className="space-y-4">
      <Toast toast={toast}/>

      {/* Add new event */}
      <div className="flex gap-3 items-end">
        <div className="flex-1">
          <Field label="Event Name">
            <input value={name} onChange={e => setName(e.target.value)}
              placeholder="e.g. Damage, Bonus, Sample Given"
              onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); handleAdd(); } }}
              className={inputCls}/>
          </Field>
        </div>
        <div className="w-40">
          <Field label="Type">
            <select value={type} onChange={e => setType(e.target.value)} className={inputCls}>
              <option value="Add">Add (+)</option>
              <option value="Less">Less (−)</option>
            </select>
          </Field>
        </div>
        <button onClick={handleAdd} disabled={saving || !name.trim()}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-50 transition-all whitespace-nowrap"
          style={{background:"linear-gradient(135deg,#0f766e,#0d9488)"}}>
          <Plus size={15}/>{saving ? "Adding…" : "Add Event"}
        </button>
      </div>

      {/* List */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        {events.length === 0 ? (
          <div className="py-10 text-center text-slate-400 text-sm">
            No events yet — add your first one above
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold text-xs uppercase tracking-wide">
                <th className="text-left px-5 py-3.5">#</th>
                <th className="text-left px-5 py-3.5">Event Name</th>
                <th className="text-left px-5 py-3.5">Type</th>
                <th className="text-left px-5 py-3.5">Status</th>
                <th className="text-left px-5 py-3.5">Actions</th>
              </tr>
            </thead>
            <tbody>
              {events.map((item, idx) => (
                <tr key={item.id} className="border-b border-slate-50 hover:bg-slate-50/60 transition-colors">
                  <td className="px-5 py-3.5 text-slate-400 text-xs">{idx+1}</td>
                  <td className="px-5 py-3.5 font-semibold text-slate-800">{item.name}</td>
                  <td className="px-5 py-3.5">
                    {item.type === "Add"
                      ? <span className="flex items-center gap-1 text-xs font-semibold text-emerald-600 bg-emerald-50 px-2 py-1 rounded-lg w-fit"><ArrowUpCircle size={12}/>Add (+)</span>
                      : <span className="flex items-center gap-1 text-xs font-semibold text-red-500 bg-red-50 px-2 py-1 rounded-lg w-fit"><ArrowDownCircle size={12}/>Less (−)</span>
                    }
                  </td>
                  <td className="px-5 py-3.5">
                    {item.active !== false
                      ? <span className="flex items-center gap-1 text-xs font-semibold text-emerald-600 bg-emerald-50 px-2 py-1 rounded-lg w-fit"><CheckCircle size={11}/>Active</span>
                      : <span className="flex items-center gap-1 text-xs font-semibold text-slate-400 bg-slate-100 px-2 py-1 rounded-lg w-fit"><XCircle size={11}/>Inactive</span>
                    }
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex gap-2">
                      <button onClick={() => handleToggle(item)} disabled={busyId === item.id}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50
                          ${item.active !== false
                            ? "bg-slate-100 text-slate-600 hover:bg-slate-200"
                            : "bg-emerald-50 text-emerald-600 hover:bg-emerald-100"
                          }`}>
                        {item.active !== false ? "Deactivate" : "Activate"}
                      </button>
                      <button onClick={() => handleDelete(item)} disabled={busyId === item.id}
                        className="p-1.5 rounded-lg hover:bg-red-50 text-red-400 transition-colors disabled:opacity-50">
                        <Trash2 size={14}/>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ── Alert Exceptions tab — mark items to skip in daily email alerts ──
function AlertExceptionsTab({ items, stockMap, onToggleItem }) {
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [toast,  showToast] = useToast();

  const q = search.trim().toLowerCase();
  const filtered = items.filter(i =>
    i.name?.toLowerCase().includes(q) || i.category?.toLowerCase().includes(q)
  );
  const exemptCount = items.filter(i => i.alertExempt).length;

  const handleToggle = async (item) => {
    setBusyId(item.id);
    try {
      await onToggleItem(item.id, { alertExempt: !item.alertExempt });
      showToast(item.alertExempt ? `"${item.name}" will get alerts again` : `"${item.name}" excluded from email alerts`);
    } catch {
      showToast("Error updating item", "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <Toast toast={toast}/>

      <div className="bg-blue-50 border border-blue-100 rounded-xl px-4 py-2.5 text-xs text-blue-700">
        🔕 Items marked here are skipped from the daily email alert — low stock, expired, and expiring-soon warnings for them won't be emailed. They still show normally everywhere else in the app.
      </div>

      <div className="relative">
        <Search size={15} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"/>
        <input value={search} onChange={e => setSearch(e.target.value)}
          placeholder="Search by item name or category…"
          className="w-full pl-11 pr-4 py-3 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-400 shadow-sm"/>
      </div>

      <p className="text-xs text-slate-400">{exemptCount} item{exemptCount !== 1 ? "s" : ""} currently excluded from alerts</p>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-10 text-center text-slate-400 text-sm">No items found</div>
        ) : (
          <div className="max-h-[60vh] overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0">
                <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold text-xs uppercase tracking-wide">
                  {["Item","Category","Current Stock","Min Level","Alert Status","Action"].map(h=>(
                    <th key={h} className="text-left px-5 py-3.5">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => (
                  <tr key={item.id} className={`border-b border-slate-50 hover:bg-slate-50/60 transition-colors ${item.alertExempt ? "bg-slate-50/40" : ""}`}>
                    <td className="px-5 py-3.5 font-semibold text-slate-800">{item.name}</td>
                    <td className="px-5 py-3.5 text-slate-500">{item.category || "—"}</td>
                    <td className="px-5 py-3.5 text-slate-600">{stockMap[item.id] ?? 0} {item.unit}</td>
                    <td className="px-5 py-3.5 text-slate-500">{item.minStockLevel ?? "—"}</td>
                    <td className="px-5 py-3.5">
                      {item.alertExempt
                        ? <span className="flex items-center gap-1 text-xs font-semibold text-slate-500 bg-slate-100 px-2 py-1 rounded-lg w-fit"><EyeOff size={11}/>Excluded</span>
                        : <span className="flex items-center gap-1 text-xs font-semibold text-emerald-600 bg-emerald-50 px-2 py-1 rounded-lg w-fit"><Eye size={11}/>Alerting</span>
                      }
                    </td>
                    <td className="px-5 py-3.5">
                      <button onClick={() => handleToggle(item)} disabled={busyId === item.id}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50
                          ${item.alertExempt
                            ? "bg-emerald-50 text-emerald-600 hover:bg-emerald-100"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                          }`}>
                        {item.alertExempt ? "Re-enable Alerts" : "Exclude from Alerts"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Access Requests tab — approve / decline signup requests ───
const toDate = (v) => v?.toDate?.() ?? (v instanceof Date ? v : null);

function RequestsTab({ requests, onDecide }) {
  const [toast, showToast] = useToast();
  const [busyId, setBusyId] = useState(null);

  const sorted = [...requests].sort((a, b) => {
    if ((a.status === "pending") !== (b.status === "pending")) return a.status === "pending" ? -1 : 1;
    return (toDate(b.requestedAt)?.getTime() ?? 0) - (toDate(a.requestedAt)?.getTime() ?? 0);
  });

  const decide = async (u, approve) => {
    setBusyId(u.id);
    try {
      await onDecide(u.id, approve
        ? { status: "approved", active: true, approvedAt: new Date() }
        : { status: "rejected", active: false, rejectedAt: new Date() });
      showToast(approve ? `${u.name || u.email} approved — they can access the site now` : "Request declined");
    } catch {
      showToast("Error updating request", "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <Toast toast={toast}/>
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        {sorted.length === 0 ? (
          <div className="py-10 text-center text-slate-400 text-sm">No access requests.</div>
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold text-xs uppercase tracking-wide">
                {["#","Name","Email","Requested","Status","Actions"].map(h=>(
                  <th key={h} className="text-left px-5 py-3.5">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((u, idx) => {
                const when = toDate(u.requestedAt);
                const pending = u.status === "pending";
                return (
                  <tr key={u.id} className="border-b border-slate-50 hover:bg-slate-50/60 transition-colors">
                    <td className="px-5 py-4 text-slate-400 text-xs">{idx+1}</td>
                    <td className="px-5 py-4 font-semibold text-slate-800">{u.name || "—"}</td>
                    <td className="px-5 py-4 text-slate-500">{u.email}</td>
                    <td className="px-5 py-4 text-slate-500 text-xs">{when ? format(when, "dd MMM yyyy · hh:mm a") : "—"}</td>
                    <td className="px-5 py-4">
                      <span className={`px-2.5 py-1 rounded-lg text-xs font-semibold
                        ${pending ? "bg-amber-50 text-amber-700" : "bg-red-50 text-red-600"}`}>
                        {pending ? "Pending" : "Declined"}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex gap-2">
                        <button onClick={() => decide(u, true)} disabled={busyId === u.id}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-600 hover:bg-emerald-100 transition-colors disabled:opacity-50">
                          Approve
                        </button>
                        {pending && (
                          <button onClick={() => decide(u, false)} disabled={busyId === u.id}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-50 text-red-500 hover:bg-red-100 transition-colors disabled:opacity-50">
                            Decline
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Users tab ─────────────────────────────────────────────────
const EMPTY_USER_FORM = { name: "", email: "", password: "", role: "user" };

function UsersTab({ users, onToggle, onAddUser, currentUid, isSuperAdmin, superAdminEmail }) {
  const [toast, showToast]   = useToast();
  const [busyId, setBusyId]  = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm]       = useState(EMPTY_USER_FORM);
  const [creating, setCreating] = useState(false);

  // Edit user
  const [editUser, setEditUser] = useState(null);
  const [editForm, setEditForm] = useState({ name: "", role: "user", active: true });
  const [saving, setSaving]     = useState(false);

  const isSuperAdminUser = (u) =>
    !!u?.email && !!superAdminEmail && u.email.toLowerCase() === superAdminEmail.toLowerCase();

  const handleToggle = async (uid, active) => {
    setBusyId(uid);
    try {
      await onToggle(uid, { active: !active });
      showToast(`User ${!active ? "activated" : "deactivated"}!`);
    } catch {
      showToast("Error updating user", "error");
    } finally {
      setBusyId(null);
    }
  };

  const openAdd = () => { setForm(EMPTY_USER_FORM); setShowAdd(true); };

  const openEdit = (user) => {
    setEditUser(user);
    setEditForm({
      name:   user.name || "",
      role:   user.role === "admin" ? "admin" : "user",
      active: user.active !== false,
    });
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim()) {
      showToast("Enter a name and email", "error"); return;
    }
    if (form.password.length < 6) {
      showToast("Password must be at least 6 characters", "error"); return;
    }
    setCreating(true);
    try {
      await onAddUser(form);
      showToast(`"${form.name.trim()}" added — they can log in now!`);
      setShowAdd(false);
    } catch (err) {
      showToast(err.message || "Error creating user", "error");
    } finally {
      setCreating(false);
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editUser) return;
    if (!editForm.name.trim()) {
      showToast("Name cannot be empty", "error"); return;
    }

    const targetIsSuper = isSuperAdminUser(editUser);
    const targetIsSelf  = editUser.id === currentUid;

    // Super admin and yourself can only have the name changed — role / status
    // are locked so nobody can lock themselves (or the super admin) out.
    const payload = { name: editForm.name.trim() };
    if (!targetIsSuper && !targetIsSelf) {
      payload.role   = editForm.role;
      payload.active = editForm.active;
    }

    setSaving(true);
    try {
      await onToggle(editUser.id, payload);
      showToast(`"${payload.name}" updated!`);
      setEditUser(null);
    } catch (err) {
      showToast(err.message || "Error updating user", "error");
    } finally {
      setSaving(false);
    }
  };

  const editTargetIsSuper = isSuperAdminUser(editUser);
  const editTargetIsSelf  = editUser?.id === currentUid;
  const editLocked        = editTargetIsSuper || editTargetIsSelf;

  return (
    <div className="space-y-4">
      <Toast toast={toast}/>

      {/* Add user modal */}
      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add New User">
        <form onSubmit={handleCreate} className="space-y-4">
          <Field label="Name *">
            <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              placeholder="Full name" className={inputCls} required/>
          </Field>
          <Field label="Email *">
            <input type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
              placeholder="name@example.com" className={inputCls} required/>
          </Field>
          <Field label="Password *">
            <input type="password" value={form.password} onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
              placeholder="Min 6 characters" className={inputCls} required/>
          </Field>
          <Field label="Role">
            <select value={form.role} onChange={e => setForm(f => ({ ...f, role: e.target.value }))} className={inputCls}>
              <option value="user">User</option>
              <option value="admin">Admin</option>
            </select>
          </Field>
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={() => setShowAdd(false)}
              className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-sm font-medium hover:bg-slate-50 transition-colors">
              Cancel
            </button>
            <SaveBtn disabled={creating}>{creating ? "Creating…" : "Create User"}</SaveBtn>
          </div>
        </form>
      </Modal>

      {/* Edit user modal */}
      <Modal open={!!editUser} onClose={() => setEditUser(null)} title="Edit User">
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <Field label="Name *">
            <input value={editForm.name} onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))}
              placeholder="Full name" className={inputCls} required/>
          </Field>
          <Field label="Email">
            <input value={editUser?.email || ""} disabled
              className={`${inputCls} bg-slate-50 text-slate-400 cursor-not-allowed`}/>
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Role">
              <select value={editForm.role} disabled={editLocked}
                onChange={e => setEditForm(f => ({ ...f, role: e.target.value }))}
                className={`${inputCls} ${editLocked ? "bg-slate-50 text-slate-400 cursor-not-allowed" : ""}`}>
                <option value="user">User</option>
                <option value="admin">Admin</option>
              </select>
            </Field>
            <Field label="Status">
              <select value={editForm.active ? "active" : "inactive"} disabled={editLocked}
                onChange={e => setEditForm(f => ({ ...f, active: e.target.value === "active" }))}
                className={`${inputCls} ${editLocked ? "bg-slate-50 text-slate-400 cursor-not-allowed" : ""}`}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </Field>
          </div>
          {editTargetIsSuper && (
            <p className="text-xs text-purple-700 bg-purple-50 border border-purple-100 rounded-xl px-3 py-2">
              This is the Super Admin account. Its role and status are fixed — only the name can be changed.
            </p>
          )}
          {!editTargetIsSuper && editTargetIsSelf && (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2">
              You can't change your own role or status. Only your name can be edited here.
            </p>
          )}
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={() => setEditUser(null)}
              className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-sm font-medium hover:bg-slate-50 transition-colors">
              Cancel
            </button>
            <SaveBtn disabled={saving}>{saving ? "Saving…" : "Save Changes"}</SaveBtn>
          </div>
        </form>
      </Modal>

      <div className="flex justify-end">
        <button onClick={openAdd}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-white text-sm font-semibold shadow-lg hover:shadow-xl transition-all hover:-translate-y-0.5"
          style={{background:"linear-gradient(135deg,#0f766e,#0d9488)"}}>
          <UserPlus size={15}/> Add User
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        {users.length === 0 ? (
          <div className="py-10 text-center text-slate-400 text-sm">
            No users found. Make sure users are saved to Firestore on signup.
          </div>
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold text-xs uppercase tracking-wide">
                {["#","Name","Email","Role","Status","Actions"].map(h=>(
                  <th key={h} className="text-left px-5 py-3.5">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {users.map((user, idx) => {
                const targetIsSuper = isSuperAdminUser(user);
                const targetIsSelf  = user.id === currentUid;
                // Only the Super Admin may edit the Super Admin's own record.
                const canEdit   = !targetIsSuper || isSuperAdmin;
                const canToggle = !targetIsSuper && !targetIsSelf;
                return (
                <tr key={user.id} className="border-b border-slate-50 hover:bg-slate-50/60 transition-colors">
                  <td className="px-5 py-4 text-slate-400 text-xs">{idx+1}</td>
                  <td className="px-5 py-4 font-semibold text-slate-800">
                    {user.name || "—"}
                    {targetIsSelf && <span className="ml-2 text-[10px] font-bold text-slate-400">(you)</span>}
                  </td>
                  <td className="px-5 py-4 text-slate-500">{user.email}</td>
                  <td className="px-5 py-4">
                    {targetIsSuper ? (
                      <span className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-purple-100 text-purple-800">
                        super admin
                      </span>
                    ) : (
                      <span className={`px-2.5 py-1 rounded-lg text-xs font-semibold
                        ${user.role === "admin" ? "bg-purple-50 text-purple-700" : "bg-blue-50 text-blue-700"}`}>
                        {user.role || "user"}
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-4">
                    {user.active !== false
                      ? <span className="flex items-center gap-1 text-xs font-semibold text-emerald-600 bg-emerald-50 px-2 py-1 rounded-lg w-fit"><CheckCircle size={11}/>Active</span>
                      : <span className="flex items-center gap-1 text-xs font-semibold text-red-500 bg-red-50 px-2 py-1 rounded-lg w-fit"><XCircle size={11}/>Inactive</span>
                    }
                  </td>
                  <td className="px-5 py-4">
                    <div className="flex gap-2">
                      {canEdit && (
                        <button onClick={() => openEdit(user)}
                          className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-teal-50 text-teal-700 hover:bg-teal-100 transition-colors">
                          <Pencil size={12}/> Edit
                        </button>
                      )}
                      {canToggle && (
                        <button onClick={() => handleToggle(user.id, user.active !== false)} disabled={busyId === user.id}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50
                            ${user.active !== false
                              ? "bg-red-50 text-red-500 hover:bg-red-100"
                              : "bg-emerald-50 text-emerald-600 hover:bg-emerald-100"
                            }`}>
                          {user.active !== false ? "Deactivate" : "Activate"}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Login Logs tab ────────────────────────────────────────────
function LogsTab({ loginLogs }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
      {loginLogs.length === 0 ? (
        <div className="py-10 text-center text-slate-400 text-sm">No login records yet</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold text-xs uppercase tracking-wide">
                {["#","Name","Email","Login Time","Device"].map(h=>(
                  <th key={h} className="text-left px-5 py-3.5">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loginLogs.map((log, idx) => (
                <tr key={log.id} className="border-b border-slate-50 hover:bg-slate-50/60 transition-colors">
                  <td className="px-5 py-4 text-slate-400 text-xs">{idx+1}</td>
                  <td className="px-5 py-4 font-semibold text-slate-800">{log.name || "—"}</td>
                  <td className="px-5 py-4 text-slate-500">{log.email}</td>
                  <td className="px-5 py-4 text-slate-600 whitespace-nowrap">
                    {log.loginAt ? format(log.loginAt, "dd MMM yyyy · hh:mm a") : "—"}
                  </td>
                  <td className="px-5 py-4">
                    <span className={`px-2.5 py-1 rounded-lg text-xs font-medium
                      ${log.device === "Mobile" ? "bg-purple-50 text-purple-700" : "bg-blue-50 text-blue-700"}`}>
                      {log.device || "Desktop"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Main Admin Page ───────────────────────────────────────────
export default function AdminPanel({
  categories, units, events, users, loginLogs, loading, error,
  items, stockMap,
  addCategory, updateCategory, deleteCategory,
  addUnit, updateUnit, deleteUnit,
  addEvent, updateEvent, deleteEvent,
  updateUser, updateItem, addUser, refetch,
  currentUid, isSuperAdmin, superAdminEmail,
}) {
  const [tab, setTab] = useState("categories");
  const requests   = users.filter(u => u.status === "pending" || u.status === "rejected");
  const pendingCnt = users.filter(u => u.status === "pending").length;
  const members    = users.filter(u => u.status !== "pending" && u.status !== "rejected");

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2" style={{fontFamily:"'Syne',sans-serif"}}>
            <ShieldCheck size={24} className="text-teal-600"/> Admin Panel
          </h1>
          <p className="text-slate-500 text-sm mt-0.5">Manage master data, users and login activity</p>
        </div>
        <button onClick={refetch}
          className="flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-sm hover:bg-slate-50 transition-colors">
          <RefreshCw size={14} className={loading ? "animate-spin" : ""}/>
          Refresh
        </button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-sm text-red-600">
          <strong>Error:</strong> {error}
        </div>
      )}

      <div className="flex gap-2 flex-wrap">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setTab(id)}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all
              ${tab === id
                ? "text-white shadow-md"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            style={tab === id ? {background:"linear-gradient(135deg,#0f766e,#0d9488)"} : {}}>
            <Icon size={15}/>{label}
            {id === "categories" && <span className="bg-white/20 text-xs px-1.5 py-0.5 rounded-md">{categories.length}</span>}
            {id === "units"      && <span className="bg-white/20 text-xs px-1.5 py-0.5 rounded-md">{units.length}</span>}
            {id === "events"     && <span className="bg-white/20 text-xs px-1.5 py-0.5 rounded-md">{events.length}</span>}
            {id === "alerts"     && <span className="bg-white/20 text-xs px-1.5 py-0.5 rounded-md">{items.filter(i => i.alertExempt).length}</span>}
            {id === "requests"   && pendingCnt > 0 && <span className="bg-amber-500 text-white text-xs px-1.5 py-0.5 rounded-md">{pendingCnt}</span>}
            {id === "users"      && <span className="bg-white/20 text-xs px-1.5 py-0.5 rounded-md">{members.length}</span>}
            {id === "logs"       && <span className="bg-white/20 text-xs px-1.5 py-0.5 rounded-md">{loginLogs.length}</span>}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-slate-400 gap-3">
          <div className="w-6 h-6 border-2 border-teal-500 border-t-transparent rounded-full animate-spin"/>
          <p className="text-sm">Loading…</p>
        </div>
      ) : (
        <>
          {tab === "categories" && (
            <MasterList items={categories} noun="Category"
              onAdd={addCategory} onToggle={updateCategory} onDelete={deleteCategory}/>
          )}
          {tab === "units" && (
            <MasterList items={units} noun="Unit"
              onAdd={addUnit} onToggle={updateUnit} onDelete={deleteUnit}/>
          )}
          {tab === "events" && (
            <EventMaster events={events}
              onAdd={addEvent} onToggle={updateEvent} onDelete={deleteEvent}/>
          )}
          {tab === "alerts" && (
            <AlertExceptionsTab items={items} stockMap={stockMap} onToggleItem={updateItem}/>
          )}
          {tab === "requests" && (
            <RequestsTab requests={requests} onDecide={updateUser}/>
          )}
          {tab === "users" && (
            <UsersTab users={members} onToggle={updateUser} onAddUser={addUser}
              currentUid={currentUid} isSuperAdmin={isSuperAdmin} superAdminEmail={superAdminEmail}/>
          )}
          {tab === "logs" && (
            <LogsTab loginLogs={loginLogs}/>
          )}
        </>
      )}
    </div>
  );
}