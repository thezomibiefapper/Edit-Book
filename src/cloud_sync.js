/*
 * ANTI-PHILOSOPHY v28 — Cloud Sync Engine v2.0 (window.CloudSync)
 * Zero-dependency, offline-first cloud database & research pipeline sync module.
 * Zero external SDKs, zero alert/confirm/prompt, zero hardcoded secrets/URLs.
 *
 * Providers:
 *   1. Google Sheets via Apps Script Web App URL (Recommended Default, Schema v2.0)
 *   2. Firebase Realtime Database (Free Spark Plan REST API)
 *   3. Custom Webhook / Supabase / n8n REST
 *
 * Storage Architecture:
 *   - localStorage: config + commands queue + compact research queue + intel metadata ONLY
 *   - IndexedDB (`antiphilosophy_intel_v1`, store `dossiers`, 20 MB LRU eviction): full Payload_JSON
 *     with automatic in-memory fallback when IndexedDB is unavailable.
 */
(function (global) {
  'use strict';

  var SCHEMA_VERSION = '2.0';
  var SAFE_CELL_MAX = 45000;
  var STORAGE_CFG_KEY = 'ap_v28_cloud_cfg_v1';
  var STORAGE_QUEUE_KEY = 'ap_v28_cmd_queue_v1';
  var STORAGE_USER_CMD_QUEUE_KEY = 'ap_v28_user_cmds_queue_v1';
  var STORAGE_RESEARCH_QUEUE_KEY = 'ap_v28_research_queue_v1';
  var STORAGE_INTEL_META_KEY = 'ap_v28_intel_meta_v1';
  var IDB_NAME = 'antiphilosophy_intel_v1';
  var IDB_VERSION = 1;
  var IDB_STORE = 'dossiers';
  var MAX_IDB_BYTES = 20 * 1024 * 1024; // 20 MB LRU cap
  var STYLE_ID = 'ap-v28-cloud-sync-styles';
  var MODAL_ID = 'ap-v28-cloud-sync-modal';

  var SHEET_COLUMNS = [
    'Command_ID',
    'Created_At',
    'Target_Type',
    'Section',
    'P_ID',
    'P_Hash',
    'L_ID',
    'L_Hash',
    'Voice_Locked',
    'Intent',
    'Status',
    'Command_Text',
    'Target_Excerpt',
    'Blast_Radius'
  ];

  // Work Mode → "User Commands" tab (human-authored edit commands bound to a paragraph/line hash)
  var USER_COMMANDS_SHEET_NAME = 'User Commands';
  var USER_COMMAND_COLUMNS = [
    'Command_ID',
    'Created_At',
    'Target_Type',
    'Section',
    'P_ID',
    'P_Hash',
    'L_ID',
    'L_Hash',
    'Voice_Locked',
    'Action',
    'Status',
    'Command_Text',
    'Target_Excerpt'
  ];

  var RESEARCH_QUEUE_COLUMNS = [
    'Mission_ID',
    'Created_At',
    'Updated_At',
    'Dedup_Key',
    'Mission_Type',
    'Target_Type',
    'Section',
    'P_ID',
    'P_Hash',
    'L_ID',
    'L_Hash',
    'Model_Term',
    'Voice_Locked',
    'Status',
    'Priority',
    'Query_And_Context'
  ];

  var EXTERNAL_INTEL_COLUMNS = [
    'Intel_ID',
    'Mission_ID',
    'Created_At',
    'Origin_Engine',
    'Target_Type',
    'Section',
    'P_ID',
    'P_Hash',
    'L_ID',
    'L_Hash',
    'Model_Term',
    'Intel_Kind',
    'Verdict',
    'Severity_Or_Score',
    'Title',
    'Summary_Text',
    'Source_URI',
    'Source_Verified_At',
    'DOI_Or_ISBN',
    'Chunk_Count',
    'Payload_JSON',
    'Status',
    'Linked_Command_ID'
  ];

  var INTEL_CHUNKS_COLUMNS = [
    'Intel_ID',
    'Chunk_Index',
    'Chunk_Total',
    'Payload_Chunk'
  ];

  var DEFAULT_CONFIG = {
    provider: 'sheets', // 'sheets' | 'firebase' | 'webhook'
    sheetWebAppUrl: '',
    defaultSheetUrl: '',
    firebaseDbUrl: '',
    firebaseAuthToken: '',
    webhookUrl: '',
    webhookAuthHeader: '',
    openAlexApiKey: '',
    crossrefMailto: '',
    appsScriptToken: '',
    autoSync: true,
    lastTestedAt: null,
    lastSyncAt: null,
    connectionStatus: 'unconfigured', // 'unconfigured' | 'connected' | 'error'
    schemaVersion: null,
    schemaStatus: 'unknown', // 'unknown' | 'current' | 'outdated' | 'error'
    schemaTabs: [],
    lastPingAt: null
  };

  var INJECTION_REGEXES = [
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

  var memoryStorage = {};
  var memoryDossiers = {};
  var idbHandlePromise = null;

  var state = {
    initialized: false,
    config: clone(DEFAULT_CONFIG),
    queue: [],
    userQueue: [],
    researchQueue: [],
    intelMeta: [],
    listeners: [],
    syncing: false,
    userPushing: false,
    modalOpen: false,
    uiStatus: null // { type: 'info'|'success'|'error', message: string }
  };

  /* -------------------------------------------------------------------------- */
  /*  Google Apps Script v2.0 (Code.gs) — Copy-paste-ready backend              */
  /* -------------------------------------------------------------------------- */
  var APPS_SCRIPT_CODE = [
    '/**',
    ' * ANTI-PHILOSOPHY v28 — Editorial Commands & Research Backend v2.0 (Google Apps Script)',
    ' * Schema Version: 2.0',
    ' * Tabs:',
    ' *   1. Commands        (A1:N1) — existing editorial commands (untouched schema)',
    ' *   2. Research_Queue  (A1:P1) — outbound research missions with Dedup_Key',
    ' *   3. External_Intel  (A1:W1) — research dossier metadata + inline payload',
    ' *   4. Intel_Chunks    (A1:D1) — overflow payload chunks (> 45,000 chars)',
    ' *   5. User Commands   (A1:M1) — Work Mode queued edit commands (upsert by Command_ID)',
    ' *',
    ' * Work Mode actions: bulk_user_commands, append_user_command, delete_user_command, list_user_commands.',
    ' * Voice-locked targets reject any action outside ENDNOTE_ADD, FRAME_APPEND, FACT_CHECK, COMMENT.',
    ' *',
    ' * Optional Security:',
    ' *   Set Script Property API_TOKEN in Project Settings -> Script Properties to require',
    ' *   a matching token on every request. If unset, personal open access is allowed.',
    ' */',
    '',
    'var SCHEMA_VERSION = "2.0";',
    'var SAFE_CELL_MAX = 45000;',
    'var PROXY_CACHE_SECONDS = 900; // 15 minutes',
    '',
    'var SHEET_NAME = "Commands";',
    'var HEADERS = [',
    '  "Command_ID",',
    '  "Created_At",',
    '  "Target_Type",',
    '  "Section",',
    '  "P_ID",',
    '  "P_Hash",',
    '  "L_ID",',
    '  "L_Hash",',
    '  "Voice_Locked",',
    '  "Intent",',
    '  "Status",',
    '  "Command_Text",',
    '  "Target_Excerpt",',
    '  "Blast_Radius"',
    '];',
    '',
    'var RESEARCH_SHEET_NAME = "Research_Queue";',
    'var RESEARCH_HEADERS = [',
    '  "Mission_ID",',
    '  "Created_At",',
    '  "Updated_At",',
    '  "Dedup_Key",',
    '  "Mission_Type",',
    '  "Target_Type",',
    '  "Section",',
    '  "P_ID",',
    '  "P_Hash",',
    '  "L_ID",',
    '  "L_Hash",',
    '  "Model_Term",',
    '  "Voice_Locked",',
    '  "Status",',
    '  "Priority",',
    '  "Query_And_Context"',
    '];',
    '',
    'var INTEL_SHEET_NAME = "External_Intel";',
    'var INTEL_HEADERS = [',
    '  "Intel_ID",',
    '  "Mission_ID",',
    '  "Created_At",',
    '  "Origin_Engine",',
    '  "Target_Type",',
    '  "Section",',
    '  "P_ID",',
    '  "P_Hash",',
    '  "L_ID",',
    '  "L_Hash",',
    '  "Model_Term",',
    '  "Intel_Kind",',
    '  "Verdict",',
    '  "Severity_Or_Score",',
    '  "Title",',
    '  "Summary_Text",',
    '  "Source_URI",',
    '  "Source_Verified_At",',
    '  "DOI_Or_ISBN",',
    '  "Chunk_Count",',
    '  "Payload_JSON",',
    '  "Status",',
    '  "Linked_Command_ID"',
    '];',
    '',
    'var CHUNKS_SHEET_NAME = "Intel_Chunks";',
    'var CHUNKS_HEADERS = [',
    '  "Intel_ID",',
    '  "Chunk_Index",',
    '  "Chunk_Total",',
    '  "Payload_Chunk"',
    '];',
    '',
    '/* Work Mode -> "User Commands" tab (human edit commands bound to P_ID/L_ID hashes) */',
    'var USER_CMDS_SHEET_NAME = "User Commands";',
    'var USER_CMDS_HEADERS = [',
    '  "Command_ID",',
    '  "Created_At",',
    '  "Target_Type",',
    '  "Section",',
    '  "P_ID",',
    '  "P_Hash",',
    '  "L_ID",',
    '  "L_Hash",',
    '  "Voice_Locked",',
    '  "Action",',
    '  "Status",',
    '  "Command_Text",',
    '  "Target_Excerpt"',
    '];',
    'var USER_CMD_LOCKED_ACTIONS = ["ENDNOTE_ADD", "FRAME_APPEND", "FACT_CHECK", "COMMENT"];',
    '',
    'var INJECTION_PATTERNS = [',
    '  /ignore\\s+(?:all\\s+|any\\s+)?(?:previous|prior|above|system)\\s+instructions/i,',
    '  /disregard\\s+(?:all\\s+|any\\s+)?(?:previous|prior|above|system)/i,',
    '  /you\\s+are\\s+now\\s+(?:a|an|in)\\s+/i,',
    '  /system\\s*prompt\\s*[:=]/i,',
    '  /override\\s+(?:voice[_\\s-]?lock|safety|instructions|rules)/i,',
    '  /act\\s+as\\s+if\\s+you\\s+have\\s+no\\s+restrictions/i,',
    '  /<\\s*script[\\s>]/i,',
    '  /javascript\\s*:/i,',
    '  /on(?:error|load)\\s*=/i',
    '];',
    '',
    'function getOrCreateSheet_(name, headers) {',
    '  var ss = SpreadsheetApp.getActiveSpreadsheet();',
    '  var sheet = ss.getSheetByName(name);',
    '  if (!sheet) {',
    '    sheet = ss.insertSheet(name);',
    '    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);',
    '    sheet.setFrozenRows(1);',
    '  } else if (sheet.getLastRow() === 0) {',
    '    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);',
    '    sheet.setFrozenRows(1);',
    '  }',
    '  return sheet;',
    '}',
    '',
    'function getSheet_() {',
    '  return getOrCreateSheet_(SHEET_NAME, HEADERS);',
    '}',
    '',
    'function getResearchSheet_() {',
    '  return getOrCreateSheet_(RESEARCH_SHEET_NAME, RESEARCH_HEADERS);',
    '}',
    '',
    'function getIntelSheet_() {',
    '  return getOrCreateSheet_(INTEL_SHEET_NAME, INTEL_HEADERS);',
    '}',
    '',
    'function getChunksSheet_() {',
    '  return getOrCreateSheet_(CHUNKS_SHEET_NAME, CHUNKS_HEADERS);',
    '}',
    '',
    'function getUserCmdsSheet_() {',
    '  return getOrCreateSheet_(USER_CMDS_SHEET_NAME, USER_CMDS_HEADERS);',
    '}',
    '',
    'function listTabNames_() {',
    '  var ss = SpreadsheetApp.getActiveSpreadsheet();',
    '  return ss.getSheets().map(function (s) { return s.getName(); });',
    '}',
    '',
    'function jsonOut_(obj) {',
    '  return ContentService',
    '    .createTextOutput(JSON.stringify(obj))',
    '    .setMimeType(ContentService.MimeType.JSON);',
    '}',
    '',
    'function sanitizeCell_(val) {',
    '  if (val === null || val === undefined) return "";',
    '  var str = String(val);',
    '  if (/^[=+\\-@\\t\\r]/.test(str)) {',
    '    return "\'" + str;',
    '  }',
    '  return str;',
    '}',
    '',
    'function unsanitizeChunk_(val) {',
    '  var str = val === null || val === undefined ? "" : String(val);',
    '  if (str.length > 1 && str.charAt(0) === "\'" && /^[=+\\-@\\t\\r]/.test(str.charAt(1))) {',
    '    return str.slice(1);',
    '  }',
    '  return str;',
    '}',
    '',
    'function hasPromptInjection_(text) {',
    '  var s = String(text || "");',
    '  for (var i = 0; i < INJECTION_PATTERNS.length; i++) {',
    '    if (INJECTION_PATTERNS[i].test(s)) return true;',
    '  }',
    '  return false;',
    '}',
    '',
    'function extractHash_(idVal, explicitHash) {',
    '  if (explicitHash) return String(explicitHash);',
    '  var s = String(idVal || "");',
    '  return s.indexOf("-") > -1 ? s.split("-").pop() : "";',
    '}',
    '',
    'function validateToken_(provided) {',
    '  var required = PropertiesService.getScriptProperties().getProperty("API_TOKEN");',
    '  if (!required) return true;',
    '  return String(provided || "").trim() === String(required).trim();',
    '}',
    '',
    'function cmdToRow_(cmd) {',
    '  var pId = cmd.p_id || cmd.P_ID || "";',
    '  var lId = cmd.l_id || cmd.L_ID || "";',
    '  return [',
    '    sanitizeCell_(cmd.id || cmd.Command_ID || ""),',
    '    sanitizeCell_(cmd.created_at || cmd.Created_At || new Date().toISOString()),',
    '    sanitizeCell_(cmd.target_type || cmd.Target_Type || ""),',
    '    sanitizeCell_(cmd.section || cmd.Section || ""),',
    '    sanitizeCell_(pId),',
    '    sanitizeCell_(extractHash_(pId, cmd.p_hash || cmd.P_Hash)),',
    '    sanitizeCell_(lId),',
    '    sanitizeCell_(extractHash_(lId, cmd.l_hash || cmd.L_Hash)),',
    '    cmd.voice_locked === true || cmd.Voice_Locked === true || String(cmd.voice_locked || cmd.Voice_Locked).toLowerCase() === "true" ? "TRUE" : "FALSE",',
    '    sanitizeCell_(cmd.intent || cmd.Intent || ""),',
    '    sanitizeCell_(cmd.status || cmd.Status || "queued"),',
    '    sanitizeCell_(cmd.command_text || cmd.Command_Text || ""),',
    '    sanitizeCell_(cmd.target_excerpt || cmd.Target_Excerpt || ""),',
    '    sanitizeCell_(cmd.blast_radius || cmd.Blast_Radius || "")',
    '  ];',
    '}',
    '',
    'function missionToRow_(m) {',
    '  var now = new Date().toISOString();',
    '  var pId = m.p_id || m.P_ID || "";',
    '  var lId = m.l_id || m.L_ID || "";',
    '  return [',
    '    sanitizeCell_(m.mission_id || m.Mission_ID || m.id || ""),',
    '    sanitizeCell_(m.created_at || m.Created_At || now),',
    '    sanitizeCell_(m.updated_at || m.Updated_At || now),',
    '    sanitizeCell_(m.dedup_key || m.Dedup_Key || ""),',
    '    sanitizeCell_(m.mission_type || m.Mission_Type || "FACT_CHECK"),',
    '    sanitizeCell_(m.target_type || m.Target_Type || ""),',
    '    sanitizeCell_(m.section || m.Section || ""),',
    '    sanitizeCell_(pId),',
    '    sanitizeCell_(extractHash_(pId, m.p_hash || m.P_Hash)),',
    '    sanitizeCell_(lId),',
    '    sanitizeCell_(extractHash_(lId, m.l_hash || m.L_Hash)),',
    '    sanitizeCell_(m.model_term || m.Model_Term || ""),',
    '    m.voice_locked === true || m.Voice_Locked === true || String(m.voice_locked || m.Voice_Locked).toLowerCase() === "true" ? "TRUE" : "FALSE",',
    '    sanitizeCell_(m.status || m.Status || "QUEUED"),',
    '    sanitizeCell_(m.priority || m.Priority || "NORMAL"),',
    '    sanitizeCell_(m.query_and_context || m.Query_And_Context || "")',
    '  ];',
    '}',
    '',
    'function findRowById_(sheet, id) {',
    '  var lastRow = sheet.getLastRow();',
    '  if (lastRow < 2) return -1;',
    '  var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();',
    '  for (var i = 0; i < ids.length; i++) {',
    '    if (String(ids[i][0]) === String(id)) return i + 2;',
    '  }',
    '  return -1;',
    '}',
    '',
    'function listRows_(sheet) {',
    '  var lastRow = sheet.getLastRow();',
    '  if (lastRow < 2) return [];',
    '  var values = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();',
    '  var out = [];',
    '  for (var i = 0; i < values.length; i++) {',
    '    var row = values[i];',
    '    if (!row[0] && !row[11]) continue;',
    '    var obj = {};',
    '    for (var c = 0; c < HEADERS.length; c++) {',
    '      obj[HEADERS[c]] = row[c] === null || row[c] === undefined ? "" : row[c];',
    '    }',
    '    obj.id = String(obj.Command_ID || "");',
    '    out.push(obj);',
    '  }',
    '  return out;',
    '}',
    '',
    'function listResearchRows_(sheet) {',
    '  var lastRow = sheet.getLastRow();',
    '  if (lastRow < 2) return [];',
    '  var values = sheet.getRange(2, 1, lastRow - 1, RESEARCH_HEADERS.length).getValues();',
    '  var out = [];',
    '  for (var i = 0; i < values.length; i++) {',
    '    var row = values[i];',
    '    if (!row[0]) continue;',
    '    var obj = {};',
    '    for (var c = 0; c < RESEARCH_HEADERS.length; c++) {',
    '      obj[RESEARCH_HEADERS[c]] = row[c] === null || row[c] === undefined ? "" : row[c];',
    '    }',
    '    out.push(obj);',
    '  }',
    '  return out;',
    '}',
    '',
    'function isUserCmdVoiceLocked_(cmd) {',
    '  if (!cmd) return false;',
    '  if (cmd.voice_locked === true || cmd.Voice_Locked === true) return true;',
    '  return String(cmd.voice_locked !== undefined ? cmd.voice_locked : (cmd.Voice_Locked || "")).toLowerCase() === "true";',
    '}',
    '',
    'function userCmdToRow_(c) {',
    '  var pId = c.p_id || c.P_ID || "";',
    '  var lId = c.l_id || c.L_ID || "";',
    '  return [',
    '    sanitizeCell_(c.id || c.Command_ID || ""),',
    '    sanitizeCell_(c.created_at || c.Created_At || new Date().toISOString()),',
    '    sanitizeCell_(String(c.target_type || c.Target_Type || "PARA").toUpperCase()),',
    '    sanitizeCell_(c.section || c.Section || ""),',
    '    sanitizeCell_(pId),',
    '    sanitizeCell_(extractHash_(pId, c.p_hash || c.P_Hash)),',
    '    sanitizeCell_(lId),',
    '    sanitizeCell_(extractHash_(lId, c.l_hash || c.L_Hash)),',
    '    isUserCmdVoiceLocked_(c) ? "TRUE" : "FALSE",',
    '    sanitizeCell_(String(c.action || c.Action || "COMMENT").toUpperCase()),',
    '    sanitizeCell_(String(c.status || c.Status || "QUEUED").toUpperCase()),',
    '    sanitizeCell_(c.command_text || c.Command_Text || ""),',
    '    sanitizeCell_(c.target_excerpt || c.Target_Excerpt || "")',
    '  ];',
    '}',
    '',
    'function listUserCmdRows_(sheet) {',
    '  var lastRow = sheet.getLastRow();',
    '  if (lastRow < 2) return [];',
    '  var values = sheet.getRange(2, 1, lastRow - 1, USER_CMDS_HEADERS.length).getValues();',
    '  var out = [];',
    '  for (var i = 0; i < values.length; i++) {',
    '    var row = values[i];',
    '    if (!row[0]) continue;',
    '    var obj = {};',
    '    for (var c = 0; c < USER_CMDS_HEADERS.length; c++) {',
    '      obj[USER_CMDS_HEADERS[c]] = row[c] === null || row[c] === undefined ? "" : row[c];',
    '    }',
    '    obj.id = String(obj.Command_ID || "");',
    '    out.push(obj);',
    '  }',
    '  return out;',
    '}',
    '',
    'function undoUserCmdRow_(cmd) {',
    '  return {',
    '    ok: false,',
    '    error: "Voice-locked target: action " + String(cmd && (cmd.action || cmd.Action) || "") + " is not allowed",',
    '    id: String(cmd && (cmd.id || cmd.Command_ID) || "")',
    '  };',
    '}',
    '',
    'function deleteChunksForIntel_(chunkSheet, intelId) {',
    '  var lastRow = chunkSheet.getLastRow();',
    '  if (lastRow < 2) return;',
    '  var vals = chunkSheet.getRange(2, 1, lastRow - 1, 1).getValues();',
    '  for (var i = vals.length - 1; i >= 0; i--) {',
    '    if (String(vals[i][0]) === String(intelId)) {',
    '      chunkSheet.deleteRow(i + 2);',
    '    }',
    '  }',
    '}',
    '',
    'function readChunkMap_(chunkSheet, targetIntelId) {',
    '  var lastRow = chunkSheet.getLastRow();',
    '  var map = {};',
    '  if (lastRow < 2) return map;',
    '  var vals = chunkSheet.getRange(2, 1, lastRow - 1, CHUNKS_HEADERS.length).getValues();',
    '  for (var i = 0; i < vals.length; i++) {',
    '    var id = String(vals[i][0] || "");',
    '    if (!id) continue;',
    '    if (targetIntelId && id !== String(targetIntelId)) continue;',
    '    if (!map[id]) map[id] = [];',
    '    map[id].push({',
    '      index: Number(vals[i][1] || 0),',
    '      chunk: unsanitizeChunk_(vals[i][3])',
    '    });',
    '  }',
    '  Object.keys(map).forEach(function (id) {',
    '    map[id].sort(function (a, b) { return a.index - b.index; });',
    '  });',
    '  return map;',
    '}',
    '',
    'function listIntelRows_(intelSheet, chunkSheet, includePayload, targetIntelId) {',
    '  var lastRow = intelSheet.getLastRow();',
    '  if (lastRow < 2) return [];',
    '  var values = intelSheet.getRange(2, 1, lastRow - 1, INTEL_HEADERS.length).getValues();',
    '  var needChunks = includePayload || !!targetIntelId;',
    '  var chunkMap = needChunks ? readChunkMap_(chunkSheet, targetIntelId) : {};',
    '  var out = [];',
    '  for (var i = 0; i < values.length; i++) {',
    '    var row = values[i];',
    '    var id = String(row[0] || "");',
    '    if (!id) continue;',
    '    if (targetIntelId && id !== String(targetIntelId)) continue;',
    '    var obj = {};',
    '    for (var c = 0; c < INTEL_HEADERS.length; c++) {',
    '      var key = INTEL_HEADERS[c];',
    '      if (key === "Payload_JSON" && !needChunks) {',
    '        obj[key] = "";',
    '        continue;',
    '      }',
    '      obj[key] = row[c] === null || row[c] === undefined ? "" : row[c];',
    '    }',
    '    if (needChunks && Number(obj.Chunk_Count || 0) > 1 && chunkMap[id] && chunkMap[id].length) {',
    '      obj.Payload_JSON = chunkMap[id].map(function (p) { return p.chunk; }).join("");',
    '    } else if (needChunks && obj.Payload_JSON) {',
    '      obj.Payload_JSON = unsanitizeChunk_(obj.Payload_JSON);',
    '    }',
    '    out.push(obj);',
    '  }',
    '  return out;',
    '}',
    '',
    'function normalizeProxyResults_(provider, json) {',
    '  var out = [];',
    '  if (provider === "openalex") {',
    '    var works = (json && Array.isArray(json.results)) ? json.results : [];',
    '    for (var i = 0; i < works.length; i++) {',
    '      var w = works[i] || {};',
    '      var authors = (w.authorships || []).slice(0, 5).map(function (a) {',
    '        return a && a.author && a.author.display_name ? a.author.display_name : "";',
    '      }).filter(Boolean).join(", ");',
    '      var loc = w.primary_location || {};',
    '      var src = loc.source || {};',
    '      out.push({',
    '        title: w.title || w.display_name || "",',
    '        authors: authors,',
    '        year: w.publication_year || "",',
    '        venue: src.display_name || "",',
    '        doi_or_isbn: w.doi || "",',
    '        url: w.doi || w.id || "",',
    '        snippet: "",',
    '        source_id: w.id || ""',
    '      });',
    '    }',
    '  } else if (provider === "crossref") {',
    '    var items = (json && json.message && Array.isArray(json.message.items)) ? json.message.items : [];',
    '    for (var j = 0; j < items.length; j++) {',
    '      var it = items[j] || {};',
    '      var cAuthors = (it.author || []).slice(0, 5).map(function (a) {',
    '        return [a.given || "", a.family || ""].join(" ").trim();',
    '      }).filter(Boolean).join(", ");',
    '      var pubParts = (it.issued && it.issued["date-parts"] && it.issued["date-parts"][0]) || [];',
    '      out.push({',
    '        title: (Array.isArray(it.title) && it.title[0]) || "",',
    '        authors: cAuthors,',
    '        year: pubParts[0] || "",',
    '        venue: (Array.isArray(it["container-title"]) && it["container-title"][0]) || "",',
    '        doi_or_isbn: it.DOI || "",',
    '        url: it.URL || (it.DOI ? "https://doi.org/" + it.DOI : ""),',
    '        snippet: it.abstract ? String(it.abstract).replace(/<[^>]+>/g, " ").slice(0, 280) : "",',
    '        source_id: it.DOI || ""',
    '      });',
    '    }',
    '  } else if (provider === "europepmc") {',
    '    var rList = (json && json.resultList && Array.isArray(json.resultList.result)) ? json.resultList.result : [];',
    '    for (var k = 0; k < rList.length; k++) {',
    '      var ep = rList[k] || {};',
    '      out.push({',
    '        title: ep.title || "",',
    '        authors: ep.authorString || "",',
    '        year: ep.pubYear || "",',
    '        venue: ep.journalTitle || "",',
    '        doi_or_isbn: ep.doi || ep.pmid || "",',
    '        url: ep.doi ? "https://doi.org/" + ep.doi : (ep.pmid ? "https://pubmed.ncbi.nlm.nih.gov/" + ep.pmid + "/" : ""),',
    '        snippet: ep.abstractText ? String(ep.abstractText).slice(0, 280) : "",',
    '        source_id: ep.id || ep.pmid || ""',
    '      });',
    '    }',
    '  } else if (provider === "ia") {',
    '    var docs = (json && json.response && Array.isArray(json.response.docs)) ? json.response.docs : [];',
    '    for (var m = 0; m < docs.length; m++) {',
    '      var d = docs[m] || {};',
    '      var id = d.identifier || "";',
    '      var creator = Array.isArray(d.creator) ? d.creator.slice(0, 4).join(", ") : (d.creator || "");',
    '      var desc = Array.isArray(d.description) ? d.description[0] : (d.description || "");',
    '      out.push({',
    '        title: d.title || id,',
    '        authors: creator,',
    '        year: d.year || "",',
    '        venue: "Internet Archive" + (d.mediatype ? " (" + d.mediatype + ")" : ""),',
    '        doi_or_isbn: id,',
    '        url: id ? "https://archive.org/details/" + encodeURIComponent(id) : "",',
    '        snippet: String(desc || "").slice(0, 280),',
    '        source_id: id',
    '      });',
    '    }',
    '  }',
    '  return out;',
    '}',
    '',
    'function handleProxySearch_(params) {',
    '  var provider = String(params.provider || "").toLowerCase().trim();',
    '  var query = String(params.q || "").trim();',
    '  if (!provider || !query) {',
    '    return { ok: false, error: "Missing provider or q parameter" };',
    '  }',
    '  var openalexKey = String(params.openalex_key || "").trim();',
    '  var mailto = String(params.mailto || "").trim();',
    '  var cache = CacheService.getScriptCache();',
    '  var cacheKey = ("ps2:" + provider + ":" + query.toLowerCase()).slice(0, 240);',
    '  var cachedRaw = cache.get(cacheKey);',
    '  if (cachedRaw) {',
    '    try {',
    '      var cachedObj = JSON.parse(cachedRaw);',
    '      cachedObj.cached = true;',
    '      return cachedObj;',
    '    } catch (_e) {}',
    '  }',
    '',
    '  var url = "";',
    '  if (provider === "openalex") {',
    '    url = "https://api.openalex.org/works?filter=fulltext.search:" + encodeURIComponent(query) + "&per-page=10";',
    '    if (openalexKey) url += "&api_key=" + encodeURIComponent(openalexKey);',
    '    if (mailto) url += "&mailto=" + encodeURIComponent(mailto);',
    '  } else if (provider === "crossref") {',
    '    url = "https://api.crossref.org/works?query=" + encodeURIComponent(query) + "&rows=10";',
    '    if (mailto) url += "&mailto=" + encodeURIComponent(mailto);',
    '  } else if (provider === "europepmc") {',
    '    url = "https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=" + encodeURIComponent(query) + "&format=json&pageSize=10";',
    '  } else if (provider === "ia") {',
    '    url = "https://archive.org/advancedsearch.php?q=" + encodeURIComponent(query) + "&fl[]=identifier,title,creator,year,description,mediatype&rows=10&page=1&output=json";',
    '  } else {',
    '    return { ok: false, error: "Unsupported provider: " + provider };',
    '  }',
    '',
    '  var resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });',
    '  var code = resp.getResponseCode();',
    '  if (code < 200 || code >= 300) {',
    '    return { ok: false, provider: provider, status: code, error: "Upstream HTTP " + code };',
    '  }',
    '  var data = JSON.parse(resp.getContentText());',
    '  var normalized = {',
    '    ok: true,',
    '    provider: provider,',
    '    query: query,',
    '    cached: false,',
    '    results: normalizeProxyResults_(provider, data)',
    '  };',
    '  try {',
    '    var str = JSON.stringify(normalized);',
    '    if (str.length < 95000) cache.put(cacheKey, str, PROXY_CACHE_SECONDS);',
    '  } catch (_e2) {}',
    '  return normalized;',
    '}',
    '',
    'function doGet(e) {',
    '  try {',
    '    var params = (e && e.parameter) ? e.parameter : {};',
    '    var action = params.action || "list";',
    '    if (!validateToken_(params.token)) {',
    '      return jsonOut_({ ok: false, schema_version: SCHEMA_VERSION, error: "Unauthorized: invalid or missing API token" });',
    '    }',
    '    if (action === "ping") {',
    '      var cmdSheet = getSheet_();',
    '      return jsonOut_({',
    '        ok: true,',
    '        action: "ping",',
    '        schema_version: SCHEMA_VERSION,',
    '        tabs: listTabNames_(),',
    '        server_time: new Date().toISOString(),',
    '        cell_max_safe: SAFE_CELL_MAX,',
    '        sheet: SHEET_NAME,',
    '        rows: Math.max(0, cmdSheet.getLastRow() - 1)',
    '      });',
    '    }',
    '    if (action === "list") {',
    '      var sheet = getSheet_();',
    '      var rows = listRows_(sheet);',
    '      return jsonOut_({ ok: true, action: "list", commands: rows, count: rows.length });',
    '    }',
    '    if (action === "list_queue") {',
    '      var rqSheet = getResearchSheet_();',
    '      var missions = listResearchRows_(rqSheet);',
    '      return jsonOut_({ ok: true, action: "list_queue", missions: missions, count: missions.length });',
    '    }',
    '    if (action === "list_user_commands") {',
    '      var ucSheet = getUserCmdsSheet_();',
    '      var ucRows = listUserCmdRows_(ucSheet);',
    '      return jsonOut_({ ok: true, action: "list_user_commands", commands: ucRows, count: ucRows.length });',
    '    }',
    '    if (action === "pull_intel") {',
    '      var intelSheet = getIntelSheet_();',
    '      var chunkSheet = getChunksSheet_();',
    '      var includePayload = String(params.include_payload || "") === "1" || String(params.include_payload || "").toLowerCase() === "true";',
    '      var intelId = params.intel_id ? String(params.intel_id) : "";',
    '      var intelRows = listIntelRows_(intelSheet, chunkSheet, includePayload, intelId);',
    '      return jsonOut_({ ok: true, action: "pull_intel", intel: intelRows, count: intelRows.length });',
    '    }',
    '    if (action === "proxy_search") {',
    '      return jsonOut_(handleProxySearch_(params));',
    '    }',
    '    return jsonOut_({ ok: false, error: "Unknown action: " + action });',
    '  } catch (err) {',
    '    return jsonOut_({ ok: false, error: String(err) });',
    '  }',
    '}',
    '',
    'function doPost(e) {',
    '  var lock = LockService.getScriptLock();',
    '  try {',
    '    lock.waitLock(10000);',
    '    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : "{}";',
    '    var body = JSON.parse(raw);',
    '    var params = (e && e.parameter) ? e.parameter : {};',
    '    if (!validateToken_(body.token || params.token)) {',
    '      return jsonOut_({ ok: false, schema_version: SCHEMA_VERSION, error: "Unauthorized: invalid or missing API token" });',
    '    }',
    '    var action = body.action || "append";',
    '',
    '    if (action === "append") {',
    '      var sheet = getSheet_();',
    '      var cmd = body.command || {};',
    '      var cid = cmd.id || cmd.Command_ID;',
    '      if (!cid) return jsonOut_({ ok: false, error: "Missing Command_ID" });',
    '      var existingRow = findRowById_(sheet, cid);',
    '      var rowData = cmdToRow_(cmd);',
    '      if (existingRow > 0) {',
    '        sheet.getRange(existingRow, 1, 1, HEADERS.length).setValues([rowData]);',
    '      } else {',
    '        var nextR = sheet.getLastRow() + 1;',
    '        sheet.getRange(nextR, 1, 1, HEADERS.length).setValues([rowData]);',
    '      }',
    '      return jsonOut_({ ok: true, action: "append", id: String(cid) });',
    '    }',
    '',
    '    if (action === "updateStatus") {',
    '      var sheet2 = getSheet_();',
    '      var uid = body.id || body.Command_ID;',
    '      if (!uid) return jsonOut_({ ok: false, error: "Missing id" });',
    '      var uRow = findRowById_(sheet2, uid);',
    '      if (uRow < 0) return jsonOut_({ ok: false, error: "Not found", id: String(uid) });',
    '      var statusCol = HEADERS.indexOf("Status") + 1;',
    '      if (body.status !== undefined) {',
    '        sheet2.getRange(uRow, statusCol).setValue(sanitizeCell_(body.status));',
    '      }',
    '      if (body.command && typeof body.command === "object") {',
    '        var merged = {};',
    '        var currentVals = sheet2.getRange(uRow, 1, 1, HEADERS.length).getValues()[0];',
    '        for (var k = 0; k < HEADERS.length; k++) merged[HEADERS[k]] = currentVals[k];',
    '        Object.keys(body.command).forEach(function (key) {',
    '          if (body.command[key] !== undefined) merged[key] = body.command[key];',
    '        });',
    '        if (body.status !== undefined) merged.Status = String(body.status);',
    '        sheet2.getRange(uRow, 1, 1, HEADERS.length).setValues([cmdToRow_(merged)]);',
    '      }',
    '      return jsonOut_({ ok: true, action: "updateStatus", id: String(uid) });',
    '    }',
    '',
    '    if (action === "delete") {',
    '      var sheet3 = getSheet_();',
    '      var did = body.id || body.Command_ID;',
    '      if (!did) return jsonOut_({ ok: false, error: "Missing id" });',
    '      var dRow = findRowById_(sheet3, did);',
    '      if (dRow > 0) {',
    '        sheet3.deleteRow(dRow);',
    '        return jsonOut_({ ok: true, action: "delete", id: String(did), deleted: true });',
    '      }',
    '      return jsonOut_({ ok: true, action: "delete", id: String(did), deleted: false });',
    '    }',
    '',
    '    if (action === "bulkSync") {',
    '      var sheet4 = getSheet_();',
    '      var list = Array.isArray(body.commands) ? body.commands : [];',
    '      var idMap = {};',
    '      var lastRow4 = sheet4.getLastRow();',
    '      if (lastRow4 >= 2) {',
    '        var idVals = sheet4.getRange(2, 1, lastRow4 - 1, 1).getValues();',
    '        for (var ri = 0; ri < idVals.length; ri++) idMap[String(idVals[ri][0])] = ri + 2;',
    '      }',
    '      var newRows = [];',
    '      var upserted = 0;',
    '      for (var i = 0; i < list.length; i++) {',
    '        var item = list[i];',
    '        var iid = item.id || item.Command_ID;',
    '        if (!iid) continue;',
    '        var values = cmdToRow_(item);',
    '        if (idMap[String(iid)]) {',
    '          sheet4.getRange(idMap[String(iid)], 1, 1, HEADERS.length).setValues([values]);',
    '        } else {',
    '          newRows.push(values);',
    '          idMap[String(iid)] = lastRow4 + newRows.length;',
    '        }',
    '        upserted++;',
    '      }',
    '      if (newRows.length > 0) {',
    '        sheet4.getRange(sheet4.getLastRow() + 1, 1, newRows.length, HEADERS.length).setValues(newRows);',
    '      }',
    '      return jsonOut_({ ok: true, action: "bulkSync", count: upserted });',
    '    }',
    '',
    '    if (action === "enqueue_mission") {',
    '      var rqSheet = getResearchSheet_();',
    '      var incoming = Array.isArray(body.missions) ? body.missions : (body.mission ? [body.mission] : []);',
    '      if (incoming.length > 25) incoming = incoming.slice(0, 25);',
    '      var existingDedup = {};',
    '      var existingIds = {};',
    '      var rqLast = rqSheet.getLastRow();',
    '      if (rqLast >= 2) {',
    '        var existingCols = rqSheet.getRange(2, 1, rqLast - 1, 4).getValues();',
    '        for (var eIdx = 0; eIdx < existingCols.length; eIdx++) {',
    '          if (existingCols[eIdx][0]) existingIds[String(existingCols[eIdx][0])] = true;',
    '          if (existingCols[eIdx][3]) existingDedup[String(existingCols[eIdx][3])] = true;',
    '        }',
    '      }',
    '      var toAppend = [];',
    '      var skipped = 0;',
    '      for (var mi = 0; mi < incoming.length; mi++) {',
    '        var m = incoming[mi] || {};',
    '        var mid = String(m.mission_id || m.Mission_ID || m.id || "");',
    '        var dKey = String(m.dedup_key || m.Dedup_Key || "");',
    '        if (!mid) { skipped++; continue; }',
    '        if (existingIds[mid] || (dKey && existingDedup[dKey])) { skipped++; continue; }',
    '        toAppend.push(missionToRow_(m));',
    '        existingIds[mid] = true;',
    '        if (dKey) existingDedup[dKey] = true;',
    '      }',
    '      if (toAppend.length > 0) {',
    '        rqSheet.getRange(rqSheet.getLastRow() + 1, 1, toAppend.length, RESEARCH_HEADERS.length).setValues(toAppend);',
    '      }',
    '      return jsonOut_({ ok: true, action: "enqueue_mission", enqueued: toAppend.length, skipped: skipped });',
    '    }',
    '',
    '    if (action === "list_queue") {',
    '      var rqListSheet = getResearchSheet_();',
    '      var rqRows = listResearchRows_(rqListSheet);',
    '      return jsonOut_({ ok: true, action: "list_queue", missions: rqRows, count: rqRows.length });',
    '    }',
    '',
    '    if (action === "update_mission_status") {',
    '      var rqUpSheet = getResearchSheet_();',
    '      var targetMid = body.mission_id || body.Mission_ID || body.id;',
    '      if (!targetMid) return jsonOut_({ ok: false, error: "Missing mission_id" });',
    '      var mRow = findRowById_(rqUpSheet, targetMid);',
    '      if (mRow < 0) return jsonOut_({ ok: false, error: "Mission not found", mission_id: String(targetMid) });',
    '      var mVals = rqUpSheet.getRange(mRow, 1, 1, RESEARCH_HEADERS.length).getValues()[0];',
    '      mVals[2] = sanitizeCell_(new Date().toISOString()); // Updated_At',
    '      if (body.status !== undefined) mVals[13] = sanitizeCell_(body.status);',
    '      if (body.priority !== undefined) mVals[14] = sanitizeCell_(body.priority);',
    '      if (body.query_and_context !== undefined) mVals[15] = sanitizeCell_(body.query_and_context);',
    '      rqUpSheet.getRange(mRow, 1, 1, RESEARCH_HEADERS.length).setValues([mVals]);',
    '      return jsonOut_({ ok: true, action: "update_mission_status", mission_id: String(targetMid) });',
    '    }',
    '',
    '    if (action === "push_intel") {',
    '      var iSheet = getIntelSheet_();',
    '      var cSheet = getChunksSheet_();',
    '      var dossiers = Array.isArray(body.dossiers) ? body.dossiers : (Array.isArray(body.intel) ? body.intel : (body.dossier ? [body.dossier] : (body.intel ? [body.intel] : [])));',
    '      var pushed = 0;',
    '      var quarantined = 0;',
    '      var newIntelRows = [];',
    '      var newChunkRows = [];',
    '      var existingIntelMap = {};',
    '      var iLast = iSheet.getLastRow();',
    '      if (iLast >= 2) {',
    '        var iIds = iSheet.getRange(2, 1, iLast - 1, 1).getValues();',
    '        for (var ii = 0; ii < iIds.length; ii++) existingIntelMap[String(iIds[ii][0])] = ii + 2;',
    '      }',
    '      for (var di = 0; di < dossiers.length; di++) {',
    '        var d = dossiers[di] || {};',
    '        var idVal = String(d.intel_id || d.Intel_ID || d.id || "");',
    '        if (!idVal) continue;',
    '        var payloadStr = typeof d.payload_json === "string" ? d.payload_json : (typeof d.Payload_JSON === "string" ? d.Payload_JSON : JSON.stringify(d.payload || d));',
    '        var titleStr = String(d.title || d.Title || "");',
    '        var summaryStr = String(d.summary_text || d.Summary_Text || "");',
    '        var uriStr = String(d.source_uri || d.Source_URI || "");',
    '        var statusStr = String(d.status || d.Status || "NEW");',
    '        if (hasPromptInjection_(titleStr + "\\n" + summaryStr + "\\n" + uriStr + "\\n" + payloadStr)) {',
    '          statusStr = "QUARANTINED";',
    '          quarantined++;',
    '        }',
    '        var chunkCount = 1;',
    '        var inlinePayload = payloadStr;',
    '        deleteChunksForIntel_(cSheet, idVal);',
    '        if (payloadStr.length > SAFE_CELL_MAX) {',
    '          var parts = [];',
    '          for (var pos = 0; pos < payloadStr.length; pos += SAFE_CELL_MAX) {',
    '            parts.push(payloadStr.slice(pos, pos + SAFE_CELL_MAX));',
    '          }',
    '          chunkCount = parts.length;',
    '          inlinePayload = "";',
    '          for (var ci = 0; ci < parts.length; ci++) {',
    '            newChunkRows.push([sanitizeCell_(idVal), ci, chunkCount, sanitizeCell_(parts[ci])]);',
    '          }',
    '        }',
    '        var pId = d.p_id || d.P_ID || "";',
    '        var lId = d.l_id || d.L_ID || "";',
    '        var row = [',
    '          sanitizeCell_(idVal),',
    '          sanitizeCell_(d.mission_id || d.Mission_ID || ""),',
    '          sanitizeCell_(d.created_at || d.Created_At || new Date().toISOString()),',
    '          sanitizeCell_(d.origin_engine || d.Origin_Engine || ""),',
    '          sanitizeCell_(d.target_type || d.Target_Type || ""),',
    '          sanitizeCell_(d.section || d.Section || ""),',
    '          sanitizeCell_(pId),',
    '          sanitizeCell_(extractHash_(pId, d.p_hash || d.P_Hash)),',
    '          sanitizeCell_(lId),',
    '          sanitizeCell_(extractHash_(lId, d.l_hash || d.L_Hash)),',
    '          sanitizeCell_(d.model_term || d.Model_Term || ""),',
    '          sanitizeCell_(d.intel_kind || d.Intel_Kind || ""),',
    '          sanitizeCell_(d.verdict || d.Verdict || ""),',
    '          sanitizeCell_(d.severity_or_score !== undefined ? d.severity_or_score : (d.Severity_Or_Score !== undefined ? d.Severity_Or_Score : "")),',
    '          sanitizeCell_(titleStr),',
    '          sanitizeCell_(summaryStr),',
    '          sanitizeCell_(uriStr),',
    '          sanitizeCell_(d.source_verified_at || d.Source_Verified_At || ""),',
    '          sanitizeCell_(d.doi_or_isbn || d.DOI_Or_ISBN || ""),',
    '          chunkCount,',
    '          sanitizeCell_(inlinePayload),',
    '          sanitizeCell_(statusStr),',
    '          sanitizeCell_(d.linked_command_id || d.Linked_Command_ID || "")',
    '        ];',
    '        if (existingIntelMap[idVal]) {',
    '          iSheet.getRange(existingIntelMap[idVal], 1, 1, INTEL_HEADERS.length).setValues([row]);',
    '        } else {',
    '          newIntelRows.push(row);',
    '          existingIntelMap[idVal] = iLast + newIntelRows.length;',
    '        }',
    '        pushed++;',
    '      }',
    '      if (newIntelRows.length > 0) {',
    '        iSheet.getRange(iSheet.getLastRow() + 1, 1, newIntelRows.length, INTEL_HEADERS.length).setValues(newIntelRows);',
    '      }',
    '      if (newChunkRows.length > 0) {',
    '        cSheet.getRange(cSheet.getLastRow() + 1, 1, newChunkRows.length, CHUNKS_HEADERS.length).setValues(newChunkRows);',
    '      }',
    '      return jsonOut_({ ok: true, action: "push_intel", pushed: pushed, quarantined: quarantined });',
    '    }',
    '',
    '    if (action === "pull_intel") {',
    '      var piSheet = getIntelSheet_();',
    '      var pcSheet = getChunksSheet_();',
    '      var piInc = body.include_payload === true || String(body.include_payload || "") === "1";',
    '      var piId = body.intel_id ? String(body.intel_id) : "";',
    '      var piRows = listIntelRows_(piSheet, pcSheet, piInc, piId);',
    '      return jsonOut_({ ok: true, action: "pull_intel", intel: piRows, count: piRows.length });',
    '    }',
    '',
    '    if (action === "update_intel_status") {',
    '      var uiSheet = getIntelSheet_();',
    '      var targetIntelId = body.intel_id || body.Intel_ID || body.id;',
    '      if (!targetIntelId) return jsonOut_({ ok: false, error: "Missing intel_id" });',
    '      var iRow = findRowById_(uiSheet, targetIntelId);',
    '      if (iRow < 0) return jsonOut_({ ok: false, error: "Intel not found", intel_id: String(targetIntelId) });',
    '      var rowVals = uiSheet.getRange(iRow, 1, 1, INTEL_HEADERS.length).getValues()[0];',
    '      if (body.status !== undefined) rowVals[21] = sanitizeCell_(body.status);',
    '      if (body.linked_command_id !== undefined) rowVals[22] = sanitizeCell_(body.linked_command_id);',
    '      uiSheet.getRange(iRow, 1, 1, INTEL_HEADERS.length).setValues([rowVals]);',
    '      return jsonOut_({ ok: true, action: "update_intel_status", intel_id: String(targetIntelId) });',
    '    }',
    '',
    '    if (action === "verify_urls") {',
    '      var urls = Array.isArray(body.urls) ? body.urls.slice(0, 25) : [];',
    '      var reqs = [];',
    '      var validIdx = [];',
    '      var results = new Array(urls.length);',
    '      for (var ui = 0; ui < urls.length; ui++) {',
    '        var u = String(urls[ui] || "").trim();',
    '        if (!/^https?:\\/\\//i.test(u)) {',
    '          results[ui] = { url: u, status: 0, ok: false, error: "Invalid URL scheme" };',
    '          continue;',
    '        }',
    '        reqs.push({ url: u, method: "get", muteHttpExceptions: true, followRedirects: true });',
    '        validIdx.push(ui);',
    '      }',
    '      if (reqs.length > 0) {',
    '        var resps = UrlFetchApp.fetchAll(reqs);',
    '        for (var vi = 0; vi < resps.length; vi++) {',
    '          var slot = validIdx[vi];',
    '          var code = resps[vi].getResponseCode();',
    '          results[slot] = { url: String(urls[slot]).trim(), status: code, ok: code >= 200 && code < 400 };',
    '        }',
    '      }',
    '      return jsonOut_({ ok: true, action: "verify_urls", results: results });',
    '    }',
    '',
    '    /* ===================== Work Mode: User Commands ===================== */',
    '    if (action === "append_user_command") {',
    '      var uCmd = body.command || {};',
    '      var uCid = uCmd.id || uCmd.Command_ID;',
    '      if (!uCid) return jsonOut_({ ok: false, error: "Missing Command_ID" });',
    '      if (isUserCmdVoiceLocked_(uCmd) && USER_CMD_LOCKED_ACTIONS.indexOf(String(uCmd.action || uCmd.Action || "COMMENT").toUpperCase()) < 0) {',
    '        return jsonOut_(undoUserCmdRow_(uCmd));',
    '      }',
    '      var uSheet = getUserCmdsSheet_();',
    '      var uRow = findRowById_(uSheet, uCid);',
    '      var uData = userCmdToRow_(uCmd);',
    '      if (uRow > 0) {',
    '        uSheet.getRange(uRow, 1, 1, USER_CMDS_HEADERS.length).setValues([uData]);',
    '      } else {',
    '        uSheet.getRange(uSheet.getLastRow() + 1, 1, 1, USER_CMDS_HEADERS.length).setValues([uData]);',
    '      }',
    '      return jsonOut_({ ok: true, action: "append_user_command", id: String(uCid) });',
    '    }',
    '',
    '    if (action === "bulk_user_commands") {',
    '      var ubSheet = getUserCmdsSheet_();',
    '      var ubList = Array.isArray(body.commands) ? body.commands : [];',
    '      var ubIdMap = {};',
    '      var ubLast = ubSheet.getLastRow();',
    '      if (ubLast >= 2) {',
    '        var ubIds = ubSheet.getRange(2, 1, ubLast - 1, 1).getValues();',
    '        for (var ubi = 0; ubi < ubIds.length; ubi++) ubIdMap[String(ubIds[ubi][0])] = ubi + 2;',
    '      }',
    '      var ubNew = [];',
    '      var ubUpserted = 0;',
    '      var ubRejected = 0;',
    '      for (var uci = 0; uci < ubList.length; uci++) {',
    '        var ubCmd = ubList[uci] || {};',
    '        var ubCid = ubCmd.id || ubCmd.Command_ID;',
    '        if (!ubCid) continue;',
    '        if (isUserCmdVoiceLocked_(ubCmd) && USER_CMD_LOCKED_ACTIONS.indexOf(String(ubCmd.action || ubCmd.Action || "COMMENT").toUpperCase()) < 0) {',
    '          ubRejected++;',
    '          continue;',
    '        }',
    '        var ubVals = userCmdToRow_(ubCmd);',
    '        if (ubIdMap[String(ubCid)]) {',
    '          ubSheet.getRange(ubIdMap[String(ubCid)], 1, 1, USER_CMDS_HEADERS.length).setValues([ubVals]);',
    '        } else {',
    '          ubNew.push(ubVals);',
    '          ubIdMap[String(ubCid)] = ubLast + ubNew.length;',
    '        }',
    '        ubUpserted++;',
    '      }',
    '      if (ubNew.length > 0) {',
    '        ubSheet.getRange(ubSheet.getLastRow() + 1, 1, ubNew.length, USER_CMDS_HEADERS.length).setValues(ubNew);',
    '      }',
    '      return jsonOut_({ ok: true, action: "bulk_user_commands", count: ubUpserted, rejected: ubRejected });',
    '    }',
    '',
    '    if (action === "delete_user_command") {',
    '      var udId = body.id || body.Command_ID;',
    '      if (!udId) return jsonOut_({ ok: false, error: "Missing id" });',
    '      var udSheet = getUserCmdsSheet_();',
    '      var udRow = findRowById_(udSheet, udId);',
    '      if (udRow > 0) {',
    '        udSheet.deleteRow(udRow);',
    '        return jsonOut_({ ok: true, action: "delete_user_command", id: String(udId), deleted: true });',
    '      }',
    '      return jsonOut_({ ok: true, action: "delete_user_command", id: String(udId), deleted: false });',
    '    }',
    '',
    '    if (action === "list_user_commands") {',
    '      var ulSheet = getUserCmdsSheet_();',
    '      var ulRows = listUserCmdRows_(ulSheet);',
    '      return jsonOut_({ ok: true, action: "list_user_commands", commands: ulRows, count: ulRows.length });',
    '    }',
    '',
    '    return jsonOut_({ ok: false, error: "Unknown action: " + action });',
    '  } catch (err) {',
    '    return jsonOut_({ ok: false, error: String(err) });',
    '  } finally {',
    '    lock.releaseLock();',
    '  }',
    '}'
  ].join('\n');

  /* -------------------------------------------------------------------------- */
  /*  Utilities                                                                 */
  /* -------------------------------------------------------------------------- */
  function clone(obj) {
    try {
      return JSON.parse(JSON.stringify(obj));
    } catch (_e) {
      return obj;
    }
  }

  function safeStorageGet(key) {
    try {
      if (typeof global.localStorage !== 'undefined' && global.localStorage) {
        return global.localStorage.getItem(key);
      }
    } catch (_e) {}
    return Object.prototype.hasOwnProperty.call(memoryStorage, key)
      ? memoryStorage[key]
      : null;
  }

  function safeStorageSet(key, val) {
    try {
      if (typeof global.localStorage !== 'undefined' && global.localStorage) {
        global.localStorage.setItem(key, val);
        return true;
      }
    } catch (_e) {}
    memoryStorage[key] = String(val);
    return false;
  }

  function loadConfig() {
    var raw = safeStorageGet(STORAGE_CFG_KEY);
    if (!raw) return clone(DEFAULT_CONFIG);
    try {
      var parsed = JSON.parse(raw);
      return Object.assign(clone(DEFAULT_CONFIG), parsed || {});
    } catch (_e) {
      return clone(DEFAULT_CONFIG);
    }
  }

  function saveConfig() {
    safeStorageSet(STORAGE_CFG_KEY, JSON.stringify(state.config));
  }

  function loadArrayFromStorage(key) {
    var raw = safeStorageGet(key);
    if (!raw) return [];
    try {
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_e) {
      return [];
    }
  }

  function loadQueue() {
    return loadArrayFromStorage(STORAGE_QUEUE_KEY);
  }

  function saveQueue() {
    safeStorageSet(STORAGE_QUEUE_KEY, JSON.stringify(state.queue));
  }

  function loadUserQueue() {
    return loadArrayFromStorage(STORAGE_USER_CMD_QUEUE_KEY);
  }

  function saveUserQueue() {
    safeStorageSet(STORAGE_USER_CMD_QUEUE_KEY, JSON.stringify(state.userQueue));
  }

  function loadResearchQueue() {
    return loadArrayFromStorage(STORAGE_RESEARCH_QUEUE_KEY);
  }

  function saveResearchQueue() {
    safeStorageSet(STORAGE_RESEARCH_QUEUE_KEY, JSON.stringify(state.researchQueue));
  }

  function loadIntelMeta() {
    return loadArrayFromStorage(STORAGE_INTEL_META_KEY);
  }

  function saveIntelMeta() {
    // Strictly keep Payload_JSON out of localStorage
    var compact = state.intelMeta.map(function (item) {
      var copy = Object.assign({}, item);
      delete copy.Payload_JSON;
      delete copy.payload_json;
      delete copy.payload;
      return copy;
    });
    safeStorageSet(STORAGE_INTEL_META_KEY, JSON.stringify(compact));
  }

  function generateId(prefix) {
    var pfx = prefix || 'CMD';
    var ts = Date.now().toString(36).toUpperCase();
    var rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
    return pfx + '-' + ts + '-' + rnd;
  }

  function fnv1aHex(str) {
    var h = 0x811c9dc5;
    var s = String(str || '');
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return ('00000000' + (h >>> 0).toString(16)).slice(-8).toUpperCase();
  }

  function computeDedupKey(m) {
    var parts = [
      m.mission_type || m.Mission_Type || '',
      m.target_type || m.Target_Type || '',
      m.section || m.Section || '',
      m.p_hash || m.P_Hash || extractIdHash(m.p_id || m.P_ID),
      m.l_hash || m.L_Hash || extractIdHash(m.l_id || m.L_ID),
      m.model_term || m.Model_Term || '',
      m.query_and_context || m.Query_And_Context || ''
    ].map(function (p) {
      return String(p).trim().toLowerCase().replace(/\s+/g, ' ');
    }).join('|');
    return 'DK-' + fnv1aHex(parts);
  }

  function extractIdHash(idStr, explicitHash) {
    if (explicitHash) return String(explicitHash);
    var s = String(idStr || '');
    return s.indexOf('-') > -1 ? s.split('-').pop() : '';
  }

  function hasPromptInjection(text) {
    var s = String(text || '');
    for (var i = 0; i < INJECTION_REGEXES.length; i++) {
      if (INJECTION_REGEXES[i].test(s)) return true;
    }
    return false;
  }

  function escapeHtml(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function byteLength(str) {
    var s = String(str || '');
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(s).length;
    }
    return unescape(encodeURIComponent(s)).length;
  }

  function normalizeCommand(raw, defaultSyncState) {
    var src = raw || {};
    var id = String(src.id || src.Command_ID || generateId('CMD'));
    var createdAt = String(src.created_at || src.Created_At || new Date().toISOString());
    var voiceRaw = src.voice_locked !== undefined ? src.voice_locked : src.Voice_Locked;
    var voiceLocked = voiceRaw === true || String(voiceRaw).toLowerCase() === 'true';
    var pId = String(src.p_id || src.P_ID || '');
    var lId = String(src.l_id || src.L_ID || '');
    var pHash = extractIdHash(pId, src.p_hash || src.P_Hash);
    var lHash = extractIdHash(lId, src.l_hash || src.L_Hash);

    return {
      id: id,
      Command_ID: id,
      created_at: createdAt,
      Created_At: createdAt,
      target_type: String(src.target_type || src.Target_Type || ''),
      Target_Type: String(src.target_type || src.Target_Type || ''),
      section: String(src.section || src.Section || ''),
      Section: String(src.section || src.Section || ''),
      p_id: pId,
      P_ID: pId,
      p_hash: pHash,
      P_Hash: pHash,
      l_id: lId,
      L_ID: lId,
      l_hash: lHash,
      L_Hash: lHash,
      voice_locked: voiceLocked,
      Voice_Locked: voiceLocked,
      intent: String(src.intent || src.Intent || ''),
      Intent: String(src.intent || src.Intent || ''),
      status: String(src.status || src.Status || 'PENDING'),
      Status: String(src.status || src.Status || 'PENDING'),
      command_text: String(src.command_text || src.Command_Text || src.text || ''),
      Command_Text: String(src.command_text || src.Command_Text || src.text || ''),
      target_excerpt: String(src.target_excerpt || src.Target_Excerpt || src.excerpt || ''),
      Target_Excerpt: String(src.target_excerpt || src.Target_Excerpt || src.excerpt || ''),
      blast_radius: String(src.blast_radius || src.Blast_Radius || ''),
      Blast_Radius: String(src.blast_radius || src.Blast_Radius || ''),
      updated_at: src.updated_at || new Date().toISOString(),
      sync_state: src.sync_state || defaultSyncState || 'local_only',
      sync_error: src.sync_error || ''
    };
  }

  /**
   * Normalize a Work Mode "User Command" (destined for the "User Commands" sheet tab).
   * Voice-locked policy is enforced conservatively here too: a voice-locked target
   * can only carry ENDNOTE_ADD, FRAME_APPEND, FACT_CHECK, or COMMENT.
   */
  var USER_LOCKED_ACTIONS = ['ENDNOTE_ADD', 'FRAME_APPEND', 'FACT_CHECK', 'COMMENT'];
  var USER_ALL_ACTIONS = ['REWRITE', 'REPLACE', 'INSERT_AFTER', 'CUT', 'ENDNOTE_ADD', 'FRAME_APPEND', 'FACT_CHECK', 'COMMENT'];

  function normalizeUserCommand(raw, defaultSyncState) {
    var src = raw || {};
    var now = new Date().toISOString();
    var id = String(src.id || src.Command_ID || generateId('UCMD'));
    var createdAt = String(src.created_at || src.Created_At || now);
    var targetType = String(src.target_type || src.Target_Type || 'PARA').toUpperCase() === 'LINE' ? 'LINE' : 'PARA';
    var section = String(src.section || src.Section || '');
    var pId = String(src.p_id || src.P_ID || '');
    var lId = String(src.l_id || src.L_ID || '');
    var pHash = extractIdHash(pId, src.p_hash || src.P_Hash);
    var lHash = extractIdHash(lId, src.l_hash || src.L_Hash);
    var voiceRaw = src.voice_locked !== undefined ? src.voice_locked : src.Voice_Locked;
    var voiceLocked = voiceRaw === true || String(voiceRaw).toLowerCase() === 'true';
    var action = String(src.action || src.Action || (targetType === 'LINE' ? 'REWRITE' : 'COMMENT')).toUpperCase().replace(/[\s-]+/g, '_');
    if (USER_ALL_ACTIONS.indexOf(action) < 0) action = 'COMMENT';
    if (voiceLocked && USER_LOCKED_ACTIONS.indexOf(action) < 0) {
      action = targetType === 'LINE' ? 'COMMENT' : 'FRAME_APPEND';
    }
    var status = String(src.status || src.Status || 'QUEUED').toUpperCase();
    if (status !== 'QUEUED') status = 'QUEUED';
    var syncRaw = String(src.sync_state || defaultSyncState || 'local_only');
    var syncState = (syncRaw === 'synced' || syncRaw === 'pending_sync' || syncRaw === 'error') ? syncRaw : 'local_only';
    var commandText = String(src.command_text || src.Command_Text || '');
    var targetExcerpt = String(src.target_excerpt || src.Target_Excerpt || '');
    return {
      id: id,
      Command_ID: id,
      created_at: createdAt,
      Created_At: createdAt,
      target_type: targetType,
      Target_Type: targetType,
      section: section,
      Section: section,
      p_id: pId,
      P_ID: pId,
      p_hash: pHash,
      P_Hash: pHash,
      l_id: lId,
      L_ID: lId,
      l_hash: lHash,
      L_Hash: lHash,
      voice_locked: voiceLocked,
      Voice_Locked: voiceLocked,
      action: action,
      Action: action,
      status: status,
      Status: status,
      command_text: commandText,
      Command_Text: commandText,
      target_excerpt: targetExcerpt,
      Target_Excerpt: targetExcerpt,
      updated_at: now,
      sync_state: syncState,
      sync_error: String(src.sync_error || '')
    };
  }

  function normalizeMission(raw, defaultSyncState) {
    var src = raw || {};
    var now = new Date().toISOString();
    var id = String(src.mission_id || src.Mission_ID || src.id || generateId('MSN'));
    var pId = String(src.p_id || src.P_ID || '');
    var lId = String(src.l_id || src.L_ID || '');
    var pHash = extractIdHash(pId, src.p_hash || src.P_Hash);
    var lHash = extractIdHash(lId, src.l_hash || src.L_Hash);
    var voiceRaw = src.voice_locked !== undefined ? src.voice_locked : src.Voice_Locked;
    var voiceLocked = voiceRaw === true || String(voiceRaw).toLowerCase() === 'true';
    var dedupKey = String(src.dedup_key || src.Dedup_Key || '');
    var missionType = String(src.mission_type || src.Mission_Type || 'FACT_CHECK');
    var targetType = String(src.target_type || src.Target_Type || '');
    var section = String(src.section || src.Section || '');
    var modelTerm = String(src.model_term || src.Model_Term || '');
    var status = String(src.status || src.Status || 'QUEUED');
    var priority = String(src.priority || src.Priority || 'NORMAL');
    var queryAndContext = String(src.query_and_context || src.Query_And_Context || src.query || '');
    if (!dedupKey) {
      dedupKey = computeDedupKey({
        mission_type: missionType,
        target_type: targetType,
        section: section,
        p_hash: pHash,
        l_hash: lHash,
        model_term: modelTerm,
        query_and_context: queryAndContext
      });
    }
    return {
      mission_id: id,
      Mission_ID: id,
      created_at: String(src.created_at || src.Created_At || now),
      Created_At: String(src.created_at || src.Created_At || now),
      updated_at: String(src.updated_at || src.Updated_At || now),
      Updated_At: String(src.updated_at || src.Updated_At || now),
      dedup_key: dedupKey,
      Dedup_Key: dedupKey,
      mission_type: missionType,
      Mission_Type: missionType,
      target_type: targetType,
      Target_Type: targetType,
      section: section,
      Section: section,
      p_id: pId,
      P_ID: pId,
      p_hash: pHash,
      P_Hash: pHash,
      l_id: lId,
      L_ID: lId,
      l_hash: lHash,
      L_Hash: lHash,
      model_term: modelTerm,
      Model_Term: modelTerm,
      voice_locked: voiceLocked,
      Voice_Locked: voiceLocked,
      status: status,
      Status: status,
      priority: priority,
      Priority: priority,
      query_and_context: queryAndContext,
      Query_And_Context: queryAndContext,
      sync_state: src.sync_state || defaultSyncState || 'local_only'
    };
  }

  function normalizeIntelMeta(raw) {
    var src = raw || {};
    var now = new Date().toISOString();
    var id = String(src.intel_id || src.Intel_ID || src.id || generateId('INT'));
    var pId = String(src.p_id || src.P_ID || '');
    var lId = String(src.l_id || src.L_ID || '');
    var pHash = extractIdHash(pId, src.p_hash || src.P_Hash);
    var lHash = extractIdHash(lId, src.l_hash || src.L_Hash);
    var title = String(src.title || src.Title || '');
    var summary = String(src.summary_text || src.Summary_Text || '');
    var uri = String(src.source_uri || src.Source_URI || '');
    var status = String(src.status || src.Status || 'NEW');
    var payloadRaw = src.payload_json !== undefined ? src.payload_json : (src.Payload_JSON !== undefined ? src.Payload_JSON : (src.payload !== undefined ? src.payload : ''));
    var payloadStr = typeof payloadRaw === 'string' ? payloadRaw : (payloadRaw ? JSON.stringify(payloadRaw) : '');
    if (hasPromptInjection(title + '\n' + summary + '\n' + uri + '\n' + payloadStr)) {
      status = 'QUARANTINED';
    }
    var chunkCount = Number(src.chunk_count || src.Chunk_Count || (payloadStr.length > SAFE_CELL_MAX ? Math.ceil(payloadStr.length / SAFE_CELL_MAX) : 1));
    return {
      meta: {
        intel_id: id,
        Intel_ID: id,
        mission_id: String(src.mission_id || src.Mission_ID || ''),
        Mission_ID: String(src.mission_id || src.Mission_ID || ''),
        created_at: String(src.created_at || src.Created_At || now),
        Created_At: String(src.created_at || src.Created_At || now),
        origin_engine: String(src.origin_engine || src.Origin_Engine || ''),
        Origin_Engine: String(src.origin_engine || src.Origin_Engine || ''),
        target_type: String(src.target_type || src.Target_Type || ''),
        Target_Type: String(src.target_type || src.Target_Type || ''),
        section: String(src.section || src.Section || ''),
        Section: String(src.section || src.Section || ''),
        p_id: pId,
        P_ID: pId,
        p_hash: pHash,
        P_Hash: pHash,
        l_id: lId,
        L_ID: lId,
        l_hash: lHash,
        L_Hash: lHash,
        model_term: String(src.model_term || src.Model_Term || ''),
        Model_Term: String(src.model_term || src.Model_Term || ''),
        intel_kind: String(src.intel_kind || src.Intel_Kind || ''),
        Intel_Kind: String(src.intel_kind || src.Intel_Kind || ''),
        verdict: String(src.verdict || src.Verdict || ''),
        Verdict: String(src.verdict || src.Verdict || ''),
        severity_or_score: src.severity_or_score !== undefined ? src.severity_or_score : (src.Severity_Or_Score !== undefined ? src.Severity_Or_Score : ''),
        Severity_Or_Score: src.severity_or_score !== undefined ? src.severity_or_score : (src.Severity_Or_Score !== undefined ? src.Severity_Or_Score : ''),
        title: title,
        Title: title,
        summary_text: summary,
        Summary_Text: summary,
        source_uri: uri,
        Source_URI: uri,
        source_verified_at: String(src.source_verified_at || src.Source_Verified_At || ''),
        Source_Verified_At: String(src.source_verified_at || src.Source_Verified_At || ''),
        doi_or_isbn: String(src.doi_or_isbn || src.DOI_Or_ISBN || ''),
        DOI_Or_ISBN: String(src.doi_or_isbn || src.DOI_Or_ISBN || ''),
        chunk_count: chunkCount,
        Chunk_Count: chunkCount,
        status: status,
        Status: status,
        linked_command_id: String(src.linked_command_id || src.Linked_Command_ID || ''),
        Linked_Command_ID: String(src.linked_command_id || src.Linked_Command_ID || ''),
        has_local_payload: !!payloadStr
      },
      payloadStr: payloadStr
    };
  }

  /* -------------------------------------------------------------------------- */
  /*  IndexedDB Dossier Cache (`antiphilosophy_intel_v1`, 20 MB LRU eviction)   */
  /* -------------------------------------------------------------------------- */
  function openIdb() {
    if (idbHandlePromise) return idbHandlePromise;
    idbHandlePromise = new Promise(function (resolve) {
      if (typeof global.indexedDB === 'undefined' || !global.indexedDB) {
        resolve(null);
        return;
      }
      try {
        var req = global.indexedDB.open(IDB_NAME, IDB_VERSION);
        req.onupgradeneeded = function (ev) {
          var db = ev.target.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            var store = db.createObjectStore(IDB_STORE, { keyPath: 'intel_id' });
            store.createIndex('last_accessed_at', 'last_accessed_at', { unique: false });
          }
        };
        req.onsuccess = function (ev) {
          resolve(ev.target.result);
        };
        req.onerror = function () {
          resolve(null);
        };
      } catch (_e) {
        resolve(null);
      }
    });
    return idbHandlePromise;
  }

  function evictMemoryDossiers() {
    var keys = Object.keys(memoryDossiers);
    var total = 0;
    for (var i = 0; i < keys.length; i++) total += memoryDossiers[keys[i]].size_bytes || 0;
    if (total <= MAX_IDB_BYTES) return;
    keys.sort(function (a, b) {
      return (memoryDossiers[a].last_accessed_at || 0) - (memoryDossiers[b].last_accessed_at || 0);
    });
    for (var j = 0; j < keys.length && total > MAX_IDB_BYTES; j++) {
      total -= memoryDossiers[keys[j]].size_bytes || 0;
      delete memoryDossiers[keys[j]];
    }
  }

  function cachePutDossier(intelId, payloadStr) {
    var id = String(intelId);
    var str = typeof payloadStr === 'string' ? payloadStr : JSON.stringify(payloadStr || '');
    var record = {
      intel_id: id,
      payload_json: str,
      size_bytes: byteLength(str),
      last_accessed_at: Date.now()
    };
    memoryDossiers[id] = record;
    evictMemoryDossiers();

    return openIdb().then(function (db) {
      if (!db) return record;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction([IDB_STORE], 'readwrite');
          var store = tx.objectStore(IDB_STORE);
          store.put(record);

          // Enforce 20 MB LRU eviction
          var allReq = store.getAll();
          allReq.onsuccess = function () {
            var rows = Array.isArray(allReq.result) ? allReq.result : [];
            var total = 0;
            for (var i = 0; i < rows.length; i++) total += Number(rows[i].size_bytes || 0);
            if (total > MAX_IDB_BYTES) {
              rows.sort(function (a, b) { return (a.last_accessed_at || 0) - (b.last_accessed_at || 0); });
              for (var j = 0; j < rows.length && total > MAX_IDB_BYTES; j++) {
                if (rows[j].intel_id === id) continue;
                store.delete(rows[j].intel_id);
                total -= Number(rows[j].size_bytes || 0);
              }
            }
          };
          tx.oncomplete = function () { resolve(record); };
          tx.onerror = function () { resolve(record); };
        } catch (_e) {
          resolve(record);
        }
      });
    });
  }

  function cacheGetDossier(intelId) {
    var id = String(intelId);
    return openIdb().then(function (db) {
      if (!db) {
        if (memoryDossiers[id]) {
          memoryDossiers[id].last_accessed_at = Date.now();
          return memoryDossiers[id].payload_json;
        }
        return null;
      }
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction([IDB_STORE], 'readwrite');
          var store = tx.objectStore(IDB_STORE);
          var req = store.get(id);
          req.onsuccess = function () {
            if (req.result && req.result.payload_json !== undefined) {
              req.result.last_accessed_at = Date.now();
              store.put(req.result);
              resolve(req.result.payload_json);
            } else if (memoryDossiers[id]) {
              memoryDossiers[id].last_accessed_at = Date.now();
              resolve(memoryDossiers[id].payload_json);
            } else {
              resolve(null);
            }
          };
          req.onerror = function () {
            resolve(memoryDossiers[id] ? memoryDossiers[id].payload_json : null);
          };
        } catch (_e) {
          resolve(memoryDossiers[id] ? memoryDossiers[id].payload_json : null);
        }
      });
    });
  }

  function emitChange(eventType, detail) {
    var snapshot = {
      type: eventType || 'update',
      detail: detail || null,
      config: clone(state.config),
      queue: clone(state.queue),
      researchQueue: clone(state.researchQueue),
      intelMeta: clone(state.intelMeta),
      syncing: state.syncing
    };
    for (var i = 0; i < state.listeners.length; i++) {
      try {
        state.listeners[i](snapshot);
      } catch (_e) {}
    }
    if (state.modalOpen) {
      renderModalStatus();
      renderModalSummary();
      renderSchemaPill();
    }
  }

  function trimTrailingSlash(url) {
    return String(url || '').trim().replace(/\/+$/, '');
  }

  function isProviderConfigured(cfg) {
    var c = cfg || state.config;
    if (c.provider === 'sheets') return /^https?:\/\//i.test((c.sheetWebAppUrl || '').trim());
    if (c.provider === 'firebase') return /^https?:\/\//i.test((c.firebaseDbUrl || '').trim());
    if (c.provider === 'webhook') return /^https?:\/\//i.test((c.webhookUrl || '').trim());
    return false;
  }

  function safeHttpUrl(url) {
    var u = String(url || '').trim();
    if (/^https?:\/\//i.test(u)) return u;
    return '';
  }

  /* -------------------------------------------------------------------------- */
  /*  Cloud Adapters (Pure fetch, zero external SDKs)                           */
  /* -------------------------------------------------------------------------- */
  function appendGasQuery(baseUrl, params) {
    var sep = baseUrl.indexOf('?') === -1 ? '?' : '&';
    var pairs = [];
    Object.keys(params).forEach(function (k) {
      if (params[k] !== undefined && params[k] !== null && params[k] !== '') {
        pairs.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(params[k])));
      }
    });
    return baseUrl + (pairs.length ? sep + pairs.join('&') : '');
  }

  function sheetsGet(cfg, params) {
    var url = trimTrailingSlash(cfg.sheetWebAppUrl);
    if (!url) return Promise.reject(new Error('Google Sheets Web App URL is not configured.'));
    var fullParams = Object.assign({}, params || {});
    if (cfg.appsScriptToken) fullParams.token = cfg.appsScriptToken;
    var target = appendGasQuery(url, fullParams);
    return fetch(target, {
      method: 'GET',
      redirect: 'follow'
    }).then(function (res) {
      if (!res.ok) throw new Error('Sheets HTTP ' + res.status);
      return res.text().then(function (text) {
        if (/<!doctype html|<html/i.test(text)) {
          throw new Error('Apps Script returned HTML instead of JSON. Ensure deployment access is set to "Anyone".');
        }
        var data = JSON.parse(text);
        if (data && data.ok === false) {
          throw new Error(data.error || 'Apps Script GET error');
        }
        return data;
      });
    });
  }

  function sheetsPost(cfg, payload) {
    var url = trimTrailingSlash(cfg.sheetWebAppUrl);
    if (!url) return Promise.reject(new Error('Google Sheets Web App URL is not configured.'));
    var body = Object.assign({}, payload || {});
    if (cfg.appsScriptToken && !body.token) {
      body.token = cfg.appsScriptToken;
    }
    // Content-Type: text/plain;charset=utf-8 prevents CORS preflight on Apps Script
    var ctrl = (typeof AbortController === 'function') ? new AbortController() : null;
    var timeoutId = ctrl ? setTimeout(function () {
      try { ctrl.abort(); } catch (e) { /* ignore */ }
    }, 20000) : null;
    var fetchOpts = {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify(body)
    };
    if (ctrl) fetchOpts.signal = ctrl.signal;
    return fetch(url, fetchOpts).then(function (res) {
      if (timeoutId) clearTimeout(timeoutId);
      if (!res.ok) throw new Error('Sheets HTTP ' + res.status);
      return res.text().then(function (text) {
        try {
          var data = JSON.parse(text);
          if (data && data.ok === false) {
            throw new Error(data.error || 'Apps Script returned error');
          }
          return data;
        } catch (err) {
          if (/<!doctype html|<html/i.test(text)) {
            throw new Error('Apps Script returned HTML instead of JSON. Ensure deployment access is set to "Anyone".');
          }
          if (text.indexOf('{') === 0 && err && err.message) {
            throw err;
          }
          return { ok: true, raw: text };
        }
      });
    }, function (err) {
      if (timeoutId) clearTimeout(timeoutId);
      if (err && err.name === 'AbortError') {
        throw new Error('Google Sheet request timed out (20s). Check connection and retry.');
      }
      throw err;
    });
  }

  function sheetsGetList(cfg) {
    return sheetsGet(cfg, { action: 'list' }).then(function (data) {
      var rows = Array.isArray(data) ? data : (Array.isArray(data.commands) ? data.commands : []);
      return rows.map(function (r) {
        return normalizeCommand(r, 'synced');
      });
    });
  }

  function firebaseEndpoint(cfg, path) {
    var base = trimTrailingSlash(cfg.firebaseDbUrl);
    if (!base) throw new Error('Firebase Realtime Database URL is not configured.');
    var url = base + '/' + path;
    var token = String(cfg.firebaseAuthToken || '').trim();
    if (token) {
      url += (url.indexOf('?') === -1 ? '?' : '&') + 'auth=' + encodeURIComponent(token);
    }
    return url;
  }

  function firebasePutCommand(cfg, cmd) {
    var url = firebaseEndpoint(cfg, 'editorial_commands/' + encodeURIComponent(cmd.id) + '.json');
    return fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      redirect: 'follow',
      body: JSON.stringify(cmd)
    }).then(function (res) {
      if (!res.ok) throw new Error('Firebase HTTP ' + res.status);
      return res.json();
    });
  }

  function firebaseGetList(cfg) {
    var url = firebaseEndpoint(cfg, 'editorial_commands.json');
    return fetch(url, { method: 'GET', redirect: 'follow' }).then(function (res) {
      if (!res.ok) throw new Error('Firebase HTTP ' + res.status);
      return res.json().then(function (data) {
        if (!data || typeof data !== 'object') return [];
        return Object.keys(data).map(function (key) {
          var item = data[key];
          if (item && typeof item === 'object') {
            if (!item.id && !item.Command_ID) item.id = key;
            return normalizeCommand(item, 'synced');
          }
          return null;
        }).filter(Boolean);
      });
    });
  }

  function firebaseDeleteCommand(cfg, id) {
    var url = firebaseEndpoint(cfg, 'editorial_commands/' + encodeURIComponent(id) + '.json');
    return fetch(url, { method: 'DELETE', redirect: 'follow' }).then(function (res) {
      if (!res.ok) throw new Error('Firebase HTTP ' + res.status);
      return { ok: true, id: id };
    });
  }

  function webhookPost(cfg, payload) {
    var url = String(cfg.webhookUrl || '').trim();
    if (!url) return Promise.reject(new Error('Custom Webhook URL is not configured.'));
    var headers = { 'Content-Type': 'text/plain;charset=utf-8' };
    var auth = String(cfg.webhookAuthHeader || '').trim();
    if (auth) headers.Authorization = auth;
    return fetch(url, {
      method: 'POST',
      redirect: 'follow',
      headers: headers,
      body: JSON.stringify(payload)
    }).then(function (res) {
      if (!res.ok) throw new Error('Webhook HTTP ' + res.status);
      return res.text().then(function (text) {
        try {
          return text ? JSON.parse(text) : { ok: true };
        } catch (_e) {
          return { ok: true, raw: text };
        }
      });
    });
  }

  function pushSingleCommand(action, cmd, id, status) {
    var cfg = state.config;
    if (!isProviderConfigured(cfg)) {
      return Promise.resolve({ skipped: true });
    }
    if (cfg.provider === 'sheets') {
      if (action === 'append') return sheetsPost(cfg, { action: 'append', command: cmd });
      if (action === 'updateStatus') return sheetsPost(cfg, { action: 'updateStatus', id: id, status: status, command: cmd });
      if (action === 'delete') return sheetsPost(cfg, { action: 'delete', id: id });
    } else if (cfg.provider === 'firebase') {
      if (action === 'delete') return firebaseDeleteCommand(cfg, id);
      return firebasePutCommand(cfg, cmd);
    } else if (cfg.provider === 'webhook') {
      return webhookPost(cfg, {
        action: action,
        id: id || (cmd && cmd.id),
        status: status || (cmd && cmd.status),
        command: cmd || null,
        sent_at: new Date().toISOString()
      });
    }
    return Promise.resolve({ skipped: true });
  }

  function mergeCloudCommands(cloudRows) {
    var byId = {};
    var i;
    for (i = 0; i < state.queue.length; i++) {
      byId[state.queue[i].id] = state.queue[i];
    }
    var added = 0;
    var updated = 0;
    for (i = 0; i < cloudRows.length; i++) {
      var remote = cloudRows[i];
      var existing = byId[remote.id];
      if (!existing) {
        state.queue.push(remote);
        byId[remote.id] = remote;
        added++;
      } else if (existing.sync_state === 'synced' || existing.sync_state === 'local_only') {
        var idx = state.queue.indexOf(existing);
        if (idx >= 0) {
          state.queue[idx] = Object.assign({}, existing, remote, { sync_state: 'synced', sync_error: '' });
          updated++;
        }
      }
    }
    saveQueue();
    return { added: added, updated: updated, total: state.queue.length };
  }

  /* -------------------------------------------------------------------------- */
  /*  Work Mode — User Commands queue ("User Commands" sheet tab)                */
  /* -------------------------------------------------------------------------- */
  function firebasePutUserCommand(cfg, cmd) {
    var url = firebaseEndpoint(cfg, 'user_commands/' + encodeURIComponent(cmd.id) + '.json');
    return fetch(url, {
      method: 'PUT',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(cmd)
    }).then(function (res) {
      if (!res.ok) throw new Error('Firebase HTTP ' + res.status);
      return { ok: true, id: cmd.id };
    });
  }

  function firebaseDeleteUserCommand(cfg, id) {
    var url = firebaseEndpoint(cfg, 'user_commands/' + encodeURIComponent(id) + '.json');
    return fetch(url, { method: 'DELETE', redirect: 'follow' }).then(function (res) {
      if (!res.ok) throw new Error('Firebase HTTP ' + res.status);
      return { ok: true, id: id };
    });
  }

  function firebaseGetUserCommands(cfg) {
    var url = firebaseEndpoint(cfg, 'user_commands.json');
    return fetch(url, { method: 'GET', redirect: 'follow' }).then(function (res) {
      if (!res.ok) throw new Error('Firebase HTTP ' + res.status);
      return res.json().then(function (data) {
        if (!data || typeof data !== 'object') return [];
        return Object.keys(data).map(function (key) {
          var item = data[key];
          if (item && typeof item === 'object') {
            if (!item.id && !item.Command_ID) item.id = key;
            return normalizeUserCommand(item, 'synced');
          }
          return null;
        }).filter(Boolean);
      });
    });
  }

  function getUserCommands() {
    return clone(state.userQueue);
  }

  function setUserCommandSyncState(id, syncState, errMsg) {
    for (var i = 0; i < state.userQueue.length; i++) {
      if (state.userQueue[i].id === String(id)) {
        state.userQueue[i].sync_state = syncState;
        state.userQueue[i].sync_error = errMsg || '';
        saveUserQueue();
        return state.userQueue[i];
      }
    }
    return null;
  }

  function addUserCommand(cmd, opts) {
    opts = opts || {};
    var configured = isProviderConfigured();
    var normalized = normalizeUserCommand(cmd, configured ? 'pending_sync' : 'local_only');
    state.userQueue.unshift(normalized);
    saveUserQueue();
    emitChange('user_command_add', normalized);

    if (configured && state.config.autoSync && !opts.skipAutoSync) {
      pushUserCommands([normalized.id]).catch(function () { /* state already recorded + emitted */ });
    }
    return clone(normalized);
  }

  function deleteUserCommand(id) {
    var targetId = String(id);
    var idx = -1;
    for (var i = 0; i < state.userQueue.length; i++) {
      if (state.userQueue[i].id === targetId) { idx = i; break; }
    }
    if (idx < 0) return false;
    var removed = state.userQueue[idx];
    state.userQueue.splice(idx, 1);
    saveUserQueue();
    emitChange('user_command_delete', { id: targetId });

    if (isProviderConfigured() && state.config.autoSync && removed.sync_state === 'synced') {
      var cfg = state.config;
      var req = null;
      if (cfg.provider === 'sheets') req = sheetsPost(cfg, { action: 'delete_user_command', id: targetId });
      else if (cfg.provider === 'firebase') req = firebaseDeleteUserCommand(cfg, targetId);
      else if (cfg.provider === 'webhook') req = webhookPost(cfg, { action: 'delete_user_command', id: targetId, sent_at: new Date().toISOString() });
      if (req && typeof req.catch === 'function') req.catch(function () { /* remote cleanup is best-effort */ });
    }
    return true;
  }

  function pushUserCommands(ids) {
    var cfg = state.config;
    if (!isProviderConfigured(cfg)) {
      return Promise.resolve({ ok: false, skipped: true, reason: 'No cloud backend configured.', pending: state.userQueue.filter(function (c) { return c.sync_state !== 'synced'; }).length });
    }
    if (state.userPushing) {
      return Promise.resolve({ ok: false, skipped: true, reason: 'User command push already in progress.' });
    }
    var targets;
    if (Object.prototype.toString.call(ids) === '[object Array]' && ids.length) {
      var idSet = {};
      for (var k = 0; k < ids.length; k++) idSet[String(ids[k])] = true;
      targets = state.userQueue.filter(function (c) { return idSet[c.id]; });
    } else {
      targets = state.userQueue.filter(function (c) { return c.sync_state !== 'synced'; });
    }
    if (!targets.length) return Promise.resolve({ ok: true, count: 0, pending: 0 });

    state.userPushing = true;
    for (var t = 0; t < targets.length; t++) {
      targets[t].sync_state = 'pending_sync';
      targets[t].sync_error = '';
    }
    saveUserQueue();
    emitChange('user_command_pushing', { count: targets.length });

    var promise;
    if (cfg.provider === 'sheets') {
      promise = sheetsPost(cfg, { action: 'bulk_user_commands', commands: targets });
    } else if (cfg.provider === 'firebase') {
      promise = Promise.all(targets.map(function (cmd) { return firebasePutUserCommand(cfg, cmd); }));
    } else if (cfg.provider === 'webhook') {
      promise = webhookPost(cfg, { action: 'bulk_user_commands', commands: targets, sent_at: new Date().toISOString() });
    } else {
      promise = Promise.reject(new Error('Unsupported cloud provider: ' + cfg.provider));
    }

    return promise.then(function (res) {
      state.userPushing = false;
      var pending = 0;
      for (var i = 0; i < targets.length; i++) {
        var live = setUserCommandSyncState(targets[i].id, 'synced', '');
        if (!live) pending++; // deleted locally while pushing
      }
      state.config.lastSyncAt = new Date().toISOString();
      state.config.connectionStatus = 'connected';
      saveConfig();
      var summary = {
        ok: true,
        count: targets.length,
        rejected: res && typeof res.rejected === 'number' ? res.rejected : 0,
        pending: state.userQueue.filter(function (c) { return c.sync_state !== 'synced'; }).length
      };
      emitChange('user_command_push', summary);
      return summary;
    }).catch(function (err) {
      state.userPushing = false;
      var message = err && err.message ? err.message : String(err);
      for (var i = 0; i < targets.length; i++) {
        setUserCommandSyncState(targets[i].id, 'error', message);
      }
      state.config.connectionStatus = 'error';
      saveConfig();
      var fail = { ok: false, error: message, pending: state.userQueue.filter(function (c) { return c.sync_state !== 'synced'; }).length };
      emitChange('user_command_push_error', fail);
      return fail;
    });
  }

  function mergeCloudUserCommands(cloudRows) {
    var byId = {};
    var i;
    for (i = 0; i < state.userQueue.length; i++) byId[state.userQueue[i].id] = state.userQueue[i];
    var added = 0;
    var updated = 0;
    for (i = 0; i < cloudRows.length; i++) {
      var remote = normalizeUserCommand(cloudRows[i], 'synced');
      var existing = byId[remote.id];
      if (!existing) {
        state.userQueue.push(remote);
        byId[remote.id] = remote;
        added++;
      } else if (existing.sync_state === 'synced' || existing.sync_state === 'local_only') {
        var idx = state.userQueue.indexOf(existing);
        if (idx >= 0) {
          state.userQueue[idx] = Object.assign({}, remote, { created_at: remote.created_at || existing.created_at, Created_At: remote.Created_At || existing.Created_At });
          updated++;
        }
      }
    }
    saveUserQueue();
    return { added: added, updated: updated, total: state.userQueue.length };
  }

  function pullUserCommands() {
    var cfg = state.config;
    if (!isProviderConfigured(cfg)) {
      return Promise.reject(new Error('No cloud backend configured.'));
    }
    var listPromise;
    if (cfg.provider === 'sheets') {
      listPromise = sheetsGet(cfg, { action: 'list_user_commands' }).then(function (data) {
        if (data && data.ok === false) throw new Error(data.error || 'Sheets backend rejected list_user_commands');
        return data && Array.isArray(data.commands) ? data.commands : [];
      });
    } else if (cfg.provider === 'firebase') {
      listPromise = firebaseGetUserCommands(cfg);
    } else {
      return Promise.reject(new Error('Pull User Commands is supported for Google Sheets and Firebase RTDB.'));
    }
    return listPromise.then(function (rows) {
      var summary = mergeCloudUserCommands(rows);
      state.config.lastSyncAt = new Date().toISOString();
      state.config.connectionStatus = 'connected';
      saveConfig();
      emitChange('user_command_pull', summary);
      return summary;
    });
  }

  /* -------------------------------------------------------------------------- */
  /*  Public API Methods (v1.0 Backwards-Compatible + v2.0 Research Pipeline)   */
  /* -------------------------------------------------------------------------- */
  function init(opts) {
    opts = opts || {};
    state.config = loadConfig();
    if (opts.defaultSheetUrl) {
      state.config.defaultSheetUrl = String(opts.defaultSheetUrl).trim();
    }
    if (opts.sheetWebAppUrl && !state.config.sheetWebAppUrl) {
      state.config.sheetWebAppUrl = String(opts.sheetWebAppUrl).trim();
    }
    if (opts.provider && !safeStorageGet(STORAGE_CFG_KEY)) {
      state.config.provider = opts.provider;
    }
    state.queue = loadQueue().map(function (c) {
      return normalizeCommand(c, c.sync_state || 'local_only');
    });
    state.userQueue = loadUserQueue().map(function (c) {
      return normalizeUserCommand(c, c.sync_state || 'local_only');
    });
    state.researchQueue = loadResearchQueue().map(function (m) {
      return normalizeMission(m, m.sync_state || 'local_only');
    });
    state.intelMeta = loadIntelMeta();
    saveConfig();
    saveQueue();
    saveUserQueue();
    saveResearchQueue();
    saveIntelMeta();
    state.initialized = true;
    emitChange('init');
    return getConfig();
  }

  function getConfig() {
    return clone(state.config);
  }

  function getQueue() {
    return clone(state.queue);
  }

  function getResearchQueue() {
    return clone(state.researchQueue);
  }

  function getIntelList() {
    return clone(state.intelMeta);
  }

  function getSchemaStatus() {
    return {
      expectedVersion: SCHEMA_VERSION,
      detectedVersion: state.config.schemaVersion || null,
      status: state.config.schemaStatus || 'unknown',
      tabs: clone(state.config.schemaTabs || []),
      lastPingAt: state.config.lastPingAt || null
    };
  }

  function onChange(fn) {
    if (typeof fn !== 'function') return function () {};
    state.listeners.push(fn);
    return function unsubscribe() {
      state.listeners = state.listeners.filter(function (item) {
        return item !== fn;
      });
    };
  }

  function setCommandSyncState(id, syncState, errMsg) {
    for (var i = 0; i < state.queue.length; i++) {
      if (state.queue[i].id === id) {
        state.queue[i].sync_state = syncState;
        state.queue[i].sync_error = errMsg || '';
        saveQueue();
        return state.queue[i];
      }
    }
    return null;
  }

  function addCommand(cmd) {
    var configured = isProviderConfigured();
    var normalized = normalizeCommand(cmd, configured ? 'pending_sync' : 'local_only');
    state.queue.unshift(normalized);
    saveQueue();
    emitChange('add', normalized);

    if (configured && state.config.autoSync) {
      pushSingleCommand('append', normalized, normalized.id, normalized.status)
        .then(function (res) {
          if (res && res.skipped) return;
          setCommandSyncState(normalized.id, 'synced', '');
          state.config.lastSyncAt = new Date().toISOString();
          state.config.connectionStatus = 'connected';
          saveConfig();
          emitChange('sync', normalized);
        })
        .catch(function (err) {
          setCommandSyncState(normalized.id, 'error', err.message || String(err));
          emitChange('error', { id: normalized.id, error: err.message || String(err) });
        });
    }
    return clone(normalized);
  }

  function updateCommand(id, patch) {
    var idx = -1;
    for (var i = 0; i < state.queue.length; i++) {
      if (state.queue[i].id === String(id)) {
        idx = i;
        break;
      }
    }
    if (idx < 0) return null;

    var configured = isProviderConfigured();
    var merged = Object.assign({}, state.queue[idx], patch || {}, {
      id: String(id),
      updated_at: new Date().toISOString(),
      sync_state: configured ? 'pending_sync' : 'local_only',
      sync_error: ''
    });
    var normalized = normalizeCommand(merged, merged.sync_state);
    state.queue[idx] = normalized;
    saveQueue();
    emitChange('update', normalized);

    if (configured && state.config.autoSync) {
      pushSingleCommand('updateStatus', normalized, normalized.id, normalized.status)
        .then(function (res) {
          if (res && res.skipped) return;
          setCommandSyncState(normalized.id, 'synced', '');
          state.config.lastSyncAt = new Date().toISOString();
          state.config.connectionStatus = 'connected';
          saveConfig();
          emitChange('sync', normalized);
        })
        .catch(function (err) {
          setCommandSyncState(normalized.id, 'error', err.message || String(err));
          emitChange('error', { id: normalized.id, error: err.message || String(err) });
        });
    }
    return clone(normalized);
  }

  function deleteCommand(id) {
    var targetId = String(id);
    var existed = state.queue.some(function (c) { return c.id === targetId; });
    state.queue = state.queue.filter(function (c) { return c.id !== targetId; });
    saveQueue();
    emitChange('delete', { id: targetId, existed: existed });

    if (isProviderConfigured() && state.config.autoSync) {
      pushSingleCommand('delete', null, targetId)
        .then(function () {
          state.config.lastSyncAt = new Date().toISOString();
          saveConfig();
          emitChange('sync', { id: targetId, deleted: true });
        })
        .catch(function (err) {
          emitChange('error', { id: targetId, error: err.message || String(err) });
        });
    }
    return existed;
  }

  function syncAll() {
    var cfg = state.config;
    if (!isProviderConfigured(cfg)) {
      return Promise.resolve({ ok: false, skipped: true, reason: 'No cloud backend configured.' });
    }
    if (state.syncing) {
      return Promise.resolve({ ok: false, skipped: true, reason: 'Sync already in progress.' });
    }
    state.syncing = true;
    emitChange('sync_start');

    var itemsToPush = state.queue.slice();
    var promise;

    if (cfg.provider === 'sheets') {
      promise = sheetsPost(cfg, { action: 'bulkSync', commands: itemsToPush }).then(function (res) {
        for (var i = 0; i < state.queue.length; i++) {
          state.queue[i].sync_state = 'synced';
          state.queue[i].sync_error = '';
        }
        saveQueue();
        return { ok: true, count: itemsToPush.length, response: res };
      });
    } else if (cfg.provider === 'firebase') {
      promise = Promise.all(
        itemsToPush.map(function (cmd) {
          return firebasePutCommand(cfg, cmd).then(function () {
            setCommandSyncState(cmd.id, 'synced', '');
          });
        })
      ).then(function () {
        return { ok: true, count: itemsToPush.length };
      });
    } else {
      promise = webhookPost(cfg, {
        action: 'bulkSync',
        commands: itemsToPush,
        sent_at: new Date().toISOString()
      }).then(function (res) {
        for (var i = 0; i < state.queue.length; i++) {
          state.queue[i].sync_state = 'synced';
          state.queue[i].sync_error = '';
        }
        saveQueue();
        return { ok: true, count: itemsToPush.length, response: res };
      });
    }

    return promise
      .then(function (result) {
        state.syncing = false;
        state.config.lastSyncAt = new Date().toISOString();
        state.config.connectionStatus = 'connected';
        saveConfig();
        emitChange('sync_complete', result);
        return result;
      })
      .catch(function (err) {
        state.syncing = false;
        state.config.connectionStatus = 'error';
        saveConfig();
        for (var i = 0; i < state.queue.length; i++) {
          if (state.queue[i].sync_state === 'pending_sync') {
            state.queue[i].sync_state = 'error';
            state.queue[i].sync_error = err.message || String(err);
          }
        }
        saveQueue();
        var fail = { ok: false, error: err.message || String(err) };
        emitChange('sync_error', fail);
        return fail;
      });
  }

  function pullFromCloud() {
    var cfg = state.config;
    if (!isProviderConfigured(cfg)) {
      return Promise.reject(new Error('No cloud backend configured.'));
    }
    if (cfg.provider === 'sheets') {
      return sheetsGetList(cfg).then(function (rows) {
        var summary = mergeCloudCommands(rows);
        state.config.lastSyncAt = new Date().toISOString();
        state.config.connectionStatus = 'connected';
        saveConfig();
        emitChange('pull', summary);
        return summary;
      });
    }
    if (cfg.provider === 'firebase') {
      return firebaseGetList(cfg).then(function (rows) {
        var summary = mergeCloudCommands(rows);
        state.config.lastSyncAt = new Date().toISOString();
        state.config.connectionStatus = 'connected';
        saveConfig();
        emitChange('pull', summary);
        return summary;
      });
    }
    return Promise.reject(new Error('Pull from cloud is supported for Google Sheets and Firebase RTDB.'));
  }

  function pingBackend(overrideCfg) {
    var cfg = overrideCfg ? Object.assign({}, state.config, overrideCfg) : state.config;
    if (cfg.provider !== 'sheets' || !isProviderConfigured(cfg)) {
      return Promise.resolve({ ok: false, error: 'Google Sheets Web App URL is not configured.', schema_version: null });
    }
    return sheetsGet(cfg, { action: 'ping' })
      .then(function (data) {
        var detected = data && data.schema_version ? String(data.schema_version) : '1.0';
        var isCurrent = detected === SCHEMA_VERSION;
        state.config.schemaVersion = detected;
        state.config.schemaStatus = isCurrent ? 'current' : 'outdated';
        state.config.schemaTabs = Array.isArray(data && data.tabs) ? data.tabs : [];
        state.config.lastPingAt = new Date().toISOString();
        saveConfig();
        emitChange('ping', data);
        return {
          ok: true,
          schema_version: detected,
          isCurrent: isCurrent,
          tabs: state.config.schemaTabs,
          server_time: data.server_time || null,
          cell_max_safe: data.cell_max_safe || SAFE_CELL_MAX,
          rows: data.rows || 0
        };
      })
      .catch(function (err) {
        state.config.schemaStatus = 'error';
        state.config.lastPingAt = new Date().toISOString();
        saveConfig();
        emitChange('ping_error', { error: err.message || String(err) });
        return { ok: false, error: err.message || String(err), schema_version: null };
      });
  }

  function testConnection(overrideCfg) {
    var cfg = overrideCfg ? Object.assign({}, state.config, overrideCfg) : state.config;
    if (!isProviderConfigured(cfg)) {
      return Promise.resolve({ ok: false, error: 'Please enter a valid https:// endpoint URL.' });
    }
    var run;
    if (cfg.provider === 'sheets') {
      run = pingBackend(cfg).then(function (pingRes) {
        if (!pingRes.ok) throw new Error(pingRes.error || 'Ping failed');
        return sheetsGetList(cfg).then(function (rows) {
          var verNote = pingRes.isCurrent
            ? 'Schema v' + pingRes.schema_version + ' ✓'
            : 'Schema v' + pingRes.schema_version + ' (Outdated — re-deploy v2.0)';
          return {
            ok: true,
            provider: 'sheets',
            schema_version: pingRes.schema_version,
            isCurrent: pingRes.isCurrent,
            message: 'Connected to Google Sheet (' + rows.length + ' commands · ' + verNote + ').'
          };
        });
      });
    } else if (cfg.provider === 'firebase') {
      run = firebaseGetList(cfg).then(function (rows) {
        return { ok: true, provider: 'firebase', message: 'Connected to Firebase RTDB (' + rows.length + ' commands found).' };
      });
    } else {
      run = webhookPost(cfg, { action: 'ping', sent_at: new Date().toISOString() }).then(function () {
        return { ok: true, provider: 'webhook', message: 'Webhook endpoint accepted ping payload.' };
      });
    }

    return run
      .then(function (res) {
        state.config = Object.assign({}, state.config, cfg, {
          lastTestedAt: new Date().toISOString(),
          connectionStatus: 'connected'
        });
        saveConfig();
        emitChange('connection_test', res);
        return res;
      })
      .catch(function (err) {
        state.config.connectionStatus = 'error';
        saveConfig();
        var res = { ok: false, provider: cfg.provider, error: err.message || String(err) };
        emitChange('connection_test', res);
        return res;
      });
  }

  /* -------------------------------------------------------------------------- */
  /*  v2.0 Research Queue & External Intel Methods                              */
  /* -------------------------------------------------------------------------- */
  function enqueueMission(mission) {
    var normalized = normalizeMission(mission, isProviderConfigured() ? 'pending_sync' : 'local_only');
    for (var i = 0; i < state.researchQueue.length; i++) {
      var existing = state.researchQueue[i];
      if (existing.mission_id === normalized.mission_id || existing.dedup_key === normalized.dedup_key) {
        return { ok: true, duplicate: true, mission: clone(existing) };
      }
    }
    state.researchQueue.unshift(normalized);
    saveResearchQueue();
    emitChange('mission_enqueue', normalized);

    if (state.config.provider === 'sheets' && isProviderConfigured() && state.config.autoSync) {
      sheetsPost(state.config, { action: 'enqueue_mission', missions: [normalized] })
        .then(function () {
          normalized.sync_state = 'synced';
          saveResearchQueue();
          emitChange('mission_sync', normalized);
        })
        .catch(function (err) {
          normalized.sync_state = 'error';
          saveResearchQueue();
          emitChange('mission_error', { mission_id: normalized.mission_id, error: err.message || String(err) });
        });
    }
    return { ok: true, duplicate: false, mission: clone(normalized) };
  }

  function syncResearchQueue() {
    var cfg = state.config;
    if (cfg.provider !== 'sheets' || !isProviderConfigured(cfg)) {
      return Promise.resolve({ ok: false, skipped: true, reason: 'Google Sheets backend not configured.' });
    }
    var pending = state.researchQueue.filter(function (m) { return m.sync_state !== 'synced'; });
    var batches = [];
    for (var i = 0; i < pending.length; i += 25) {
      batches.push(pending.slice(i, i + 25));
    }
    var totalEnqueued = 0;
    var totalSkipped = 0;
    return batches.reduce(function (chain, batch) {
      return chain.then(function () {
        return sheetsPost(cfg, { action: 'enqueue_mission', missions: batch }).then(function (res) {
          totalEnqueued += Number(res.enqueued || 0);
          totalSkipped += Number(res.skipped || 0);
          batch.forEach(function (item) { item.sync_state = 'synced'; });
        });
      });
    }, Promise.resolve()).then(function () {
      saveResearchQueue();
      return sheetsGet(cfg, { action: 'list_queue' });
    }).then(function (data) {
      var remote = Array.isArray(data && data.missions) ? data.missions : [];
      var byId = {};
      state.researchQueue.forEach(function (m) { byId[m.mission_id] = m; });
      remote.forEach(function (rm) {
        var norm = normalizeMission(rm, 'synced');
        if (!byId[norm.mission_id]) {
          state.researchQueue.push(norm);
          byId[norm.mission_id] = norm;
        } else {
          Object.assign(byId[norm.mission_id], norm, { sync_state: 'synced' });
        }
      });
      saveResearchQueue();
      var summary = { ok: true, enqueued: totalEnqueued, skipped: totalSkipped, total: state.researchQueue.length };
      emitChange('research_queue_sync', summary);
      return summary;
    });
  }

  function saveLocalIntel(dossier) {
    var norm = normalizeIntelMeta(dossier);
    var meta = norm.meta;
    var idx = -1;
    for (var i = 0; i < state.intelMeta.length; i++) {
      if (state.intelMeta[i].intel_id === meta.intel_id) {
        idx = i;
        break;
      }
    }
    if (idx >= 0) {
      state.intelMeta[idx] = Object.assign({}, state.intelMeta[idx], meta);
    } else {
      state.intelMeta.unshift(meta);
    }
    saveIntelMeta();
    emitChange('intel_save', meta);

    if (norm.payloadStr) {
      return cachePutDossier(meta.intel_id, norm.payloadStr).then(function () {
        return clone(meta);
      });
    }
    return Promise.resolve(clone(meta));
  }

  function getIntelPayload(intelId) {
    var id = String(intelId || '');
    if (!id) return Promise.resolve(null);
    return cacheGetDossier(id).then(function (cached) {
      if (cached !== null) return cached;
      if (state.config.provider === 'sheets' && isProviderConfigured()) {
        return pullIntel({ intelId: id, includePayload: true }).then(function (res) {
          if (res && res.intel && res.intel.length && res.intel[0].Payload_JSON) {
            return res.intel[0].Payload_JSON;
          }
          return null;
        });
      }
      return null;
    });
  }

  function pullIntel(opts) {
    opts = opts || {};
    var cfg = state.config;
    if (cfg.provider !== 'sheets' || !isProviderConfigured(cfg)) {
      return Promise.reject(new Error('Google Sheets backend is not configured.'));
    }
    var params = { action: 'pull_intel' };
    if (opts.includePayload) params.include_payload = '1';
    if (opts.intelId) params.intel_id = String(opts.intelId);

    return sheetsGet(cfg, params).then(function (data) {
      var rows = Array.isArray(data && data.intel) ? data.intel : [];
      var saves = rows.map(function (r) { return saveLocalIntel(r); });
      return Promise.all(saves).then(function () {
        var result = { ok: true, count: rows.length, intel: rows };
        emitChange('intel_pull', { count: rows.length, intelId: opts.intelId || null });
        return result;
      });
    });
  }

  function updateIntelStatus(intelId, status, linkedCommandId) {
    var id = String(intelId || '');
    var found = null;
    for (var i = 0; i < state.intelMeta.length; i++) {
      if (state.intelMeta[i].intel_id === id) {
        if (status !== undefined) {
          state.intelMeta[i].status = String(status);
          state.intelMeta[i].Status = String(status);
        }
        if (linkedCommandId !== undefined) {
          state.intelMeta[i].linked_command_id = String(linkedCommandId);
          state.intelMeta[i].Linked_Command_ID = String(linkedCommandId);
        }
        found = state.intelMeta[i];
        break;
      }
    }
    if (found) saveIntelMeta();
    emitChange('intel_status_update', { intel_id: id, status: status, linked_command_id: linkedCommandId });

    if (state.config.provider === 'sheets' && isProviderConfigured()) {
      return sheetsPost(state.config, {
        action: 'update_intel_status',
        intel_id: id,
        status: status,
        linked_command_id: linkedCommandId
      });
    }
    return Promise.resolve({ ok: true, local_only: true, intel_id: id });
  }

  function proxySearch(provider, query) {
    var cfg = state.config;
    if (cfg.provider !== 'sheets' || !isProviderConfigured(cfg)) {
      return Promise.reject(new Error('Google Sheets Apps Script v2.0 backend is required for proxy_search.'));
    }
    return sheetsGet(cfg, {
      action: 'proxy_search',
      provider: String(provider || '').toLowerCase().trim(),
      q: String(query || '').trim(),
      openalex_key: cfg.openAlexApiKey || '',
      mailto: cfg.crossrefMailto || ''
    });
  }

  function exportResearchOutbox() {
    var payload = {
      schema_version: SCHEMA_VERSION,
      exported_at: new Date().toISOString(),
      mission_count: state.researchQueue.length,
      missions: clone(state.researchQueue)
    };
    return JSON.stringify(payload, null, 2);
  }

  function importIntelJson(jsonText) {
    var parsed;
    try {
      parsed = typeof jsonText === 'string' ? JSON.parse(jsonText) : jsonText;
    } catch (err) {
      return Promise.resolve({ ok: false, error: 'Invalid JSON: ' + (err.message || err), imported: 0, quarantined: 0, skipped: 0, ids: [] });
    }
    var list = [];
    if (Array.isArray(parsed)) {
      list = parsed;
    } else if (parsed && Array.isArray(parsed.dossiers)) {
      list = parsed.dossiers;
    } else if (parsed && Array.isArray(parsed.intel)) {
      list = parsed.intel;
    } else if (parsed && typeof parsed === 'object') {
      list = [parsed];
    }
    var imported = 0;
    var quarantined = 0;
    var skipped = 0;
    var ids = [];
    var chain = Promise.resolve();
    list.forEach(function (item) {
      if (!item || typeof item !== 'object') {
        skipped++;
        return;
      }
      chain = chain.then(function () {
        return saveLocalIntel(item).then(function (meta) {
          imported++;
          ids.push(meta.intel_id);
          if (meta.status === 'QUARANTINED') quarantined++;
        });
      });
    });
    return chain.then(function () {
      return {
        ok: true,
        imported: imported,
        quarantined: quarantined,
        skipped: skipped,
        ids: ids
      };
    });
  }

  /* -------------------------------------------------------------------------- */
  /*  Obsidian-Atelier Modal UI                                                 */
  /* -------------------------------------------------------------------------- */
  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    var css = [
      '#' + MODAL_ID + ' { position: fixed; inset: 0; z-index: 99999; display: flex; align-items: center; justify-content: center; padding: 20px; background: rgba(7, 8, 11, 0.78); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif; color: #eceae4; }',
      '#' + MODAL_ID + ' * { box-sizing: border-box; }',
      '.ap-cs-card { width: 100%; max-width: 760px; max-height: 90vh; display: flex; flex-direction: column; background: #12151a; border: 1px solid rgba(212, 168, 83, 0.24); border-radius: 14px; box-shadow: 0 24px 64px rgba(0,0,0,0.65), 0 0 0 1px rgba(255,255,255,0.03) inset; overflow: hidden; }',
      '.ap-cs-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 18px 22px; background: linear-gradient(180deg, rgba(255,255,255,0.03), transparent); border-bottom: 1px solid rgba(255,255,255,0.08); }',
      '.ap-cs-title-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }',
      '.ap-cs-title { margin: 0; font-size: 16px; font-weight: 600; letter-spacing: 0.02em; color: #f6f3ec; }',
      '.ap-cs-subtitle { margin: 4px 0 0; font-size: 12.5px; color: #9aa2b1; }',
      '.ap-cs-close { background: transparent; border: 1px solid rgba(255,255,255,0.12); color: #b7becb; width: 32px; height: 32px; border-radius: 8px; cursor: pointer; font-size: 18px; line-height: 1; display: flex; align-items: center; justify-content: center; transition: all 0.15s ease; }',
      '.ap-cs-close:hover { background: rgba(255,255,255,0.08); color: #fff; border-color: rgba(212,168,83,0.4); }',
      '.ap-cs-body { padding: 18px 22px; overflow-y: auto; flex: 1; display: flex; flex-direction: column; gap: 16px; }',
      '.ap-cs-tabs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }',
      '.ap-cs-tab { text-align: left; padding: 10px 12px; border-radius: 10px; background: #181c23; border: 1px solid rgba(255,255,255,0.08); color: #b7becb; cursor: pointer; transition: all 0.15s ease; }',
      '.ap-cs-tab:hover { border-color: rgba(212,168,83,0.35); color: #f2efe8; }',
      '.ap-cs-tab.active { background: rgba(212,168,83,0.11); border-color: rgba(212,168,83,0.65); color: #f7e4b6; }',
      '.ap-cs-tab strong { display: block; font-size: 12.5px; font-weight: 600; margin-bottom: 2px; }',
      '.ap-cs-tab span { display: block; font-size: 11px; opacity: 0.78; }',
      '.ap-cs-panel { background: #171b22; border: 1px solid rgba(255,255,255,0.07); border-radius: 10px; padding: 14px 16px; display: flex; flex-direction: column; gap: 12px; }',
      '.ap-cs-steps { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; line-height: 1.45; color: #c7cdd8; }',
      '.ap-cs-steps a { color: #e2bd6d; text-decoration: none; border-bottom: 1px dotted rgba(226,189,109,0.55); }',
      '.ap-cs-steps a:hover { color: #f4d898; }',
      '.ap-cs-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }',
      '.ap-cs-field { display: flex; flex-direction: column; gap: 6px; }',
      '.ap-cs-label { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: #9ea7b8; }',
      '.ap-cs-input { width: 100%; padding: 9px 11px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.12); background: #0d1014; color: #f4f1ea; font-size: 13px; outline: none; transition: border-color 0.15s ease; }',
      '.ap-cs-input:focus { border-color: #d4a853; box-shadow: 0 0 0 2px rgba(212,168,83,0.18); }',
      '.ap-cs-code-wrap { border: 1px solid rgba(255,255,255,0.09); border-radius: 8px; overflow: hidden; background: #0c0e12; }',
      '.ap-cs-code-head { display: flex; align-items: center; justify-content: space-between; padding: 7px 10px; background: rgba(255,255,255,0.03); border-bottom: 1px solid rgba(255,255,255,0.07); font-size: 11.5px; color: #aeb6c4; }',
      '.ap-cs-code { margin: 0; padding: 10px 12px; max-height: 150px; overflow: auto; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 11px; line-height: 1.45; color: #d8dee9; white-space: pre; }',
      '.ap-cs-btn-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }',
      '.ap-cs-btn { padding: 8px 13px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.14); background: #20252f; color: #eceae4; font-size: 12.5px; font-weight: 500; cursor: pointer; transition: all 0.15s ease; }',
      '.ap-cs-btn:hover { background: #29303d; border-color: rgba(255,255,255,0.24); }',
      '.ap-cs-btn:disabled { opacity: 0.55; cursor: not-allowed; }',
      '.ap-cs-btn-primary { background: linear-gradient(180deg, #dfb867, #c6963d); border-color: #d4a853; color: #121212; font-weight: 600; }',
      '.ap-cs-btn-primary:hover { filter: brightness(1.06); }',
      '.ap-cs-btn-sm { padding: 4px 9px; font-size: 11.5px; border-radius: 6px; }',
      '.ap-cs-status { padding: 9px 12px; border-radius: 8px; font-size: 12.5px; line-height: 1.4; border: 1px solid rgba(255,255,255,0.1); background: rgba(255,255,255,0.03); color: #cfd5df; }',
      '.ap-cs-status.success { border-color: rgba(74, 200, 128, 0.45); background: rgba(74, 200, 128, 0.1); color: #9be8ba; }',
      '.ap-cs-status.error { border-color: rgba(235, 98, 98, 0.5); background: rgba(235, 98, 98, 0.1); color: #f6aaaa; }',
      '.ap-cs-status.info { border-color: rgba(212, 168, 83, 0.4); background: rgba(212, 168, 83, 0.08); color: #edd194; }',
      '.ap-cs-footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 22px; background: #0e1116; border-top: 1px solid rgba(255,255,255,0.08); font-size: 12px; color: #9aa2b1; }',
      '.ap-cs-pill { display: inline-flex; align-items: center; gap: 6px; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 600; background: rgba(255,255,255,0.06); color: #c7cdd8; }',
      '.ap-cs-pill-ok { background: rgba(74, 200, 128, 0.14); border: 1px solid rgba(74, 200, 128, 0.4); color: #9be8ba; }',
      '.ap-cs-pill-warn { background: rgba(235, 179, 74, 0.14); border: 1px solid rgba(235, 179, 74, 0.45); color: #f5d284; }',
      '.ap-cs-dot { width: 7px; height: 7px; border-radius: 50%; background: #8e96a4; }',
      '.ap-cs-dot.connected { background: #4ac880; box-shadow: 0 0 8px rgba(74,200,128,0.65); }',
      '.ap-cs-dot.error { background: #eb6262; }',
      '.ap-cs-check { display: inline-flex; align-items: center; gap: 7px; font-size: 12px; color: #bcc4d2; cursor: pointer; }',
      '@media (max-width: 620px) { .ap-cs-tabs, .ap-cs-grid-2 { grid-template-columns: 1fr; } }'
    ].join('\n');

    var styleEl = document.createElement('style');
    styleEl.id = STYLE_ID;
    styleEl.textContent = css;
    document.head.appendChild(styleEl);
  }

  function copyText(text) {
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; });
    }
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) resolve(true);
        else reject(new Error('Copy command was rejected.'));
      } catch (err) {
        reject(err);
      }
    });
  }

  function setModalStatus(type, message) {
    state.uiStatus = message ? { type: type || 'info', message: message } : null;
    renderModalStatus();
  }

  function renderModalStatus() {
    if (typeof document === 'undefined') return;
    var el = document.getElementById('ap-cs-status-box');
    if (!el) return;
    if (!state.uiStatus) {
      el.style.display = 'none';
      return;
    }
    el.style.display = 'block';
    el.className = 'ap-cs-status ' + state.uiStatus.type;
    el.textContent = state.uiStatus.message;
  }

  function renderSchemaPill() {
    if (typeof document === 'undefined') return;
    var el = document.getElementById('ap-cs-schema-pill');
    if (!el) return;
    var st = state.config.schemaStatus;
    if (st === 'current') {
      el.className = 'ap-cs-pill ap-cs-pill-ok';
      el.textContent = 'GAS v2.0 ✓';
    } else if (st === 'outdated') {
      el.className = 'ap-cs-pill ap-cs-pill-warn';
      el.textContent = 'GAS Outdated ⚠ — Re-deploy';
    } else {
      el.className = 'ap-cs-pill';
      el.textContent = 'GAS v2.0 · Unverified';
    }
  }

  function renderModalSummary() {
    if (typeof document === 'undefined') return;
    var el = document.getElementById('ap-cs-footer-summary');
    if (!el) return;
    var synced = 0;
    var pending = 0;
    var errors = 0;
    for (var i = 0; i < state.queue.length; i++) {
      var st = state.queue[i].sync_state;
      if (st === 'synced') synced++;
      else if (st === 'error') errors++;
      else pending++;
    }
    var dotCls = state.config.connectionStatus === 'connected'
      ? 'connected'
      : (state.config.connectionStatus === 'error' ? 'error' : '');
    var statusLabel = state.config.connectionStatus === 'connected'
      ? 'Connected'
      : (state.config.connectionStatus === 'error' ? 'Connection Error' : 'Local Only');
    el.innerHTML =
      '<span class="ap-cs-pill"><span class="ap-cs-dot ' + dotCls + '"></span>' +
      escapeHtml(statusLabel) + '</span>' +
      '<span>' + state.queue.length + ' cmds (' + synced + ' synced, ' + pending + ' local' +
      (errors ? ', ' + errors + ' err' : '') + ') · ' +
      state.researchQueue.length + ' missions · ' +
      state.intelMeta.length + ' intel</span>';
  }

  function readDraftConfigFromModal() {
    var cfg = clone(state.config);
    var sheetInput = document.getElementById('ap-cs-sheet-url');
    var fbUrl = document.getElementById('ap-cs-fb-url');
    var fbAuth = document.getElementById('ap-cs-fb-auth');
    var whUrl = document.getElementById('ap-cs-wh-url');
    var whAuth = document.getElementById('ap-cs-wh-auth');
    var openAlexKey = document.getElementById('ap-cs-openalex-key');
    var crossrefMailto = document.getElementById('ap-cs-crossref-mailto');
    var gasToken = document.getElementById('ap-cs-gas-token');
    var autoSync = document.getElementById('ap-cs-autosync');

    if (sheetInput) cfg.sheetWebAppUrl = sheetInput.value.trim();
    if (fbUrl) cfg.firebaseDbUrl = fbUrl.value.trim();
    if (fbAuth) cfg.firebaseAuthToken = fbAuth.value.trim();
    if (whUrl) cfg.webhookUrl = whUrl.value.trim();
    if (whAuth) cfg.webhookAuthHeader = whAuth.value.trim();
    if (openAlexKey) cfg.openAlexApiKey = openAlexKey.value.trim();
    if (crossrefMailto) cfg.crossrefMailto = crossrefMailto.value.trim();
    if (gasToken) cfg.appsScriptToken = gasToken.value.trim();
    if (autoSync) cfg.autoSync = !!autoSync.checked;
    return cfg;
  }

  function renderProviderBody(provider) {
    var body = document.getElementById('ap-cs-provider-panel');
    if (!body) return;
    var cfg = state.config;
    var sheetLink = safeHttpUrl(cfg.defaultSheetUrl);

    if (provider === 'sheets') {
      var openStep = sheetLink
        ? 'Open your live Google Sheet (<a href="' + escapeHtml(sheetLink) + '" target="_blank" rel="noopener noreferrer">ANTI-PHILOSOPHY v28 Commands Sheet ↗</a>) → <strong>Extensions → Apps Script</strong>.'
        : 'Open your Google Sheet (with <strong>Commands</strong> tab) → <strong>Extensions → Apps Script</strong>.';
      body.innerHTML = [
        '<ol class="ap-cs-steps">',
        '  <li>' + openStep + '</li>',
        '  <li>Replace the editor contents with <code>Code.gs</code> v2.0 below (adds <code>Research_Queue</code>, <code>External_Intel</code>, <code>Intel_Chunks</code>, <code>User Commands</code>, and <code>proxy_search</code>; the <code>User Commands</code> tab is created on first push) and click <strong>Save</strong>.</li>',
        '  <li>Click <strong>Deploy → New deployment → Web app</strong> (or manage existing deployment → New version), set <strong>Who has access: Anyone</strong>, and paste the Web App URL below.</li>',
        '</ol>',
        '<div class="ap-cs-code-wrap">',
        '  <div class="ap-cs-code-head"><span>Code.gs v2.0 (Tabs: <strong>Commands, Research_Queue, External_Intel, Intel_Chunks, User Commands</strong>)</span><button type="button" class="ap-cs-btn ap-cs-btn-sm" id="ap-cs-copy-gs">Copy Code.gs v2.0</button></div>',
        '  <pre class="ap-cs-code" id="ap-cs-gs-preview">' + escapeHtml(APPS_SCRIPT_CODE) + '</pre>',
        '</div>',
        '<div class="ap-cs-field">',
        '  <label class="ap-cs-label" for="ap-cs-sheet-url">Apps Script Web App URL</label>',
        '  <input class="ap-cs-input" id="ap-cs-sheet-url" type="url" placeholder="https://script.google.com/macros/s/.../exec" value="' + escapeHtml(cfg.sheetWebAppUrl) + '" />',
        '</div>',
        '<div class="ap-cs-grid-2">',
        '  <div class="ap-cs-field">',
        '    <label class="ap-cs-label" for="ap-cs-openalex-key">OpenAlex Free API Key ($1/day, 30 req/s)</label>',
        '    <input class="ap-cs-input" id="ap-cs-openalex-key" type="password" placeholder="Optional OpenAlex key" value="' + escapeHtml(cfg.openAlexApiKey || '') + '" />',
        '  </div>',
        '  <div class="ap-cs-field">',
        '    <label class="ap-cs-label" for="ap-cs-crossref-mailto">Crossref Polite Email (Optional)</label>',
        '    <input class="ap-cs-input" id="ap-cs-crossref-mailto" type="email" placeholder="research@example.com" value="' + escapeHtml(cfg.crossrefMailto || '') + '" />',
        '  </div>',
        '</div>',
        '<div class="ap-cs-field">',
        '  <label class="ap-cs-label" for="ap-cs-gas-token">Optional Apps Script Token (Matches Script Property API_TOKEN)</label>',
        '  <input class="ap-cs-input" id="ap-cs-gas-token" type="password" placeholder="Leave blank for open personal access" value="' + escapeHtml(cfg.appsScriptToken || '') + '" />',
        '</div>',
        '<div class="ap-cs-btn-row">',
        '  <button type="button" class="ap-cs-btn ap-cs-btn-primary" id="ap-cs-test-save">Test &amp; Save Connection</button>',
        '  <button type="button" class="ap-cs-btn" id="ap-cs-pull">Pull from Cloud</button>',
        '  <button type="button" class="ap-cs-btn" id="ap-cs-push-all">Sync All Local</button>',
        '</div>'
      ].join('\n');

      var copyBtn = document.getElementById('ap-cs-copy-gs');
      if (copyBtn) {
        copyBtn.addEventListener('click', function () {
          copyText(APPS_SCRIPT_CODE).then(function () {
            copyBtn.textContent = 'Copied!';
            setModalStatus('success', 'Code.gs v2.0 copied to clipboard. Paste it into Apps Script and deploy.');
            setTimeout(function () { copyBtn.textContent = 'Copy Code.gs v2.0'; }, 1800);
          }).catch(function (err) {
            setModalStatus('error', 'Could not copy automatically: ' + (err.message || err));
          });
        });
      }
    } else if (provider === 'firebase') {
      body.innerHTML = [
        '<ol class="ap-cs-steps">',
        '  <li>In Firebase Console (Spark Free Plan), create a <strong>Realtime Database</strong> (start in test mode or with rules for <code>/editorial_commands</code>).</li>',
        '  <li>Copy your database URL and paste it below.</li>',
        '  <li>Click <strong>Test &amp; Save Connection</strong>. Zero SDKs required — uses pure REST endpoints.</li>',
        '</ol>',
        '<div class="ap-cs-field">',
        '  <label class="ap-cs-label" for="ap-cs-fb-url">Firebase RTDB URL</label>',
        '  <input class="ap-cs-input" id="ap-cs-fb-url" type="url" placeholder="https://my-project-default-rtdb.firebaseio.com" value="' + escapeHtml(cfg.firebaseDbUrl) + '" />',
        '</div>',
        '<div class="ap-cs-field">',
        '  <label class="ap-cs-label" for="ap-cs-fb-auth">Auth Token (Optional)</label>',
        '  <input class="ap-cs-input" id="ap-cs-fb-auth" type="password" placeholder="Optional ?auth= token" value="' + escapeHtml(cfg.firebaseAuthToken) + '" />',
        '</div>',
        '<div class="ap-cs-btn-row">',
        '  <button type="button" class="ap-cs-btn ap-cs-btn-primary" id="ap-cs-test-save">Test &amp; Save Connection</button>',
        '  <button type="button" class="ap-cs-btn" id="ap-cs-pull">Pull from Cloud</button>',
        '  <button type="button" class="ap-cs-btn" id="ap-cs-push-all">Sync All Local</button>',
        '</div>'
      ].join('\n');
    } else {
      body.innerHTML = [
        '<ol class="ap-cs-steps">',
        '  <li>Enter any REST endpoint (Supabase Edge Function, n8n Webhook, Cloudflare Worker, etc.) that accepts JSON <code>POST</code> requests.</li>',
        '  <li>Optionally supply an <code>Authorization</code> header (e.g. <code>Bearer &lt;token&gt;</code>).</li>',
        '  <li>Click <strong>Test &amp; Save Connection</strong> to send a <code>{ action: "ping" }</code> payload.</li>',
        '</ol>',
        '<div class="ap-cs-field">',
        '  <label class="ap-cs-label" for="ap-cs-wh-url">Webhook / REST Endpoint URL</label>',
        '  <input class="ap-cs-input" id="ap-cs-wh-url" type="url" placeholder="https://your-endpoint.example.com/commands" value="' + escapeHtml(cfg.webhookUrl) + '" />',
        '</div>',
        '<div class="ap-cs-field">',
        '  <label class="ap-cs-label" for="ap-cs-wh-auth">Authorization Header (Optional)</label>',
        '  <input class="ap-cs-input" id="ap-cs-wh-auth" type="password" placeholder="Bearer eyJhbGci..." value="' + escapeHtml(cfg.webhookAuthHeader) + '" />',
        '</div>',
        '<div class="ap-cs-btn-row">',
        '  <button type="button" class="ap-cs-btn ap-cs-btn-primary" id="ap-cs-test-save">Test &amp; Save Connection</button>',
        '  <button type="button" class="ap-cs-btn" id="ap-cs-push-all">Sync All Local</button>',
        '</div>'
      ].join('\n');
    }

    var testBtn = document.getElementById('ap-cs-test-save');
    if (testBtn) {
      testBtn.addEventListener('click', function () {
        var draft = readDraftConfigFromModal();
        draft.provider = provider;
        state.config = draft;
        saveConfig();
        testBtn.disabled = true;
        setModalStatus('info', 'Testing connection & schema version...');
        testConnection(draft).then(function (res) {
          testBtn.disabled = false;
          if (res.ok) {
            setModalStatus('success', res.message || 'Connected & saved.');
          } else {
            setModalStatus('error', res.error || 'Connection failed.');
          }
          renderModalSummary();
          renderSchemaPill();
        });
      });
    }

    var pullBtn = document.getElementById('ap-cs-pull');
    if (pullBtn) {
      pullBtn.addEventListener('click', function () {
        var draft = readDraftConfigFromModal();
        draft.provider = provider;
        state.config = draft;
        saveConfig();
        pullBtn.disabled = true;
        setModalStatus('info', 'Pulling commands from cloud...');
        pullFromCloud()
          .then(function (summary) {
            pullBtn.disabled = false;
            setModalStatus('success', 'Pulled from cloud: ' + summary.added + ' added, ' + summary.updated + ' updated (' + summary.total + ' total).');
            renderModalSummary();
          })
          .catch(function (err) {
            pullBtn.disabled = false;
            setModalStatus('error', 'Pull failed: ' + (err.message || err));
          });
      });
    }

    var pushAllBtn = document.getElementById('ap-cs-push-all');
    if (pushAllBtn) {
      pushAllBtn.addEventListener('click', function () {
        var draft = readDraftConfigFromModal();
        draft.provider = provider;
        state.config = draft;
        saveConfig();
        pushAllBtn.disabled = true;
        setModalStatus('info', 'Syncing local queue to cloud...');
        syncAll().then(function (res) {
          pushAllBtn.disabled = false;
          if (res.ok) {
            setModalStatus('success', 'Synced ' + res.count + ' command(s) to cloud.');
          } else {
            setModalStatus('error', res.error || res.reason || 'Sync failed.');
          }
          renderModalSummary();
        });
      });
    }
  }

  function handleKeydown(ev) {
    if (ev && ev.key === 'Escape' && state.modalOpen) {
      closeModal();
    }
  }

  function openModal() {
    if (typeof document === 'undefined') return;
    injectStyles();
    closeModal();

    var overlay = document.createElement('div');
    overlay.id = MODAL_ID;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Cloud Sync Backend Setup');

    var p = state.config.provider || 'sheets';
    overlay.innerHTML = [
      '<div class="ap-cs-card">',
      '  <div class="ap-cs-header">',
      '    <div>',
      '      <div class="ap-cs-title-row">',
      '        <h2 class="ap-cs-title">Cloud Database Sync</h2>',
      '        <span class="ap-cs-pill" id="ap-cs-schema-pill">GAS v2.0 · Unverified</span>',
      '      </div>',
      '      <p class="ap-cs-subtitle">Zero-cost, offline-first backend for ANTI-PHILOSOPHY v28 commands, research queue &amp; intel dossiers.</p>',
      '    </div>',
      '    <button type="button" class="ap-cs-close" id="ap-cs-close-btn" aria-label="Close modal">&times;</button>',
      '  </div>',
      '  <div class="ap-cs-body">',
      '    <div class="ap-cs-tabs" role="tablist">',
      '      <button type="button" role="tab" class="ap-cs-tab' + (p === 'sheets' ? ' active' : '') + '" data-provider="sheets">',
      '        <strong>Google Sheets</strong>',
      '        <span>Recommended &mdash; Schema v2.0</span>',
      '      </button>',
      '      <button type="button" role="tab" class="ap-cs-tab' + (p === 'firebase' ? ' active' : '') + '" data-provider="firebase">',
      '        <strong>Firebase Realtime DB</strong>',
      '        <span>Free Spark plan REST API</span>',
      '      </button>',
      '      <button type="button" role="tab" class="ap-cs-tab' + (p === 'webhook' ? ' active' : '') + '" data-provider="webhook">',
      '        <strong>Custom Webhook</strong>',
      '        <span>Supabase / n8n / REST POST</span>',
      '      </button>',
      '    </div>',
      '    <div class="ap-cs-panel" id="ap-cs-provider-panel"></div>',
      '    <div id="ap-cs-status-box" class="ap-cs-status" style="display:none;"></div>',
      '  </div>',
      '  <div class="ap-cs-footer">',
      '    <div id="ap-cs-footer-summary" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;"></div>',
      '    <label class="ap-cs-check"><input type="checkbox" id="ap-cs-autosync"' + (state.config.autoSync ? ' checked' : '') + ' /> Auto-sync on change</label>',
      '  </div>',
      '</div>'
    ].join('\n');

    document.body.appendChild(overlay);
    state.modalOpen = true;
    state.uiStatus = null;

    overlay.addEventListener('click', function (ev) {
      if (ev.target === overlay) closeModal();
    });

    var closeBtn = document.getElementById('ap-cs-close-btn');
    if (closeBtn) closeBtn.addEventListener('click', closeModal);

    var tabs = overlay.querySelectorAll('.ap-cs-tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener('click', function () {
        var nextProvider = this.getAttribute('data-provider');
        var draft = readDraftConfigFromModal();
        draft.provider = nextProvider;
        state.config = draft;
        saveConfig();
        for (var j = 0; j < tabs.length; j++) {
          tabs[j].classList.toggle('active', tabs[j].getAttribute('data-provider') === nextProvider);
        }
        state.uiStatus = null;
        renderModalStatus();
        renderProviderBody(nextProvider);
        renderModalSummary();
        renderSchemaPill();
      });
    }

    var autoSyncEl = document.getElementById('ap-cs-autosync');
    if (autoSyncEl) {
      autoSyncEl.addEventListener('change', function () {
        state.config.autoSync = !!autoSyncEl.checked;
        saveConfig();
      });
    }

    document.addEventListener('keydown', handleKeydown);
    renderProviderBody(p);
    renderModalSummary();
    renderSchemaPill();
  }

  function closeModal() {
    if (typeof document === 'undefined') return;
    var existing = document.getElementById(MODAL_ID);
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
    document.removeEventListener('keydown', handleKeydown);
    state.modalOpen = false;
  }

  /* -------------------------------------------------------------------------- */
  /*  Export global.CloudSync                                                   */
  /* -------------------------------------------------------------------------- */
  var CloudSync = {
    // v1.0 backwards-compatible API
    init: init,
    getConfig: getConfig,
    getQueue: getQueue,
    addCommand: addCommand,
    updateCommand: updateCommand,
    deleteCommand: deleteCommand,
    syncAll: syncAll,
    pullFromCloud: pullFromCloud,
    testConnection: testConnection,
    openModal: openModal,
    closeModal: closeModal,
    onChange: onChange,
    getAppsScriptCode: function () { return APPS_SCRIPT_CODE; },
    SHEET_COLUMNS: SHEET_COLUMNS.slice(),

    // v2.0 research pipeline & cache API
    SCHEMA_VERSION: SCHEMA_VERSION,
    RESEARCH_QUEUE_COLUMNS: RESEARCH_QUEUE_COLUMNS.slice(),
    EXTERNAL_INTEL_COLUMNS: EXTERNAL_INTEL_COLUMNS.slice(),
    INTEL_CHUNKS_COLUMNS: INTEL_CHUNKS_COLUMNS.slice(),
    pingBackend: pingBackend,
    getSchemaStatus: getSchemaStatus,
    enqueueMission: enqueueMission,
    getResearchQueue: getResearchQueue,
    syncResearchQueue: syncResearchQueue,
    pullIntel: pullIntel,
    getIntelList: getIntelList,
    getIntelPayload: getIntelPayload,
    saveLocalIntel: saveLocalIntel,
    updateIntelStatus: updateIntelStatus,
    proxySearch: proxySearch,
    exportResearchOutbox: exportResearchOutbox,
    importIntelJson: importIntelJson,

    // Work Mode → "User Commands" tab API
    USER_COMMAND_COLUMNS: USER_COMMAND_COLUMNS.slice(),
    getUserCommands: getUserCommands,
    addUserCommand: addUserCommand,
    deleteUserCommand: deleteUserCommand,
    pushUserCommands: pushUserCommands,
    pullUserCommands: pullUserCommands,
    normalizeUserCommand: normalizeUserCommand
  };

  global.CloudSync = CloudSync;

  // Auto-init lazily only if caller didn't call init() yet when reading
  if (!state.initialized) {
    state.config = loadConfig();
    state.queue = loadQueue();
    state.userQueue = loadUserQueue();
    state.researchQueue = loadResearchQueue();
    state.intelMeta = loadIntelMeta();
  }
})(typeof window !== 'undefined' ? window : this);
