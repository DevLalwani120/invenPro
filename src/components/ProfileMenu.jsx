import { useState, useRef, useEffect } from "react";
import { User, Lock, LogOut, Eye, EyeOff, Mail } from "lucide-react";
import { Toast, useToast, Field, inputCls, Modal, SaveBtn } from "./ui";
import { changeDisplayName, changePassword, logout } from "../firebase/auth";

/**
 * Profile button shown next to the alert bell.
 * Lets the signed-in user change their NAME and PASSWORD (email is read-only).
 */
export default function ProfileMenu({ user, displayName }) {
  const [open, setOpen]       = useState(false);
  const [showModal, setShow]  = useState(false);
  const [toast, showToast]    = useToast();
  const ref = useRef(null);

  const name = displayName || user?.displayName || "User";

  // name form
  const [newName, setNewName]   = useState(name);
  const [savingName, setSavingName] = useState(false);

  // password form
  const [curPass, setCurPass]   = useState("");
  const [newPass, setNewPass]   = useState("");
  const [confPass, setConfPass] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [savingPass, setSavingPass] = useState(false);

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const openModal = () => {
    setNewName(name); setCurPass(""); setNewPass(""); setConfPass("");
    setOpen(false); setShow(true);
  };

  const saveName = async (e) => {
    e.preventDefault();
    if (!newName.trim()) { showToast("Name cannot be empty", "error"); return; }
    setSavingName(true);
    try {
      await changeDisplayName(newName);
      showToast("Name updated!");
    } catch (err) {
      showToast(err.message || "Could not update name", "error");
    } finally { setSavingName(false); }
  };

  const savePassword = async (e) => {
    e.preventDefault();
    if (newPass.length < 6)     { showToast("New password must be at least 6 characters", "error"); return; }
    if (newPass !== confPass)   { showToast("New passwords do not match", "error"); return; }
    setSavingPass(true);
    try {
      await changePassword(curPass, newPass);
      setCurPass(""); setNewPass(""); setConfPass("");
      showToast("Password changed!");
    } catch (err) {
      const bad = ["auth/wrong-password", "auth/invalid-credential"].includes(err.code);
      showToast(bad ? "Current password is incorrect" : (err.message || "Could not change password"), "error");
    } finally { setSavingPass(false); }
  };

  return (
    <div className="relative" ref={ref}>
      <Toast toast={toast}/>
      <button onClick={() => setOpen(o => !o)} title="Profile"
        className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-bold text-sm shadow-sm hover:shadow-md transition-all"
        style={{background:"linear-gradient(135deg,#0f766e,#0d9488)"}}>
        {name.trim().charAt(0).toUpperCase() || <User size={16}/>}
      </button>

      {open && (
        <div className="absolute right-0 top-12 w-64 bg-white rounded-2xl shadow-2xl border border-slate-100 z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 bg-slate-50">
            <p className="font-bold text-slate-800 text-sm truncate">{name}</p>
            <p className="text-slate-400 text-xs truncate">{user?.email}</p>
          </div>
          <button onClick={openModal}
            className="w-full flex items-center gap-2.5 px-4 py-3 text-sm text-slate-600 hover:bg-slate-50 transition-colors">
            <User size={15}/> Edit profile
          </button>
          <button onClick={logout}
            className="w-full flex items-center gap-2.5 px-4 py-3 text-sm text-red-500 hover:bg-red-50 transition-colors border-t border-slate-100">
            <LogOut size={15}/> Sign Out
          </button>
        </div>
      )}

      <Modal open={showModal} onClose={() => setShow(false)} title="My Profile">
        <div className="space-y-6">
          <form onSubmit={saveName} className="space-y-3">
            <Field label="Email (cannot be changed)">
              <div className="relative">
                <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
                <input value={user?.email || ""} disabled className={`${inputCls} pl-9 bg-slate-50 text-slate-500`}/>
              </div>
            </Field>
            <Field label="Name">
              <input value={newName} onChange={e => setNewName(e.target.value)} className={inputCls} required/>
            </Field>
            <div className="flex"><SaveBtn disabled={savingName}>{savingName ? "Saving…" : "Save Name"}</SaveBtn></div>
          </form>

          <form onSubmit={savePassword} className="space-y-3 pt-5 border-t border-slate-100">
            <p className="text-sm font-semibold text-slate-700 flex items-center gap-2"><Lock size={14}/> Change password</p>
            <Field label="Current password">
              <input type={showPass ? "text" : "password"} value={curPass}
                onChange={e => setCurPass(e.target.value)} className={inputCls} required/>
            </Field>
            <Field label="New password (min 6 characters)">
              <div className="relative">
                <input type={showPass ? "text" : "password"} value={newPass}
                  onChange={e => setNewPass(e.target.value)} className={`${inputCls} pr-10`} required/>
                <button type="button" onClick={() => setShowPass(s => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                  {showPass ? <EyeOff size={16}/> : <Eye size={16}/>}
                </button>
              </div>
            </Field>
            <Field label="Confirm new password">
              <input type={showPass ? "text" : "password"} value={confPass}
                onChange={e => setConfPass(e.target.value)} className={inputCls} required/>
            </Field>
            <div className="flex"><SaveBtn disabled={savingPass}>{savingPass ? "Updating…" : "Change Password"}</SaveBtn></div>
          </form>
        </div>
      </Modal>
    </div>
  );
}
