import { useState, useEffect, useMemo } from "react";
import { listenItems, addItem, updateItem, deleteItem } from "../firebase/items";
import { listenBatches, addBatch, updateBatch, deleteBatch } from "../firebase/batches";
import { listenLedger, addLedger, updateLedger, deleteLedger } from "../firebase/ledger";
import { listenEntries } from "../firebase/entries";
import { computeStockMap, buildBatchTransactionMap, computeClosingQty } from "../firebase/stock";

const EXPIRY_WARN_DAYS = 15;

/**
 * @param events  events list (Add/Less types)
 * @param enabled true only once a user is signed in AND allowed in. Listeners start
 *                at that moment (not at page load), so the very first login no longer
 *                hangs on "Loading from Firebase…" because the listeners were opened
 *                before the user was authenticated.
 */
export function useInventory(events, enabled = true) {
  const [items,    setItems]    = useState([]);
  const [batches,  setBatches]  = useState([]);
  const [ledger,   setLedger]   = useState([]);
  const [entries,  setEntries]  = useState([]);
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState(null);

  // ── Live listeners — started only when enabled, restarted on login/logout ───
  useEffect(() => {
    if (!enabled) {
      setItems([]); setBatches([]); setLedger([]); setEntries([]);
      setError(null);
      setLoading(true);
      return undefined;
    }

    setLoading(true);
    setError(null);

    let loadedCount = 0;
    let finished = false;
    const finish = () => { if (!finished) { finished = true; setLoading(false); } };
    const markLoaded = () => {
      loadedCount++;
      if (loadedCount >= 4) finish();
    };
    // A failed listener must never leave the app spinning forever
    const onErr = (err) => {
      setError(err?.message || "Could not load data from Firebase");
      finish();
    };

    // Safety net: if nothing answers within 20s, stop the spinner and say so
    const timer = setTimeout(() => {
      if (!finished) { setError("Firebase is taking too long to respond. Please reload the page."); finish(); }
    }, 20000);

    const unsubItems   = listenItems((data)   => { setItems(data);   markLoaded(); }, onErr);
    const unsubBatches = listenBatches((data) => { setBatches(data); markLoaded(); }, onErr);
    const unsubLedger  = listenLedger((data)  => { setLedger(data);  markLoaded(); }, onErr);
    const unsubEntries = listenEntries((data) => { setEntries(data); markLoaded(); }, onErr);

    return () => {
      clearTimeout(timer);
      unsubItems(); unsubBatches(); unsubLedger(); unsubEntries();
    };
  }, [enabled]);

  const eventMap = useMemo(
    () => Object.fromEntries((events || []).map(e => [e.id, e])),
    [events]
  );

  // ── Computed stock (live, derived from entries — never stored back) ──
  const batchTxnMap = useMemo(
    () => buildBatchTransactionMap(entries, eventMap),
    [entries, eventMap]
  );

  const stockMap = useMemo(
    () => computeStockMap(items, batches, batchTxnMap),
    [items, batches, batchTxnMap]
  );

  // ── Alerts (use live computed closing qty, not frozen opening qty) ──
  const now  = new Date();
  const warn = new Date(now.getTime() + EXPIRY_WARN_DAYS * 864e5);

  const closingQtyMap = useMemo(() => {
    const map = {};
    batches.forEach((b) => {
      map[b.id] = computeClosingQty(b, batchTxnMap);
    });
    return map;
  }, [batches, batchTxnMap]);

  const itemMap = useMemo(
    () => Object.fromEntries(items.map((i) => [i.id, i])),
    [items]
  );

  const expiredBatches  = batches.filter((b) =>
    b.expiryDate && b.expiryDate < now && (closingQtyMap[b.id] ?? 0) > 0 && !itemMap[b.itemId]?.alertExempt
  );
  const expiringBatches = batches.filter((b) =>
    b.expiryDate && b.expiryDate >= now && b.expiryDate <= warn && (closingQtyMap[b.id] ?? 0) > 0 && !itemMap[b.itemId]?.alertExempt
  );
  const lowStockItems   = items.filter((item) =>
    !item.alertExempt && item.minStockLevel != null && (stockMap[item.id] ?? 0) <= Number(item.minStockLevel)
  );
  const totalAlerts = expiredBatches.length + expiringBatches.length + lowStockItems.length;

  return {
    items, batches, ledger, entries, stockMap, batchTxnMap,
    loading, error,
    expiredBatches, expiringBatches, lowStockItems, totalAlerts,
    addItem, updateItem, deleteItem,
    addBatch, updateBatch, deleteBatch,
    addLedger, updateLedger, deleteLedger,
  };
}
