"""Optional Playwright exercise with the shipped fictional recording.
Run from the project root: python listen/browser.py chrome firefox webkit
Use LISTEN_URL to exercise a deployed copy. No other network request expected.
"""
from pathlib import Path
import json, os, sys, tempfile
from playwright.sync_api import sync_playwright, expect

HERE=Path(__file__).resolve().parent
EXAMPLE=HERE.parent/'example'
URL=os.environ.get('LISTEN_URL',(HERE/'index.html').as_uri())

def run(browser,tmp):
    page=browser.new_page(viewport={'width':1250,'height':840},locale='en-US',accept_downloads=True)
    errors,requests=[],[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda req:requests.append(req.url.split('#')[0]) if req.url.startswith(('http:','https:')) else None)
    page.set_default_timeout(8500)
    loc,click,get=page.locator,page.click,page.evaluate
    def download(selector):
        with page.expect_download() as r:click(selector)
        file=tmp/r.value.suggested_filename
        r.value.save_as(file)
        return file
    page.goto(URL+'#zh',wait_until='load',timeout=90000)
    loc('#generate:enabled').wait_for()
    page.context.set_offline(True)
    assert get('plan.duration')==8400
    assert loc('.entry').count()==2
    assert '十一个夏天' in loc('.entry').first.text_content()
    for lang in ('zh','en','zh'):
        if get('document.documentElement.lang')!=lang:
            click('#language')
            expect(loc('.entry').first).to_contain_text('summer' if lang=='en' else '十一个')
        for w in (320,360,390,416,780,800,960,1320):
            page.set_viewport_size({'width':w,'height':840})
            assert get('document.documentElement.scrollWidth')<=w+1,(lang,w)
    page.set_viewport_size({'width':390,'height':844})
    click('#play')
    expect(loc('#play')).to_have_attribute('aria-label','暂停')
    click('#play')
    click('#generate')
    loc('#finalMedia').wait_for(timeout=40000)
    assert get('document.getElementById("panel").scrollWidth<=document.getElementById("panel").clientWidth+1')
    mp=download('#saveListen')
    assert mp.stat().st_size>10000
    side=download('#keepMap')
    index=json.loads(side.read_text())
    assert index['cards'][1]['start']==17550
    assert index['cards'][1]['at']==4100
    click('#x')
    click('#replies')
    click('#sampleAnswers')
    click('#reviewReplies')
    assert '00:00:17.550 #02 把这句留在最后吧。' in loc('#placedText').text_content()
    click('#x')
    click('#fromText')
    page.set_input_files('#noteFile',str(EXAMPLE/'beach.zh.srt'))
    expect(loc('.timingRow')).to_have_count(8)
    loc('.timingRow').nth(2).locator('button').click()
    assert loc('#fromAt').input_value()=='00:07.000'
    assert loc('#ask').input_value()==''
    click('#fromAtEarlier')
    click('#toAtLater')
    assert loc('#fromAt').input_value()=='00:06.500'
    click('#fromAtLater')
    click('#toAtEarlier')
    assert loc('#fromAt').input_value()=='00:07.000'
    assert get('document.getElementById("body").scrollWidth<=document.getElementById("body").clientWidth+1')
    page.fill('#fromAt','14')
    click('#applyCut')
    loc('#panelAlert:visible').wait_for()
    page.fill('#fromAt','7')
    click('#reviewCut')
    loc('#reviewAudio:visible').wait_for()
    page.fill('#ask','EXAMPLE_000_LABEL')
    click('#applyCut')
    expect(loc('.entry')).to_have_count(3)
    loc('.lineActions').last.locator('button').nth(1).click()
    expect(loc('.entry').nth(1)).to_contain_text('EXAMPLE_000_LABEL')
    loc('.entry').nth(1).locator('.delete').click()
    expect(loc('.entry')).to_have_count(2)
    click('#mainAlert button')
    expect(loc('.entry')).to_have_count(3)
    offline=download('#offline')
    assert b'EXAMPLE_000_LABEL' not in offline.read_bytes()
    page.set_input_files('#mediaFile',str(EXAMPLE/'after.mp3'))
    click('#actions .primary')
    loc('#addFirst:visible').wait_for()
    assert not get('plan') and loc('.entry').count()==0
    click('#fromText')
    page.fill('#pasteList','00:03.840 --> 00:07.440 EXAMPLE_PRIVATE_NOTE\n17.44–20.52 second')
    click('#readList')
    loc('.timingRow').first.locator('button').click()
    click('#applyCut')
    expect(loc('.entry')).to_have_count(1)
    assert 'EXAMPLE_PRIVATE_NOTE' not in loc('.entry').first.inner_text()
    assert get('plan.cards[0].question')==''
    assert get('plan.cards[0].start')==3840

    page.goto(offline.as_uri()+'#en',timeout=25000)
    loc('#generate:enabled').wait_for()
    assert get('document.documentElement.lang')=='en'
    assert get('plan.duration')==8400
    click('#replies')
    if mp.suffix in ('.webm','.mp4'):
        page.set_input_files('#oldCopy',str(mp))
        expect(loc('#body')).to_contain_text('Recovered the times')
    else:
        page.set_input_files('#loadMap',str(side))
        expect(loc('#body')).to_contain_text('Opened a saved map')
    page.fill('#replyText','1 Red\n1 Blue')
    click('#place')
    expect(loc('#panelAlert')).to_contain_text('twice')
    assert not any(e.input_value() for e in loc('.replyField input').all())
    page.fill('#replyText','2 Keep at end.\n1 Yes.')
    click('#place')
    click('#reviewReplies')
    txt=download('#saveReplies')
    lab=download('#saveLabels')
    assert txt.read_text()=='00:00:00.400 #01 Yes.\n00:00:17.550 #02 Keep at end.\n'
    assert lab.read_text().splitlines()[1]=='17.550\t20.700\t#02 Keep at end.'
    click('#x')
    click('#replies')
    assert loc('.replyField input').nth(1).input_value()=='Keep at end.'
    click('#x')
    # Force the common no-video path. Keep the question text separately.
    get("format='wav';updateGenerate()")
    click('#generate')
    expect(loc('#messageText')).to_contain_text('Could we open with this line?')
    wave=download('#saveListen')
    assert wave.suffix=='.wav' and wave.read_bytes()[:4]==b'RIFF'
    assert not b'Could we open' in wave.read_bytes()
    click('#x')
    assert requests==([URL] if URL.startswith(('http:','https:')) else []),requests
    assert not errors,errors[:2]
    page.close()
    return mp.suffix

if __name__=='__main__':
    with sync_playwright() as p:
        for name in sys.argv[1:] or ['chromium']:
            b=p.chromium.launch(channel='chrome',args=['--mute-audio']) if name=='chrome' else getattr(p,name).launch()
            try:
                with tempfile.TemporaryDirectory() as tmp:
                    print(name,run(b,Path(tmp)),'ok',flush=True)
            finally:b.close()
