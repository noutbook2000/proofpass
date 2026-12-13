"""A stand-in for the real Adena extension, for the sandbox checks.

The real extension puts itself on window.adena after the page has loaded, over anything the
page set there. The sandbox must never talk to it: a visitor with Adena installed was asked to
unlock their real wallet when they took the tour. This stand-in does what the extension does
(here: before the page's scripts and again after load, read-only) and records every call;
`calls(page)` must stay empty. Every call it gets is answered "rejected"."""

INIT = """(() => {
  window.__realAdena = [];
  const real = new Proxy({}, {
    get: (_, k) => (...a) => {
      window.__realAdena.push(String(k));
      return Promise.resolve({ status: 'failure', code: 4000, type: 'TRANSACTION_REJECTED', message: 'real wallet', data: {} });
    },
  });
  const put = () => { try { Object.defineProperty(window, 'adena', { value: real, writable: false, configurable: true }); } catch (e) {} };
  put();
  addEventListener('DOMContentLoaded', put);
  addEventListener('load', put);
})();"""


def install(context_or_page):
    context_or_page.add_init_script(INIT)


def calls(page):
    return page.evaluate("window.__realAdena || []")
