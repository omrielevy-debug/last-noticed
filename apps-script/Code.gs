// Paste this whole file into the Google Sheet: Extensions > Apps Script.
// Then Deploy > New deployment > Web app, "Execute as: Me", "Who has access: Anyone".
// Copy the Web app URL and send it back, so it can go into shared.js.

var KEYS = ['clock', 'siphon', 'doorbell', 'fridge', 'toothbrush', 'crossing',
            'kettle', 'breaker', 'doormat', 'remote', 'lamp', 'signs'];

function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName('responses');
  if (!sh) {
    sh = ss.insertSheet('responses');
    sh.appendRow(['time'].concat(KEYS));
  }
  return sh;
}

// A phone sends one row of answers: {clock: 0..4, siphon: 0..4, ...}
function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var data = JSON.parse(e.postData.contents);
    var row = [Date.now()];
    KEYS.forEach(function (k) {
      var v = Number(data[k]);
      row.push(v >= 0 && v <= 4 ? v : '');
    });
    sheet_().appendRow(row);
    return json_({ ok: true });
  } finally {
    lock.releaseLock();
  }
}

// The screen asks for the answers since a moment: ?since=<ms>
function doGet(e) {
  var since = Number((e && e.parameter && e.parameter.since) || 0);
  var values = sheet_().getDataRange().getValues();
  var counts = {};
  KEYS.forEach(function (k) { counts[k] = [0, 0, 0, 0, 0]; });
  var total = 0;
  for (var r = 1; r < values.length; r++) {
    if (Number(values[r][0]) < since) continue;
    total++;
    KEYS.forEach(function (k, i) {
      var v = values[r][i + 1];
      if (v !== '' && v >= 0 && v <= 4) counts[k][v]++;
    });
  }
  return json_({ total: total, counts: counts, now: Date.now() });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
