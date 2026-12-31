// One interface, two places to keep the forum: Supabase (accounts, your own site) or the
// storage of a Claude page (preview). forum.js knows only the functions returned here:
//   me() -> {id, name, moderator, email} | null    signOut()
//   Supabase only: signUp, logIn, resend, forgot, newPassword, rename, newsletter,
//   flights, saveFlight, removeFlight (flights.js), reports and what follows it (reports.js), setNewsletter, setPhoto, removeAccount, arrived (used by account.js), removePhotoOf
// A photo is an address, or "" without one.
//   topics() -> [{id, title, body, cat, by, name, mod, at, replies, last}]
//   replies(topicId) -> [{id, body, by, name, mod, at}]   mod: the author is a moderator
//   addTopic({title, body, cat}) -> id        addReply(topicId, body)
//   removeTopic(id)   removeReply(topicId, id)   onChange(fn)
{
  const cfg = window.MYFLIGHT || {};
  const load = (src) => new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => no(new Error('Could not load ' + src));
    document.head.append(s);
  });
  const must = ({ data, error }) => {
    if (error) throw Object.assign(new Error(error.message), { code: error.code });
    return data;
  };

  async function supabaseStore() {
    await load('vendor/supabase-2.120.0.js');
    const here = `${location.origin}/`; // the one address Supabase may send people back to
    // Read before the client starts: it takes the code out of the address.
    const params = new URLSearchParams(location.search);
    const code = params.has('code'), refused = params.has('error');
    const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { flowType: 'pkce' } });
    let recovery = false;
    sb.auth.onAuthStateChange((event) => { if (event === 'PASSWORD_RECOVERY') recovery = true; });
    // "" without a photo. The time in the address makes a new photo a new address.
    const photo = (id, p) => (p?.avatar_at ? `${cfg.supabaseUrl}/storage/v1/object/public/avatars/${id}.jpg?v=${Date.parse(p.avatar_at)}` : '');
    const file = (id) => `${id}.jpg`;
    const reportFile = (r) => `${r.author_id}/${r.id}.zip`;
    const topicRow = (t) => ({
      id: t.id, title: t.title, body: t.body, cat: t.category, by: t.author_id,
      name: t.profiles?.display_name || 'Pilot', mod: t.profiles?.role === 'moderator', photo: photo(t.author_id, t.profiles), at: Date.parse(t.created_at),
      replies: t.reply_count, last: Date.parse(t.last_activity_at),
    });
    let user = null;
    async function me() {
      const { data } = await sb.auth.getSession();
      if (!data.session) return (user = null);
      const id = data.session.user.id;
      const p = must(await sb.from('profiles').select('*').eq('id', id).maybeSingle());
      return (user = { id, name: p?.display_name || 'Pilot', moderator: p?.role === 'moderator', email: data.session.user.email,
        photo: photo(id, p), photos: !!p && 'avatar_at' in p });
    }
    return {
      kind: 'supabase', me,
      signUp: async ({ email, password, name, marketing }) => must(await sb.auth.signUp({
        email, password, options: { emailRedirectTo: here, data: { user_name: name, marketing } },
      })),
      logIn: async (email, password) => must(await sb.auth.signInWithPassword({ email, password })),
      resend: async (email) => must(await sb.auth.resend({ type: 'signup', email, options: { emailRedirectTo: here } })),
      forgot: async (email) => must(await sb.auth.resetPasswordForEmail(email, { redirectTo: here })),
      newPassword: async (password) => must(await sb.auth.updateUser({ password })),
      rename: async (name) => must(await sb.from('profiles').update({ display_name: name }).eq('id', user.id)),
      newsletter: async () => must(await sb.from('email_preferences').select('marketing').eq('user_id', user.id).single()).marketing,
      setNewsletter: async (marketing) => must(await sb.from('email_preferences').update({ marketing }).eq('user_id', user.id)),
      flights: async () => must(await sb.from('flights').select('id, name, departure, destination, cruise_altitude_ft, callsign, departure_runway, sid, arrival_runway, star, approach, pln_name')
        .order('updated_at', { ascending: false })),
      // A new one, or the one with this id.
      saveFlight: async (values, id) => must(await (id ? sb.from('flights').update(values).eq('id', id) : sb.from('flights').insert(values))),
      removeFlight: async (id) => must(await sb.from('flights').delete().eq('id', id)),
      // Problem reports: a member gets their own, a moderator all (005-reports.sql).
      reports: async () => must(await sb.from('reports').select('id, number, author_id, kind, body, happened_at, app_version, core_version, windows, simulator, has_file, status, fixed_in, note, duplicate_of, created_at')
        .order('number', { ascending: false }).limit(500)).map((r) => ({ ...r, name: '' })),
      reportNotes: async () => Object.fromEntries(must(await sb.from('report_notes').select('report_id, note')).map((n) => [n.report_id, n.note])),
      reportExcerpt: async (id) => must(await sb.from('reports').select('excerpt').eq('id', id).single()).excerpt,
      reportFile: async (r) => must(await sb.storage.from('reports').download(reportFile(r))),
      // What is fixed is fixed for everyone who reported the same.
      answerReport: async (r, values, own) => {
        if (values.duplicate_of && values.status === 'closed') { // the other one may be fixed already
          const [other] = must(await sb.from('reports').select('status,fixed_in,note').eq('number', values.duplicate_of));
          if (other?.status === 'fixed') values = { ...values, status: 'fixed', fixed_in: other.fixed_in, note: other.note };
        }
        must(await sb.from('reports').update(values).eq('id', r.id));
        if (values.status === 'fixed') must(await sb.from('reports').update({ status: 'fixed', fixed_in: values.fixed_in, note: values.note }).eq('duplicate_of', r.number));
        must(await sb.from('report_notes').upsert({ report_id: r.id, note: own }));
      },
      // The file first: a report that is gone no longer says where it was.
      removeReport: async (r) => {
        if (r.has_file) must(await sb.storage.from('reports').remove([reportFile(r)]));
        must(await sb.from('reports').delete().eq('id', r.id));
      },
      sweepReports: async () => {
        const left = must(await sb.rpc('report_files_left'));
        for (let i = 0; i < left.length; i += 100) must(await sb.storage.from('reports').remove(left.slice(i, i + 100)));
      },
      // A picture (JPEG blob), or null to take it away. Gives the new address.
      setPhoto: async (blob) => {
        const mine = sb.storage.from('avatars');
        if (blob) must(await mine.upload(file(user.id), blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '3600' }));
        else must(await mine.remove([file(user.id)]));
        const at = blob ? new Date().toISOString() : null;
        must(await sb.from('profiles').update({ avatar_at: at }).eq('id', user.id));
        return photo(user.id, { avatar_at: at });
      },
      removePhotoOf: async (id) => { must(await sb.storage.from('avatars').remove([file(id)])); must(await sb.rpc('remove_photo_of', { member: id })); },
      // The files first: they would stay behind, because the database cannot delete a file.
      removeAccount: async () => {
        if (user.photos) must(await sb.storage.from('avatars').remove([file(user.id)]));
        const sent = await sb.from('reports').select('id, author_id').eq('author_id', user.id).eq('has_file', true);
        if (sent.error && !['PGRST205', '42P01'].includes(sent.error.code)) must(sent); // no such table: before 005-reports.sql
        if (sent.data?.length) must(await sb.storage.from('reports').remove(sent.data.map(reportFile)));
        must(await sb.rpc('delete_my_account'));
        await sb.auth.signOut({ scope: 'local' });
      },
      // How this visit began, when it began with a link from an e-mail.
      arrived: async () => {
        const { data } = await sb.auth.getSession(); // waits until the code was used
        if (code || refused) history.replaceState(null, '', here);
        if (recovery) return 'recovery';
        if (refused) return 'expired';
        if (code) return data.session ? 'confirmed' : 'elsewhere';
        return null;
      },
      // This browser only: without a scope Supabase signs the user out of the app too.
      signOut: () => sb.auth.signOut({ scope: 'local' }),
      topics: async () => must(await sb.from('topics').select('*, profiles(*)')
        .order('last_activity_at', { ascending: false }).limit(200)).map(topicRow),
      replies: async (id) => must(await sb.from('replies').select('*, profiles(*)')
        .eq('topic_id', id).order('created_at').limit(500))
        .map((r) => ({ id: r.id, body: r.body, by: r.author_id, name: r.profiles?.display_name || 'Pilot', mod: r.profiles?.role === 'moderator', photo: photo(r.author_id, r.profiles), at: Date.parse(r.created_at) })),
      addTopic: async (t) => must(await sb.from('topics')
        .insert({ title: t.title, body: t.body, category: t.cat }).select('id').single()).id,
      addReply: async (id, body) => must(await sb.from('replies').insert({ topic_id: id, body })),
      removeTopic: async (id) => must(await sb.from('topics').delete().eq('id', id)),
      removeReply: async (_t, id) => must(await sb.from('replies').delete().eq('id', id)),
      onChange: (fn) => sb.auth.onAuthStateChange(() => setTimeout(fn, 0)),
    };
  }

  async function claudeStore() {
    const claude = window.claude;
    if (!claude?.use) return null;
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
    if (!db || !user) return null;
    const id = await user.id();
    const names = async (rows) => {
      const found = rows.length ? await user.profiles([...new Set(rows.map((r) => r.by))]) : {};
      return rows.map((r) => ({ ...r, name: found[r.by]?.name || 'Pilot' }));
    };
    const rows = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const canWrite = await user.can('data.write');
    return {
      kind: 'claude',
      me: async () => (id && canWrite !== false
        ? { id, name: (await user.profiles([id]))[id]?.name || 'You', moderator: await user.isOwner() } : null),
      signOut: async () => {},
      topics: async () => names(rows(await db.collection('topics').orderBy('last', 'desc').limit(200).get())),
      replies: async (t) => names(rows(await db.collection(`topics/${t}/replies`).orderBy('at').limit(500).get())),
      addTopic: async (t) => {
        const key = newId(), at = Date.now();
        await db.doc('topics/' + key).set({ title: t.title, body: t.body, cat: t.cat, by: id, at, last: at, replies: 0 });
        return key;
      },
      addReply: async (t, body) => {
        const at = Date.now();
        await db.doc(`topics/${t}/replies/${newId()}`).set({ body, by: id, at });
        const now = await db.collection(`topics/${t}/replies`).get();
        await db.doc('topics/' + t).update({ replies: now.docs.length, last: at });
      },
      removeTopic: async (t) => {
        const all = await db.collection(`topics/${t}/replies`).get();
        for (const d of all.docs) await db.doc(`topics/${t}/replies/${d.id}`).delete();
        await db.doc('topics/' + t).delete();
      },
      removeReply: async (t, r) => {
        await db.doc(`topics/${t}/replies/${r}`).delete();
        const now = await db.collection(`topics/${t}/replies`).get();
        await db.doc('topics/' + t).update({ replies: now.docs.length });
      },
      onChange: () => {},
    };
  }

  window.openStore = () => (cfg.supabaseUrl && cfg.supabaseKey ? supabaseStore() : claudeStore());
}
