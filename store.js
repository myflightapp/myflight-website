// One interface, two places to keep the forum: Supabase (accounts, your own site) or the
// storage of a Claude page (preview). forum.js knows only the functions returned here:
//   me() -> {id, name, moderator, email} | null    signOut()
//   Supabase only: signUp, logIn, resend, forgot, newPassword, rename, newsletter,
//   setNewsletter, removeAccount, arrived (used by account.js)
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
    const topicRow = (t) => ({
      id: t.id, title: t.title, body: t.body, cat: t.category, by: t.author_id,
      name: t.profiles?.display_name || 'Pilot', mod: t.profiles?.role === 'moderator', at: Date.parse(t.created_at),
      replies: t.reply_count, last: Date.parse(t.last_activity_at),
    });
    let user = null;
    async function me() {
      const { data } = await sb.auth.getSession();
      if (!data.session) return (user = null);
      const id = data.session.user.id;
      const p = must(await sb.from('profiles').select('display_name, role').eq('id', id).maybeSingle());
      return (user = { id, name: p?.display_name || 'Pilot', moderator: p?.role === 'moderator', email: data.session.user.email });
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
      removeAccount: async () => { must(await sb.rpc('delete_my_account')); await sb.auth.signOut({ scope: 'local' }); },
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
      topics: async () => must(await sb.from('topics').select('*, profiles(display_name, role)')
        .order('last_activity_at', { ascending: false }).limit(200)).map(topicRow),
      replies: async (id) => must(await sb.from('replies').select('*, profiles(display_name, role)')
        .eq('topic_id', id).order('created_at').limit(500))
        .map((r) => ({ id: r.id, body: r.body, by: r.author_id, name: r.profiles?.display_name || 'Pilot', mod: r.profiles?.role === 'moderator', at: Date.parse(r.created_at) })),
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
