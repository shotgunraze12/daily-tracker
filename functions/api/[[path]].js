// Backend: Cloudflare Worker + D1 (binding: DB)

const json = (d, s = 200, headers = {}) =>
  new Response(JSON.stringify(d), {
    status: s,
    headers: { 'content-type': 'application/json', ...headers },
  });

function parseUsers(raw) {
  const map = new Map();
  String(raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .forEach((entry) => {
      const idx = entry.indexOf(':');
      if (idx > 0) {
        const email = entry.slice(0, idx).trim().toLowerCase();
        const pin = entry.slice(idx + 1).trim();
        if (email && pin) map.set(email, pin);
      }
    });
  return map;
}

function getCookie(req, name) {
  const m = (req.headers.get('Cookie') || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
  return m ? decodeURIComponent(m[1]) : '';
}

async function signToken(payload, secret) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bytes = enc.encode(JSON.stringify(payload));
  const data = btoa(String.fromCharCode(...bytes));
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  const sig = btoa(String.fromCharCode(...new Uint8Array(sigBuf)));
  return data + '.' + sig;
}

async function verifyToken(token, secret) {
  try {
    if (!token || !token.includes('.')) return null;
    const [data, sig] = token.split('.');
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    const sigBytes = Uint8Array.from(atob(sig), (c) => c.charCodeAt(0));
    const ok = await crypto.subtle.verify('HMAC', key, sigBytes, enc.encode(data));
    if (!ok) return null;
    const bin = atob(data);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const payload = JSON.parse(new TextDecoder().decode(bytes));
    if (!payload.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

function cleanNum(v) {
  const n = parseFloat(String(v ?? '0').replace(',', '.').replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? Math.round(n) : 0;
}

function cleanDate(v) {
  const s = String(v || '').trim();
  const m = s.match(/(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

async function ensureWorkoutsTable(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS workouts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL,
        date TEXT NOT NULL,
        title TEXT NOT NULL,
        duration_min INTEGER DEFAULT 0,
        calories INTEGER DEFAULT 0,
        source TEXT DEFAULT 'Hevy',
        ext_id TEXT NOT NULL,
        UNIQUE(email, ext_id)
      )`
    )
    .run();
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS workout_proofs (
        workout_id INTEGER PRIMARY KEY,
        email TEXT NOT NULL,
        image TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`
    )
    .run();
}

function normalizeWorkout(raw) {
  const date = cleanDate(raw?.date);
  const title = String(raw?.title || 'Strength Training').trim().slice(0, 120) || 'Strength Training';
  const durationMin = cleanNum(raw?.duration_min ?? raw?.duration);
  const calories = cleanNum(raw?.calories);
  const source = String(raw?.source || 'Hevy').trim().slice(0, 40) || 'Hevy';
  const startTime = String(raw?.start_time || '').trim();
  const explicitExt = String(raw?.ext_id || '').trim().slice(0, 120);
  const extId = explicitExt || (startTime ? (date + '_' + startTime) : (date + '_' + title.toLowerCase() + '_' + durationMin));
  const rawImg = String(raw?.proof_image || '').trim();
  const proofImage = /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/i.test(rawImg) && rawImg.length <= 450000 ? rawImg : '';
  return { date, title, durationMin, calories, source, extId, proofImage };
}

async function runBatched(db, stmts, size = 50) {
  for (let i = 0; i < stmts.length; i += size) {
    await db.batch(stmts.slice(i, i + size));
  }
}

async function saveWorkouts(db, email, rows) {
  await ensureWorkoutsTable(db);
  const list = rows.map(normalizeWorkout);
  if (!list.length) return { synced: [], auto_checked: 0 };

  const upsertWorkout = db.prepare(
    `INSERT INTO workouts (email, date, title, duration_min, calories, source, ext_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(email, ext_id) DO UPDATE SET
       title = excluded.title,
       duration_min = excluded.duration_min,
       calories = excluded.calories,
       source = excluded.source`
  );
  await runBatched(db, list.map((w) => upsertWorkout.bind(email, w.date, w.title, w.durationMin, w.calories, w.source, w.extId)));

  const withProof = list.filter((w) => w.proofImage);
  if (withProof.length) {
    const now = new Date().toISOString();
    const upsertProof = db.prepare(
      `INSERT INTO workout_proofs (workout_id, email, image, created_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(workout_id) DO UPDATE SET image = excluded.image, created_at = excluded.created_at`
    );
    const proofStmts = [];
    for (const w of withProof) {
      const row = await db.prepare('SELECT id FROM workouts WHERE email = ? AND ext_id = ?').bind(email, w.extId).first();
      if (row?.id) proofStmts.push(upsertProof.bind(row.id, email, w.proofImage, now));
    }
    if (proofStmts.length) await runBatched(db, proofStmts);
  }

  const matchedHabits = (
    await db
      .prepare(
        `SELECT id, kind, target FROM habits
         WHERE owner IN ('*', ?)
           AND (LOWER(name) LIKE '%olahraga%' OR LOWER(name) LIKE '%workout%' OR LOWER(name) LIKE '%gym%' OR LOWER(name) LIKE '%latihan%')`
      )
      .bind(email)
      .all()
  ).results;

  if (matchedHabits.length) {
    const maxDurByDate = new Map();
    for (const w of list) {
      maxDurByDate.set(w.date, Math.max(maxDurByDate.get(w.date) || 0, w.durationMin || 0));
    }
    const upsertLog = db.prepare(
      'INSERT INTO logs (habit_id, email, date, value) VALUES (?,?,?,?) ON CONFLICT(habit_id, email, date) DO UPDATE SET value = excluded.value'
    );
    const logStmts = [];
    for (const [date, maxDur] of maxDurByDate.entries()) {
      for (const h of matchedHabits) {
        const val = h.kind === 'count' ? Math.max(h.target || 1, maxDur || 1) : 1;
        logStmts.push(upsertLog.bind(h.id, email, date, val));
      }
    }
    if (logStmts.length) await runBatched(db, logStmts);
  }

  return { synced: list, auto_checked: matchedHabits.length };
}

async function ensureRecipesTable(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS recipes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        owner TEXT NOT NULL,
        name TEXT NOT NULL,
        categories TEXT DEFAULT '',
        instructions TEXT DEFAULT '',
        serves INTEGER DEFAULT 1,
        calories_per_serve INTEGER DEFAULT 0,
        created_by TEXT
      )`
    )
    .run();
}

async function handleApi(request, env, pathParts) {
  const users = parseUsers(env.USERS);
  const rawUsers = env.USERS || 'default';
  const secret = env.AUTH_SECRET || ('tr-secret-' + rawUsers);
  const isHttps = new URL(request.url).protocol === 'https:';
  const secureFlag = isHttps ? '; Secure' : '';
  const [res, id] = pathParts;
  const method = request.method;
  const body = method === 'POST' || method === 'PATCH' ? await request.json().catch(() => ({})) : {};
  const db = env.DB;

  if (res === 'workout-sync' && method === 'POST') {
    const authHdr = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
    const urlToken = new URL(request.url).searchParams.get('token') || '';
    const token = authHdr || urlToken || String(body.token || '').trim();
    const expectedSecret = String(env.WEBHOOK_SECRET || '').trim();

    if (!expectedSecret) {
      return json({ error: 'Variabel WEBHOOK_SECRET belum diatur di Cloudflare.' }, 500);
    }
    if (!token || token !== expectedSecret) {
      return json({ error: 'Token webhook tidak valid.' }, 401);
    }

    const email = String(body.email || '').trim().toLowerCase();
    if (!email || !users.has(email)) {
      return json({ error: 'Email tidak terdaftar di USERS.' }, 400);
    }

    try {
      const { synced, auto_checked } = await saveWorkouts(db, email, [body]);
      const w = synced[0];
      return json({ ok: true, synced: { email, date: w.date, title: w.title, duration_min: w.durationMin, calories: w.calories }, auto_checked });
    } catch (e) {
      return json({ error: 'Gagal menyimpan data olahraga.' }, 500);
    }
  }

  if (res === 'login' && method === 'POST') {
    if (!users.size) {
      return json({ error: 'Variabel USERS belum diatur di Cloudflare.' }, 500);
    }
    const email = (body.email || '').trim().toLowerCase();
    const pin = String(body.pin || '').trim();
    if (!email || !pin) return json({ error: 'Email dan PIN wajib diisi.' }, 400);

    const expectedPin = users.get(email);
    if (!expectedPin || expectedPin !== pin) {
      return json({ error: 'Email atau PIN salah.' }, 401);
    }

    const exp = Date.now() + 30 * 24 * 60 * 60 * 1000;
    const token = await signToken({ email, exp }, secret);
    const cookie = 'tr_session=' + encodeURIComponent(token) + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + (30 * 86400) + secureFlag;
    return json({ ok: true, me: email }, 200, { 'Set-Cookie': cookie });
  }

  if (res === 'logout' && method === 'POST') {
    const cookie = 'tr_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' + secureFlag;
    return json({ ok: true }, 200, { 'Set-Cookie': cookie });
  }

  const session = await verifyToken(getCookie(request, 'tr_session'), secret);
  const email = session?.email || '';
  if (!email || !users.has(email)) {
    return json({ error: 'Silakan login terlebih dahulu.' }, 401);
  }

  try {
    if (res === 'state' && method === 'GET') {
      await ensureWorkoutsTable(db);
      await ensureRecipesTable(db);
      const since = new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10);
      const items = (await db.prepare('SELECT * FROM items ORDER BY in_date DESC, id DESC LIMIT 500').all()).results;
      const habits = (await db.prepare("SELECT * FROM habits WHERE owner IN ('*', ?) ORDER BY id").bind(email).all()).results;
      const logs = (
        await db
          .prepare(
            "SELECT l.habit_id, l.email, l.date, l.value FROM logs l JOIN habits h ON h.id = l.habit_id WHERE l.date >= ? AND (h.owner = '*' OR l.email = ?)"
          )
          .bind(since, email)
          .all()
      ).results;
      const workouts = (
        await db
          .prepare(
            `SELECT w.*, CASE WHEN p.workout_id IS NOT NULL THEN 1 ELSE 0 END AS has_proof
             FROM workouts w
             LEFT JOIN workout_proofs p ON p.workout_id = w.id
             ORDER BY w.date DESC, w.id DESC LIMIT 60`
          )
          .all()
      ).results;
      const recipes = (await db.prepare('SELECT id, name, categories, instructions, serves, calories_per_serve FROM recipes WHERE owner IN ("*", ?) ORDER BY name').bind(email).all()).results;
      return json({ me: email, items, habits, logs, workouts, recipes });
    }

    if (res === 'workout-ocr' && method === 'POST') {
      const apiKey = String(env.GEMINI_API_KEY || '').trim();
      const rawImg = String(body.image || '').trim();
      const m = rawImg.match(/^data:(image\/(?:png|jpe?g|webp));base64,([A-Za-z0-9+/=]+)$/i);
      if (!apiKey || !m || rawImg.length > 450000) {
        return json({ ok: true, manual: true });
      }
      try {
        const todayWib = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
        const prompt = `Extract workout summary from this screenshot. Today is ${todayWib}. Return ONLY valid JSON with keys: title (string, concise workout name in Indonesian/English), date (YYYY-MM-DD, use ${todayWib} if unclear), duration_min (integer minutes, 0 if unclear), calories (integer kcal, 0 if not shown).`;
        const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: m[1].toLowerCase(), data: m[2] } }] }],
            generationConfig: { responseMimeType: 'application/json' },
          }),
        });
        if (!resp.ok) return json({ ok: true, manual: true });
        const data = await resp.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const parsed = JSON.parse(text);
        return json({
          ok: true,
          parsed: {
            title: String(parsed?.title || '').trim().slice(0, 120),
            date: cleanDate(parsed?.date || todayWib),
            duration_min: cleanNum(parsed?.duration_min),
            calories: cleanNum(parsed?.calories),
          },
        });
      } catch {
        return json({ ok: true, manual: true });
      }
    }

    if (res === 'workouts' && id && method === 'GET') {
      await ensureWorkoutsTable(db);
      const row = await db.prepare('SELECT image FROM workout_proofs WHERE workout_id = ?').bind(Number(id)).first();
      if (!row) return json({ error: 'Bukti screenshot tidak ditemukan.' }, 404);
      return json({ image: row.image });
    }

    if (res === 'workouts' && method === 'POST') {
      const list = Array.isArray(body.workouts) ? body.workouts : [body];
      if (!list.length || list.length > 500) {
        return json({ error: 'Jumlah latihan tidak valid (maksimal 500 per impor).' }, 400);
      }
      if (!body.workouts && body.proof_image && !/^data:image\/(png|jpe?g|webp);base64,/i.test(String(body.proof_image))) {
        return json({ error: 'Format gambar bukti tidak valid.' }, 400);
      }
      const { synced, auto_checked } = await saveWorkouts(db, email, list);
      return json({ ok: true, count: synced.length, auto_checked });
    }

    if (res === 'workouts' && id && method === 'DELETE') {
      const w = await db.prepare('SELECT id FROM workouts WHERE id = ? AND email = ?').bind(Number(id), email).first();
      if (w) {
        await db.batch([
          db.prepare('DELETE FROM workout_proofs WHERE workout_id = ?').bind(w.id),
          db.prepare('DELETE FROM workouts WHERE id = ?').bind(w.id),
        ]);
      }
      return json({ ok: true });
    }

    if (res === 'items' && method === 'POST') {
      const name = (body.name || '').trim();
      if (!name) return json({ error: 'Nama barang wajib diisi.' }, 400);
      await db
        .prepare('INSERT INTO items (name, unit, qty, in_date, note, created_by) VALUES (?,?,?,?,?,?)')
        .bind(name, (body.unit || '').trim(), Number(body.qty) || 1, body.in_date, (body.note || '').trim(), email)
        .run();
      return json({ ok: true });
    }
    if (res === 'items' && id && method === 'PATCH') {
      await db.prepare('UPDATE items SET out_date = ? WHERE id = ?').bind(body.out_date || null, Number(id)).run();
      return json({ ok: true });
    }
    if (res === 'items' && id && method === 'DELETE') {
      await db.prepare('DELETE FROM items WHERE id = ?').bind(Number(id)).run();
      return json({ ok: true });
    }

    if (res === 'habits' && method === 'POST') {
      const name = (body.name || '').trim();
      if (!name) return json({ error: 'Nama wajib diisi.' }, 400);
      const kind = body.kind === 'count' ? 'count' : 'check';
      await db
        .prepare('INSERT INTO habits (owner, name, kind, target, unit) VALUES (?,?,?,?,?)')
        .bind(body.shared ? '*' : email, name, kind, kind === 'count' ? Number(body.target) || 1 : 1, (body.unit || '').trim())
        .run();
      return json({ ok: true });
    }
    if (res === 'habits' && id && method === 'DELETE') {
      const h = await db.prepare("SELECT id FROM habits WHERE id = ? AND owner IN ('*', ?)").bind(Number(id), email).first();
      if (!h) return json({ error: 'Tidak ditemukan.' }, 404);
      await db.batch([
        db.prepare('DELETE FROM logs WHERE habit_id = ?').bind(Number(id)),
        db.prepare('DELETE FROM habits WHERE id = ?').bind(Number(id)),
      ]);
      return json({ ok: true });
    }

    if (res === 'recipes' && method === 'GET') {
      await ensureRecipesTable(db);
      const rows = (await db.prepare('SELECT id, name, categories, instructions, serves, calories_per_serve FROM recipes WHERE owner IN ("*", ?) ORDER BY name').bind(email).all()).results;
      return json({ recipes: rows });
    }

    if (res === 'recipes' && method === 'POST') {
      await ensureRecipesTable(db);
      const name = (body.name || '').trim();
      if (!name) return json({ error: 'Nama resep wajib diisi.' }, 400);
      const categories = body.categories || '';
      const instructions = body.instructions || '';
      const serves = body.serves !== undefined ? Number(body.serves) : 1;
      const calPerServe = Math.max(0, Math.round(Number(body.calories_per_serve) || 0));
      await db.prepare('INSERT INTO recipes (owner, name, categories, instructions, serves, calories_per_serve, created_by) VALUES (?,?,?,?,?,?,?)')
        .bind(body.shared ? '*' : email, name, categories, instructions, serves, calPerServe, email).run();
      return json({ ok: true });
    }

    if (res === 'recipes' && id && method === 'PATCH') {
      const sets = [], vals = [];
      if (body.name !== undefined) {
        const n = String(body.name).trim();
        if (!n) return json({ error: 'Nama resep wajib diisi.' }, 400);
        sets.push('name = ?'); vals.push(n);
      }
      if (body.categories !== undefined) { sets.push('categories = ?'); vals.push(body.categories); }
      if (body.instructions !== undefined) { sets.push('instructions = ?'); vals.push(body.instructions); }
      if (body.serves !== undefined) { sets.push('serves = ?'); vals.push(Number(body.serves)); }
      if (body.calories_per_serve !== undefined) { sets.push('calories_per_serve = ?'); vals.push(Math.max(0, Math.round(Number(body.calories_per_serve) || 0))); }
      if (sets.length) await db.prepare('UPDATE recipes SET ' + sets.join(', ') + ' WHERE id = ?').bind(...vals, id).run();
      return json({ ok: true });
    }

    if (res === 'recipes' && id && method === 'DELETE') {
      await db.prepare('DELETE FROM recipes WHERE id = ?').bind(Number(id)).run();
      return json({ ok: true });
    }

    if (res === 'logs' && method === 'POST') {
      const h = await db.prepare("SELECT id FROM habits WHERE id = ? AND owner IN ('*', ?)").bind(Number(body.habit_id), email).first();
      if (!h) return json({ error: 'Kebiasaan tidak ditemukan.' }, 404);
      await db
        .prepare(
          'INSERT INTO logs (habit_id, email, date, value) VALUES (?,?,?,?) ON CONFLICT(habit_id, email, date) DO UPDATE SET value = excluded.value'
        )
        .bind(h.id, email, body.date, Math.max(0, Number(body.value) || 0))
        .run();
      return json({ ok: true });
    }

    return json({ error: 'Tidak ditemukan.' }, 404);
  } catch (e) {
    return json({ error: 'Terjadi kesalahan di server.' }, 500);
  }
}

export async function onRequest({ request, env, params }) {
  const slug = [].concat(params?.path || []).filter(Boolean);
  return handleApi(request, env, slug);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      const slug = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
      return handleApi(request, env, slug);
    }
    return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not Found', { status: 404 });
  },
};
