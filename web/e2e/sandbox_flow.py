from playwright.sync_api import sync_playwright, expect
import os, re, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import real_adena  # a stand-in for the Adena extension, which the sandbox must never call
DIST_DEFAULT = str(Path(__file__).resolve().parents[1] / "dist-sandbox")
CHROME = os.environ.get("CHROME_PATH")  # optional; Playwright's bundled Chromium is used when unset
def launch(pw):
    kw = {"args": ["--no-sandbox"]}
    if CHROME: kw["executable_path"] = CHROME
    return pw.chromium.launch(**kw)

H="g1gvm5a2dw8c974c5f4x5uuppxxzc0e42ak368z5"; I="g1mzsee8jkzazde9d34grhesyagucys4l2exn9fa"
with sync_playwright() as pw:
    b=launch(pw)
    p=b.new_page(viewport={"width":1360,"height":900})
    real_adena.install(p)
    errs=[]; p.on("pageerror", lambda e: errs.append(str(e)))
    p.goto(Path(DIST_DEFAULT, "index.html").as_uri())
    expect(p.locator(".banner.sandbox")).to_be_visible()
    ROLE = {"admin": "Registry admin", "issuer": "Issuer", "holder": "Holder"}
    def role(r):
        # the role picker is the site's own dropdown: a button that opens a listbox
        p.get_by_role("button", name=re.compile(r"^Act as")).click()
        p.get_by_role("option", name=ROLE[r], exact=True).click(); p.wait_for_timeout(400)
    def sign():
        p.get_by_role("button", name="Sign with wallet").click()
        expect(p.locator(".notice.ok")).to_be_visible(timeout=15000); p.get_by_role("button", name="Done").click()
    p.goto(p.url.split("#")[0]+"#/passport")
    p.get_by_label("Display name").fill("Ada Builder"); p.get_by_role("button", name="Create passport").click(); sign()
    expect(p.locator(".holder-name")).to_have_text("Ada Builder")
    role("issuer"); p.goto(p.url.split("#")[0]+"#/issuer")
    p.get_by_label("Recipient address").fill(H); expect(p.get_by_text("Passport found: Ada Builder")).to_be_visible()
    p.get_by_label("Title").fill("Hackathon Builder"); p.get_by_label("Public description").fill("Shipped ProofPass.")
    p.get_by_role("button", name="Send offer").click(); sign()
    role("holder"); p.goto(p.url.split("#")[0]+"#/inbox")
    p.get_by_role("button", name="Stamp into passport").click(); sign()
    p.goto(p.url.split("#")[0]+f"#/verify?subject={H}&issuer={I}&kind=hackathon.builder")
    expect(p.locator(".verdict-word")).to_have_text("Valid")
    p.get_by_label("Guestbook message").fill("hi"); p.get_by_role("button", name="Sign", exact=True).click(); sign()
    role("issuer"); p.goto(p.url.split("#")[0]+"#/issuer")
    # the sandbox opens with other people's records too: revoke the one sent to Ada
    p.locator("li.row", has_text="Ada Builder").get_by_role("button", name="Revoke").click(); sign()
    role("holder"); p.goto(p.url.split("#")[0]+f"#/verify?subject={H}&issuer={I}&kind=hackathon.builder")
    expect(p.locator(".verdict-word")).to_have_text("Not valid")
    p.get_by_label("Guestbook message").fill("again"); p.get_by_role("button", name="Sign", exact=True).click()
    p.get_by_role("button", name="Sign with wallet").click()
    expect(p.locator(".notice.bad")).to_contain_text("access denied", timeout=15000)
    p.get_by_role("button", name="Close", exact=True).last.click()
    p.goto(p.url.split("#")[0]+"#/passport"); p.wait_for_timeout(2800)
    p.screenshot(path=os.path.join(os.environ.get("TMPDIR", "/tmp"), "sbx-passport.png"))
    # a public passport's filters: the seeded Olena holds 3 marks from 3 issuers, 1 of them revoked
    p.goto(p.url.split("#")[0]+"#/u/g1z0q6fd7frdp2r5rds0xte0lkcz3e62jeseg905")
    f = p.get_by_role("group", name="Filter marks"); marks = p.locator("ul.marks > li.mark")
    expect(marks).to_have_count(3)
    f.locator("button.filter", has_text="No longer valid").click(); expect(marks).to_have_count(1)
    expect(marks.first).to_contain_text("Revoked")
    f.locator("button.filter", has_text="All").click()
    f.get_by_role("button", name="Issuer: All issuers").click(); p.get_by_role("option", name="Kyiv Gno Study Group").click()
    expect(marks).to_have_count(1); expect(marks.first).to_contain_text("Kyiv Gno Study Group")
    f.locator("button.filter", has_text="No longer valid").click(); expect(p.get_by_text("No marks in this group.")).to_be_visible()
    assert not real_adena.calls(p), f"the sandbox called the real wallet: {real_adena.calls(p)}"
    print("SANDBOX FLOW OK; page errors:", errs)
    b.close()
