import http.server, socketserver, threading
from functools import partial
from playwright.sync_api import sync_playwright
import os
from pathlib import Path
DIST_DEFAULT = str(Path(__file__).resolve().parents[1] / "dist-sandbox")
CHROME = os.environ.get("CHROME_PATH")  # optional; Playwright's bundled Chromium is used when unset
def launch(pw):
    kw = {"args": ["--no-sandbox"]}
    if CHROME: kw["executable_path"] = CHROME
    return pw.chromium.launch(**kw)

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
socketserver.TCPServer.allow_reuse_address=True
srv=socketserver.TCPServer(("127.0.0.1",4413),partial(Q,directory=DIST_DEFAULT)); threading.Thread(target=srv.serve_forever,daemon=True).start()
with sync_playwright() as pw:
    b=launch(pw)
    for w in (360,390,768,1360):
        p=b.new_page(viewport={"width":w,"height":800}); p.goto("http://127.0.0.1:4413/index.html#/"); p.wait_for_timeout(1500)
        p.mouse.wheel(400,0); p.wait_for_timeout(200)
        sw, sx = p.evaluate("[document.documentElement.scrollWidth, window.scrollX]"); print(w, [sw, sx])
        assert sw <= w and sx == 0, f"{w}px: the page scrolls sideways (scrollWidth {sw}, scrollX {sx})"
    # wide screens: the hero stops widening at --maxw, so a title sized by the window alone ran under
    # the specimen's "Kind" label from ~1550px up. Every line of the title and the lede must stay
    # clear of the four labels.
    HERO = """() => {
      const box = (n) => { const g = document.createRange(); g.selectNodeContents(n); return g.getBoundingClientRect(); };
      const hit = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      const text = [...document.querySelectorAll('.hero-title .ht-line, .hero-lede')];
      const labels = [...document.querySelectorAll('.specimen .callout')];
      return text.flatMap(t => labels.filter(l => hit(box(t), l.getBoundingClientRect()))
        .map(l => `${t.textContent.trim().slice(0, 14)} x ${l.querySelector('.callout-k').textContent}`));
    }"""
    for w in (1024,1360,1600,1920,2560):
        c=b.new_context(viewport={"width":w,"height":900},reduced_motion="reduce")
        c.add_init_script("try{sessionStorage.setItem('proofpass.intro','1')}catch(e){}")
        p=c.new_page(); p.goto("http://127.0.0.1:4413/index.html#/"); p.wait_for_timeout(1200)
        hits=p.evaluate(HERO); print(w, "hero", hits or "clear"); assert not hits, f"{w}: {hits}"
        c.close()
print("OVERFLOW OK")
