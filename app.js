{
  const $ = (id) => document.getElementById(id);
  const el = (tag, props = {}, ...kids) => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...kids);
    return e;
  };

  // --- Addresses from before every page had its own (myflight.fly/#help) ---------------
  const MOVED = { help: 'help/', faq: 'help/#faq', trouble: 'help/#trouble', forum: 'forum/', privacy: 'privacy/', terms: 'terms/' };
  function route() {
    const id = location.hash.slice(1);
    if ($('app') && MOVED[id]) location.replace(MOVED[id]);
    // The app's "Create an account" opens the site here.
    if (id === 'signup') forum.ask('signup');
  }

  // --- Home page only ------------------------------------------------------------------
  if ($('app')) home();
  function home() {
    // --- The app, running on sample data (demo/, built from app/demo) --------------------
    const PAGES = [
      ['Flight', 'Flight: every call with its time, the frequency you are on, your route and the next waypoint.'],
      ['Preflight', 'Preflight: pick a sample flight, a runway and a SID, and read the weather.'],
      ['Map', 'Map: the airport with its taxiways and gates. Click an aircraft to see who it is.'],
      ['Charts', 'Charts: the ones in your plan come first. The pages here are stand-ins.'],
      ['Traffic', 'Traffic: every aircraft around you and the airport timetable. Add or remove one.'],
      ['Settings', 'Settings: microphone, voices, the AI, and one switch for performance.'],
      ['Account', 'Account: your ChartFox sign-in and the versions you run.'],
    ];
    const STARTS = [['gate', 'At the gate'], ['taxi', 'Taxiing'], ['cruise', 'In cruise'], ['landing', 'Landing']];
    let page = 'Flight', start = 'gate', frame = null;
    const press = (box, key) => {
      for (const b of box.children) b.setAttribute('aria-pressed', b.dataset.key === key);
    };
    const buttons = (box, list, act) => box.append(...list.map(([key, label]) => {
      const b = el('button', { type: 'button', textContent: label || key, onclick: () => act(key) });
      b.dataset.key = key;
      return b;
    }));
    const demo = (box, options, title) => {
      const f = el('iframe', { title, src: `demo/index.html#${options}`, allowFullscreen: true });
      box.replaceChildren(f);
      return f;
    };
    function run() { frame = demo($('app'), `start=${start}`, 'MyFlight, running on sample data'); }
    function told(name) {
      page = name;
      press($('tabs'), name);
      $('shotcap').textContent = PAGES.find(([n]) => n === name)[1];
    }
    buttons($('tabs'), PAGES.map(([n]) => [n]), (name) => {
      if (!frame) run();
      frame.contentWindow.postMessage({ page: name }, '*');
    });
    buttons($('starts'), STARTS, (key) => { start = key; press($('starts'), key); run(); });
    press($('starts'), start);
    told(page);
    addEventListener('message', (e) => {
      if (frame && e.source === frame.contentWindow && e.data?.myflight === 'page' && PAGES.some(([n]) => n === e.data.page)) {
        // A new run opens on Flight: go back to the page that was open.
        if (e.data.page === 'Flight' && page !== 'Flight' && !frame.seen) frame.contentWindow.postMessage({ page }, '*');
        else told(e.data.page);
        frame.seen = true;
      }
    });
    $('again').onclick = run;
    $('full').onclick = () => { if (!frame) run(); frame.requestFullscreen?.().catch(() => {}); };
    const near = new IntersectionObserver((seen) => {
      for (const { isIntersecting, target } of seen) {
        if (!isIntersecting) continue;
        near.unobserve(target);
        if (target.id === 'app') { if (!frame) run(); } else demo(target, 'show=overlays&start=taxi', 'The compact and the expanded overlay');
      }
    }, { rootMargin: '300px' });
    near.observe($('app'));
    near.observe($('pair'));
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) document.querySelector('.airport').pauseAnimations();

    // --- Gate to gate --------------------------------------------------------------------
    const STAGES = [
      ['Clearance', 'Route, SID, first level and squawk.', 'Qantas four zero one, cleared to Melbourne via OLSEM one departure, flight planned route, climb via SID to five thousand, squawk four two one five.', 'Cleared to Melbourne via OLSEM one, climb via SID five thousand, squawk four two one five, Qantas four zero one.'],
      ['Ground', 'Pushback, and taxi by the real taxiway names.', 'Qantas four zero one, hold short of runway two five on Alpha.', 'Holding short runway two five on Alpha, Qantas four zero one.'],
      ['Tower', 'Line up and take-off, once the runway is clear.', 'Qantas four zero one, wind three three zero degrees one two knots, runway three four right, cleared for take-off.', 'Runway three four right, cleared for take-off, Qantas four zero one.'],
      ['Departure', 'Climb on your SID, inside its limits.', 'Qantas four zero one, Sydney Departure, identified, climb to flight level three six zero.', 'Climb to flight level three six zero, Qantas four zero one.'],
      ['Centre', 'Level changes, directs and the descent.', 'Qantas four zero one, when ready descend to niner thousand feet.', 'When ready, descend to niner thousand, Qantas four zero one.'],
      ['Approach', 'Your STAR or vectors, then the approach.', 'Qantas four zero one, cleared ILS approach runway three four.', 'Cleared ILS approach runway three four, Qantas four zero one.'],
      ['Arrival', 'Landing, taxi in, and a gate that suits your airline.', 'Qantas four zero one, runway three four, cleared to land.', 'Runway three four, cleared to land, Qantas four zero one.'],
    ];
    function stage(name) {
      const i = STAGES.findIndex(([n]) => n === name);
      const [, text, atc, you] = STAGES[i];
      press($('stops'), name);
      $('here').setAttribute('d', `M${100 + i * 200} 0V290`);
      $('stagename').textContent = name;
      $('stagetext').textContent = text;
      $('stagecalls').replaceChildren(
        el('div', { className: 'atc' }, el('small', { textContent: 'ATC' }), atc),
        el('div', { className: 'you' }, el('small', { textContent: 'You' }), you));
    }
    buttons($('stops'), STAGES.map(([n]) => [n]), stage);
    stage('Clearance');
  }

  // --- Help search -------------------------------------------------------------------
  if ($('find')) $('find').oninput = () => {
    const words = $('find').value.toLowerCase().split(/\s+/).filter(Boolean);
    let any = false;
    for (const d of document.querySelectorAll('.qa details')) {
      const hit = words.every((w) => d.textContent.toLowerCase().includes(w));
      d.hidden = !hit;
      any ||= hit;
    }
    for (const s of [$('faq'), $('trouble')]) s.hidden = !s.querySelector('details:not([hidden])');
    $('none').hidden = any;
  };

  // --- Forum -------------------------------------------------------------------------
  const CATS = { help: 'Help', feedback: 'Ideas and feedback', flights: 'Flights', news: 'News' };
  const ago = (at) => {
    const min = Math.round((Date.now() - at) / 60000);
    if (min < 1) return 'just now';
    if (min < 60) return `${min} min ago`;
    if (min < 1440) return `${Math.floor(min / 60)} h ago`;
    return new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  };
  const forum = (() => {
    let store, me = null, topics = [], cat = '', opened = null, starting = null;
    const note = (text, bad) => {
      $('fnote').hidden = !text;
      $('fnote').textContent = text || '';
      $('fnote').classList.toggle('err', !!bad);
    };
    async function start() {
      const late = new Promise((r) => setTimeout(r, 12000, undefined));
      store = await Promise.race([openStore(), late]).catch(() => null);
      if (store) {
        me = await store.me();
        store.onChange(async () => { me = await store.me(); account.update(store, me); window.flights?.update(store, me); window.reports?.update(store, me); if ($('forum')) draw(); });
      }
      account.update(store, me);
      window.flights?.update(store, me);
      window.reports?.update(store, me);
      const how = await store?.arrived?.();
      if (how) account.arrived(how);
    }
    const ready = () => (starting ||= start());
    const ask = async (what) => { await ready(); account.open(what); };
    $('account').onclick = () => ask();
    if ($('flsign')) $('flsign').onclick = () => ask();
    if ($('rpsign')) $('rpsign').onclick = () => ask();
    if (!$('forum')) return { ready, ask };

    function draw() {
      if (!store) return note('The forum isn\u2019t open yet. It opens with the beta.');
      const words = $('fsearch').value.toLowerCase().split(/\s+/).filter(Boolean);
      const shown = topics.filter((t) => (!cat || t.cat === cat)
        && words.every((w) => `${t.title} ${t.body} ${t.name}`.toLowerCase().includes(w)));
      $('ftopics').replaceChildren(...shown.map((t) => el('li', {}, el('button', { type: 'button', onclick: () => openTopic(t) }, account.face(t),
        el('b', { textContent: t.title }),
        el('small', {}, `${CATS[t.cat] || 'Help'} \u00b7 ${t.name} `, ...badge(t), ` \u00b7 ${ago(t.last)}`),
        el('span', { className: 'n', textContent: t.replies === 1 ? '1 reply' : `${t.replies} replies` })))));
      $('ftopics').hidden = !shown.length;
      note(shown.length ? '' : topics.length ? 'No topics match.' : 'No topics yet. Start the first one.');
    }
    async function refresh() {
      try { topics = await store.topics(); draw(); } catch { note('The topics didn\u2019t load. Check your connection and open the forum again.', true); }
    }
    async function open() {
      await ready();
      if (store) await refresh(); else draw();
    }
    const mayRemove = (p) => me && (me.moderator || me.id === p.by);
    function remover(p, act, label = 'Delete') {
      const b = el('button', { type: 'button', textContent: label });
      b.onclick = async () => {
        if (b.textContent === label) { b.textContent = label === 'Delete' ? 'Delete for good?' : 'Remove it?'; setTimeout(() => (b.textContent = label), 4000); return; }
        try { await act(); } catch { $('fone-note').textContent = 'That couldn\u2019t be deleted. Try again.'; }
      };
      return mayRemove(p) ? [b] : [];
    }
    // A moderator can take away somebody's photo.
    const photoRemover = (p) => (me?.moderator && p.photo && p.by !== me.id
      ? [remover(p, async () => { await store.removePhotoOf(p.by); back(); }, 'Remove photo')[0]] : []);
    const badge = (p) => (p.mod ? [el('span', { className: 'mod', textContent: 'Moderator' })] : []);
    const post = (p, act) => el('article', { className: p.mod ? 'post by-mod' : 'post' },
      el('header', {}, account.face(p), el('b', { textContent: p.name }), ...badge(p), el('span', { textContent: ago(p.at) }), el('span', { className: 'acts' }, ...photoRemover(p), ...remover(p, act))),
      el('p', { textContent: p.body }));
    async function openTopic(t) {
      opened = t;
      $('flist').hidden = true; $('fone').hidden = false; $('fone-note').textContent = '';
      $('fotitle').textContent = t.title;
      const first = post(t, async () => { await store.removeTopic(t.id); back(); });
      $('fposts').replaceChildren(first);
      scrollTo(0, 0);
      try {
        const all = await store.replies(t.id);
        if (opened !== t) return;
        $('fposts').replaceChildren(first, ...all.map((r) => post(r, async () => { await store.removeReply(t.id, r.id); openTopic(t); })));
      } catch { $('fone-note').textContent = 'The replies didn\u2019t load. Open the topic again.'; }
    }
    function back() { opened = null; $('fone').hidden = true; $('flist').hidden = false; refresh(); }

    async function send(form, act) {
      const b = form.querySelector('[type=submit]');
      b.disabled = true;
      try { await act(); form.reset(); return true; } catch { return false; } finally { b.disabled = false; }
    }
    $('fcats').append(...[['', 'All'], ...Object.entries(CATS)].map(([key, label]) => {
      const b = el('button', { type: 'button', textContent: label });
      b.setAttribute('aria-pressed', key === '');
      b.onclick = () => { cat = key; for (const x of $('fcats').children) x.setAttribute('aria-pressed', x === b); draw(); };
      return b;
    }));
    $('fsearch').oninput = () => store && draw();
    $('fnew').onclick = async () => {
      await ready();
      if (!me) return ask();
      $('tcat').replaceChildren(...Object.entries(CATS).filter(([k]) => k !== 'news' || me.moderator)
        .map(([value, textContent]) => el('option', { value, textContent })));
      $('ftopic').hidden = false; $('ttitle').focus();
    };
    $('tcancel').onclick = () => { $('ftopic').hidden = true; };
    $('ftopic').onsubmit = async (e) => {
      e.preventDefault();
      const t = { title: $('ttitle').value.trim(), body: $('tbody').value.trim(), cat: $('tcat').value };
      if (!t.title || !t.body) return;
      if (await send($('ftopic'), () => store.addTopic(t))) { $('ftopic').hidden = true; refresh(); }
      else note('Your topic wasn\u2019t posted. It\u2019s still in the form, so try again.', true);
    };
    $('freply').onsubmit = async (e) => {
      e.preventDefault();
      if (!me) return ask();
      const body = $('rbody').value.trim(), t = opened;
      if (!body) return;
      $('fone-note').textContent = '';
      if (await send($('freply'), () => store.addReply(t.id, body))) openTopic(t);
      else $('fone-note').textContent = 'Your reply wasn\u2019t posted. It\u2019s still in the box, so try again.';
    };
    $('fback').onclick = back;

    return { open, ready, ask };
  })();

  for (const a of document.querySelectorAll('[data-contact]')) {
    const { contact } = window.MYFLIGHT;
    if (contact) a.replaceChildren(el('a', { href: `mailto:${contact}`, textContent: contact }));
  }

  // The Download page: what latest.json (made by the installer's build) says.
  async function showDownload() {
    const base = window.MYFLIGHT.downloads;
    if (!/^https:\/\/\S+\/$/.test(base ?? '')) return;
    const answer = await fetch('latest.json', { cache: 'no-store' });
    if (!answer.ok) return;
    const { version, date, file, bytes, sha256 } = await answer.json();
    if (!/^[\w.-]+\.exe$/.test(file) || !/^[0-9a-f]{64}$/.test(sha256)) return;
    $('dl-file').href = base + file;
    $('dl-version').textContent = version;
    $('dl-date').textContent = new Date(date).toLocaleDateString('en-GB', { dateStyle: 'long' });
    $('dl-size').textContent = `${Math.round(bytes / 1e6)} MB`;
    $('dl-sha').textContent = sha256;
    $('dl-name').textContent = file;
    $('dl').hidden = false;
    $('dl-note').hidden = true;
  }
  if ($('dl')) showDownload().catch(() => {}); // the page keeps its first sentence

  addEventListener('hashchange', route);
  route();
  if ($('forum')) forum.open();
  else if (window.MYFLIGHT.supabaseUrl) forum.ready();
}
