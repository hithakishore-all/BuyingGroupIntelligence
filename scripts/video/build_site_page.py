#!/usr/bin/env python3
"""Build the live demo page for the portfolio site: the walkthrough video with clickable chapters on top,
and the self-contained cockpit (demo/index.html) underneath as "Try it yourself".

  python3 scripts/video/build_site_page.py <site repo folder>
Writes <site>/buying-group-intelligence/index.html and copies the video and poster to <site>/img/.
Run scripts/video/record.py and `cd app && npm run demo` first.
"""
import html, json, os, shutil, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(HERE, "out")
NAME = "buying-group-intelligence-walkthrough"
# Darker versions of the persona colours, readable on the light page
COLOR = {"Alex": "#3a5bd9", "Buying Group Intelligence": "#7c3aed", "Dev": "#12866b", "GTM Orbit": "#b7791f"}

site = sys.argv[1] if len(sys.argv) > 1 else sys.exit(__doc__)
chapters = json.load(open(os.path.join(OUT, "chapters.json")))
os.makedirs(os.path.join(site, "img"), exist_ok=True)
import subprocess
# Link-preview image (1200x627) from the title card, and a short hover clip for the portfolio card
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", "3", "-i", os.path.join(OUT, NAME + ".mp4"), "-frames:v", "1",
                "-vf", "scale=1200:750,crop=1200:627:0:61", "-q:v", "3", os.path.join(OUT, "buying-group-intelligence-share.jpg")], check=True)
clip_t = next((c["t"] for c in chapters if c["title"] == "Providers only for empty seats"), 40)
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{clip_t:.2f}", "-t", "16", "-i", os.path.join(OUT, NAME + ".mp4"),
                "-vf", "scale=960:600,fps=30,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-movflags", "+faststart", "-an",
                os.path.join(OUT, "buying-group-intelligence.mp4")], check=True)
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{clip_t + 3.5:.2f}", "-i", os.path.join(OUT, NAME + ".mp4"), "-frames:v", "1",
                "-vf", "scale=960:600", "-q:v", "4", os.path.join(OUT, "buying-group-intelligence-poster.jpg")], check=True)
for f in [NAME + ".mp4", NAME + "-poster.jpg", "buying-group-intelligence-share.jpg", "buying-group-intelligence.mp4", "buying-group-intelligence-poster.jpg"]:
    shutil.copyfile(os.path.join(OUT, f), os.path.join(site, "img", f))

def mmss(t): t = max(0, int(t)); return f"{t // 60}:{t % 60:02d}"
items = "".join(
    f'<li><button type="button" data-t="{max(0, c["t"]):.1f}"><span class="wt-time">{mmss(c["t"])}</span>'
    f'<span class="wt-who" style="color:{COLOR.get(c["persona"], "#4a5573")}">{html.escape("BGI" if c["persona"] == "Buying Group Intelligence" else c["persona"])}</span>'
    f'<span class="wt-title">{html.escape(c["title"])}</span></button></li>' for c in chapters)
length = chapters[-1]["t"] + 5

URL = "https://hithakishore-all.github.io/buying-group-intelligence/"
DESC = "Who to contact, and which seats are still empty. A 3-minute captioned walkthrough and a live demo: buying-group coverage, contact data quality and a provider waterfall (ZoomInfo, Demandbase, Apollo, Lusha, Cognism) ordered by deal and region. Fictional data."
meta = f"""<meta name="description" content="{DESC}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Hitha Kishore · AI product portfolio">
<meta property="og:title" content="Buying Group Intelligence · walkthrough and live demo">
<meta property="og:description" content="{DESC}">
<meta property="og:url" content="{URL}">
<meta property="og:image" content="https://hithakishore-all.github.io/img/buying-group-intelligence-share.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="627">
<meta property="og:image:alt" content="Buying Group Intelligence title card: who to contact, and which seats are still empty">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="{URL}">
"""
css = """<style>
.wt { max-width: 1240px; margin: 0 auto; padding: 26px 24px 8px; }
.wt-intro h1 { margin: 0; font-size: 1.7rem; letter-spacing: -.01em; }
.wt-intro p { margin: 6px 0 18px; color: var(--ink-2); max-width: 78ch; }
.wt-intro .wt-links { display: flex; gap: 10px; flex-wrap: wrap; margin: -6px 0 18px; font-size: .9rem; }
.wt-intro .wt-links a { color: var(--primary-2); font-weight: 600; text-decoration: none; }
.wt-grid { display: grid; grid-template-columns: minmax(0, 1.9fr) minmax(260px, 1fr); gap: 18px; align-items: start; }
.wt-vid video { display: block; width: 100%; aspect-ratio: 16 / 10; border-radius: 14px; background: #0e1430; box-shadow: var(--shadow); }
.wt-side { display: grid; gap: 6px; }
.wt-side h2, .wt-try h2 { font-size: 1.1rem; margin: 0; }
.wt-sub { margin: 0; color: var(--ink-3); font-size: .88rem; }
.wt-chapters { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 2px; max-height: 470px; overflow-y: auto; }
.wt-chapters button { width: 100%; text-align: left; display: grid; grid-template-columns: 40px 64px minmax(0, 1fr); gap: 8px; align-items: baseline; border: 0; background: none; border-radius: 8px; padding: 6px 8px; font-size: .88rem; color: var(--ink); cursor: pointer; }
.wt-chapters button:hover { background: var(--line-2); }
.wt-chapters button[aria-current="true"] { background: var(--primary-soft); }
.wt-time { font-size: .78rem; color: var(--ink-3); font-variant-numeric: tabular-nums; }
.wt-who { font-size: .78rem; font-weight: 600; }
.wt-try { margin-top: 24px; padding-top: 16px; border-top: 1px solid var(--line); display: grid; gap: 4px; }
@media (max-width: 900px) { .wt-grid { grid-template-columns: minmax(0, 1fr); } .wt-chapters { max-height: none; } .wt { padding: 18px 16px 4px; } }
</style>
"""
section = f"""<section class="wt" aria-labelledby="wt-h">
  <div class="wt-intro"><h1>Buying Group Intelligence</h1>
    <p>Best for enterprise GTM. Goes beyond contact discovery to buying-group coverage, persona fit and stakeholder gaps. It sits after Account Focus in GTM Orbit: which accounts, why now, then who to contact.</p>
    <div class="wt-links"><a href="https://github.com/hithakishore-all/BuyingGroupIntelligence">Code and docs on GitHub</a><a href="../">All projects</a></div></div>
  <div class="wt-grid">
    <div class="wt-vid"><video id="wt-video" controls playsinline preload="metadata" poster="../img/{NAME}-poster.jpg" src="../img/{NAME}.mp4"></video></div>
    <div class="wt-side">
      <h2 id="wt-h">Watch the walkthrough</h2>
      <p class="wt-sub">The cockpit below, driven end to end, including the hand-off into GTM Orbit. About {mmss(length)}, no sound: captions explain each step. Click a chapter to jump.</p>
      <ol class="wt-chapters" id="wt-chapters">{items}</ol>
    </div>
  </div>
  <div class="wt-try"><h2>Try it yourself</h2><p class="wt-sub">The same cockpit with the same fictional book of 25 accounts. Accept an account, add a provider suggestion, select people and send them to Orbit. Nothing leaves your browser.</p></div>
</section>
"""
script = """<script>
(function () {
  var v = document.getElementById('wt-video'), bs = Array.prototype.slice.call(document.querySelectorAll('#wt-chapters button'));
  bs.forEach(function (b) { b.addEventListener('click', function () { v.currentTime = Number(b.dataset.t) + 0.05; v.play().catch(function () {}); }); });
  v.addEventListener('timeupdate', function () {
    var cur = 0; bs.forEach(function (b, i) { if (v.currentTime >= Number(b.dataset.t)) cur = i; });
    bs.forEach(function (b, i) { b.setAttribute('aria-current', String(i === cur)); });
  });
})();
</script>
"""
page = open(os.path.join(ROOT, "demo", "index.html"), encoding="utf-8").read()
assert page.count("<body>") == 1 and page.count("</body>") == 1 and page.count("</head>") == 1
page = page.replace("</head>", meta + css + "</head>", 1).replace("<body>", "<body>\n" + section, 1).replace("</body>", script + "</body>", 1)
dest = os.path.join(site, "buying-group-intelligence")
os.makedirs(dest, exist_ok=True)
open(os.path.join(dest, "index.html"), "w", encoding="utf-8").write(page)
print("Wrote", os.path.join(dest, "index.html"), f"({len(chapters)} chapters)")
