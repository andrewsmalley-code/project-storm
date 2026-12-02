// ==UserScript==
// @name         Project S.T.O.R.M.
// @namespace    storable-demo-tools
// @version      3.62
// @updateURL    https://raw.githubusercontent.com/andrewsmalley-code/project-storm/main/project-storm.user.js
// @downloadURL  https://raw.githubusercontent.com/andrewsmalley-code/project-storm/main/project-storm.user.js
// @description  Project S.T.O.R.M. (Solutions Team Operations, Reporting & Maintenance): one-click demo account maintenance for Storable Edge, plus the FMS Report Puller
// @match        https://*.storedgefms.com/*
// @match        https://storedgefms.com/*
// @match        https://*.smdservers.net/*
// @match        https://analytics.storedge.com/*
// @match        https://enterprise.storedge.com/*
// @grant        none
// @run-at       document-end
// ==/UserScript==

(function () {
  'use strict';
  document.documentElement.setAttribute('data-storm', window.top === window.self ? 'top' : 'frame'); // marker: the script is running here
  if (window.top !== window.self) {
    // inside a report frame (analytics.storedge.com): only listen for the report window's "save the PDF" request
    if (location.hostname === 'analytics.storedge.com') {
      try { const po = (location.ancestorOrigins && location.ancestorOrigins[0]) || ''; if (/storedgefms\.com$/.test(new URL(po).hostname)) parent.postMessage({ storm: 'frame-ready' }, po); } catch (e) {}
      // one save per request: the answer to "got it" goes back at once, and a repeat of the same request is ignored
      let lastId = null, working = false;
      window.addEventListener('message', async ev => {
        let host = ''; try { host = new URL(ev.origin).hostname; } catch (e) {}
        if (!/(^|\.)storedgefms\.com$/.test(host) || !ev.data || ev.data.storm !== 'export-pdf') return;
        try { ev.source.postMessage({ storm: 'export-pdf-ack' }, ev.origin); } catch (e) {}
        if (working || ev.data.id === lastId) return;
        working = true; lastId = ev.data.id;
        let a = null, saved = false, why = '';
        try {
          for (let i = 0; i < 200 && !a; i++) { a = document.getElementById('aepExportTableToPDF'); if (!a) await new Promise(r => setTimeout(r, 300)); } // "PDF" beside Export Company Table
          if (a) {
            // The PDF button submits a form to a new tab. Send that same request here instead and save what comes back (the PDF itself).
            try {
              const act = ((a.getAttribute('onclick') || '').match(/SubmitForm\('([^']+)'/) || [])[1];
              if (act && document.forms[0]) {
                const r = await fetch(act, { method: 'POST', body: new URLSearchParams(new FormData(document.forms[0])), credentials: 'include' });
                const ctype = r.headers.get('content-type') || '';
                if (!(r.ok && /pdf/i.test(ctype))) { const body = (await r.text()).replace(/\s+/g, ' ').replace(/[=&<>]/g, ' ').slice(0, 70); why = 'status ' + r.status + ', ' + (ctype.split(';')[0] || 'no type') + ', ' + body; }
                if (r.ok && /pdf/i.test(ctype)) {
                  const blob = await r.blob();
                  const name = decodeURIComponent(new URLSearchParams(act.split('?')[1] || '').get('rdExportFilename') || 'report.pdf');
                  const link = document.createElement('a');
                  link.href = URL.createObjectURL(blob);
                  link.download = name;
                  document.body.appendChild(link); link.click(); link.remove();
                  saved = true;
                }
              } else why = 'no export link found on the report';
            } catch (e) { why = 'error: ' + String(e && e.message || e).slice(0, 80); }
          }
        } finally { working = false; }
        ev.source.postMessage({ storm: 'export-pdf-result', ok: !!a, saved, why }, ev.origin);
      });
    }
    return;
  }
  if (location.hostname === 'analytics.storedge.com') {
    // Opened by the report window's Download PDFs (flag in the address): this page has the report's own login, so it can save the PDF.
    if (/storm-pdf/.test(location.hash)) (async () => {
      let a = null, saved = false, why = '', broke = false;
      const errText = () => { const x = document.body ? document.body.innerText : ''; return /Logi Debugger Trace Report|error while processing your request/i.test(x) ? x : ''; };
      for (let i = 0; i < 200 && !a && !broke; i++) { a = document.getElementById('aepExportTableToPDF'); if (!a) { broke = !!errText(); if (!broke) await new Promise(r => setTimeout(r, 300)); } } // "PDF" beside Export Company Table
      if (broke) { // the report server answered with an error page: tell the report window at once so it can try again
        const m = errText().replace(/\s+/g, ' ').match(/The error was:\s*(.{0,90})/i);
        try { window.opener && window.opener.postMessage({ storm: 'pdf-done', ok: false, error: true, why: m ? m[1] : 'the report server returned an error' }, '*'); } catch (e) {}
        return;
      }
      if (a) {
        try {
          const act = ((a.getAttribute('onclick') || '').match(/SubmitForm\('([^']+)'/) || [])[1];
          if (act && document.forms[0]) {
            const r = await fetch(act, { method: 'POST', body: new URLSearchParams(new FormData(document.forms[0])), credentials: 'include' });
            const ctype = r.headers.get('content-type') || '';
            if (r.ok && /pdf/i.test(ctype)) {
              const blob = await r.blob();
              const link = document.createElement('a');
              link.href = URL.createObjectURL(blob);
              link.download = decodeURIComponent(new URLSearchParams(act.split('?')[1] || '').get('rdExportFilename') || 'report.pdf');
              document.body.appendChild(link); link.click(); link.remove();
              saved = true;
            } else why = 'status ' + r.status + ', ' + (ctype.split(';')[0] || 'no type');
          } else why = 'no export link found on the report';
        } catch (e) { why = 'error: ' + String(e && e.message || e).slice(0, 80); }
      }
      await new Promise(r => setTimeout(r, 800)); // let the download start before the window is closed
      try { window.opener && window.opener.postMessage({ storm: 'pdf-done', ok: !!a, saved, why }, '*'); } catch (e) {}
    })();
    return; // never build the panel on the report site
  }

  const s = ms => new Promise(r => setTimeout(r, ms));
  const visible = e => e.offsetParent !== null;
  const facilityBase = () => (location.pathname.match(/^\/company\/\d+\/facility\/\d+/) || [])[0];
  const HTML = { Accept: 'text/html,application/xhtml+xml' };

  // ---------- panel ----------
  const root = document.createElement('div');
  // colours borrowed from Edge: primary blue #056ece, body text #333, Helvetica Neue
  const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';
  root.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:99999;font:15px ' + FONT + ';color:#333;';
  const head = document.createElement('div');
  head.textContent = 'Project S.T.O.R.M.';
  head.title = 'Solutions Team Operations, Reporting & Maintenance';
  head.style.cssText = 'background:#056ece;color:#fff;font-weight:bold;padding:9px 16px;border-radius:6px;cursor:pointer;text-align:center;box-shadow:0 2px 6px rgba(0,0,0,.3);';
  const body = document.createElement('div');
  body.style.cssText = 'display:none;background:#fff;border:1px solid #c9d1d9;box-shadow:0 2px 10px rgba(0,0,0,.3);margin-bottom:6px;padding:10px;border-radius:6px;width:260px;';
  const status = document.createElement('div');
  status.style.cssText = 'margin-top:8px;padding:8px;background:#f1f4f7;border:1px solid #dde3e9;color:#333;border-radius:4px;min-height:20px;word-wrap:break-word;white-space:pre-wrap;max-height:260px;overflow:auto;';
  status.textContent = 'Ready.';
  root.append(body, head);
  document.body.appendChild(root);
  // single-page sites (Edge Enterprise) can rebuild the page and drop the button: put it back
  setInterval(() => { if (!root.isConnected && document.body) document.body.appendChild(root); }, 1000);
  head.onclick = () => { body.style.display = body.style.display === 'none' ? 'block' : 'none'; };

  let busy = false;
  let cancel = false; // set by the STOP button; every tool loop checks it
  const say = t => { status.textContent = t; };

  // ---------- tools ----------
  async function clearEmails(opts = {}) {
    const base = facilityBase();
    const clean = location.href.replace(/([?&])page=\d+&?/, '$1').replace(/[?&]$/, '');
    const list = async p => {
      const url = clean + (clean.includes('?') ? '&' : '?') + 'page=' + p;
      const d = new DOMParser().parseFromString(await (await fetch(url, { credentials: 'same-origin', headers: HTML })).text(), 'text/html');
      return {
        ids: [...d.querySelectorAll('tr[id^=email_row_]')].map(r => r.id.replace('email_row_', '')),
        total: +((d.querySelector('.pagination-results')?.textContent.match(/of\s+(\d+)/) || [])[1] || 0)
      };
    };
    const one = async id => { try { return (await fetch(base + '/emails/' + id, { credentials: 'same-origin', headers: HTML })).ok; } catch (e) { return false; } };
    // Each email is opened once. If the list shrinks as emails are opened (filtered view) we stay on
    // page 1; if it doesn't (unfiltered view) we move on to the next page.
    if (opts.preview) { const { total } = await list(1); return 'Would clear ' + total + ' emails.'; }
    const seen = new Set();
    let done = 0, failed = 0, all = 0, pages = 1, p = 1;
    for (let guard = 0; guard < 400 && p <= pages && !cancel; guard++) {
      const { ids, total } = await list(p);
      if (!ids.length) break;
      if (!all) { all = total; pages = Math.ceil(total / 100) || 1; }
      const fresh = ids.filter(id => !seen.has(id));
      if (!fresh.length) { p++; continue; }
      let i = 0;
      await Promise.all(Array.from({ length: 6 }, async () => {
        while (i < fresh.length && !cancel) {
          const id = fresh[i++];
          seen.add(id);
          if (await one(id)) done++; else failed++;
          say('Clearing emails: ' + done + ' of ' + all + (failed ? ' (' + failed + ' failed)' : ''));
        }
      }));
    }
    return 'Cleared ' + done + ' emails' + (failed ? ', ' + failed + ' failed (run again)' : '') + '. Reload to see the new count.';
  }

  async function markSmsRead(opts = {}) {
    if (opts.preview) {
      // the Task List already counts them: "SMS Received (138)" and "SMS Failed (9)", but it only fills in once it has been opened
      const T = document.getElementById('facility_task_list'), tab = document.getElementById('task-list-tab');
      const filled = () => T && T.querySelector('.task-list-menu-item');
      const opened = T && tab && !filled();
      if (opened) { tab.click(); for (let i = 0; i < 40 && !filled(); i++) await s(250); }
      const count = t => {
        const i = [...document.querySelectorAll('#facility_task_list .task-list-menu-item')].find(x => x.textContent.replace(/\s+/g, ' ').trim().startsWith(t));
        return i ? +((i.textContent.match(/\((\d+)\)/) || [])[1] || 0) : null;
      };
      const rec = count('SMS Received'), fail = count('SMS Failed');
      if (opened) tab.click();
      if (rec === null && fail === null) return 'Would mark all unread SMS read (count not previewed).';
      return 'Would mark ' + ((rec || 0) + (fail || 0)) + ' unread SMS read (' + (rec || 0) + ' received, ' + (fail || 0) + ' failed).';
    }
    const base = facilityBase();
    // one list with no status filters, so Received and Failed (and anything else unread) are all in it
    const pg = n => base + '/smses?page=' + n;
    const H = { Accept: 'text/html,application/xhtml+xml', 'X-Requested-With': 'XMLHttpRequest' };
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;left:0;top:0;width:1200px;height:800px;opacity:0;pointer-events:none;z-index:-1';
    document.body.appendChild(f);
    const load = async n => {
      say('Loading SMS page ' + n + '... (' + done + ' marked so far)');
      await new Promise(r => { f.onload = r; f.src = pg(n); });
      await s(2500);
      const d = f.contentDocument;
      return {
        ids: [...d.querySelectorAll('tr[id^=sms_row_].warning')].map(r => r.id.replace('sms_row_', '')),
        rows: d.querySelectorAll('tr[id^=sms_row_]').length,
        total: +((d.querySelector('.pagination-results')?.textContent.match(/of\s+(\d+)/) || [])[1] || 0)
      };
    };
    const one = async id => { try { return (await fetch(base + '/smses/' + id, { credentials: 'same-origin', headers: H })).ok; } catch (e) { return false; } };
    let done = 0, failed = 0;
    try {
      let pages = 1;
      for (let n = 1; n <= pages && n <= 200 && !cancel; n++) {
        const { ids, rows, total } = await load(n);
        if (n === 1) pages = Math.ceil(total / 100) || 1;
        if (!rows) break;
        say('SMS page ' + n + ' of ' + pages + ': ' + ids.length + ' unread to mark');
        let i = 0;
        await Promise.all(Array.from({ length: 6 }, async () => {
          while (i < ids.length && !cancel) {
            const id = ids[i++];
            (await one(id)) ? done++ : failed++;
            say('Marking SMS read: page ' + n + ' of ' + pages + ', ' + done + ' done' + (failed ? ' (' + failed + ' failed)' : ''));
          }
        }));
      }
    } finally { f.remove(); }
    return 'Marked ' + done + ' SMS read' + (failed ? ', ' + failed + ' failed (run again)' : '') + '. Reload to see the result.';
  }

  // Every one of these delinquency tasks clears the same way: GET its small form, then POST it (today's date, no note).
  // [filter_type on the Delinquency > Tasks page, form path under /delinquency_events/<id>/, name for messages]
  const DELINQ = [
    ['print_mail', 'send_letter', 'letters'],
    ['print_certified_mail', 'send_letter', 'certified letters'],
    ['send_insurance_cancellation', 'send_letter', 'insurance cancellations'],
    ['overlock', 'apply_overlock', 'overlocks'],
    ['cut_lock', 'cut_lock', 'cut locks'],
    ['set_lien_status', 'apply_lien', 'lien statuses'],
    ['call_tenant', 'tenant_called', 'call tenant tasks']
  ];

  async function completeLetters(opts = {}) {
    const base = facilityBase();
    const tok = document.querySelector('meta[name=csrf-token]').content;
    const load = async type => {
      const url = base + '/delinquency/tasks?filter_status=incomplete&filter_type=' + type;
      const d = new DOMParser().parseFromString(await (await fetch(url, { credentials: 'same-origin' })).text(), 'text/html');
      // the Overlock filter holds two kinds of task: "Needs overlock" (apply form) and "Needs overlock removed" (remove form)
      const ids = [...d.querySelectorAll('tbody tr[id^=delinquency-row-]')]
        .filter(r => r.querySelector('button.complete-delinquency-event'))
        .map(r => ({ id: r.id.replace('delinquency-row-', ''), action: /overlock removed/i.test(r.textContent) ? 'remove_overlock' : null }));
      const total = +((d.querySelector('.pagination-results')?.textContent.match(/of\s+(\d+)/) || [])[1] || 0);
      return { ids, total: Math.max(total, ids.length) };
    };
    const one = async (id, action) => {
      try {
        const h = await (await fetch(base + '/delinquency_events/' + id + '/' + action, { headers: { 'X-Requested-With': 'XMLHttpRequest' }, credentials: 'same-origin' })).text();
        const f = new DOMParser().parseFromString(h, 'text/html').querySelector('form');
        if (!f) return false;
        const r = await fetch(f.getAttribute('action'), {
          method: 'POST', body: new FormData(f), credentials: 'same-origin',
          headers: { 'X-CSRF-Token': tok, 'X-Requested-With': 'XMLHttpRequest', Accept: 'text/javascript, application/javascript, */*; q=0.01' }
        });
        return r.ok;
      } catch (e) { return false; }
    };
    if (opts.preview) {
      const parts = [];
      for (const [type, , name] of DELINQ) { const { total } = await load(type); if (total) parts.push(total + ' ' + name); }
      return parts.length ? 'Would complete ' + parts.join(', ') + '.' : 'No delinquency tasks to complete.';
    }
    const parts = [];
    let failed = 0;
    for (const [type, action, name] of DELINQ) {
      let done = 0, typeFailed = 0, cap = 0, runaway = false;
      // each pass takes the next page of what is still incomplete, so loop until the list is empty or a pass gets nowhere
      for (let round = 0; round < 80 && !cancel; round++) {
        const { ids: list, total } = await load(type);
        if (!list.length) break;
        if (!cap) cap = Math.ceil(total * 1.25) + 10;
        // completing tasks should only ever shrink the list; if it keeps refilling, stop instead of piling more on
        if (done + typeFailed > cap) { runaway = true; break; }
        const before = done;
        let i = 0;
        await Promise.all(Array.from({ length: 4 }, async () => {
          while (i < list.length && !cancel) {
            const { id, action: own } = list[i++];
            (await one(id, own || action)) ? done++ : typeFailed++;
            say('Completing ' + name + ': ' + done + ' done, about ' + Math.max(total - (i), 0) + ' left' + (typeFailed ? ' (' + typeFailed + ' failed)' : ''));
          }
        }));
        if (done === before) break;
      }
      failed += typeFailed;
      if (done || typeFailed) parts.push(done + ' ' + name + (runaway ? ' (stopped: the list kept refilling)' : ''));
    }
    return (parts.length ? 'Completed ' + parts.join(', ') : 'No delinquency tasks to complete') + (failed ? '; ' + failed + ' failed (run again)' : '') + '. Reload to see the new list.';
  }

  // Auctions page (Past Due > Auctions). Two jobs:
  //  1. every unit under "Units Available for Auction" goes into the furthest-out future auction (the Schedule Auction tasks)
  //  2. every unit in an auction that "Needs Action" is marked as not sold, moved out, and its balance written off (the Process Auction tasks)
  async function completeAuctions(opts = {}) {
    const base = facilityBase();
    const tok = document.querySelector('meta[name=csrf-token]').content;
    const AJAX = { 'X-Requested-With': 'XMLHttpRequest', Accept: 'text/html' };
    const html = async url => await (await fetch(base + url, { credentials: 'same-origin', headers: AJAX })).text();
    const parse = h => new DOMParser().parseFromString(h, 'text/html');
    const wait = async (f, n = 40) => { for (let i = 0; i < n; i++) { const r = f(); if (r) return r; await s(250); } return null; };
    const parseWhen = t => {
      const m = t.match(/(\d+)\/(\d+)\/(\d{4}) at (\d+):(\d+)\s*(am|pm)/i);
      return m ? new Date(+m[3], m[1] - 1, +m[2], (+m[4] % 12) + (/pm/i.test(m[6]) ? 12 : 0), +m[5]) : null;
    };
    const salesLeft = async () => ((await html('/scheduled_auctions')).match(/process_auctions\/new\?ledger_id=\d+/g) || []).length;
    const ledgers = async () => [...new Set(((await html('/units_available_for_auctions')).match(/auctions\/add_unit\?ledger_id=\d+/g) || []).map(x => x.match(/\d+$/)[0]))];

    // the furthest-out auction that has not happened yet, read from the first unit's Add To Auction form
    const target = async first => {
      const sel = parse(await html('/auctions/add_unit?ledger_id=' + first)).querySelector('select');
      const future = sel ? [...sel.options].map(o => ({ value: o.value, text: o.text.trim(), at: parseWhen(o.text) })).filter(x => x.at && x.at > new Date()) : [];
      return future.sort((a, b) => b.at - a.at)[0] || null;
    };

    // opens every "Needs Action" auction row (a row that is already open is left alone)
    const expandAuctions = () => document.querySelectorAll('tr').forEach(r => {
      if (!/needs action/i.test(r.textContent) || r.children.length <= 3) return;
      const next = r.nextElementSibling;
      if (next && visible(next) && /Unit\s+Tenant/i.test(next.textContent)) return; // already open
      r.firstElementChild.click();
    });
    const soldMoveOuts = () => [...document.querySelectorAll('tr button')].filter(x => visible(x) && x.textContent.trim() === 'Move Out' && !x.closest('.modal-content, .modal, [role=dialog]'));
    const ids = await ledgers();
    const sales = await salesLeft();
    let tgt = null;
    if (ids.length) tgt = await target(ids[0]);
    if (opts.preview) {
      const parts = [];
      if (ids.length) parts.push(tgt ? 'add ' + ids.length + ' units to the ' + tgt.text + ' auction' : ids.length + ' units are waiting but there is no future auction to add them to');
      if (sales) parts.push('process ' + sales + ' auction ' + (sales === 1 ? 'sale' : 'sales') + ' (tenant moved out, balance written off)');
      return parts.length ? 'Would ' + parts.join(' and ') + '.' : 'No auction tasks to complete.';
    }

    const parts = [];
    // 1. schedule
    if (ids.length && !tgt) parts.push('no future auction to add ' + ids.length + ' units to (create one first)');
    else if (ids.length) {
      let done = 0, failed = 0, i = 0;
      await Promise.all(Array.from({ length: 4 }, async () => {
        while (i < ids.length && !cancel) {
          const id = ids[i++];
          try {
            const f = parse(await html('/auctions/add_unit?ledger_id=' + id)).querySelector('form');
            f.querySelector('select').value = tgt.value;
            const r = await fetch(f.getAttribute('action'), {
              method: 'POST', body: new FormData(f), credentials: 'same-origin',
              headers: { 'X-CSRF-Token': tok, 'X-Requested-With': 'XMLHttpRequest', Accept: 'text/javascript, application/javascript, */*; q=0.01' }
            });
            r.ok ? done++ : failed++;
          } catch (e) { failed++; }
          say('Adding units to the auction: ' + done + ' of ' + ids.length + (failed ? ' (' + failed + ' failed)' : ''));
        }
      }));
      parts.push('added ' + done + ' units to the ' + tgt.text + ' auction' + (failed ? ' (' + failed + ' failed)' : ''));
    }

    // 2. process: drive the dialogs like a person, since "Unit did not sell" changes the form with page scripts
    if (sales && !cancel) {
      const nameOf = b => { const a = (b.closest('tr') || document).querySelector('a[href*="/tenants/"]'); return a ? a.textContent.trim() : ''; };
      const modalOf = el => el.closest('.modal-content, .modal, [role=dialog]') || document;
      const btn = (scope, re) => [...scope.querySelectorAll('button,input[type=submit],a')].find(b => visible(b) && re.test((b.textContent || b.value || '').trim()));
      const handled = new Set();
      let done = 0, failed = [];
      // expand every "Needs Action" auction so its Process buttons are on screen
      document.querySelectorAll('tr').forEach(r => { if (/needs action/i.test(r.textContent) && r.children.length > 3 && ![...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Process' && visible(b))) r.firstElementChild.click(); });
      await s(1000);
      for (let guard = 0; guard < 40 && !cancel && await salesLeft(); guard++) {
        let b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Process' && !handled.has(nameOf(x)));
        if (!b) { // the auction rows fold up after each sale: open them again before giving up
          expandAuctions();
          await s(1200);
          b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Process' && !handled.has(nameOf(x)));
        }
        if (!b) { failed.push('the page needs a reload to show the rest'); break; }
        const name = nameOf(b) || 'a tenant';
        handled.add(name);
        say('Processing auction sale: ' + name + ' (' + done + ' done)');
        try {
          b.click();
          const cb = await wait(() => document.getElementById('write-off'));
          if (!cb) throw new Error('Process box did not open');
          cb.click(); await s(800);
          const mo = await wait(() => btn(modalOf(cb), /^Move Out$/));
          if (!mo) throw new Error('no Move Out button');
          mo.click();
          const reason = await wait(() => [...document.querySelectorAll('select')].find(x => visible(x) && [...x.options].some(o => /select reason/i.test(o.text))), 80);
          if (!reason) throw new Error('move-out form did not load');
          const real = [...reason.options].filter(o => o.value && !/^select/i.test(o.text.trim()));
          reason.value = real[0].value; reason.dispatchEvent(new Event('change', { bubbles: true }));
          await s(500);
          const fin = btn(document, /Complete Move-Out/i);
          if (!fin) throw new Error('no Complete Move-Out button');
          fin.click();
          if (!await wait(() => /move-out is complete/i.test(document.body.innerText), 160)) throw new Error('move-out did not finish');
          const wo = await wait(() => btn(document, /^Write off bad debt$/i), 12);
          if (wo) {
            wo.click();
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            if (!await wait(() => [...document.querySelectorAll('textarea')].find(visible), 80)) throw new Error('write-off form did not load');
            // every charge line gets its full balance
            for (const inp of [...document.querySelectorAll('tr input')].filter(visible)) {
              const bal = [...inp.closest('tr').children].map(c => (c.textContent.trim().match(/^\$([\d,]+\.\d\d)$/) || [])[1]).filter(Boolean);
              if (bal.length < 2) continue;
              inp.focus(); setter.call(inp, bal[1].replace(/,/g, ''));
              ['input', 'keyup', 'change', 'blur'].forEach(ev => inp.dispatchEvent(new Event(ev, { bubbles: true })));
            }
            const note = [...document.querySelectorAll('textarea')].find(visible);
            Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(note, 'Demo data write-off');
            ['input', 'keyup', 'change', 'blur'].forEach(ev => note.dispatchEvent(new Event(ev, { bubbles: true })));
            await s(800);
            const subs = [...document.querySelectorAll('button,input[type=submit]')].filter(x => visible(x) && /^Write off bad debt$/i.test((x.textContent || x.value).trim()));
            subs[subs.length - 1].click();
            if (!await wait(() => /bad debt has been successfully written off/i.test(document.body.innerText), 160)) throw new Error('write-off did not finish');
          }
          done++;
        } catch (e) { failed.push(name + ' (' + e.message + ')'); }
        const close = btn(document, /^Close$/) || document.querySelector('.modal button.close, button.close');
        close && close.click();
        await s(2500);
      }
      parts.push('processed ' + done + ' auction ' + (done === 1 ? 'sale' : 'sales') + (failed.length ? '; could not finish: ' + failed.join('; ') : ''));
    }
    // 3. sold units show a "Move Out" button instead of "Process": run the usual move-out wizard for each
    if (!opts.preview && !cancel) {
      expandAuctions();
      await s(1200);
      if (soldMoveOuts().length) {
        const mh = moveOutHelpers();
        let moved = 0; const bad = [], skip = new Set(); // a unit that fails is skipped, so one stuck unit cannot block the others
        const unitOf = b => ((b.closest('tr') || document).textContent.trim().match(/^\S+/) || ['unit'])[0];
        for (let guard = 0; guard < 25 && !cancel; guard++) {
          let b = soldMoveOuts().find(x => !skip.has(unitOf(x)));
          if (!b) { expandAuctions(); await s(1200); b = soldMoveOuts().find(x => !skip.has(unitOf(x))); }
          if (!b) break;
          const unit = unitOf(b);
          say('Moving out sold auction unit ' + unit + ' (' + moved + ' done)');
          b.click();
          if (!await wait(() => /^Move-out \(/i.test(document.title) && mh.ready('Next'), 80)) { bad.push(unit + ' (move-out did not open)'); skip.add(unit); continue; }
          const name = (document.title.match(/^Move-out \((.*?)\)/) || [])[1] || unit;
          const reason = [...document.querySelectorAll('select[name*="reason"]')].find(visible);
          if (reason && !reason.value) {
            const o = [...reason.options].find(x => x.value && !/^(select|choose|-)/i.test(x.text.trim()));
            if (o) { reason.value = o.value; reason.dispatchEvent(new Event('change', { bubbles: true })); await s(400); }
          }
          const err = await moveOutToPayment(mh);
          const res = err || await moveOutPayAndFinish(name, mh);
          if (/^Move-out complete/.test(res)) moved++;
          else { bad.push(unit + ': ' + res); skip.add(unit); const out = mh.find('Cancel and Discard') || mh.find('Close'); if (out) out.click(); await s(1500); continue; }
          const close = mh.find('Close') || document.querySelector('.modal button.close, button.close');
          close && close.click();
          await s(2500);
        }
        parts.push('moved out ' + moved + ' sold auction ' + (moved === 1 ? 'unit' : 'units') + (bad.length ? '; could not finish: ' + bad.join('; ') : ''));
      }
    }
    return (parts.length ? parts.join('; ') : 'No auction tasks to complete') + '. Reload to see the new list.';
  }

  // Leads > Future Move-Ins, "Missed move-in" filter: every row has a Check in button. It opens a small box, "Complete Check-In" finishes it,
  // and the row stays on the page until it is reloaded, so each row is remembered and only done once.
  async function checkInMissedMoveIns(opts = {}) {
    const wait = async (f, n = 40) => { for (let i = 0; i < n; i++) { const r = f(); if (r) return r; await s(250); } return null; };
    const rowBtns = () => [...document.querySelectorAll('tbody button')].filter(b => visible(b) && /^Check in$/i.test(b.textContent.trim()));
    await wait(() => rowBtns().length || /no (results|records)|nothing/i.test(document.body.innerText), 16);
    const keyOf = b => ((b.closest('tr') || {}).textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    const total = rowBtns().length;
    if (opts.preview) return total ? 'Would check in ' + total + ' missed move-ins.' : 'No missed move-ins.';
    const done = new Set(), bad = [];
    for (let guard = 0; guard < 40 && !cancel; guard++) {
      const b = rowBtns().find(x => !done.has(keyOf(x)));
      if (!b) break;
      const key = keyOf(b), who = (key.match(/^[A-Za-z' .-]+?(?=\s*\(|\s*\d)/) || [key.slice(0, 20)])[0].trim();
      done.add(key);
      say('Checking in ' + who + ' (' + (done.size - 1 - bad.length) + ' done)');
      b.click();
      const go = await wait(() => [...document.querySelectorAll('button')].find(x => visible(x) && /Complete Check-?In/i.test(x.textContent.trim())), 40);
      if (!go) { bad.push(who + ' (the check-in box did not open)'); continue; }
      await s(500);
      go.click();
      if (!await wait(() => /has been checked in/i.test(document.body.innerText), 80)) { bad.push(who + ' (no "checked in" message)'); }
      const x = [...document.querySelectorAll('.modal button.close, button.close, [aria-label=Close]')].find(visible) || [...document.querySelectorAll('button')].find(z => visible(z) && /^Close$/.test(z.textContent.trim()));
      x && x.click();
      await s(1200);
    }
    const ok = done.size - bad.length;
    return 'Checked in ' + ok + ' missed move-in' + (ok === 1 ? '' : 's') + (bad.length ? '; could not finish: ' + bad.join('; ') : '') + '. Reload to see the new list.';
  }

  // Billing > Autopay, Failed list: select all, Remove Payments, confirm. The page reloads after the removal, so the chain
  // runs this step again on the fresh page; the count is kept in sessionStorage so the second pass can report it.
  async function completeAutopay(opts = {}) {
    const KEY = 'edt_autopay';
    const rows = () => [...document.querySelectorAll('tbody tr')].filter(r => r.querySelector('input[type=checkbox]'));
    const total = () => Math.max(+((document.querySelector('.pagination-results')?.textContent.match(/of\s+(\d+)/) || [])[1] || 0), rows().length);
    const filterText = () => ([...document.querySelectorAll('button.dropdown-toggle')].map(b => b.textContent.trim()).find(t => /^(Failed|Scheduled)/.test(t)) || '');
    const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null') || { n: 0, rounds: 0 };
    if (filterText().startsWith('Scheduled')) return 'The Autopay page is showing Scheduled payments, not Failed. Nothing was removed.';
    const n = total();
    if (opts.preview) return n ? 'Would remove ' + n + ' failed autopay payments (permanent).' : 'No failed autopay payments.';
    if (!n) {
      sessionStorage.removeItem(KEY);
      return saved.n ? 'Removed ' + saved.n + ' failed autopay payments.' : 'No failed autopay payments.';
    }
    if (saved.rounds >= 10) { sessionStorage.removeItem(KEY); return 'Removed ' + saved.n + ' failed autopay payments, then stopped: the list kept coming back.'; }
    say('Removing ' + n + ' failed autopay payments...');
    const all = document.querySelector('thead input[type=checkbox]') || document.querySelector('table input[type=checkbox]');
    if (!all) return 'Could not find the select-all box.';
    if (!all.checked) all.click();
    await s(600);
    const rm = [...document.querySelectorAll('button')].find(b => /^Remove Payments$/.test(b.textContent.trim()) && !b.disabled);
    if (!rm) return 'Remove Payments did not turn on after selecting.';
    rm.click();
    let ok = null;
    for (let i = 0; i < 40 && !ok; i++) { await s(250); ok = [...document.querySelectorAll('button, a.btn, a.ok')].find(b => visible(b) && /^Remove payments$/.test(b.textContent.trim())); } // the confirm is a link, not a button
    if (!ok) return 'The confirm box did not appear.';
    sessionStorage.setItem(KEY, JSON.stringify({ n: saved.n + n, rounds: saved.rounds + 1 }));
    ok.click();
    await s(60000); // the page reloads once the payments are removed
    return 'The page did not reload after removing the payments. Check the Autopay page.';
  }

  // Comms > E-sign, Pending filter: Cancel each pending signature request and confirm. The list only updates after a reload,
  // so each round reloads the page and the chain runs this step again; the count is kept in sessionStorage.
  async function completeEsign(opts = {}) {
    const KEY = 'edt_esign';
    const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null') || { n: 0 };
    const cancels = () => [...document.querySelectorAll('tbody tr button, tbody tr a')].filter(b => visible(b) && /^Cancel$/.test(b.textContent.trim()));
    const n = cancels().length;
    if (opts.preview) return n ? 'Would cancel ' + n + ' pending e-sign request' + (n === 1 ? '' : 's') + '.' : 'No pending e-sign requests.';
    if (!n) {
      sessionStorage.removeItem(KEY);
      return saved.n ? 'Cancelled ' + saved.n + ' pending e-sign request' + (saved.n === 1 ? '' : 's') + '.' : 'No pending e-sign requests.';
    }
    if (saved.n >= 50) { sessionStorage.removeItem(KEY); return 'Cancelled ' + saved.n + ' e-sign requests, then stopped: the list kept coming back.'; }
    say('Cancelling pending e-sign requests (' + n + ' left)...');
    cancels()[0].click();
    let ok = null;
    for (let i = 0; i < 40 && !ok; i++) { await s(250); ok = [...document.querySelectorAll('button,a')].find(b => visible(b) && /^Continue$/.test(b.textContent.trim())); }
    if (!ok) return 'The confirm box did not appear.';
    sessionStorage.setItem(KEY, JSON.stringify({ n: saved.n + 1 }));
    ok.click();
    await s(3000);
    location.reload();
    await s(60000);
    return 'The page did not reload after cancelling.';
  }

  // Insurance page, "Expired insurance" filter. For each "Uninsured - Expired" row: the tenant's page gives the ledger for that
  // unit, the ledger's insurance form holds the effective date and expiration, and saving a new expiration date (it has to be
  // within five years of the effective date) clears the expired status.
  async function completeInsurance(opts = {}) {
    const base = facilityBase();
    const tok = document.querySelector('meta[name=csrf-token]').content;
    const AJAX = { 'X-Requested-With': 'XMLHttpRequest', Accept: 'text/html' };
    const idOf = (r, kind) => (r.querySelector('a[href*="/' + kind + '/"]').getAttribute('href').match(new RegExp('/' + kind + '/(\\d+)')) || [])[1];
    const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const rows = [...document.querySelectorAll('tbody tr')].filter(r =>
      /Expired/i.test((r.lastElementChild || {}).textContent || '') && r.querySelector('a[href*="/tenants/"]') && r.querySelector('a[href*="/units/"]'));
    if (opts.preview) return rows.length ? 'Would renew ' + rows.length + ' expired insurance policies.' : 'No expired insurance.';
    const seen = new Set(), todo = [];
    for (const r of rows) { const k = idOf(r, 'tenants') + '/' + idOf(r, 'units'); if (!seen.has(k)) { seen.add(k); todo.push({ tenant: idOf(r, 'tenants'), unit: idOf(r, 'units'), name: r.querySelector('a[href*="/tenants/"]').textContent.trim() }); } }
    let done = 0, i = 0;
    const failed = [];
    const one = async t => {
      const page = await (await fetch(base + '/tenants/' + t.tenant, { credentials: 'same-origin', headers: { Accept: 'text/html,application/xhtml+xml' } })).text();
      const m = [...page.matchAll(/units\/(\d+)[^]{0,400}?ledgers\/(\d+)/g)].find(x => x[1] === t.unit);
      const ids = [...new Set((page.match(/ledgers\/(\d+)/g) || []).map(x => x.replace('ledgers/', '')))];
      const lid = m ? m[2] : (ids.length === 1 ? ids[0] : null);
      if (!lid) throw new Error('ledger not found');
      const url = base + '/ledger_items/' + lid + '/insurance/edit';
      const form = new DOMParser().parseFromString(await (await fetch(url, { credentials: 'same-origin', headers: AJAX })).text(), 'text/html').querySelector('form');
      if (!form) throw new Error('insurance form not found');
      const eff = [...form.elements].find(e => /\[effective_date\]$/.test(e.name) && e.value);
      if (!eff) throw new Error('no effective date');
      const cap = new Date(eff.value + 'T00:00:00'); cap.setFullYear(cap.getFullYear() + 5); cap.setDate(cap.getDate() - 1);
      const want = new Date(today); want.setFullYear(want.getFullYear() + 4);
      const term = cap < want ? cap : want;
      if (term <= today) throw new Error('effective date is too old to renew');
      const fd = new FormData(form);
      fd.set(([...form.elements].find(e => /\[insurance_term\]$/.test(e.name)) || {}).name, iso(term));
      const r = await fetch(form.getAttribute('action') || url, {
        method: 'POST', body: fd, credentials: 'same-origin',
        headers: { 'X-CSRF-Token': tok, 'X-Requested-With': 'XMLHttpRequest', Accept: 'text/javascript, application/javascript, */*; q=0.01' }
      });
      if (!r.ok || /error(s)? encountered/i.test(await r.text())) throw new Error('the form was not accepted');
    };
    await Promise.all(Array.from({ length: 3 }, async () => {
      while (i < todo.length && !cancel) {
        const t = todo[i++];
        try { await one(t); done++; } catch (e) { failed.push(t.name + ' (' + e.message + ')'); }
        say('Renewing expired insurance: ' + (done + failed.length) + ' of ' + todo.length + (failed.length ? ' (' + failed.length + ' failed)' : ''));
      }
    }));
    return 'Renewed ' + done + ' expired insurance ' + (done === 1 ? 'policy' : 'policies') + (failed.length ? '. Failed: ' + failed.join('; ') : '') + '. Reload to see the new list.';
  }

  // Opens the Task List (the tab on the right edge of every facility page), then opens each category that has
  // checkboxes, in the order the list shows them, and ticks every task in it.
  async function completeCheckboxes(opts = {}) {
    const T = document.getElementById('facility_task_list');
    if (!T) return 'No Task List found on this page.';
    const wait = async (f, n = 40) => { for (let i = 0; i < n; i++) { const r = f(); if (r) return r; await s(250); } return null; };
    const tab = () => document.getElementById('task-list-tab');
    if (T.classList.contains('collapsed') && tab()) tab().click();
    if (!await wait(() => !T.classList.contains('collapsed') && T.querySelector('.task-list-body .task-list-menu-item'))) return 'The Task List did not open.';
    // every category's tasks are already in the page, just hidden until its menu entry is clicked
    const catOf = id => T.querySelector('.task-list-category[data-id="' + id + '"]');
    const boxes = cat => [...cat.querySelectorAll('input.task-list-checkbox')];
    const menuShowing = () => { const m = T.querySelector('.task-list-menu'); return m && visible(m); };
    const openCat = [...T.querySelectorAll('.task-list-category')].find(visible);
    if (openCat) { const bk = openCat.querySelector('.back-navigation'); bk && bk.click(); }
    if (!await wait(menuShowing, 20)) return 'Could not get back to the Task List menu.';
    const ids = [...new Set([...T.querySelectorAll('.task-list-menu-item.clickable[data-id]')].map(i => i.dataset.id))]
      .filter(id => catOf(id) && boxes(catOf(id)).some(b => !b.checked)); // menu order; skips categories with no checkboxes
    const title = id => (catOf(id).querySelector('.category-title strong') || {}).textContent.trim();
    if (opts.preview) {
      const total = ids.reduce((a, id) => a + boxes(catOf(id)).filter(b => !b.checked).length, 0);
      return 'Would complete ' + total + ' tasks in ' + ids.length + ' categories' + (ids.length ? ' (' + ids.map(title).join(', ') + ')' : '') + '.';
    }
    let n = 0;
    const parts = [], failures = [], stuck = new Set();
    const occ = []; let occQueued = 0; // Move Out / Transfer tasks, cleared afterwards from each tenant's page
    const mh = moveOutHelpers();
    // a Move Out task does not tick: clicking it opens the move-out wizard (Review, Documents, Payment, done)
    const movedOutOpen = tries => mh.wait(() => /^Move-out \(/i.test(document.title) && mh.ready('Next'), tries);
    // back out of a move-in/move-out dialog that could not be finished, without saving anything
    const leaveWizard = async () => {
      const bye = mh.find('Cancel and Discard');
      if (bye) bye.click();
      else { const x = [...document.querySelectorAll('button.close, a.close')].find(visible); if (x) x.click(); }
      await s(800);
      const leave = mh.find('Leave Move-In');
      if (leave) leave.click();
      await s(800);
    };
    const runMoveOutWizard = async key => {
      const name = (document.title.match(/^Move-out \((.*?)\)/) || [])[1] || key;
      say('Moving out ' + name + '...');
      // the reason doesn't matter on demo data: if none is picked, take the first real one
      const reason = [...document.querySelectorAll('select[name*="reason"]')].find(visible);
      if (reason && !reason.value) {
        const o = [...reason.options].find(x => x.value && !/^(select|choose|-)/i.test(x.text.trim()));
        if (o) { reason.value = o.value; reason.dispatchEvent(new Event('change', { bubbles: true })); await s(400); }
      }
      const err = await moveOutToPayment(mh);
      const res = err || await moveOutPayAndFinish(name, mh);
      if (/^Move-out complete/.test(res)) return { ok: true };
      // leave the wizard so the next task can be tried
      const out = mh.find('Cancel and Discard') || mh.find('Close');
      if (out) out.click();
      await s(1000);
      return { ok: false, why: name + ': ' + res };
    };
    for (const id of ids) {
      if (cancel) break;
      const cat = catOf(id), name = title(id);
      T.querySelector('.task-list-menu-item.clickable[data-id="' + id + '"]').click();
      if (!await wait(() => visible(cat), 20)) { parts.push(name + ' (would not open)'); continue; }
      await s(500);
      let c = 0;
      const occBefore = occQueued;
      // ticking a task removes it, so look again until none are left
      for (let pass = 0; pass < 8 && !cancel; pass++) {
        const todo = boxes(cat).filter(b => visible(b) && !b.checked);
        if (!todo.length) break;
        for (const b of todo) {
          if (cancel) break;
          if (!b.isConnected || b.checked) continue;
          const key = ((b.closest('.task-list-item') || {}).textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80);
          if (stuck.has(key)) continue;
          // Move Out and Transfer tasks are cleared from the tenant's own page: open the tenant (the name link) and cancel
          // the scheduled move-out or transfer there. It is quicker than the wizards and the task leaves the list by itself.
          if (/^(Move Out|Transfer)\b/i.test(key)) {
            const link = (b.closest('.task-list-item') || b.parentElement).querySelector('a[href*="/tenants/"]');
            if (link) {
              occ.push({ href: new URL(link.getAttribute('href'), location.origin).pathname, name: link.textContent.trim(), kind: /^Transfer/i.test(key) ? 'transfer' : 'move-out' });
              stuck.add(key); occQueued++;
              continue;
            }
          }
          // Move In tasks (also "Online Move In Completed"): ticking the box can take the page to the Leads list, which would
          // restart this run, so they go in the same queue, which carries on across page loads
          if (/Move In/i.test(name) || /\bMove In\b/i.test(key)) {
            occ.push({ kind: 'move-in', key, name: key.replace(/^.*?Move In[^-]*-\s*/i, '').slice(0, 30) || key.slice(0, 30) });
            stuck.add(key); occQueued++;
            continue;
          }
          b.click();
          // a Move In task does not tick either: it opens the move-in steps. Those tasks are closed, not moved in.
          // categories like Occupancy mix Move In, Move Out and Transfer tasks, so go by the task's own text, not the category
          // (also "Online Move In Completed" tasks, which open the same dialog)
          if (/Move In/i.test(name) || /\bMove In\b/i.test(key)) {
            // the wizard can take several seconds to open, so give it up to 25 seconds (a plain tick returns at once)
            // the page title varies ("Tenant (...)" or "Move-in (...)"), so also look for the dialog's own buttons
            const wizUp = () => /^(Tenant|Move-in) \(/i.test(document.title) || !!mh.find('Cancel and Discard') || !!mh.find('Leave Move-In');
            if (await mh.wait(() => wizUp() || b.checked, 100)) {
              if (!b.checked) {
                const r = await closeInOpenWizard();
                if (r.ok) { await s(1500); c++; n++; say('Completing tasks: ' + n + ' done (' + name + ')'); }
                else { stuck.add(key); failures.push(key.slice(0, 40) + ': ' + r.why); await leaveWizard(); }
                await s(1500);
                continue;
              }
            } else {
              stuck.add(key); failures.push(key.slice(0, 40) + ': the move-in dialog did not open');
              continue;
            }
          }
          // a Transfer task opens the transfer steps; it is cleared by cancelling the transfer (Cancel and Discard, then Cancel Transfer)
          if (/^Transfer\b/i.test(key)) {
            const up = () => /^Transfer \(/i.test(document.title) || !!mh.find('Cancel and Discard');
            if (!await mh.wait(() => up() || b.checked, 100)) { stuck.add(key); failures.push(key.slice(0, 40) + ': the transfer dialog did not open'); continue; }
            if (b.checked) { c++; n++; continue; }
            const r = await cancelTransferInOpenWizard();
            if (r.ok) { await s(1500); c++; n++; say('Completing tasks: ' + n + ' done (' + name + ')'); }
            else { stuck.add(key); failures.push(key.slice(0, 40) + ': ' + r.why); await leaveWizard(); }
            await s(1500); continue;
          }
          // wait longer for the wizard in the Move Out category, where it is expected
          if (await movedOutOpen(/move out/i.test(name) || /^Move Out\b/i.test(key) ? 80 : 4)) {
            const r = await runMoveOutWizard(key);
            if (r.ok) {
              // with the move-out done, ticking the task again completes it
              await s(1500);
              if (b.isConnected && !b.checked) b.click();
              c++; n++; say('Completing tasks: ' + n + ' done (' + name + ')');
            } else { stuck.add(key); failures.push(r.why); }
            await s(1500);
            continue;
          }
          c++; n++;
          say('Completing tasks: ' + n + ' done (' + name + ')');
          await s(100);
        }
        await s(1500);
      }
      const left = boxes(cat).filter(b => visible(b) && !b.checked).length - (occQueued - occBefore);
      parts.push(name + ' ' + c + (left ? ' (' + left + ' left)' : ''));
      const bk = cat.querySelector('.back-navigation'); bk && bk.click();
      await wait(menuShowing, 20);
    }
    if (opts.auto && !T.classList.contains('collapsed') && tab()) tab().click(); // tidy up when part of a chain
    const problems = failures.length ? ' Not finished: ' + failures.join('; ') + '.' : '';
    const first = (n ? 'Completed ' + n + ' tasks: ' + parts.join(', ') + '.' : occ.length ? '' : 'No unchecked tasks in the Task List.') + problems;
    if (occ.length && !cancel) {
      // carry on tenant by tenant; the queue survives the page loads and reports back when it is done
      setO({ base: facilityBase(), items: occ, i: 0, done: [], failed: [], chain: !!opts.auto, pre: first, tries: 0 });
      say('Clearing ' + occ.length + ' Move In / Move Out / Transfer tasks...');
      location.href = occ[0].kind === 'move-in' ? facilityBase() + '/dashboard' : occ[0].href;
      await s(60000); // page is navigating away
      return '';
    }
    return first;
  }

  // ---------- Move Out / Transfer tasks: open the tenant, cancel the scheduled move-out or transfer ----------
  const OKEY = 'edt_occ';
  const getO = () => { try { return JSON.parse(sessionStorage.getItem(OKEY)); } catch (e) { return null; } };
  const setO = o => o ? sessionStorage.setItem(OKEY, JSON.stringify(o)) : sessionStorage.removeItem(OKEY);

  function finishOcc(O, stopped) {
    const bad = O.failed.length ? ' Not finished: ' + O.failed.map(f => f.name + ' (' + f.why + ')').join('; ') + '.' : '';
    const text = [O.pre, 'Cleared ' + O.done.length + ' of ' + O.items.length + ' Move In, Move Out and Transfer tasks' + (stopped ? ' (stopped)' : '') + '.' + bad].filter(Boolean).join(' ');
    setO(null);
    if (O.chain && chainAdvance(text)) return;
    sessionStorage.setItem(SKEY, text);
    location.href = O.base + '/dashboard';
  }

  async function resumeOcc() {
    const O = getO();
    if (!O) return;
    body.style.display = 'block'; busy = true; refresh();
    const cur = O.items[O.i];
    if (!cur) return finishOcc(O);
    say('Task ' + (O.i + 1) + ' of ' + O.items.length + ': ' + cur.name);
    if (cur.kind === 'move-in') return resumeMoveIn(O, cur);
    if (location.pathname !== cur.href && O.tries < 2) { O.tries++; setO(O); await s(500); location.href = cur.href; return; }
    const vis = e => visible(e);
    const wait = async (f, n = 40) => { for (let i = 0; i < n * 2.5; i++) { const r = f(); if (r) return r; await s(100); } return null; };
    const btn = re => [...document.querySelectorAll('button,a,input[type=button],input[type=submit]')].filter(b => vis(b) && re.test((b.value || b.textContent).trim())).pop();
    const result = async () => {
      // the "Important Notes" box opens over the tenant only sometimes: Close it to reach the page
      // (the page title reads "Important Notes (name)" while it is open)
      const notes = () => /^Important Notes/i.test(document.title) || [...document.querySelectorAll('.modal-content')].some(m => vis(m) && /Important Notes/i.test(m.innerText));
      const closeNotes = async () => { if (!notes()) return false; const x = btn(/^Close$/); if (x) { x.click(); await s(1000); } return true; };
      for (let i = 0; i < 20; i++) {
        await closeNotes();
        if (i > 1 && !notes()) break;
        await s(150);
      }
      // a tenant with several units shows each one folded up (the page's own "expanded" flag is not reliable): open the unit
      // boxes ("W3 - 0x0 - Wine Vault") one at a time until the Move-Out / Transfer line shows
      const compRe = cur.kind === 'transfer' ? /^Complete transfer$/i : /^Complete move-out$/i;
      await wait(() => btn(compRe), 30); // give the page time to draw before touching the unit boxes (a click on an open box would fold it)
      if (!btn(compRe)) {
        const heads = () => [...document.querySelectorAll('.heading-section')].filter(e => vis(e) && /^\S+ - \S+ - /.test(e.textContent.trim()));
        for (let pass = 0; pass < 2 && !btn(compRe); pass++) { // pass 2 reopens boxes that were already open and got folded by pass 1
          for (const h of heads()) { h.click(); await s(900); if (btn(compRe)) break; }
        }
      }
      const complete = await wait(() => btn(cur.kind === 'transfer' ? /^Complete transfer$/i : /^Complete move-out$/i), 20);
      if (!complete) return 'nothing scheduled to cancel on the tenant page';
      // the small x sits right beside the Complete button. A click made while the page is still settling (or the Important
      // Notes box is closing) can be lost, so look for the button afresh and try again if the Cancel box does not appear.
      let ask = null;
      for (let attempt = 0; attempt < 4 && !ask; attempt++) {
        await closeNotes();
        const comp = btn(cur.kind === 'transfer' ? /^Complete transfer$/i : /^Complete move-out$/i) || complete;
        let x = null;
        for (let up = comp.parentElement, d = 0; up && d < 4 && !x; up = up.parentElement, d++) {
          x = [...up.querySelectorAll('a,button')].filter(e => e !== comp && !e.contains(comp) && !comp.contains(e) && vis(e)).pop() || null;
        }
        if (!x) return 'the x beside Complete was not found';
        await s(attempt ? 1500 : 800);
        x.click();
        ask = await wait(() => btn(/^Cancel (Move-?Out|Transfer)$/i), 14);
      }
      if (!ask) return 'the Cancel box did not appear';
      await s(800);
      let done = false;
      for (let attempt = 0; attempt < 4 && !done; attempt++) {
        const go = btn(/^Cancel (Move-?Out|Transfer)$/i);
        if (go) go.click();
        done = !!await wait(() => /(Move-?out was successfully cancelled|Transfer of .* cancelled)/i.test(document.body.innerText) || (go && !btn(/^Cancel (Move-?Out|Transfer)$/i) && !btn(compRe)), 16);
      }
      return done ? '' : 'no "cancelled" message';
    };
    let why = '';
    try { why = await result(); } catch (e) { why = 'error: ' + e.message; }
    const O2 = getO();
    if (!O2) { busy = false; refresh(); return; } // STOP was pressed
    if (why) O2.failed.push({ name: cur.name, why }); else O2.done.push({ name: cur.name });
    O2.i++; O2.tries = 0; O2.phase = null; setO(O2);
    await s(700);
    if (O2.i >= O2.items.length) return finishOcc(O2);
    const nx = O2.items[O2.i];
    location.href = nx.kind === 'move-in' ? O2.base + '/dashboard' : nx.href;
  }

  // A Move In task: tick its box in the Task List. That either opens the move-in steps right there or takes the page to the
  // Leads list with them open (the page reloads, and phase "clicked" picks the work up again). Then cancel the move-in.
  async function resumeMoveIn(O, cur) {
    const mh = moveOutHelpers();
    const advance = async why => {
      const O2 = getO();
      if (!O2) { busy = false; refresh(); return; } // STOP was pressed
      if (why) O2.failed.push({ name: cur.name, why }); else O2.done.push({ name: cur.name });
      O2.i++; O2.tries = 0; O2.phase = null; setO(O2);
      await s(1000);
      if (O2.i >= O2.items.length) return finishOcc(O2);
      const nx = O2.items[O2.i];
      location.href = nx.kind === 'move-in' ? O2.base + '/dashboard' : nx.href;
    };
    const wizUp = () => /^(Tenant|Move-in|Add Tenant) \(/i.test(document.title) || !!mh.find('Cancel and Discard') || !!mh.find('Leave Move-In') || /Move-in is complete/i.test(document.body.innerText);
    let box = null;
    if (O.phase !== 'clicked') {
      if (location.pathname !== O.base + '/dashboard') {
        if (O.tries >= 2) return advance('could not reach the dashboard');
        O.tries++; setO(O); await s(500); location.href = O.base + '/dashboard'; return;
      }
      const T = document.getElementById('facility_task_list');
      if (!T) return advance('no Task List on this page');
      await s(2500);
      const tab = document.getElementById('task-list-tab');
      if (T.classList.contains('collapsed') && tab) tab.click();
      if (!await mh.wait(() => !T.classList.contains('collapsed') && T.querySelector('.task-list-body .task-list-menu-item'), 80)) return advance('the Task List did not open');
      const rowOf = () => [...T.querySelectorAll('.task-list-item')].find(r => (r.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80) === cur.key);
      const row = rowOf();
      if (!row || !row.querySelector('input.task-list-checkbox:not(:checked)')) return advance(''); // already cleared
      const cat = row.closest('.task-list-category');
      if (cat && !visible(cat)) {
        const open = [...T.querySelectorAll('.task-list-category')].find(visible);
        if (open) { const bk = open.querySelector('.back-navigation'); bk && bk.click(); await mh.wait(() => { const m = T.querySelector('.task-list-menu'); return m && visible(m); }, 20); }
        const mi = T.querySelector('.task-list-menu-item.clickable[data-id="' + cat.dataset.id + '"]');
        if (mi) mi.click();
        await mh.wait(() => visible(cat), 20);
        await s(500);
      }
      box = row.querySelector('input.task-list-checkbox');
      O.phase = 'clicked'; setO(O);
      box.click();
    }
    // the dialog opens here, or the page reloads and this runs again on the Leads page
    if (!await mh.wait(() => wizUp() || (box && box.checked), 100)) return advance('the move-in dialog did not open');
    if (box && box.checked) return advance('');
    const r = await cancelMoveInInOpenWizard();
    return advance(r.ok ? '' : r.why);
  }

  // The move-out steps are the same wherever the wizard is opened from (a tenant page or the Task List):
  // Review, Documents, Payment, done.
  const moveOutHelpers = () => {
    // last match wins: the wizard dialog is added after the page, so its buttons beat same-named buttons behind it
    const find = t => [...document.querySelectorAll('button,a,label,input[type=submit],input[type=button]')]
      .filter(b => visible(b) && (b.value || b.textContent).trim().toLowerCase() === t.toLowerCase()).pop();
    const ready = t => { const b = find(t); return b && !b.disabled && !/disabled/.test(b.className) ? b : null; };
    const wait = async (f, n = 60) => { for (let i = 0; i < n; i++) { const r = f(); if (r) return r; await s(250); } return null; };
    const text = t => document.body.innerText.includes(t);
    return { find, ready, wait, text };
  };

  // from the Review step: Next, untick the documents, Next. Returns an error message, or '' once the Payment step is on its way.
  async function moveOutToPayment(h) {
    let n = await h.wait(() => h.ready('Next'));
    if (!n) return 'Step 1 (Review) did not load. Nothing was completed.';
    n.click();
    if (!await h.wait(() => h.text('Select which documents'))) return 'Documents step did not load. Check the screen.';
    await s(800);
    for (let i = 0; i < 4; i++) {
      const c = [...document.querySelectorAll('input.is_relevant,input[name="select-all"]')].find(x => x.checked);
      if (!c) break;
      c.click(); await s(1200);
    }
    n = await h.wait(() => h.ready('Next'));
    if (!n) return 'Could not continue past Documents.';
    n.click();
    return '';
  }

  // the Payment step: pay any balance in cash for the exact amount (or Pay Later if that fails), then complete the move-out
  async function moveOutPayAndFinish(name, h) {
    const { find, ready, wait, text } = h;
    if (!await wait(() => text('PAYMENT METHOD') || text('Payment Method'))) return 'Payment step did not load. Check the screen.';
    // the payment details load after the heading does: wait until either "No money is owed" or a payment form shows
    if (!await wait(() => text('No money is owed') || ready('Process Payment') || ready('Pay Later'), 120)) return 'Payment details did not load for ' + name + '. Check the screen.';
    await s(500);
    let unpaid = false;
    if (!text('No money is owed')) {
      // pay the exact balance in cash; fall back to Pay Later if the cash form misbehaves
      const owed = (document.body.innerText.match(/Balance Due\s*\$\s*([\d,]+\.\d\d)/) || [])[1];
      const cash = document.getElementById('payment_method_id_or_kind_cash');
      let paid = false;
      if (owed && cash) {
        cash.click();
        const tender = await wait(() => [...document.querySelectorAll('input[name$="[amount_tendered]"]')].find(visible), 20);
        if (tender) {
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
          tender.focus();
          setter.call(tender, owed.replace(/,/g, ''));
          ['input', 'keyup', 'change', 'blur'].forEach(ev => tender.dispatchEvent(new Event(ev, { bubbles: true })));
          await s(500);
          const pay = ready('Process Payment');
          if (pay) { pay.click(); paid = !!await wait(() => text('Move-out is complete'), 60); }
        }
      }
      if (!paid && !text('Move-out is complete')) {
        const pl = await wait(() => ready('Pay Later'), 20);
        if (!pl) return 'A balance is due for ' + name + ' but the payment step failed. Finish it yourself.';
        pl.click();
        unpaid = true;
        await wait(() => text('Move-out is complete'), 60);
      }
    }
    if (!text('Move-out is complete')) {
      const done = await wait(() => ready('Complete Move-out'));
      if (!done) return 'Could not find Complete Move-out. Check the screen.';
      done.click();
    }
    if (await wait(() => text('Move-out is complete'), 80)) {
      const c = find('Close'); c && c.click();
      return 'Move-out complete for ' + name + '.' + (unpaid ? ' (balance left unpaid)' : '');
    }
    return 'Move-out may not have finished. Check ' + name + '\u2019s account.';
  }

  async function moveOut() {
    const h = moveOutHelpers();
    const { find, ready, wait, text } = h;
    const mo =[...document.querySelectorAll('button,a')].filter(b => visible(b) && b.textContent.trim() === 'Move-Out');
    // a move-out that was started earlier is waiting on a "Complete move-out" button; it resumes at the payment step
    const pending = mo.length === 0 ? find('Complete move-out') : null;
    if (!pending && mo.length !== 1) return mo.length ? 'This tenant has ' + mo.length + ' rentals. Use the Move-Out button on the one you want.' : 'No Move-Out button found. Open a tenant account first.';
    const name = document.title.split('|')[0].trim();
    say('Moving out ' + name + '...');
    if (pending) pending.click(); else {
    mo[0].click();
    const sel = await wait(() => document.querySelector('select[name="move_out_unit_event[move_out_reason_id]"]'));
    if (!sel) return 'The Move Out box did not open.';
    // the reason doesn't matter on demo data: take the first real option
    const real = [...sel.options].filter(x => x.value && !/^(select|choose|-)/i.test(x.text.trim()));
    const o = real[0];
    if (!o) return 'No move-out reasons found: ' + [...sel.options].map(x => x.text.trim()).join(', ');
    sel.value = o.value;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    await s(500);
    const go = find('Move out now');
    if (!go) return 'Could not find the Move out now button.';
    go.click();
    const err = await moveOutToPayment(h);
    if (err) return err;
    }
    return await moveOutPayAndFinish(name, h);
  }

  // ---------- move out recent tenants (queue survives page loads via sessionStorage) ----------
  const QKEY = 'edt_queue', SKEY = 'edt_summary';
  const getQ = () => { try { return JSON.parse(sessionStorage.getItem(QKEY)); } catch (e) { return null; } };
  const setQ = q => q ? sessionStorage.setItem(QKEY, JSON.stringify(q)) : sessionStorage.removeItem(QKEY);

  async function scanRecentTenants(cutoff) {
    const base = facilityBase();
    const clean = location.href.replace(/([?&])page=\d+&?/, '$1').replace(/[?&]$/, '');
    const now = new Date();
    const seen = new Set(), picked = [], skipped = [];
    for (let p = 1; p <= 50 && !cancel; p++) {
      const url = clean + (clean.includes('?') ? '&' : '?') + 'page=' + p;
      const d = new DOMParser().parseFromString(await (await fetch(url, { credentials: 'same-origin', headers: HTML })).text(), 'text/html');
      const rows = [...d.querySelectorAll('table tbody tr')].filter(r => r.querySelector('a[href*="/tenants/"]'));
      let fresh = 0;
      for (const r of rows) {
        const a = r.querySelector('a[href*="/tenants/"]');
        const id = (a.getAttribute('href').match(/\/tenants\/(\d+)/) || [])[1];
        if (!id || seen.has(id)) continue;
        seen.add(id); fresh++;
        const moved = new Date(r.children[4].textContent.trim());
        if (isNaN(moved) || moved < cutoff || moved > now) continue;
        const units = r.querySelectorAll('a[href*="/units/"]').length;
        const item = { id, name: a.textContent.trim(), unit: r.children[2].textContent.trim().replace(/\s+/g, ' '), date: r.children[4].textContent.trim() };
        (units === 1 ? picked : skipped).push(item);
      }
      if (!fresh) break;
      say('Scanning tenants: page ' + p + '...');
    }
    picked.sort((x, y) => new Date(y.date) - new Date(x.date));
    return { base, picked, skipped };
  }

  // opts.auto = running as part of a task chain: the answers come in opts and nothing is asked
  async function startMoveOutRecent(opts = {}) {
    if (!document.body.innerText.includes('Demo Data')) return 'This only runs in a Demo Data facility.';
    // opts.since (YYYY-MM-DD) = everyone who moved in on or after that date, instead of a window counted back from today
    const since = opts.since ? new Date(opts.since + 'T00:00:00') : null;
    if (since && isNaN(since)) return 'Pick the since date first.';
    const choice = since ? null : opts.auto ? opts.range : prompt('Move out tenants who moved in within the last...\n\n1 = 30 days\n2 = 6 months\n3 = 12 months\n\nEnter 1, 2 or 3:', '1');
    const range = since ? ['', 0, 0] : { 1: ['30 days', 0, 30], 2: ['6 months', 6, 0], 3: ['12 months', 12, 0] }[String(choice || '').trim()];
    if (!range) return 'Cancelled.';
    const [label, months, days] = range;
    const cutoff = new Date(); cutoff.setHours(0, 0, 0, 0);
    if (since) cutoff.setTime(since.getTime()); else if (months) cutoff.setMonth(cutoff.getMonth() - months); else cutoff.setDate(cutoff.getDate() - days);
    const when = since ? 'on or after ' + since.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'within the last ' + label;
    say('Scanning tenants...');
    const { base, picked, skipped } = await scanRecentTenants(cutoff);
    if (!picked.length) return 'No single-unit tenants moved in ' + when + (skipped.length ? ' (' + skipped.length + ' multi-unit skipped).' : '.');
    if (opts.preview) return 'Would move out ' + picked.length + ' tenants who moved in ' + when + (skipped.length ? ' (' + skipped.length + ' multi-unit skipped).' : '.');
    const list = picked.slice(0, 40).map(t => t.name + '  (' + t.unit + ', ' + t.date + ')').join('\n') + (picked.length > 40 ? '\n...and ' + (picked.length - 40) + ' more' : '');
    const msg = 'Move out ' + picked.length + ' tenant(s) who moved in ' + when + '?\n\n' + list +
      (skipped.length ? '\n\nSkipping ' + skipped.length + ' multi-unit tenant(s): ' + skipped.map(t => t.name).join(', ') : '');
    if (!opts.auto && !confirm(msg)) return 'Cancelled. Nobody was moved out.';
    setQ({ base, ids: picked, i: 0, done: [], failed: [], running: null, chain: !!opts.auto });
    location.href = base + '/tenants/' + picked[0].id;
    await s(60000); // page is navigating away
    return '';
  }

  function finishQueue(q, stoppedEarly) {
    const lines = ['Moved out ' + q.done.length + ' of ' + q.ids.length + (stoppedEarly ? ' (stopped)' : '') + '.'];
    if (q.failed.length) lines.push('Failed: ' + q.failed.map(f => f.name + ' (' + f.why + ')').join('; '));
    setQ(null);
    if (q.chain && chainAdvance(lines.join(' '))) return;
    sessionStorage.setItem(SKEY, lines.join(' '));
    location.href = q.base + '/tenants';
  }

  // a rental is still open if it shows Move-Out, or "Complete move-out" for a move-out that was started but not finished
  const hasMoveOutButton = () => [...document.querySelectorAll('button,a')].some(b => visible(b) && /^(Move-Out|Complete move-out)$/i.test(b.textContent.trim()));

  async function resumeQueue() {
    const q = getQ();
    if (!q) return;
    body.style.display = 'block';
    stopBtn.style.display = 'block';
    const cur = q.ids[q.i];
    if (!cur) return finishQueue(q);
    const here = q.base + '/tenants/' + cur.id;
    say('Move-out ' + (q.i + 1) + ' of ' + q.ids.length + ': ' + cur.name);
    if (location.pathname !== here) { await s(500); location.href = here; return; }
    busy = true; refresh();
    let ok, why = '';
    if (q.running === cur.id) {
      // page reloaded mid-run: if the rental no longer has a Move-Out button it went through
      ok = !hasMoveOutButton();
      why = 'page reloaded during move-out';
    } else {
      q.running = cur.id; setQ(q);
      await s(1500);
      for (let i = 0; i < 40 && !hasMoveOutButton(); i++) await s(250);
      const res = await moveOut();
      ok = res.startsWith('Move-out complete');
      why = res;
    }
    const q2 = getQ();
    if (!q2) { busy = false; refresh(); return; } // user pressed Stop
    (ok ? q2.done : q2.failed).push({ name: cur.name, why });
    q2.i++; q2.running = null; setQ(q2);
    await s(1000);
    if (q2.i >= q2.ids.length) return finishQueue(q2);
    location.href = q2.base + '/tenants/' + q2.ids[q2.i].id;
  }

  // ---------- close old leads (drives the page like a person; reloads between batches) ----------
  const LKEY = 'edt_leads';
  const getL = () => { try { return JSON.parse(sessionStorage.getItem(LKEY)); } catch (e) { return null; } };
  const setL = l => l ? sessionStorage.setItem(LKEY, JSON.stringify(l)) : sessionStorage.removeItem(LKEY);
  const CLOSE_REASON = 'Reservation expired';

  // the live page says "created on Aug 14, 2025" (or "created on Aug 10" for the current year);
  // the server's own HTML says "created August 14, 2025 9:35am"
  const parseCreated = txt => {
    const m = txt.replace(/\s+/g, ' ').match(/created (?:on )?([A-Z][a-z]{2,8} \d{1,2})(?:, (\d{4}))?/);
    if (!m) return null;
    const now = new Date();
    const d = new Date(m[1] + ', ' + (m[2] || now.getFullYear()));
    if (isNaN(d)) return null;
    if (!m[2] && d > now) d.setFullYear(d.getFullYear() - 1);
    return d;
  };

  // the Follow Up column reads "Oct 8th at 12:00 AM" (no year) and is blank when no follow-up is set
  const parseFollow = txt => {
    const m = txt.replace(/\s+/g, ' ').match(/([A-Z][a-z]{2}) (\d{1,2})(?:st|nd|rd|th)?(?:, (\d{4}))?/);
    if (!m) return null;
    const now = new Date();
    const d = new Date(m[1] + ' ' + m[2] + ', ' + (m[3] || now.getFullYear()));
    if (isNaN(d)) return null;
    if (!m[3] && d - now > 180 * 864e5) d.setFullYear(d.getFullYear() - 1);
    return d;
  };
  // true when the lead's follow-up date is before today (a follow-up due today, or none at all, does not count)
  const followIsPast = r => {
    const th = r.closest('table') && [...r.closest('table').querySelectorAll('th')];
    const i = th ? th.findIndex(t => /^Follow/i.test(t.textContent.trim())) : -1;
    const d = i >= 0 && r.children[i] ? parseFollow(r.children[i].textContent) : null;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return !!d && d < today;
  };

  // true when the reservation's Desired Move-In ("Nov 6th", no year) is before today. A date that would be more than
  // about six months back is read as next year's, so a far-off move-in is never mistaken for a past one.
  const moveInIsPast = r => {
    const th = r.closest('table') && [...r.closest('table').querySelectorAll('th')];
    const i = th ? th.findIndex(t => /^Desired Move/i.test(t.textContent.trim())) : -1;
    const d = i >= 0 && r.children[i] ? parseFollow(r.children[i].textContent) : null;
    if (!d) return false;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    if (today - d > 180 * 864e5) return false;
    return d < today;
  };

  // a lead is closed when its follow-up date is before today; a reservation is also closed when its move-in date is
  const closableFollow = r => followIsPast(r) || (/reservation/i.test((r.children[1] || {}).textContent || '') && moveInIsPast(r));

  // newer = leads created on or after the cutoff instead of before it
  async function scanOldLeads(cutoff, newer) {
    const clean = location.href.replace(/([?&])page=\d+&?/, '$1').replace(/[?&]$/, '');
    const seen = new Set(), old = [];
    for (let p = 1; p <= 50 && !cancel; p++) {
      const url = clean + (clean.includes('?') ? '&' : '?') + 'page=' + p;
      const d = new DOMParser().parseFromString(await (await fetch(url, { credentials: 'same-origin', headers: HTML })).text(), 'text/html');
      let fresh = 0;
      for (const r of d.querySelectorAll('tr[id^=lead_row_]')) {
        const id = r.id.replace('lead_row_', '');
        if (seen.has(id)) continue;
        seen.add(id); fresh++;
        const created = parseCreated(r.lastElementChild.textContent);
        if (!created || (newer ? created < cutoff : created >= cutoff)) continue;
        old.push({ id, name: (r.querySelector('a[href*="/tenants/"]') || {}).textContent?.trim() || '(no name)', type: r.children[1].textContent.trim(), date: created });
      }
      if (!fresh) break;
      say('Scanning leads: page ' + p + '...');
    }
    return { total: seen.size, old };
  }

  async function closeLead(row) {
    // a lead has an Open button; a reservation has Complete Move-In instead, which opens the move-in steps
    const btn = row.querySelector('button[aria-label=Open]') || [...row.querySelectorAll('button')].find(b => /^Complete Move-In$/i.test(b.textContent.trim()));
    if (!btn) return { ok: false, why: 'no Open button' };
    btn.click();
    return closeInOpenWizard();
  }

  // With a Move In dialog open: Cancel and Discard, then Continue ("cancel this move in and lead"). Cancel and Discard is only
  // there once the move-in is part way through; on the earliest steps the green Lead icon at the bottom left is used instead
  // to reach the lead's own Close Reservation. A move-in that had already finished only needs its Close button.
  async function cancelMoveInInOpenWizard() {
    const wait = async (f, n = 40) => { for (let i = 0; i < n * 2.5; i++) { const r = f(); if (r) return r; await s(100); } return null; };
    const btn = re => [...document.querySelectorAll('button,a,input[type=button],input[type=submit]')].filter(b => visible(b) && re.test((b.value || b.textContent).trim())).pop();
    await s(1500);
    if (/Move-in is complete/i.test(document.body.innerText)) {
      const done = btn(/^Close$/);
      if (done) { done.click(); await s(500); return { ok: true }; }
    }
    const discard = await wait(() => btn(/^Cancel and Discard$/i), 10);
    if (discard) {
      discard.click();
      const cont = await wait(() => /cancel this move in/i.test(document.body.innerText) && btn(/^Continue$/i), 30);
      if (!cont) return { ok: false, why: 'the Continue box did not appear' };
      await s(800);
      let done = false;
      for (let attempt = 0; attempt < 4 && !done; attempt++) {
        const go = btn(/^Continue$/i);
        if (go) go.click();
        done = !!await wait(() => /Move in for .* cancelled/i.test(document.body.innerText), 16);
      }
      if (!done) return { ok: false, why: 'no "move in cancelled" message' };
      const close = btn(/^Close$/);
      if (close) close.click();
      await s(300);
      return { ok: true };
    }
    // no Cancel and Discard here: the green Lead step at the bottom left, then close the lead from its own page
    const lead = [...document.querySelectorAll('.modal-content *')].filter(e => visible(e) && e.children.length === 0 && /^LEAD$/i.test(e.textContent.trim())).pop();
    if (lead) { (lead.closest('a,button,li,div') || lead).click(); await s(1000); }
    return closeInOpenWizard();
  }

  // With a Transfer dialog open: Cancel and Discard, then the red Cancel Transfer button, then Close the "cancelled" message.
  async function cancelTransferInOpenWizard() {
    const wait = async (f, n = 40) => { for (let i = 0; i < n * 2.5; i++) { const r = f(); if (r) return r; await s(100); } return null; };
    const btn = re => [...document.querySelectorAll('button,a,input[type=button],input[type=submit]')].filter(b => visible(b) && re.test((b.value || b.textContent).trim())).pop();
    const discard = await wait(() => btn(/^Cancel and Discard$/i), 40);
    if (!discard) return { ok: false, why: 'Cancel and Discard not found' };
    discard.click();
    const ask = await wait(() => /Cancel transfer of/i.test(document.body.innerText) && btn(/^Cancel Transfer$/i), 40);
    if (!ask) return { ok: false, why: 'Cancel Transfer box did not appear' };
    await s(700);
    let done = false;
    for (let attempt = 0; attempt < 4 && !done; attempt++) {
      const go = btn(/^Cancel Transfer$/i);
      if (go) go.click();
      done = !!await wait(() => /Transfer of .* cancelled/i.test(document.body.innerText), 16);
    }
    if (!done) return { ok: false, why: 'no "Transfer cancelled" message' };
    const close = btn(/^Close$/);
    if (close) close.click();
    await s(300);
    return { ok: true };
  }

  // With a lead's or reservation's dialog already open (it may be on a later move-in step), go Back to the Lead step and close it.
  async function closeInOpenWizard() {
    const fail = why => ({ ok: false, why });
    // polls every 100 ms; n is in quarter-seconds like the other tools
    const wait = async (f, n = 60) => { for (let i = 0; i < n * 2.5; i++) { const r = f(); if (r) return r; await s(100); } return null; };
    const getForm =() => [...document.querySelectorAll('form')].find(x => x.querySelector('[name="lead_event[selected_action]"]') && visible(x));
    // a move-in that already finished shows "Move-in is complete": just Close that screen
    await s(1500);
    if (/Move-in is complete/i.test(document.body.innerText)) {
      const done = [...document.querySelectorAll('button,a,input[type=button]')].filter(b => visible(b) && (b.value || b.textContent).trim() === 'Close').pop();
      if (done) { done.click(); await s(500); return { ok: true }; }
    }
    // the move-in steps can open on a later step (Move-In, Review); Back leads to the Lead step, where the close options are
    let form = null;
    for (let i = 0; i < 6 && !form; i++) {
      form = await wait(getForm, i === 0 ? 40 : 12);
      if (form) break;
      const back = [...document.querySelectorAll('button,a,input[type=button]')].filter(b => visible(b) && /^Back$/i.test((b.value || b.textContent).trim())).pop();
      if (back) back.click();
    }
    if (!form) return fail('lead form did not open');
    // Edge refuses to close a lead that has no email or phone ("Email can't be blank"), so such a lead gets demo contact details first;
    // the form redraws after that, so it is found again before the close options are used
    const fillIn = (el, v) => {
      if (!el || !visible(el) || el.value) return false;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
      ['input', 'change', 'blur'].forEach(ev => el.dispatchEvent(new Event(ev, { bubbles: true })));
      return true;
    };
    const filled = [fillIn(document.querySelector('input[name="lead_event[tenant_attributes][email]"]'), 'demo@example.com'),
      fillIn(document.querySelector('input[name="lead_event[tenant_attributes][phone_numbers_attributes][0][number]"]'), '5555550100')];
    if (filled.some(Boolean)) { await s(900); form = await wait(getForm, 20) || form; }
    const radio = form.querySelector('input[name="lead_event[selected_action]"][value=close]');
    const sel = form.querySelector('select[name="lead_event[lead_attributes][close_reason_id]"]');
    const reason = sel && [...sel.options].find(o => o.text.trim() === CLOSE_REASON);
    if (!radio || !reason) return fail('close options not found');
    radio.click();
    sel.value = reason.value;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    await s(300);
    // the button reads "Close Lead" for a lead and "Close Reservation" for a reservation
    const sub = [...document.querySelectorAll('input[type=submit],button')].filter(b => visible(b) && /^Close (Lead|Reservation)$/.test((b.value || b.textContent).trim())).pop();
    if (!sub) return fail('Close Lead button not found');
    sub.click();
    // "Are you sure you want to close this lead?" -> its own Close button
    const sure = await wait(() => {
      const q = [...document.querySelectorAll('div,p,span,h4')].filter(e => visible(e) && e.children.length === 0 && /Are you sure you want to close this (lead|reservation)/.test(e.textContent)).pop();
      for (let c = q; c; c = c.parentElement) {
        const b = [...c.querySelectorAll('button,a,input[type=submit]')].filter(visible).find(x => /^Close (Lead|Reservation)$/.test((x.value || x.textContent).trim()));
        if (b) return b;
      }
      return null;
    }, 40);
    if (!sure) return fail('confirmation did not appear');
    // the box is still animating in when it first appears and ignores an early click, so give it a moment and retry
    await s(700);
    let closed = false;
    const isClosed = () => /(Lead|Reservation) closed for/.test(document.body.innerText);
    for (let attempt = 0; attempt < 4 && !closed; attempt++) {
      sure.click();
      closed = !!await wait(isClosed, 16);
    }
    if (!closed) {
      // say what the page is showing so the cause is visible in the summary
      const box = [...document.querySelectorAll('.modal-content')].filter(visible).pop();
      const msg = box ? box.innerText.replace(/\s+/g, ' ').trim() : '';
      return fail('no "Lead closed" message; page says: ' + (msg.length > 160 ? msg.slice(0, 80) + ' ... ' + msg.slice(-80) : msg || '(nothing visible)'));
    }
    const close = [...document.querySelectorAll('button,a,input[type=button]')].filter(b => visible(b) && (b.value || b.textContent).trim() === 'Close').pop();
    if (close) close.click();
    await s(300);
    return { ok: true };
  }

  function finishLeads(L, stopped) {
    const lines = ['Closed ' + L.done.length + ' of ' + L.total + ' leads' + (stopped ? ' (stopped)' : '') + '.'];
    if (L.failed.length) lines.push('Failed: ' + L.failed.map(f => f.name + ' (' + f.why + ')').join('; '));
    setL(null);
    if (L.chain && chainAdvance(lines.join(' '))) return;
    sessionStorage.setItem(SKEY, [sessionStorage.getItem(SKEY), lines.join(' ')].filter(Boolean).join('\n')); // keeps a chain's STOP summary
    location.reload();
  }

  async function processLeads() {
    const L = getL();
    if (!L) return;
    busy = true; refresh(); body.style.display = 'block';
    const cutoff = new Date(L.cutoff);
    const tried = new Set([...L.done, ...L.failed].map(x => x.id));
    // a row that is mid-refresh can be empty for a moment, so every lookup tolerates missing cells
    const todo = () => [...document.querySelectorAll('tr[id^=lead_row_]')].filter(r => {
      // reservations have no Open button; only the follow-up task closes them (through Complete Move-In)
      const opener = r.querySelector('button[aria-label=Open]') || (L.mode === 'followup' && [...r.querySelectorAll('button')].some(b => /^Complete Move-In$/i.test(b.textContent.trim())));
      if (tried.has(r.id.replace('lead_row_', '')) || !opener) return false;
      if (L.mode === 'followup') return closableFollow(r);
      const d = r.lastElementChild && parseCreated(r.lastElementChild.textContent);
      return d && (L.newer ? d >= cutoff : d < cutoff);
    });
    let n = 0, rows = todo();
    try {
    while (rows.length && !cancel && getL()) {
      const row = rows[0], id = row.id.replace('lead_row_', '');
      const name = (row.querySelector('a[href*="/tenants/"]') || {}).textContent?.trim() || '(no name)';
      say('Closing leads: ' + (tried.size + 1) + ' of ' + L.total + ' - ' + name);
      const res = await closeLead(row);
      const cur = getL();
      if (!cur) break;
      (res.ok ? cur.done : cur.failed).push({ id, name, why: res.why });
      setL(cur); tried.add(id); n++;
      await s(300); // let the list settle after the lead drops off
      rows = todo();
    }
    } catch (e) {
      // never stall silently: report it and leave the run for the user to restart
      const cur = getL();
      const msg = cur ? 'Stopped on an error: ' + e.message + '. Closed ' + cur.done.length + ' of ' + cur.total + '.' : '';
      setL(null);
      if (cur && cur.chain && chainAdvance(msg)) return;
      if (cur) sessionStorage.setItem(SKEY, msg);
      location.reload();
      return;
    }
    const cur = getL();
    if (!cur) { busy = false; refresh(); return; }
    if (cancel) return finishLeads(cur, true);
    // follow-up mode visits one Task List category page after another
    if (n === 0 && cur.mode === 'followup' && cur.urls && cur.urls.length) { const next = cur.urls.shift(); setL(cur); location.href = next; return; }
    if (n === 0) return finishLeads(cur);
    await s(500);
    location.reload(); // closed leads drop off the list; reload to pull in the next ones
  }

  async function startCloseOldLeads(opts = {}) {
    if (!document.body.innerText.includes('Demo Data')) return 'This only runs in a Demo Data facility.';
    // opts.since (YYYY-MM-DD) = leads created on or after that date, instead of ones older than N days
    const since = opts.since ? new Date(opts.since + 'T00:00:00') : null;
    if (since && isNaN(since)) return 'Pick the since date first.';
    const fmt = d => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const days = since ? 0 : parseInt(opts.auto ? opts.days : prompt('Close leads created more than how many days ago?', '30'), 10);
    if (!since && (!days || days < 1)) return 'Cancelled.';
    const cutoff = new Date(); cutoff.setHours(0, 0, 0, 0);
    if (since) cutoff.setTime(since.getTime()); else cutoff.setDate(cutoff.getDate() - days);
    const when = since ? 'created on or after ' + fmt(since) : 'created more than ' + days + ' days ago';
    say('Scanning leads...');
    const { old } = await scanOldLeads(cutoff, !!since);
    if (cancel) return 'Nothing was closed.';
    if (!old.length) return 'No leads ' + when + '.';
    old.sort((x, y) => x.date - y.date);
    const list = old.slice(0, 40).map(l => l.name + '  (' + l.type + ', ' + fmt(l.date) + ')').join('\n') + (old.length > 40 ? '\n...and ' + (old.length - 40) + ' more' : '');
    if (opts.preview) return 'Would close ' + old.length + ' leads ' + when + '.';
    if (!opts.auto && !confirm('Close ' + old.length + ' lead(s) ' + when + ', reason "' + CLOSE_REASON + '"?\n\n' + list)) return 'Cancelled. Nothing was closed.';
    setL({ cutoff: cutoff.toISOString(), newer: !!since, total: old.length, done: [], failed: [], chain: !!opts.auto });
    processLeads();
    await s(24 * 3600 * 1000); // the page reloads while this runs
    return '';
  }

  // Closes the leads and reservations on the Task List's follow-up categories (Follow Up, Missed Move In, ...) whose
  // follow-up date is before today, plus any reservation whose move-in date is before today. Each category's page lists
  // just its own items, so the run visits them one by one.
  async function startCloseFollowUps(opts = {}) {
    if (!document.body.innerText.includes('Demo Data')) return 'This only runs in a Demo Data facility.';
    const T = document.getElementById('facility_task_list'), tab = document.getElementById('task-list-tab');
    if (!T) return 'No Task List found on this page.';
    const filled = () => T.querySelector('.task-list-menu-item');
    const opened = tab && !filled();
    if (opened) { tab.click(); for (let i = 0; i < 40 && !filled(); i++) await s(250); }
    const hrefs = [...new Set([...T.querySelectorAll('.task-list-menu-item[data-href]')].map(i => i.dataset.href).filter(h => /\/leads\?/.test(h) && /ids_filter/.test(h)))];
    if (opened) tab.click();
    // the Reservations list is visited too, so a reservation whose move-in date has passed is found even when it is not on the Task List
    const sources = hrefs.concat(facilityBase() + '/leads?filter_type=reservations');
    say('Scanning lead follow-ups and reservations...');
    const pages = [], counted = new Set();
    for (const h of sources) {
      const seenHere = new Set();
      let hits = 0;
      for (let p = 1; p <= 20 && !cancel; p++) {
        const d = new DOMParser().parseFromString(await (await fetch(h + (h.includes('?') ? '&' : '?') + 'page=' + p, { credentials: 'same-origin', headers: HTML })).text(), 'text/html');
        let fresh = 0;
        for (const r of d.querySelectorAll('tr[id^=lead_row_]')) {
          if (seenHere.has(r.id)) continue;
          seenHere.add(r.id); fresh++;
          if (closableFollow(r)) { hits++; counted.add(r.id); }
        }
        if (!fresh) break;
      }
      if (hits) pages.push(h);
    }
    if (cancel) return 'Nothing was closed.';
    const total = counted.size;
    if (!total) return 'No leads or reservations with a follow-up or move-in date in the past.';
    if (opts.preview) return 'Would close ' + total + ' leads and reservations whose follow-up date is in the past (or, for reservations, whose move-in date is).';
    if (!opts.auto && !confirm('Close ' + total + ' lead(s) and reservation(s) whose follow-up date is in the past (or, for reservations, whose move-in date is), reason "' + CLOSE_REASON + '"?')) return 'Cancelled. Nothing was closed.';
    setL({ mode: 'followup', urls: pages.slice(1), total, done: [], failed: [], chain: !!opts.auto });
    location.href = pages[0];
    await s(24 * 3600 * 1000); // the page loads and the closing carries on there
    return '';
  }

  // ---------- clear past dues (cash payment for the exact amount owed) ----------
  const KEEP_FRACTION = 0.25; // the newest 25% of past-due tenants stay on the list for demos
  const PAY_WORKERS = 3;      // tenants paid at the same time
  const money = n => '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // one entry per tenant: paying opens a single dialog covering ALL of that tenant's units
  async function scanPastDue() {
    const clean = location.href.replace(/([?&])page=\d+&?/, '$1').replace(/[?&]$/, '');
    const seen = new Set(), byTenant = new Map();
    for (let p = 1; p <= 50 && !cancel; p++) {
      const url = clean + (clean.includes('?') ? '&' : '?') + 'page=' + p;
      const d = new DOMParser().parseFromString(await (await fetch(url, { credentials: 'same-origin', headers: HTML })).text(), 'text/html');
      let fresh = 0;
      for (const r of d.querySelectorAll('tr[id^=delinquency-row-]')) {
        if (seen.has(r.id) || r.children.length < 4) continue;
        seen.add(r.id); fresh++;
        const a = r.querySelector('a[href*="/tenants/"]');
        const id = a && (a.getAttribute('href').match(/\/tenants\/(\d+)/) || [])[1];
        if (!id) continue;
        // the fetched page shows the due date in the Days Past Due column (the live page fills in "455 days"),
        // so work the days out from that date
        const cell = r.children[2].textContent.trim();
        const due = new Date(cell);
        const days = /^\d+\s*days?/.test(cell) ? parseInt(cell, 10) : (isNaN(due) ? 0 : Math.max(0, Math.round((Date.now() - due) / 86400000)));
        const owed = parseFloat(r.children[3].textContent.replace(/[^0-9.]/g, '')) || 0;
        const t = byTenant.get(id) || { id, name: a.textContent.trim(), days: 0, owed: 0, units: 0 };
        t.days = Math.max(t.days, days); t.owed += owed; t.units++;
        byTenant.set(id, t);
      }
      if (!fresh) break;
      say('Scanning past dues: page ' + p + '...');
    }
    return [...byTenant.values()].sort((x, y) => y.days - x.days || y.owed - x.owed);
  }

  // D is the document to work in: the page itself, or a hidden copy of it used by a parallel worker
  async function payTenant(t, D = document) {
    const fail = why => ({ ok: false, why });
    const wait = async (f, n = 100) => { for (let i = 0; i < n; i++) { const r = f(); if (r) return r; await s(50); } return null; };
    const W = D.defaultView;
    const cancelDialog = () => {
      const c = [...D.querySelectorAll('a,button')].filter(x => visible(x) && x.textContent.trim() === 'Cancel').pop();
      if (c) c.click();
    };
    const idRe = new RegExp('/tenants/' + t.id + '(?:\\D|$)');
    const row = [...D.querySelectorAll('tr[id^=delinquency-row-]')]
      .find(r => [...r.querySelectorAll('a[href*="/tenants/"]')].some(a => idRe.test(a.getAttribute('href'))) && r.querySelector('button[aria-label=Pay]'));
    if (!row) return { ok: true, skipped: true }; // already gone from the list
    row.scrollIntoView({ block: 'center' });
    // a click made while a freshly loaded page is still starting up can be ignored, so click again if nothing opens
    let cash = null;
    for (let attempt = 0; attempt < 3 && !cash; attempt++) {
      row.querySelector('button[aria-label=Pay]').click();
      cash = await wait(() => { const c = D.getElementById('payment_method_id_or_kind_cash'); return c && visible(c) ? c : null; }, 200);
    }
    if (!cash) return fail('payment form did not open');
    cash.click();
    const tender = await wait(() => [...D.querySelectorAll('input[name$="[amount_tendered]"]')].find(visible), 200);
    if (!tender) { cancelDialog(); return fail('cash form did not appear'); }
    // the total fills in a moment after the form appears (slower when several payments run at once)
    const total = await wait(() => { const m = (D.body.innerText.match(/Total Amount\s*\$\s*([\d,]+\.\d\d)/) || [])[1]; return m && parseFloat(m.replace(/,/g, '')) > 0 ? m : null; }, 200);
    if (!total) { cancelDialog(); return fail('could not read the amount owed'); }
    const setter = Object.getOwnPropertyDescriptor(W.HTMLInputElement.prototype, 'value').set;
    tender.focus();
    setter.call(tender, total.replace(/,/g, ''));
    ['input', 'keyup', 'change', 'blur'].forEach(ev => tender.dispatchEvent(new W.Event(ev, { bubbles: true })));
    // wait for the page to work out the change (instead of a fixed pause)
    const change = await wait(() => (D.body.innerText.match(/Change Due\s*\$\s*([\d,]+\.\d\d)/) || [])[1], 40);
    if (change !== '0.00') { cancelDialog(); return fail('change due was $' + change + ', not paid'); }
    const pay = [...D.querySelectorAll('input[type=submit],button')].filter(b => visible(b) && (b.value || b.textContent).trim() === 'Process Payment').pop();
    if (!pay) { cancelDialog(); return fail('Process Payment button not found'); }
    pay.click();
    if (!await wait(() => D.body.innerText.includes('Payment is complete'), 1800)) return fail('no payment confirmation (check this tenant)');
    const close = [...D.querySelectorAll('button,a,input[type=button]')].filter(b => visible(b) && (b.value || b.textContent).trim() === 'Close').pop();
    if (close) close.click();
    await s(200);
    return { ok: true, paid: parseFloat(total.replace(/,/g, '')) };
  }

  // a hidden copy of the Past Due page for a parallel worker
  async function openWorkerFrame() {
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;left:0;top:0;width:1300px;height:900px;opacity:0;pointer-events:none;z-index:-1;border:0';
    document.body.appendChild(f);
    await new Promise(r => { f.onload = r; f.src = location.pathname; });
    for (let i = 0; i < 100 && !f.contentDocument.querySelector('tr[id^=delinquency-row-] button[aria-label=Pay]'); i++) await s(100);
    return f;
  }

  async function clearPastDues(opts = {}) {
    if (!document.body.innerText.includes('Demo Data')) return 'This only runs in a Demo Data facility.';
    say('Scanning past dues...');
    const tenants = await scanPastDue();
    if (cancel) return 'Nothing was paid.';
    if (!tenants.length) return 'No past-due tenants found.';
    // 25% of the current list by default; ask, because a re-run after a partial run would otherwise shrink the "stay" group
    // (in a task chain the percentage comes from the chooser instead)
    const suggested = Math.ceil(tenants.length * (opts.auto ? (opts.keepPct ?? 25) / 100 : KEEP_FRACTION));
    const answer = opts.auto ? String(suggested) : prompt('There are ' + tenants.length + ' past-due tenants.\nHow many of the newest should stay on the list?\n\n(25% would be ' + suggested + ')', String(suggested));
    const keep = parseInt(answer, 10);
    if (answer === null || isNaN(keep) || keep < 0 || keep > tenants.length) return 'Cancelled. Nothing was paid.';
    const toPay = tenants.slice(0, tenants.length - keep), staying = tenants.slice(tenants.length - keep);
    if (!toPay.length) return 'Only ' + tenants.length + ' past-due tenant(s): all of them stay.';
    if (opts.preview) return 'Would pay ' + toPay.length + ' of ' + tenants.length + ' past-due tenants in cash (' + money(toPay.reduce((a, t) => a + t.owed, 0)) + '), keeping the newest ' + staying.length + '.';
    const line = t => t.name + '  (' + t.days + ' days, ' + money(t.owed) + (t.units > 1 ? ', ' + t.units + ' units' : '') + ')';
    const list = toPay.slice(0, 40).map(line).join('\n') + (toPay.length > 40 ? '\n...and ' + (toPay.length - 40) + ' more' : '');
    const total = toPay.reduce((a, t) => a + t.owed, 0);
    if (!opts.auto && !confirm('Pay ' + toPay.length + ' of ' + tenants.length + ' past-due tenants in cash (' + money(total) + ' in total), oldest first?\n\n' + list +
      '\n\nThe newest ' + staying.length + ' stay on the list:\n' + staying.map(t => t.name + ' (' + t.days + ' days)').join(', '))) return 'Cancelled. Nothing was paid.';
    // the server takes a while over each payment, so several tenants are paid at once,
    // each in its own hidden copy of this page
    let done = 0, paid = 0, next = 0;
    const failed = [], frames = [];
    const progress = () => say('Paying tenants: ' + (done + failed.length) + ' of ' + toPay.length + ' done' + (failed.length ? ' (' + failed.length + ' failed)' : ''));
    progress();
    const worker = async () => {
      let frame;
      try { frame = await openWorkerFrame(); frames.push(frame); } catch (e) { return; }
      while (next < toPay.length && !cancel) {
        const t = toPay[next++];
        let res;
        try { res = await payTenant(t, frame.contentDocument); } catch (e) { res = { ok: false, why: e.message }; }
        if (res.ok) { done++; paid += res.paid || 0; } else failed.push(t.name + ' (' + res.why + ')');
        progress();
      }
    };
    await Promise.all(Array.from({ length: Math.min(PAY_WORKERS, toPay.length) }, worker));
    frames.forEach(f => f.remove());
    return 'Paid ' + done + ' of ' + toPay.length + ' tenants (' + money(paid) + ' cash)' + (failed.length ? '. Failed: ' + failed.join('; ') : '') + '. Reload to see the new list.';
  }

  // ---------- task chains: several tools in a row, answers chosen up front ----------
  // The chain lives in sessionStorage, so it survives the page loads the tools cause. Each step is opened at its own
  // page, run with auto:true (no prompts), and its result is added to a combined summary by chainAdvance().
  const CKEY = 'edt_chain', LAST_KEY = 'edt_chain_last', PRESET_KEY = 'edt_chain_presets';
  const getC = () => { try { return JSON.parse(sessionStorage.getItem(CKEY)); } catch (e) { return null; } };
  const setC = c => c ? sessionStorage.setItem(CKEY, JSON.stringify(c)) : sessionStorage.removeItem(CKEY);
  const loadJ = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const saveJ = (k, v) => localStorage.setItem(k, JSON.stringify(v));

  // run order is the order of this list; nav = the tool keeps working across page loads on its own
  const CHAIN = [
    { key: 'emails', label: 'Email Notifications', path: '/emails?filter_needs_followup=true&filter_status%5B%5D=Bounced&filter_status%5B%5D=Failed&filter_status%5B%5D=Spam', run: clearEmails },
    { key: 'sms', label: 'SMS Notifications', path: '/smses', run: markSmsRead },
    { key: 'letters', label: 'Delinquency Tasks', path: '/delinquency/tasks', run: completeLetters },
    { key: 'auctions', label: 'Auctions', path: '/auctions', run: completeAuctions },
    { key: 'autopay', label: 'Autopay Failed Payments', path: '/payments/autopay', run: completeAutopay },
    { key: 'esign', label: 'E-sign (cancel pending)', path: '/signature_requests?filter_status%5B%5D=pending', run: completeEsign },
    { key: 'insurance', label: 'Expired Insurance (renew)', path: '/insurance?filter_status=Expired+insurance', run: completeInsurance },
    { key: 'missedmoveins', label: 'Missed Move-Ins (check in)', path: '/leads/future_move_ins?filter_type=missed_move-in', run: checkInMissedMoveIns },
    { key: 'tasks', label: 'Checkbox Tasks', path: '/dashboard', run: completeCheckboxes },
    { key: 'leads', label: 'Close Old Leads', path: '/leads', run: startCloseOldLeads, nav: true },
    { key: 'followups', label: 'Close Past Follow-ups & Reservations', path: '/dashboard', run: startCloseFollowUps, nav: true },
    { key: 'moveout', label: 'Move Out Recent Tenants', path: '/tenants', run: startMoveOutRecent, nav: true },
    { key: 'pastdue', label: 'Clear Past Dues (cash)', path: '/delinquency', run: clearPastDues },
    // the two halves of "Reset to a date"; not offered as separate rows
    { key: 'leadsSince', label: 'Close Leads Since Date', path: '/leads', run: startCloseOldLeads, nav: true },
    { key: 'moveoutSince', label: 'Move Out Tenants Since Date', path: '/tenants', run: startMoveOutRecent, nav: true }
  ];
  const stepDef = k => CHAIN.find(d => d.key === k);

  // ---------- time estimate: items found in a preview x seconds per item, learned from real runs ----------
  const RATE_KEY = 'storm_secs_per_item', PREVN_KEY = 'storm_preview_counts', OVERHEAD = 10; // OVERHEAD = seconds to open each task's page
  const DEF_SPI = { emails: .4, sms: .3, letters: 1.5, auctions: 8, autopay: 1.5, esign: 1.5, insurance: 3, missedmoveins: 8, tasks: 8, leads: 4, followups: 4, moveout: 25, pastdue: 3, leadsSince: 4, moveoutSince: 25 };
  const rateOf = k => (loadJ(RATE_KEY, {})[k]) || DEF_SPI[k] || 3;
  // the number of items a step's report line is about ("Would clear 120 emails", "Would complete 5 letters, 3 notices")
  const countOf = t => {
    const head = String(t).split(/\b(?:who|whose|created|within|on or after|more than|keeping)\b/)[0]
      .replace(/\([^)]*\)/g, '').replace(/\b(?:of|in) \d[\d,]*/g, '').replace(/\b[A-Z][a-z]{2} \d{1,2}\b/g, '').replace(/\b(19|20)\d\d\b/g, '');
    return (head.match(/\d[\d,]*/g) || []).reduce((a, x) => a + parseInt(x.replace(/,/g, ''), 10), 0);
  };
  const fmtDur = sec => sec < 90 ? Math.max(1, Math.round(sec)) + ' seconds' : sec < 5400 ? Math.round(sec / 60) + ' minutes' : (sec / 3600).toFixed(1) + ' hours';

  // records a finished step and moves on to the next page (or ends the chain); returns false when no chain is running
  function chainAdvance(text) {
    const C = getC();
    if (!C) return false;
    const stp = C.steps[C.i];
    if (stp.t0) stp.dur = Date.now() - stp.t0;
    stp.n = countOf(text);
    C.results.push(stepDef(stp.key).label + ': ' + text);
    C.i++; C.t = Date.now();
    if (C.i >= C.steps.length) {
      let extra = '';
      if (C.preview) {
        saveJ(PREVN_KEY, Object.fromEntries(C.steps.map(x => [x.key, x.n || 0])));
        const est = C.steps.reduce((a, x) => a + OVERHEAD + (x.n || 0) * rateOf(x.key), 0);
        extra = '\nEstimated time to run these for real: about ' + fmtDur(est) + ' (a rough guess; it gets better after real runs).';
      } else {
        // learn: seconds per item from what this run really took, using the item counts of the last preview
        const prevN = loadJ(PREVN_KEY, {}), rates = loadJ(RATE_KEY, {});
        C.steps.forEach(x => {
          if (!x.dur || !(prevN[x.key] > 0)) return;
          const spi = Math.max(.05, (x.dur / 1000 - OVERHEAD) / prevN[x.key]);
          rates[x.key] = rates[x.key] ? (rates[x.key] + spi) / 2 : spi;
        });
        saveJ(RATE_KEY, rates);
        extra = '\nTook ' + fmtDur(C.steps.reduce((a, x) => a + (x.dur || 0), 0) / 1000) + ' of task time.';
      }
      sessionStorage.setItem(SKEY, (C.preview ? 'Preview only, nothing was changed:\n' : 'All done.\n') + C.results.join('\n') + extra);
      setC(null);
      location.reload();
    } else {
      setC(C);
      location.href = C.base + stepDef(C.steps[C.i].key).path;
    }
    return true;
  }

  async function runChain() {
    const C = getC();
    if (!C) return;
    if (Date.now() - C.t > 120000) { setC(null); say('An earlier task run was abandoned and has been cleared.'); return; }
    busy = true; cancel = false; refresh(); body.style.display = 'block';
    try {
      const st = C.steps[C.i], def = stepDef(st.key);
      // a tool that carries on across page loads (leads, move-outs) resumes itself; just wait for it to report back
      if (st.started && (def.nav || getO())) {
        if (getL() || getQ() || getO()) return;
        chainAdvance('did not finish (the page reloaded)');
        return;
      }
      const target = C.base + def.path, u = new URL(target, location.origin);
      // the page must match, filters included; after one redirect the path alone is accepted so a redirect can't loop
      const here = location.pathname === u.pathname && (location.search === u.search || (st.tries || 0) >= 1);
      if (!here) {
        if ((st.tries || 0) >= 3) { chainAdvance('could not open the page'); return; }
        st.tries = (st.tries || 0) + 1; setC(C);
        say('Task ' + (C.i + 1) + ' of ' + C.steps.length + ': opening ' + def.label + '...');
        await s(300);
        location.href = target;
        return;
      }
      if (!st.t0) st.t0 = Date.now();
      st.started = true; setC(C);
      say('Task ' + (C.i + 1) + ' of ' + C.steps.length + ': ' + def.label + (C.preview ? ' (preview)' : '') + '...');
      await s(2500); // let the page settle
      let res;
      try { res = await def.run(Object.assign({ auto: true, preview: !!C.preview }, st.opts)); } catch (e) { res = 'Error: ' + e.message; }
      if (!getC()) { // STOP was pressed
        busy = false; refresh();
        const m = sessionStorage.getItem(SKEY);
        if (m) { sessionStorage.removeItem(SKEY); say(m); }
        return;
      }
      if ((def.nav && (getL() || getQ())) || getO()) return; // that tool now carries on across page loads
      chainAdvance(res);
    } catch (e) {
      setC(null); busy = false; refresh();
      say('Task run stopped on an error: ' + e.message);
    }
  }

  const el = (tag, css, txt) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt) e.textContent = txt; return e; };

  function openChooser() {
    if (document.getElementById('edt_chooser')) return;
    // the facility name sits in the page title at the top left; the browser tab title ("Leads | HomeAway | Storable Edge") is the fallback
    const facilityId = (facilityBase().match(/facility\/(\d+)/) || [])[1];
    const facility = ((document.querySelector('.page-title-text') || {}).textContent || '').trim() || (document.title.split('|')[1] || '').trim() || 'Facility ' + facilityId;
    const ov = el('div', 'position:fixed;left:0;top:0;right:0;bottom:0;background:rgba(0,0,0,.45);z-index:100000;display:flex;align-items:center;justify-content:center;font:15px ' + FONT + ';color:#333;');
    ov.id = 'edt_chooser';
    // the window never scrolls as a whole: the top part and the bottom bar stay put, only the task rows scroll
    const box = el('div', 'background:#fff;border-radius:6px;width:480px;max-width:92vw;max-height:92vh;display:flex;flex-direction:column;overflow:hidden;padding:20px;box-shadow:0 4px 20px rgba(0,0,0,.4);');
    const top = el('div', 'flex:none;');
    box.appendChild(top);
    top.appendChild(el('div', 'font-size:18px;font-weight:bold;color:#056ece;margin-bottom:4px;', 'Clear Edge Tasks'));
    const sub = el('div', 'color:#6b7680;margin-bottom:12px;');
    const nm = el('strong', 'color:#333;font-size:16px;', facility);
    sub.append(nm, document.createTextNode('  (facility ' + facilityId + ')'), document.createElement('br'),
      document.createTextNode('Checked tasks run top to bottom; drag the grip to reorder. STOP ends the whole run.'));
    top.appendChild(sub);

    // presets
    const pre = el('div', 'display:flex;gap:6px;margin-bottom:12px;align-items:center;');
    const sel = el('select', 'flex:1;padding:6px;font:15px ' + FONT + ';');
    const small = (t) => el('button', 'padding:6px 10px;border:1px solid #c9d1d9;background:#f1f4f7;border-radius:4px;font:14px ' + FONT + ';cursor:pointer;', t);
    const saveB = small('Save as...'), delB = small('Delete');
    pre.append(sel, saveB, delB);
    top.appendChild(pre);

    // one row per task
    const rows = [
      { key: 'emails' }, { key: 'sms' }, { key: 'letters' }, { key: 'auctions' }, { key: 'autopay' }, { key: 'esign' }, { key: 'insurance' }, { key: 'missedmoveins' }, { key: 'tasks' },
      { key: 'leads', id: 'days', pre: 'older than', unit: 'days', def: 30, w: 56 },
      { key: 'followups' },
      { key: 'moveout', id: 'range', pre: 'moved in within', choices: [['1', '30 days'], ['2', '6 months'], ['3', '12 months']], def: '1' },
      { key: 'pastdue', id: 'keepPct', pre: 'keep newest', unit: '% of tenants', def: 25, w: 56 }
    ];
    const chk = {}, inp = {}, lines = {};

    // "Reset to a date" is one setting, separate from the tasks below: it closes the leads and moves out the tenants
    // that came in on or after the date, and switches the other tasks off while it is checked
    const resetBox = el('div', 'border:1px solid #c9d1d9;background:#f6f9fc;border-radius:6px;padding:10px;margin-bottom:12px;');
    const resetTop = el('div', 'display:flex;align-items:center;gap:8px;');
    const resetChk = el('input'); resetChk.type = 'checkbox'; resetChk.style.cssText = 'width:18px;height:18px;';
    const resetLab = el('label', 'flex:1;cursor:pointer;font-weight:bold;', 'Reset to a date');
    resetLab.onclick = () => resetChk.click();
    const sinceIn = el('input', 'padding:4px;font:14px ' + FONT + ';'); sinceIn.type = 'date'; sinceIn.max = new Date().toLocaleDateString('en-CA');
    inp.since = sinceIn;
    resetTop.append(resetChk, resetLab, sinceIn);
    resetBox.append(resetTop, el('div', 'color:#6b7680;font-size:13px;margin-top:4px;', 'Closes leads and moves out tenants that came in on or after this date. It replaces Close Old Leads and Move Out Recent Tenants below; the other tasks still work.'));
    top.appendChild(resetBox);

    // Select all ticks every task that is switched on for use (a task greyed out by Reset to a date stays as it is)
    const allLine = el('div', 'display:flex;align-items:center;gap:8px;padding:4px 0 6px;border-bottom:2px solid #dde3e9;');
    const allChk = el('input'); allChk.type = 'checkbox'; allChk.style.cssText = 'width:18px;height:18px;margin-left:26px;';
    const allLab = el('label', 'flex:1;cursor:pointer;font-weight:bold;', 'Select all');
    allLab.onclick = () => allChk.click();
    allLine.append(allChk, allLab);
    top.appendChild(allLine);

    // only the task rows scroll
    const list = el('div', 'flex:1 1 auto;min-height:60px;overflow-y:auto;');
    box.appendChild(list);
    // drag a row by its grip to reorder: the row drops in front of the first row whose middle is below the pointer
    let dragging = null;
    list.ondragover = e => {
      if (!dragging) return;
      e.preventDefault();
      const next = [...list.children].find(l => l !== dragging && e.clientY < l.getBoundingClientRect().top + l.offsetHeight / 2);
      if (next) { if (next !== dragging.nextElementSibling) list.insertBefore(dragging, next); }
      else if (list.lastElementChild !== dragging) list.appendChild(dragging);
    };
    list.ondrop = e => e.preventDefault();
    rows.forEach(r => {
      const line = el('div', 'display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid #eef1f4;');
      line.dataset.key = r.key; lines[r.key] = line;
      const c = el('input'); c.type = 'checkbox'; c.style.cssText = 'width:18px;height:18px;'; chk[r.key] = c;
      const lab = el('label', 'flex:1;cursor:pointer;', stepDef(r.key).label);
      lab.onclick = () => { c.click(); };
      // only the grip starts a drag, so the checkbox and number boxes keep working normally
      const grip = el('span', 'cursor:grab;color:#9aa5b1;font-size:18px;padding:0 2px;user-select:none;', '\u2630');
      grip.title = 'Drag to reorder';
      grip.onmousedown = () => { line.draggable = true; };
      line.ondragstart = e => { dragging = line; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', r.key); line.style.opacity = '.5'; };
      line.ondragend = () => { dragging = null; line.draggable = false; line.style.opacity = ''; };
      line.append(grip, c, lab);
      if (r.id) {
        line.appendChild(el('span', 'color:#6b7680;', r.pre));
        let i;
        if (r.choices) { i = el('select', 'padding:4px;font:14px ' + FONT + ';'); r.choices.forEach(([v, t]) => { const o = el('option', '', t); o.value = v; i.appendChild(o); }); }
        else { i = el('input', 'width:' + r.w + 'px;padding:4px;font:14px ' + FONT + ';'); i.type = 'number'; i.min = 0; }
        i.value = r.def; inp[r.id] = i; line.appendChild(i);
        if (r.unit) line.appendChild(el('span', 'color:#6b7680;', r.unit));
      }
      list.appendChild(line);
    });
    // the Preview box, message and buttons stay fixed at the bottom of the window while the task list scrolls
    const foot = el('div', 'flex:none;margin-top:6px;padding-top:6px;border-top:1px solid #dde3e9;');
    const prevLine = el('div', 'display:flex;align-items:center;gap:8px;padding:6px 0 2px;');
    const prev = el('input'); prev.type = 'checkbox'; prev.style.cssText = 'width:18px;height:18px;';
    const prevLab = el('label', 'cursor:pointer;', 'Preview only: show what would happen, change nothing');
    prevLab.onclick = () => prev.click();
    prevLine.append(prev, prevLab);
    foot.appendChild(prevLine);
    const msg = el('div', 'color:#d9363e;min-height:18px;margin:4px 0;');
    foot.appendChild(msg);

    const btns = el('div', 'display:flex;gap:8px;justify-content:flex-end;');
    const cancelB = el('button', 'padding:9px 16px;border:1px solid #c9d1d9;background:#fff;border-radius:4px;font:15px ' + FONT + ';cursor:pointer;', 'Cancel');
    const go = el('button', 'padding:9px 18px;border:0;background:#056ece;color:#fff;border-radius:4px;font:bold 15px ' + FONT + ';cursor:pointer;', 'Start');
    btns.append(cancelB, go);
    foot.appendChild(btns);
    box.appendChild(foot);
    ov.appendChild(box);
    document.body.appendChild(ov);

    const read = () => ({
      on: Object.fromEntries(rows.map(r => [r.key, chk[r.key].checked])),
      vals: Object.fromEntries(Object.keys(inp).map(k => [k, inp[k].value])),
      order: [...list.children].map(l => l.dataset.key),
      reset: resetChk.checked,
      preview: prev.checked
    });
    const apply = st => {
      // saved order; tasks missing from it (older presets) go at the bottom in their default order
      const saved = st.order || [];
      saved.forEach(k => { if (lines[k]) list.appendChild(lines[k]); });
      rows.forEach(r => { if (!saved.includes(r.key)) list.appendChild(lines[r.key]); });
      rows.forEach(r => { chk[r.key].checked = !!(st.on || {})[r.key]; });
      Object.keys(inp).forEach(k => { if (st.vals && st.vals[k] !== undefined) inp[k].value = st.vals[k]; });
      prev.checked = !!st.preview;
      resetChk.checked = !!st.reset;
      syncReset();
    };
    // the two tasks a reset replaces
    const RESET_ROWS = { leads: 'leadsSince', moveout: 'moveoutSince' };
    const relabel = () => {
      const n = rows.filter(r => chk[r.key].checked && !(resetChk.checked && RESET_ROWS[r.key])).length + (resetChk.checked ? 2 : 0);
      go.textContent = (prev.checked ? 'Preview ' : 'Start ') + n + ' task' + (n === 1 ? '' : 's');
      // keep the Select all box in step: ticked when every usable task is ticked, half-ticked when only some are
      const usable = rows.filter(r => !chk[r.key].disabled), ticked = usable.filter(r => chk[r.key].checked).length;
      allChk.checked = usable.length > 0 && ticked === usable.length;
      allChk.indeterminate = ticked > 0 && ticked < usable.length;
    };
    allChk.onchange = () => {
      rows.forEach(r => { if (!chk[r.key].disabled) chk[r.key].checked = allChk.checked; });
      relabel();
    };
    // a reset covers Close Old Leads and Move Out Recent Tenants, so those two rows grey out; the others stay usable
    const syncReset = () => {
      const on = resetChk.checked;
      Object.keys(RESET_ROWS).forEach(k => {
        lines[k].style.opacity = on ? '.4' : '';
        lines[k].style.pointerEvents = on ? 'none' : '';
        chk[k].disabled = on;
        Object.values(inp).forEach(i => { if (lines[k].contains(i)) i.disabled = on; });
      });
      relabel();
    };
    resetChk.addEventListener('change', syncReset);
    const fillPresets = pick => {
      const p = loadJ(PRESET_KEY, {});
      sel.innerHTML = '';
      sel.appendChild(el('option', '', 'Presets...')).value = '';
      Object.keys(p).sort().forEach(n => { const o = el('option', '', n); o.value = n; sel.appendChild(o); });
      sel.value = pick || '';
    };
    Object.values(chk).concat(prev).forEach(c => c.addEventListener('change', relabel));
    sel.onchange = () => { const p = loadJ(PRESET_KEY, {})[sel.value]; if (p) apply(p); };
    saveB.onclick = () => {
      const name = (prompt('Name this preset:', sel.value || '') || '').trim();
      if (!name) return;
      const p = loadJ(PRESET_KEY, {}); p[name] = read(); saveJ(PRESET_KEY, p); fillPresets(name);
    };
    delB.onclick = () => {
      if (!sel.value || !confirm('Delete preset "' + sel.value + '"?')) return;
      const p = loadJ(PRESET_KEY, {}); delete p[sel.value]; saveJ(PRESET_KEY, p); fillPresets('');
    };
    cancelB.onclick = () => ov.remove();
    ov.onclick = e => { if (e.target === ov) ov.remove(); };
    go.onclick = () => {
      const st = read();
      const days = parseInt(st.vals.days, 10), keepPct = parseFloat(st.vals.keepPct);
      if (st.reset && !st.vals.since) { msg.textContent = 'Pick the date to reset to.'; return; }
      // a reset takes the places of the Close Old Leads and Move Out Recent Tenants rows, so it follows the on-screen order too
      const picked = st.order.map(k => st.reset && RESET_ROWS[k] ? RESET_ROWS[k] : st.on[k] ? k : null).filter(Boolean).map(stepDef);
      if (!picked.length) { msg.textContent = 'Check at least one task.'; return; }
      if (st.on.leads && !st.reset && !(days >= 1)) { msg.textContent = 'Enter the lead age in days (1 or more).'; return; }
      if (st.on.pastdue && !(keepPct >= 0 && keepPct <= 100)) { msg.textContent = 'Keep % must be between 0 and 100.'; return; }
      if (!document.body.innerText.includes('Demo Data')) { msg.textContent = 'This only runs in a Demo Data facility.'; return; }
      // auction sales, move-outs and past-due payments create NEW delinquency tasks (such as "remove overlock"), so when one of them
      // runs after Delinquency Tasks, Delinquency Tasks runs once more at the very end
      const makers = ['auctions', 'moveout', 'moveoutSince', 'pastdue'];
      const lastMaker = Math.max(...picked.map((d, i) => makers.includes(d.key) ? i : -1));
      // (move-outs also send a Move-Out email that can fail, so Email Notifications gets the same extra pass)
      ['letters', 'emails'].forEach(k => {
        const at = picked.findIndex(d => d.key === k);
        if (!st.preview && at >= 0 && lastMaker > at) picked.push(stepDef(k));
      });
      const optsFor = { leads: { days },moveout: { range: st.vals.range }, pastdue: { keepPct }, leadsSince: { since: st.vals.since }, moveoutSince: { since: st.vals.since } };
      saveJ(LAST_KEY, st);
      setC({ base: facilityBase(), steps: picked.map(d => ({ key: d.key, opts: optsFor[d.key] || {} })), i: 0, results: [], preview: st.preview, t: Date.now() });
      ov.remove();
      runChain();
    };

    fillPresets('');
    apply(loadJ(LAST_KEY, { on: {}, vals: {} }));
  }

  // ---------- FMS Report Puller (a teammate's bookmarklet: Edge reports on Edge, SiteLink reports on MyHub) ----------
  async function fmsReportPuller() {
    if (/storedge/i.test(location.hostname)) {
    (() => {
      const say = (t, bg) => {
        const b = document.createElement('div');
        b.style.cssText = 'position:fixed;top:12px;right:12px;z-index:100000;padding:12px 16px;color:#fff;font:14px sans-serif;border-radius:6px;box-shadow:0 2px 8px rgba(0,0,0,.3);background:' + bg;
        b.textContent = t;
        document.body.appendChild(b);
        setTimeout(() => b.remove(), 10000);
      };

      const uuid = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
      let company = location.pathname.match(uuid) || (new URLSearchParams(location.search).get('company_id') || '').match(uuid);
      if (!company) {
        const link = [...document.querySelectorAll('a[href*="enterprise.storedge.com/company/"]')][0];
        company = link && link.href.match(uuid);
      }
      if (!company) return say('Edge report pull failed: open any Edge page for the client first.', '#c62828');
      company = company[0];

      const pad = n => String(n).padStart(2, '0');
      const d = x => x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate());
      const base = 'https://www.storedgefms.com/company/' + company + '/logi_reports/';
      // Aging and Management Summary are snapshots (one date); Lead Activity covers a range (from / to)
      const reports = (snap, from, to) => [
        ['Aging', base + 'logi_company_aging/' + d(snap)],
        ['Management Summary', base + 'logi_company_management_summary_v2/' + d(snap)],
        ['Lead Activity', base + 'logi_company_lead_activity/' + d(from) + '/' + d(to)],
      ];

      document.getElementById('erp-overlay')?.remove();
      const overlay = document.createElement('div');
      overlay.id = 'erp-overlay';
      overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#eef2f5;overflow:auto;font:14px sans-serif';
      const bar = document.createElement('div');
      bar.style.cssText = 'position:sticky;top:0;z-index:1;display:flex;flex-wrap:wrap;align-items:center;gap:10px 22px;padding:10px 20px;background:#0b6fa4;color:#fff';
      const dateCss = 'font:15px sans-serif;padding:5px 7px;color:#000;background:#fff;border:1px solid #888;border-radius:4px';
      const group = (html) => '<span style="display:flex;align-items:center;gap:8px;padding:6px 10px;background:rgba(255,255,255,.15);border-radius:5px">' + html + '</span>';
      bar.innerHTML = '<b style="font-size:16px;width:100%"></b>'
        + group('<label style="display:flex;align-items:center;gap:5px;cursor:pointer"><input type="checkbox" class="erp-aging" checked>Aging</label>'
          + '<label style="display:flex;align-items:center;gap:5px;cursor:pointer"><input type="checkbox" class="erp-mgmt" checked>Management Summary</label>'
          + '<span>as of</span><input type="date" class="erp-snap" style="' + dateCss + '">')
        + group('<label style="display:flex;align-items:center;gap:5px;cursor:pointer"><input type="checkbox" class="erp-lead" checked>Lead Activity</label>'
          + '<span>from</span><input type="date" class="erp-from" style="' + dateCss + '"><span>to</span><input type="date" class="erp-to" style="' + dateCss + '">')
        + '<button class="erp-go" style="font:bold 15px sans-serif;padding:6px 18px;color:#000;background:#fff;border:1px solid #888;border-radius:4px;cursor:pointer">Pull</button>'
        + '<button class="erp-dl" style="font:bold 15px sans-serif;padding:6px 18px;color:#fff;background:#2e7d32;border:1px solid #1b5e20;border-radius:4px;cursor:pointer" title="Saves the PDF beside Export Company Table for every ticked report">Download PDFs</button>'
        + '<span class="erp-hint" style="font-size:13px;opacity:.95"></span>';
      const q = s => bar.querySelector(s);
      const title = q('b'), go = q('.erp-go'), dl = q('.erp-dl'), hint = q('.erp-hint');
      const ticks = [q('.erp-aging'), q('.erp-mgmt'), q('.erp-lead')];
      const snapIn = q('.erp-snap'), fromIn = q('.erp-from'), toIn = q('.erp-to');
      const close = document.createElement('button');
      close.textContent = 'Close';
      close.style.cssText = 'margin-left:auto;padding:6px 14px;border:0;border-radius:4px;background:#fff;color:#0b6fa4;font-weight:bold;cursor:pointer';
      bar.appendChild(close);
      overlay.appendChild(bar);

      // one tab per report: all ticked reports load at once, and a click on a tab shows that one
      const tabBar = document.createElement('div');
      tabBar.style.cssText = 'display:none;gap:6px;padding:10px 20px 0;background:#eef2f5;position:sticky;top:var(--erp-bar,56px);z-index:1';
      overlay.appendChild(tabBar);
      const frames = [], cards = [], tabs = [], marks = [];
      let active = 0;
      const showTab = i => {
        active = i;
        cards.forEach((c, k) => { c.style.display = k === i && ticks[k].checked ? '' : 'none'; });
        tabs.forEach((tb, k) => {
          tb.style.background = k === i ? '#fff' : '#d5dde3';
          tb.style.color = k === i ? '#0b6fa4' : '#333';
          tb.style.fontWeight = k === i ? 'bold' : 'normal';
        });
      };
      reports(new Date(), new Date(), new Date()).forEach(([name], i) => {
        const tb = document.createElement('button');
        tb.style.cssText = 'font:14px sans-serif;padding:8px 16px;border:1px solid #b8c4cc;border-bottom:0;border-radius:6px 6px 0 0;cursor:pointer;display:none';
        const mark = document.createElement('span');
        mark.style.cssText = 'margin-left:8px;font-size:12px;opacity:.8';
        tb.appendChild(document.createTextNode(name)); tb.appendChild(mark);
        tb.onclick = () => showTab(i);
        tabBar.appendChild(tb);
        const card = document.createElement('div');
        card.style.cssText = 'margin:0 20px 16px;background:#fff;border-radius:0 6px 6px 6px;box-shadow:0 1px 4px rgba(0,0,0,.15);display:none';
        const frame = document.createElement('iframe');
        frame.style.cssText = 'display:block;width:100%;height:80vh;border:0';
        card.appendChild(frame);
        overlay.appendChild(card);
        frames.push(frame); cards.push(card); tabs.push(tb); marks.push(mark);
      });
      const parse = v => { const [y, m, dd] = (v || '').split('-').map(Number); return y ? new Date(y, m - 1, dd) : null; };
      let gen = 0;
      const loaded = [null, null, null]; // address each report was last loaded with
      const ready = [false, false, false]; // true once that report has finished loading
      const pull = () => {
        const chosen = [0, 1, 2].filter(i => ticks[i].checked);
        if (!chosen.length) { title.textContent = 'Tick at least one report, then click Pull:'; return; }
        const snap = parse(snapIn.value), from = parse(fromIn.value), to = parse(toIn.value);
        if ((ticks[0].checked || ticks[1].checked) && !snap) { title.textContent = 'Pick the "as of" date for Aging / Management Summary:'; return; }
        if (ticks[2].checked && (!from || !to)) { title.textContent = 'Pick both the from and to dates for Lead Activity:'; return; }
        if (ticks[2].checked && from > to) { title.textContent = 'Lead Activity: the from date is after the to date.'; return; }
        const run = ++gen;
        const list = reports(snap, from, to);
        title.textContent = 'Pulling ' + chosen.map(i => list[i][0] + (i < 2 ? ' as of ' + d(snap) : ' ' + d(from) + ' to ' + d(to))).join('; ') + ' (All Facilities)';
        frames.forEach(f => { f.onload = null; });
        tabBar.style.display = 'flex';
        tabs.forEach((tb, i) => { tb.style.display = ticks[i].checked ? '' : 'none'; if (!ticks[i].checked) { frames[i].removeAttribute('src'); loaded[i] = null; ready[i] = false; marks[i].textContent = ''; } });
        // only reload the reports whose dates changed (or that are not showing yet)
        const todo = chosen.filter(i => loaded[i] !== list[i][1]);
        if (!todo.length) { title.textContent = 'Nothing to reload: the dates have not changed since the last pull.'; if (!ticks[active].checked) showTab(chosen[0]); return; }
        if (todo.length < chosen.length) title.textContent = 'Reloading ' + todo.map(i => list[i][0]).join(', ') + ' (the other dates have not changed)';
        // a fresh frame for each changed report, all started at once so they load side by side
        todo.forEach(i => {
          const old = frames[i], nf = document.createElement('iframe');
          nf.style.cssText = old.style.cssText;
          old.replaceWith(nf);
          frames[i] = nf;
          loaded[i] = list[i][1];
          marks[i].textContent = 'loading...';
          ready[i] = false;
          nf.onload = () => { marks[i].textContent = '\u2713'; nf.onload = null; ready[i] = true; updateDl(); };
          nf.src = list[i][1];
        });
        showTab(todo[0]); // jump to the first report that is loading
        updateDl();
      };
      // starting values: the snapshot reports use yesterday (no same-day reporting); Lead Activity runs from the 1st of this month to today
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      snapIn.value = d(yesterday); snapIn.max = d(yesterday);
      fromIn.value = d(new Date(now.getFullYear(), now.getMonth(), 1)); toIn.value = d(today);
      fromIn.max = toIn.max = d(today);
      title.textContent = 'Choose the reports and dates, then click Pull:';
      // "Download PDFs": ask each loaded report to click its own PDF button (the one beside Export Company Table)
      let saving = false;
      // Download PDFs stays grey until every ticked report on screen is the one chosen (dates and ticks) and has finished loading
      const updateDl = () => {
        const chosen = [0, 1, 2].filter(i => ticks[i].checked);
        const snap = parse(snapIn.value), from = parse(fromIn.value), to = parse(toIn.value);
        let why = '';
        if (saving) why = 'Please wait: the small windows close by themselves when the PDFs are saved.';
        else if (!chosen.length) why = 'Tick a report first.';
        else if (((ticks[0].checked || ticks[1].checked) && !snap) || (ticks[2].checked && (!from || !to))) why = 'Pick the dates first.';
        else {
          const urls = reports(snap || new Date(), from || new Date(), to || new Date()).map(r => r[1]);
          if (chosen.some(i => loaded[i] !== urls[i])) why = 'Click Pull first: the reports on screen are not the ones chosen.';
          else if (chosen.some(i => !ready[i])) why = 'Waiting for all the reports to finish loading...';
        }
        dl.disabled = !!why;
        dl.style.opacity = why ? '.45' : '';
        dl.style.cursor = why ? 'not-allowed' : 'pointer';
        dl.textContent = saving ? 'Downloading...' : 'Download PDFs';
        hint.textContent = why;
      };
      [snapIn, fromIn, toIn, ...ticks].forEach(el => { el.addEventListener('input', updateDl); el.addEventListener('change', updateDl); });
      updateDl();
      const waiters = new Map(); // saving window -> function that takes its answer
      dl.onclick = () => {
        if (saving) return;
        const got = [0, 1, 2].filter(i => ticks[i].checked && loaded[i]);
        if (!got.length) { title.textContent = 'Pull a report first, then click Download PDFs.'; return; }
        // The report only saves its PDF from a page of its own (not from inside this window), so every ticked report gets a small
        // window, all opened right here by the click and all saving at the same time. Each closes itself when its PDF is saved.
        const wins = new Map();
        got.forEach((i, k) => {
          const w = window.open('about:blank', '_blank', 'width=440,height=240,left=' + (80 + k * 50) + ',top=' + (80 + k * 50));
          if (!w) return;
          try { w.document.title = 'Saving PDF'; w.document.body.style.cssText = 'font:16px sans-serif;padding:24px'; w.document.body.textContent = 'Saving your PDF. This window closes by itself.'; } catch (e) {}
          wins.set(i, w);
        });
        if (!wins.size) { title.textContent = 'The browser blocked the small saving windows. Allow pop-ups for this site, then click Download PDFs again.'; return; }
        saving = true; updateDl();
        title.textContent = 'Saving ' + got.length + ' PDF' + (got.length > 1 ? 's' : '') + ' at the same time... (if the browser asks to allow multiple downloads, click Allow)';
        const saveOne = async (win, i, wait, retry, delay) => {
          if (delay) await new Promise(r => setTimeout(r, delay));
          if (win.closed) { marks[i].textContent = 'saving window was closed'; return null; }
          marks[i].textContent = retry ? 'saving PDF (second try)...' : 'saving PDF...';
          let tm, poll;
          const res = await new Promise(resolve => {
            waiters.set(win, resolve);
            tm = setTimeout(() => resolve(null), wait);
            poll = setInterval(() => { if (win.closed) resolve(null); }, 500);
            win.location.href = frames[i].src + '#storm-pdf';
          });
          clearTimeout(tm); clearInterval(poll); waiters.delete(win);
          marks[i].textContent = res && res.saved ? '\u2713 PDF saved' : res && res.ok ? 'PDF could not be saved (' + (res.why || 'unknown') + ')' : res ? (res.error ? 'report error: ' + (res.why || 'unknown') : 'PDF button not found') : 'no answer from the saving window';
          return res;
        };
        (async () => {
          const first = [...wins.values()][0];
          const rest = got.filter(i => !wins.has(i)); // reports whose window the browser blocked: they take turns in the first window
          const failed = [];
          // everything at once; a window whose PDF saved closes right away, one that did not stays open for a second try
          await Promise.all([...wins].map(async ([i, w], k) => {
            const res = await saveOne(w, i, 60000, false, k * 1500); // a short stagger: three requests in the same instant can trip the report server
            if (res && res.saved) { if (w !== first || !rest.length) { try { w.close(); } catch (e) {} } } else failed.push([i, w]);
          }));
          // a second try, one at a time, for anything that did not save
          for (const [i, w] of failed) { const res = await saveOne(w, i, 90000, true); if (!(res && res.saved)) title.textContent = 'Some PDFs did not save. See the report tabs.'; if (w !== first) { try { w.close(); } catch (e) {} } }
          for (const i of rest) await saveOne(first, i, 90000, false);
          try { first.close(); } catch (e) {}
          saving = false; updateDl();
          if (!/did not save/.test(title.textContent)) title.textContent = 'Finished. The PDFs are in your Downloads folder.';
        })();
      };
      const onPdf = ev => {
        if (!ev.data || ev.data.storm !== 'pdf-done') return;
        const done = waiters.get(ev.source);
        if (done) done(ev.data);
      };
      window.addEventListener('message', onPdf);
      go.onclick = pull;
      close.onclick = () => { window.removeEventListener('message', onPdf); overlay.remove(); };
      document.body.appendChild(overlay);
      overlay.style.setProperty('--erp-bar', bar.offsetHeight + 'px');
    })();
    } else {
    (async () => {
      const P = 'ctl00$ContentPlaceHolder1$';
      const REPORTS = ['chkR_Grp_TenUnpaidCharges', 'chkR_Mgmt_ManagementSummary', 'chkR_Grp_MgmtInqTracking', 'chkR_Mgmt_History'];
      const NAMES = ['Unpaid Charges', 'Management Summary', 'Inquiry Tracking', 'Management History'];
      const DAILY = 0, MONTHLY = 2, RANGE = 6;
      const pad = n => String(n).padStart(2, '0');
      const iso = x => x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate());
      const monthEnd = x => new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate() === x.getDate();
      const fmt = x => (x.getMonth() + 1) + '/' + x.getDate() + '/' + x.getFullYear();
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const toast = (t, bg) => {
        const b = document.createElement('div');
        b.style.cssText = 'position:fixed;top:12px;right:12px;z-index:100000;padding:12px 16px;color:#fff;font:14px sans-serif;border-radius:6px;box-shadow:0 2px 8px rgba(0,0,0,.3);background:' + (bg || '#0b6fa4');
        b.textContent = t;
        document.body.appendChild(b);
        setTimeout(() => b.remove(), 8000);
      };

      if (/myhub/i.test(location.hostname)) {
        // the reports live on another site: leave a note that site reads (a cookie shared by every smdservers.net site), then go there in this tab
        document.cookie = 'storm_sl=1; domain=smdservers.net; path=/; max-age=120';
        toast('Opening Web Reports in this tab. The puller starts by itself.');
        location.href = location.origin + '/WebReport/Reports';
        return;
      }
      if (!/StdSelectSite|StdReports/i.test(location.pathname)) return toast('Report pull failed: log in to myHub first, then click this again.', '#c62828');

      document.getElementById('srp-overlay')?.remove();
      const overlay = document.createElement('div');
      overlay.id = 'srp-overlay';
      overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#eef2f5;overflow:auto;font:14px sans-serif';
      const bar = document.createElement('div');
      bar.style.cssText = 'position:sticky;top:0;z-index:1;display:flex;flex-wrap:wrap;align-items:center;gap:10px 22px;padding:10px 20px;background:#0b6fa4;color:#fff';
      const dateCss = 'font:15px sans-serif;padding:5px 7px;color:#000;background:#fff;border:1px solid #888;border-radius:4px';
      const group = html => '<span style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:6px 10px;background:rgba(255,255,255,.15);border-radius:5px">' + html + '</span>';
      const tickHtml = i => '<label style="display:flex;align-items:center;gap:5px;cursor:pointer"><input type="checkbox" class="srp-t" checked>' + NAMES[i] + '</label>';
      bar.innerHTML = '<b style="font-size:16px;width:100%"></b>'
        + group(tickHtml(0) + tickHtml(1) + '<span>as of</span><input type="date" class="srp-snap" style="' + dateCss + '">')
        + group(tickHtml(2) + tickHtml(3) + '<span>from</span><input type="date" class="srp-from" style="' + dateCss + '"><span>to</span><input type="date" class="srp-to" style="' + dateCss + '">')
        + '<button class="srp-go" style="font:bold 15px sans-serif;padding:6px 18px;color:#000;background:#fff;border:1px solid #888;border-radius:4px;cursor:pointer">Pull</button>'
        + '<button class="srp-dl" style="font:bold 15px sans-serif;padding:6px 18px;color:#fff;background:#2e7d32;border:1px solid #1b5e20;border-radius:4px;cursor:pointer" title="Saves a PDF for every ticked report">Download PDFs</button>'
        + '<span class="srp-hint" style="font-size:13px;opacity:.95"></span>';
      const q = s => bar.querySelector(s);
      const title = q('b'), go = q('.srp-go'), dl = q('.srp-dl'), hint = q('.srp-hint');
      const ticks = [...bar.querySelectorAll('.srp-t')];
      const snapIn = q('.srp-snap'), fromIn = q('.srp-from'), toIn = q('.srp-to');
      const close = document.createElement('button');
      close.textContent = 'Close';
      close.style.cssText = 'margin-left:auto;padding:6px 14px;border:0;border-radius:4px;background:#fff;color:#0b6fa4;font-weight:bold;cursor:pointer';
      bar.appendChild(close);
      overlay.appendChild(bar);

      // one tab per report, each showing its PDF
      const tabBar = document.createElement('div');
      tabBar.style.cssText = 'display:none;gap:6px;padding:10px 20px 0;background:#eef2f5;position:sticky;top:var(--srp-bar,56px);z-index:1';
      overlay.appendChild(tabBar);
      const frames = [], cards = [], tabs = [], marks = [];
      let active = 0;
      const showTab = i => {
        active = i;
        cards.forEach((c, k) => { c.style.display = k === i && ticks[k].checked ? '' : 'none'; });
        tabs.forEach((tb, k) => {
          tb.style.background = k === i ? '#fff' : '#d5dde3';
          tb.style.color = k === i ? '#0b6fa4' : '#333';
          tb.style.fontWeight = k === i ? 'bold' : 'normal';
        });
      };
      NAMES.forEach((name, i) => {
        const tb = document.createElement('button');
        tb.style.cssText = 'font:14px sans-serif;padding:8px 16px;border:1px solid #b8c4cc;border-bottom:0;border-radius:6px 6px 0 0;cursor:pointer;display:none';
        const mark = document.createElement('span');
        mark.style.cssText = 'margin-left:8px;font-size:12px;opacity:.8';
        tb.appendChild(document.createTextNode(name)); tb.appendChild(mark);
        tb.onclick = () => showTab(i);
        tabBar.appendChild(tb);
        const card = document.createElement('div');
        card.style.cssText = 'margin:0 20px 16px;background:#fff;border-radius:0 6px 6px 6px;box-shadow:0 1px 4px rgba(0,0,0,.15);display:none';
        const frame = document.createElement('iframe');
        frame.style.cssText = 'display:block;width:100%;height:80vh;border:0';
        card.appendChild(frame);
        overlay.appendChild(card);
        frames.push(frame); cards.push(card); tabs.push(tb); marks.push(mark);
      });

      const parse = v => { const [y, m, dd] = (v || '').split('-').map(Number); return y ? new Date(y, m - 1, dd) : null; };
      // what each report should be showing: Unpaid Charges and Management Summary use one "as of" date, the other two use from / to
      const want = i => {
        if (i < 2) { const s = parse(snapIn.value); return s ? iso(s) : null; }
        const f = parse(fromIn.value), t = parse(toIn.value);
        return f && t ? iso(f) + '|' + iso(t) : null;
      };
      const loaded = [null, null, null, null]; // the dates each report was last pulled with
      const ready = [false, false, false, false]; // true once that report's PDF is here
      const files = [null, null, null, null]; // { url, name } for each pulled PDF
      let busy = false, saving = false;

      // Download PDFs stays grey until every ticked report on screen is the one chosen (dates and ticks) and its PDF is here
      const updateDl = () => {
        const chosen = [0, 1, 2, 3].filter(i => ticks[i].checked);
        let why = '';
        if (busy) why = 'Please wait: SiteLink makes the reports one at a time.';
        else if (saving) why = 'Please wait: the PDFs are being saved.';
        else if (!chosen.length) why = 'Tick a report first.';
        else if (chosen.some(i => !want(i))) why = 'Pick the dates first.';
        else if (chosen.some(i => loaded[i] !== want(i))) why = 'Click Pull first: the reports on screen are not the ones chosen.';
        else if (chosen.some(i => !ready[i])) why = 'Waiting for all the reports to finish...';
        dl.disabled = !!why;
        dl.style.opacity = why ? '.45' : '';
        dl.style.cursor = why ? 'not-allowed' : 'pointer';
        dl.textContent = saving ? 'Downloading...' : 'Download PDFs';
        go.disabled = busy || saving;
        go.style.opacity = busy || saving ? '.45' : '';
        go.textContent = busy ? 'Pulling...' : 'Pull';
        hint.textContent = why;
      };
      [snapIn, fromIn, toIn, ...ticks].forEach(el => { el.addEventListener('input', updateDl); el.addEventListener('change', updateDl); });

      const base = location.href.replace(/[^/]*$/, '');
      const parseDoc = async r => new DOMParser().parseFromString(await r.text(), 'text/html');
      const send = (url, doc, target, edit) => {
        const fd = new FormData(doc.forms[0]);
        fd.set('__EVENTTARGET', P + target);
        fd.set('__EVENTARGUMENT', '');
        if (edit) edit(fd, doc);
        return fetch(url, { method: 'POST', body: new URLSearchParams(fd), credentials: 'include' });
      };

      const pull = async () => {
        if (busy || saving) return;
        const chosen = [0, 1, 2, 3].filter(i => ticks[i].checked);
        if (!chosen.length) { title.textContent = 'Tick at least one report, then click Pull:'; return; }
        const snap = parse(snapIn.value), from = parse(fromIn.value), to = parse(toIn.value);
        if ((ticks[0].checked || ticks[1].checked) && !snap) { title.textContent = 'Pick the "as of" date for Unpaid Charges / Management Summary:'; return; }
        if ((ticks[2].checked || ticks[3].checked) && (!from || !to)) { title.textContent = 'Pick both the from and to dates for Inquiry Tracking / Management History:'; return; }
        if ((ticks[2].checked || ticks[3].checked) && from > to) { title.textContent = 'Inquiry Tracking / Management History: the from date is after the to date.'; return; }
        tabBar.style.display = 'flex';
        tabs.forEach((tb, i) => {
          tb.style.display = ticks[i].checked ? '' : 'none';
          if (!ticks[i].checked && loaded[i]) { frames[i].removeAttribute('src'); loaded[i] = null; ready[i] = false; files[i] = null; marks[i].textContent = ''; }
        });
        // only pull the reports whose dates changed (or that are not here yet)
        const todo = chosen.filter(i => loaded[i] !== want(i) || !ready[i]);
        if (!todo.length) { title.textContent = 'Nothing to reload: the dates have not changed since the last pull.'; if (!ticks[active].checked) showTab(chosen[0]); updateDl(); return; }

        // one day = Daily, a whole calendar month = Monthly, anything else = Start & End Dates
        const period = (a, b) => {
          const single = iso(a) === iso(b);
          const whole = !single && a.getDate() === 1 && monthEnd(b) && a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();
          return {
            whole, range: !single && !whole,
            startStr: whole ? (a.getMonth() + 1) + '/' + a.getFullYear() : fmt(a),
            endStr: fmt(b),
            when: single ? fmt(a) : whole ? a.toLocaleString('en-US', { month: 'long', year: 'numeric' }) : fmt(a) + ' to ' + fmt(b),
            stamp: single ? iso(a) : whole ? iso(a).slice(0, 7) : iso(a) + '_to_' + iso(b)
          };
        };

        busy = true;
        todo.forEach(i => { ready[i] = false; loaded[i] = null; marks[i].textContent = 'waiting...'; });
        showTab(todo[0]);
        updateDl();
        try {
          let doc = document;
          if (/StdSelectSite/i.test(location.pathname)) {
            title.textContent = 'Selecting all sites...';
            const r = await send(location.href, doc, 'btnSubmit', fd => doc.querySelectorAll('input[name$="$chkSite"]').forEach(c => fd.set(c.name, 'on')));
            doc = await parseDoc(r);
            if (!doc.getElementById('ctl00_ContentPlaceHolder1_btnExport')) throw new Error('Could not reach the report page.');
          }
          const rep = base + 'StdReports.aspx';
          const sendR = (d0, target, edit, list) => send(rep, d0, target, (fd, d) => {
            for (const k of [...fd.keys()]) if (k.startsWith(P + 'chkR_')) fd.delete(k);
            (list || REPORTS).forEach(x => fd.set(P + x, 'on'));
            fd.set(P + 'rblExport', '.pdf');
            if (edit) edit(fd, d);
          });
          // each group sets its own dates once, then its reports run one after another (SiteLink does one request at a time per login)
          let bad = 0, n = 0;
          for (const grp of [[0, 1], [2, 3]]) {
            const mem = todo.filter(i => grp.includes(i));
            if (!mem.length) continue;
            const p = grp[0] < 2 ? period(snap, snap) : period(from, to);
            let gdoc = doc;
            try {
              title.textContent = 'Setting dates to ' + p.when + '...';
              gdoc = await parseDoc(await sendR(gdoc, 'ddlPEPeriod',
                (fd, d) => fd.set(P + 'ddlPEPeriod', d.getElementById('ctl00_ContentPlaceHolder1_ddlPEPeriod').options[p.range ? RANGE : p.whole ? MONTHLY : DAILY].value)));
              gdoc = await parseDoc(await sendR(gdoc, 'txtPEStart', fd => fd.set(P + 'txtPEStart', p.startStr)));
              if (p.range) gdoc = await parseDoc(await sendR(gdoc, 'txtPEEnd', fd => fd.set(P + 'txtPEEnd', p.endStr)));
              if (gdoc.getElementById('ctl00_ContentPlaceHolder1_txtPEStart').value !== p.startStr) throw new Error('Period did not take.');
              if (p.range && gdoc.getElementById('ctl00_ContentPlaceHolder1_txtPEEnd').value !== p.endStr) throw new Error('End date did not take.');
            } catch (e) { mem.forEach(i => { bad++; marks[i].textContent = 'failed: ' + e.message; }); continue; }
            for (const i of mem) {
              n++;
              title.textContent = 'Pulling ' + NAMES[i] + ' (' + n + ' of ' + todo.length + ') for ' + p.when + ' (All Facilities). Large portfolios can take a few minutes...';
              marks[i].textContent = 'loading...';
              try {
                const r = await sendR(gdoc, 'btnExport', null, [REPORTS[i]]);
                const type = r.headers.get('content-type') || '';
                if (!/zip|pdf|octet/.test(type)) throw new Error('no file came back');
                const blob = await r.blob();
                const cd = r.headers.get('content-disposition') || '';
                const corp = (cd.match(/Reports\\([^\\]+)\\/i) || [])[1] || 'SiteLink';
                const isZip = /zip/.test(type);
                if (files[i]) URL.revokeObjectURL(files[i].url);
                files[i] = { url: URL.createObjectURL(new Blob([blob], { type: isZip ? 'application/zip' : 'application/pdf' })), name: corp + '_' + NAMES[i].replace(/ /g, '') + '_' + p.stamp + (isZip ? '.zip' : '.pdf') };
                const nf = document.createElement('iframe');
                nf.style.cssText = frames[i].style.cssText;
                frames[i].replaceWith(nf);
                frames[i] = nf;
                if (isZip) nf.srcdoc = '<p style="font:16px sans-serif;padding:24px">SiteLink sent a zip file for this report, so there is no preview. Download PDFs will still save it.</p>';
                else nf.src = files[i].url;
                loaded[i] = want(i); ready[i] = true;
                marks[i].textContent = '\u2713';
              } catch (e) { bad++; marks[i].textContent = 'failed: ' + e.message; }
              updateDl();
            }
          }
          title.textContent = bad ? 'Pulled ' + (todo.length - bad) + ' of ' + todo.length + '. See the tabs marked failed, then click Pull again.' : 'Pulled ' + todo.length + ' report' + (todo.length > 1 ? 's' : '') + ' (All Facilities). Click Download PDFs to save them.';
        } catch (e) {
          todo.forEach(i => { if (!ready[i]) marks[i].textContent = 'failed'; });
          title.textContent = 'Report pull failed: ' + e.message;
        }
        busy = false;
        updateDl();
      };

      // saves the PDFs already pulled (no second request to SiteLink)
      dl.onclick = async () => {
        if (busy || saving) return;
        const got = [0, 1, 2, 3].filter(i => ticks[i].checked && ready[i] && files[i]);
        if (!got.length) { title.textContent = 'Pull a report first, then click Download PDFs.'; return; }
        saving = true; updateDl();
        title.textContent = 'Saving ' + got.length + ' PDF' + (got.length > 1 ? 's' : '') + '... (if the browser asks to allow multiple downloads, click Allow)';
        for (const i of got) {
          const a = document.createElement('a');
          a.href = files[i].url;
          a.download = files[i].name;
          document.body.appendChild(a);
          a.click();
          a.remove();
          marks[i].textContent = '\u2713 PDF saved';
          await sleep(700);
        }
        saving = false;
        title.textContent = 'Finished. The PDFs are in your Downloads folder.';
        updateDl();
      };

      // starting values
      const now = new Date();
      // SiteLink has same-day reporting: the "as of" date is today, and the range runs from the 1st of this month to today
      snapIn.value = iso(now); snapIn.max = iso(now);
      fromIn.value = iso(new Date(now.getFullYear(), now.getMonth(), 1)); toIn.value = iso(now);
      fromIn.max = toIn.max = iso(now);
      title.textContent = 'S.T.O.R.M. v3.50 SiteLink. Choose the reports and dates, then click Pull:';
      go.onclick = pull;
      close.onclick = () => { files.forEach(f => f && URL.revokeObjectURL(f.url)); overlay.remove(); };
      document.body.appendChild(overlay);
      overlay.style.setProperty('--srp-bar', bar.offsetHeight + 'px');
      updateDl();
    })();
    }
    return 'FMS Report Puller is running.';
  }

  // ---------- Active API Partners (Edge Enterprise > Settings > Corporate > API) ----------
  // Lists every API partner switched On at the corporate level, ignoring names that contain "Storable" or "StorEDGE".
  // From a Location (facility) page the button opens the Corporate page in a small window, which reads the list and sends it back here.
  const API_PAGE = /\/settings\/corporate\/api\/?$/;
  const API_FLAG = 'storm_apw_autorun';
  // names with Storable / StorEDGE in them, plus Storable's own partners that do not carry the name
  const API_EXCLUDE = /storable|storedge|^FMS$|^sE Support|^Shipping Consumer Manager$|^Walkthrough App$/i;
  let apiWaiter = null, apiReady = false;

  // reads the partner table on the Corporate API page, page after page
  async function apiScan(setStatus) {
    const readRows = () => [...document.querySelectorAll('tbody tr')].map(tr => {
      const link = tr.querySelector('td a[href*="/corporate/api/"]');
      if (!link) return null;
      const btns = [...tr.querySelectorAll('.OnOffButton button')];
      const activeBtn = btns.find(b => b.classList.contains('active'));
      return { name: link.textContent.trim(), state: btns.length ? (activeBtn ? activeBtn.textContent.trim() : '?') : 'N/A' };
    }).filter(Boolean);
    const currentPage = () => { const li = document.querySelector('ul.pagination li.active'); return li ? parseInt(li.textContent, 10) : 1; };
    const nextLink = () => { const li = document.querySelector('ul.pagination li[aria-label="Next"]'); return !li || li.classList.contains('disabled') ? null : li.querySelector('a'); };
    const waitForPageChange = async (prevPage, prevFirst) => {
      for (let t = 0; t < 100; t++) { // up to about 15 seconds
        await s(150);
        const rows = readRows();
        if (currentPage() !== prevPage && rows.length && rows[0].name !== prevFirst) { await s(200); return true; }
      }
      return false;
    };
    for (let i = 0; i < 100 && !readRows().length; i++) await s(150); // wait for the table
    const first = document.querySelector('ul.pagination li[aria-label="First"]:not(.disabled) a');
    if (first) { first.click(); await s(800); }
    const active = [], counts = { on: 0, off: 0, na: 0, total: 0 };
    for (let guard = 0; guard < 100; guard++) {
      const rows = readRows(), page = currentPage();
      setStatus('Scanning page ' + page + '...');
      for (const r of rows) {
        counts.total++;
        if (r.state === 'On') { counts.on++; if (!API_EXCLUDE.test(r.name)) active.push(r.name); }
        else if (r.state === 'Off') counts.off++; else counts.na++;
      }
      const next = nextLink();
      if (!next) break;
      const firstName = rows.length ? rows[0].name : '';
      next.click();
      if (!await waitForPageChange(page, firstName)) throw new Error('Timed out waiting for page ' + (page + 1));
    }
    const f = document.querySelector('ul.pagination li[aria-label="First"]:not(.disabled) a');
    if (f) f.click();
    active.sort((a, b) => a.localeCompare(b));
    return { active, counts };
  }

  // the results window: a status line, the list, and a Copy button
  function apiWindow() {
    document.getElementById('apw-panel')?.remove();
    const panel = document.createElement('div');
    panel.id = 'apw-panel';
    panel.style.cssText = 'position:fixed;right:16px;top:70px;z-index:99998;width:340px;max-height:70vh;background:#fff;border:1px solid #888;border-radius:6px;box-shadow:0 2px 10px rgba(0,0,0,.3);font:13px/1.4 Arial,sans-serif;color:#222;display:flex;flex-direction:column;';
    panel.innerHTML = '<div style="padding:8px 10px;background:#056ece;color:#fff;border-radius:6px 6px 0 0;font-weight:bold;display:flex;justify-content:space-between;"><span>Active API Partners</span><span class="apw-x" style="cursor:pointer;" title="Close">\u00d7</span></div>'
      + '<div style="padding:8px 10px;"><button class="apw-copy" style="padding:5px 10px;cursor:pointer;display:none;">Copy list</button><div class="apw-status" style="margin-top:6px;color:#555;"></div></div>'
      + '<pre class="apw-out" style="margin:0;padding:0 10px 10px;overflow:auto;white-space:pre-wrap;font:12px/1.4 Consolas,monospace;"></pre>';
    document.body.appendChild(panel);
    const q = c => panel.querySelector(c);
    const status = q('.apw-status'), out = q('.apw-out'), copy = q('.apw-copy');
    let lastText = '';
    q('.apw-x').onclick = () => panel.remove();
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(lastText); copy.textContent = 'Copied!'; } catch (e) { copy.textContent = 'Copy failed'; }
      setTimeout(() => { copy.textContent = 'Copy list'; }, 1500);
    };
    return {
      status: m => { status.textContent = m; },
      done: d => {
        lastText = (d.active || []).join('\n');
        out.textContent = lastText || '(none)';
        status.textContent = (d.active || []).length + ' active (excluding Storable). Scanned ' + d.counts.total + ': ' + d.counts.on + ' On, ' + d.counts.off + ' Off, ' + d.counts.na + ' N/A.';
        copy.style.display = '';
      }
    };
  }

  // on the Corporate API page: scan, show the list, and (when opened by the Location-level button) send it back and close
  async function apiRunHere() {
    const win = apiWindow();
    win.status('Reading the API partners...');
    if (window.name === 'storm-api') { try { window.blur(); } catch (e) {} } // stay behind the page that asked
    const sendBack = payload => {
      if (window.name !== 'storm-api' || !window.opener) return;
      try { window.opener.postMessage(Object.assign({ storm: 'api-partners' }, payload), '*'); } catch (e) {} // only partner names; the receiver checks who sent it
      if (payload.ready) return; // just the "I started" note: the window stays open until the list is sent
      setTimeout(() => { try { window.close(); } catch (e) {} }, 1500);
    };
    sendBack({ ready: true, closeLater: false }); // tells the Location page the script did start in this window
    try {
      const data = await apiScan(win.status);
      win.done(data);
      sendBack({ active: data.active, counts: data.counts });
    } catch (e) {
      win.status('Error: ' + e.message);
      sendBack({ error: e.message });
    }
  }

  async function apiPartners() {
    if (onEnterprise) { // already on Edge Enterprise: go to the API page (or scan it, if this is the page)
      const m = location.pathname.match(/^\/company\/([^/]+)/);
      if (!m) return 'Open a company page in Edge Enterprise first.';
      if (!API_PAGE.test(location.pathname)) {
        try { sessionStorage.setItem(API_FLAG, '1'); } catch (e) {}
        location.href = '/company/' + m[1] + '/settings/corporate/api';
        return 'Opening the API settings page...';
      }
      apiRunHere();
      return 'Scanning the API partners...';
    }
    // a Location (facility) page: the company id is in its link to Corporate
    const link = [...document.querySelectorAll('a[href*="enterprise.storedge.com/company/"]')][0];
    const id = link && (link.href.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i) || [])[0];
    if (!id) return 'Could not find the Corporate link on this page. Open any Edge facility page first.';
    // a wide window keeps Edge's full page layout, but it is parked in the bottom-right corner (only a sliver shows) and focus goes
    // straight back to this page; it closes itself once the list has been sent back
    const sw = window.screen.availWidth || 1280, sh = window.screen.availHeight || 800;
    const w = window.open('https://enterprise.storedge.com/company/' + id + '/settings/corporate/api#storm-api', 'storm-api', 'width=1100,height=780,left=' + (sw - 140) + ',top=' + (sh - 120));
    if (!w) return 'The browser blocked the small window. Allow pop-ups for this site, then click again.';
    [100, 500, 1200, 2500].forEach(ms => setTimeout(() => { try { window.focus(); } catch (e) {} }, ms));
    say('Reading the API partners from the Corporate level...');
    apiReady = false;
    return await new Promise(resolve => {
      const t0 = Date.now();
      let poll = null;
      apiWaiter = res => { clearInterval(poll); apiWaiter = null; resolve(res); };
      poll = setInterval(() => {
        if (!apiWaiter) return;
        if (!apiReady && Date.now() - t0 > 15000) { try { w.close(); } catch (e) {} apiWaiter('The Corporate window did not start S.T.O.R.M. In Chrome, open Manage extension for Tampermonkey and allow it on https://enterprise.storedge.com (Site access), then try again.'); }
        else if (Date.now() - t0 > 150000) apiWaiter('No answer from the Corporate window. Try again.');
        else if (w.closed) apiWaiter('The Corporate window was closed before it finished.');
      }, 700);
    });
  }

  // the Corporate window sends its list back here
  window.addEventListener('message', ev => {
    if (ev.origin !== 'https://enterprise.storedge.com' || !ev.data || ev.data.storm !== 'api-partners') return;
    const d = ev.data;
    if (d.ready) { apiReady = true; return; }
    if (d.error) { apiWaiter && apiWaiter('Could not read the API partners: ' + d.error); return; }
    apiWindow().done(d);
    apiWaiter && apiWaiter(d.active.length + ' active API partners (excluding Storable). The list is in the window on the right.');
  });
  // ---------- registry: where each tool applies ----------
  const onEdge = /storedgefms\.com$/i.test(location.hostname);
  const onEnterprise = location.hostname === 'enterprise.storedge.com';
  const tools = [
    { label: 'Clear Edge Tasks', edgeOnly: true, hint: 'Open any page in a facility', ok: () => facilityBase() && !getC(), run: async () => { openChooser(); return 'Choose the tasks in the window.'; } },
    { label: 'FMS Report Puller', noEnterprise: true, hint: 'Open any Edge page, or log in to SiteLink MyHub', ok: () => true, run: fmsReportPuller },
    { label: 'Active API Partners', apiOnly: true, hint: 'Open any Edge facility page', ok: () => onEnterprise ? /^\/company\/[^/]+/.test(location.pathname) : !!document.querySelector('a[href*="enterprise.storedge.com/company/"]'), run: apiPartners }
  ];

  const buttons = tools.map(t => {
    const b = document.createElement('button');
    b.textContent = t.label;
    b.style.cssText = 'display:block;width:100%;margin:5px 0;padding:8px;border:0;border-radius:4px;font:15px ' + FONT + ';cursor:pointer;';
    // each tool only shows where it applies (Edge facilities, Edge Enterprise, or the report sites)
    if ((t.edgeOnly && !onEdge) || (t.apiOnly && !(onEdge || onEnterprise)) || (t.noEnterprise && onEnterprise)) b.style.display = 'none';
    b.onclick = async () => {
      if (busy) return;
      busy = true; cancel = false; refresh();
      try { const res = await t.run(); say((cancel ? 'Stopped. ' : '') + res); } catch (e) { say('Error: ' + e.message); }
      busy = false; cancel = false; refresh();
    };
    body.appendChild(b);
    return b;
  });
  const stopBtn = document.createElement('button');
  stopBtn.textContent = 'STOP';
  stopBtn.style.cssText = 'display:none;width:100%;margin:5px 0;padding:8px;border:0;border-radius:4px;background:#d9363e;color:#fff;font:bold 15px ' + FONT + ';cursor:pointer;';
  // STOP works for every tool: it raises the shared cancel flag the loops check, and ends a move-out queue
  stopBtn.onclick = () => {
    cancel = true;
    const q = getQ(), C = getC();
    const qLine = q ? 'Moved out ' + q.done.length + ' of ' + q.ids.length + '.' : '';
    if (C) sessionStorage.setItem(SKEY, 'Stopped.\n' + C.results.concat(qLine).filter(Boolean).join('\n'));
    else if (q) sessionStorage.setItem(SKEY, 'Stopped. ' + qLine);
    const o = getO();
    if (o && !C) sessionStorage.setItem(SKEY, 'Stopped. Cancelled ' + o.done.length + ' of ' + o.items.length + ' scheduled move-outs and transfers.');
    setC(null);
    if (q) setQ(null);
    if (o) setO(null);
    say(q || o ? 'Stopping after the current tenant...' : 'Stopping...');
  };
  body.appendChild(stopBtn);
  body.appendChild(status);

  // keep clear of Edge's "?" help button, and slide left when the Task List is open
  root.style.transition = 'right .2s';
  function place() {
    let right = 96;
    const tl = document.getElementById('facility_task_list');
    if (tl) {
      const r = tl.getBoundingClientRect();
      if (r.width && r.left < window.innerWidth - 100) right = Math.round(window.innerWidth - r.left + 16);
    }
    root.style.right = right + 'px';
  }

  function refresh() {
    place();
    stopBtn.style.display = busy ? 'block' : 'none';
    tools.forEach((t, i) => {
      const on = !busy && !!t.ok();
      buttons[i].disabled = !on;
      buttons[i].style.background = on ? '#056ece' : '#e4e8ec';
      buttons[i].style.color = on ? '#fff' : '#8a949e';
      buttons[i].style.cursor = on ? 'pointer' : 'not-allowed';
      buttons[i].title = on ? '' : t.hint;
    });
  }
  refresh();
  setInterval(refresh, 1000);
  setInterval(place, 250);

  const summary = sessionStorage.getItem(SKEY);
  if (summary) { sessionStorage.removeItem(SKEY); body.style.display = 'block'; say(summary); }
  resumeQueue();
  resumeOcc();
  if (getL()) setTimeout(processLeads, 2500); // a lead cleanup was in progress: carry on after the page settles
  if (getC()) runChain(); // a task chain was in progress
  // opened from the myHub button: start the SiteLink report puller by itself
  if (window.top === window.self && /smdservers\.net$/i.test(location.hostname) && /StdSelectSite|StdReports/i.test(location.pathname) && /(^|; )storm_sl=1/.test(document.cookie)) {
    document.cookie = 'storm_sl=; domain=smdservers.net; path=/; max-age=0';
    setTimeout(fmsReportPuller, 800);
  }
  // sent here by the Active API Partners button (from a Location page, or from the menu here): scan the API settings page by itself
  if (onEnterprise && API_PAGE.test(location.pathname)) {
    let flagged = window.name === 'storm-api' || /storm-api/.test(location.hash);
    try { flagged = flagged || sessionStorage.getItem(API_FLAG) === '1'; sessionStorage.removeItem(API_FLAG); } catch (e) {}
    if (flagged) { body.style.display = 'block'; apiRunHere(); }
  }
  // the app is a single-page site: drop the partners window when the page changes away from the API settings
  if (onEnterprise) setInterval(() => { if (!API_PAGE.test(location.pathname)) document.getElementById('apw-panel')?.remove(); }, 1000);
  setInterval(() => { const C = getC(); if (C) { C.t = Date.now(); setC(C); } }, 5000); // heartbeat: an abandoned chain goes stale

})();



