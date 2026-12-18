// byBadusha portfolio backend for Vercel + Supabase.
// Text, password and messages live in Supabase database tables; photos live in a Supabase Storage bucket.
const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');
const DEFAULTS = require('../data/content.json');

const BUCKET = 'photos';
const err = (code, message) => Object.assign(Error(message), { status: code });

let client;
const clean = v => String(v || '').trim().replace(/^["'`]+|["'`]+$/g, '').trim();
function db() {
  if (client) return client;
  let url = clean(process.env.SUPABASE_URL);
  const key = clean(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (!url || !key) throw err(503, 'Supabase is not connected yet. In Vercel open Settings > Environment Variables, add SUPABASE_URL and SUPABASE_SECRET_KEY, then redeploy.');
  const BAD_URL = 'SUPABASE_URL is wrong. In Vercel it must be the Project URL and look like https://abcdxyz.supabase.co (find it in Supabase under Project Settings > Data API).';
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(url) && !/^https?:\/\//i.test(url)) throw err(503, BAD_URL + ' You pasted a different kind of link.');
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  try { url = new URL(url); } catch (e) { throw err(503, BAD_URL); }
  if (/(^|\.)supabase\.com$/i.test(url.hostname)) throw err(503, BAD_URL + ' You pasted the dashboard link, not the Project URL.');
  if (!url.hostname.includes('.') && url.hostname !== 'localhost') throw err(503, BAD_URL);
  if (/^sb_publishable_/.test(key) || /^eyJ/.test(key) && /anon/.test(Buffer.from(key.split('.')[1] || '', 'base64').toString())) throw err(503, 'SUPABASE_SECRET_KEY holds the public key. Use the secret key that starts with sb_secret_ (Supabase > Project Settings > API Keys > Secret keys).');
  return client = createClient(url.origin, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
const SETUP_HELP = 'Supabase is connected but not set up. Open Supabase > SQL Editor, run the setup.sql file, then try again.';
const NO_REACH = 'Cannot reach Supabase. Check that SUPABASE_URL is exactly your Project URL, and that the project is not paused (open it in the Supabase dashboard).';
const dbProblem = e => /fetch failed|ENOTFOUND|ECONNREFUSED|timeout/i.test(String(e && (e.message || e.details))) ? NO_REACH : SETUP_HELP;
async function readKv(key) {
  const { data, error } = await db().from('kv').select('value').eq('key', key).maybeSingle();
  if (error) { console.error(error); throw err(503, dbProblem(error)); }
  return data ? data.value : null;
}
async function writeKv(key, value) {
  const { error } = await db().from('kv').upsert({ key, value });
  if (error) { console.error(error); throw err(500, 'Could not save. Check the logs in Vercel.'); }
}

// ---------- password + sessions
const hash = (pw, salt) => crypto.scryptSync(pw, salt, 64).toString('hex');
const same = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a)).digest(), crypto.createHash('sha256').update(String(b)).digest());
async function getAuth() {
  if (!process.env.ADMIN_PASSWORD) throw err(503, 'No password is set yet. In Vercel open Settings > Environment Variables, add ADMIN_PASSWORD, then redeploy.');
  return await readKv('auth');
}
const checkPassword = (pw, auth) => auth ? same(hash(String(pw), auth.salt), auth.hash) : same(pw, process.env.ADMIN_PASSWORD);
const sign = (exp, auth) => crypto.createHmac('sha256', process.env.ADMIN_PASSWORD + '|' + (auth ? auth.hash : '')).update(String(exp)).digest('hex');
function setSession(res, auth) {
  const exp = Date.now() + 12 * 3600e3;
  res.setHeader('Set-Cookie', `session=${exp}.${sign(exp, auth)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${process.env.VERCEL ? '; Secure' : ''}`);
}
function loggedIn(req, auth) {
  const m = /(?:^|;\s*)session=(\d+)\.([a-f0-9]{64})/.exec(req.headers.cookie || '');
  return !!m && +m[1] > Date.now() && same(m[2], sign(m[1], auth));
}

const hits = new Map();
function tooMany(key, max, minutes) {
  const now = Date.now(), l = (hits.get(key) || []).filter(t => now - t < minutes * 60e3);
  l.push(now); hits.set(key, l);
  return l.length > max;
}

// ---------- helpers
function json(res, code, body) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}
async function rawBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > 4.5e6) throw err(413, 'That file is too large'); chunks.push(c); }
  return Buffer.concat(chunks);
}
async function jsonBody(req) {
  if (!(req.headers['content-type'] || '').startsWith('application/json')) throw err(415, 'Expected JSON');
  try {
    let b = req.body;
    if (b === undefined || Buffer.isBuffer(b)) b = JSON.parse(await rawBody(req));
    return b || {};
  } catch (e) { throw e.status ? e : err(400, 'Invalid request'); }
}
function imageType(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return 'png';
  if (b.subarray(0, 4).toString() === 'GIF8') return 'gif';
  if (b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP') return 'webp';
  return null;
}
const MIME = { jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' };
function validContent(c) {
  const obj = v => v && typeof v === 'object' && !Array.isArray(v);
  return obj(c) && obj(c.text) && obj(c.images) &&
    ['works', 'stats', 'steps', 'tools', 'services', 'contacts'].every(k => Array.isArray(c[k]) && c[k].every(obj));
}
// remove uploaded photos that the site no longer uses (older than 1 hour)
async function sweep(c) {
  const used = JSON.stringify(c);
  const { data, error } = await db().storage.from(BUCKET).list('', { limit: 1000 });
  if (error) throw error;
  const old = (data || []).filter(f => /^up-/.test(f.name) && !used.includes(f.name) && Date.now() - new Date(f.created_at) > 3600e3).map(f => f.name);
  if (old.length) await db().storage.from(BUCKET).remove(old);
}

// ---------- routes
async function handle(req, res) {
  const q = new URL(req.url, 'http://x').searchParams, route = q.get('route'), m = req.method;

  if (route === 'site' && m === 'GET') {
    let c = DEFAULTS;
    try { c = (await readKv('content')) || DEFAULTS; } catch (e) { console.error(e); }
    res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    return res.end('window.SITE=' + JSON.stringify({ ...c, form: true }).replace(/</g, '\\u003c'));
  }

  if (route === 'contact' && m === 'POST') {
    const b = await jsonBody(req);
    if (b.website) return json(res, 200, { ok: true }); // spam trap
    const t = (v, n) => String(v || '').trim().slice(0, n);
    const row = { id: Date.now() + '-' + crypto.randomBytes(8).toString('hex'), name: t(b.name, 100), contact: t(b.contact, 200), message: t(b.message, 4000) };
    if (!row.name || !row.contact || !row.message) return json(res, 400, { error: 'Please fill in all three boxes' });
    if (tooMany('msg:' + req.headers['x-forwarded-for'], 5, 10)) return json(res, 429, { error: 'Too many messages. Try again in a few minutes.' });
    const { error } = await db().from('messages').insert(row);
    if (error) { console.error(error); return json(res, 503, { error: 'Messages are not available right now.' }); }
    return json(res, 200, { ok: true });
  }

  const auth = await getAuth();

  if (route === 'state' && m === 'GET') return json(res, 200, { loggedIn: loggedIn(req, auth) });
  if (route === 'login' && m === 'POST') {
    const b = await jsonBody(req), key = 'login:' + req.headers['x-forwarded-for'];
    if (tooMany(key, 10, 15)) return json(res, 429, { error: 'Too many tries. Wait 15 minutes.' });
    if (!checkPassword(b.password || '', auth)) { await new Promise(r => setTimeout(r, 800)); return json(res, 401, { error: 'Wrong password' }); }
    hits.delete(key); setSession(res, auth);
    return json(res, 200, { ok: true });
  }
  if (route === 'logout' && m === 'POST') {
    res.setHeader('Set-Cookie', 'session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
    return json(res, 200, { ok: true });
  }

  // everything below needs the admin to be logged in
  if (!loggedIn(req, auth)) return json(res, 401, { error: 'Please log in again' });

  if (route === 'content' && m === 'GET') return json(res, 200, (await readKv('content')) || DEFAULTS);
  if (route === 'content' && m === 'PUT') {
    const c = await jsonBody(req);
    if (!validContent(c)) return json(res, 400, { error: 'The content is not in the right shape' });
    delete c.form;
    await writeKv('content', c);
    try { await sweep(c); } catch (e) { console.error(e); }
    return json(res, 200, { ok: true });
  }
  if (route === 'upload' && m === 'POST') {
    const buf = await rawBody(req), ext = imageType(buf);
    if (!ext) return json(res, 400, { error: 'Only JPG, PNG, WEBP or GIF photos' });
    const name = 'up-' + crypto.randomBytes(12).toString('hex') + '.' + ext;
    const { error } = await db().storage.from(BUCKET).upload(name, buf, { contentType: MIME[ext], cacheControl: '31536000' });
    if (error) { console.error(error); return json(res, 500, { error: 'Could not store the photo. Did you run setup.sql in Supabase?' }); }
    return json(res, 200, { url: db().storage.from(BUCKET).getPublicUrl(name).data.publicUrl });
  }
  if (route === 'messages' && m === 'GET') {
    const { data, error } = await db().from('messages').select('*').order('created_at', { ascending: false }).limit(500);
    if (error) { console.error(error); throw err(503, dbProblem(error)); }
    return json(res, 200, data.map(r => ({ id: r.id, date: r.created_at, name: r.name, contact: r.contact, message: r.message })));
  }
  if (route === 'messages' && m === 'DELETE') {
    const id = q.get('id') || '';
    if (!/^\d+-[a-f0-9]+$/.test(id)) return json(res, 400, { error: 'Bad message id' });
    const { error } = await db().from('messages').delete().eq('id', id);
    if (error) { console.error(error); throw err(500, 'Could not delete the message'); }
    return json(res, 200, { ok: true });
  }
  if (route === 'password' && m === 'POST') {
    const b = await jsonBody(req);
    if (!checkPassword(b.current || '', auth)) return json(res, 400, { error: 'Your current password is wrong' });
    if (String(b.next || '').length < 8) return json(res, 400, { error: 'Use at least 8 characters' });
    const salt = crypto.randomBytes(16).toString('hex'), next = { salt, hash: hash(String(b.next), salt) };
    await writeKv('auth', next);
    setSession(res, next);
    return json(res, 200, { ok: true });
  }
  return json(res, 404, { error: 'Not found' });
}

module.exports = async (req, res) => {
  try { await handle(req, res); }
  catch (e) {
    if (!e.status) console.error(e);
    if (!res.headersSent) json(res, e.status || 500, { error: e.status ? e.message : 'Server error. Check the logs in Vercel.' });
  }
};
