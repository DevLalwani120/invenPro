/**
 * InvenPro — Daily Inventory Alert (Google Apps Script)
 * Triggered by cron-job.org at 9:00 AM IST via the Web App URL (doGet).
 *
 * Script Properties required (Project Settings → Script properties):
 *   FIREBASE_SERVICE_ACCOUNT : full service-account JSON (one line or pasted as is)
 *   ALERT_EMAILS             : Owner:a@gmail.com,Manager:b@gmail.com
 *   CRON_SECRET              : long random string, LETTERS+NUMBERS ONLY (no + & # %), sent as ?key=...
 * Optional:
 *   EXPIRY_WARN_DAYS         : default 15
 *   STORE_NAME               : default "Langar Store"
 */

var TZ = "Asia/Kolkata";

// ───────────────────────── Web endpoint (cron-job.org) ─────────────────────────
// NOTE: Apps Script web apps ALWAYS answer "302 Found" (a redirect to
// script.googleusercontent.com/macros/echo). The script has already run by then,
// so a 302 in cron-job.org is NORMAL. Do NOT click "Update job URL".
// To see the real result, open the same URL in a browser (it shows the text), e.g.
//   https://script.google.com/macros/s/XXXX/exec?key=YOUR_SECRET            (normal run)
//   ...exec?key=YOUR_SECRET&force=1                                         (ignore "already sent today")
//   ...exec?key=YOUR_SECRET&debug=1                                         (diagnostics, sends nothing)
function doGet(e) {
  var p = PropertiesService.getScriptProperties();
  var secret = p.getProperty("CRON_SECRET");
  if (!secret || !e || !e.parameter || e.parameter.key !== secret) {
    return ContentService.createTextOutput("Unauthorized (key does not match CRON_SECRET script property)");
  }
  if (e.parameter.debug === "1") {
    return ContentService.createTextOutput(diagnose_());
  }
  return ContentService.createTextOutput(runDaily_(e.parameter.force === "1"));
}

// Shared by the web endpoint AND the built-in 9 AM trigger. Always returns a text result.
function runDaily_(force) {
  var p = PropertiesService.getScriptProperties();
  // Lock so double hits (cron retries) can't send duplicate mails
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return record_("Busy (another run in progress)");
  try {
    var today = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd");
    if (!force && p.getProperty("LAST_SENT") === today) {
      return record_("Already sent today (" + today + "). Use &force=1 to resend.");
    }
    var result = runAlert_();
    if (result.sent) p.setProperty("LAST_SENT", today);
    return record_(result.message);
  } catch (err) {
    console.error(err);
    var msg = "ERROR: " + err.message;
    notifyError_(msg);
    return record_(msg);
  } finally {
    lock.releaseLock();
  }
}

// Remember the outcome of every run (visible in debug=1 / diagnose())
function record_(msg) {
  try {
    PropertiesService.getScriptProperties().setProperty("LAST_RUN",
      Utilities.formatDate(new Date(), TZ, "dd MMM yyyy HH:mm:ss") + " IST — " + msg);
  } catch (e) {}
  return msg;
}

// If the job fails (bad key, Firestore permission, etc.) tell the first recipient so it is never silent
function notifyError_(msg) {
  try {
    var r = parseRecipients_()[0];
    MailApp.sendEmail({ to: r.email, subject: "❌ InvenPro daily alert FAILED", body: msg });
  } catch (e) {}
}

// ───────────────────────── Run from the editor ─────────────────────────
// Sends the mail now (ignores "already sent today"). Check View → Logs for the result.
function testRun() { Logger.log(runDaily_(true)); }

// Sends NOTHING — prints exactly why you would / wouldn't get a mail. Run this first.
function diagnose() { Logger.log(diagnose_()); }

function diagnose_() {
  var out = [];
  var p = PropertiesService.getScriptProperties();
  out.push("Last run      : " + (p.getProperty("LAST_RUN") || "never"));
  out.push("Last mail sent: " + (p.getProperty("LAST_SENT") || "never"));
  try {
    var rec = parseRecipients_();
    out.push("Recipients    : " + rec.map(function (r) { return r.email; }).join(", "));
  } catch (err) { out.push("Recipients    : PROBLEM → " + err.message); }
  try { out.push("Mail quota left: " + MailApp.getRemainingDailyQuota()); } catch (err) {}
  try {
    var sa = serviceAccount_();
    out.push("Service account: " + sa.client_email + " (project " + sa.project_id + ")");
    var d = fetchData_();
    out.push("Firestore OK   : items=" + Object.keys(d.itemMap).length +
             ", batches=" + Object.keys(d.closing).length +
             ", suppliers=" + Object.keys(d.ledgerMap).length);
    out.push("ALERTS → expired=" + d.expired.length + ", expiring(" + prop_("EXPIRY_WARN_DAYS", "15") + "d)=" +
             d.expiring.length + ", low stock=" + d.low.length);
    if (d.expired.length + d.expiring.length + d.low.length === 0) {
      out.push("⇒ No alerts exist, so NO mail is sent by design.");
      out.push("   (items marked 'alert exempt' in Admin Panel and batches with 0 closing qty are skipped)");
    } else {
      out.push("⇒ Alerts exist, a mail WOULD be sent. If it does not arrive, check Spam / quota above.");
    }
  } catch (err) { out.push("Firestore/Auth PROBLEM → " + err.message); }
  return out.join("\n");
}

// ───────────────────────── Optional: built-in 9 AM trigger (no cron-job.org needed) ─────────────────────────
// Run installDailyTrigger() ONCE from the editor. Then you can pause the cron-job.org job.
function dailyJob() { runDaily_(false); }

function installDailyTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "dailyJob") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("dailyJob").timeBased().everyDays(1).atHour(9).nearMinute(0).inTimezone(TZ).create();
  Logger.log("Daily trigger installed: ~9:00 AM IST every day.");
}

// ───────────────────────── Main ─────────────────────────
function runAlert_() {
  var data = fetchData_();
  var total = data.expired.length + data.expiring.length + data.low.length;
  if (total === 0) return { sent: false, message: "No alerts today. No email sent." };

  var store = prop_("STORE_NAME", "Langar Store");
  var html = buildHTML_(data, store);
  var dateStr = Utilities.formatDate(new Date(), TZ, "dd MMM yyyy");
  var subject = "⚠️ " + store + " — " + total + " inventory alert" + (total > 1 ? "s" : "") + " · " + dateStr;

  var recipients = parseRecipients_();
  var ok = 0;
  recipients.forEach(function (r) {
    try {
      MailApp.sendEmail({ to: r.email, subject: subject, htmlBody: html, name: store + " Alerts" });
      ok++;
    } catch (err) { console.error("Mail failed for " + r.email + ": " + err.message); }
  });
  return { sent: ok > 0, message: "Alerts: " + total + ", emails sent: " + ok + "/" + recipients.length };
}

// ───────────────────────── Data + alert logic (mirrors the app) ─────────────────────────
function isExempt_(item) {
  if (!item) return false;
  var v = item.alertExempt;
  if (v === true) return true;
  if (typeof v === "string") return ["true", "yes", "1"].indexOf(v.trim().toLowerCase()) > -1;
  return v === 1;
}

function fetchData_() {
  var token = getAccessToken_();
  var items = fetchCollection_("items", token);
  var batches = fetchCollection_("batches", token);
  var ledger = fetchCollection_("ledger", token);
  var events = fetchCollection_("events", token);
  var entries = fetchCollection_("entries", token);

  var itemMap = {}, ledgerMap = {}, eventType = {};
  items.forEach(function (i) { itemMap[i.id] = i; });
  ledger.forEach(function (l) { ledgerMap[l.id] = l; });
  events.forEach(function (ev) { eventType[ev.id] = ev.type; });

  // Net movement per batch — same as app: Less = -qty, everything else = +qty
  var delta = {};
  entries.forEach(function (en) {
    var type = eventType[en.eventId] || "Add";
    (en.rows || []).forEach(function (row) {
      if (!row || !row.batchId) return;
      var q = Number(row.qty) || 0;
      delta[row.batchId] = (delta[row.batchId] || 0) + (type === "Less" ? -q : q);
    });
  });

  var closing = {}, stock = {};
  items.forEach(function (i) { stock[i.id] = 0; });
  batches.forEach(function (b) {
    closing[b.id] = (Number(b.quantity) || 0) + (delta[b.id] || 0);
    stock[b.itemId] = (stock[b.itemId] || 0) + closing[b.id];
  });

  var now = new Date();
  var warn = new Date(now.getTime() + Number(prop_("EXPIRY_WARN_DAYS", "15")) * 864e5);

  var expired = batches.filter(function (b) {
    return b.expiryDate && b.expiryDate < now && closing[b.id] > 0 && !isExempt_(itemMap[b.itemId]);
  });
  var expiring = batches.filter(function (b) {
    return b.expiryDate && b.expiryDate >= now && b.expiryDate <= warn && closing[b.id] > 0 && !isExempt_(itemMap[b.itemId]);
  });
  var low = items.filter(function (i) {
    return !isExempt_(i) && i.minStockLevel != null && i.minStockLevel !== "" &&
      stock[i.id] <= Number(i.minStockLevel);
  });

  expired.sort(function (a, b) { return a.expiryDate - b.expiryDate; });
  expiring.sort(function (a, b) { return a.expiryDate - b.expiryDate; });

  return { itemMap: itemMap, ledgerMap: ledgerMap, closing: closing, stock: stock,
           expired: expired, expiring: expiring, low: low };
}

// ───────────────────────── Firestore REST ─────────────────────────
function fetchCollection_(name, token) {
  var projectId = serviceAccount_().project_id;
  var base = "https://firestore.googleapis.com/v1/projects/" + projectId + "/databases/(default)/documents/" + name;
  var out = [], pageToken = "";
  do {
    var url = base + "?pageSize=300" + (pageToken ? "&pageToken=" + encodeURIComponent(pageToken) : "");
    var res = UrlFetchApp.fetch(url, { headers: { Authorization: "Bearer " + token }, muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error("Firestore " + name + " " + res.getResponseCode() + ": " + res.getContentText().slice(0, 200));
    var json = JSON.parse(res.getContentText());
    (json.documents || []).forEach(function (d) {
      var obj = decodeFields_(d.fields || {});
      obj.id = d.name.split("/").pop();
      out.push(obj);
    });
    pageToken = json.nextPageToken || "";
  } while (pageToken);
  return out;
}

function decodeValue_(v) {
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return new Date(v.timestampValue);
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(decodeValue_);
  if ("mapValue" in v) return decodeFields_(v.mapValue.fields || {});
  return null;
}
function decodeFields_(f) {
  var o = {};
  Object.keys(f).forEach(function (k) { o[k] = decodeValue_(f[k]); });
  return o;
}

// ───────────────────────── Service-account auth ─────────────────────────
function serviceAccount_() {
  var raw = PropertiesService.getScriptProperties().getProperty("FIREBASE_SERVICE_ACCOUNT");
  if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT script property missing");
  return JSON.parse(raw);
}
function b64url_(x) {
  var s = typeof x === "string" ? Utilities.base64EncodeWebSafe(x, Utilities.Charset.UTF_8) : Utilities.base64EncodeWebSafe(x);
  return s.replace(/=+$/, "");
}
function getAccessToken_() {
  var cache = CacheService.getScriptCache();
  var cached = cache.get("fb_token");
  if (cached) return cached;
  var sa = serviceAccount_();
  var now = Math.floor(Date.now() / 1000);
  var header = b64url_(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  var claim = b64url_(JSON.stringify({
    iss: sa.client_email, scope: "https://www.googleapis.com/auth/datastore",
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600
  }));
  var sig = b64url_(Utilities.computeRsaSha256Signature(header + "." + claim, sa.private_key));
  var res = UrlFetchApp.fetch("https://oauth2.googleapis.com/token", {
    method: "post",
    payload: { grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: header + "." + claim + "." + sig },
    muteHttpExceptions: true
  });
  var json = JSON.parse(res.getContentText());
  if (!json.access_token) throw new Error("Auth failed: " + res.getContentText().slice(0, 200));
  cache.put("fb_token", json.access_token, 3000);
  return json.access_token;
}

// ───────────────────────── Helpers ─────────────────────────
function prop_(k, d) { return PropertiesService.getScriptProperties().getProperty(k) || d; }
function parseRecipients_() {
  var raw = prop_("ALERT_EMAILS", "");
  var list = raw.split(",").map(function (e) {
    var i = e.indexOf(":");
    return i > -1 ? { name: e.slice(0, i).trim(), email: e.slice(i + 1).trim() } : { name: "", email: e.trim() };
  }).filter(function (r) { return r.email; });
  if (!list.length) throw new Error("ALERT_EMAILS script property missing");
  return list;
}
function esc_(s) {
  return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function fmtDate_(d) { return Utilities.formatDate(d, TZ, "dd MMM yyyy"); }
function daysLeft_(d) { return Math.ceil((d - new Date()) / 864e5); }

// ───────────────────────── Email HTML ─────────────────────────
function buildHTML_(d, store) {
  var today = Utilities.formatDate(new Date(), TZ, "EEEE, dd MMMM yyyy");
  var total = d.expired.length + d.expiring.length + d.low.length;
  var th = "padding:10px 14px;background:#f8fafc;font-size:11px;text-transform:uppercase;color:#64748b;font-weight:700;text-align:left;";
  var td = "padding:10px 14px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#334155;";

  function unit(id) { return esc_((d.itemMap[id] || {}).unit || ""); }
  function name(id) { return esc_((d.itemMap[id] || {}).name || "Unknown"); }
  function supplier(b) { return esc_((d.ledgerMap[b.supplierId] || {}).name || "—"); }

  function batchRows(list, expiring) {
    return list.map(function (b) {
      var dateCell = expiring
        ? '<span style="color:#f97316;font-weight:700;">' + fmtDate_(b.expiryDate) + '</span> <span style="background:#fff7ed;color:#c2410c;font-size:11px;padding:2px 7px;border-radius:4px;">' + daysLeft_(b.expiryDate) + 'd left</span>'
        : '<span style="color:#ef4444;font-weight:700;">' + fmtDate_(b.expiryDate) + '</span>';
      return "<tr><td style=\"" + td + "\">" + name(b.itemId) + "</td>" +
        "<td style=\"" + td + "font-family:monospace;color:#0f766e;\">" + esc_(b.batchNo) + "</td>" +
        "<td style=\"" + td + "\">" + d.closing[b.id] + " " + unit(b.itemId) + "</td>" +
        "<td style=\"" + td + "\">" + dateCell + "</td>" +
        "<td style=\"" + td + "color:#64748b;\">" + supplier(b) + "</td></tr>";
    }).join("");
  }
  function batchTable(title, color, list, expiring) {
    if (!list.length) return "";
    return '<div style="margin-bottom:28px;"><div style="font-weight:800;color:' + color + ';font-size:15px;margin-bottom:12px;">' + title + " — " + list.length + ' batch' + (list.length > 1 ? "es" : "") + '</div>' +
      '<table style="width:100%;border-collapse:collapse;border:1px solid #f1f5f9;"><thead><tr><th style="' + th + '">Item</th><th style="' + th + '">Batch</th><th style="' + th + '">Qty</th><th style="' + th + '">' + (expiring ? "Expiry Date" : "Expired On") + '</th><th style="' + th + '">Supplier</th></tr></thead><tbody>' + batchRows(list, expiring) + "</tbody></table></div>";
  }

  var lowHtml = "";
  if (d.low.length) {
    var rows = d.low.map(function (i) {
      return "<tr><td style=\"" + td + "\">" + esc_(i.name) + "</td><td style=\"" + td + "\">" + esc_(i.category || "") + "</td>" +
        "<td style=\"" + td + "color:#ef4444;font-weight:700;\">" + d.stock[i.id] + " " + esc_(i.unit || "") + "</td>" +
        "<td style=\"" + td + "color:#64748b;\">" + esc_(i.minStockLevel) + " " + esc_(i.unit || "") + "</td></tr>";
    }).join("");
    lowHtml = '<div style="margin-bottom:28px;"><div style="font-weight:800;color:#b45309;font-size:15px;margin-bottom:12px;">🟡 LOW STOCK — ' + d.low.length + ' item' + (d.low.length > 1 ? "s" : "") + '</div>' +
      '<table style="width:100%;border-collapse:collapse;border:1px solid #f1f5f9;"><thead><tr><th style="' + th + '">Item</th><th style="' + th + '">Category</th><th style="' + th + '">Current Stock</th><th style="' + th + '">Minimum Level</th></tr></thead><tbody>' + rows + "</tbody></table></div>";
  }

  return '<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f1f5f9;font-family:\'Segoe UI\',Arial,sans-serif;">' +
    '<div style="max-width:640px;margin:32px auto;background:#fff;border-radius:20px;overflow:hidden;">' +
    '<div style="background:#0f766e;padding:30px 36px;"><h1 style="margin:0;color:#fff;font-size:24px;">📦 ' + esc_(store) + ' Alert</h1>' +
    '<p style="margin:6px 0 0;color:rgba(255,255,255,.8);font-size:13px;">' + today + '</p>' +
    '<p style="margin:16px 0 0;color:#fff;"><span style="font-size:28px;font-weight:800;">' + total + '</span> alert' + (total !== 1 ? "s" : "") + ' need your attention</p></div>' +
    '<div style="padding:28px 36px;">' +
    batchTable("🔴 EXPIRED STOCK", "#dc2626", d.expired, false) +
    batchTable("🟠 EXPIRING SOON", "#ea580c", d.expiring, true) +
    lowHtml + "</div>" +
    '<div style="background:#f8fafc;padding:16px 36px;text-align:center;color:#94a3b8;font-size:12px;">Sent automatically · Daily 9:00 AM IST · Items excluded in Admin Panel are not listed</div>' +
    "</div></body></html>";
}