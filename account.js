// Accounts: create one, confirm the e-mail address, sign in, reset the password, change
// the name or the newsletter choice, delete it. All in the one dialog #signin.
{
  const $ = (id) => document.getElementById(id);
  const el = (tag, props = {}, ...kids) => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...kids);
    return e;
  };
  const MIN_PASSWORD = 8;
  const SAY = {
    invalid_credentials: 'That email and password don\u2019t match. Check both, or reset your password.',
    weak_password: `Choose a longer or less common password, with at least ${MIN_PASSWORD} characters.`,
    same_password: 'That is your current password. Choose a new one.',
    email_address_invalid: 'That email address doesn\u2019t work. Check it for typing mistakes.',
    email_address_not_authorized: 'We can\u2019t send email to that address yet. Try again later.',
    over_email_send_rate_limit: 'Too many emails were sent just now. Try again in an hour.',
    over_request_rate_limit: 'Too many tries. Wait a few minutes, then try again.',
    signup_disabled: 'New accounts are closed at the moment.',
  };
  const said = (error) => SAY[error.code] || 'That didn\u2019t work. Check your connection and try again.';

  /** A round photo, or the first letter of the name without one (or when it fails to load). */
  function face(who, big) {
    const f = el('span', { className: big ? 'face big' : 'face' }, (who.name.trim()[0] || 'P').toUpperCase());
    f.setAttribute('aria-hidden', 'true');
    if (who.photo) {
      const img = el('img', { src: who.photo, alt: '' });
      img.onerror = () => img.remove();
      f.append(img);
    }
    return f;
  }

  const PHOTO_PX = 256;
  /** The middle square of a picture, small, as a JPEG. Where it was taken is left out. */
  async function smaller(picked) {
    const picture = await createImageBitmap(picked, { imageOrientation: 'from-image' });
    const side = Math.min(picture.width, picture.height);
    const canvas = el('canvas', { width: PHOTO_PX, height: PHOTO_PX }), pen = canvas.getContext('2d');
    pen.fillStyle = '#141b24';
    pen.fillRect(0, 0, PHOTO_PX, PHOTO_PX);
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, 0, 0, PHOTO_PX, PHOTO_PX);
    return new Promise((ok, no) => canvas.toBlob((blob) => (blob ? ok(blob) : no(new Error('no picture'))), 'image/jpeg', 0.85));
  }

  /** The photo with its buttons. A choice is saved at once. */
  function photoRow() {
    const row = el('div', { className: 'photo' }), note = el('small', { className: 'err' });
    note.setAttribute('role', 'status');
    const pick = el('input', { type: 'file', accept: 'image/*', hidden: true, id: 'photo-file' });
    const save = async (make, failed) => {
      note.textContent = '';
      for (const b of row.querySelectorAll('button')) b.disabled = true;
      try { me = { ...me, photo: await store.setPhoto(await make()) }; label(); } catch { note.textContent = failed; }
      draw();
    };
    pick.onchange = async () => {
      const picked = pick.files[0];
      pick.value = '';
      if (!picked) return;
      let blob;
      try { blob = await smaller(picked); } catch { note.textContent = 'We can\u2019t read that file. Choose a JPG, PNG or WebP picture.'; return; }
      save(() => blob, 'The photo wasn\u2019t saved. Check your connection and try again.');
    };
    const draw = () => row.replaceChildren(face(me, true), el('div', {},
      el('div', { className: 'more flat' }, link(me.photo ? 'Change photo' : 'Add a photo', () => pick.click()),
        ...(me.photo ? [link('Remove photo', () => save(() => null, 'The photo wasn\u2019t removed. Try again.'))] : [])),
      el('small', { textContent: 'Everyone can see it on the forum.' }), note), pick);
    draw();
    return row;
  }

  const box = $('signin'), body = $('signin-b');
  let store = null, me = null;

  /** Show one step of the dialog. The heading takes the focus unless a field does. */
  function show(title, text, ...kids) {
    $('signin-t').textContent = title;
    $('signin-p').textContent = text;
    $('signin-p').hidden = !text;
    body.replaceChildren(...kids);
    if (!box.open) box.showModal();
    (body.querySelector('[autofocus]') || $('signin-t')).focus();
  }
  const button = (textContent, onclick, more = '') => el('button', { type: 'button', className: `btn ${more}`, textContent, onclick });
  const link = (textContent, onclick) => el('button', { type: 'button', className: 'aslink', textContent, onclick });
  const close = () => button('Close', () => box.close());
  const field = (label, props, hint) => el('label', {}, label,
    el('input', { className: 'field', required: true, ...props }), ...(hint ? [el('small', { textContent: hint })] : []));
  const email = (value = '') => field('Email', { name: 'email', type: 'email', autocomplete: 'email', maxLength: 254, value, autofocus: true });
  const newPassword = (more = {}) => field('Password', { name: 'password', type: 'password', autocomplete: 'new-password', minLength: MIN_PASSWORD, maxLength: 72, ...more }, `At least ${MIN_PASSWORD} characters.`);
  const nameField = (value = '') => field('Name on the forum', { name: 'name', autocomplete: 'nickname', minLength: 2, maxLength: 30, value, pattern: '[^@]*\\S[^@]*\\S[^@]*', title: '2 to 30 characters, without @' }, 'Everyone can see this name.');
  const newsletter = (checked) => el('label', { className: 'tick' },
    el('input', { type: 'checkbox', name: 'marketing', checked }),
    el('span', { textContent: 'Email me MyFlight news and offers. You can turn this off at any time.' }));

  /** A form that waits for its action and says in words what went wrong. */
  function form(submit, act, ...kids) {
    const note = el('p', { className: 'err' });
    note.setAttribute('role', 'alert');
    const go = el('button', { type: 'submit', className: 'btn go', textContent: submit });
    const f = el('form', {}, ...kids, note, el('div', { className: 'row' }, go, close()));
    f.onsubmit = async (e) => {
      e.preventDefault();
      note.textContent = '';
      go.disabled = true;
      try { await act(f.elements, note); } catch (error) { note.textContent = said(error); } finally { go.disabled = false; }
    };
    return f;
  }

  const logIn = (address) => show('Sign in', 'One account for the forum and the app. You don\u2019t need it to fly.',
    form('Sign in', async (f) => {
      try {
        await store.logIn(f.email.value.trim(), f.password.value);
        box.close();
      } catch (error) {
        if (error.code !== 'email_not_confirmed') throw error;
        confirm(f.email.value.trim(), 'Confirm your email first. Open the link we sent you, then sign in.');
      }
    }, email(address), field('Password', { name: 'password', type: 'password', autocomplete: 'current-password' })),
    el('p', { className: 'more' }, link('Create an account', signUp), link('Forgot your password?', forgot)));

  const signUp = () => show('Create an account', '',
    form('Create account', async (f) => {
      const address = f.email.value.trim();
      await store.signUp({ email: address, password: f.password.value, name: f.name.value.trim(), marketing: f.marketing.checked });
      confirm(address);
    }, email(), newPassword(), nameField(), newsletter(false),
    el('small', {}, 'By creating an account you agree to the ', page('terms', 'terms'), ' and confirm you have read the ', page('privacy', 'privacy policy'), '. You must be 16 or older.')),
    el('p', { className: 'more' }, link('I already have an account', () => logIn())));
  const page = (id, textContent) => el('a', { href: `${id}/`, target: '_blank', textContent });

  function confirm(address, text = 'Open the link in it to finish. If you already have an account with this address, sign in or reset your password instead.') {
    const note = el('p', { className: 'soft' });
    note.setAttribute('role', 'status');
    show('Check your email', `We sent a message to ${address}. ${text}`, note,
      el('div', { className: 'row' }, button('I\u2019ve confirmed it, sign in', () => logIn(address), 'go'), button('Send it again', async (e) => {
        e.target.disabled = true;
        try { await store.resend(address); note.textContent = 'Sent. It can take a few minutes; look in your spam folder too.'; } catch (error) { note.textContent = said(error); }
        setTimeout(() => { e.target.disabled = false; }, 60000);
      })));
  }

  const forgot = () => show('Reset your password', 'We\u2019ll email you a link to choose a new one. Open it in this browser.',
    form('Send the link', async (f) => {
      const address = f.email.value.trim();
      await store.forgot(address);
      show('Check your email', `If ${address} has an account, a link is on its way. Open it in this browser.`, el('div', { className: 'row' }, close()));
    }, email()),
    el('p', { className: 'more' }, link('Back to sign in', () => logIn())));

  const choosePassword = () => show('Choose a new password', '',
    form('Save password', async (f) => {
      await store.newPassword(f.password.value);
      show('Password changed', 'Use the new one here and in the app from now on.', el('div', { className: 'row' }, close()));
    }, newPassword({ autofocus: true })));

  async function mine() {
    const wants = await store.newsletter().catch(() => null);
    const f = form('Save', async (x, note) => {
      const name = x.name.value.trim();
      if (name !== me.name) await store.rename(name);
      if (wants !== null) await store.setNewsletter(x.marketing.checked);
      me = { ...me, name };
      label();
      note.textContent = '';
      f.querySelector('[type=submit]').textContent = 'Saved';
      setTimeout(() => { f.querySelector('[type=submit]').textContent = 'Save'; }, 2000);
    }, nameField(me.name), ...(wants === null ? [] : [newsletter(wants)]));
    show('Your account', me.email, ...(me.photos ? [photoRow()] : []), f, el('p', { className: 'more' },
      el('a', { href: 'reports/', textContent: 'My reports' }),
      link('Sign out', async () => { await store.signOut(); box.close(); }),
      link('Change password', choosePassword), link('Delete account', remove)));
  }

  const remove = () => show('Delete your account?', 'Your name, photo, email address, saved flights, problem reports and newsletter choice are deleted, and so is everything you wrote in the forum, with the replies to your topics. This can\u2019t be undone.',
    form('Delete my account', async () => {
      await store.removeAccount();
      show('Account deleted', 'Everything that belonged to it is gone.', el('div', { className: 'row' }, close()));
    }));

  function label() {
    const signedIn = me && store.kind === 'supabase';
    $('account').replaceChildren(...(signedIn ? [face(me), el('span', { textContent: me.name })] : ['Sign in']));
  }

  window.account = {
    face,
    /** Tell the dialog which store there is and who is signed in. */
    update(nextStore, user) {
      store = nextStore; me = user;
      label();
      $('account').hidden = store?.kind === 'claude' && !!me;
    },
    /** What the address said when the page opened: a link from an e-mail. */
    arrived(how) {
      if (how === 'recovery') choosePassword();
      else if (how === 'confirmed') show('You\u2019re in', 'Your email address is confirmed and you\u2019re signed in.', el('div', { className: 'row' }, close()));
      else if (how === 'elsewhere') show('Almost there', 'If you confirmed your email address, you can sign in now. A password link only works in the browser you asked for it in.', el('div', { className: 'row' }, button('Sign in', () => logIn(), 'go'), close()));
      else if (how === 'expired') show('That link no longer works', 'It was used already or is too old. Sign in, or ask for a new one there.', el('div', { className: 'row' }, button('Sign in', () => logIn(), 'go'), close()));
    },
    open(what) {
      if (store?.kind !== 'supabase') show('Accounts open with the beta', 'You\u2019ll use one account for the forum and the app. You won\u2019t need it to fly.', el('div', { className: 'row' }, close()));
      else if (me) mine();
      else if (what === 'signup') signUp();
      else logIn();
    },
  };
}
