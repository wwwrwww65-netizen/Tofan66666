import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const HOTSPOT_DIR = path.resolve(__dirname, 'Tofan-hash');
const PORT = 3000;

interface VoucherCard {
  code: string;
  password: string;
  label: string;
  totalSeconds: number;
  usedSeconds: number;
  totalBytes: number;
  usedBytesIn: number;
  usedBytesOut: number;
  status: 'active' | 'expired_time' | 'expired_quota' | 'in_use' | 'no_profile' | 'wrong_mac';
  domain: string;
}

interface RouterLogEntry {
  id: number;
  time: string;
  method: string;
  endpoint: string;
  query: Record<string, string>;
  action: string;
  loggedIn: boolean;
  error?: string;
}

interface ActiveSession {
  loggedIn: boolean;
  username: string;
  password: string;
  domain: string;
  ip: string;
  mac: string;
  nasId: string;
  trial: boolean;
  startedAt: number | null;
  lastTickAt: number | null;
  uptimeSecs: number;
  sessionTimeLeftSecs: number;
  bytesIn: number;
  bytesOut: number;
  remainBytesTotal: number;
  packetsIn: number;
  packetsOut: number;
  lastError: string;
}

const MB = 1024 * 1024;
const GB = 1024 * MB;

function createInitialCards(): VoucherCard[] {
  return [
    {
      code: '123456',
      password: '',
      label: 'كرت 250 ريال · 10 ساعات · 650 ميجا',
      totalSeconds: 10 * 3600,
      usedSeconds: 1425,
      totalBytes: 650 * MB,
      usedBytesIn: Math.floor(14 * MB),
      usedBytesOut: Math.floor(82 * MB),
      status: 'active',
      domain: '',
    },
    {
      code: '111111',
      password: '',
      label: 'كرت 100 ريال · 3 ساعات · 200 ميجا',
      totalSeconds: 3 * 3600,
      usedSeconds: 0,
      totalBytes: 200 * MB,
      usedBytesIn: 0,
      usedBytesOut: 0,
      status: 'active',
      domain: '',
    },
    {
      code: '555555',
      password: '',
      label: 'كرت 500 ريال · 25 ساعة · 1400 ميجا',
      totalSeconds: 25 * 3600,
      usedSeconds: 3600,
      totalBytes: 1400 * MB,
      usedBytesIn: Math.floor(45 * MB),
      usedBytesOut: Math.floor(210 * MB),
      status: 'active',
      domain: '512K/2048K',
    },
    {
      code: '999999',
      password: '',
      label: 'كرت 5000 ريال · شهر · 15 جيجا',
      totalSeconds: 30 * 24 * 3600,
      usedSeconds: 18400,
      totalBytes: 15 * GB,
      usedBytesIn: Math.floor(120 * MB),
      usedBytesOut: Math.floor(1.4 * GB),
      status: 'active',
      domain: '1024K/4096K',
    },
    {
      code: '222222',
      password: '',
      label: 'اختبار خطأ · انتهاء الوقت',
      totalSeconds: 3600,
      usedSeconds: 3600,
      totalBytes: 200 * MB,
      usedBytesIn: 10 * MB,
      usedBytesOut: 40 * MB,
      status: 'expired_time',
      domain: '',
    },
    {
      code: '333333',
      password: '',
      label: 'اختبار خطأ · انتهاء الرصيد',
      totalSeconds: 3600,
      usedSeconds: 1200,
      totalBytes: 200 * MB,
      usedBytesIn: 50 * MB,
      usedBytesOut: 150 * MB,
      status: 'expired_quota',
      domain: '',
    },
    {
      code: '444444',
      password: '',
      label: 'اختبار خطأ · مستخدم بجهاز آخر',
      totalSeconds: 10 * 3600,
      usedSeconds: 900,
      totalBytes: 650 * MB,
      usedBytesIn: 5 * MB,
      usedBytesOut: 25 * MB,
      status: 'in_use',
      domain: '',
    },
    {
      code: '666666',
      password: '',
      label: 'اختبار خطأ · كرت منتهي الصلاحية',
      totalSeconds: 0,
      usedSeconds: 0,
      totalBytes: 0,
      usedBytesIn: 0,
      usedBytesOut: 0,
      status: 'no_profile',
      domain: '',
    },
    {
      code: '777777',
      password: '',
      label: 'اختبار خطأ · مقترن بجهاز آخر (MAC)',
      totalSeconds: 10 * 3600,
      usedSeconds: 300,
      totalBytes: 650 * MB,
      usedBytesIn: 2 * MB,
      usedBytesOut: 10 * MB,
      status: 'wrong_mac',
      domain: '',
    },
  ];
}

let cards: VoucherCard[] = createInitialCards();
let acceptAnyCard = true;
let simulatedDownloadKBps = 240; // Simulated live download rate in KB/s
let simulatedUploadKBps = 48; // Simulated live upload rate in KB/s
let logSequence = 1;
let routerLogs: RouterLogEntry[] = [];

const session: ActiveSession = {
  loggedIn: false,
  username: '',
  password: '',
  domain: '',
  ip: '10.5.50.24',
  mac: 'A4:83:E7:2B:91:C4',
  nasId: 'Tofan-Net-RB4011',
  trial: false,
  startedAt: null,
  lastTickAt: null,
  uptimeSecs: 0,
  sessionTimeLeftSecs: 0,
  bytesIn: 0,
  bytesOut: 0,
  remainBytesTotal: 0,
  packetsIn: 0,
  packetsOut: 0,
  lastError: '',
};

function formatMikrotikDuration(totalSecs: number): string {
  const s = Math.max(0, Math.floor(totalSecs));
  if (s === 0) return '0s';
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  let out = '';
  if (days > 0) out += `${days}d`;
  if (hours > 0) out += `${hours}h`;
  if (mins > 0) out += `${mins}m`;
  if (secs > 0 || out === '') out += `${secs}s`;
  return out;
}

function formatMikrotikBytesNice(bytes: number): string {
  const b = Math.max(0, bytes);
  if (b >= GB) return `${(b / GB).toFixed(2)} GiB`;
  if (b >= MB) return `${(b / MB).toFixed(1)} MiB`;
  if (b >= 1024) return `${(b / 1024).toFixed(1)} KiB`;
  return `${Math.floor(b)} B`;
}

function escapeMac(mac: string): string {
  return encodeURIComponent(mac);
}

function pushLog(req: Request, action: string, error?: string) {
  const query: Record<string, string> = {};
  for (const [k, v] of Object.entries(req.query)) {
    query[k] = Array.isArray(v) ? String(v[0]) : String(v ?? '');
  }
  const now = new Date();
  const time = now.toTimeString().slice(0, 8);
  routerLogs.unshift({
    id: logSequence++,
    time,
    method: req.method,
    endpoint: req.path,
    query,
    action,
    loggedIn: session.loggedIn,
    error,
  });
  if (routerLogs.length > 60) {
    routerLogs = routerLogs.slice(0, 60);
  }
}

function syncActiveSessionStats() {
  if (!session.loggedIn || !session.lastTickAt) return;
  const now = Date.now();
  const elapsedSecs = Math.floor((now - session.lastTickAt) / 1000);
  if (elapsedSecs <= 0) return;

  session.lastTickAt = now;
  session.uptimeSecs += elapsedSecs;

  const dlDelta = Math.floor(elapsedSecs * simulatedDownloadKBps * 1024);
  const ulDelta = Math.floor(elapsedSecs * simulatedUploadKBps * 1024);

  session.bytesOut += dlDelta;
  session.bytesIn += ulDelta;
  session.packetsOut += Math.max(1, Math.floor(dlDelta / 1400));
  session.packetsIn += Math.max(1, Math.floor(ulDelta / 900));

  if (session.sessionTimeLeftSecs > 0) {
    session.sessionTimeLeftSecs = Math.max(0, session.sessionTimeLeftSecs - elapsedSecs);
  }
  if (session.remainBytesTotal > 0) {
    session.remainBytesTotal = Math.max(0, session.remainBytesTotal - (dlDelta + ulDelta));
  }

  const card = cards.find((c) => c.code === session.username);
  if (card) {
    card.usedSeconds = session.uptimeSecs;
    card.usedBytesIn = session.bytesIn;
    card.usedBytesOut = session.bytesOut;
    if (card.totalSeconds > 0 && session.sessionTimeLeftSecs <= 0) {
      card.status = 'expired_time';
      session.loggedIn = false;
      session.lastError = 'uptime limit reached';
      return;
    }
    if (card.totalBytes > 0 && session.remainBytesTotal <= 0) {
      card.status = 'expired_quota';
      session.loggedIn = false;
      session.lastError = 'traffic limit reached';
      return;
    }
  }
}

function getTemplateVars(req: Request, errorOverride = ''): Record<string, string> {
  syncActiveSessionStats();
  const varParam = typeof req.query.var === 'string' ? req.query.var : '';
  const remainIn = Math.floor(session.remainBytesTotal * 0.2);
  const remainOut = Math.max(0, session.remainBytesTotal - remainIn);

  return {
    var: varParam,
    error: errorOverride,
    'error-orig': errorOverride,
    'logged-in': session.loggedIn ? 'yes' : 'no',
    username: session.username,
    ip: session.ip,
    mac: session.mac,
    'mac-esc': escapeMac(session.mac),
    identity: session.nasId,
    domain: session.domain,
    'link-orig': '/hotspot/index.html',
    'link-orig-esc': encodeURIComponent('/hotspot/index.html'),
    'link-login-only': '/login',
    'link-logout': '/logout',
    'link-status': '/status',
    'bytes-in': String(session.bytesIn),
    'bytes-out': String(session.bytesOut),
    'bytes-in-nice': formatMikrotikBytesNice(session.bytesIn),
    'bytes-out-nice': formatMikrotikBytesNice(session.bytesOut),
    'remain-bytes-total': session.remainBytesTotal > 0 ? String(session.remainBytesTotal) : '0',
    'remain-bytes-in': String(remainIn),
    'remain-bytes-out': String(remainOut),
    'packets-in': String(session.packetsIn),
    'packets-out': String(session.packetsOut),
    'session-time-left': session.sessionTimeLeftSecs > 0 ? formatMikrotikDuration(session.sessionTimeLeftSecs) : '',
    'session-time-left-secs': String(session.sessionTimeLeftSecs),
    uptime: formatMikrotikDuration(session.uptimeSecs),
    'uptime-secs': String(session.uptimeSecs),
    trial: session.trial ? 'yes' : 'no',
  };
}

/**
 * Evaluates MikroTik RouterOS Hotspot template conditionals ($(if ...), $(else), $(endif))
 * and variable substitutions ($(var-name)) directly against the untouched files in Tofan-hash/.
 */
function renderMikrotikTemplate(fileName: string, vars: Record<string, string>): string {
  const filePath = path.join(HOTSPOT_DIR, fileName);
  const raw = fs.readFileSync(filePath, 'utf-8');

  const lines = raw.split(/\r?\n/);
  const stack: Array<{ parentActive: boolean; conditionMatched: boolean; branchActive: boolean }> = [];
  const outLines: string[] = [];

  const isCurrentlyActive = () => stack.every((frame) => frame.branchActive);

  for (const line of lines) {
    const trimmed = line.trim();
    const ifMatch = trimmed.match(/^\$\(if\s+([a-zA-Z0-9_-]+)\s*(==|!=)\s*"([^"]*)"\)$/);
    const ifBoolMatch = trimmed.match(/^\$\(if\s+([a-zA-Z0-9_-]+)\)$/);

    if (ifMatch) {
      const [, key, op, expected] = ifMatch;
      const actual = vars[key] ?? '';
      const cond = op === '==' ? actual === expected : actual !== expected;
      const parentActive = isCurrentlyActive();
      stack.push({ parentActive, conditionMatched: cond, branchActive: parentActive && cond });
      continue;
    }

    if (ifBoolMatch) {
      const [, key] = ifBoolMatch;
      const actual = vars[key] ?? '';
      const cond = actual !== '' && actual !== 'no' && actual !== 'false' && actual !== '0';
      const parentActive = isCurrentlyActive();
      stack.push({ parentActive, conditionMatched: cond, branchActive: parentActive && cond });
      continue;
    }

    if (trimmed === '$(else)') {
      const top = stack[stack.length - 1];
      if (top) {
        top.branchActive = top.parentActive && !top.conditionMatched;
      }
      continue;
    }

    if (trimmed === '$(endif)') {
      stack.pop();
      continue;
    }

    if (isCurrentlyActive()) {
      const replaced = line.replace(/\$\(([a-zA-Z0-9_-]+)\)/g, (_, name: string) => {
        const val = vars[name] ?? '';
        // Escape JSON quotes when rendering JSON templates
        return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      });
      outLines.push(replaced);
    }
  }

  return outLines.join('\n').trim();
}

function attemptLogin(usernameRaw: string, passwordRaw: string, domainRaw: string): { ok: boolean; error?: string } {
  const cleanUser = usernameRaw.trim();
  const cleanPass = passwordRaw.trim();
  const cleanDomain = domainRaw.trim();

  if (!cleanUser) {
    return { ok: false, error: 'invalid username or password' };
  }

  // Support Tofan-hash Loan ("سلفني") or Trial cards (T-<mac> or matching mac)
  const isLoanOrTrial =
    cleanUser.startsWith('T-') ||
    cleanUser.toLowerCase() === 'trial' ||
    cleanUser.includes(session.mac);

  if (isLoanOrTrial) {
    session.loggedIn = true;
    session.username = cleanUser;
    session.password = cleanPass;
    session.domain = cleanDomain;
    session.trial = true;
    session.startedAt = Date.now();
    session.lastTickAt = Date.now();
    session.uptimeSecs = 0;
    session.sessionTimeLeftSecs = 15 * 60;
    session.bytesIn = 0;
    session.bytesOut = 0;
    session.remainBytesTotal = 25 * MB;
    session.packetsIn = 0;
    session.packetsOut = 0;
    session.lastError = '';
    return { ok: true };
  }

  let card = cards.find((c) => c.code === cleanUser);

  if (!card && acceptAnyCard) {
    card = {
      code: cleanUser,
      password: cleanPass,
      label: `كرت محاكاة · ${cleanUser}`,
      totalSeconds: 10 * 3600,
      usedSeconds: 0,
      totalBytes: 650 * MB,
      usedBytesIn: 0,
      usedBytesOut: 0,
      status: 'active',
      domain: cleanDomain,
    };
    cards.unshift(card);
  }

  if (!card) {
    session.loggedIn = false;
    session.lastError = 'invalid username or password';
    return { ok: false, error: 'invalid username or password' };
  }

  // In accept-any-card simulation mode, allow any card code (even common numeric codes) to log in cleanly
  if (acceptAnyCard && card.status !== 'active') {
    card.status = 'active';
    if (card.totalSeconds <= card.usedSeconds) {
      card.totalSeconds = 10 * 3600;
      card.usedSeconds = 0;
    }
    if (card.totalBytes <= card.usedBytesIn + card.usedBytesOut) {
      card.totalBytes = 650 * MB;
      card.usedBytesIn = 0;
      card.usedBytesOut = 0;
    }
  }

  if (!acceptAnyCard && card.password && card.password !== cleanPass) {
    session.loggedIn = false;
    session.lastError = 'invalid password';
    return { ok: false, error: 'invalid password' };
  }

  if (card.status === 'expired_time') {
    session.loggedIn = false;
    session.lastError = 'uptime limit reached';
    return { ok: false, error: 'uptime limit reached' };
  }
  if (card.status === 'expired_quota') {
    session.loggedIn = false;
    session.lastError = 'traffic limit reached';
    return { ok: false, error: 'traffic limit reached' };
  }
  if (card.status === 'in_use') {
    session.loggedIn = false;
    session.lastError = 'simultaneous session limit reached';
    return { ok: false, error: 'simultaneous session limit reached' };
  }
  if (card.status === 'no_profile') {
    session.loggedIn = false;
    session.lastError = 'no valid profile found';
    return { ok: false, error: 'no valid profile found' };
  }
  if (card.status === 'wrong_mac') {
    session.loggedIn = false;
    session.lastError = 'invalid Calling-Station-Id';
    return { ok: false, error: 'invalid Calling-Station-Id' };
  }

  const resolvedDomain = cleanDomain || card.domain || '';
  card.domain = resolvedDomain;

  session.loggedIn = true;
  session.username = card.code;
  session.password = cleanPass;
  session.domain = resolvedDomain;
  session.trial = false;
  session.startedAt = Date.now();
  session.lastTickAt = Date.now();
  session.uptimeSecs = card.usedSeconds;
  session.sessionTimeLeftSecs = Math.max(0, card.totalSeconds - card.usedSeconds);
  session.bytesIn = card.usedBytesIn;
  session.bytesOut = card.usedBytesOut;
  session.remainBytesTotal = Math.max(0, card.totalBytes - (card.usedBytesIn + card.usedBytesOut));
  session.packetsIn = Math.floor(card.usedBytesIn / 900);
  session.packetsOut = Math.floor(card.usedBytesOut / 1400);
  session.lastError = '';

  return { ok: true };
}

function performLogout() {
  syncActiveSessionStats();
  session.loggedIn = false;
  session.lastTickAt = null;
}

function sendRenderedTemplate(req: Request, res: Response, templateFile: string, errorOverride = '') {
  const vars = getTemplateVars(req, errorOverride);
  const rendered = renderMikrotikTemplate(templateFile, vars);
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  if (vars.var) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
  } else {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
  }
  res.status(200).send(rendered);
}

async function startServer() {
  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // =========================================================================
  // 1. MIKROTIK ROUTEROS HOTSPOT EMULATED ENDPOINTS (Root + /hotspot/*)
  // =========================================================================

  const handleLogin = (req: Request, res: Response) => {
    const username = typeof req.query.username === 'string' ? req.query.username : (typeof req.body?.username === 'string' ? req.body.username : '');
    const password = typeof req.query.password === 'string' ? req.query.password : (typeof req.body?.password === 'string' ? req.body.password : '');
    const domain = typeof req.query.domain === 'string' ? req.query.domain : (typeof req.body?.domain === 'string' ? req.body.domain : '');
    const hasCredentials = typeof req.query.username === 'string' || typeof req.body?.username === 'string';

    if (hasCredentials) {
      const result = attemptLogin(username, password, domain);
      if (result.ok) {
        pushLog(req, 'onLoggedIn');
        return sendRenderedTemplate(req, res, 'alogin.html');
      } else {
        pushLog(req, 'onLoginError', result.error);
        return sendRenderedTemplate(req, res, 'login.html', result.error);
      }
    }

    syncActiveSessionStats();
    if (session.loggedIn) {
      pushLog(req, 'onLoggedIn');
      return sendRenderedTemplate(req, res, 'alogin.html');
    }

    pushLog(req, 'onLoginStart');
    return sendRenderedTemplate(req, res, 'login.html');
  };

  const handleStatus = (req: Request, res: Response) => {
    syncActiveSessionStats();
    if (!session.loggedIn) {
      // On real MikroTik, requesting /status while not logged in redirects/responds with login.html
      pushLog(req, 'onLoginStart');
      return sendRenderedTemplate(req, res, 'login.html');
    }
    return sendRenderedTemplate(req, res, 'status.html');
  };

  const handleLogout = (req: Request, res: Response) => {
    performLogout();
    pushLog(req, 'onLoggedOut');
    return sendRenderedTemplate(req, res, 'logout.html');
  };

  const handleAlogin = (req: Request, res: Response) => {
    syncActiveSessionStats();
    pushLog(req, 'onLoggedIn');
    return sendRenderedTemplate(req, res, 'alogin.html');
  };

  const handleRedirect = (req: Request, res: Response) => {
    syncActiveSessionStats();
    pushLog(req, 'onLoggedIn');
    return sendRenderedTemplate(req, res, 'redirect.html');
  };

  // Mount at root AND under /hotspot so both absolute (/login) and relative (status?var=callBack) calls work identically
  for (const prefix of ['', '/hotspot']) {
    app.all(`${prefix}/login`, handleLogin);
    app.all(`${prefix}/login.html`, handleLogin);
    app.all(`${prefix}/status`, handleStatus);
    app.all(`${prefix}/status.html`, handleStatus);
    app.all(`${prefix}/logout`, handleLogout);
    app.all(`${prefix}/logout.html`, handleLogout);
    app.all(`${prefix}/alogin`, handleAlogin);
    app.all(`${prefix}/alogin.html`, handleAlogin);
    app.all(`${prefix}/redirect`, handleRedirect);
    app.all(`${prefix}/redirect.html`, handleRedirect);
  }

  // Fallback for root-relative assets that quran-reader.js or other Tofan-hash scripts may request
  app.get('/js/quran-surahs.json', (_req, res) => {
    res.sendFile(path.join(HOTSPOT_DIR, 'js', 'quran-surahs.json'));
  });
  app.get('/api/quran/info', (_req, res) => {
    res.json({ available: true, surahs: 114, source: 'Tofan-hash/js/quran-surahs.json' });
  });

  // Serve ALL untouched files in Tofan-hash/ cleanly under /hotspot
  app.use(
    '/hotspot',
    express.static(HOTSPOT_DIR, {
      index: 'index.html',
      etag: false,
      setHeaders: (res) => {
        res.setHeader('Cache-Control', 'no-store');
      },
    }),
  );

  // =========================================================================
  // 2. SIMULATOR CONTROL API (/api/sim/*)
  // =========================================================================

  app.get('/api/sim/state', (_req, res) => {
    syncActiveSessionStats();
    res.json({
      session: {
        ...session,
        uptimeFormatted: formatMikrotikDuration(session.uptimeSecs),
        timeLeftFormatted: session.sessionTimeLeftSecs > 0 ? formatMikrotikDuration(session.sessionTimeLeftSecs) : 'مفتوح',
        bytesInNice: formatMikrotikBytesNice(session.bytesIn),
        bytesOutNice: formatMikrotikBytesNice(session.bytesOut),
        remainBytesNice: session.remainBytesTotal > 0 ? formatMikrotikBytesNice(session.remainBytesTotal) : 'مفتوح',
      },
      config: {
        acceptAnyCard,
        simulatedDownloadKBps,
        simulatedUploadKBps,
      },
      cards,
      logs: routerLogs,
      extractedFilesCount: 57,
      hotspotFolder: 'Tofan-hash',
    });
  });

  app.post('/api/sim/login', (req, res) => {
    const code = String(req.body?.code ?? '').trim();
    const password = String(req.body?.password ?? '').trim();
    const domain = String(req.body?.domain ?? '').trim();
    const result = attemptLogin(code, password, domain);
    pushLog(req, result.ok ? 'onLoggedIn (Simulator)' : 'onLoginError (Simulator)', result.error);
    res.json({ ok: result.ok, error: result.error, session });
  });

  app.post('/api/sim/logout', (req, res) => {
    performLogout();
    pushLog(req, 'onLoggedOut (Simulator)');
    res.json({ ok: true, session });
  });

  app.post('/api/sim/config', (req, res) => {
    if (typeof req.body?.acceptAnyCard === 'boolean') {
      acceptAnyCard = req.body.acceptAnyCard;
    }
    if (typeof req.body?.simulatedDownloadKBps === 'number') {
      simulatedDownloadKBps = Math.max(0, Math.min(20000, req.body.simulatedDownloadKBps));
    }
    if (typeof req.body?.simulatedUploadKBps === 'number') {
      simulatedUploadKBps = Math.max(0, Math.min(5000, req.body.simulatedUploadKBps));
    }
    if (typeof req.body?.ip === 'string' && req.body.ip.trim()) {
      session.ip = req.body.ip.trim();
    }
    if (typeof req.body?.mac === 'string' && req.body.mac.trim()) {
      session.mac = req.body.mac.trim();
    }
    res.json({
      ok: true,
      config: { acceptAnyCard, simulatedDownloadKBps, simulatedUploadKBps },
      session,
    });
  });

  app.post('/api/sim/cards', (req, res) => {
    const code = String(req.body?.code ?? '').trim();
    const hours = Number(req.body?.hours ?? 10);
    const megabytes = Number(req.body?.megabytes ?? 650);
    const label = String(req.body?.label ?? '').trim() || `كرت مخصص · ${hours} ساعة · ${megabytes} ميجا`;
    if (!code) {
      return res.status(400).json({ ok: false, error: 'يرجى إدخال رقم الكرت' });
    }
    const existingIdx = cards.findIndex((c) => c.code === code);
    const newCard: VoucherCard = {
      code,
      password: String(req.body?.password ?? ''),
      label,
      totalSeconds: Math.max(60, Math.floor(hours * 3600)),
      usedSeconds: 0,
      totalBytes: Math.max(MB, Math.floor(megabytes * MB)),
      usedBytesIn: 0,
      usedBytesOut: 0,
      status: 'active',
      domain: '',
    };
    if (existingIdx >= 0) {
      cards[existingIdx] = newCard;
    } else {
      cards.unshift(newCard);
    }
    res.json({ ok: true, card: newCard, cards });
  });

  app.post('/api/sim/reset', (req, res) => {
    cards = createInitialCards();
    performLogout();
    session.username = '';
    session.password = '';
    session.domain = '';
    session.uptimeSecs = 0;
    session.sessionTimeLeftSecs = 0;
    session.bytesIn = 0;
    session.bytesOut = 0;
    session.remainBytesTotal = 0;
    session.lastError = '';
    routerLogs = [];
    pushLog(req, 'Simulator Reset');
    res.json({ ok: true });
  });

  app.post('/api/sim/logs/clear', (_req, res) => {
    routerLogs = [];
    res.json({ ok: true });
  });

  // =========================================================================
  // 3. VITE / STATIC FRONTEND SERVING
  // =========================================================================

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Tofan-hash MikroTik Hotspot Simulator running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
