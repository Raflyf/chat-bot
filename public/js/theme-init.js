(function () {
  try {
    var saved = localStorage.getItem('freeaibot-theme');
    var mode = saved === 'light' || saved === 'dark' ? saved : 'dark';
    document.documentElement.setAttribute('data-theme', mode);
    var savedLang = localStorage.getItem('freeaibot-lang');
    if (savedLang === 'en' || savedLang === 'id') {
      document.documentElement.lang = savedLang;
    }
  } catch (e) {}
})();
