import { useState, useEffect, useRef, useMemo } from "react";
import { Calendar, ChevronLeft, ChevronRight, ChevronDown } from "lucide-react";
import {
  startOfDay, endOfDay, startOfWeek, endOfWeek,
  startOfMonth, endOfMonth, subMonths, addMonths, subDays,
  startOfQuarter, endOfQuarter,
  startOfYear, endOfYear, subYears,
  eachDayOfInterval, isSameDay, isSameMonth, isWithinInterval, isBefore,
  format,
} from "date-fns";

/** Returns { from: Date, to: Date } for a given preset key. */
export function getPresetRange(preset) {
  const now = new Date();
  switch (preset) {
    case "today":     return { from: startOfDay(now), to: endOfDay(now) };
    case "yesterday": { const y = subDays(now, 1); return { from: startOfDay(y), to: endOfDay(y) }; }
    case "last7":     return { from: startOfDay(subDays(now, 6)),  to: endOfDay(now) };
    case "last30":    return { from: startOfDay(subDays(now, 29)), to: endOfDay(now) };
    case "thisWeek":  return { from: startOfWeek(now, { weekStartsOn: 1 }), to: endOfWeek(now, { weekStartsOn: 1 }) };
    case "thisMonth": return { from: startOfMonth(now), to: endOfMonth(now) };
    case "lastMonth": { const lm = subMonths(now, 1); return { from: startOfMonth(lm), to: endOfMonth(lm) }; }
    case "thisQuarter": return { from: startOfQuarter(now), to: endOfQuarter(now) };
    case "thisYear":  return { from: startOfYear(now), to: endOfYear(now) };
    case "lastYear":  { const ly = subYears(now, 1); return { from: startOfYear(ly), to: endOfYear(ly) }; }
    default: return { from: null, to: null };
  }
}

const PRESETS = [
  { key: "today",       label: "Today" },
  { key: "yesterday",   label: "Yesterday" },
  { key: "last7",       label: "Last 7 Days" },
  { key: "last30",      label: "Last 30 Days" },
  { key: "thisWeek",    label: "This Week" },
  { key: "thisMonth",   label: "This Month" },
  { key: "lastMonth",   label: "Last Month" },
  { key: "thisQuarter", label: "This Quarter" },
  { key: "thisYear",    label: "This Year" },
  { key: "lastYear",    label: "Last Year" },
  { key: "all",         label: "All Time" },
];

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

function sameRange(a, b) {
  const eq = (x, y) => (!x && !y) || (x && y && x.getTime() === y.getTime());
  return eq(a?.from, b?.from) && eq(a?.to, b?.to);
}

function MonthGrid({ month, start, end, hover, onPick, onHover }) {
  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(month), { weekStartsOn: 1 }),
    end:   endOfWeek(endOfMonth(month),     { weekStartsOn: 1 }),
  });
  // while picking the 2nd date, preview the range up to the hovered day
  const previewEnd = start && !end && hover ? hover : end;
  const lo = start && previewEnd ? (isBefore(previewEnd, start) ? previewEnd : start) : start;
  const hi = start && previewEnd ? (isBefore(previewEnd, start) ? start : previewEnd) : null;

  return (
    <div className="w-[17rem]">
      <div className="grid grid-cols-7 mb-1">
        {WEEKDAYS.map(d => <span key={d} className="text-center text-[11px] font-semibold text-slate-400 py-1">{d}</span>)}
      </div>
      <div className="grid grid-cols-7">
        {days.map(d => {
          const inMonth = isSameMonth(d, month);
          if (!inMonth) return <span key={d.toISOString()} className="h-9"/>;
          const isEdge = (lo && isSameDay(d, lo)) || (hi && isSameDay(d, hi));
          const inRange = lo && hi && isWithinInterval(d, { start: startOfDay(lo), end: endOfDay(hi) });
          const isToday = isSameDay(d, new Date());
          return (
            <button key={d.toISOString()} type="button"
              onClick={() => onPick(d)} onMouseEnter={() => onHover(d)}
              className={`h-9 text-sm transition-colors
                ${isEdge ? "bg-teal-600 text-white font-semibold rounded-lg"
                  : inRange ? "bg-teal-50 text-teal-800"
                  : "text-slate-700 hover:bg-slate-100 rounded-lg"}
                ${isToday && !isEdge ? "font-bold text-teal-600" : ""}`}>
              {format(d, "d")}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Single-control date-range picker: presets on the left, range calendar
 * on the right. Same API as before:
 *   <DateRangePicker value={{from,to}} onChange={({from,to}) => ...} />
 * { from: null, to: null } means "All Time".
 */
export function DateRangePicker({ value, onChange }) {
  const [open, setOpen]   = useState(false);
  const [start, setStart] = useState(null);   // first click of an in-progress selection
  const [hover, setHover] = useState(null);
  const [month, setMonth] = useState(startOfMonth(value?.from || new Date()));
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) close(); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);

  const close = () => { setOpen(false); setStart(null); setHover(null); };

  const activeKey = useMemo(() => {
    if (!value?.from && !value?.to) return "all";
    const hit = PRESETS.find(p => p.key !== "all" && sameRange(getPresetRange(p.key), value));
    return hit ? hit.key : null;
  }, [value]);

  const openPicker = () => {
    setMonth(startOfMonth(value?.from || new Date()));
    setOpen(o => !o);
  };

  const applyPreset = (key) => {
    const r = getPresetRange(key);
    onChange(r);
    if (r.from) setMonth(startOfMonth(r.from));
    close();
  };

  const pickDay = (d) => {
    if (!start) { setStart(d); return; }
    const a = isBefore(d, start) ? d : start;
    const b = isBefore(d, start) ? start : d;
    onChange({ from: startOfDay(a), to: endOfDay(b) });
    close();
  };

  const label = !value?.from && !value?.to ? "All Time"
    : activeKey && activeKey !== "all" && ["today", "yesterday"].includes(activeKey)
      ? `${PRESETS.find(p => p.key === activeKey).label} · ${format(value.from, "dd MMM yyyy")}`
    : value.from && value.to && isSameDay(value.from, value.to) ? format(value.from, "dd MMM yyyy")
    : `${value.from ? format(value.from, "dd MMM yyyy") : "Beginning"} – ${value.to ? format(value.to, "dd MMM yyyy") : "Today"}`;

  return (
    <div className="relative inline-block" ref={ref}>
      <button type="button" onClick={openPicker}
        className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-teal-400">
        <Calendar size={15} className="text-teal-600"/>
        {label}
        <ChevronDown size={14} className={`text-slate-400 transition-transform ${open ? "rotate-180" : ""}`}/>
      </button>

      {open && (
        <div className="absolute left-0 top-full mt-2 z-50 bg-white rounded-2xl border border-slate-200 shadow-xl flex flex-col sm:flex-row max-w-[calc(100vw-2rem)] overflow-hidden">
          {/* Left: presets */}
          <div className="sm:w-40 shrink-0 border-b sm:border-b-0 sm:border-r border-slate-100 p-2 flex sm:flex-col gap-1 overflow-x-auto sm:overflow-visible">
            {PRESETS.map(p => (
              <button key={p.key} type="button" onClick={() => applyPreset(p.key)}
                className={`text-left whitespace-nowrap px-3 py-2 rounded-lg text-sm font-medium transition-colors
                  ${activeKey === p.key ? "bg-teal-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
                {p.label}
              </button>
            ))}
          </div>

          {/* Center: calendar(s) */}
          <div className="p-4" onMouseLeave={() => setHover(null)}>
            <div className="flex items-start gap-6">
              <div>
                <div className="flex items-center justify-between mb-2 h-8">
                  <button type="button" onClick={() => setMonth(m => subMonths(m, 1))}
                    className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"><ChevronLeft size={16}/></button>
                  <span className="text-sm font-bold text-slate-800">{format(month, "MMMM yyyy")}</span>
                  <button type="button" onClick={() => setMonth(m => addMonths(m, 1))}
                    className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 md:invisible"><ChevronRight size={16}/></button>
                </div>
                <MonthGrid month={month} start={start || value?.from} end={start ? null : value?.to}
                  hover={hover} onPick={pickDay} onHover={setHover}/>
              </div>
              <div className="hidden md:block">
                <div className="flex items-center justify-between mb-2 h-8">
                  <span className="w-8"/>
                  <span className="text-sm font-bold text-slate-800">{format(addMonths(month, 1), "MMMM yyyy")}</span>
                  <button type="button" onClick={() => setMonth(m => addMonths(m, 1))}
                    className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"><ChevronRight size={16}/></button>
                </div>
                <MonthGrid month={addMonths(month, 1)} start={start || value?.from} end={start ? null : value?.to}
                  hover={hover} onPick={pickDay} onHover={setHover}/>
              </div>
            </div>
            <p className="text-xs text-slate-400 mt-3">
              {start ? "Now click the end date" : "Click a start date, then an end date"}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
