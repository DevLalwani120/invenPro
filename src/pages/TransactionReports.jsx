import { useState, useMemo } from "react";
import { format } from "date-fns";
import ExcelJS from "exceljs";
import { Receipt, HandHeart, Download, ShoppingCart } from "lucide-react";

/**
 * TRANSACTION REPORTS — monthly statements laid out like the paper templates.
 *   1. Purchase Sheet : only entries whose event is named "Purchase".
 *   2. Sewa           : only entries whose event is named "Sewa".
 * (Match is on the exact event name, ignoring upper/lower case and extra spaces.)
 */

const ORG = "Radha Soami Satsang (Beas) Bilwa, Jaipur";

const evName = (ev) => (ev?.name || "").trim().replace(/\s+/g, " ").toLowerCase();
const isSewaEvent     = (ev) => evName(ev) === "sewa";
const isPurchaseEvent = (ev) => evName(ev) === "purchase";
// Items in these categories are listed under "EXPENSES - LPG & OTHER EXPENSES"
const isExpenseCategory = (cat = "") => /lpg|expense|gas/i.test(cat);

const num = (v) => Number(v) || 0;
const r2  = (v) => Math.round((num(v) + Number.EPSILON) * 100) / 100;
const fmt = (v) => r2(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtQty = (v) => (Math.round(num(v) * 1000) / 1000).toLocaleString("en-IN", { maximumFractionDigits: 3 });
const amountOf = (r) => (r.amount !== "" && r.amount != null && num(r.amount) ? num(r.amount) : num(r.qty) * num(r.rate));

const th  = "border border-slate-400 bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 text-center";
const td  = "border border-slate-300 px-3 py-1.5 text-sm text-slate-700";
const tdR = `${td} text-right tabular-nums`;

function TitleBar({ lines }) {
  return (
    <div className="border border-slate-400 bg-slate-200">
      {lines.map((l, i) => (
        <div key={i} className={`text-center text-slate-800 ${i === 0 ? "font-bold py-2" : "font-bold py-1.5 border-t border-slate-400"} ${i === 0 ? "text-base" : "text-sm"}`}>{l}</div>
      ))}
    </div>
  );
}

// ── Excel helper ────────────────────────────────────────────────
async function downloadExcel({ fileName, sheetName, titles, headers, widths, rows, numCols, totals, extra }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Langar Store";
  const ws = wb.addWorksheet(sheetName);
  const cols = headers.length;
  const border = { top:{style:"thin"}, left:{style:"thin"}, bottom:{style:"thin"}, right:{style:"thin"} };
  const grey = { type:"pattern", pattern:"solid", fgColor:{ argb:"FFD9D9D9" } };

  const bar = (text) => {
    const r = ws.addRow([text]); ws.mergeCells(r.number, 1, r.number, cols);
    r.font = { bold:true, size:12 }; r.alignment = { horizontal:"center" };
    for (let c = 1; c <= cols; c++) { r.getCell(c).fill = grey; r.getCell(c).border = border; }
  };
  titles.forEach(bar);

  const addTable = (hdrs, data, totalRow) => {
    const h = ws.addRow(hdrs); h.font = { bold:true }; h.alignment = { horizontal:"center" };
    h.eachCell(c => { c.border = border; });
    data.forEach(d => { const r = ws.addRow(d); r.eachCell({ includeEmpty:true }, (c, i) => { c.border = border; if (numCols.includes(i)) c.numFmt = "0.00"; }); });
    if (totalRow) {
      const t = ws.addRow(totalRow); t.font = { bold:true };
      for (let c = 1; c <= cols; c++) { t.getCell(c).fill = grey; t.getCell(c).border = border; if (numCols.includes(c)) t.getCell(c).numFmt = "0.00"; }
    }
  };

  addTable(headers, rows, totals);
  if (extra) {
    ws.addRow([]);
    bar(extra.title);
    addTable(headers, extra.rows, extra.totals);
    if (extra.grand) {
      const g = ws.addRow(extra.grand); g.font = { bold:true, size:12 };
      for (let c = 1; c <= cols; c++) g.getCell(c).border = border;
    }
  }
  widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });

  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a"); a.href = url; a.download = fileName; a.click();
  URL.revokeObjectURL(url);
}

export default function TransactionReports({ items, entries, events, ledger }) {
  const [tab,   setTab]   = useState("purchase");
  const [month, setMonth] = useState(format(new Date(), "yyyy-MM"));

  const itemMap   = useMemo(() => Object.fromEntries((items  || []).map(i => [i.id, i])), [items]);
  const eventMap  = useMemo(() => Object.fromEntries((events || []).map(e => [e.id, e])), [events]);
  const ledgerMap = useMemo(() => Object.fromEntries((ledger || []).map(l => [l.id, l])), [ledger]);

  const [y, m] = month.split("-").map(Number);
  const from = new Date(y, m - 1, 1).getTime();
  const to   = new Date(y, m, 1).getTime();
  const monthLabel = format(new Date(y, m - 1, 1), "MMMM yyyy");
  const MONTH_UP = monthLabel.toUpperCase();

  // Flatten the month's entries of one kind into one line per item row.
  const collect = (matcher) => {
    const lines = [];
    (entries || []).forEach(en => {
      const ev = eventMap[en.eventId];
      if (!matcher(ev) || !en.date || !Array.isArray(en.rows)) return;
      const t = en.date.getTime();
      if (t < from || t >= to) return;
      const led = ledgerMap[en.ledgerId];
      en.rows.forEach(r => {
        if (!r?.itemId) return;
        const item = itemMap[r.itemId];
        lines.push({
          t, date: en.date,
          bill: en.docNo || "",
          party: led?.name || en.ledgerOtherName || "",
          mobile: en.ledgerOtherMobile || led?.phone || "",
          badge: en.badgeId || led?.badgeId || "",
          item: item?.name || "—",
          category: item?.category || "",
          qty: num(r.qty), rate: num(r.rate), amount: amountOf(r),
        });
      });
    });
    return lines.sort((a, b) => a.t - b.t);
  };

  const purchase = useMemo(() => collect(isPurchaseEvent), [entries, eventMap, itemMap, ledgerMap, from, to]); // eslint-disable-line
  const sewa     = useMemo(() => collect(isSewaEvent),     [entries, eventMap, itemMap, ledgerMap, from, to]); // eslint-disable-line

  const mainRows    = purchase.filter(l => !isExpenseCategory(l.category));
  const expenseRows = purchase.filter(l =>  isExpenseCategory(l.category));
  const sum = (arr, k) => arr.reduce((s, l) => s + num(l[k]), 0);
  const grand = sum(mainRows, "amount") + sum(expenseRows, "amount");
  const d = (l) => format(l.date, "dd/MM/yyyy");

  const exportPurchase = () => downloadExcel({
    fileName: `Langar_Purchase_Statement_${month}.xlsx`, sheetName: "Purchase",
    titles: [ORG, `STATEMENT OF LANGAR PURCHASE - ${MONTH_UP}`],
    headers: ["Date","Bill No","Party Name","Items","Qty","AMOUNT"],
    widths: [14,14,36,28,12,14], numCols: [5,6],
    rows: mainRows.map(l => [d(l), l.bill, l.party, l.item, l.qty, r2(l.amount)]),
    totals: ["TOTAL","","","", r2(sum(mainRows,"qty")), r2(sum(mainRows,"amount"))],
    extra: {
      title: "EXPENSES - LPG & OTHER EXPENSES",
      rows: expenseRows.map(l => [d(l), l.bill, l.party, l.item, l.qty, r2(l.amount)]),
      totals: ["TOTAL","","","", r2(sum(expenseRows,"qty")), r2(sum(expenseRows,"amount"))],
      grand: ["GRAND TOTAL","","","","", r2(grand)],
    },
  });

  const exportSewa = () => downloadExcel({
    fileName: `Langar_Sewa_Statement_${month}.xlsx`, sheetName: "Sewa",
    titles: ["Langar Department", ORG, `Received From Sewa in ${monthLabel}`],
    headers: ["Date","Items","SEWA RECD.FROM","Badge ID","Mobile No.","Quantity (kg/L)","Rate (per Kg)","Amount( in RS)"],
    widths: [14,28,34,14,16,16,14,16], numCols: [6,7,8],
    rows: sewa.map(l => [d(l), l.item, l.party, l.badge, l.mobile, l.qty, l.rate, r2(l.amount)]),
    totals: ["TOTAL","","","","", r2(sum(sewa,"qty")), "", r2(sum(sewa,"amount"))],
  });

  const tabs = [
    { id:"purchase", label:"Purchase Sheet", icon:ShoppingCart, count: purchase.length },
    { id:"sewa",     label:"Sewa",           icon:HandHeart,    count: sewa.length },
  ];

  const TotalRow = ({ label, span, qty, amt, grandStyle }) => (
    <tr className={grandStyle ? "bg-white" : "bg-slate-200"}>
      <td colSpan={span} className={`${td} text-center font-bold ${grandStyle ? "text-base" : ""}`}>{label}</td>
      {qty !== undefined && <td className={`${tdR} font-bold`}>{fmt(qty)}</td>}
      {amt !== undefined && <td className={`${tdR} font-bold`}>{fmt(amt)}</td>}
    </tr>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2" style={{fontFamily:"'Syne',sans-serif"}}>
            <Receipt size={24} className="text-teal-600"/> Transaction Reports
          </h1>
          <p className="text-slate-500 text-sm mt-0.5">Monthly purchase and sewa statements</p>
        </div>
        <div className="flex items-center gap-2">
          <input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)}
            className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-400"/>
          <button onClick={tab === "purchase" ? exportPurchase : exportSewa}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-white text-sm font-semibold shadow hover:shadow-md transition-all"
            style={{background:"linear-gradient(135deg,#0f766e,#0d9488)"}}>
            <Download size={15}/> Export Excel
          </button>
        </div>
      </div>

      <div className="flex gap-2 flex-wrap">
        {tabs.map(({ id, label, icon: Icon, count }) => (
          <button key={id} onClick={() => setTab(id)}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all
              ${tab === id ? "text-white shadow-md" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"}`}
            style={tab === id ? {background:"linear-gradient(135deg,#0f766e,#0d9488)"} : {}}>
            <Icon size={15}/>{label}
            <span className={`text-xs px-1.5 py-0.5 rounded-md ${tab === id ? "bg-white/20" : "bg-slate-100 text-slate-500"}`}>{count}</span>
          </button>
        ))}
      </div>

      {tab === "purchase" && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 overflow-x-auto">
          <div className="min-w-[760px]">
            <TitleBar lines={[ORG, `STATEMENT OF LANGAR PURCHASE - ${MONTH_UP}`]}/>
            <table className="w-full border-collapse">
              <thead>
                <tr>{["Date","Bill No","Party Name","Items","Qty","AMOUNT"].map(h => <th key={h} className={th}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {mainRows.length === 0 && (
                  <tr><td colSpan={6} className={`${td} text-center text-slate-400 py-6`}>No purchases in {monthLabel}</td></tr>
                )}
                {mainRows.map((l, i) => (
                  <tr key={i}>
                    <td className={td}>{d(l)}</td><td className={td}>{l.bill}</td>
                    <td className={td}>{l.party}</td><td className={td}>{l.item}</td>
                    <td className={tdR}>{fmtQty(l.qty)}</td><td className={tdR}>{fmt(l.amount)}</td>
                  </tr>
                ))}
                <TotalRow label="TOTAL" span={4} qty={sum(mainRows,"qty")} amt={sum(mainRows,"amount")}/>
              </tbody>
            </table>

            <div className="mt-4"><TitleBar lines={[`STATEMENT OF LANGAR PURCHASE - ${MONTH_UP}`, "EXPENSES - LPG & OTHER EXPENSES"]}/></div>
            <table className="w-full border-collapse">
              <tbody>
                {expenseRows.length === 0 && (
                  <tr><td colSpan={6} className={`${td} text-center text-slate-400 py-4`}>No expenses in {monthLabel}</td></tr>
                )}
                {expenseRows.map((l, i) => (
                  <tr key={i}>
                    <td className={td}>{d(l)}</td><td className={td}>{l.bill}</td>
                    <td className={td}>{l.party}</td><td className={td}>{l.item}</td>
                    <td className={tdR}>{fmtQty(l.qty)}</td><td className={tdR}>{fmt(l.amount)}</td>
                  </tr>
                ))}
                <TotalRow label="TOTAL" span={4} qty={sum(expenseRows,"qty")} amt={sum(expenseRows,"amount")}/>
                <TotalRow label="GRAND TOTAL" span={5} amt={grand} grandStyle/>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "sewa" && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 overflow-x-auto">
          <div className="min-w-[900px]">
            <TitleBar lines={["Langar Department", ORG, `Received From Sewa in ${monthLabel}`]}/>
            <table className="w-full border-collapse">
              <thead>
                <tr>{["Date","Items","SEWA RECD.FROM","Badge ID","Mobile No.","Quantity (kg/L)","Rate (per Kg)","Amount( in RS)"].map(h => <th key={h} className={th}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {sewa.length === 0 && (
                  <tr><td colSpan={8} className={`${td} text-center text-slate-400 py-6`}>No sewa received in {monthLabel}</td></tr>
                )}
                {sewa.map((l, i) => (
                  <tr key={i}>
                    <td className={td}>{d(l)}</td><td className={td}>{l.item}</td>
                    <td className={td}>{l.party}</td><td className={td}>{l.badge}</td><td className={td}>{l.mobile}</td>
                    <td className={tdR}>{fmtQty(l.qty)}</td>
                    <td className={tdR}>{l.rate ? fmt(l.rate) : ""}</td>
                    <td className={tdR}>{fmt(l.amount)}</td>
                  </tr>
                ))}
                <tr className="bg-slate-200">
                  <td colSpan={5} className={`${td} text-center font-bold`}>TOTAL</td>
                  <td className={`${tdR} font-bold`}>{fmtQty(sum(sewa,"qty"))}</td>
                  <td className={td}></td>
                  <td className={`${tdR} font-bold`}>{fmt(sum(sewa,"amount"))}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
