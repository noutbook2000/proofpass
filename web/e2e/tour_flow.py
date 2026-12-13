"""Walks the sandbox tour start to finish, the way a visitor would.
usage: python3 e2e/tour_flow.py [shots_dir]   (after npm run build:sandbox)

A visitor doesn't scroll to a button they can't see, so neither does this: every press is a
mouse click at the button's centre, and before it the check asserts that the button is on
screen, that nothing covers it (the card, a toast) and that the ring is round it. After each
signature it also asserts the page stayed where it was. A stand-in for the Adena extension is
installed throughout, and the sandbox must never call it (e2e/real_adena.py).
Prints "TOUR FLOW OK" when every step completes at every size."""
import os, re, sys
from playwright.sync_api import sync_playwright, expect
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import real_adena  # a stand-in for the Adena extension, which the sandbox must never call

DIST = Path(__file__).resolve().parents[1] / "dist-sandbox" / "index.html"
CHROME = os.environ.get("CHROME_PATH")
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None

SIZES = [
    ("d", {"width": 1440, "height": 900}),
    ("l", {"width": 1280, "height": 720}),
    ("m", {"width": 390, "height": 844}),
    ("s", {"width": 400, "height": 660}),  # a short phone, or the app's side pane
]

PROBE = """(el) => {
  const r = el.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const hit = document.elementFromPoint(x, y);
  const ring = document.querySelector('.tour-ring');
  const g = ring ? ring.getBoundingClientRect() : null;
  return {
    x, y, top: r.top, bottom: r.bottom, vh: innerHeight,
    covered: !(hit && (hit === el || el.contains(hit))),
    by: hit ? (hit.closest('.tour') ? 'tour card' : hit.closest('.toasts') ? 'toast' : (hit.className || hit.tagName)) : null,
    ringed: !!g && getComputedStyle(ring).opacity === '1' &&
      g.left <= r.left && g.top <= r.top && g.right >= r.right && g.bottom >= r.bottom,
  };
}"""


def launch(pw):
    kw = {"args": ["--no-sandbox"]}
    if CHROME:
        kw["executable_path"] = CHROME
    return pw.chromium.launch(**kw)


with sync_playwright() as pw:
    b = launch(pw)
    for tag, vp in SIZES:
        c = b.new_context(viewport=vp, device_scale_factor=2 if SHOTS else 1)
        c.add_init_script("try{sessionStorage.setItem('proofpass.intro','1')}catch(e){}")
        real_adena.install(c)
        # the old screen must never redraw for the next role on its way out
        c.add_init_script("""addEventListener('DOMContentLoaded', () => { window.__flash = [];
          new MutationObserver(() => { const t = document.body.innerText;
            for (const s of ["isn't a registered issuer", "No credential of this kind from this issuer"])
              if (t.includes(s) && !__flash.includes(s)) __flash.push(s); }).observe(document.body, {subtree: true, childList: true, characterData: true}); });""")
        p = c.new_page()
        errs = []
        p.on("pageerror", lambda e: errs.append(str(e)))
        n = [0]
        tour = p.locator(".tour")

        def shot(name):
            if SHOTS:
                p.screenshot(path=f"{SHOTS}/{tag}-{n[0]:02d}-{name}.png")
                n[0] += 1

        def press(loc, what, ring=False):
            loc.wait_for(state="visible", timeout=8000)
            i = loc.evaluate(PROBE)
            assert i["top"] >= 0 and i["bottom"] <= i["vh"], f"[{tag}] {what} is off screen: {i}"
            assert not i["covered"], f"[{tag}] {what} is covered by {i['by']}: {i}"
            if ring:
                assert i["ringed"], f"[{tag}] the ring isn't round {what}: {i}"
            p.mouse.click(i["x"], i["y"])

        def sign():
            y0 = p.evaluate("scrollY")
            p.get_by_role("button", name="Sign with wallet").click()
            expect(p.locator(".notice.ok")).to_be_visible(timeout=15000)
            p.get_by_role("button", name="Done").click()
            p.wait_for_timeout(1200)
            y1 = p.evaluate("scrollY")
            assert abs(y1 - y0) < 400, f"[{tag}] the page jumped after signing: {y0} -> {y1}"

        def next_step():
            press(tour.get_by_role("button", name=re.compile(r"^(Next|Finish)$")), "Next")
            p.wait_for_timeout(2400)  # curtain, then the scroll to the target

        p.goto(DIST.as_uri() + "#/")
        # the invitation comes by itself on a first visit
        press(tour.get_by_role("button", name="Start the tour"), "Start the tour")
        p.wait_for_timeout(2400)
        # 1. passport: the name is filled in
        expect(p.get_by_label("Display name")).to_have_value("Ada Builder", timeout=8000)
        shot("passport")
        press(p.get_by_role("button", name="Create passport"), "Create passport", ring=True)
        sign()
        expect(tour.locator(".tour-tick")).to_be_visible(timeout=8000)
        next_step()
        # 2. offer: filled in for Ada
        expect(p.get_by_label("Recipient address")).to_have_value(re.compile(r"^g1gvm5"), timeout=8000)
        expect(p.get_by_text("Passport found: Ada Builder")).to_be_visible(timeout=8000)
        shot("offer")
        press(p.get_by_role("button", name="Send offer"), "Send offer", ring=True)
        sign()
        expect(tour.locator(".tour-tick")).to_be_visible(timeout=8000)
        shot("offer-sent")  # the toast sits above the card, not on its Next
        next_step()
        # 3. stamp
        shot("inbox")
        press(p.get_by_role("button", name="Stamp into passport"), "Stamp into passport", ring=True)
        sign()
        expect(tour.locator(".tour-tick")).to_be_visible(timeout=8000)
        p.wait_for_timeout(3500)  # let the stamping moment finish
        next_step()
        # 4. the check runs by itself and says valid
        expect(p.locator(".verdict.is-valid")).to_be_visible(timeout=8000)
        expect(tour.locator(".tour-tick")).to_be_visible(timeout=8000)
        shot("verify")
        next_step()
        # 5. revoke
        expect(tour.get_by_role("heading", name="Revoke it")).to_be_visible()
        shot("revoke")
        row = p.locator(".rows .row").filter(has_text="Hackathon Builder").filter(has=p.locator("a[href^='#/a/']")).first
        press(row.get_by_role("button", name="Revoke"), "Revoke", ring=True)
        sign()
        expect(tour.locator(".tour-tick")).to_be_visible(timeout=8000)
        next_step()
        # 6. the same check now says no
        expect(p.locator(".verdict.is-invalid")).to_be_visible(timeout=8000)
        expect(tour.locator(".tour-tick")).to_be_visible(timeout=8000)
        shot("verify-again")
        next_step()
        expect(tour.get_by_role("heading", name="That's the protocol")).to_be_visible()
        shot("end")
        press(tour.get_by_role("link", name="Open Ada's passport"), "Open Ada's passport")
        p.wait_for_timeout(1500)
        expect(tour).to_have_count(0)
        assert not errs, errs
        assert not real_adena.calls(p), f"[{tag}] the sandbox called the real wallet: {real_adena.calls(p)}"
        flash = p.evaluate("window.__flash")
        assert not flash, f"[{tag}] a screen redrew for the wrong role: {flash}"
        print(tag, "ok")
        c.close()
    b.close()
print("TOUR FLOW OK")
