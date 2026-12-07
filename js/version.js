// App version (semantic). Bump with every PR, along with the ?v= on the
// script and stylesheet tags in index.html (they make browsers load fresh files).
(function (G) {
  G.VERSION = '0.47.1';
})(typeof window !== 'undefined' ? (window.G = window.G || {}) : module.exports);
