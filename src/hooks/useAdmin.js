import { useState, useEffect, useCallback } from "react";
import {
  getCategories, addCategory, updateCategory, deleteCategory,
  getUnits, addUnit, updateUnit, deleteUnit,
  getEvents, addEvent, updateEvent, deleteEvent,
  getUsers, updateUser, getLoginLogs, listenUsers,
} from "../firebase/admin";
import { adminCreateUser } from "../firebase/adminUsers";

export function useAdmin(uid, live = false) {
  const [categories, setCategories] = useState([]);
  const [units,      setUnits]      = useState([]);
  const [events,     setEvents]     = useState([]);
  const [users,      setUsers]      = useState([]);
  const [loginLogs,  setLoginLogs]  = useState([]);
  const [loading,    setLoading]    = useState(true);
  const [error,      setError]      = useState(null);

  // silent = true -> refresh data in the background without the full-page
  // spinner (used after add/edit/delete so open modals and toasts survive).
  const fetchAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [c, u, ev, us, ll] = await Promise.all([
        getCategories(), getUnits(), getEvents(), getUsers(), getLoginLogs()
      ]);
      setCategories(c);
      setUnits(u);
      setEvents(ev);
      setUsers(us);
      setLoginLogs(ll);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  // Re-fetch when the signed-in user changes (data is loaded before login too)
  useEffect(() => { fetchAll(); }, [fetchAll, uid]);

  // Admins get a live users list, so signup requests show up without refresh.
  useEffect(() => {
    if (!uid || !live) return undefined;
    return listenUsers((list) => setUsers(list));
  }, [uid, live]);

  const wrap = (fn) => async (...args) => { await fn(...args); await fetchAll(true); };

  return {
    categories, units, events, users, loginLogs, loading, error,
    refetch:        () => fetchAll(false),
    addCategory:    wrap(addCategory),
    updateCategory: wrap((id, d) => updateCategory(id, d)),
    deleteCategory: wrap(deleteCategory),
    addUnit:        wrap(addUnit),
    updateUnit:     wrap((id, d) => updateUnit(id, d)),
    deleteUnit:     wrap(deleteUnit),
    addEvent:       wrap((name, type) => addEvent(name, type)),
    updateEvent:    wrap((id, d) => updateEvent(id, d)),
    deleteEvent:    wrap(deleteEvent),
    updateUser:     wrap((id, d) => updateUser(id, d)),
    addUser:        wrap((data) => adminCreateUser(data)),
  };
}