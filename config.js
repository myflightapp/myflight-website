// Where accounts and the forum live.
// Empty: the forum uses the storage of this Claude page (a preview; only you can post).
// On your own site: fill both in from Supabase, Project Settings, API keys.
// The publishable key is meant to be public. Never put the secret key here.
window.MYFLIGHT = {
  supabaseUrl: '',
  supabaseKey: '',
  // Sign-in buttons to show, as switched on in Supabase, Authentication, Providers.
  providers: ['discord', 'google'],
};
