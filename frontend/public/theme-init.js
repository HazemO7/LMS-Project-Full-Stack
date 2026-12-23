(function () {
  try {
    var theme = localStorage.getItem('foundry_theme');
    document.documentElement.classList.toggle('dark', theme === 'dark');
    var lang = localStorage.getItem('foundry_lang') === 'en' ? 'en' : 'ar';
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  } catch {
    // Ignore storage access errors in restricted environments.
  }
})();
