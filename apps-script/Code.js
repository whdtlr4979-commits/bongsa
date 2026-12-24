/**
 * 봉사활동 모아보기 · 함께 쓰기 기록 창구
 *
 * 쓰는 법
 * 1. 구글 드라이브에서 [새로 만들기 → 더보기 → Google Apps Script]로 새 프로젝트를 만들고,
 *    이 파일 내용을 Code.gs에 통째로 붙여 넣은 뒤 저장합니다.
 * 2. 위쪽 함수 목록에서 「설치」를 골라 [실행]을 누르고 권한을 허락합니다.
 *    드라이브에 「봉사활동 모아보기 기록」 시트와 「봉사활동 원본」 폴더가 생깁니다.
 * 3. [배포 → 새 배포 → 웹 앱]에서 "실행 계정: 나", "액세스 권한: 모든 사용자"로 배포합니다.
 * 4. 나온 웹 앱 주소(…/exec)를 봉사활동 모아보기 설정 → 함께 쓰기에 붙여 넣고 접속 코드를 정합니다.
 *
 * 접속 코드는 원문을 저장하지 않고, 소금(salt)을 친 SHA-256 값만 스크립트 속성에 둡니다.
 * 기록은 설치한 선생님 구글 드라이브에 저장되며 접속 코드를 아는 사람만 볼 수 있습니다.
 */

var SHEET_NAME = '봉사활동 모아보기 기록';
var FOLDER_NAME = '봉사활동 원본';
var TAB_YEARS = '학년도';
var TAB_ROSTER = '명렬표';
var TAB_CERTS = '확인서';
var HEADERS = {
  학년도: ['학년도', '명렬표파일', '명렬표시각', '마지막변경', '마지막백업'],
  명렬표: ['학년도', '학번', '이름'],
  확인서: ['id', '학년도', '판', '고친시각', '상태', '내용JSON'], // 내용JSON이 길면 오른쪽 칸들에 이어 쓴다
};
var FAIL_WINDOW_MS = 10 * 60 * 1000;
var FAIL_LIMIT = 30;
var WRONG_DELAY_MS = 2000;
var MIN_CODE = 5;
var CELL_LIMIT = 45000; // 시트 칸 하나는 5만 자까지. 긴 확인서 JSON은 이만큼씩 잘라 여러 칸에 쓴다
var MAX_PARTS = 40;     // 확인서 하나에 쓸 수 있는 칸 수(약 180만 자)

function 설치() {
  var props = PropertiesService.getScriptProperties();
  var ss = null;
  var sheetId = props.getProperty('SHEET_ID');
  if (sheetId) { try { ss = SpreadsheetApp.openById(sheetId); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create(SHEET_NAME);
    ss.getSheets()[0].setName(TAB_YEARS);
    props.setProperty('SHEET_ID', ss.getId());
  }
  [TAB_YEARS, TAB_ROSTER, TAB_CERTS].forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sh.getLastRow() === 0) sh.appendRow(HEADERS[name]);
  });
  var folderId = props.getProperty('FOLDER_ID');
  var folder = null;
  if (folderId) { try { folder = DriveApp.getFolderById(folderId); } catch (e) { folder = null; } }
  if (!folder) props.setProperty('FOLDER_ID', DriveApp.createFolder(FOLDER_NAME).getId());
}

function doGet() {
  return ContentService.createTextOutput('봉사활동 모아보기 함께 쓰기 기록 창구입니다. 이 주소를 앱의 설정 → 함께 쓰기에 붙여 넣어 주세요.');
}

function doPost(e) {
  var res;
  try {
    var req = JSON.parse(e && e.postData ? e.postData.contents : '');
    res = handle(req);
  } catch (err) {
    res = fail('bad', '요청을 읽지 못했습니다.');
  }
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}

function ok(data) { return { ok: true, data: data === undefined ? null : data }; }
function fail(error, message) { return { ok: false, error: error, message: message }; }

var ACTIONS = {
  check: function () { return null; },
  listYears: function () { return listYears(); },
  saveYear: function (y) { return withLock(function () { saveYear(y); }); },
  listCerts: function (year) { return listCerts(Number(year)); },
  getCert: function (id) { var f = findCert(String(id)); return f ? f.cert : null; },
  saveCert: function (c) { return withLock(function () { return saveCert(c); }); },
  deleteCert: function (a) { return withLock(function () { deleteCert(String(a.id), Number(a.version || 0)); }); },
  savePage: function (a) { return withLock(function () { return savePage(a); }); },
  getPage: function (id) { return getPage(String(id)); },
  clearYear: function (year) { return withLock(function () { clearYear(Number(year)); }); },
};

/** {code, action, args} → {ok:true, data} | {ok:false, error, message} */
function handle(req) {
  try {
    if (!req || typeof req.action !== 'string') return fail('bad', '요청을 읽지 못했습니다.');
    if (req.action === 'setCode') return setCode(req.args || {});
    if (!Object.prototype.hasOwnProperty.call(ACTIONS, req.action)) return fail('bad', '모르는 요청입니다.');
    var denied = verifyCode(req.code);
    if (denied) return denied;
    if (!PropertiesService.getScriptProperties().getProperty('SHEET_ID')) return fail('setup', '편집기에서 「설치」를 먼저 실행해 주세요.');
    return ok(ACTIONS[req.action](req.args));
  } catch (err) {
    if (err && err.reply) return err.reply;
    return fail('bad', '기록 창구에서 오류가 났습니다: ' + (err && err.message ? err.message : String(err)));
  }
}

// ── 접속 코드 ─────────────────────────────────────────────

function digest(text) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8));
}

function recentFails(cache, now) {
  var raw = cache.get('fails');
  var list = raw ? JSON.parse(raw) : [];
  return list.filter(function (t) { return now - t < FAIL_WINDOW_MS; });
}

function isLocked() {
  var cache = CacheService.getScriptCache();
  var now = Date.now();
  if (Number(cache.get('lockUntil') || 0) > now) return true;
  if (recentFails(cache, now).length >= FAIL_LIMIT) {
    cache.put('lockUntil', String(now + FAIL_WINDOW_MS), FAIL_WINDOW_MS / 1000);
    return true;
  }
  return false;
}

function recordFail() {
  var cache = CacheService.getScriptCache();
  var now = Date.now();
  var list = recentFails(cache, now);
  list.push(now);
  cache.put('fails', JSON.stringify(list), FAIL_WINDOW_MS / 1000);
}

/** 맞으면 null, 아니면 실패 응답. 틀린 코드는 2초 늦게 답한다. */
function verifyCode(code) {
  var props = PropertiesService.getScriptProperties();
  var hash = props.getProperty('CODE_HASH');
  if (!hash) return fail('setup', '접속 코드가 아직 없습니다. 설정 → 함께 쓰기에서 공유 링크를 만들어 주세요.');
  if (isLocked()) return fail('locked', '잠시 뒤 다시 시도해 주세요.');
  if (typeof code !== 'string' || digest(props.getProperty('CODE_SALT') + code) !== hash) {
    recordFail();
    Utilities.sleep(WRONG_DELAY_MS);
    return fail('code', '접속 코드가 맞지 않습니다.');
  }
  return null;
}

function setCode(a) {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('CODE_HASH')) {
    var denied = verifyCode(a.old);
    if (denied) return denied;
  }
  if (typeof a['new'] !== 'string' || a['new'].length < MIN_CODE) return fail('bad', '접속 코드는 5자 이상이어야 합니다.');
  var salt = Utilities.getUuid();
  props.setProperty('CODE_SALT', salt);
  props.setProperty('CODE_HASH', digest(salt + a['new']));
  return ok(null);
}

// ── 시트 ─────────────────────────────────────────────────

function withLock(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function sheet(name) {
  return SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID')).getSheetByName(name);
}

/** 읽은 값을 글자로. 시트가 작은따옴표를 값에 남기는 경우에도 떼어 낸다. */
function str(v) {
  if (v === null || v === undefined) return '';
  var s = String(v);
  return s.charAt(0) === "'" ? s.slice(1) : s;
}
/** 시트가 숫자·날짜·수식으로 바꾸지 않도록 글자 칸은 작은따옴표를 붙여 쓴다. */
function text(v) { var s = str(v); return s === '' ? '' : "'" + s; }
function orNull(v) { var s = str(v); return s === '' ? null : s; }

/** 머리 행을 뺀 값들 */
function body(sh) { return sh.getDataRange().getValues().slice(1); }

/** 머리 행만 남기고 rows로 다시 쓴다. */
function rewrite(sh, rows, width) {
  var last = sh.getLastRow();
  if (last > 1) sh.deleteRows(2, last - 1);
  if (rows.length === 0) return;
  var need = 1 + rows.length;
  if (sh.getMaxRows() < need) sh.insertRowsAfter(sh.getMaxRows(), need - sh.getMaxRows());
  sh.getRange(2, 1, rows.length, width).setValues(rows);
}

function listYears() {
  var students = {};
  body(sheet(TAB_ROSTER)).forEach(function (r) {
    var y = Number(r[0]);
    (students[y] = students[y] || []).push({ id: str(r[1]), name: str(r[2]) });
  });
  return body(sheet(TAB_YEARS)).map(function (r) {
    var y = Number(r[0]);
    var file = str(r[1]);
    return {
      year: y,
      roster: file === '' ? null : { students: students[y] || [], sourceFile: file, importedAt: str(r[2]) },
      lastChangeAt: orNull(r[3]),
      lastBackupAt: orNull(r[4]),
    };
  });
}

function yearRow(y) {
  return [y.year, text(y.roster ? y.roster.sourceFile : ''), text(y.roster ? y.roster.importedAt : ''), text(y.lastChangeAt), text(y.lastBackupAt)];
}

function saveYear(y) {
  if (!y || typeof y.year !== 'number') throw { reply: fail('bad', '학년도가 없습니다.') };
  var years = sheet(TAB_YEARS);
  var rows = body(years);
  var at = -1;
  for (var i = 0; i < rows.length; i++) if (Number(rows[i][0]) === y.year) at = i;
  if (at >= 0) years.getRange(at + 2, 1, 1, 5).setValues([yearRow(y)]);
  else years.appendRow(yearRow(y));

  var roster = sheet(TAB_ROSTER);
  var keep = body(roster).filter(function (r) { return Number(r[0]) !== y.year; })
    .map(function (r) { return [Number(r[0]), text(r[1]), text(r[2])]; });
  var mine = (y.roster ? y.roster.students : []).map(function (s) { return [y.year, text(s.id), text(s.name)]; });
  rewrite(roster, keep.concat(mine), 3);
}

function touchYear(year) {
  var years = sheet(TAB_YEARS);
  var rows = body(years);
  for (var i = 0; i < rows.length; i++) {
    if (Number(rows[i][0]) !== year) continue;
    var r = rows[i];
    years.getRange(i + 2, 1, 1, 5).setValues([[year, text(r[1]), text(r[2]), text(new Date(Date.now()).toISOString()), text(r[4])]]);
  }
}

/**
 * JSON을 칸 크기로 자른다. 한 글자를 이루는 두 조각(서로게이트 쌍)은 가르지 않고,
 * 다음 조각이 작은따옴표로 시작하지 않게 자른다(읽을 때 글자 칸 표시로 여겨 떼어 내므로).
 */
function splitJson(json) {
  var parts = [];
  for (var at = 0; at < json.length;) {
    var end = Math.min(at + CELL_LIMIT, json.length);
    if (end < json.length) {
      var min = Math.max(at + 1, end - 1000);
      while (end > min && (json.charAt(end) === "'" || isHighSurrogate(json.charCodeAt(end - 1)))) end--;
    }
    parts.push(json.slice(at, end));
    at = end;
  }
  return parts;
}
function isHighSurrogate(code) { return code >= 0xD800 && code <= 0xDBFF; }

/** 확인서 행의 내용JSON(6번째 칸부터 이어진 칸들)을 하나로 */
function certJson(r) {
  var out = '';
  for (var i = 5; i < r.length; i++) out += str(r[i]);
  return out;
}

function rowToCert(r) {
  var c = JSON.parse(certJson(r));
  c.version = Number(r[2]);
  return c;
}

function findCert(id) {
  var rows = body(sheet(TAB_CERTS));
  for (var i = 0; i < rows.length; i++) if (str(rows[i][0]) === id) return { index: i, row: rows[i], cert: rowToCert(rows[i]) };
  return null;
}

function listCerts(year) {
  return body(sheet(TAB_CERTS)).filter(function (r) { return Number(r[1]) === year; }).map(rowToCert);
}

function conflict() { return { reply: fail('conflict', '다른 선생님이 먼저 이 확인서를 고쳤습니다.') }; }

function saveCert(c) {
  if (!c || typeof c.id !== 'string' || typeof c.year !== 'number') throw { reply: fail('bad', '확인서 내용이 올바르지 않습니다.') };
  var found = findCert(c.id);
  var stored = found ? Number(found.row[2]) : 0;
  if (Number(c.version || 0) !== stored) throw conflict();
  var saved = JSON.parse(JSON.stringify(c));
  saved.version = stored + 1;
  var parts = splitJson(JSON.stringify(saved));
  if (parts.length > MAX_PARTS) throw { reply: fail('bad', '확인서 내용이 너무 깁니다.') };
  var row = [text(c.id), c.year, saved.version, text(new Date(Date.now()).toISOString()), text(c.status)].concat(parts.map(text));
  var certs = sheet(TAB_CERTS);
  if (found) {
    // 전보다 짧아졌으면 남던 오른쪽 칸을 비운다
    while (row.length < found.row.length) row.push('');
    if (certs.getMaxColumns() < row.length) certs.insertColumnsAfter(certs.getMaxColumns(), row.length - certs.getMaxColumns());
    certs.getRange(found.index + 2, 1, 1, row.length).setValues([row]);
  } else certs.appendRow(row);
  touchYear(c.year);
  return saved;
}

function trashPages(ids) {
  var folder = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('FOLDER_ID'));
  (ids || []).forEach(function (id) {
    var it = folder.getFilesByName(String(id) + '.jpg');
    while (it.hasNext()) it.next().setTrashed(true);
  });
}

function deleteCert(id, version) {
  var found = findCert(id);
  if (!found || Number(found.row[2]) !== version) throw conflict();
  sheet(TAB_CERTS).deleteRow(found.index + 2);
  trashPages(found.cert.pageIds);
  touchYear(found.cert.year);
}

function savePage(a) {
  if (!a || typeof a.id !== 'string' || typeof a.base64 !== 'string') throw { reply: fail('bad', '원본 이미지가 올바르지 않습니다.') };
  trashPages([a.id]);
  var blob = Utilities.newBlob(Utilities.base64Decode(a.base64), 'image/jpeg', a.id + '.jpg');
  var folder = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('FOLDER_ID'));
  folder.createFile(blob).setDescription(JSON.stringify({ width: Number(a.width), height: Number(a.height) }));
  return a.id;
}

function getPage(id) {
  var folder = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('FOLDER_ID'));
  var it = folder.getFilesByName(id + '.jpg');
  while (it.hasNext()) {
    var f = it.next();
    if (f.isTrashed()) continue;
    var size = JSON.parse(f.getDescription() || '{}');
    return { width: Number(size.width), height: Number(size.height), base64: Utilities.base64Encode(f.getBlob().getBytes()) };
  }
  throw { reply: fail('bad', '원본 이미지를 찾을 수 없습니다.') };
}

function clearYear(year) {
  var certs = sheet(TAB_CERTS);
  var rows = body(certs);
  var gone = rows.filter(function (r) { return Number(r[1]) === year; });
  gone.forEach(function (r) { trashPages(rowToCert(r).pageIds); });
  var keep = rows.filter(function (r) { return Number(r[1]) !== year; })
    .map(function (r) { return [text(r[0]), Number(r[1]), Number(r[2]), text(r[3]), text(r[4])].concat(r.slice(5).map(text)); });
  // 긴 확인서는 칸 수가 달라서, 가장 긴 행에 맞춰 빈칸을 채운다
  var width = keep.reduce(function (w, r) { return Math.max(w, r.length); }, 6);
  keep.forEach(function (r) { while (r.length < width) r.push(''); });
  rewrite(certs, keep, width);
}
