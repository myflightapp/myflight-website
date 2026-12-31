// Where accounts and the forum live. Without the two Supabase values nobody can sign in.
// Both values come from Supabase, Project Settings, API Keys. The publishable key is meant
// to be public. Never put the secret key here.
window.MYFLIGHT = {
  supabaseUrl: 'https://cuhxgclkihpmmhtceyno.supabase.co',
  supabaseKey: 'sb_publishable_eIcMJ2KxUb9SpaZUKoeqqg_0Dx-3wdN',
  // The address people write to; shown in the privacy policy and the terms.
  contact: 'support@myflight.fly',
  // The https folder with the setup file, ending in /. Empty: the Download page offers nothing.
  // latest.json from build-installer/out goes beside this file.
  downloads: '',
};
