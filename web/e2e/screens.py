"""Screenshot every sandbox screen with a realistic seeded state."""
import json, sys, time, http.server, socketserver, threading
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

OUT = sys.argv[1]; DIST = sys.argv[2] if len(sys.argv) > 2 else DIST_DEFAULT
A="g1ve5vcz9qzyzg4psxx5cufm0v6ezlvkxkaxkp4j"; I="g1mzsee8jkzazde9d34grhesyagucys4l2exn9fa"; H="g1gvm5a2dw8c974c5f4x5uuppxxzc0e42ak368z5"
I2="g1q3dzpjrvvmrvfjfzu7eq6mmzw0kyfsqf2t5uh2"; H2="g1hd3gwzevxwf0a3d2xlgz6tymzk5ujmd3uxsxkd"
t=int(time.time()); d=86400
def att(i,s,iss,k,ti,de,st,off,acc=0,exp=0,rev=0,clo=0,h=""):
    return dict(id=i,subject=s,issuer=iss,kind=k,title=ti,description=de,evidenceHash=h,offeredAt=t-off*d,acceptedAt=(t-acc*d) if acc else 0,expiresAt=exp,revokedAt=(t-rev*d) if rev else 0,closedAt=(t-clo*d) if clo else 0,status=st)
state=dict(admin=A,
 profiles={H:dict(owner=H,displayName="Olena Kravets",bio="Gno realm developer. Builds small tools for DAOs.",createdAt=t-40*d,updatedAt=t-40*d),
           H2:dict(owner=H2,displayName="Marko",bio="",createdAt=t-10*d,updatedAt=t-10*d)},
 issuers={I:dict(address=I,name="Gnome Tavern Hackathon",website="https://dorahacks.io/hackathon/gnome-tavern",active=True,registeredAt=t-60*d,updatedAt=t-60*d,issued=4),
          I2:dict(address=I2,name="Kyiv Gno Study Group",website="",active=True,registeredAt=t-50*d,updatedAt=t-50*d,issued=2)},
 atts=[att(1,H,I2,"course.completed","Gno Fundamentals","Completed the six-week Gno fundamentals course with all realm exercises.","Active",38,37),
       att(2,H,I,"hackathon.builder","Hackathon Builder","Built and shipped ProofPass during the Gnome Tavern hackathon.","Active",20,19,h="ef048ac4bc4a0de9afbd28e559fedb8b579919696c5a2dc6c9c01a7df8026d2e"),
       att(3,H,I,"dao.contributor","Core Contributor","Reviewed and merged realm changes for the community DAO.","Revoked",15,14,rev=3),
       att(4,H2,I,"hackathon.builder","Hackathon Builder","Shipped a realm for the hackathon.","Active",9,8),
       att(5,H,I,"hackathon.mentor","Mentor","Mentored three teams through their first deployments.","Pending",1),
       att(6,H,I2,"workshop.speaker","Workshop Speaker","Ran the session on avl trees and pagination.","Pending",0)],
 accepted=4,revoked=1,height=40,txs={},
 demo=dict(owner=A,issuer=I,kind="hackathon.builder",entries=[dict(holder=H,message="Shipped it!",at=t-2*d,record=2)]),role="holder")
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
socketserver.TCPServer.allow_reuse_address=True
srv=socketserver.TCPServer(("127.0.0.1",4411),partial(Q,directory=DIST)); threading.Thread(target=srv.serve_forever,daemon=True).start()
shots=[("landing","holder","#/"),("passport","holder","#/passport"),("inbox","holder","#/inbox"),
       ("verify","holder",f"#/verify?subject={H}&issuer={I}&kind=hackathon.builder"),
       ("issuer","issuer","#/issuer"),("admin","admin","#/admin"),("record","holder","#/a/2"),("public","holder",f"#/u/{H2}")]
with sync_playwright() as pw:
    b=launch(pw)
    for w,h,tag in [(1360,900,"d"),(390,844,"m")]:
        for name,role,route in shots:
            if tag=="m" and name in ("record","public"): continue
            st=dict(state,role=role)
            c=b.new_context(viewport={"width":w,"height":h},device_scale_factor=1)
            c.add_init_script(f"try{{localStorage.setItem('proofpass.sandbox.v2',{json.dumps(json.dumps(st))});localStorage.setItem('proofpass.connected','1')}}catch(e){{}}")
            p=c.new_page(); errs=[]; p.on("pageerror",lambda e: errs.append(str(e)))
            p.goto(f"http://127.0.0.1:4411/index.html{route}"); p.wait_for_timeout(3600)
            # sections reveal as they enter the viewport: travel down once, then back up
            hgt = p.evaluate("document.documentElement.scrollHeight")
            for y in range(0, hgt, h // 2):
                p.evaluate(f"window.scrollTo(0, {y})"); p.wait_for_timeout(120)
            p.evaluate("window.scrollTo(0, 0)"); p.wait_for_timeout(1400)
            # the paper grain is a fixed overlay; a full-page capture would only grain the first
            # screen and show a band, so stretch it over the whole page for the picture
            p.add_style_tag(content=".grain{position:absolute!important;bottom:auto!important;height:%dpx}" % p.evaluate("document.documentElement.scrollHeight"))
            p.screenshot(path=f"{OUT}/{tag}-{name}.png",full_page=True)
            if errs: print(name,tag,"ERR",errs)
            c.close()
    b.close()
srv.shutdown(); print("done")
