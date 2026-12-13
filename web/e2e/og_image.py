"""Renders the link-preview card web/public/og.png (1200x630) from the built sandbox, so the seal,
fonts and colours are the site's own. The title stays clear of the seal (it prints both edges).
usage: python3 e2e/og_image.py dist-sandbox/index.html public/og.png   (after npm run build:sandbox)"""
import os, sys
from playwright.sync_api import sync_playwright
SRC, OUT = sys.argv[1], sys.argv[2]
JS = r"""async () => {
  const seal = document.querySelector('.specimen-seal svg').cloneNode(true);
  const logo = document.querySelector('.logo-seal').cloneNode(true);
  const style = document.createElement('style');
  style.textContent = `
    html, body { overflow: hidden !important; }
    body > *:not(.og) { display: none !important; }
    .og { position: fixed; inset: 0; width: 1200px; height: 630px; background: var(--paper); overflow: hidden; }
    .og-brand { position: absolute; left: 64px; top: 56px; display: flex; align-items: center; gap: 12px;
      font-weight: 620; font-size: 25px; letter-spacing: -0.02em; }
    .og-brand svg { width: 34px; height: 34px; }
    .og-title { position: absolute; left: 60px; top: 200px; margin: 0; font-size: 92px; }
    .og-title span { display: block; }
    .og-line { position: absolute; left: 64px; bottom: 60px; margin: 0; max-width: 660px; font-size: 21px; line-height: 1.4; color: var(--ink-2); }
    .og-seal { position: absolute; right: -110px; top: 50%; width: 540px; height: 540px; translate: 0 -50%; }
    .og-seal svg { width: 100%; height: 100%; }
    .og-tag { position: absolute; right: 64px; top: 58px; }
  `;
  document.head.appendChild(style);
  const og = document.createElement('div');
  og.className = 'og';
  og.innerHTML = `
    <div class="og-brand"></div>
    <h1 class="og-title hero-title"><span>Achievements,</span><span>on the record.</span></h1>
    <p class="og-line">Credentials for Gno.land. Any contract can check them on-chain.</p>
    <div class="og-seal"></div>`;
  og.querySelector('.og-brand').append(logo, 'ProofPass');
  og.querySelector('.og-seal').append(seal);
  document.body.appendChild(og);
  await document.fonts.ready;
  await new Promise(r => setTimeout(r, 400));
  const t = og.querySelector('.og-title').getBoundingClientRect(), s = og.querySelector('.og-seal').getBoundingClientRect();
  return { titleRight: Math.round(t.right), sealLeft: Math.round(s.left) };
}"""
with sync_playwright() as pw:
    b = pw.chromium.launch(**({"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}), args=["--no-sandbox"])
    c = b.new_context(viewport={"width": 1200, "height": 630}, device_scale_factor=1, reduced_motion="reduce")
    c.add_init_script("try{sessionStorage.setItem('proofpass.intro','1');localStorage.setItem('proofpass.tour.seen','1')}catch(e){}")
    p = c.new_page(); p.goto("file://" + os.path.abspath(SRC) + "#/"); p.wait_for_timeout(2500)
    print(p.evaluate(JS))
    p.screenshot(path=OUT, clip={"x": 0, "y": 0, "width": 1200, "height": 630})
    b.close()
