/**
 * Receives the experiment's CSV and writes it straight into ONE folder of YOUR Google Drive.
 * The script runs as you, so no third party ever holds the data.
 *
 * Setup: see ../README.md ("Saving to Google Drive"). In short:
 *   1. script.google.com -> New project -> paste this file.
 *   2. Set FOLDER_ID (the long id at the end of the Drive folder URL). TOKEN can stay "".
 *   3. Deploy -> New deployment -> type "Web app" -> Execute as: Me; Who has access: Anyone.
 *   4. Copy the web-app URL (ends in /exec) into CONFIG.appsScriptUrl / ?drive=... .
 *
 * The page re-sends the whole CSV after every block with the same file name, so the
 * file is overwritten (no duplicates) and a participant who quits keeps their data so far.
 */
const FOLDER_ID = "PUT_YOUR_DRIVE_FOLDER_ID_HERE";
const TOKEN = ""; // optional. Leave "" for the public experiment (a token in the page source is not secret anyway).
// If you set one, the page must send the same value (?token=... or CONFIG.appsScriptToken).
// What protects the folder instead: the script writes only into FOLDER_ID, only files named
// <id>_YYYYMMDD-HHMMSS.csv (see NAME_RE), at most MAX_BYTES each.
const NAME_RE = /^[A-Za-z0-9_-]{1,100}_\d{8}-\d{6}\.csv$/;
const MAX_BYTES = 5 * 1024 * 1024;              // refuse anything larger

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const p = JSON.parse(e.postData.contents);
    if (TOKEN && p.token !== TOKEN) throw new Error("bad token");
    let name = String(p.filename || "").replace(/[^A-Za-z0-9_.-]/g, "_").slice(0, 120);
    if (!name) throw new Error("no filename");
    if (!NAME_RE.test(name)) throw new Error("bad filename");
    const data = String(p.data || "");
    if (data.length > MAX_BYTES) throw new Error("file too large");

    const folder = DriveApp.getFolderById(FOLDER_ID);
    const existing = folder.getFilesByName(name);
    if (existing.hasNext()) existing.next().setContent(data);
    else folder.createFile(name, data, MimeType.CSV);
    return json_({ ok: true, filename: name, chars: data.length });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (e) { /* not held */ }
  }
}

function doGet() {
  return json_({ ok: true, service: "bistable-flip data saver" });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
