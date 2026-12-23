// Paste this whole file into the Google Sheet: Extensions > Apps Script.
// Then Deploy > Manage deployments > edit (pencil) > Version: New version > Deploy.
// (First time: Deploy > New deployment > Web app, "Execute as: Me", "Who has access: Anyone".)

var KEYS = ['clock', 'siphon', 'doorbell', 'fridge', 'toothbrush', 'crossing',
            'kettle', 'breaker', 'doormat', 'remote', 'lamp', 'signs'];
var CODES = 6;   // 0 today, 1 this week, 2 this month, 3 only when it broke, 4 don't remember, 5 don't have one

function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName('responses');
  if (!sh) {
    sh = ss.insertSheet('responses');
    sh.appendRow(['time'].concat(KEYS));
  }
  return sh;
}

// Every card a phone opens sends {ping: 'step', id, step}. One row per phone per step in 'pings'.
function pings_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName('pings');
  if (!sh) { sh = ss.insertSheet('pings'); sh.appendRow(['time', 'id', 'step']); }
  return sh;
}

// A phone sends one row of answers: {clock: 0..5, siphon: 0..5, ...}
// Pings (about 13 per phone) go straight in, with no lock: a lost ping costs nothing, and they no longer
// queue up behind each other. Answers (one per phone) still take the lock, wait up to 30 s for it,
// and are written even if the wait runs out, so an answer is never thrown away.
function doPost(e) {
  var data = JSON.parse(e.postData.contents);
  if (data.ping) {
    var step = Number(data.step) || 3;   // older phones only said 'q3'
    pings_().appendRow([Date.now(), String(data.id || '').slice(0, 40), step]);
    return json_({ ok: true });
  }
  var row = [Date.now()];
  KEYS.forEach(function (k) {
    var v = Number(data[k]);
    row.push(v >= 0 && v < CODES ? v : '');
  });
  var lock = LockService.getScriptLock();
  var locked = lock.tryLock(30000);
  try {
    sheet_().appendRow(row);
  } finally {
    if (locked) lock.releaseLock();
  }
  return json_({ ok: true });
}

// The screen asks for everything since a moment: ?since=<ms>
function doGet(e) {
  var since = Number((e && e.parameter && e.parameter.since) || 0);
  var values = sheet_().getDataRange().getValues();
  var counts = {};
  KEYS.forEach(function (k) { counts[k] = [0, 0, 0, 0, 0, 0]; });
  var total = 0;
  for (var r = 1; r < values.length; r++) {
    if (Number(values[r][0]) < since) continue;
    total++;
    KEYS.forEach(function (k, i) {
      var v = values[r][i + 1];
      if (v !== '' && v >= 0 && v < CODES) counts[k][v]++;
    });
  }
  // taps: every card opened by every phone. reached: phones that got to question 3.
  var seenStep = {}, seenPhone = {}, taps = 0, reached = 0;
  var pv = pings_().getDataRange().getValues();
  for (var q = 1; q < pv.length; q++) {
    if (Number(pv[q][0]) < since) continue;
    var id = pv[q][1], step = Number(pv[q][2]) || 3;
    if (!seenStep[id + ':' + step]) { seenStep[id + ':' + step] = true; taps++; }
    if (step >= 3 && !seenPhone[id]) { seenPhone[id] = true; reached++; }
  }
  return json_({ total: total, reached: reached, taps: taps, counts: counts, now: Date.now() });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
