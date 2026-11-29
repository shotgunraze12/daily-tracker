/* Kartu habit: kalender bulanan, tombol selesai penuh, catat hari lalu, dan olahraga/Hevy CSV. Dimuat setelah script utama. */
(() => {
  const css = document.createElement('style');
  css.textContent = `
.hgrid{grid-template-columns:repeat(auto-fill,minmax(290px,1fr))}
.hc3{background:var(--card);border:1px solid var(--line);border-radius:26px;padding:14px;box-shadow:0 6px 18px rgba(0,0,0,.12)}
.hc3 .hh{display:flex;align-items:center;gap:12px}
.hc3 .hi{width:46px;height:46px;border-radius:14px;background:rgba(128,138,160,.16);display:grid;place-items:center;font-size:24px;flex:none}
.hc3 .ht{font-size:18px;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hc3.dn .ht{text-decoration:line-through;opacity:.65}
.hc3 .hs{display:flex;gap:12px;flex-wrap:wrap;font-size:14px;font-weight:700;opacity:1}
.hc3 .hs .g{color:#30c75e}.hc3 .hs .f{color:#ff6b57}.hc3 .hs .t{color:var(--mut);font-weight:500}
.hc3 .ed{width:34px;height:34px;padding:0;border:0;background:rgba(128,138,160,.16);color:var(--mut);border-radius:50%;display:grid;place-items:center;min-height:0;flex:none}
.wk{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin:14px 0 4px;text-align:center;font-size:12px;color:var(--mut)}
.cal3{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-bottom:14px}
.c3{height:34px;border-radius:9px;background:rgba(128,138,160,.16);display:grid;place-items:center;font-style:normal;font-size:13px;color:var(--mut);cursor:pointer}
.c3.e{background:none;cursor:default}
.c3.ok{color:#fff;font-weight:700}.c3.tt{font-weight:700;color:var(--ink)}.c3.ok.tt{color:#fff}
.c3.fu{background:rgba(128,138,160,.06);color:rgba(128,138,160,.5);cursor:default}
.c3.td{outline:2px solid var(--ink);outline-offset:1px}
.cbtn,.cpill{width:100%;min-height:50px;border-radius:99px;background:var(--c);color:#fff;font-weight:700;font-size:17px;border:0}
.cbtn{display:flex;align-items:center;justify-content:center;gap:8px}
.cpill{display:flex;align-items:center;justify-content:space-between;padding:4px}
.cpill button{width:42px;height:42px;border-radius:50%;border:0;background:rgba(255,255,255,.25);color:#fff;padding:0;min-height:0;font-size:22px}
.cpill b{font-size:17px}
.mh{display:flex;align-items:center;gap:10px;margin:18px 0 4px}.mh b{text-align:center}.mh button{width:42px;padding:0}.mh button[disabled]{opacity:.35}
.card.back{border-color:var(--acc);margin-top:4px}`;
  document.head.appendChild(css);

  let calMonth = selDate.slice(0, 7);
  const thisMonth = () => today().slice(0, 7);
  const monthLabel = m => new Date(m + '-01T00:00:00').toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  const relDay = d => (d === today() ? 'Hari ini' : d === addDays(today(), -1) ? 'Kemarin' : dayLbl(d));
  const longDate = d => new Date(d + 'T00:00:00').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' });

  // ambil riwayat 400 hari (bukan 150) supaya bulan-bulan lama ikut terlihat
  const _api = api;
  api = (m, p, b) => _api(m, String(p).replace('hx?days=150', 'hx?days=400'), b);

  hDate = d => { selDate = d; calMonth = d.slice(0, 7); render(); };
  window.hMonth = n => {
    const [y, m] = calMonth.split('-').map(Number);
    const nm = new Date(y, m - 1 + n, 1).toLocaleDateString('sv-SE').slice(0, 7);
    if (nm > thisMonth() || nm < addDays(today(), -400).slice(0, 7)) return;
    calMonth = nm; render();
  };

  const cal = h => {
    const first = `${calMonth}-01`, [y, m] = calMonth.split('-').map(Number), dim = new Date(y, m, 0).getDate();
    const lead = (new Date(first + 'T00:00:00').getDay() + 6) % 7, t = today();
    let c = '<i class="c3 e"></i>'.repeat(lead);
    for (let n = 1; n <= dim; n++) {
      const d = `${calMonth}-${String(n).padStart(2, '0')}`, v = Lval(h.id, d), fut = d > t, p = Math.min(1, v / target(h)) * 100;
      const st = !fut && v > 0 ? `background:linear-gradient(to top,var(--c) ${p}%,rgba(128,138,160,.16) ${p}%)` : '';
      c += `<i class="c3${fut ? ' fu' : ''}${d === selDate ? ' td' : ''}${d === t ? ' tt' : ''}${v >= target(h) ? ' ok' : ''}" style="${st}" title="${fmt(d)}"${fut ? '' : ` onclick="hDate('${d}')"`}>${n}</i>`;
    }
    return `<div class="wk">${['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map(x => `<span>${x}</span>`).join('')}</div><div class="cal3">${c}</div>`;
  };

  hcard = h => {
    const col = colorOf(h)[0], m = meta(h), v = Lval(h.id, selDate), t = target(h), dn = v >= t;
    const other = h.owner === '*' ? S.logs.find(l => l.habit_id === h.id && l.email !== S.me && l.date === selDate) : null;
    const sfx = selDate === today() ? '' : ` (${fmt(selDate)})`;
    const act = h.kind === 'count'
      ? `<div class="cpill"><button aria-label="Kurangi" onclick="hSet(${h.id},${Math.max(0, v - 1)})">−</button><b>${v}/${t} ${esc(h.unit)}${sfx}</b><button aria-label="Tambah" onclick="hSet(${h.id},${v + 1})">+</button></div>`
      : `<button class="cbtn" onclick="hSet(${h.id},${dn ? 0 : 1})">${dn ? icon('check', 20) + ' Selesai' : 'Tandai selesai'}${sfx}</button>`;
    return `<div class="hc3 ${dn ? 'dn' : ''}" style="--c:${col}"><div class="hh"><span class="hi">${esc(m.icon || '⭐')}</span>
      <div class="sp"><b class="ht">${esc(h.name)}</b><div class="hs"><span class="g">${total(h)} ✓</span><span class="f">${streak(h)} 🔥</span>${h.owner === '*' ? '<span class="t">Bersama</span>' : ''}${other ? `<span class="t">Pasangan ${other.value}</span>` : ''}</div></div>
      <button class="ed" aria-label="Ubah habit" onclick="habitForm(${h.id})">${icon('pencil', 15)}</button></div>${cal(h)}${act}</div>`;
  };

  /* Olahraga: catat manual + import CSV Hevy */
  const MONTHS = {
    jan: 1, january: 1, januari: 1, feb: 2, february: 2, februari: 2,
    mar: 3, march: 3, maret: 3, apr: 4, april: 4, may: 5, mei: 5,
    jun: 6, june: 6, juni: 6, jul: 7, july: 7, juli: 7,
    aug: 8, august: 8, agu: 8, agt: 8, agustus: 8, sep: 9, sept: 9, september: 9,
    oct: 10, october: 10, okt: 10, oktober: 10, nov: 11, november: 11,
    dec: 12, december: 12, des: 12, desember: 12,
  };

  function parseCsvRows(text) {
    const src = String(text || '').replace(/^\uFEFF/, '');
    const rows = [];
    let row = [], cur = '', inQ = false;
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (inQ) {
        if (ch === '"') {
          if (src[i + 1] === '"') { cur += '"'; i++; }
          else inQ = false;
        } else cur += ch;
      } else if (ch === '"') {
        inQ = true;
      } else if (ch === ',') {
        row.push(cur); cur = '';
      } else if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && src[i + 1] === '\n') i++;
        row.push(cur); cur = '';
        if (row.some(c => c !== '')) rows.push(row);
        row = [];
      } else {
        cur += ch;
      }
    }
    if (cur !== '' || row.length) {
      row.push(cur);
      if (row.some(c => c !== '')) rows.push(row);
    }
    return rows;
  }

  const pad2 = n => String(n).padStart(2, '0');
  function toParsed(y, m, d, hh = 0, mm = 0) {
    if (y < 1990 || m < 1 || m > 12 || d < 1 || d > 31) return null;
    return { date: `${y}-${pad2(m)}-${pad2(d)}`, hhmm: `${pad2(hh)}:${pad2(mm)}`, ms: Date.UTC(y, m - 1, d, hh, mm) };
  }

  function parseHevyTime(raw) {
    const s = String(raw || '').trim();
    if (!s) return null;
    let m = s.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})(?:[,\s]+(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*(AM|PM))?)?/i);
    if (m) {
      const mon = MONTHS[m[2].toLowerCase()];
      if (mon) {
        let hh = +(m[4] || 0), mm = +(m[5] || 0);
        if (m[6]) {
          const ap = m[6].toUpperCase();
          if (ap === 'PM' && hh < 12) hh += 12;
          if (ap === 'AM' && hh === 12) hh = 0;
        }
        return toParsed(+m[3], mon, +m[1], hh, mm);
      }
    }
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2}))?/);
    if (m) return toParsed(+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0));
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[,\s]+(\d{1,2}):(\d{2}))?/);
    if (m) return toParsed(+m[3], +m[2], +m[1], +(m[4] || 0), +(m[5] || 0));
    const dt = new Date(s);
    if (!Number.isNaN(dt.getTime())) {
      return toParsed(dt.getFullYear(), dt.getMonth() + 1, dt.getDate(), dt.getHours(), dt.getMinutes());
    }
    return null;
  }

  function parseHevyCsv(text) {
    const rows = parseCsvRows(text);
    if (rows.length < 2) return [];
    const hdr = rows[0].map(h => h.trim().toLowerCase());
    const idx = name => hdr.indexOf(name);
    const iTitle = idx('title'), iStart = idx('start_time'), iEnd = idx('end_time'), iDurSec = idx('duration_seconds');
    if (iStart < 0) throw new Error('Kolom start_time tidak ditemukan. Pastikan file adalah CSV export dari Hevy.');

    const map = new Map();
    for (let r = 1; r < rows.length; r++) {
      const cols = rows[r];
      const startRaw = (cols[iStart] || '').trim();
      if (!startRaw) continue;
      const start = parseHevyTime(startRaw);
      if (!start) continue;

      const title = ((iTitle >= 0 ? cols[iTitle] : '') || 'Latihan Hevy').trim() || 'Latihan Hevy';
      const end = iEnd >= 0 ? parseHevyTime(cols[iEnd]) : null;
      const sec = iDurSec >= 0 ? (parseFloat(cols[iDurSec]) || 0) : 0;
      const k = `${start.date}_${start.hhmm}_${title.toLowerCase()}`;

      let item = map.get(k);
      if (!item) {
        const durFromRange = end && end.ms > start.ms ? Math.max(1, Math.round((end.ms - start.ms) / 60000)) : 0;
        const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'workout';
        item = {
          date: start.date,
          title,
          duration_min: durFromRange,
          calories: 0,
          source: 'Hevy',
          start_time: start.hhmm,
          ext_id: `hevy_${start.date}_${start.hhmm.replace(':', '')}_${slug}`,
          _secSum: 0,
        };
        map.set(k, item);
      }
      item._secSum += sec;
    }

    return [...map.values()]
      .map(({ _secSum, ...w }) => ({
        ...w,
        duration_min: w.duration_min || (_secSum > 0 ? Math.max(1, Math.round(_secSum / 60)) : 0),
      }))
      .sort((a, b) => (b.date + b.start_time).localeCompare(a.date + a.start_time));
  }

  let parsedAll = [];
  function filteredHevy() {
    const days = +($('#hv-days')?.value ?? 90);
    if (!days) return parsedAll;
    const minDate = addDays(today(), -days);
    return parsedAll.filter(w => w.date >= minDate);
  }
  function renderHevyPreview() {
    const el = $('#hv-prev'), btn = $('#hv-go');
    if (!el || !btn) return;
    if (!parsedAll.length) { el.innerHTML = ''; btn.disabled = true; btn.textContent = 'Impor latihan'; return; }
    const list = filteredHevy();
    btn.disabled = !list.length;
    btn.textContent = list.length ? `Impor ${list.length} latihan` : 'Tidak ada data di rentang ini';
    const sample = list.slice(0, 3).map(w => `<li>${fmt(w.date)} — <b>${esc(w.title)}</b> (${w.duration_min} mnt)</li>`).join('');
    el.innerHTML = `<div class="card" style="margin:12px 0 0;background:var(--bg)">
      <b>${list.length} sesi latihan siap diimpor</b>
      <div class="mut">Total terbaca di file: ${parsedAll.length} sesi (duplikat otomatis dilewati).</div>
      ${sample ? `<ul style="margin:8px 0 0 18px;padding:0;font-size:14px">${sample}</ul>` : ''}
    </div>`;
  }

  window.hevyImportForm = () => {
    parsedAll = [];
    $('#panel').innerHTML = `<h2>Import CSV Hevy</h2>
    <div class="mut" style="margin-bottom:12px">
      1. Di aplikasi Hevy, buka <b>Profile → Settings → Export &amp; Import Data → Export Workouts</b> untuk unduh <code>workouts.csv</code>.<br>
      2. Pilih file <code>workouts.csv</code> di bawah. Habit olahraga hari terkait akan otomatis ikut tercentang.
    </div>
    <input id="hv-file" type="file" style="padding:10px">
    <div class="lab">Rentang waktu yang diimpor</div>
    <select id="hv-days">
      <option value="30">30 hari terakhir</option>
      <option value="90" selected>90 hari terakhir</option>
      <option value="0">Semua riwayat di file</option>
    </select>
    <div id="hv-prev"></div>
    <div id="hv-err" style="color:var(--warn);margin-top:8px;font-size:14px"></div>
    <div class="row" style="margin-top:18px">
      <button type="button" id="hv-go" class="p sp" disabled onclick="hevyImportSave()">Impor latihan</button>
      <button type="button" onclick="closeSheet()">Batal</button>
    </div>`;

    $('#hv-file').addEventListener('change', async (e) => {
      $('#hv-err').textContent = '';
      parsedAll = [];
      const f = e.target.files?.[0];
      if (!f) return renderHevyPreview();
      try {
        parsedAll = parseHevyCsv(await f.text());
        if (!parsedAll.length) $('#hv-err').textContent = 'Tidak ada baris latihan yang valid di file CSV tersebut.';
      } catch (err) {
        $('#hv-err').textContent = err.message || 'Gagal membaca file CSV.';
      }
      renderHevyPreview();
    });
    $('#hv-days').addEventListener('change', renderHevyPreview);
    $('#sheet').hidden = false;
  };

  window.hevyImportSave = async () => {
    const list = filteredHevy();
    if (!list.length) return;
    const btn = $('#hv-go');
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';
    $('#hv-err').textContent = '';
    try {
      for (let i = 0; i < list.length; i += 200) {
        await api('POST', 'workouts', { workouts: list.slice(i, i + 200) });
      }
      closeSheet();
      await load();
    } catch (err) {
      $('#hv-err').textContent = err.message || 'Gagal mengimpor data.';
      btn.disabled = false;
      renderHevyPreview();
    }
  };

  window.workoutForm = () => {
    const d = typeof selDate === 'string' && selDate ? selDate : today();
    $('#panel').innerHTML = `<h2>Catat olahraga</h2>
    <input id="wf-title" placeholder="Jenis latihan (misal Push Day, Lari)" autocomplete="off">
    <div class="lab">Tanggal &amp; durasi</div>
    <div class="grid">
      <input id="wf-date" type="date" value="${d}">
      <input id="wf-dur" type="number" min="0" placeholder="Durasi (menit)" value="45">
    </div>
    <input id="wf-cal" type="number" min="0" placeholder="Kalori terbakar (opsional, kkal)">
    <div id="wf-err" style="color:var(--warn);margin-top:8px;font-size:14px"></div>
    <div class="row" style="margin-top:18px">
      <button type="button" id="wf-go" class="p sp" onclick="workoutSave()">Simpan</button>
      <button type="button" onclick="closeSheet()">Batal</button>
    </div>`;
    $('#sheet').hidden = false;
    setTimeout(() => $('#wf-title').focus(), 60);
  };

  window.workoutSave = async () => {
    const title = $('#wf-title').value.trim();
    if (!title) return $('#wf-title').focus();
    const btn = $('#wf-go');
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';
    $('#wf-err').textContent = '';
    try {
      const date = $('#wf-date').value || today();
      const duration_min = Math.max(0, Math.round(+$('#wf-dur').value || 0));
      const calories = Math.max(0, Math.round(+$('#wf-cal').value || 0));
      await api('POST', 'workouts', {
        date,
        title,
        duration_min,
        calories,
        source: 'Manual',
        ext_id: `${date}_manual_${Date.now()}`,
      });
      closeSheet();
      await load();
    } catch (err) {
      $('#wf-err').textContent = err.message || 'Gagal menyimpan catatan olahraga.';
      btn.disabled = false;
      btn.textContent = 'Simpan';
    }
  };

  function compressImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const maxW = 900;
          const scale = img.width > maxW ? maxW / img.width : 1;
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const cv = document.createElement('canvas');
          cv.width = w; cv.height = h;
          cv.getContext('2d').drawImage(img, 0, 0, w, h);
          let out = cv.toDataURL('image/jpeg', 0.72);
          if (out.length > 420000) out = cv.toDataURL('image/jpeg', 0.5);
          if (out.length > 440000) reject(new Error('Ukuran gambar terlalu besar setelah dikompres.'));
          else resolve(out);
        } catch (err) { reject(err); }
        finally { URL.revokeObjectURL(url); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('File bukan gambar yang valid.')); };
      img.src = url;
    });
  }

  let shotDataUrl = '';
  window.workoutShotForm = () => {
    shotDataUrl = '';
    const d = typeof selDate === 'string' && selDate ? selDate : today();
    $('#panel').innerHTML = `<h2>Upload Screenshot Workout</h2>
    <div class="mut" style="margin-bottom:10px">Upload screenshot hasil workout (Hevy, Strava, Apple Watch, dll). Foto disimpan sebagai bukti sah &amp; otomatis mencentang habit olahraga.</div>
    <input id="ws-file" type="file" accept="image/*" style="padding:10px">
    <div id="ws-prev" style="margin-top:10px"></div>
    <div id="ws-info" class="mut" style="margin-top:6px"></div>
    <div class="lab">Detail latihan</div>
    <input id="ws-title" placeholder="Jenis latihan (misal Push Day, Lari 5K)" autocomplete="off">
    <div class="grid" style="margin-top:8px">
      <input id="ws-date" type="date" value="${d}">
      <input id="ws-dur" type="number" min="0" placeholder="Durasi (menit)" value="45">
    </div>
    <input id="ws-cal" type="number" min="0" placeholder="Kalori terbakar (opsional, kkal)">
    <div id="ws-err" style="color:var(--warn);margin-top:8px;font-size:14px"></div>
    <div class="row" style="margin-top:18px">
      <button type="button" id="ws-go" class="p sp" disabled onclick="workoutShotSave()">Simpan sebagai sah</button>
      <button type="button" onclick="closeSheet()">Batal</button>
    </div>`;

    $('#ws-file').addEventListener('change', async (e) => {
      $('#ws-err').textContent = '';
      $('#ws-info').textContent = '';
      shotDataUrl = '';
      const btn = $('#ws-go');
      btn.disabled = true;
      const f = e.target.files?.[0];
      if (!f) { $('#ws-prev').innerHTML = ''; return; }
      try {
        $('#ws-info').textContent = 'Memproses gambar...';
        shotDataUrl = await compressImage(f);
        $('#ws-prev').innerHTML = `<img src="${shotDataUrl}" alt="Preview screenshot" style="width:100%;max-height:220px;object-fit:contain;border-radius:12px;border:1px solid var(--line);background:var(--bg)">`;
        btn.disabled = false;
        $('#ws-info').textContent = 'Mencoba membaca detail dari screenshot...';
        const res = await api('POST', 'workout-ocr', { image: shotDataUrl }).catch(() => ({ manual: true }));
        if (res?.parsed) {
          if (res.parsed.title && !$('#ws-title').value.trim()) $('#ws-title').value = res.parsed.title;
          if (res.parsed.date) $('#ws-date').value = res.parsed.date;
          if (res.parsed.duration_min) $('#ws-dur').value = res.parsed.duration_min;
          if (res.parsed.calories) $('#ws-cal').value = res.parsed.calories;
          $('#ws-info').textContent = 'Detail terbaca otomatis—silakan cek lalu klik Simpan sebagai sah.';
        } else {
          $('#ws-info').textContent = 'Screenshot siap dilampirkan. Cek judul & durasi di bawah lalu simpan.';
          if (!$('#ws-title').value.trim()) $('#ws-title').focus();
        }
      } catch (err) {
        $('#ws-err').textContent = err.message || 'Gagal memproses gambar.';
        $('#ws-prev').innerHTML = '';
        $('#ws-info').textContent = '';
      }
    });
    $('#sheet').hidden = false;
  };

  window.workoutShotSave = async () => {
    if (!shotDataUrl) return ($('#ws-err').textContent = 'Pilih screenshot terlebih dahulu.');
    const title = $('#ws-title').value.trim() || 'Workout (Screenshot)';
    const btn = $('#ws-go');
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';
    $('#ws-err').textContent = '';
    try {
      const date = $('#ws-date').value || today();
      const duration_min = Math.max(0, Math.round(+$('#ws-dur').value || 0));
      const calories = Math.max(0, Math.round(+$('#ws-cal').value || 0));
      await api('POST', 'workouts', {
        date,
        title,
        duration_min,
        calories,
        source: 'Screenshot',
        ext_id: `${date}_shot_${Date.now()}`,
        proof_image: shotDataUrl,
      });
      closeSheet();
      await load();
    } catch (err) {
      $('#ws-err').textContent = err.message || 'Gagal menyimpan bukti workout.';
      btn.disabled = false;
      btn.textContent = 'Simpan sebagai sah';
    }
  };

  window.viewWorkoutProof = async (id) => {
    const w = (S.workouts || []).find(x => x.id === id);
    $('#panel').innerHTML = `<h2>${esc(w?.title || 'Bukti Workout')}</h2>
    <div class="mut" style="margin-bottom:12px">${w ? `${fmt(w.date)} · ${w.duration_min || 0} mnt${w.calories ? ` · ${w.calories} kkal` : ''}` : ''}</div>
    <div id="vp-body" class="mut">Memuat foto bukti...</div>
    <div class="row" style="margin-top:18px"><button type="button" class="p sp" onclick="closeSheet()">Tutup</button></div>`;
    $('#sheet').hidden = false;
    try {
      const r = await api('GET', 'workouts/' + id);
      $('#vp-body').innerHTML = `<img src="${r.image}" alt="Bukti workout" style="width:100%;max-height:65vh;object-fit:contain;border-radius:14px;border:1px solid var(--line);background:var(--bg)">`;
    } catch (err) {
      $('#vp-body').innerHTML = `<span style="color:var(--warn)">${esc(err.message || 'Gagal memuat bukti.')}</span>`;
    }
  };

  drawHabit = () => {
    const hs = S.habits, d = selDate, t = today(), n = hs.filter(h => isDone(h, d)).length, pct = hs.length ? n / hs.length * 100 : 0;
    const Name = S.me.split('@')[0].replace(/^./, c => c.toUpperCase());
    const strip = [...Array(21)].map((_, i) => addDays(t, i - 20)).map(x => {
      const c = hs.filter(h => isDone(h, x)).length;
      return `<button class="dp ${x === d ? 'on' : ''}" onclick="hDate('${x}')"><span>${relDay(x)}</span><b>${+x.slice(8)}</b><i style="width:${hs.length ? c / hs.length * 100 : 0}%"></i></button>`;
    }).join('');
    const flt = hs.filter(h => !slotFilter || (meta(h).slot || 'kapan') === slotFilter);
    const groups = SLOTS_H.map(([k, l]) => { const a = flt.filter(h => (meta(h).slot || 'kapan') === k && !isDone(h, d)); return a.length ? `<div class="gl">${l}</div><div class="hgrid">${a.map(h => hcard(h)).join('')}</div>` : ''; }).join('');
    const dn = flt.filter(h => isDone(h, d));
    const prev = $('#dstrip'); if (prev && prev.scrollLeft != null) stripLeft = prev.scrollLeft;
    const back = d === t ? '' : `<div class="card back"><div class="row"><div class="sp">Mencatat untuk <b>${d === addDays(t, -1) ? 'Kemarin, ' + fmt(d) : longDate(d)}</b></div><button class="p" onclick="hDate('${t}')">Hari ini</button></div></div>`;
    $('#app').innerHTML = `<h1>Halo, ${esc(Name)}</h1><div class="mut">${longDate(d)}</div>
    <div class="dstrip" id="dstrip">${strip}</div>${back}
    <div class="card"><div class="row"><b class="sp">${n} dari ${hs.length} habit selesai</b><span class="mut">${Math.round(pct)}%</span></div><div class="bar"><i style="width:${pct}%"></i></div></div>
    <div class="fil">${[['', 'Semua'], ...SLOTS_H].map(([k, l]) => `<button class="${slotFilter === k ? 'on' : ''}" onclick="hSlot('${k}')">${l}</button>`).join('')}</div>
    <div class="mh"><button aria-label="Bulan sebelumnya" onclick="hMonth(-1)">‹</button><b class="sp">${monthLabel(calMonth)}</b><button aria-label="Bulan berikutnya" onclick="hMonth(1)" ${calMonth >= thisMonth() ? 'disabled' : ''}>›</button></div>
    ${hs.length ? '' : '<div class="card" style="margin-top:14px"><b>Belum ada habit</b><div class="mut" style="margin-top:4px">Tekan tombol + di pojok kanan bawah untuk membuat, misalnya minum kreatin.</div></div>'}
    ${groups}${dn.length ? `<div class="gl">Selesai</div><div class="hgrid">${dn.map(h => hcard(h)).join('')}</div>` : ''}
    <div class="row" style="margin-top:28px;margin-bottom:10px;flex-wrap:wrap"><h2 class="sp" style="margin:0">Olahraga</h2><button type="button" onclick="workoutForm()">+ Catat</button><button type="button" onclick="workoutShotForm()">Upload Screenshot</button><button type="button" class="p" onclick="hevyImportForm()">Import Hevy CSV</button></div><div class="duo">${workoutChart()}</div>${workoutTable(10)}`;
    const st = $('#dstrip'); if (st) st.scrollLeft = stripLeft == null ? st.scrollWidth : stripLeft;
  };

  if (S.me) load();
})();
