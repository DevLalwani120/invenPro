import { useState, useMemo } from "react";
import { format, differenceInDays } from "date-fns";
import { Package, Clock, PackageX, TrendingDown, CheckCircle, AlertTriangle, ShieldAlert, CalendarDays, Search } from "lucide-react";
import { DateRangePicker, getPresetRange } from "../components/DateRangePicker";

// ── Classify an event into a daily-working column by its name ─────
function classifyEvent(ev) {
  const n = String(ev?.name || ev?.eventName || "").toLowerCase();
  if (n.includes("consum")) return "consumption";
  if (n.includes("sewa"))   return "sewa";
  if (n.includes("purchase") || n.includes("purchas")) return "purchase";
  if (n.includes("sale") || n.includes("sell"))        return "sale";
  return "other";
}

const COLS = [
  { key: "purchase",    label: "Purchase",    color: "text-emerald-600", bg: "bg-emerald-50" },
  { key: "sale",        label: "Sale",        color: "text-blue-600",    bg: "bg-blue-50"    },
  { key: "sewa",        label: "Sewa",        color: "text-purple-600",  bg: "bg-purple-50"  },
  { key: "consumption", label: "Consumption", color: "text-orange-600",  bg: "bg-orange-50"  },
];

const fmtQty = (n) => (Math.round((Number(n) || 0) * 1000) / 1000).toString();

function DailyWorking({ items, batches, entries, events }) {
  const [range, setRange]   = useState(getPresetRange("today"));
  const [search, setSearch] = useState("");
  const [onlyActive, setOnlyActive] = useState(true);

  const rows = useMemo(() => {
    const eventMap = Object.fromEntries((events || []).map(e => [e.id, e]));
    const from = range.from ? range.from.getTime() : null;
    const to   = range.to   ? range.to.getTime()   : null;

    const data = {};
    items.forEach(i => {
      data[i.id] = { item: i, opening: 0, purchase: 0, sale: 0, sewa: 0, consumption: 0, otherIn: 0, otherOut: 0 };
    });
    // opening stock of every batch is the base (same rule as stock.js)
    const batchItem = {};
    batches.forEach(b => {
      batchItem[b.id] = b.itemId;
      if (data[b.itemId]) data[b.itemId].opening += Number(b.quantity) || 0;
    });

    (entries || []).forEach(entry => {
      if (!entry || !Array.isArray(entry.rows)) return;
      const ev    = eventMap[entry.eventId];
      const isLess = ev?.type === "Less";
      const cls   = classifyEvent(ev);
      const t     = entry.date ? entry.date.getTime() : 0;
      entry.rows.forEach(r => {
        const itemId = r.itemId || batchItem[r.batchId];
        const d = data[itemId];
        if (!d) return;
        const q = Number(r.qty) || 0;
        const delta = isLess ? -q : q;
        if (from !== null && t < from) { d.opening += delta; return; }
        if (to   !== null && t > to)   { return; }
        if (cls === "other") { if (isLess) d.otherOut += q; else d.otherIn += q; }
        else d[cls] += q;
      });
    });

    return Object.values(data).map(d => {
      const net = d.purchase + d.otherIn - d.sale - d.sewa - d.consumption - d.otherOut;
      const moved = d.purchase + d.sale + d.sewa + d.consumption + d.otherIn + d.otherOut;
      return { ...d, moved, closing: d.opening + net };
    });
  }, [items, batches, entries, events, range]);

  const visible = rows
    .filter(r => !onlyActive || r.moved > 0)
    .filter(r => !search.trim() || r.item.name?.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => (a.item.name || "").localeCompare(b.item.name || ""));

  const totals = COLS.reduce((acc, c) => ({ ...acc, [c.key]: rows.reduce((s, r) => s + r[c.key], 0) }), {});
  const activeCount = rows.filter(r => r.moved > 0).length;
  const hasOther = rows.some(r => r.otherIn > 0 || r.otherOut > 0);

  const rangeLabel = !range.from && !range.to ? "All time"
    : `${range.from ? format(range.from, "dd MMM yyyy") : "Beginning"} → ${range.to ? format(range.to, "dd MMM yyyy") : "Today"}`;

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-3">
        <DateRangePicker value={range} onChange={setRange}/>
        <p className="text-xs text-slate-400">Default is today. Showing: <strong className="text-slate-600">{rangeLabel}</strong></p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {COLS.map(c => (
          <div key={c.key} className={`rounded-2xl p-5 ${c.bg}`}>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{c.label}</p>
            <p className={`text-3xl font-bold mt-0.5 ${c.color}`}>{fmtQty(totals[c.key])}</p>
            <p className="text-xs text-slate-400 mt-1">total qty in period</p>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarDays size={18} className="text-teal-600"/>
            <h2 className="font-bold text-slate-800 text-base" style={{fontFamily:"'Syne',sans-serif"}}>Daily Working</h2>
            <span className="text-xs font-semibold text-slate-400 bg-slate-100 px-2.5 py-1 rounded-lg">{activeCount} items moved</span>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 cursor-pointer">
              <input type="checkbox" checked={onlyActive} onChange={e => setOnlyActive(e.target.checked)}/>
              Only items with activity
            </label>
            <div className="relative">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search item…"
                className="pl-8 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400"/>
            </div>
          </div>
        </div>

        {visible.length === 0 ? (
          <div className="flex flex-col items-center py-10 text-slate-400">
            <Package size={36} className="opacity-20 mb-2"/>
            <p className="text-sm">No transactions in this period</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold text-xs uppercase tracking-wide">
                  <th className="text-left px-5 py-4">Item</th>
                  <th className="text-right px-4 py-4">Opening</th>
                  {COLS.map(c => <th key={c.key} className={`text-right px-4 py-4 ${c.color}`}>{c.label}</th>)}
                  {hasOther && <th className="text-right px-4 py-4">Other (+/−)</th>}
                  <th className="text-right px-5 py-4">Balance Qty</th>
                </tr>
              </thead>
              <tbody>
                {visible.map(r => (
                  <tr key={r.item.id} className="border-b border-slate-50 hover:bg-slate-50/40 transition-colors">
                    <td className="px-5 py-3">
                      <p className="font-semibold text-slate-800">{r.item.name}</p>
                      <p className="text-xs text-slate-400">{r.item.category} · {r.item.unit}</p>
                    </td>
                    <td className="px-4 py-3 text-right text-slate-500">{fmtQty(r.opening)}</td>
                    {COLS.map(c => (
                      <td key={c.key} className={`px-4 py-3 text-right ${r[c.key] ? `font-semibold ${c.color}` : "text-slate-300"}`}>
                        {r[c.key] ? fmtQty(r[c.key]) : "—"}
                      </td>
                    ))}
                    {hasOther && (
                      <td className="px-4 py-3 text-right text-slate-500">
                        {r.otherIn || r.otherOut ? `+${fmtQty(r.otherIn)} / −${fmtQty(r.otherOut)}` : "—"}
                      </td>
                    )}
                    <td className={`px-5 py-3 text-right font-bold ${r.closing <= 0 ? "text-red-500" : "text-slate-800"}`}>
                      {fmtQty(r.closing)} <span className="text-slate-400 text-xs font-normal">{r.item.unit}</span>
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

function StatCard({ icon, label, value, bg, iconColor }) {
  return (
    <div className={`rounded-2xl p-5 ${bg} flex items-center gap-4`}>
      <div className={`p-3 rounded-xl bg-white/60 ${iconColor}`}>{icon}</div>
      <div>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{label}</p>
        <p className="text-3xl font-bold text-slate-800 mt-0.5">{value}</p>
      </div>
    </div>
  );
}

export default function Dashboard({ items, batches, stockMap, entries = [], events = [], lowStockItems, expiringBatches, expiredBatches }) {
  const [tab, setTab] = useState("daily");
  const itemMap = Object.fromEntries(items.map(i => [i.id, i]));
  const today   = new Date();

  const allAlerts = [
    ...expiredBatches.map(b  => ({ ...b, _type:"expired"  })),
    ...expiringBatches.map(b => ({ ...b, _type:"expiring" })),
  ].sort((a, b) => (a.expiryDate || 0) - (b.expiryDate || 0));

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-800" style={{fontFamily:"'Syne',sans-serif"}}>Dashboard</h1>
        <p className="text-slate-500 text-sm mt-1">{format(today,"EEEE, dd MMMM yyyy")} · Live overview</p>
      </div>

      <div className="flex gap-2 border-b border-slate-200">
        {[{ id:"daily", label:"Daily Working" }, { id:"overview", label:"Stock Overview" }].map(t => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)}
            className={`px-4 py-2.5 text-sm font-semibold -mb-px border-b-2 transition-colors
              ${tab === t.id ? "border-teal-600 text-teal-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === "daily" && <DailyWorking items={items} batches={batches} entries={entries} events={events}/>}

      {tab === "overview" && (<>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard icon={<Package size={20}/>}     label="Total Items"     value={items.length}           bg="bg-teal-50"   iconColor="text-teal-600"/>
        <StatCard icon={<Clock size={20}/>}        label="Expiring Soon"   value={expiringBatches.length} bg="bg-orange-50" iconColor="text-orange-500"/>
        <StatCard icon={<PackageX size={20}/>}     label="Expired Batches" value={expiredBatches.length}  bg="bg-red-50"    iconColor="text-red-500"/>
        <StatCard icon={<TrendingDown size={20}/>} label="Low Stock"       value={lowStockItems.length}   bg="bg-yellow-50" iconColor="text-yellow-600"/>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Expiry Alerts */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-50">
            <div className="flex items-center gap-2">
              <ShieldAlert size={18} className="text-orange-500"/>
              <h2 className="font-bold text-slate-800 text-base" style={{fontFamily:"'Syne',sans-serif"}}>Expiry Alerts</h2>
            </div>
            <span className="text-xs font-semibold text-slate-400 bg-slate-100 px-2.5 py-1 rounded-lg">{allAlerts.length} issues</span>
          </div>
          <div className="px-5 py-2 max-h-72 overflow-y-auto">
            {allAlerts.length === 0 ? (
              <div className="flex flex-col items-center py-8 text-slate-400">
                <CheckCircle size={32} className="text-emerald-400 mb-2"/>
                <p className="text-sm font-medium">All clear! No expiry alerts</p>
              </div>
            ) : allAlerts.map((b) => {
              const item    = itemMap[b.itemId];
              const days    = b.expiryDate ? differenceInDays(b.expiryDate, today) : null;
              const expired = b._type === "expired";
              return (
                <div key={b.id} className="flex items-center gap-3 py-3 border-b border-slate-50 last:border-0">
                  <span className={`flex items-center justify-center w-8 h-8 rounded-xl shrink-0
                    ${expired ? "bg-red-100 text-red-600" : "bg-orange-100 text-orange-600"}`}>
                    {expired ? <PackageX size={14}/> : <Clock size={14}/>}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-slate-800 text-sm truncate">{item?.name ?? "Unknown"}</p>
                    <p className="text-slate-400 text-xs truncate">Batch: {b.batchNo} · Qty: {b.quantity} {item?.unit ?? ""} · {b.expiryDate ? format(b.expiryDate,"dd MMM yyyy") : "N/A"}</p>
                  </div>
                  <span className={`shrink-0 text-xs font-bold px-2.5 py-1 rounded-lg
                    ${expired ? "bg-red-100 text-red-600" : days <= 7 ? "bg-orange-100 text-orange-600" : "bg-yellow-100 text-yellow-700"}`}>
                    {expired ? "EXPIRED" : `${days}d`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Low Stock */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-50">
            <div className="flex items-center gap-2">
              <TrendingDown size={18} className="text-yellow-600"/>
              <h2 className="font-bold text-slate-800 text-base" style={{fontFamily:"'Syne',sans-serif"}}>Low Stock</h2>
            </div>
            <span className="text-xs font-semibold text-slate-400 bg-slate-100 px-2.5 py-1 rounded-lg">{lowStockItems.length} items</span>
          </div>
          <div className="px-5 py-2 max-h-72 overflow-y-auto">
            {lowStockItems.length === 0 ? (
              <div className="flex flex-col items-center py-8 text-slate-400">
                <CheckCircle size={32} className="text-emerald-400 mb-2"/>
                <p className="text-sm font-medium">All items sufficiently stocked</p>
              </div>
            ) : lowStockItems.map((item) => {
              const stock = stockMap[item.id] ?? 0;
              const pct   = item.minStockLevel ? Math.min((stock / Number(item.minStockLevel)) * 100, 100) : 0;
              return (
                <div key={item.id} className="py-3 border-b border-slate-50 last:border-0">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-semibold text-slate-800 text-sm">{item.name}</span>
                    <span className="text-xs font-bold text-red-500">{stock} / {item.minStockLevel} {item.unit}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full rounded-full transition-all"
                      style={{ width:`${pct}%`, background: pct<30?"#ef4444":pct<60?"#f59e0b":"#10b981" }}/>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">{item.category} · Min: {item.minStockLevel} {item.unit}</p>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Stock Overview — now driven by live computed stockMap, updates instantly */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-50 flex items-center justify-between">
          <h2 className="font-bold text-slate-800 text-base" style={{fontFamily:"'Syne',sans-serif"}}>Stock Overview</h2>
          <span className="text-xs text-slate-400">{items.length} items · live</span>
        </div>
        {items.length === 0 ? (
          <div className="flex flex-col items-center py-10 text-slate-400">
            <Package size={36} className="opacity-20 mb-2"/>
            <p className="text-sm">No items yet — go to Item Master to add items</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold text-xs uppercase tracking-wide">
                  {["Item","Category","Current Stock","Min Level","Status"].map(h=>(
                    <th key={h} className="text-left px-5 py-4">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const stock = stockMap[item.id] ?? 0;
                  const isLow = item.minStockLevel != null && stock <= Number(item.minStockLevel);
                  return (
                    <tr key={item.id} className="border-b border-slate-50 hover:bg-slate-50/40 transition-colors">
                      <td className="px-5 py-4 font-semibold text-slate-800">{item.name}</td>
                      <td className="px-5 py-4">
                        <span className="px-2 py-0.5 rounded-lg text-xs font-medium bg-teal-50 text-teal-700">{item.category}</span>
                      </td>
                      <td className="px-5 py-4">
                        <span className={`font-bold ${isLow?"text-red-500":"text-slate-800"}`}>{stock}</span>
                        <span className="text-slate-400 text-xs ml-1">{item.unit}</span>
                      </td>
                      <td className="px-5 py-4 text-slate-500">{item.minStockLevel ?? "—"}</td>
                      <td className="px-5 py-4">
                        {isLow
                          ? <span className="flex items-center gap-1 text-xs font-semibold text-red-500 bg-red-50 px-2 py-1 rounded-lg w-fit"><AlertTriangle size={11}/>Low</span>
                          : <span className="flex items-center gap-1 text-xs font-semibold text-emerald-600 bg-emerald-50 px-2 py-1 rounded-lg w-fit"><CheckCircle size={11}/>OK</span>
                        }
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </>)}
    </div>
  );
}