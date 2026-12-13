"""
UI end-to-end test against a LOCAL gnodev chain. Test-only; never shipped.

A stand-in for the Adena extension is injected into each browser context. It
forwards DoContract requests to `gnokey maketx call`, signing with throwaway
local test keys, and answers with Adena's response shapes. Everything else
(RPC reads, tx confirmation polling, rendering) is the real app talking to a
real local chain.

Usage:
  python3 web/e2e/ui_e2e.py --keys /path/to/test-keybase --out web/e2e/shots
Requires: gnodev + gnokey on PATH, web/dist built with VITE_PP_DEFAULT_NETWORK=local.
"""
import argparse
import http.server
import json
import os
import re
import shutil
import signal
import socketserver
import subprocess
import tempfile
import threading
import time
import urllib.request
from functools import partial
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
REMOTE = "127.0.0.1:26657"
APP_PORT = 4317

SHIM = """
(() => {
  const role = %(role)s;
  let rejectNext = false;
  window.__ppRejectNext = () => { rejectNext = true; };
  const ok = (data, type) => ({ status: "success", code: 0, type: type || "SUCCESS", message: "", data });
  const chain = () => (localStorage.getItem("shim.chain") || "dev");
  window.adena = {
    version: "e2e-shim",
    async AddEstablish() { return ok({}, "CONNECTION_SUCCESS"); },
    async GetAccount() { return ok({ address: role.address, chainId: chain(), status: "ACTIVE", accountNumber: "0", sequence: "0", coins: "", publicKey: null }); },
    async SwitchNetwork(id) { if (id !== "dev") return { status: "failure", code: 4000, type: "UNADDED_NETWORK", message: "", data: {} }; localStorage.setItem("shim.chain", id); return ok({ chainId: id }, "SWITCH_NETWORK_SUCCESS"); },
    async AddNetwork() { return { status: "failure", code: 4000, type: "UNSUPPORTED", message: "not in shim", data: {} }; },
    async DoContract(req) {
      if (rejectNext) { rejectNext = false; return { status: "failure", code: 4001, type: "TRANSACTION_REJECTED", message: "User rejected", data: {} }; }
      const m = req.messages[0].value;
      const res = JSON.parse(await window.__ppSign(JSON.stringify({ key: role.key, caller: m.caller, pkg: m.pkg_path, func: m.func, args: m.args })));
      if (!res.hash) return { status: "failure", code: 4005, type: "TRANSACTION_FAILED", message: res.error || "failed", data: {} };
      return ok({ hash: res.hash, height: res.height || "0" }, "TRANSACTION_SUCCESS");
    },
    On() { return true; },
  };
})();
"""


def sh(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, text=True, **kw)


def key_addresses(keys):
    out = sh(["gnokey", "list", "--home", keys]).stdout
    return {m.group(1): m.group(2) for m in re.finditer(r"\d+\. (\w+) \(local\) - addr: (\S+)", out)}


def gnokey_tx(keys, key, *args):
    r = subprocess.run(
        ["gnokey", "maketx", *args, "-gas-fee", "10000000ugnot", "-gas-wanted", "150000000",
         "-chainid", "dev", "-remote", REMOTE, "-home", keys, "-insecure-password-stdin", key],
        input="\n", capture_output=True, text=True)
    m = re.search(r"TX HASH:\s+(\S+)", r.stdout)
    h = re.search(r"HEIGHT:\s+(\d+)", r.stdout)
    if r.returncode != 0 or not m:
        err = re.search(r"proofpass[_a-z]*: [^\"\\\n]+", r.stdout + r.stderr)
        return {"error": err.group(0) if err else (r.stdout + r.stderr)[-400:]}
    return {"hash": m.group(1), "height": h.group(1) if h else "0"}


def start_chain(addrs, log):
    args = ["gnodev", "local", "-C", tempfile.mkdtemp(), "-no-watch", "-empty-blocks=true"]
    for a in addrs.values():
        args += ["-add-account", f"{a}=100000000000ugnot"]
    p = subprocess.Popen(args, stdout=log, stderr=subprocess.STDOUT, preexec_fn=os.setsid)
    for _ in range(60):
        try:
            urllib.request.urlopen(f"http://{REMOTE}/status", timeout=1)
            return p
        except Exception:
            time.sleep(1)
    raise RuntimeError("gnodev did not start")


def deploy(keys):
    # gnodev lazy-loads example packages: touch the dependencies first so addpkg can import them.
    for dep in ["gno.land/p/nt/avl/v0"]:
        sh(["gnokey", "query", "vm/qfile", "-remote", REMOTE, "-data", dep])
    tmp = Path(tempfile.mkdtemp())
    for src, name in [(ROOT / "contracts/proofpass", "proofpass"), (ROOT / "demo-verifier/proofpass_demo", "proofpass_demo")]:
        dst = tmp / name
        shutil.copytree(src, dst)
        for t in dst.glob("*_test.gno"):
            t.unlink()
        r = gnokey_tx(keys, "admin", "addpkg", "-pkgdir", str(dst), "-pkgpath", f"gno.land/r/ppass/{name}")
        assert "hash" in r, r
        print(f"deployed {name}: {r['hash']}")


def serve_dist():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    handler = partial(Quiet, directory=str(ROOT / "web/dist"))
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", APP_PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--keys", required=True)
    ap.add_argument("--out", default=str(ROOT / "web/e2e/shots"))
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    addrs = key_addresses(a.keys)
    assert {"admin", "issuer", "holder"} <= set(addrs), addrs
    log = open(out / "gnodev.log", "w")
    httpd = serve_dist()
    chain = start_chain(addrs, log)
    results = []

    def check(name, cond):
        results.append((name, bool(cond)))
        print(("PASS " if cond else "FAIL ") + name)

    try:
        deploy(a.keys)
        with sync_playwright() as pw:
            chrome = os.environ.get("CHROME_PATH")  # optional; bundled Chromium otherwise
            browser = pw.chromium.launch(**({"executable_path": chrome} if chrome else {}), args=["--no-sandbox"])

            def ctx(role, width=1360, height=900):
                c = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=1)
                c.add_init_script(SHIM % {"role": json.dumps({"key": role, "address": addrs[role]})})
                c.expose_function("__ppSign", lambda payload: json.dumps(
                    gnokey_tx(a.keys, json.loads(payload)["key"], "call", "-pkgpath", json.loads(payload)["pkg"],
                              "-func", json.loads(payload)["func"],
                              *sum([["-args", x] for x in json.loads(payload)["args"]], []))))
                p = c.new_page()
                p.goto(f"http://127.0.0.1:{APP_PORT}/")
                return p

            def confirm(p, label="Sign with wallet"):
                p.get_by_role("button", name=label).click()
                expect(p.locator(".notice.ok")).to_be_visible(timeout=60000)
                p.get_by_role("button", name="Done").click()

            def shot(p, name, full=True):
                p.wait_for_timeout(2800)  # let the guilloche finish drawing
                p.screenshot(path=str(out / f"{name}.png"), full_page=full)

            # ---- landing
            holder = ctx("holder")
            expect(holder.get_by_role("heading", level=1)).to_contain_text("Achievements")
            expect(holder.locator(".figures-note")).to_contain_text("Read just now")
            expect(holder.locator(".figures dd").first).to_have_text("0")
            shot(holder, "01-landing")
            check("landing shows live on-chain stats", True)

            # ---- holder creates a passport (with a wallet rejection first)
            holder.get_by_role("button", name="Connect wallet").first.click()
            holder.get_by_role("link", name="Create my passport").click()
            holder.get_by_label("Display name").fill("Ada Builder")
            holder.get_by_label("Bio").fill("Gno developer. Ships small, sharp things.")
            holder.get_by_role("button", name="Create passport").click()
            expect(holder.get_by_role("dialog")).to_contain_text("A public passport will be created")
            holder.get_by_text("Technical details").click()
            expect(holder.get_by_role("dialog")).to_contain_text("gno.land/r/ppass/proofpass")
            expect(holder.get_by_role("dialog")).to_contain_text("CreateProfile")
            shot(holder, "02-sign-review", full=False)
            holder.evaluate("window.__ppRejectNext()")
            holder.get_by_role("button", name="Sign with wallet").click()
            expect(holder.get_by_role("alert").filter(has_text="declined")).to_be_visible()
            check("wallet rejection shown, no false success", holder.locator(".notice.ok").count() == 0)
            holder.get_by_role("button", name="Close", exact=True).last.click()
            check("form data kept after rejection", holder.get_by_label("Display name").input_value() == "Ada Builder")
            holder.get_by_role("button", name="Create passport").click()
            confirm(holder)
            expect(holder.locator(".holder-name")).to_have_text("Ada Builder", timeout=15000)
            check("profile created and read back from chain", True)

            # ---- admin registers the issuer through the registry screen
            admin = ctx("admin")
            admin.get_by_role("button", name="Connect wallet").first.click()
            admin.goto(f"http://127.0.0.1:{APP_PORT}/#/admin")
            admin.get_by_role("button", name="Register an issuer").click()
            admin.get_by_label("Issuer address").fill(addrs["issuer"])
            admin.get_by_label("Organization name").fill("Gnome Tavern Hackathon")
            admin.get_by_label("Website (optional)").fill("https://dorahacks.io/hackathon/gnome-tavern")
            admin.get_by_role("button", name="Register issuer").click()
            confirm(admin)
            expect(admin.locator(".registry")).to_contain_text("Gnome Tavern Hackathon", timeout=15000)
            check("issuer registered via UI", True)
            # demo realm owner (deployer) chooses whom to trust
            r = gnokey_tx(a.keys, "admin", "call", "-pkgpath", "gno.land/r/ppass/proofpass_demo", "-func", "SetPolicy",
                          "-args", addrs["issuer"], "-args", "hackathon.builder")
            check("demo policy set", "hash" in r)

            # ---- issuer offers
            issuer = ctx("issuer")
            issuer.get_by_role("button", name="Connect wallet").first.click()
            issuer.goto(f"http://127.0.0.1:{APP_PORT}/#/issuer")
            issuer.get_by_label("Recipient address").fill(addrs["holder"])
            expect(issuer.get_by_text("Passport found: Ada Builder")).to_be_visible(timeout=15000)
            issuer.get_by_label("Title").fill("Hackathon Builder")
            issuer.get_by_label("Public description").fill("Built and shipped ProofPass during the Gnome Tavern hackathon.")
            issuer.get_by_text("Evidence and expiry (optional)").click()
            issuer.get_by_label("Evidence hash (optional)").fill("ef048ac4bc4a0de9afbd28e559fedb8b579919696c5a2dc6c9c01a7df8026d2e")
            issuer.get_by_role("button", name="Send offer").click()
            confirm(issuer)
            expect(issuer.locator(".issued .rows")).to_contain_text("Awaiting holder", timeout=15000)
            # a second kind so the passport shows more than one stamp
            issuer.get_by_label("Recipient address").fill(addrs["holder"])
            expect(issuer.get_by_text("Passport found: Ada Builder")).to_be_visible(timeout=15000)
            issuer.get_by_label("Credential kind").fill("dao.contributor")
            issuer.get_by_label("Title").fill("Core Contributor")
            issuer.get_by_label("Public description").fill("Reviewed and merged realm changes for the community DAO.")
            issuer.get_by_role("button", name="Send offer").click()
            confirm(issuer)
            expect(issuer.locator(".issued .row")).to_have_count(2, timeout=15000)
            check("issuer sent two offers", True)

            # ---- holder accepts in the inbox
            holder.goto(f"http://127.0.0.1:{APP_PORT}/#/inbox")
            expect(holder.locator(".offer")).to_have_count(2, timeout=15000)
            shot(holder, "03-inbox")
            for _ in range(2):
                holder.get_by_role("button", name="Stamp into passport").first.click()
                confirm(holder)
                holder.wait_for_timeout(500)
            expect(holder.get_by_text("No offers waiting")).to_be_visible(timeout=15000)
            holder.goto(f"http://127.0.0.1:{APP_PORT}/#/passport")
            expect(holder.locator(".marks .mark.tone-valid")).to_have_count(2, timeout=15000)
            shot(holder, "04-passport")
            check("two valid stamps on passport", True)

            # ---- verify + demo realm grants access
            holder.goto(f"http://127.0.0.1:{APP_PORT}/#/verify?subject={addrs['holder']}&issuer={addrs['issuer']}&kind=hackathon.builder")
            expect(holder.locator(".verdict-word")).to_have_text("Valid", timeout=15000)
            expect(holder.locator(".door")).to_have_text("You can sign the guestbook.", timeout=15000)
            holder.get_by_label("Guestbook message").fill("Shipped it!")
            holder.get_by_role("button", name="Sign", exact=True).click()
            confirm(holder)
            shot(holder, "05-verify-valid")
            check("verify valid + demo realm action allowed", True)

            # ---- issuer revokes
            issuer.reload()
            issuer.locator(".issued .row", has_text="Hackathon Builder").get_by_role("button", name="Revoke").click()
            expect(issuer.get_by_role("dialog")).to_contain_text("stop verifying everywhere")
            confirm(issuer)
            expect(issuer.locator(".issued .rows")).to_contain_text("Revoked", timeout=15000)
            shot(issuer, "06-issuer-desk")

            # ---- holder sees invalid + denied
            holder.reload()
            expect(holder.locator(".verdict-word")).to_have_text("Not valid", timeout=15000)
            expect(holder.locator(".verdict-reason")).to_contain_text("revoked")
            expect(holder.locator(".door")).to_contain_text("Access denied", timeout=15000)
            holder.get_by_label("Guestbook message").fill("After revoke")
            holder.get_by_role("button", name="Sign", exact=True).click()
            holder.get_by_role("button", name="Sign with wallet").click()
            expect(holder.locator(".notice.bad")).to_contain_text("access denied", timeout=30000)
            check("demo realm rejects after revocation (on-chain)", holder.locator(".notice.ok").count() == 0)
            holder.get_by_role("button", name="Close", exact=True).last.click()
            shot(holder, "07-verify-revoked")
            holder.goto(f"http://127.0.0.1:{APP_PORT}/#/u/{addrs['holder']}")
            expect(holder.locator(".marks .mark.tone-revoked")).to_have_count(1, timeout=15000)
            shot(holder, "08-public-profile")
            check("revoked record still visible on public profile", True)

            # ---- mobile 360px
            mob = ctx("holder", 360, 780)
            shot(mob, "09-mobile-landing")
            mob.goto(f"http://127.0.0.1:{APP_PORT}/#/u/{addrs['holder']}")
            expect(mob.locator(".holder-name")).to_have_text("Ada Builder", timeout=15000)
            shot(mob, "10-mobile-passport")
            overflow = mob.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")
            if overflow:
                print("overflowing:", mob.evaluate("""() => [document.documentElement.scrollWidth, [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 8).map(e => e.tagName + '.' + (e.getAttribute('class') || '') + ' ' + Math.round(e.getBoundingClientRect().right))]"""))
            check("no horizontal overflow at 360px", not overflow)

            # ---- unavailable RPC (Onyx is unreachable from this sandbox)
            holder.get_by_role("button", name=re.compile(r"^Network")).click()
            holder.get_by_role("option", name="Onyx testnet").click()
            expect(holder.locator(".banner.bad")).to_be_visible(timeout=20000)
            shot(holder, "11-rpc-unavailable", full=False)
            check("RPC failure banner shown", True)
            browser.close()
    finally:
        httpd.shutdown()
        os.killpg(os.getpgid(chain.pid), signal.SIGTERM)
    failed = [n for n, ok in results if not ok]
    print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
