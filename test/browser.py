"""Optional smoke test. Python, Playwright and a browser. Uses example files only.
python test/browser.py chromium firefox webkit
Use chrome for local Google Chrome. Set TEST_URL to exercise a deployed copy.
"""
from pathlib import Path
import json
import os
import sys
import tempfile
import zipfile
from playwright.sync_api import sync_playwright

BASE = Path(__file__).resolve().parents[1]
EXAMPLE = BASE / "example"
URL = os.environ.get("TEST_URL", (BASE / "index.html").as_uri())

def run(browser, temp):
    page = browser.new_page(viewport={"width":1280,"height":860}, locale="en-US", accept_downloads=True)
    errors, requests = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda req: requests.append(req.url) if req.url.startswith(("https:","http:")) else None)
    page.set_default_timeout(6500)
    page.goto(URL+"#zh-quote", timeout=30000)
    see = page.locator
    get = page.evaluate
    click = page.click
    def download(selector):
        with page.expect_download() as out:
            click(selector)
        path = temp / out.value.suggested_filename
        out.value.save_as(path)
        return path

    see("#work").wait_for()
    page.context.set_offline(True)
    assert get("query.result.start") == 18000
    assert get("data.demo && seeking")
    assert "00:18" in see("#answer").inner_text()
    for width in (320,360,390,768,900,1280):
        page.set_viewport_size({"width":width,"height":840})
        assert get("document.documentElement.scrollWidth") <= width+1
    page.select_option("#fromCut","0")
    page.fill("#atTime","00:18")
    click("#goTime")
    assert get("query.result.start") == 840
    page.fill("#atTime","00:07.500")
    page.press("#atTime","Enter")
    assert get("query.result.start") is None
    page.fill("#atTime","00:92")
    click("#goTime")
    assert see("#lookError").is_visible()
    click("#returnList")
    assert get("selected().index") == 5
    assert see("#lines button").count() == 8
    for lang in ("en","zh"):
        page.select_option("#language",lang)
        for width in (320,390,660,851,1240):
            page.set_viewport_size({"width":width,"height":840})
            assert get("document.documentElement.scrollWidth") <= width+1
    # The longer comparison includes the previous line and the new opener.
    click("#hearPair")
    page.wait_for_function("() => activeSide===0 && !media[0].paused")
    assert get("media[0].currentTime") < 16
    assert get("comparison.after") == [0,7190]
    click("#hearPair")
    assert get("comparison===null && activeSide===-1 && media.every(m=>m.paused)")
    click("#inspector .compare button:last-child")
    page.wait_for_function("() => activeSide===1 && !media[1].paused && media[1].currentTime>0.3")
    click("#stop")
    # The three captions share times. Moving between them keeps the line.
    page.select_option("#tracks","2")
    assert get("selected().index") == 5
    assert "Casi corté" in see("#inspector .word").inner_text()
    page.select_option("#tracks","0")
    click("[data-filter=review]")
    assert get("selected().index") == 2
    assert not see("#syncTiming").is_checked()
    see("#syncTiming").check()
    assert see("#syncPreview li").count() == 2
    assert "El viernes" in see("#syncPreview").inner_text()
    click("#inspector > .edit-actions button:first-child")
    assert get("data.tracks.map(t=>counts(t.rows).skipped)") == [1,1,1,0,0]
    page.select_option("#tracks","2")
    assert get("selected().index") == 2
    click("#inspector > .edit-actions button:first-child")
    assert get("data.tracks.map(t=>counts(t.rows).skipped)") == [0,0,0,0,0]
    page.select_option("#tracks","0")
    click("[data-filter=review]")
    click("#inspector > .edit-actions button:first-child")
    assert get("current().rows[2].status") == "skipped"
    assert get("data.tracks.map(t=>counts(t.rows).skipped)") == [1,0,0,0,0]
    click("#inspector > .edit-actions button:first-child")
    assert get("counts(current().rows).review") == 1
    # Editing creates an overlap, and reset removes the warning.
    click('#lines button[data-idx="1"]')
    click("#inspector summary")
    page.fill("#inspector details textarea","Proof <img src=x>")
    boxes=see("#inspector details input")
    boxes.first.fill("4.24")
    boxes.last.fill("6.15")
    click("#inspector details .primary")
    assert see("#inspector .warning").is_visible()
    assert see("#inspector img").count()==0
    click("#inspector > .edit-actions button:nth-child(2)")
    assert see("#inspector .warning").count()==0
    click("[data-filter=gaps]")
    click("#inspector summary")
    page.fill("#inspector textarea","new ending")
    click("#inspector details .primary")
    assert get("selected().status") == "added"
    assert "new ending" in download("#draft").read_text(encoding="utf-8")
    click("#inspector > .edit-actions button:first-child")
    assert get("current().rows.length") == 8
    # A malformed file should not replace an existing workspace.
    click("#plus")
    page.set_input_files("#sheets",{"name":"bad.csv","mimeType":"text/csv","buffer":b"Start,Comment\nbad"})
    click("#start")
    see("#loadError").wait_for()
    assert get("data.tracks.length") == 5
    page.set_input_files("#sheets",{"name":"numbers.txt","mimeType":"text/plain",
        "buffer":b"\n".join(("00:18 serial-%s"%i).encode() for i in range(104))})
    click("#start")
    see("#pick").wait_for(state="hidden")
    assert see("#lines button").count()==90
    click("#pager button:last-child")
    assert see("#lines button").count()==14
    page.fill("#searchBox","serial-103")
    assert see("#lines button").count()==1
    assert "serial-103" in see("#inspector .word").inner_text()
    assert "serial-103" in download("#overlay").read_text(encoding="utf-8")
    with zipfile.ZipFile(download("#deliver")) as z:
        assert z.testzip() is None
        meta=json.loads(z.read("summary.json"))
        assert len(meta["tracks"])==6
        assert meta["tracks"][0]["review"]==1
        assert "serial-103" not in z.read("edit-map.json").decode()
        assert all(Path(k).suffix in (".txt",".srt",".vtt",".csv",".json") for k in z.namelist())
    click("#load")
    for selector, filename in (("#before","before.mp3"),("#after","after.mp3")):
        page.set_input_files(selector,EXAMPLE / filename)
    click("#start")
    see("#pick").wait_for(state="hidden")
    assert get("seeking && !data.demo && data.tracks.length===0")
    page.select_option("#fromCut","0")
    page.fill("#atTime","00:18")
    click("#goTime")
    assert get("query.result.start")==840
    assert json.loads(download("#deliver").read_text())["format"]=="cuecarry/1"
    click("#plus")
    page.set_input_files("#sheets",[EXAMPLE / "notes.txt",EXAMPLE / "beach.en.srt"])
    click("#start")
    see("#desk").wait_for()
    assert get("current().rows[0].start")==840
    assert "00:00:00,840" in download("#overlay").read_text()
    assert len(requests) == (1 if URL.startswith("http") else 0), requests
    copy = download("#offline")
    assert "serial-103" not in copy.read_text(encoding="utf-8")
    page.goto(copy.as_uri()+"#en")
    see("#work").wait_for()
    assert get("data.demo && !seeking && selected().start===390")
    assert not errors, errors
    page.close()

if __name__=="__main__":
    with sync_playwright() as p:
        for name in sys.argv[1:] or ["chromium"]:
            b = p.chromium.launch(channel="chrome") if name=="chrome" else getattr(p,name).launch()
            try:
                with tempfile.TemporaryDirectory() as d:
                    run(b,Path(d))
                print(name,"OK")
            finally:
                b.close()
