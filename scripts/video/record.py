#!/usr/bin/env python3
"""Record the captioned Buying Group Intelligence walkthrough from the real app.

  make video                 (or: python3 scripts/video/record.py)
Starts the app offline on a free port, drives it with Playwright, captures the Chrome screencast,
and encodes scripts/video/out/buying-group-intelligence-walkthrough.mp4 plus a poster and chapters.json.
Optional: BGI_ORBIT_DIR=<GTM Orbit's orbit/ folder> makes the hand-off real and films Orbit picking it up.
Needs: pip install playwright && playwright install chromium; ffmpeg on the PATH.
"""
import asyncio, base64, json, os, shutil, socket, subprocess, sys, time, urllib.request
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(HERE, "out")
FRAMES = os.path.join(OUT, "frames")
NAME = "buying-group-intelligence-walkthrough"
W, H = 1280, 800

ALEX = ("Alex", "enterprise AE", "#6f8cff")
BGI = ("Buying Group Intelligence", "the engine", "#b18cff")
DEV = ("Dev", "RevOps", "#34c79a")
ORBIT = ("GTM Orbit", "outreach agents", "#f5c26b")
TOTAL = 21

def free_port():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p

def wait_up(url):
    for _ in range(60):
        try: urllib.request.urlopen(url); return
        except Exception: time.sleep(0.25)
    sys.exit("server did not start: " + url)

def post(url):
    urllib.request.urlopen(urllib.request.Request(url, data=b"{}", headers={"content-type": "application/json"}, method="POST"))

class Recorder:
    def __init__(self):
        self.frames, self.chapters, self.n, self.t0 = [], [], 0, None
    async def start(self, page):
        self.cdp = await page.context.new_cdp_session(page)
        self.cdp.on("Page.screencastFrame", self.on_frame)
        await self.cdp.send("Page.startScreencast", {"format": "jpeg", "quality": 92, "maxWidth": W, "maxHeight": H})
    def on_frame(self, ev):
        now = time.monotonic()
        if self.t0 is None: self.t0 = now
        self.n += 1
        path = os.path.join(FRAMES, f"{self.n:06d}.jpg")
        with open(path, "wb") as f: f.write(base64.b64decode(ev["data"]))
        self.frames.append((now - self.t0, path))
        asyncio.ensure_future(self.cdp.send("Page.screencastFrameAck", {"sessionId": ev["sessionId"]}))
    async def stop(self):
        await self.cdp.send("Page.stopScreencast"); self.end = time.monotonic() - self.t0
    def now(self): return round(time.monotonic() - (self.t0 or time.monotonic()), 2)
    def mark(self, title, persona):
        self.chapters.append({"t": self.now(), "title": title, "persona": persona[0], "role": persona[1], "color": persona[2]})

async def main():
    shutil.rmtree(OUT, ignore_errors=True); os.makedirs(FRAMES)
    env = dict(os.environ, SLACK_BOT_TOKEN="", SLACK_APP_TOKEN="", DATABASE_URL="")
    orbit_dir = os.environ.get("BGI_ORBIT_DIR"); orbit = None; orbit_base = None
    if orbit_dir:
        oport = free_port(); orbit_base = f"http://127.0.0.1:{oport}"
        orbit = subprocess.Popen(["node", "server.js", "--offline"], cwd=orbit_dir, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                 env={**os.environ, "ORBIT_PORT": str(oport), "SLACK_BOT_TOKEN": "", "SLACK_APP_TOKEN": ""})
        wait_up(orbit_base + "/api/health")
        try: post(orbit_base + "/api/reset")
        except Exception: pass
        env["ORBIT_URL"] = orbit_base
    else:
        env["ORBIT_HANDOFF"] = "off"
    port = free_port()
    while orbit_base and orbit_base.endswith(str(port)): port = free_port()
    server = subprocess.Popen(["node", os.path.join(ROOT, "app", "server.js"), "--offline", "--no-slack", f"--port={port}"], stdout=subprocess.DEVNULL, env=env)
    base = f"http://127.0.0.1:{port}"
    wait_up(base + "/api/health"); post(base + "/api/reset")
    rec = Recorder(); step = [0]
    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch()
            ctx = await browser.new_context(viewport={"width": W, "height": H}, device_scale_factor=1, color_scheme="light")
            await ctx.add_init_script(path=os.path.join(HERE, "overlay.js"))
            page = await ctx.new_page()
            await page.goto(base + "/#GTM-0024"); await page.wait_for_load_state("networkidle"); await page.wait_for_timeout(900)
            fw = lambda js, *a: page.evaluate(js, *a)

            async def cap(persona, title, body):
                step[0] += 1
                rec.mark(title, persona)
                await fw("c => window.__fw.cap(c)", {"color": persona[2], "meta": f"{step[0]:02d} / {TOTAL} · {persona[0]} · {persona[1]}", "title": title, "body": body})
                await page.wait_for_timeout(700)
            async def to(loc):
                await loc.scroll_into_view_if_needed(); await page.wait_for_timeout(250)
                b = await loc.bounding_box()
                x = b["x"] + (b["width"] / 2 if b["width"] < 160 else 60); y = b["y"] + min(b["height"] / 2, 22)
                await fw("([x, y]) => window.__fw.cur(x, y)", [x, y]); await page.wait_for_timeout(850)
                return x, y
            async def click(loc, settle=900):
                x, y = await to(loc)
                await fw("([x, y]) => window.__fw.ripple(x, y)", [x, y]); await page.wait_for_timeout(250)
                await loc.click(); await page.wait_for_load_state("networkidle"); await page.wait_for_timeout(settle)
            async def settled():
                # wait until the detail panel (the app's scroll container) has stopped moving
                await page.wait_for_function("() => new Promise(r => { const d = document.getElementById('detail'); const a = d ? d.scrollTop : 0, b = scrollY; setTimeout(() => r(Math.abs((d ? d.scrollTop : 0) - a) < 1 && Math.abs(scrollY - b) < 1), 160); })", timeout=6000)
            async def show(loc, label, secs, top=140, scroll=True):
                if scroll:
                    await loc.evaluate("""(e, top) => { const r = e.getBoundingClientRect(); const d = e.closest('#detail');
                      if (r.top < top || r.bottom > innerHeight - 220) { if (d) d.scrollTo({ top: d.scrollTop + r.top - top, behavior: 'smooth' }); else window.scrollTo({ top: scrollY + r.top - top, behavior: 'smooth' }); } }""", top)
                    await page.wait_for_timeout(300)
                await settled(); await page.wait_for_timeout(150)
                b = await loc.bounding_box()
                await fw("([r, l]) => window.__fw.hl(r, l)", [b, label])
                await page.wait_for_timeout(int(secs * 1000))
            async def show_rect(js, label, secs):
                b = await fw(js)
                await fw("([r, l]) => window.__fw.hl(r, l)", [b, label]); await page.wait_for_timeout(int(secs * 1000))
            async def nohl(): await fw("() => window.__fw.nohl()")
            async def top_of_detail(): await fw("() => document.getElementById('detail').scrollTo({ top: 0, behavior: 'smooth' })"); await page.wait_for_timeout(700)
            person = lambda pid: page.locator(f'.person[data-id="{pid}"]')

            await rec.start(page)
            rec.mark("What Buying Group Intelligence is", BGI)
            await fw("c => window.__fw.card(c)", {"logo": "GTM Orbit", "title": "Buying Group Intelligence", "tag": "Who to contact, and which seats are still empty.",
                "one": "The layer after Account Focus. It maps the buying group a deal needs, checks every contact before trusting it, and fills empty seats from providers by region. The seller decides.",
                "small": "NO SOUND · ALL DATA IS FICTIONAL · PROVIDER RESULTS ARE SAMPLE DATA"})
            await page.wait_for_timeout(5600)
            await fw("() => window.__fw.nocard()"); await page.wait_for_timeout(900)

            # 1 picks
            await cap(ALEX, "Five picks from Account Focus", "Account Focus ranked Alex's book this morning. Keystone is #1 and already accepted, so its buying group is open.")
            await show_rect("() => { const e = [...document.querySelectorAll('#accounts li.acct')].slice(0, 5); const a = e[0].getBoundingClientRect(), z = e[4].getBoundingClientRect(); return { x: a.x, y: a.y, width: a.width, height: z.bottom - a.y }; }", "Today's five", 4.2)
            # 2 the chain
            await cap(BGI, "One product per decision", "GTM Orbit holds the shared data. Account Focus picks the accounts. This layer answers who to contact. Orbit executes, with Alex's approval.")
            await show(page.locator(".suite"), "GTM Orbit › Account Focus › BGI › Orbit", 5.0, scroll=False)
            # 3 why now
            await nohl()
            await cap(ALEX, "Why now, with evidence", "The reason travels with its evidence IDs: the new CFO said budget is set aside for Q1 on the Nov 4 call.")
            await show(page.locator("#s2"), "Why now · 3 sources", 4.6)
            # 4 readiness
            await nohl()
            await cap(BGI, "Four roles said 88. Seven seats say 50.", "An enterprise new-logo deal needs seven seats. Three are engaged, one is reachable and three are empty, so readiness is 50.")
            await show(page.locator("#s3 .ready"), "Readiness 50 · was 88", 5.2)
            # 5 data quality
            await nohl()
            await cap(BGI, "Can the data be trusted?", "Every record is checked before it is scored. 80% were verified in the last 90 days; a shared inbox is blocked, a duplicate merged, one record is stale.")
            await show(page.locator("#quality"), "80% fresh · 4 checks", 5.8)
            # 6 seats
            await nohl()
            await cap(BGI, "Seven seats, three empty", "Each tile is a seat the deal needs, coloured by role. End-user lead, procurement and security are missing.")
            await show(page.locator(".seats"), "3 empty seats", 4.4)
            # 7 waterfall
            await nohl()
            proc = page.locator(".gapcard").nth(1)
            await cap(BGI, "Providers only for empty seats", "ZoomInfo returned a catch-all email, so the search kept going. Demandbase verified Priya Raman. The first verified match stops it. Sample provider data.")
            await show(proc, "ZoomInfo: catch-all › Demandbase: verified", 6.2)
            # 8 add
            await nohl()
            await cap(ALEX, "The seller adds, not the tool", "A suggestion never changes readiness and nobody is contacted until Alex adds them. Alex adds Priya.")
            await click(page.locator('.suggestion[data-id="PRV-demandbase-priya-raman"] [data-act=add]'), settle=1300)
            await show(page.locator('.suggestion[data-id="PRV-demandbase-priya-raman"]'), "Added · readiness still 50", 3.8)
            # 9 no match
            await nohl()
            await cap(BGI, "No match costs nothing", "None of the three providers has a security lead, so no credits are spent. The seat stays a named gap: ask Luis Ortega, the warm champion.")
            await show(page.locator(".gapcard").nth(2), "No match · 0 credits", 4.8)
            # 10 who first
            await nohl()
            await cap(ALEX, "Who to reach first", "Up to four people, in order. Every reason cites a CRM record, a call or a news item; an uncited sentence was removed.")
            await click(person("003ORB000000082AAA").locator("details summary"), settle=600)
            await show(person("003ORB000000082AAA"), "Luis Ortega · keep warm · 3 cited reasons", 5.2)
            # 11 stale
            await nohl()
            await cap(BGI, "Stale data gets a step, not a send", "Renee Albright was last verified in March. She is still recommended, with Re-verify before sending.")
            await show(person("003ORB000000088AAA").locator(".found"), "Verified Mar 30 · re-verify", 4.6)
            # 12 select
            await nohl()
            await cap(ALEX, "Pick who to work this week", "Alex selects Luis and Dana. With Priya, three people go into Keystone's plan.")
            await click(person("003ORB000000082AAA").locator("[data-act=select]"), settle=1100)
            await click(person("003ORB000000081AAA").locator("[data-act=select]"), settle=1100)
            await show(page.locator("#s4 .plan"), "3 selected", 3.8)
            # 13 northstar: the CRM opt-out wins
            await nohl()
            await cap(BGI, "The CRM opt-out wins", "Northstar is hot, but readiness is 21. ZoomInfo returned Morgan Ellis, who opted out in the CRM, so that record is ignored. Demandbase found Avery Brooks.")
            await click(page.locator('li.acct[data-key="GTM-0001"]'), settle=1000)
            avery = page.locator('.gapcard:has(.suggestion[data-id="PRV-demandbase-avery-brooks"])')
            await show(avery, "ZoomInfo: opted out in CRM › Demandbase: verified", 6.0)
            await nohl()
            await click(avery.locator("[data-act=add]"), settle=1200)
            await click(page.locator('.suggestion[data-id="PRV-zoominfo-grace-liu"] [data-act=add]'), settle=1200)
            await click(person("003ORB000000001AAA").locator("[data-act=select]"), settle=1100)
            # 14 send
            await cap(ALEX, "Execute through GTM Orbit", "Send to Orbit hands over the people, the why now, allowed channels and every evidence ID. Orbit drafts; nothing reaches a buyer yet.")
            await show(page.locator("#s4 .plan"), "Riley, Avery and Grace selected", 3.4)
            await nohl()
            await click(page.locator("#s5 [data-act=orbit]"), settle=1500)
            await show(page.locator("#s5 .note"), "Hand-off · Orbit run started" if orbit_base else "Hand-off saved", 4.0)
            await nohl()
            # 15 orbit
            if orbit_base:
                for _ in range(80):
                    flows = json.loads(urllib.request.urlopen(orbit_base + "/api/flows").read() or b"[]")
                    if any(f.get("ACCOUNT_KEY") == "GTM-0001" and f.get("STATE") == "awaiting_ae" for f in flows): break
                    await page.wait_for_timeout(250)
                await fw("() => window.__fw.nocap()")
                await page.goto(orbit_base + "/#GTM-0001"); await page.wait_for_load_state("networkidle"); await page.wait_for_timeout(1000)
                await cap(ORBIT, "Orbit picks it up", "In GTM Orbit, the Northstar brief has run Discover, Research, Compose and Validate. It stops for Alex's approval.")
                await show(page.locator("#workspace .orbit-wrap"), "Brief ready · waiting for Alex", 5.2, top=140)
                await nohl()
                await fw("() => window.__fw.nocap()")
                await page.goto(base + "/#GTM-0001"); await page.wait_for_load_state("networkidle"); await page.wait_for_timeout(900)
            else:
                await cap(ORBIT, "Orbit picks it up", "With GTM Orbit running, the brief runs Discover, Research, Compose and Validate, then waits for Alex's approval.")
                await page.wait_for_timeout(3000)
            # 15 gate
            await cap(ALEX, "Nothing opens until Alex accepts", "Juniper Ridge is an exploration pick. Its buying group stays closed until Alex accepts the account.")
            await click(page.locator('li.acct[data-key="GTM-0002"]'), settle=1000)
            await show(page.locator("#s3"), "Locked · needs your call", 3.4)
            await nohl(); await top_of_detail()
            await click(page.locator('#s1 [data-act=accept]'), settle=1300)
            # 16 emea
            await cap(BGI, "A UK account routes to Lusha", "Juniper Ridge is in the UK, so empty seats go to Lusha, then Cognism. The IT director is only a catch-all match: flagged for one-to-one outreach.")
            await show(page.locator('.gapcard:has(.suggestion[data-id="PRV-cognism-aisha-rahman"])'), "Lusha: no match › Cognism: catch-all", 6.0)
            # 17b smaller deal: Apollo first
            await nohl()
            await cap(BGI, "Smaller deals start with Apollo", "Bayview is mid-market, so the lowest-cost provider goes first. Apollo finds a verified champion, Elena Ruiz, for 1 credit. ZoomInfo and Demandbase are never called.")
            await top_of_detail()
            await click(page.locator('li.acct[data-key="GTM-0018"]'), settle=1000)
            await click(page.locator('#s1 [data-act=accept]'), settle=1300)
            elena = page.locator('.gapcard:has(.suggestion[data-id="PRV-apollo-elena-ruiz"])')
            await show(elena, "Apollo: verified match · 1 cr · search stops", 6.0)
            await nohl()
            await cap(ALEX, "Add the Apollo match", "Alex adds Elena to the buying group. The hand-off will say she came from Apollo, with a verified email.")
            await click(page.locator('.suggestion[data-id="PRV-apollo-elena-ruiz"] [data-act=add]'), settle=1300)
            await show(page.locator('.suggestion[data-id="PRV-apollo-elena-ruiz"]'), "Elena Ruiz · from Apollo · added", 3.6)
            await nohl()
            await cap(BGI, "Premium data only on a miss", "Apollo has no second champion, so only then does ZoomInfo run. Bayview fills two seats for 4 credits, 2 per filled seat.")
            await show(page.locator(".gapcard").nth(1), "Apollo: no match › ZoomInfo: verified · 3 cr", 5.2)
            # 17 revops
            await nohl()
            await cap(DEV, "Rules RevOps can read", "Where each person comes from, and the rules every source follows: CRM first, providers only for empty seats in an order set by deal size and region, opt-outs always win.")
            x, y = await to(page.locator("#sources-btn"))
            await fw("([x, y]) => window.__fw.ripple(x, y)", [x, y]); await page.wait_for_timeout(250)
            # non-modal, so the caption and highlight stay above it
            await fw("() => { const d = document.getElementById('sources'); d.style.position = 'fixed'; d.style.top = '64px'; d.style.margin = '0 auto'; d.style.zIndex = '1000'; d.style.maxHeight = '660px'; d.style.overflowY = 'auto'; d.show(); }")
            await page.wait_for_timeout(700)
            await fw("() => document.querySelectorAll('#sources tbody tr')[6].scrollIntoView({ block: 'center', behavior: 'smooth' })"); await page.wait_for_timeout(1400)
            await show_rect("() => { const r = [...document.querySelectorAll('#sources tbody tr')]; const a = r[5].getBoundingClientRect(), z = r[7].getBoundingClientRect(); return { x: a.x, y: a.y, width: a.width, height: z.bottom - a.y }; }", "Provider order by deal and region", 5.0)
            await nohl()
            await fw("() => { const d = document.getElementById('sources'); d.scrollTo({ top: d.scrollHeight, behavior: 'smooth' }); }"); await page.wait_for_timeout(1400)
            await show(page.locator("#sources .dlg-rules"), "The same rules for every source", 5.2, scroll=False)
            # closing card
            await nohl(); await fw("() => window.__fw.nocap()")
            rec.mark("Where to try it", BGI)
            await fw("c => window.__fw.card(c)", {"logo": "GTM Orbit", "title": "Buying Group Intelligence", "tag": "Try it: hithakishore-all.github.io/buying-group-intelligence",
                "one": "Code and docs: github.com/hithakishore-all/BuyingGroupIntelligence",
                "small": "FICTIONAL DATA · 28 AUTOMATED TESTS · RUNS OFFLINE WITH ONE COMMAND"})
            await page.wait_for_timeout(5200)
            await rec.stop()
            await browser.close()
    finally:
        server.terminate()
        if orbit: orbit.terminate()
    with open(os.path.join(OUT, "chapters.json"), "w") as f: json.dump(rec.chapters, f, indent=1)
    with open(os.path.join(OUT, "timeline.json"), "w") as f: json.dump({"frames": [[round(t, 3), os.path.basename(p)] for t, p in rec.frames], "end": rec.end}, f)
    encode(rec)

def encode(rec):
    lines = ["ffconcat version 1.0"]
    fr = rec.frames
    for i, (t, path) in enumerate(fr):
        nxt = fr[i + 1][0] if i + 1 < len(fr) else rec.end
        lines += [f"file '{path}'", f"duration {max(0.001, nxt - t):.4f}"]
    lines.append(f"file '{fr[-1][1]}'")
    lst = os.path.join(OUT, "frames.ffconcat")
    open(lst, "w").write("\n".join(lines) + "\n")
    part = os.path.join(OUT, NAME + ".part.mp4")
    final = os.path.join(OUT, NAME + ".mp4")
    r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lst, "-vf", "fps=30,format=yuv420p",
                        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-movflags", "+faststart", "-an", part])
    if r.returncode != 0: sys.exit("ffmpeg failed")
    os.replace(part, final)
    poster_t = next((c["t"] + 3 for c in rec.chapters if c["title"] == "Providers only for empty seats"), 20)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{poster_t:.2f}", "-i", final, "-frames:v", "1", "-q:v", "3", os.path.join(OUT, NAME + "-poster.jpg")])
    print(f"Wrote {final} ({os.path.getsize(final) / 1e6:.1f} MB, {rec.end:.0f} s, {len(rec.chapters)} chapters)")

if __name__ == "__main__":
    asyncio.run(main())
