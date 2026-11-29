import { useState, useMemo, Fragment } from "react";
import { format } from "date-fns";
import ExcelJS from "exceljs";
import { Wheat, Search, Download, Settings2, ChevronDown, ChevronUp } from "lucide-react";
import { Field, Empty, PrimaryBtn, inputCls } from "../components/ui";
import { DateRangePicker } from "../components/DateRangePicker";

/**
 * CONSUMABLES REPORT  (Opening  →  Inward  →  Total Inward)
 *
 *  Opening Qty  = Batch opening qty + every transaction BEFORE the "from" date
 *                 (i.e. last period's closing, after all event transactions).
 *                 Shown separately for Langar Store and Cold Storage.
 *  Value        = Langar Store opening qty × Avg rate
 *  Inward cols  = Sewa | Purchase | Cold Storage | Exchange | Conversion | RSSB Center
 *                 (qty, and value = qty × rate wherever a rate exists)
 *  Total Inward = Langar Store opening + all inward qty in the period
 */

const BUCKETS = [
  { key: "sewa",       label: "Sewa",         hasValue: true  },
  { key: "purchase",   label: "Purchase",     hasValue: true  },
  { key: "cold",       label: "Cold Storage", hasValue: true  },
  { key: "exchange",   label: "Exchange",     hasValue: false },
  { key: "conversion", label: "Conversion",   hasValue: false },
  { key: "rssb",       label: "RSSB Center",  hasValue: true  },
];

const OUT_BUCKETS = [
  { key: "consumption", label: "Consumption"  },
  { key: "cold",        label: "Cold Storage" },
  { key: "rssb",        label: "RSSB Center"  },
  { key: "exchange",    label: "Exchange"     },
  { key: "conversion",  label: "Conversion"   },
];

const guessOutBucket = (name = "") => {
  const n = name.toLowerCase();
  if (n.includes("rssb"))                       return "rssb";
  if (n.includes("exchange"))                   return "exchange";
  if (n.includes("conver"))                     return "conversion";
  if (n.includes("sent") || n.includes("cold")) return "cold";
  return "consumption";
};

// Guess the inward column from the event name. User can override in the mapping panel.
const guessBucket = (name = "") => {
  const n = name.toLowerCase();
  if (n.includes("sewa"))                                      return "sewa";
  if (n.includes("rssb"))                                      return "rssb";
  if (n.includes("exchange"))                                  return "exchange";
  if (n.includes("conver"))                                    return "conversion";
  if (n.includes("recd") || n.includes("received") || n.includes("cold")) return "cold";
  return "purchase";
};

const num = (v) => Number(v) || 0;
const r2  = (v) => Math.round((num(v) + Number.EPSILON) * 100) / 100;
const r3  = (v) => Math.round((num(v) + Number.EPSILON) * 1000) / 1000;
const fmtQ = (v) => (!v ? "-" : r3(v).toLocaleString("en-IN", { maximumFractionDigits: 3 }));
const fmtV = (v) => (!v ? "-" : r2(v).toLocaleString("en-IN", { maximumFractionDigits: 2 }));

export default function ConsumablesReport({ items, batches, entries, events, ledger }) {
  const [range,    setRange]    = useState({ from: null, to: null });
  const [category, setCategory] = useState("");
  const [search,   setSearch]   = useState("");
  const [report,   setReport]   = useState(null);
  const [showMap,  setShowMap]  = useState(false);
  const [override, setOverride] = useState({}); // eventId -> bucket key

  const safeItems   = items   || [];
  const safeBatches = batches || [];
  const safeEntries = entries || [];
  const safeEvents  = events  || [];
  const safeLedger  = ledger  || [];

  const eventMap  = useMemo(() => Object.fromEntries(safeEvents.map(e => [e.id, e])), [safeEvents]);
  const ledgerMap = useMemo(() => Object.fromEntries(safeLedger.map(l => [l.id, l])), [safeLedger]);
  const addEvents  = safeEvents.filter(e => e.type === "Add"  && e.active !== false);
  const lessEvents = safeEvents.filter(e => e.type === "Less" && e.active !== false);
  const categories = [...new Set(safeItems.map(i => i.category).filter(Boolean))].sort();

  const bucketOf    = (ev) => override[ev.id] || guessBucket(ev.name);
  const outBucketOf = (ev) => override[ev.id] || guessOutBucket(ev.name);

  const handleGet = () => {
    if (!range.from) return;
    const from = range.from.getTime();
    const to   = range.to ? range.to.getTime() : Infinity;

    const targetItems = safeItems
      .filter(i => !category || i.category === category)
      .sort((a, b) => (a.name || "").localeCompare(b.name || ""));

    // Group everything by item once
    const batchOpenByItem = {};
    const batchRateByItem = {}; // { qty, amt } from batch master purchase price
    safeBatches.forEach(b => {
      const q = num(b.quantity);
      batchOpenByItem[b.itemId] = (batchOpenByItem[b.itemId] || 0) + q;
      if (b.purchasePrice) {
        const t = batchRateByItem[b.itemId] || { qty: 0, amt: 0 };
        t.qty += q; t.amt += q * num(b.purchasePrice);
        batchRateByItem[b.itemId] = t;
      }
    });

    const rowsByItem = {};
    safeEntries.forEach(en => {
      const ev = eventMap[en.eventId];
      if (!ev || !Array.isArray(en.rows)) return;
      const d = en.date ? en.date.getTime() : 0;
      const isCold = ledgerMap[en.ledgerId]?.type === "Cold Storage";
      en.rows.forEach(r => {
        if (!r?.itemId) return;
        (rowsByItem[r.itemId] ||= []).push({
          d, ev, isCold, qty: num(r.qty), rate: r.rate, amount: r.amount,
          sign: ev.type === "Less" ? -1 : 1,
        });
      });
    });

    const out = targetItems.map(item => {
      const txns = rowsByItem[item.id] || [];
      let openStore = num(batchOpenByItem[item.id]);
      let openCold  = 0;

      // Weighted avg cost: batch master purchase price + every priced inward up to period end
      const br = batchRateByItem[item.id] || { qty: 0, amt: 0 };
      let costQty = br.qty, costAmt = br.amt;

      const inward  = Object.fromEntries(BUCKETS.map(b => [b.key, { qty: 0, value: 0, unpriced: 0 }]));
      const outward = Object.fromEntries(OUT_BUCKETS.map(b => [b.key, 0]));

      txns.forEach(t => {
        const val = t.amount != null && t.amount !== "" ? num(t.amount) : (t.rate != null && t.rate !== "" ? t.qty * num(t.rate) : null);
        if (t.d < from) {
          openStore += t.sign * t.qty;
          if (t.isCold) openCold += -t.sign * t.qty; // Sent To (Less) puts stock INTO cold
        }
        if (t.d <= to && t.sign > 0 && val != null && t.qty > 0 && !t.isCold) { costQty += t.qty; costAmt += val; }
        if (t.d >= from && t.d <= to && t.sign > 0) {
          const key = t.isCold ? "cold" : bucketOf(t.ev);
          const slot = inward[key];
          slot.qty += t.qty;
          if (val != null) slot.value += val; else slot.unpriced += t.qty;
        }
        if (t.d >= from && t.d <= to && t.sign < 0) {
          outward[t.isCold ? "cold" : outBucketOf(t.ev)] += t.qty;
        }
      });

      const avg = costQty > 0 ? costAmt / costQty : 0;
      // Anything without a rate (cold returns, exchange, etc.) is valued at avg
      BUCKETS.forEach(b => { const s = inward[b.key]; s.value += s.unpriced * avg; });

      const inwardQty = BUCKETS.reduce((s, b) => s + inward[b.key].qty, 0);
      const totalInwardQty  = openStore + inwardQty;
      const totalOutward    = OUT_BUCKETS.reduce((s, b) => s + outward[b.key], 0);
      return {
        outward, totalOutward,
        closeStore: totalInwardQty - totalOutward,
        // Cold: opening + sent to cold in period - received back from cold in period
        closeCold:  openCold + outward.cold - inward.cold.qty,
        item, avg,
        openStore, openCold,
        openValue: openStore * avg,
        inward,
        totalInward: openStore + inwardQty,
      };
    });

    setReport({ rows: out, range: { ...range } });
  };

  const rows = useMemo(() => {
    if (!report) return [];
    const q = search.trim().toLowerCase();
    return q ? report.rows.filter(r => r.item.name?.toLowerCase().includes(q)) : report.rows;
  }, [report, search]);

  const totals = useMemo(() => {
    const t = { openStore: 0, openCold: 0, openValue: 0, totalInward: 0, totalOutward: 0, closeStore: 0, closeCold: 0,
      outward: Object.fromEntries(OUT_BUCKETS.map(b => [b.key, 0])),
      inward: Object.fromEntries(BUCKETS.map(b => [b.key, { qty: 0, value: 0 }])) };
    rows.forEach(r => {
      t.openStore += r.openStore; t.openCold += r.openCold; t.openValue += r.openValue; t.totalInward += r.totalInward;
      t.totalOutward += r.totalOutward; t.closeStore += r.closeStore; t.closeCold += r.closeCold;
      OUT_BUCKETS.forEach(b => { t.outward[b.key] += r.outward[b.key]; });
      BUCKETS.forEach(b => { t.inward[b.key].qty += r.inward[b.key].qty; t.inward[b.key].value += r.inward[b.key].value; });
    });
    return t;
  }, [rows]);

  const monthLabel = report?.range?.from ? format(report.range.from, "MMMM yyyy").toUpperCase() : "";

  const handleExport = async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Consumables");
    const thin = { style: "thin" };
    const border = { top: thin, left: thin, bottom: thin, right: thin };

    // Column layout: Avg | Item | OpenStore | OpenCold | Value | [Qty,Value]x(buckets w/ value) / [Qty] | Total Inward
    const cols = [{ h: "Avg" }, { h: "Name of Item" }, { h: "Langar Store" }, { h: "Cold" }, { h: "Value" }];
    BUCKETS.forEach(b => { cols.push({ h: "QTY" }); if (b.hasValue) cols.push({ h: "VALUE" }); });
    cols.push({ h: "Total Inward" });
    const inwardLast = cols.length;
    OUT_BUCKETS.forEach(b => cols.push({ h: b.label }));
    cols.push({ h: "Total Outward" }, { h: "Langar Store" }, { h: "Cold Storage" });
    const last = cols.length;

    ws.mergeCells(1, 1, 1, last);
    ws.getCell(1, 1).value = `LANGAR REPORT CONSUMABLES ${monthLabel}`;
    ws.getCell(1, 1).font = { bold: true, size: 13 };
    ws.getCell(1, 1).alignment = { horizontal: "center" };

    // Group header (row 2)
    ws.getCell(2, 3).value = "Opening Qty"; ws.mergeCells(2, 3, 2, 4);
    ws.getCell(2, 5).value = "Value";
    let c = 6;
    BUCKETS.forEach(b => {
      const span = b.hasValue ? 2 : 1;
      ws.getCell(2, c).value = b.label;
      if (span > 1) ws.mergeCells(2, c, 2, c + span - 1);
      c += span;
    });
    ws.getCell(2, inwardLast).value = "Total Inward";
    ws.getCell(2, inwardLast + 1).value = "Outward / Sent to";
    ws.mergeCells(2, inwardLast + 1, 2, inwardLast + OUT_BUCKETS.length);
    ws.getCell(2, inwardLast + OUT_BUCKETS.length + 1).value = "Total Outward";
    ws.getCell(2, last - 1).value = "Closing Qty";
    ws.mergeCells(2, last - 1, 2, last);
    ws.getRow(2).eachCell(cell => { cell.font = { bold: true }; cell.alignment = { horizontal: "center" }; });

    cols.forEach((col, i) => { ws.getCell(3, i + 1).value = col.h; });
    ws.getRow(3).eachCell(cell => {
      cell.font = { bold: true }; cell.alignment = { horizontal: "center" };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2EFDA" } };
    });

    const body = (r) => {
      const arr = [r.avg ? r2(r.avg) : 0, r.item.name, r3(r.openStore), r3(r.openCold), r2(r.openValue)];
      BUCKETS.forEach(b => { arr.push(r3(r.inward[b.key].qty)); if (b.hasValue) arr.push(r2(r.inward[b.key].value)); });
      arr.push(r3(r.totalInward));
      OUT_BUCKETS.forEach(b => arr.push(r3(r.outward[b.key])));
      arr.push(r3(r.totalOutward), r3(r.closeStore), r3(r.closeCold));
      return arr;
    };
    rows.forEach(r => ws.addRow(body(r)));

    const tot = ["", "TOTAL", r3(totals.openStore), r3(totals.openCold), r2(totals.openValue)];
    BUCKETS.forEach(b => { tot.push(r3(totals.inward[b.key].qty)); if (b.hasValue) tot.push(r2(totals.inward[b.key].value)); });
    tot.push(r3(totals.totalInward));
    OUT_BUCKETS.forEach(b => tot.push(r3(totals.outward[b.key])));
    tot.push(r3(totals.totalOutward), r3(totals.closeStore), r3(totals.closeCold));
    const tr = ws.addRow(tot); tr.font = { bold: true };

    for (let i = 1; i <= ws.rowCount; i++) {
      for (let j = 1; j <= last; j++) {
        const cell = ws.getCell(i, j);
        cell.border = border;
        if (i > 3 && j !== 2) cell.numFmt = "#,##0.00;-#,##0.00;\"-\"";
      }
    }
    ws.getColumn(1).width = 10; ws.getColumn(2).width = 26;
    for (let j = 3; j <= last; j++) ws.getColumn(j).width = 12;
    ws.views = [{ state: "frozen", xSplit: 2, ySplit: 3 }];

    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const a = document.createElement("a");
    a.href = url; a.download = `Consumables_${monthLabel.replace(" ", "_")}.xlsx`; a.click();
    URL.revokeObjectURL(url);
  };

  const th  = "px-3 py-2 text-center text-xs font-bold text-slate-600 border border-slate-200 bg-slate-50 whitespace-nowrap";
  const td  = "px-3 py-1.5 text-right text-xs text-slate-700 border border-slate-100 whitespace-nowrap tabular-nums";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2" style={{fontFamily:"'Syne',sans-serif"}}>
          <Wheat size={24} className="text-teal-600"/> Consumables Report
        </h1>
        <p className="text-slate-500 text-sm mt-0.5">Opening → Inward → Total Inward → Outward / Sent to → Total Outward → Closing Qty</p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-4">
        <DateRangePicker value={range} onChange={(v) => { setRange(v); setReport(null); }}/>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Category (optional)">
            <select value={category} onChange={e => { setCategory(e.target.value); setReport(null); }} className={inputCls}>
              <option value="">All categories</option>
              {categories.map(c => <option key={c}>{c}</option>)}
            </select>
          </Field>
        </div>

        <button type="button" onClick={() => setShowMap(s => !s)}
          className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-teal-700">
          <Settings2 size={13}/> Inward event mapping {showMap ? <ChevronUp size={13}/> : <ChevronDown size={13}/>}
        </button>
        {showMap && (
          <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-4 space-y-2">
            <p className="text-xs text-slate-500">Each "Add" event is placed in a column by its name. Change it here if a guess is wrong. Any Add entry made against a Cold Storage ledger always goes to the Cold Storage column.</p>
            {addEvents.length === 0 && <p className="text-xs text-slate-400">No active Add events found.</p>}
            <p className="text-xs font-semibold text-slate-500 pt-1">Inward (Add) events</p>
            {addEvents.map(ev => (
              <div key={ev.id} className="flex items-center gap-3">
                <span className="text-sm text-slate-700 w-48 truncate">{ev.name}</span>
                <select value={bucketOf(ev)} onChange={e => { setOverride(o => ({ ...o, [ev.id]: e.target.value })); setReport(null); }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-sm bg-white">
                  {BUCKETS.map(b => <option key={b.key} value={b.key}>{b.label}</option>)}
                </select>
              </div>
            ))}
            <p className="text-xs font-semibold text-slate-500 pt-2">Outward (Less) events</p>
            {lessEvents.map(ev => (
              <div key={ev.id} className="flex items-center gap-3">
                <span className="text-sm text-slate-700 w-48 truncate">{ev.name}</span>
                <select value={outBucketOf(ev)} onChange={e => { setOverride(o => ({ ...o, [ev.id]: e.target.value })); setReport(null); }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-sm bg-white">
                  {OUT_BUCKETS.map(b => <option key={b.key} value={b.key}>{b.label}</option>)}
                </select>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center gap-3">
          <PrimaryBtn onClick={handleGet} disabled={!range.from || safeItems.length === 0}>
            <Search size={15}/> Get Report
          </PrimaryBtn>
          {!range.from && <span className="text-xs text-amber-600">Pick a start date (e.g. "This Month" or "Last Month") — opening qty is calculated up to it.</span>}
        </div>
      </div>

      {!report ? (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm">
          <Empty icon={Wheat} title="No report yet" sub="Choose a month / date range and click Get Report"/>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-5 py-4 flex flex-wrap items-center gap-3 border-b border-slate-50">
            <p className="font-bold text-slate-800 text-sm flex-1" style={{fontFamily:"'Syne',sans-serif"}}>
              LANGAR REPORT CONSUMABLES {monthLabel}
              <span className="ml-2 text-xs font-normal text-slate-400">
                {format(report.range.from, "dd MMM yyyy")}{report.range.to ? ` – ${format(report.range.to, "dd MMM yyyy")}` : " onwards"}
              </span>
            </p>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search item…"
              className="px-3 py-2 rounded-xl border border-slate-200 text-sm w-48 focus:outline-none focus:ring-2 focus:ring-teal-400"/>
            <button onClick={handleExport}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">
              <Download size={14}/> Excel
            </button>
          </div>

          <div className="overflow-auto max-h-[70vh]">
            <table className="border-collapse text-xs min-w-full">
              <thead className="sticky top-0 z-10">
                <tr>
                  <th rowSpan={2} className={th}>Avg</th>
                  <th rowSpan={2} className={`${th} text-left min-w-[180px]`}>Name of Item</th>
                  <th colSpan={2} className={th}>Opening Qty</th>
                  <th rowSpan={2} className={th}>Value</th>
                  {BUCKETS.map(b => <th key={b.key} colSpan={b.hasValue ? 2 : 1} className={th}>{b.label}</th>)}
                  <th rowSpan={2} className={`${th} bg-teal-50 text-teal-800`}>Total Inward</th>
                  <th colSpan={OUT_BUCKETS.length} className={th}>Outward / Sent to</th>
                  <th rowSpan={2} className={`${th} bg-rose-50 text-rose-800`}>Total Outward</th>
                  <th colSpan={2} className={th}>Closing Qty</th>
                </tr>
                <tr>
                  <th className={th}>Langar Store</th><th className={th}>Cold</th>
                  {BUCKETS.map(b => (
                    <Fragment key={b.key}>
                      <th key={b.key + "q"} className={th}>QTY</th>
                      {b.hasValue && <th key={b.key + "v"} className={th}>VALUE</th>}
                    </Fragment>
                  ))}
                  {OUT_BUCKETS.map(b => <th key={"o" + b.key} className={th}>{b.label}</th>)}
                  <th className={th}>Langar Store</th><th className={th}>Cold Storage</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr><td colSpan={20} className="px-5 py-8 text-center text-slate-400 text-sm">No items found</td></tr>
                )}
                {rows.map(r => (
                  <tr key={r.item.id} className="hover:bg-teal-50/30">
                    <td className={td}>{r.avg ? r2(r.avg).toFixed(2) : "0.00"}</td>
                    <td className={`${td} text-left font-medium`}>{r.item.name}</td>
                    <td className={td}>{r3(r.openStore).toFixed(2)}</td>
                    <td className={td}>{r3(r.openCold).toFixed(2)}</td>
                    <td className={td}>{fmtV(r.openValue)}</td>
                    {BUCKETS.map(b => (
                      <Fragment key={b.key}>
                        <td key={b.key + "q"} className={td}>{fmtQ(r.inward[b.key].qty)}</td>
                        {b.hasValue && <td key={b.key + "v"} className={td}>{fmtV(r.inward[b.key].value)}</td>}
                      </Fragment>
                    ))}
                    <td className={`${td} font-semibold bg-teal-50/40`}>{fmtQ(r.totalInward)}</td>
                    {OUT_BUCKETS.map(b => <td key={b.key} className={td}>{fmtQ(r.outward[b.key])}</td>)}
                    <td className={`${td} font-semibold bg-rose-50/40`}>{fmtQ(r.totalOutward)}</td>
                    <td className={`${td} font-semibold ${r.closeStore < 0 ? "text-red-600" : ""}`}>{r3(r.closeStore).toFixed(2)}</td>
                    <td className={`${td} font-semibold`}>{r3(r.closeCold).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="sticky bottom-0">
                <tr className="bg-slate-100 font-bold">
                  <td className={td}></td>
                  <td className={`${td} text-left`}>TOTAL</td>
                  <td className={td}>{fmtQ(totals.openStore)}</td>
                  <td className={td}>{fmtQ(totals.openCold)}</td>
                  <td className={td}>{fmtV(totals.openValue)}</td>
                  {BUCKETS.map(b => (
                    <Fragment key={b.key}>
                      <td key={b.key + "q"} className={td}>{fmtQ(totals.inward[b.key].qty)}</td>
                      {b.hasValue && <td key={b.key + "v"} className={td}>{fmtV(totals.inward[b.key].value)}</td>}
                    </Fragment>
                  ))}
                  <td className={`${td} bg-teal-100`}>{fmtQ(totals.totalInward)}</td>
                  {OUT_BUCKETS.map(b => <td key={b.key} className={td}>{fmtQ(totals.outward[b.key])}</td>)}
                  <td className={`${td} bg-rose-100`}>{fmtQ(totals.totalOutward)}</td>
                  <td className={td}>{fmtQ(totals.closeStore)}</td>
                  <td className={td}>{fmtQ(totals.closeCold)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}