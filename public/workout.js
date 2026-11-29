/* Input manual olahraga & impor CSV dari Hevy Web (hevy.com) */
(() => {
  const MONTHS = {
    jan: 1, january: 1, januari: 1,
    feb: 2, february: 2, februari: 2,
    mar: 3, march: 3, maret: 3,
    apr: 4, april: 4,
    may: 5, mei: 5,
    jun: 6, june: 6, juni: 6,
    jul: 7, july: 7, juli: 7,
    aug: 8, august: 8, agu: 8, agt: 8, agustus: 8,
    sep: 9, sept: 9, september: 9,
    oct: 10, october: 10, okt: 10, oktober: 10,
    nov: 11, november: 11,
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

  function pad2(n) { return String(n).padStart(2, '0'); }

  function toParsed(y, m, d, hh = 0, mm = 0) {
    if (y < 1990 || m < 1 || m > 12 || d < 1 || d > 31) return null;
    const date = `${y}-${pad2(m)}-${pad2(d)}`;
    const hhmm = `${pad2(hh)}:${pad2(mm)}`;
    const ms = Date.UTC(y, m - 1, d, hh, mm);
    return { date, hhmm, ms };
  }

  function parseHevyTime(raw) {
    const s = String(raw || '').trim();
    if (!s) return null;

    // Format umum Hevy: "28 Mar 2026, 17:00" atau "5 Jan 2026, 5:00 PM"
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

    // Format ISO: "2026-03-28 17:00:00" atau "2026-03-28T17:00:00Z"
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2}))?/);
    if (m) return toParsed(+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0));

    // Format DD/MM/YYYY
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
    const iTitle = idx('title');
    const iStart = idx('start_time');
    const iEnd = idx('end_time');
    const iDurSec = idx('duration_seconds');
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
      const key = `${start.date}_${start.hhmm}_${title.toLowerCase()}`;

      let item = map.get(key);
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
        map.set(key, item);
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
    if (!parsedAll.length) {
      el.innerHTML = '';
      btn.disabled = true;
      return;
    }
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
      1. Di aplikasi Hevy (atau <a href="https://hevy.com/settings" target="_blank" rel="noopener">hevy.com</a>), buka <b>Settings → Export &amp; Import Data → Export Workouts</b> untuk unduh <code>workouts.csv</code>.<br>
      2. Pilih file <code>workouts.csv</code> di bawah. Habit olahraga hari terkait akan otomatis ikut tercentang.
    </div>
    <input id="hv-file" type="file" accept=".csv,text/csv" style="padding:10px">
    <div class="lab">Rentang waktu yang diimpor</div>
    <select id="hv-days">
      <option value="30">30 hari terakhir</option>
      <option value="90" selected>90 hari terakhir</option>
      <option value="0">Semua riwayat di file</option>
    </select>
    <div id="hv-prev"></div>
    <div id="hv-err" style="color:var(--warn);margin-top:8px;font-size:14px"></div>
    <div class="row" style="margin-top:18px">
      <button id="hv-go" class="p sp" disabled onclick="hevyImportSave()">Impor latihan</button>
      <button onclick="closeSheet()">Batal</button>
    </div>`;

    $('#hv-file').onchange = async (e) => {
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
    };
    $('#hv-days').onchange = renderHevyPreview;
    $('#sheet').hidden = false;
  };

  window.hevyImportSave = async () => {
    const list = filteredHevy();
    if (!list.length) return;
    const btn = $('#hv-go');
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';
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
    <div class="row" style="margin-top:18px">
      <button class="p sp" onclick="workoutSave()">Simpan</button>
      <button onclick="closeSheet()">Batal</button>
    </div>`;
    $('#sheet').hidden = false;
    setTimeout(() => $('#wf-title').focus(), 60);
  };

  window.workoutSave = async () => {
    const title = $('#wf-title').value.trim();
    if (!title) return $('#wf-title').focus();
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
  };
})();
