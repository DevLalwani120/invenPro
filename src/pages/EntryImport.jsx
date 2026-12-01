import { useMemo, useRef, useState } from "react";
import ExcelJS from "exceljs";
import { format } from "date-fns";
import { CheckCircle, Download, FileSpreadsheet, Loader2, Upload, X, AlertTriangle } from "lucide-react";
import { Toast, useToast, Empty } from "../components/ui";
import { computeClosingQty } from "../firebase/stock";

const HEADERS = ["Date", "Event", "Doc / Ref No", "Ledger Name (optional)", "Item", "Qty", "Rate", "Amount", "Batch No (optional)"];

const norm = (v) => String(v ?? "").trim().replace(/\s+/g, " ").toLowerCase();
// "Purchase (+)" / "Consumption (−)" -> "purchase" / "consumption"
const normEvent = (v) => norm(v).replace(/\s*\((\+|-|−)\)\s*$/, "");

function cellText(v) {
  if (v == null) return "";
  if (v instanceof Date) return format(v, "yyyy-MM-dd");
  if (typeof v === "object") {
    if (v.result != null) return cellText(v.result);
    if (v.richText) return v.richText.map((r) => r.text).join("").trim();
    if (v.text != null) return String(v.text).trim();
  }
  return String(v).trim();
}

function cellNumber(v) {
  const t = cellText(v);
  if (t === "") return null;
  const n = Number(t.replace(/,/g, ""));
  return Number.isFinite(n) ? n : NaN;
}

function parseDate(v) {
  if (v == null || v === "") return null;
  if (v instanceof Date) return new Date(v.getFullYear(), v.getMonth(), v.getDate());
  if (typeof v === "object" && v.result != null) return parseDate(v.result);
  if (typeof v === "number") {
    const d = new Date(Math.round((v - 25569) * 86400000));
    return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  }
  const t = String(v).trim();
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/); // dd-mm-yyyy (Indian format)
  if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
  return null;
}

const fmtQty = (n) => (Number.isInteger(n) ? String(n) : String(Number(n.toFixed(6))));

export default function EntryImport({ items, batches, events, ledger, batchTxnMap, addEntriesBatch }) {
  const [groups, setGroups] = useState([]);
  const [fileName, setFileName] = useState("");
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState(null);
  const [toast, showToast] = useToast();
  const fileRef = useRef(null);

  const activeItems  = useMemo(() => (items || []).filter((i) => i.active !== false), [items]);
  const activeEvents = useMemo(() => (events || []).filter((e) => e.active !== false), [events]);
  const itemByName   = useMemo(() => Object.fromEntries((items || []).map((i) => [norm(i.name), i])), [items]);
  const eventByName  = useMemo(() => Object.fromEntries(activeEvents.map((e) => [normEvent(e.name), e])), [activeEvents]);
  const ledgerByName = useMemo(() => Object.fromEntries((ledger || []).map((l) => [norm(l.name), l])), [ledger]);

  const validGroups = groups.filter((g) => g.errors.length === 0 && g.rows.every((r) => r.errors.length === 0));
  const invalidCount = groups.length - validGroups.length;

  const downloadTemplate = async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Entries");
    const lists = wb.addWorksheet("Lists");
    lists.state = "veryHidden";

    ws.addRow(HEADERS);
    const head = ws.getRow(1);
    head.font = { bold: true, color: { argb: "FF0F172A" } };
    head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2F1EE" } };
    head.alignment = { horizontal: "center", vertical: "middle" };
    [14, 22, 18, 26, 32, 10, 10, 12, 20].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    ws.getColumn(1).numFmt = "dd-mm-yyyy";
    ws.views = [{ state: "frozen", ySplit: 1 }];

    lists.getCell("A1").value = "Events";
    activeEvents.forEach((e, i) => { lists.getCell(`A${i + 2}`).value = e.name; });
    lists.getCell("B1").value = "Ledger";
    (ledger || []).forEach((l, i) => { lists.getCell(`B${i + 2}`).value = l.name; });
    lists.getCell("C1").value = "Items";
    activeItems.forEach((it, i) => { lists.getCell(`C${i + 2}`).value = it.name; });

    const dv = (col, n) => ({
      type: "list", allowBlank: true, showErrorMessage: true,
      formulae: [`Lists!$${col}$2:$${col}$${Math.max(2, n + 1)}`],
    });
    for (let r = 2; r <= 501; r++) {
      if (activeEvents.length) ws.getCell(r, 2).dataValidation = dv("A", activeEvents.length);
      if ((ledger || []).length) ws.getCell(r, 4).dataValidation = dv("B", ledger.length);
      if (activeItems.length) ws.getCell(r, 5).dataValidation = dv("C", activeItems.length);
    }

    // Sample: date / event / doc / ledger only on the first row of an entry.
    const e0 = activeEvents[0]?.name || "Purchase";
    const i0 = activeItems[0]?.name || "Item A";
    const i1 = activeItems[1]?.name || "Item B";
    ws.addRow(["01-12-2026", e0, "INV-001", ledger?.[0]?.name || "", i0, 10, 50, 500, ""]);
    ws.addRow(["", "", "", "", i1, 5, "", 250, ""]);
    ws.addRow(["02-12-2026", e0, "INV-002", "", i0, 3, 50, "", ""]);

    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const a = document.createElement("a");
    a.href = url; a.download = "Langar_Store_Entry_Import_Template.xlsx";
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    showToast("Template downloaded");
  };

  const resolveBatch = (item, batchNo, event) => {
    const itemBatches = (batches || []).filter((b) => b.itemId === item.id);
    if (batchNo) {
      const b = itemBatches.find((x) => norm(x.batchNo) === norm(batchNo));
      return b ? { batch: b } : { error: `Batch "${batchNo}" not found for ${item.name}` };
    }
    if (itemBatches.length === 0) return { error: `No batch exists for ${item.name} — create one first` };
    const byExpiry = [...itemBatches].sort((a, b) => {
      const ta = a.expiryDate ? new Date(a.expiryDate).getTime() : Infinity;
      const tb = b.expiryDate ? new Date(b.expiryDate).getTime() : Infinity;
      return ta - tb;
    });
    // Less → earliest expiry first (FIFO). Add → latest expiry batch.
    return { batch: event?.type === "Less" ? byExpiry[0] : byExpiry[byExpiry.length - 1], auto: true };
  };

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setResult(null);
    try {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await file.arrayBuffer());
      const ws = wb.worksheets[0];
      if (!ws) throw new Error("No worksheet found");
      if (norm(cellText(ws.getCell(1, 1).value)) !== "date" || norm(cellText(ws.getCell(1, 2).value)) !== "event") {
        throw new Error('Invalid template. First headers must be "Date" and "Event". Download the template.');
      }

      const out = [];
      let cur = null;
      ws.eachRow((row, rowNumber) => {
        if (rowNumber === 1) return;
        const rawDate = row.getCell(1).value;
        const evText = cellText(row.getCell(2).value);
        const docNo  = cellText(row.getCell(3).value);
        const ledTxt = cellText(row.getCell(4).value);
        const itemTxt = cellText(row.getCell(5).value);
        const qty = cellNumber(row.getCell(6).value);
        const rate = cellNumber(row.getCell(7).value);
        const amount = cellNumber(row.getCell(8).value);
        const batchNo = cellText(row.getCell(9).value);

        const hasHeader = cellText(rawDate) !== "" || evText || docNo || ledTxt;
        const hasItem = itemTxt || qty != null || rate != null || amount != null;
        if (!hasHeader && !hasItem) return;

        // Any filled header cell starts a new entry; blanks continue the previous one.
        if (hasHeader) {
          const errors = [];
          const date = parseDate(rawDate);
          if (!date) errors.push("Date missing/invalid (use dd-mm-yyyy)");
          const event = eventByName[normEvent(evText)];
          if (!evText) errors.push("Event is required");
          else if (!event) errors.push(`Event "${evText}" not found or inactive`);
          let led = null;
          if (ledTxt) {
            led = ledgerByName[norm(ledTxt)];
            if (!led) errors.push(`Ledger "${ledTxt}" not found in Ledger Master`);
            else if (led.type === "Other") errors.push(`Ledger "${led.name}" needs a per-entry name — add it from Entry Sheet`);
          }
          cur = { key: rowNumber, rowNum: rowNumber, date, event, docNo, ledger: led, ledgerText: ledTxt, errors, rows: [] };
          out.push(cur);
        }
        if (!cur) return;
        if (!hasItem) return;

        const errors = [];
        const item = itemByName[norm(itemTxt)];
        if (!itemTxt) errors.push("Item is required");
        else if (!item) errors.push(`Item "${itemTxt}" not found`);
        if (qty == null || Number.isNaN(qty) || qty === 0) errors.push("Qty must be a non-zero number");
        if (Number.isNaN(rate)) errors.push("Rate is not a number");
        if (Number.isNaN(amount)) errors.push("Amount is not a number");

        let batch = null, auto = false;
        if (item && cur.event) {
          const r = resolveBatch(item, batchNo, cur.event);
          if (r.error) errors.push(r.error); else { batch = r.batch; auto = !!r.auto; }
        }

        // Fill whichever of rate/amount is missing (both optional).
        let rt = Number.isNaN(rate) ? null : rate, am = Number.isNaN(amount) ? null : amount;
        if (qty && !Number.isNaN(qty)) {
          if (rt != null && am == null) am = Number((qty * rt).toFixed(2));
          else if (am != null && rt == null) rt = Number((am / qty).toFixed(2));
        }
        cur.rows.push({ rowNum: rowNumber, item, itemText: itemTxt, qty, rate: rt, amount: am, batch, auto, errors });
      });

      out.forEach((g) => { if (g.rows.length === 0) g.errors.push("No item rows under this entry"); });
      setGroups(out);
      if (out.length === 0) showToast("No entries found in the file", "error");
    } catch (err) {
      console.error(err);
      showToast(err.message || "Could not read the Excel file", "error");
      setGroups([]);
    }
  };

  const handleImport = async () => {
    if (validGroups.length === 0) return;
    setImporting(true);
    try {
      const payloads = validGroups.map((g) => ({
        date: g.date,
        eventId: g.event.id,
        docNo: g.docNo,
        ledgerId: g.ledger?.id || "",
        rows: g.rows.map((r) => ({
          itemId: r.item.id,
          batchId: r.batch.id,
          qty: fmtQty(r.qty),
          rate: r.rate,
          amount: r.amount,
        })),
      }));
      // Firestore batches cap at 500 writes; chunk to stay safe.
      for (let i = 0; i < payloads.length; i += 400) await addEntriesBatch(payloads.slice(i, i + 400));
      setResult({ success: payloads.length, skipped: invalidCount });
      setGroups([]); setFileName("");
      if (fileRef.current) fileRef.current.value = "";
      showToast(`Imported ${payloads.length} entr${payloads.length !== 1 ? "ies" : "y"}!`);
    } catch (err) {
      console.error(err);
      showToast(err.message || "Error importing entries", "error");
    } finally {
      setImporting(false);
    }
  };

  const reset = () => { setGroups([]); setFileName(""); setResult(null); if (fileRef.current) fileRef.current.value = ""; };

  return (
    <div className="space-y-6">
      <Toast toast={toast}/>
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2" style={{ fontFamily: "'Syne',sans-serif" }}>
            <FileSpreadsheet size={24} className="text-teal-600"/> Import Entries
          </h1>
          <p className="text-slate-500 text-sm mt-0.5">Bulk-create Entry Sheet transactions. Left: Date, Event, Doc/Ref No, Ledger. Right: Item, Qty, Rate, Amount.</p>
        </div>
        <button onClick={downloadTemplate}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-teal-200 bg-teal-50 text-teal-700 text-sm font-semibold hover:bg-teal-100 transition-colors whitespace-nowrap">
          <Download size={15}/> Download Template
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-3">
        <p className="font-bold text-slate-800 text-sm">How it works</p>
        <ul className="text-xs text-slate-500 space-y-1 list-disc pl-4">
          <li>For an entry with several items, fill Date / Event / Doc No / Ledger only on its <strong>first</strong> row — leave them blank on the following item rows.</li>
          <li>Ledger, Rate, Amount and Batch No are optional. If only Rate or only Amount is given, the other is calculated.</li>
          <li>Batch No blank: Less events use the earliest-expiry batch, Add events use the latest-expiry batch. Stock is allowed to go negative.</li>
          <li>Qty may be negative (e.g. a correction).</li>
        </ul>
        <label className="flex flex-col items-center justify-center gap-2 py-8 rounded-xl border-2 border-dashed border-slate-200 hover:border-teal-300 hover:bg-teal-50/30 transition-colors cursor-pointer">
          <Upload size={24} className="text-slate-400"/>
          <span className="text-sm font-semibold text-slate-600">{fileName || "Click to select your .xlsx file"}</span>
          <input ref={fileRef} type="file" accept=".xlsx" onChange={handleFile} className="hidden"/>
        </label>
      </div>

      {groups.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              <span className="text-emerald-600 font-semibold">{validGroups.length} ready</span>
              {invalidCount > 0 && <> · <span className="text-red-500 font-semibold">{invalidCount} need fixing (skipped)</span></>}
            </p>
            <div className="flex gap-2">
              <button onClick={reset} className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-sm font-medium hover:bg-slate-50">Cancel</button>
              <button onClick={handleImport} disabled={importing || validGroups.length === 0}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700 disabled:opacity-40 disabled:cursor-not-allowed">
                {importing ? <Loader2 size={15} className="animate-spin"/> : <CheckCircle size={15}/>}
                {importing ? "Importing…" : `Import ${validGroups.length}`}
              </button>
            </div>
          </div>
          <div className="overflow-auto max-h-[520px]">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-100 text-slate-500 text-xs uppercase tracking-wide">
                <tr>
                  <th className="px-4 py-3 text-left">Date</th><th className="px-4 py-3 text-left">Event</th>
                  <th className="px-4 py-3 text-left">Doc No</th><th className="px-4 py-3 text-left">Ledger</th>
                  <th className="px-4 py-3 text-left">Item</th><th className="px-4 py-3 text-left">Batch</th>
                  <th className="px-4 py-3 text-right">Qty</th><th className="px-4 py-3 text-right">Rate</th>
                  <th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3 text-left">Status</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => {
                  const gErr = g.errors;
                  return g.rows.length === 0 ? (
                    <tr key={g.key} className="border-b border-slate-100 bg-red-50/50">
                      <td className="px-4 py-2.5">{g.date ? format(g.date, "dd MMM yyyy") : "—"}</td>
                      <td className="px-4 py-2.5">{g.event?.name || "—"}</td>
                      <td className="px-4 py-2.5 font-mono text-xs">{g.docNo || "—"}</td>
                      <td className="px-4 py-2.5">{g.ledger?.name || "—"}</td>
                      <td colSpan={5}/>
                      <td className="px-4 py-2.5 text-xs text-red-600">{gErr.join("; ")}</td>
                    </tr>
                  ) : g.rows.map((r, i) => {
                    const bad = gErr.length > 0 || r.errors.length > 0;
                    const neg = !bad && g.event?.type === "Less" && r.batch &&
                      computeClosingQty(r.batch, batchTxnMap || {}) - r.qty < 0;
                    return (
                      <tr key={`${g.key}-${r.rowNum}`} className={`${i === 0 ? "border-t border-slate-100" : ""} ${bad ? "bg-red-50/50" : ""}`}>
                        <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">{i === 0 ? (g.date ? format(g.date, "dd MMM yyyy") : "—") : ""}</td>
                        <td className="px-4 py-2.5">{i === 0 && g.event && (
                          <span className={`px-2.5 py-1 rounded-lg text-xs font-medium ${g.event.type === "Add" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{g.event.name}</span>)}</td>
                        <td className="px-4 py-2.5 font-mono text-xs text-slate-500">{i === 0 ? (g.docNo || "—") : ""}</td>
                        <td className="px-4 py-2.5 text-slate-500">{i === 0 ? (g.ledger?.name || (g.ledgerText ? g.ledgerText : "—")) : ""}</td>
                        <td className="px-4 py-2.5 font-medium text-slate-700">{r.item?.name || r.itemText || "—"}</td>
                        <td className="px-4 py-2.5 font-mono text-xs text-teal-700">{r.batch?.batchNo || "—"}{r.auto && <span className="text-slate-400"> (auto)</span>}</td>
                        <td className="px-4 py-2.5 text-right font-semibold">{r.qty != null && !Number.isNaN(r.qty) ? `${r.qty} ${r.item?.unit || ""}` : "—"}</td>
                        <td className="px-4 py-2.5 text-right text-slate-600">{r.rate ?? "—"}</td>
                        <td className="px-4 py-2.5 text-right text-slate-600">{r.amount ?? "—"}</td>
                        <td className="px-4 py-2.5 text-xs">
                          {bad ? <span className="text-red-600">{[...(i === 0 ? gErr : []), ...r.errors].join("; ") || "Entry has errors"}</span>
                            : neg ? <span className="text-amber-700 bg-amber-50 px-2 py-1 rounded-lg font-semibold">Stock goes negative</span>
                            : <span className="text-emerald-600 bg-emerald-50 px-2 py-1 rounded-lg font-semibold">OK</span>}
                        </td>
                      </tr>
                    );
                  });
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {result && (
        <div className="rounded-2xl p-5 flex items-start gap-4 bg-emerald-50 border border-emerald-200">
          <CheckCircle size={28} className="text-emerald-500 shrink-0"/>
          <div>
            <p className="font-bold text-slate-800">Import Complete!</p>
            <p className="text-sm text-slate-600 mt-0.5">{result.success} entries added{result.skipped ? ` · ${result.skipped} skipped due to errors` : ""}.</p>
          </div>
          <button onClick={() => setResult(null)} className="ml-auto p-1.5 rounded-lg hover:bg-black/5 text-slate-400"><X size={15}/></button>
        </div>
      )}

      {groups.length === 0 && !result && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm">
          <Empty icon={FileSpreadsheet} title="No file uploaded yet" sub="Download the template, fill it, then upload it here"/>
        </div>
      )}
    </div>
  );
}
