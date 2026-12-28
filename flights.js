// "My flights": save a flight here, use it in the app's Preflight. Only on /flights/.
if (document.getElementById('flights')) {
  const $ = (id) => document.getElementById(id);
  const el = (tag, props = {}, ...kids) => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...kids);
    return e;
  };
  const MAX_PLAN = 250000; // characters, as 004-flights.sql and the app allow
  const TEXTS = ['name', 'departure', 'destination', 'callsign', 'departure_runway', 'sid', 'arrival_runway', 'star', 'approach'];
  const form = $('flform'), note = $('flnote'), wrong = $('flwrong'), f = form.elements;
  let store = null, me = null, all = [], editing = null, plan = null;

  const level = (feet) => (feet >= 10000 && feet % 100 === 0 ? `FL${feet / 100}` : `${feet.toLocaleString('en')} ft`);
  /** "FL360", "360" and "36000" are all 36,000 ft; null when it is no level. */
  function feet(text) {
    const m = /^\s*(FL)?\s*([\d,]+)\s*(ft)?\s*$/i.exec(text);
    if (!m) return null;
    const n = Number(m[2].replace(/,/g, ''));
    const value = m[1] || (n <= 600 && !m[3]) ? n * 100 : n;
    return value >= 1000 && value <= 60000 ? value : null;
  }
  const runway = (text) => {
    const m = /^(?:RWY?\s*)?(\d{1,2})\s*([LCR]?)$/.exec(text);
    return m && +m[1] >= 1 && +m[1] <= 36 ? m[1].padStart(2, '0') + m[2] : null;
  };

  /** What a .pln file says of the flight. Throws a message for the user. */
  async function read(file) {
    const xml = await file.text();
    if (xml.length > MAX_PLAN) throw new Error('That file is too big for a flight plan.');
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const of = (tag) => doc.getElementsByTagName(tag)[0]?.textContent.trim() || '';
    const departure = of('DepartureID').toUpperCase(), destination = of('DestinationID').toUpperCase();
    if (doc.querySelector('parsererror') || !/^[A-Z0-9]{4}$/.test(departure) || !/^[A-Z0-9]{4}$/.test(destination)) {
      throw new Error('That isn\u2019t an MSFS flight plan. Choose a .pln file, for example from SimBrief.');
    }
    return { xml, name: file.name.slice(-128), departure, destination, cruise: feet(`${Math.round(Number(of('CruisingAlt')))} ft`) };
  }

  function draw() {
    const signedIn = me && store?.kind === 'supabase';
    $('flout').hidden = !!signedIn;
    $('flin').hidden = !signedIn;
    if (!signedIn) { $('flsign').hidden = store?.kind !== 'supabase'; return; }
    const busy = !form.hidden;
    $('flnew').hidden = busy;
    $('fllist').hidden = busy || !all.length;
    $('fllist').replaceChildren(...all.map((x) => {
      const more = [level(x.cruise_altitude_ft), x.callsign, x.departure_runway && `departs ${x.departure_runway}`, x.sid,
        x.star, x.arrival_runway && `arrives ${x.arrival_runway}`, x.approach && (x.approach === 'VISUAL' ? 'visual' : x.approach), x.pln_name ? 'route from a .pln file' : 'direct'];
      const gone = el('button', { type: 'button', className: 'aslink', textContent: 'Delete' });
      gone.onclick = async () => {
        if (gone.textContent === 'Delete') { gone.textContent = 'Delete for good?'; setTimeout(() => (gone.textContent = 'Delete'), 4000); return; }
        try { await store.removeFlight(x.id); await load(); } catch { say('That couldn\u2019t be deleted. Try again.', true); }
      };
      return el('li', {}, el('div', {}, el('b', { textContent: x.name }), el('span', { className: 'way mono', textContent: `${x.departure} \u2192 ${x.destination}` }),
        el('small', { textContent: more.filter(Boolean).join(' \u00b7 ') })),
      el('span', { className: 'acts' }, el('button', { type: 'button', className: 'aslink', textContent: 'Change', onclick: () => open(x) }), gone));
    }));
  }
  function say(text, bad) { note.hidden = !text; note.textContent = text || ''; note.classList.toggle('err', !!bad); }
  async function load() {
    try {
      all = await store.flights();
      say(all.length || !form.hidden ? '' : 'No flights yet. Save the first one, then load it in the app on Preflight.');
    } catch { say('Your flights didn\u2019t load. Check your connection and open this page again.', true); }
    draw();
  }

  /** A plan file gives the airports and the level; they cannot be changed beside it. */
  function planned() {
    $('flplan').textContent = plan ? plan.name : 'No file: the app flies you direct.';
    $('fldrop').hidden = !plan;
    for (const name of ['departure', 'destination', 'cruise']) f[name].readOnly = !!plan && (name !== 'cruise' || !!plan.cruise);
    if (!plan) return;
    f.departure.value = plan.departure;
    f.destination.value = plan.destination;
    if (plan.cruise) f.cruise.value = level(plan.cruise);
  }
  function open(x) {
    editing = x || null;
    form.reset();
    wrong.textContent = '';
    for (const name of TEXTS) f[name].value = x?.[name] || '';
    f.cruise.value = x ? level(x.cruise_altitude_ft) : '';
    plan = x?.pln_name ? { name: x.pln_name, departure: x.departure, destination: x.destination, cruise: x.cruise_altitude_ft } : null;
    $('flmore').open = !!x && ['departure_runway', 'sid', 'arrival_runway', 'star', 'approach'].some((n) => x[n]);
    $('fltitle').textContent = x ? 'Change flight' : 'New flight';
    form.hidden = false;
    planned();
    say('');
    draw();
    f.name.focus();
  }
  function shut() { form.hidden = true; load(); }

  /** The form as a row, or a message with the field it is about. */
  function row() {
    const v = Object.fromEntries(TEXTS.map((n) => [n, f[n].value.trim().replace(/\s+/g, ' ')]));
    for (const n of TEXTS) if (n !== 'name') v[n] = v[n].toUpperCase();
    const no = (field, text) => { throw Object.assign(new Error(text), { field }); };
    if (!/^[A-Z0-9]{4}$/.test(v.departure)) no('departure', 'Enter the departure as a 4-letter code, such as YSSY.');
    if (!/^[A-Z0-9]{4}$/.test(v.destination)) no('destination', 'Enter the arrival as a 4-letter code, such as YMML.');
    if (v.departure === v.destination) no('destination', 'Departure and arrival are the same airport.');
    const cruise = feet(f.cruise.value);
    if (cruise === null) no('cruise', 'Enter the cruise level, such as FL360 or 9000 ft.');
    if (!/^[A-Z0-9 -]{0,12}$/.test(v.callsign)) no('callsign', 'A callsign has up to 12 letters and digits, such as QFA401.');
    for (const n of ['departure_runway', 'arrival_runway']) if (v[n]) v[n] = runway(v[n]) ?? no(n, 'Enter a runway such as 34L or 07.');
    for (const n of ['sid', 'star']) if (v[n] && !/^[A-Z0-9][A-Z0-9 .-]{0,39}$/.test(v[n])) no(n, 'Enter the name as on the chart, such as OLSEM1.');
    // Changing a flight without a new file leaves the file that is there.
    const file = !plan ? { pln_name: '', pln_xml: '' } : plan.xml ? { pln_name: plan.name, pln_xml: plan.xml } : {};
    return { ...v, name: v.name || `${v.departure} to ${v.destination}`, cruise_altitude_ft: cruise, ...file };
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    wrong.textContent = '';
    let values;
    try { values = row(); } catch (error) {
      if (['departure_runway', 'sid', 'arrival_runway', 'star'].includes(error.field)) $('flmore').open = true;
      wrong.textContent = error.message; f[error.field]?.focus(); return;
    }
    const go = form.querySelector('[type=submit]');
    go.disabled = true;
    try { await store.saveFlight(values, editing?.id); shut(); } catch (error) {
      wrong.textContent = error.code === 'P0100' ? 'You can save 100 flights. Delete one first.' : 'The flight wasn\u2019t saved. Check your connection and try again.';
    } finally { go.disabled = false; }
  };
  $('flfile').onchange = async () => {
    const file = $('flfile').files[0];
    $('flfile').value = '';
    if (!file) return;
    wrong.textContent = '';
    try { plan = await read(file); planned(); } catch (error) { wrong.textContent = error.message; }
  };
  $('flpick').onclick = () => $('flfile').click();
  $('fldrop').onclick = () => { plan = null; planned(); };
  $('flcancel').onclick = shut;
  $('flnew').onclick = () => open();

  window.flights = {
    /** Who is signed in now; called at the start and after every change. */
    async update(nextStore, user) {
      const before = me?.id;
      store = nextStore; me = user;
      if (me && me.id !== before) await load();
      else { if (!me) { all = []; form.hidden = true; say(''); } draw(); }
    },
  };
}
