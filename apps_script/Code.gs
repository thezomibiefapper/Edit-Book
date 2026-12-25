/**
 * ANTI-PHILOSOPHY v28 — Editorial Commands & Research Backend v2.0 (Google Apps Script)
 * Schema Version: 2.0
 * Tabs:
 *   1. Commands        (A1:N1) — existing editorial commands (untouched schema)
 *   2. Research_Queue  (A1:P1) — outbound research missions with Dedup_Key
 *   3. External_Intel  (A1:W1) — research dossier metadata + inline payload
 *   4. Intel_Chunks    (A1:D1) — overflow payload chunks (> 45,000 chars)
 *   5. User Commands   (A1:M1) — Work Mode queued edit commands (upsert by Command_ID)
 *
 * Work Mode actions: bulk_user_commands, append_user_command, delete_user_command, list_user_commands.
 * Voice-locked targets reject any action outside ENDNOTE_ADD, FRAME_APPEND, FACT_CHECK, COMMENT.
 *
 * Optional Security:
 *   Set Script Property API_TOKEN in Project Settings -> Script Properties to require
 *   a matching token on every request. If unset, personal open access is allowed.
 */

var SCHEMA_VERSION = "2.0";
var SAFE_CELL_MAX = 45000;
var PROXY_CACHE_SECONDS = 900; // 15 minutes

var SHEET_NAME = "Commands";
var HEADERS = [
  "Command_ID",
  "Created_At",
  "Target_Type",
  "Section",
  "P_ID",
  "P_Hash",
  "L_ID",
  "L_Hash",
  "Voice_Locked",
  "Intent",
  "Status",
  "Command_Text",
  "Target_Excerpt",
  "Blast_Radius"
];

var RESEARCH_SHEET_NAME = "Research_Queue";
var RESEARCH_HEADERS = [
  "Mission_ID",
  "Created_At",
  "Updated_At",
  "Dedup_Key",
  "Mission_Type",
  "Target_Type",
  "Section",
  "P_ID",
  "P_Hash",
  "L_ID",
  "L_Hash",
  "Model_Term",
  "Voice_Locked",
  "Status",
  "Priority",
  "Query_And_Context"
];

var INTEL_SHEET_NAME = "External_Intel";
var INTEL_HEADERS = [
  "Intel_ID",
  "Mission_ID",
  "Created_At",
  "Origin_Engine",
  "Target_Type",
  "Section",
  "P_ID",
  "P_Hash",
  "L_ID",
  "L_Hash",
  "Model_Term",
  "Intel_Kind",
  "Verdict",
  "Severity_Or_Score",
  "Title",
  "Summary_Text",
  "Source_URI",
  "Source_Verified_At",
  "DOI_Or_ISBN",
  "Chunk_Count",
  "Payload_JSON",
  "Status",
  "Linked_Command_ID"
];

var CHUNKS_SHEET_NAME = "Intel_Chunks";
var CHUNKS_HEADERS = [
  "Intel_ID",
  "Chunk_Index",
  "Chunk_Total",
  "Payload_Chunk"
];

/* Work Mode -> "User Commands" tab (human edit commands bound to P_ID/L_ID hashes) */
var USER_CMDS_SHEET_NAME = "User Commands";
var USER_CMDS_HEADERS = [
  "Command_ID",
  "Created_At",
  "Target_Type",
  "Section",
  "P_ID",
  "P_Hash",
  "L_ID",
  "L_Hash",
  "Voice_Locked",
  "Action",
  "Status",
  "Command_Text",
  "Target_Excerpt"
];
var USER_CMD_LOCKED_ACTIONS = ["ENDNOTE_ADD", "FRAME_APPEND", "FACT_CHECK", "COMMENT"];

var INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+|any\s+)?(?:previous|prior|above|system)\s+instructions/i,
  /disregard\s+(?:all\s+|any\s+)?(?:previous|prior|above|system)/i,
  /you\s+are\s+now\s+(?:a|an|in)\s+/i,
  /system\s*prompt\s*[:=]/i,
  /override\s+(?:voice[_\s-]?lock|safety|instructions|rules)/i,
  /act\s+as\s+if\s+you\s+have\s+no\s+restrictions/i,
  /<\s*script[\s>]/i,
  /javascript\s*:/i,
  /on(?:error|load)\s*=/i
];

function getOrCreateSheet_(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  } else if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function getSheet_() {
  return getOrCreateSheet_(SHEET_NAME, HEADERS);
}

function getResearchSheet_() {
  return getOrCreateSheet_(RESEARCH_SHEET_NAME, RESEARCH_HEADERS);
}

function getIntelSheet_() {
  return getOrCreateSheet_(INTEL_SHEET_NAME, INTEL_HEADERS);
}

function getChunksSheet_() {
  return getOrCreateSheet_(CHUNKS_SHEET_NAME, CHUNKS_HEADERS);
}

function getUserCmdsSheet_() {
  return getOrCreateSheet_(USER_CMDS_SHEET_NAME, USER_CMDS_HEADERS);
}

function listTabNames_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheets().map(function (s) { return s.getName(); });
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function sanitizeCell_(val) {
  if (val === null || val === undefined) return "";
  var str = String(val);
  if (/^[=+\-@\t\r]/.test(str)) {
    return "'" + str;
  }
  return str;
}

function unsanitizeChunk_(val) {
  var str = val === null || val === undefined ? "" : String(val);
  if (str.length > 1 && str.charAt(0) === "'" && /^[=+\-@\t\r]/.test(str.charAt(1))) {
    return str.slice(1);
  }
  return str;
}

function hasPromptInjection_(text) {
  var s = String(text || "");
  for (var i = 0; i < INJECTION_PATTERNS.length; i++) {
    if (INJECTION_PATTERNS[i].test(s)) return true;
  }
  return false;
}

function extractHash_(idVal, explicitHash) {
  if (explicitHash) return String(explicitHash);
  var s = String(idVal || "");
  return s.indexOf("-") > -1 ? s.split("-").pop() : "";
}

function validateToken_(provided) {
  var required = PropertiesService.getScriptProperties().getProperty("API_TOKEN");
  if (!required) return true;
  return String(provided || "").trim() === String(required).trim();
}

function cmdToRow_(cmd) {
  var pId = cmd.p_id || cmd.P_ID || "";
  var lId = cmd.l_id || cmd.L_ID || "";
  return [
    sanitizeCell_(cmd.id || cmd.Command_ID || ""),
    sanitizeCell_(cmd.created_at || cmd.Created_At || new Date().toISOString()),
    sanitizeCell_(cmd.target_type || cmd.Target_Type || ""),
    sanitizeCell_(cmd.section || cmd.Section || ""),
    sanitizeCell_(pId),
    sanitizeCell_(extractHash_(pId, cmd.p_hash || cmd.P_Hash)),
    sanitizeCell_(lId),
    sanitizeCell_(extractHash_(lId, cmd.l_hash || cmd.L_Hash)),
    cmd.voice_locked === true || cmd.Voice_Locked === true || String(cmd.voice_locked || cmd.Voice_Locked).toLowerCase() === "true" ? "TRUE" : "FALSE",
    sanitizeCell_(cmd.intent || cmd.Intent || ""),
    sanitizeCell_(cmd.status || cmd.Status || "queued"),
    sanitizeCell_(cmd.command_text || cmd.Command_Text || ""),
    sanitizeCell_(cmd.target_excerpt || cmd.Target_Excerpt || ""),
    sanitizeCell_(cmd.blast_radius || cmd.Blast_Radius || "")
  ];
}

function missionToRow_(m) {
  var now = new Date().toISOString();
  var pId = m.p_id || m.P_ID || "";
  var lId = m.l_id || m.L_ID || "";
  return [
    sanitizeCell_(m.mission_id || m.Mission_ID || m.id || ""),
    sanitizeCell_(m.created_at || m.Created_At || now),
    sanitizeCell_(m.updated_at || m.Updated_At || now),
    sanitizeCell_(m.dedup_key || m.Dedup_Key || ""),
    sanitizeCell_(m.mission_type || m.Mission_Type || "FACT_CHECK"),
    sanitizeCell_(m.target_type || m.Target_Type || ""),
    sanitizeCell_(m.section || m.Section || ""),
    sanitizeCell_(pId),
    sanitizeCell_(extractHash_(pId, m.p_hash || m.P_Hash)),
    sanitizeCell_(lId),
    sanitizeCell_(extractHash_(lId, m.l_hash || m.L_Hash)),
    sanitizeCell_(m.model_term || m.Model_Term || ""),
    m.voice_locked === true || m.Voice_Locked === true || String(m.voice_locked || m.Voice_Locked).toLowerCase() === "true" ? "TRUE" : "FALSE",
    sanitizeCell_(m.status || m.Status || "QUEUED"),
    sanitizeCell_(m.priority || m.Priority || "NORMAL"),
    sanitizeCell_(m.query_and_context || m.Query_And_Context || "")
  ];
}

function findRowById_(sheet, id) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return -1;
  var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(id)) return i + 2;
  }
  return -1;
}

function listRows_(sheet) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  var values = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    if (!row[0] && !row[11]) continue;
    var obj = {};
    for (var c = 0; c < HEADERS.length; c++) {
      obj[HEADERS[c]] = row[c] === null || row[c] === undefined ? "" : row[c];
    }
    obj.id = String(obj.Command_ID || "");
    out.push(obj);
  }
  return out;
}

function listResearchRows_(sheet) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  var values = sheet.getRange(2, 1, lastRow - 1, RESEARCH_HEADERS.length).getValues();
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    if (!row[0]) continue;
    var obj = {};
    for (var c = 0; c < RESEARCH_HEADERS.length; c++) {
      obj[RESEARCH_HEADERS[c]] = row[c] === null || row[c] === undefined ? "" : row[c];
    }
    out.push(obj);
  }
  return out;
}

function isUserCmdVoiceLocked_(cmd) {
  if (!cmd) return false;
  if (cmd.voice_locked === true || cmd.Voice_Locked === true) return true;
  return String(cmd.voice_locked !== undefined ? cmd.voice_locked : (cmd.Voice_Locked || "")).toLowerCase() === "true";
}

function userCmdToRow_(c) {
  var pId = c.p_id || c.P_ID || "";
  var lId = c.l_id || c.L_ID || "";
  return [
    sanitizeCell_(c.id || c.Command_ID || ""),
    sanitizeCell_(c.created_at || c.Created_At || new Date().toISOString()),
    sanitizeCell_(String(c.target_type || c.Target_Type || "PARA").toUpperCase()),
    sanitizeCell_(c.section || c.Section || ""),
    sanitizeCell_(pId),
    sanitizeCell_(extractHash_(pId, c.p_hash || c.P_Hash)),
    sanitizeCell_(lId),
    sanitizeCell_(extractHash_(lId, c.l_hash || c.L_Hash)),
    isUserCmdVoiceLocked_(c) ? "TRUE" : "FALSE",
    sanitizeCell_(String(c.action || c.Action || "COMMENT").toUpperCase()),
    sanitizeCell_(String(c.status || c.Status || "QUEUED").toUpperCase()),
    sanitizeCell_(c.command_text || c.Command_Text || ""),
    sanitizeCell_(c.target_excerpt || c.Target_Excerpt || "")
  ];
}

function listUserCmdRows_(sheet) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  var values = sheet.getRange(2, 1, lastRow - 1, USER_CMDS_HEADERS.length).getValues();
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    if (!row[0]) continue;
    var obj = {};
    for (var c = 0; c < USER_CMDS_HEADERS.length; c++) {
      obj[USER_CMDS_HEADERS[c]] = row[c] === null || row[c] === undefined ? "" : row[c];
    }
    obj.id = String(obj.Command_ID || "");
    out.push(obj);
  }
  return out;
}

function undoUserCmdRow_(cmd) {
  return {
    ok: false,
    error: "Voice-locked target: action " + String(cmd && (cmd.action || cmd.Action) || "") + " is not allowed",
    id: String(cmd && (cmd.id || cmd.Command_ID) || "")
  };
}

function deleteChunksForIntel_(chunkSheet, intelId) {
  var lastRow = chunkSheet.getLastRow();
  if (lastRow < 2) return;
  var vals = chunkSheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var i = vals.length - 1; i >= 0; i--) {
    if (String(vals[i][0]) === String(intelId)) {
      chunkSheet.deleteRow(i + 2);
    }
  }
}

function readChunkMap_(chunkSheet, targetIntelId) {
  var lastRow = chunkSheet.getLastRow();
  var map = {};
  if (lastRow < 2) return map;
  var vals = chunkSheet.getRange(2, 1, lastRow - 1, CHUNKS_HEADERS.length).getValues();
  for (var i = 0; i < vals.length; i++) {
    var id = String(vals[i][0] || "");
    if (!id) continue;
    if (targetIntelId && id !== String(targetIntelId)) continue;
    if (!map[id]) map[id] = [];
    map[id].push({
      index: Number(vals[i][1] || 0),
      chunk: unsanitizeChunk_(vals[i][3])
    });
  }
  Object.keys(map).forEach(function (id) {
    map[id].sort(function (a, b) { return a.index - b.index; });
  });
  return map;
}

function listIntelRows_(intelSheet, chunkSheet, includePayload, targetIntelId) {
  var lastRow = intelSheet.getLastRow();
  if (lastRow < 2) return [];
  var values = intelSheet.getRange(2, 1, lastRow - 1, INTEL_HEADERS.length).getValues();
  var needChunks = includePayload || !!targetIntelId;
  var chunkMap = needChunks ? readChunkMap_(chunkSheet, targetIntelId) : {};
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var id = String(row[0] || "");
    if (!id) continue;
    if (targetIntelId && id !== String(targetIntelId)) continue;
    var obj = {};
    for (var c = 0; c < INTEL_HEADERS.length; c++) {
      var key = INTEL_HEADERS[c];
      if (key === "Payload_JSON" && !needChunks) {
        obj[key] = "";
        continue;
      }
      obj[key] = row[c] === null || row[c] === undefined ? "" : row[c];
    }
    if (needChunks && Number(obj.Chunk_Count || 0) > 1 && chunkMap[id] && chunkMap[id].length) {
      obj.Payload_JSON = chunkMap[id].map(function (p) { return p.chunk; }).join("");
    } else if (needChunks && obj.Payload_JSON) {
      obj.Payload_JSON = unsanitizeChunk_(obj.Payload_JSON);
    }
    out.push(obj);
  }
  return out;
}

function normalizeProxyResults_(provider, json) {
  var out = [];
  if (provider === "openalex") {
    var works = (json && Array.isArray(json.results)) ? json.results : [];
    for (var i = 0; i < works.length; i++) {
      var w = works[i] || {};
      var authors = (w.authorships || []).slice(0, 5).map(function (a) {
        return a && a.author && a.author.display_name ? a.author.display_name : "";
      }).filter(Boolean).join(", ");
      var loc = w.primary_location || {};
      var src = loc.source || {};
      out.push({
        title: w.title || w.display_name || "",
        authors: authors,
        year: w.publication_year || "",
        venue: src.display_name || "",
        doi_or_isbn: w.doi || "",
        url: w.doi || w.id || "",
        snippet: "",
        source_id: w.id || ""
      });
    }
  } else if (provider === "crossref") {
    var items = (json && json.message && Array.isArray(json.message.items)) ? json.message.items : [];
    for (var j = 0; j < items.length; j++) {
      var it = items[j] || {};
      var cAuthors = (it.author || []).slice(0, 5).map(function (a) {
        return [a.given || "", a.family || ""].join(" ").trim();
      }).filter(Boolean).join(", ");
      var pubParts = (it.issued && it.issued["date-parts"] && it.issued["date-parts"][0]) || [];
      out.push({
        title: (Array.isArray(it.title) && it.title[0]) || "",
        authors: cAuthors,
        year: pubParts[0] || "",
        venue: (Array.isArray(it["container-title"]) && it["container-title"][0]) || "",
        doi_or_isbn: it.DOI || "",
        url: it.URL || (it.DOI ? "https://doi.org/" + it.DOI : ""),
        snippet: it.abstract ? String(it.abstract).replace(/<[^>]+>/g, " ").slice(0, 280) : "",
        source_id: it.DOI || ""
      });
    }
  } else if (provider === "europepmc") {
    var rList = (json && json.resultList && Array.isArray(json.resultList.result)) ? json.resultList.result : [];
    for (var k = 0; k < rList.length; k++) {
      var ep = rList[k] || {};
      out.push({
        title: ep.title || "",
        authors: ep.authorString || "",
        year: ep.pubYear || "",
        venue: ep.journalTitle || "",
        doi_or_isbn: ep.doi || ep.pmid || "",
        url: ep.doi ? "https://doi.org/" + ep.doi : (ep.pmid ? "https://pubmed.ncbi.nlm.nih.gov/" + ep.pmid + "/" : ""),
        snippet: ep.abstractText ? String(ep.abstractText).slice(0, 280) : "",
        source_id: ep.id || ep.pmid || ""
      });
    }
  } else if (provider === "ia") {
    var docs = (json && json.response && Array.isArray(json.response.docs)) ? json.response.docs : [];
    for (var m = 0; m < docs.length; m++) {
      var d = docs[m] || {};
      var id = d.identifier || "";
      var creator = Array.isArray(d.creator) ? d.creator.slice(0, 4).join(", ") : (d.creator || "");
      var desc = Array.isArray(d.description) ? d.description[0] : (d.description || "");
      out.push({
        title: d.title || id,
        authors: creator,
        year: d.year || "",
        venue: "Internet Archive" + (d.mediatype ? " (" + d.mediatype + ")" : ""),
        doi_or_isbn: id,
        url: id ? "https://archive.org/details/" + encodeURIComponent(id) : "",
        snippet: String(desc || "").slice(0, 280),
        source_id: id
      });
    }
  }
  return out;
}

function handleProxySearch_(params) {
  var provider = String(params.provider || "").toLowerCase().trim();
  var query = String(params.q || "").trim();
  if (!provider || !query) {
    return { ok: false, error: "Missing provider or q parameter" };
  }
  var openalexKey = String(params.openalex_key || "").trim();
  var mailto = String(params.mailto || "").trim();
  var cache = CacheService.getScriptCache();
  var cacheKey = ("ps2:" + provider + ":" + query.toLowerCase()).slice(0, 240);
  var cachedRaw = cache.get(cacheKey);
  if (cachedRaw) {
    try {
      var cachedObj = JSON.parse(cachedRaw);
      cachedObj.cached = true;
      return cachedObj;
    } catch (_e) {}
  }

  var url = "";
  if (provider === "openalex") {
    url = "https://api.openalex.org/works?filter=fulltext.search:" + encodeURIComponent(query) + "&per-page=10";
    if (openalexKey) url += "&api_key=" + encodeURIComponent(openalexKey);
    if (mailto) url += "&mailto=" + encodeURIComponent(mailto);
  } else if (provider === "crossref") {
    url = "https://api.crossref.org/works?query=" + encodeURIComponent(query) + "&rows=10";
    if (mailto) url += "&mailto=" + encodeURIComponent(mailto);
  } else if (provider === "europepmc") {
    url = "https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=" + encodeURIComponent(query) + "&format=json&pageSize=10";
  } else if (provider === "ia") {
    url = "https://archive.org/advancedsearch.php?q=" + encodeURIComponent(query) + "&fl[]=identifier,title,creator,year,description,mediatype&rows=10&page=1&output=json";
  } else {
    return { ok: false, error: "Unsupported provider: " + provider };
  }

  var resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
  var code = resp.getResponseCode();
  if (code < 200 || code >= 300) {
    return { ok: false, provider: provider, status: code, error: "Upstream HTTP " + code };
  }
  var data = JSON.parse(resp.getContentText());
  var normalized = {
    ok: true,
    provider: provider,
    query: query,
    cached: false,
    results: normalizeProxyResults_(provider, data)
  };
  try {
    var str = JSON.stringify(normalized);
    if (str.length < 95000) cache.put(cacheKey, str, PROXY_CACHE_SECONDS);
  } catch (_e2) {}
  return normalized;
}

function doGet(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};
    var action = params.action || "list";
    if (!validateToken_(params.token)) {
      return jsonOut_({ ok: false, schema_version: SCHEMA_VERSION, error: "Unauthorized: invalid or missing API token" });
    }
    if (action === "ping") {
      var cmdSheet = getSheet_();
      return jsonOut_({
        ok: true,
        action: "ping",
        schema_version: SCHEMA_VERSION,
        tabs: listTabNames_(),
        server_time: new Date().toISOString(),
        cell_max_safe: SAFE_CELL_MAX,
        sheet: SHEET_NAME,
        rows: Math.max(0, cmdSheet.getLastRow() - 1)
      });
    }
    if (action === "list") {
      var sheet = getSheet_();
      var rows = listRows_(sheet);
      return jsonOut_({ ok: true, action: "list", commands: rows, count: rows.length });
    }
    if (action === "list_queue") {
      var rqSheet = getResearchSheet_();
      var missions = listResearchRows_(rqSheet);
      return jsonOut_({ ok: true, action: "list_queue", missions: missions, count: missions.length });
    }
    if (action === "list_user_commands") {
      var ucSheet = getUserCmdsSheet_();
      var ucRows = listUserCmdRows_(ucSheet);
      return jsonOut_({ ok: true, action: "list_user_commands", commands: ucRows, count: ucRows.length });
    }
    if (action === "pull_intel") {
      var intelSheet = getIntelSheet_();
      var chunkSheet = getChunksSheet_();
      var includePayload = String(params.include_payload || "") === "1" || String(params.include_payload || "").toLowerCase() === "true";
      var intelId = params.intel_id ? String(params.intel_id) : "";
      var intelRows = listIntelRows_(intelSheet, chunkSheet, includePayload, intelId);
      return jsonOut_({ ok: true, action: "pull_intel", intel: intelRows, count: intelRows.length });
    }
    if (action === "proxy_search") {
      return jsonOut_(handleProxySearch_(params));
    }
    return jsonOut_({ ok: false, error: "Unknown action: " + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : "{}";
    var body = JSON.parse(raw);
    var params = (e && e.parameter) ? e.parameter : {};
    if (!validateToken_(body.token || params.token)) {
      return jsonOut_({ ok: false, schema_version: SCHEMA_VERSION, error: "Unauthorized: invalid or missing API token" });
    }
    var action = body.action || "append";

    if (action === "append") {
      var sheet = getSheet_();
      var cmd = body.command || {};
      var cid = cmd.id || cmd.Command_ID;
      if (!cid) return jsonOut_({ ok: false, error: "Missing Command_ID" });
      var existingRow = findRowById_(sheet, cid);
      var rowData = cmdToRow_(cmd);
      if (existingRow > 0) {
        sheet.getRange(existingRow, 1, 1, HEADERS.length).setValues([rowData]);
      } else {
        var nextR = sheet.getLastRow() + 1;
        sheet.getRange(nextR, 1, 1, HEADERS.length).setValues([rowData]);
      }
      return jsonOut_({ ok: true, action: "append", id: String(cid) });
    }

    if (action === "updateStatus") {
      var sheet2 = getSheet_();
      var uid = body.id || body.Command_ID;
      if (!uid) return jsonOut_({ ok: false, error: "Missing id" });
      var uRow = findRowById_(sheet2, uid);
      if (uRow < 0) return jsonOut_({ ok: false, error: "Not found", id: String(uid) });
      var statusCol = HEADERS.indexOf("Status") + 1;
      if (body.status !== undefined) {
        sheet2.getRange(uRow, statusCol).setValue(sanitizeCell_(body.status));
      }
      if (body.command && typeof body.command === "object") {
        var merged = {};
        var currentVals = sheet2.getRange(uRow, 1, 1, HEADERS.length).getValues()[0];
        for (var k = 0; k < HEADERS.length; k++) merged[HEADERS[k]] = currentVals[k];
        Object.keys(body.command).forEach(function (key) {
          if (body.command[key] !== undefined) merged[key] = body.command[key];
        });
        if (body.status !== undefined) merged.Status = String(body.status);
        sheet2.getRange(uRow, 1, 1, HEADERS.length).setValues([cmdToRow_(merged)]);
      }
      return jsonOut_({ ok: true, action: "updateStatus", id: String(uid) });
    }

    if (action === "delete") {
      var sheet3 = getSheet_();
      var did = body.id || body.Command_ID;
      if (!did) return jsonOut_({ ok: false, error: "Missing id" });
      var dRow = findRowById_(sheet3, did);
      if (dRow > 0) {
        sheet3.deleteRow(dRow);
        return jsonOut_({ ok: true, action: "delete", id: String(did), deleted: true });
      }
      return jsonOut_({ ok: true, action: "delete", id: String(did), deleted: false });
    }

    if (action === "bulkSync") {
      var sheet4 = getSheet_();
      var list = Array.isArray(body.commands) ? body.commands : [];
      var idMap = {};
      var lastRow4 = sheet4.getLastRow();
      if (lastRow4 >= 2) {
        var idVals = sheet4.getRange(2, 1, lastRow4 - 1, 1).getValues();
        for (var ri = 0; ri < idVals.length; ri++) idMap[String(idVals[ri][0])] = ri + 2;
      }
      var newRows = [];
      var upserted = 0;
      for (var i = 0; i < list.length; i++) {
        var item = list[i];
        var iid = item.id || item.Command_ID;
        if (!iid) continue;
        var values = cmdToRow_(item);
        if (idMap[String(iid)]) {
          sheet4.getRange(idMap[String(iid)], 1, 1, HEADERS.length).setValues([values]);
        } else {
          newRows.push(values);
          idMap[String(iid)] = lastRow4 + newRows.length;
        }
        upserted++;
      }
      if (newRows.length > 0) {
        sheet4.getRange(sheet4.getLastRow() + 1, 1, newRows.length, HEADERS.length).setValues(newRows);
      }
      return jsonOut_({ ok: true, action: "bulkSync", count: upserted });
    }

    if (action === "enqueue_mission") {
      var rqSheet = getResearchSheet_();
      var incoming = Array.isArray(body.missions) ? body.missions : (body.mission ? [body.mission] : []);
      if (incoming.length > 25) incoming = incoming.slice(0, 25);
      var existingDedup = {};
      var existingIds = {};
      var rqLast = rqSheet.getLastRow();
      if (rqLast >= 2) {
        var existingCols = rqSheet.getRange(2, 1, rqLast - 1, 4).getValues();
        for (var eIdx = 0; eIdx < existingCols.length; eIdx++) {
          if (existingCols[eIdx][0]) existingIds[String(existingCols[eIdx][0])] = true;
          if (existingCols[eIdx][3]) existingDedup[String(existingCols[eIdx][3])] = true;
        }
      }
      var toAppend = [];
      var skipped = 0;
      for (var mi = 0; mi < incoming.length; mi++) {
        var m = incoming[mi] || {};
        var mid = String(m.mission_id || m.Mission_ID || m.id || "");
        var dKey = String(m.dedup_key || m.Dedup_Key || "");
        if (!mid) { skipped++; continue; }
        if (existingIds[mid] || (dKey && existingDedup[dKey])) { skipped++; continue; }
        toAppend.push(missionToRow_(m));
        existingIds[mid] = true;
        if (dKey) existingDedup[dKey] = true;
      }
      if (toAppend.length > 0) {
        rqSheet.getRange(rqSheet.getLastRow() + 1, 1, toAppend.length, RESEARCH_HEADERS.length).setValues(toAppend);
      }
      return jsonOut_({ ok: true, action: "enqueue_mission", enqueued: toAppend.length, skipped: skipped });
    }

    if (action === "list_queue") {
      var rqListSheet = getResearchSheet_();
      var rqRows = listResearchRows_(rqListSheet);
      return jsonOut_({ ok: true, action: "list_queue", missions: rqRows, count: rqRows.length });
    }

    if (action === "update_mission_status") {
      var rqUpSheet = getResearchSheet_();
      var targetMid = body.mission_id || body.Mission_ID || body.id;
      if (!targetMid) return jsonOut_({ ok: false, error: "Missing mission_id" });
      var mRow = findRowById_(rqUpSheet, targetMid);
      if (mRow < 0) return jsonOut_({ ok: false, error: "Mission not found", mission_id: String(targetMid) });
      var mVals = rqUpSheet.getRange(mRow, 1, 1, RESEARCH_HEADERS.length).getValues()[0];
      mVals[2] = sanitizeCell_(new Date().toISOString()); // Updated_At
      if (body.status !== undefined) mVals[13] = sanitizeCell_(body.status);
      if (body.priority !== undefined) mVals[14] = sanitizeCell_(body.priority);
      if (body.query_and_context !== undefined) mVals[15] = sanitizeCell_(body.query_and_context);
      rqUpSheet.getRange(mRow, 1, 1, RESEARCH_HEADERS.length).setValues([mVals]);
      return jsonOut_({ ok: true, action: "update_mission_status", mission_id: String(targetMid) });
    }

    if (action === "push_intel") {
      var iSheet = getIntelSheet_();
      var cSheet = getChunksSheet_();
      var dossiers = Array.isArray(body.dossiers) ? body.dossiers : (Array.isArray(body.intel) ? body.intel : (body.dossier ? [body.dossier] : (body.intel ? [body.intel] : [])));
      var pushed = 0;
      var quarantined = 0;
      var newIntelRows = [];
      var newChunkRows = [];
      var existingIntelMap = {};
      var iLast = iSheet.getLastRow();
      if (iLast >= 2) {
        var iIds = iSheet.getRange(2, 1, iLast - 1, 1).getValues();
        for (var ii = 0; ii < iIds.length; ii++) existingIntelMap[String(iIds[ii][0])] = ii + 2;
      }
      for (var di = 0; di < dossiers.length; di++) {
        var d = dossiers[di] || {};
        var idVal = String(d.intel_id || d.Intel_ID || d.id || "");
        if (!idVal) continue;
        var payloadStr = typeof d.payload_json === "string" ? d.payload_json : (typeof d.Payload_JSON === "string" ? d.Payload_JSON : JSON.stringify(d.payload || d));
        var titleStr = String(d.title || d.Title || "");
        var summaryStr = String(d.summary_text || d.Summary_Text || "");
        var uriStr = String(d.source_uri || d.Source_URI || "");
        var statusStr = String(d.status || d.Status || "NEW");
        if (hasPromptInjection_(titleStr + "\n" + summaryStr + "\n" + uriStr + "\n" + payloadStr)) {
          statusStr = "QUARANTINED";
          quarantined++;
        }
        var chunkCount = 1;
        var inlinePayload = payloadStr;
        deleteChunksForIntel_(cSheet, idVal);
        if (payloadStr.length > SAFE_CELL_MAX) {
          var parts = [];
          for (var pos = 0; pos < payloadStr.length; pos += SAFE_CELL_MAX) {
            parts.push(payloadStr.slice(pos, pos + SAFE_CELL_MAX));
          }
          chunkCount = parts.length;
          inlinePayload = "";
          for (var ci = 0; ci < parts.length; ci++) {
            newChunkRows.push([sanitizeCell_(idVal), ci, chunkCount, sanitizeCell_(parts[ci])]);
          }
        }
        var pId = d.p_id || d.P_ID || "";
        var lId = d.l_id || d.L_ID || "";
        var row = [
          sanitizeCell_(idVal),
          sanitizeCell_(d.mission_id || d.Mission_ID || ""),
          sanitizeCell_(d.created_at || d.Created_At || new Date().toISOString()),
          sanitizeCell_(d.origin_engine || d.Origin_Engine || ""),
          sanitizeCell_(d.target_type || d.Target_Type || ""),
          sanitizeCell_(d.section || d.Section || ""),
          sanitizeCell_(pId),
          sanitizeCell_(extractHash_(pId, d.p_hash || d.P_Hash)),
          sanitizeCell_(lId),
          sanitizeCell_(extractHash_(lId, d.l_hash || d.L_Hash)),
          sanitizeCell_(d.model_term || d.Model_Term || ""),
          sanitizeCell_(d.intel_kind || d.Intel_Kind || ""),
          sanitizeCell_(d.verdict || d.Verdict || ""),
          sanitizeCell_(d.severity_or_score !== undefined ? d.severity_or_score : (d.Severity_Or_Score !== undefined ? d.Severity_Or_Score : "")),
          sanitizeCell_(titleStr),
          sanitizeCell_(summaryStr),
          sanitizeCell_(uriStr),
          sanitizeCell_(d.source_verified_at || d.Source_Verified_At || ""),
          sanitizeCell_(d.doi_or_isbn || d.DOI_Or_ISBN || ""),
          chunkCount,
          sanitizeCell_(inlinePayload),
          sanitizeCell_(statusStr),
          sanitizeCell_(d.linked_command_id || d.Linked_Command_ID || "")
        ];
        if (existingIntelMap[idVal]) {
          iSheet.getRange(existingIntelMap[idVal], 1, 1, INTEL_HEADERS.length).setValues([row]);
        } else {
          newIntelRows.push(row);
          existingIntelMap[idVal] = iLast + newIntelRows.length;
        }
        pushed++;
      }
      if (newIntelRows.length > 0) {
        iSheet.getRange(iSheet.getLastRow() + 1, 1, newIntelRows.length, INTEL_HEADERS.length).setValues(newIntelRows);
      }
      if (newChunkRows.length > 0) {
        cSheet.getRange(cSheet.getLastRow() + 1, 1, newChunkRows.length, CHUNKS_HEADERS.length).setValues(newChunkRows);
      }
      return jsonOut_({ ok: true, action: "push_intel", pushed: pushed, quarantined: quarantined });
    }

    if (action === "pull_intel") {
      var piSheet = getIntelSheet_();
      var pcSheet = getChunksSheet_();
      var piInc = body.include_payload === true || String(body.include_payload || "") === "1";
      var piId = body.intel_id ? String(body.intel_id) : "";
      var piRows = listIntelRows_(piSheet, pcSheet, piInc, piId);
      return jsonOut_({ ok: true, action: "pull_intel", intel: piRows, count: piRows.length });
    }

    if (action === "update_intel_status") {
      var uiSheet = getIntelSheet_();
      var targetIntelId = body.intel_id || body.Intel_ID || body.id;
      if (!targetIntelId) return jsonOut_({ ok: false, error: "Missing intel_id" });
      var iRow = findRowById_(uiSheet, targetIntelId);
      if (iRow < 0) return jsonOut_({ ok: false, error: "Intel not found", intel_id: String(targetIntelId) });
      var rowVals = uiSheet.getRange(iRow, 1, 1, INTEL_HEADERS.length).getValues()[0];
      if (body.status !== undefined) rowVals[21] = sanitizeCell_(body.status);
      if (body.linked_command_id !== undefined) rowVals[22] = sanitizeCell_(body.linked_command_id);
      uiSheet.getRange(iRow, 1, 1, INTEL_HEADERS.length).setValues([rowVals]);
      return jsonOut_({ ok: true, action: "update_intel_status", intel_id: String(targetIntelId) });
    }

    if (action === "verify_urls") {
      var urls = Array.isArray(body.urls) ? body.urls.slice(0, 25) : [];
      var reqs = [];
      var validIdx = [];
      var results = new Array(urls.length);
      for (var ui = 0; ui < urls.length; ui++) {
        var u = String(urls[ui] || "").trim();
        if (!/^https?:\/\//i.test(u)) {
          results[ui] = { url: u, status: 0, ok: false, error: "Invalid URL scheme" };
          continue;
        }
        reqs.push({ url: u, method: "get", muteHttpExceptions: true, followRedirects: true });
        validIdx.push(ui);
      }
      if (reqs.length > 0) {
        var resps = UrlFetchApp.fetchAll(reqs);
        for (var vi = 0; vi < resps.length; vi++) {
          var slot = validIdx[vi];
          var code = resps[vi].getResponseCode();
          results[slot] = { url: String(urls[slot]).trim(), status: code, ok: code >= 200 && code < 400 };
        }
      }
      return jsonOut_({ ok: true, action: "verify_urls", results: results });
    }

    /* ===================== Work Mode: User Commands ===================== */
    if (action === "append_user_command") {
      var uCmd = body.command || {};
      var uCid = uCmd.id || uCmd.Command_ID;
      if (!uCid) return jsonOut_({ ok: false, error: "Missing Command_ID" });
      if (isUserCmdVoiceLocked_(uCmd) && USER_CMD_LOCKED_ACTIONS.indexOf(String(uCmd.action || uCmd.Action || "COMMENT").toUpperCase()) < 0) {
        return jsonOut_(undoUserCmdRow_(uCmd));
      }
      var uSheet = getUserCmdsSheet_();
      var uRow = findRowById_(uSheet, uCid);
      var uData = userCmdToRow_(uCmd);
      if (uRow > 0) {
        uSheet.getRange(uRow, 1, 1, USER_CMDS_HEADERS.length).setValues([uData]);
      } else {
        uSheet.getRange(uSheet.getLastRow() + 1, 1, 1, USER_CMDS_HEADERS.length).setValues([uData]);
      }
      return jsonOut_({ ok: true, action: "append_user_command", id: String(uCid) });
    }

    if (action === "bulk_user_commands") {
      var ubSheet = getUserCmdsSheet_();
      var ubList = Array.isArray(body.commands) ? body.commands : [];
      var ubIdMap = {};
      var ubLast = ubSheet.getLastRow();
      if (ubLast >= 2) {
        var ubIds = ubSheet.getRange(2, 1, ubLast - 1, 1).getValues();
        for (var ubi = 0; ubi < ubIds.length; ubi++) ubIdMap[String(ubIds[ubi][0])] = ubi + 2;
      }
      var ubNew = [];
      var ubUpserted = 0;
      var ubRejected = 0;
      for (var uci = 0; uci < ubList.length; uci++) {
        var ubCmd = ubList[uci] || {};
        var ubCid = ubCmd.id || ubCmd.Command_ID;
        if (!ubCid) continue;
        if (isUserCmdVoiceLocked_(ubCmd) && USER_CMD_LOCKED_ACTIONS.indexOf(String(ubCmd.action || ubCmd.Action || "COMMENT").toUpperCase()) < 0) {
          ubRejected++;
          continue;
        }
        var ubVals = userCmdToRow_(ubCmd);
        if (ubIdMap[String(ubCid)]) {
          ubSheet.getRange(ubIdMap[String(ubCid)], 1, 1, USER_CMDS_HEADERS.length).setValues([ubVals]);
        } else {
          ubNew.push(ubVals);
          ubIdMap[String(ubCid)] = ubLast + ubNew.length;
        }
        ubUpserted++;
      }
      if (ubNew.length > 0) {
        ubSheet.getRange(ubSheet.getLastRow() + 1, 1, ubNew.length, USER_CMDS_HEADERS.length).setValues(ubNew);
      }
      return jsonOut_({ ok: true, action: "bulk_user_commands", count: ubUpserted, rejected: ubRejected });
    }

    if (action === "delete_user_command") {
      var udId = body.id || body.Command_ID;
      if (!udId) return jsonOut_({ ok: false, error: "Missing id" });
      var udSheet = getUserCmdsSheet_();
      var udRow = findRowById_(udSheet, udId);
      if (udRow > 0) {
        udSheet.deleteRow(udRow);
        return jsonOut_({ ok: true, action: "delete_user_command", id: String(udId), deleted: true });
      }
      return jsonOut_({ ok: true, action: "delete_user_command", id: String(udId), deleted: false });
    }

    if (action === "list_user_commands") {
      var ulSheet = getUserCmdsSheet_();
      var ulRows = listUserCmdRows_(ulSheet);
      return jsonOut_({ ok: true, action: "list_user_commands", commands: ulRows, count: ulRows.length });
    }

    return jsonOut_({ ok: false, error: "Unknown action: " + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}