const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const https = require('https');

const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30;
const OTP_TTL_SECONDS = 300;

function getAuthSecret() {
  if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.trim()) {
    return Buffer.from(process.env.AUTH_SECRET.trim(), 'utf8');
  }
  const seed = process.env.VERCEL_PROJECT_ID || process.env.VERCEL_URL || 'central-chanda-forest-gis-local';
  return crypto.createHash('sha256').update('cc-gis:' + seed).digest();
}

function getDatasheetDir() {
  const candidates = [
    path.join(process.cwd(), 'User login datasheet'),
    path.join(__dirname, '..', 'User login datasheet'),
    path.join(__dirname, '..', '..', 'User login datasheet')
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return candidates[0];
}

function normalizeMobile(raw) {
  if (raw === null || raw === undefined) return '';
  let text = String(raw).trim();
  if (!text) return '';
  if (/^\d+(\.\d+)?([eE][+-]?\d+)?$/.test(text)) {
    const num = Number(text);
    if (Number.isFinite(num)) text = String(Math.round(num));
  }
  let digits = text.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  else if (digits.length > 10 && digits.startsWith('91')) digits = digits.slice(-10);
  if (digits.length > 12) {
    const match = text.match(/(?:\+?91[\s-]*)?([6-9]\d{9})\b/);
    if (match) return match[1];
  }
  return digits;
}

function signPayload(payloadObj) {
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sigB64 = crypto.createHmac('sha256', getAuthSecret()).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

function verifySignedPayload(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto.createHmac('sha256', getAuthSecret()).update(payloadB64).digest('base64url');
  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch (e) {
    return null;
  }
}

function hashOtp(otp, saltHex) {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(String(otp), Buffer.from(salt, 'hex'), 40000, 32, 'sha256').toString('hex');
  return { salt, hash };
}

function verifyOtpHash(otp, saltHex, expectedHash) {
  const { hash } = hashOtp(otp, saltHex);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function createOtpChallengeToken(mobile, otp) {
  const { salt, hash } = hashOtp(otp);
  const exp = Math.floor(Date.now() / 1000) + OTP_TTL_SECONDS;
  return signPayload({ kind: 'otp', mobile, salt, hash, exp });
}

function verifyOtpChallengeToken(otpToken, mobile, otp) {
  const payload = verifySignedPayload(otpToken);
  if (!payload || payload.kind !== 'otp') return { ok: false, error: 'OTP expired or invalid. Tap Send OTP again.' };
  if (payload.mobile !== mobile) return { ok: false, error: 'Mobile number mismatch. Request a new OTP.' };
  if (!verifyOtpHash(otp, payload.salt, payload.hash)) return { ok: false, error: 'Incorrect OTP. Please try again.' };
  return { ok: true };
}

function createSessionToken(user) {
  return signPayload({
    kind: 'session',
    sub: user.mobile,
    mobile: user.mobile,
    name: user.fullName || user.mobile,
    designation: user.designation || 'Forest Guard',
    division: user.division || '',
    range: user.range || '',
    round: user.round || '',
    beat: user.beat || '',
    exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS
  });
}

function matrixToObjects(matrix) {
  if (!matrix || matrix.length === 0) return [];
  const headerKeywords = ['mobile', 'phone', 'contact', 'whatsapp', 'mob', 'cell', 'number', 'mo_no', 'ph_no', 'name', 'guard'];
  let headerRowIdx = -1;

  for (let r = 0; r < Math.min(matrix.length, 10); r++) {
    const joined = matrix[r].map(c => String(c || '').toLowerCase().replace(/[^a-z0-9]+/g, '_'));
    const hasMobileHeader = joined.some(cell => headerKeywords.some(k => cell.includes(k)));
    if (hasMobileHeader) {
      headerRowIdx = r;
      break;
    }
  }

  // If no header row found, expose synthetic column names so cell-level mobile scanning still works
  if (headerRowIdx === -1) {
    return matrix.map(r => {
      const obj = {};
      r.forEach((val, idx) => { obj[`col_${idx}`] = val || ''; });
      return obj;
    });
  }

  const headers = matrix[headerRowIdx];
  return matrix.slice(headerRowIdx + 1).map(r => {
    const obj = {};
    headers.forEach((h, idx) => {
      const key = String(h || '').trim() || `col_${idx}`;
      obj[key] = r[idx] || '';
    });
    // Also preserve extra columns beyond header length
    for (let idx = headers.length; idx < r.length; idx++) {
      if (r[idx]) obj[`col_${idx}`] = r[idx];
    }
    return obj;
  });
}

function parseCsvRows(text) {
  const clean = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',' || ch === '\t' || ch === ';') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some(c => c !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some(c => c !== '')) rows.push(row);
  return matrixToObjects(rows);
}

function unzipEntries(buf) {
  const entries = {};
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return entries;

  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  let pos = cdOffset;

  for (let i = 0; i < totalEntries && pos + 46 <= buf.length; i++) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) break;
    const method = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localHeaderOffset = buf.readUInt32LE(pos + 42);
    const fileName = buf.slice(pos + 46, pos + 46 + nameLen).toString('utf8');
    pos += 46 + nameLen + extraLen + commentLen;

    if (localHeaderOffset + 30 <= buf.length && buf.readUInt32LE(localHeaderOffset) === 0x04034b50) {
      const lNameLen = buf.readUInt16LE(localHeaderOffset + 26);
      const lExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
      const rawSlice = buf.slice(dataStart, dataStart + compSize);
      try {
        entries[fileName] = method === 0 ? rawSlice : zlib.inflateRawSync(rawSlice);
      } catch (e) { /* skip unreadable entry */ }
    }
  }
  return entries;
}

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function colRefToIndex(ref) {
  const letters = String(ref || '').replace(/[^A-Za-z]/g, '').toUpperCase();
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

function extractTagTexts(xmlFragment, tagName) {
  const re = new RegExp(`<(?:[a-zA-Z0-9_]+:)?${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_]+:)?${tagName}>`, 'g');
  const out = [];
  let m;
  while ((m = re.exec(xmlFragment)) !== null) {
    out.push(decodeXmlEntities(m[1]));
  }
  return out;
}

function parseXlsxRows(fileBuffer) {
  const entries = unzipEntries(fileBuffer);
  const sharedStrings = [];
  const ssKey = Object.keys(entries).find(k => /(^|\/)sharedStrings\.xml$/i.test(k));
  if (ssKey) {
    const ssXml = entries[ssKey].toString('utf8');
    const siMatches = ssXml.match(/<(?:[a-zA-Z0-9_]+:)?si(?:\s[^>]*)?>[\s\S]*?<\/(?:[a-zA-Z0-9_]+:)?si>/g) || [];
    siMatches.forEach(si => {
      sharedStrings.push(extractTagTexts(si, 't').join(''));
    });
  }

  const sheetKeys = Object.keys(entries)
    .filter(k => /xl\/worksheets\/sheet\d+\.xml$/i.test(k))
    .sort();
  if (!sheetKeys.length) return [];

  const allRows = [];
  for (const sheetKey of sheetKeys) {
    const wsXml = entries[sheetKey].toString('utf8');
    const rowMatches = wsXml.match(/<(?:[a-zA-Z0-9_]+:)?row(?:\s[^>]*)?>[\s\S]*?<\/(?:[a-zA-Z0-9_]+:)?row>/g) || [];
    const matrix = [];

    rowMatches.forEach(rowXml => {
      const rowVals = {};
      let maxCol = -1;
      const cellMatches = rowXml.match(/<(?:[a-zA-Z0-9_]+:)?c\b[\s\S]*?(?:\/>|<\/(?:[a-zA-Z0-9_]+:)?c>)/g) || [];
      cellMatches.forEach(cellXml => {
        const rMatch = cellXml.match(/\br="([A-Za-z]+\d+)"/);
        const tMatch = cellXml.match(/\bt="([^"]+)"/);
        const colIdx = rMatch ? colRefToIndex(rMatch[1]) : (maxCol + 1);
        maxCol = Math.max(maxCol, colIdx);
        const cellType = tMatch ? tMatch[1] : '';
        let val = '';

        if (cellType === 'inlineStr') {
          val = extractTagTexts(cellXml, 't').join('');
        } else {
          const vTexts = extractTagTexts(cellXml, 'v');
          const raw = vTexts.length ? vTexts[0] : '';
          if (cellType === 's' && /^\d+$/.test(raw)) {
            val = sharedStrings[Number(raw)] || '';
          } else {
            val = raw;
          }
        }
        rowVals[colIdx] = String(val).trim();
      });

      const list = [];
      for (let i = 0; i <= maxCol; i++) list.push(rowVals[i] || '');
      if (list.some(v => v !== '')) matrix.push(list);
    });

    allRows.push(...matrixToObjects(matrix));
  }
  return allRows;
}

function extractField(normRow, candidates) {
  for (const cand of candidates) {
    for (const [key, val] of Object.entries(normRow)) {
      if ((key === cand || key.includes(cand)) && String(val || '').trim()) {
        return String(val).trim();
      }
    }
  }
  return '';
}

function findAnyMobileInRow(normRow) {
  for (const val of Object.values(normRow)) {
    const candidate = normalizeMobile(val);
    if (/^[6-9]\d{9}$/.test(candidate)) return candidate;
  }
  return '';
}

function collectFilesRecursive(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursive(full));
    } else if (entry.isFile() && /\.(csv|tsv|txt|xlsx|json)$/i.test(entry.name)) {
      results.push(full);
    }
  }
  return results.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
}

function loadAuthorizedUsersFromDatasheet() {
  const dir = getDatasheetDir();
  const users = {};
  if (!fs.existsSync(dir)) return users;

  const files = collectFilesRecursive(dir);
  for (const fullPath of files) {
    let rows = [];
    try {
      const ext = path.extname(fullPath).toLowerCase();
      if (ext === '.csv' || ext === '.tsv' || ext === '.txt') {
        rows = parseCsvRows(fs.readFileSync(fullPath, 'utf8'));
      } else if (ext === '.xlsx') {
        rows = parseXlsxRows(fs.readFileSync(fullPath));
      } else if (ext === '.json') {
        const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
        rows = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.users) ? parsed.users : []);
      }
    } catch (e) {
      continue;
    }

    for (const rawRow of rows) {
      if (!rawRow || typeof rawRow !== 'object') continue;
      const normRow = {};
      for (const [k, v] of Object.entries(rawRow)) {
        const nk = String(k || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
        if (nk) normRow[nk] = String(v === undefined || v === null ? '' : v).trim();
      }
      const rawMobile = extractField(normRow, ['mobile', 'mobile_number', 'mobile_no', 'phone', 'phone_number', 'contact', 'whatsapp', 'mob', 'mo_no', 'ph_no', 'cell', 'number']);
      let mobile = normalizeMobile(rawMobile);
      if (mobile.length < 10) {
        mobile = findAnyMobileInRow(normRow);
      }
      if (mobile.length < 10) continue;

      const fullName = extractField(normRow, ['full_name', 'fullname', 'guard_name', 'employee_name', 'user_name', 'name']) || `Guard ${mobile.slice(-4)}`;
      const designation = extractField(normRow, ['designation', 'role', 'post', 'rank']) || 'Forest Guard';
      const division = extractField(normRow, ['division', 'div']);
      const range = extractField(normRow, ['range', 'range_name']);
      const round = extractField(normRow, ['round', 'round_name']);
      const beat = extractField(normRow, ['beat', 'beat_name']);
      const status = (extractField(normRow, ['status', 'active', 'permission', 'allowed', 'enabled']) || 'active').toLowerCase();

      users[mobile] = {
        mobile,
        username: mobile,
        fullName: fullName.slice(0, 80),
        designation: designation.slice(0, 80),
        division: division.slice(0, 80),
        range: range.slice(0, 80),
        round: round.slice(0, 80),
        beat: beat.slice(0, 80),
        status: status.slice(0, 30)
      };
    }
  }
  return users;
}

function isUserActive(user) {
  const status = String((user && user.status) || 'active').trim().toLowerCase();
  return !['inactive', 'disabled', 'blocked', 'no', 'false', '0', 'revoked'].includes(status);
}

function postHttps(urlStr, headers, bodyStr) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const req = https.request({
      hostname: u.hostname,
      port: u.port || 443,
      path: u.pathname + u.search,
      method: 'POST',
      headers: Object.assign({ 'Content-Length': Buffer.byteLength(bodyStr) }, headers || {})
    }, res => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) resolve({ status: res.statusCode, body: data });
        else reject(new Error(`SMS gateway HTTP ${res.statusCode}: ${data.slice(0, 120)}`));
      });
    });
    req.on('error', reject);
    req.setTimeout(15000, () => req.destroy(new Error('SMS gateway timeout')));
    req.write(bodyStr);
    req.end();
  });
}

async function deliverOtpSms(mobile, otp, user) {
  const provider = String(process.env.OTP_SMS_PROVIDER || '').trim().toLowerCase();
  const message = `Your Central Chanda Forest GIS login OTP is ${otp}. Valid for 5 minutes.`;

  if (provider === 'fast2sms' && process.env.FAST2SMS_API_KEY) {
    await postHttps(
      'https://www.fast2sms.com/dev/bulkV2',
      {
        authorization: process.env.FAST2SMS_API_KEY,
        'Content-Type': 'application/json'
      },
      JSON.stringify({ route: 'otp', variables_values: otp, numbers: mobile })
    );
    return { deliveryMode: 'sms', demoOtp: null };
  }

  if (provider === 'msg91' && process.env.MSG91_AUTH_KEY && process.env.MSG91_TEMPLATE_ID) {
    await postHttps(
      'https://control.msg91.com/api/v5/otp',
      {
        authkey: process.env.MSG91_AUTH_KEY,
        'Content-Type': 'application/json'
      },
      JSON.stringify({
        template_id: process.env.MSG91_TEMPLATE_ID,
        mobile: mobile.startsWith('91') ? mobile : `91${mobile}`,
        otp
      })
    );
    return { deliveryMode: 'sms', demoOtp: null };
  }

  if (provider === 'twilio' && process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER) {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const auth = Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
    const toNum = mobile.startsWith('+') ? mobile : `+91${mobile}`;
    const body = new URLSearchParams({ To: toNum, From: process.env.TWILIO_FROM_NUMBER, Body: message }).toString();
    await postHttps(
      `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
      { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    );
    return { deliveryMode: 'sms', demoOtp: null };
  }

  if (provider === 'webhook' && process.env.OTP_WEBHOOK_URL) {
    await postHttps(
      process.env.OTP_WEBHOOK_URL,
      { 'Content-Type': 'application/json' },
      JSON.stringify({ mobile, otp, message, user })
    );
    return { deliveryMode: 'sms', demoOtp: null };
  }

  return { deliveryMode: 'demo', demoOtp: otp };
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  return new Promise(resolve => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 65536) raw = raw.slice(0, 65536);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(raw || '{}'));
      } catch (e) {
        resolve(null);
      }
    });
    req.on('error', () => resolve(null));
  });
}

module.exports = {
  OTP_TTL_SECONDS,
  normalizeMobile,
  loadAuthorizedUsersFromDatasheet,
  isUserActive,
  createOtpChallengeToken,
  verifyOtpChallengeToken,
  createSessionToken,
  verifySignedPayload,
  deliverOtpSms,
  sendJson,
  readJsonBody
};
