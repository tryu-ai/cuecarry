"""A reply arrives after the producer has closed the editor.
Only the fictional sample is used. No network other than an optional TEST_URL.
Run python listen/handoff.py chrome firefox webkit
"""
import json,os,sys,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright,expect

ROOT=Path(__file__).resolve().parents[1]
DEMO=ROOT/'example'
URL=os.getenv("TEST_URL",(ROOT/'index.html').as_uri())

def run(b,tmp):
    p=b.new_page(accept_downloads=True,viewport={'width':390,'height':844})
    p.set_default_timeout(11000)
    errors,requests=[],[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('request',lambda r:requests.append(r.url.split('#')[0]) if r.url.startswith(('http:','https:')) else None)
    loc,click,get=p.locator,p.click,p.evaluate
    f=p.frame_locator('#listenDesk').locator
    def save(button,suffix=''):
        with p.expect_download() as r:button.click()
        path=tmp/(suffix+r.value.suggested_filename)
        r.value.save_as(path)
        return path

    p.goto(URL+'#zh',timeout=100000)
    loc('#requestListen').wait_for()
    p.context.set_offline(True)
    assert get('selected().cue.start')==17550
    click('#requestListen')
    expect(f('#fromAt')).to_have_value('00:17.550')
    expect(f('#ask')).to_have_value('')
    f('#ask').fill('DEMO_PRIVATE_CHOICE')
    f('#applyCut').click()
    f('#generate:enabled').wait_for()
    click('#deskReturn')
    expect(loc('#listening')).not_to_be_visible()
    assert get('selected().cue.start')==17550
    p.select_option('#tracks',get("String(data.tracks.findIndex(t=>t.name==='notes.zh.txt'))"))
    expect(loc('#inspector .word')).to_contain_text('开头')
    click('#requestListen')
    expect(f('#fromAt')).to_have_value('00:16.000')
    expect(f('#anchor')).to_have_value('00:18.000')
    f('#fromAtEarlier').click()
    f('#fromAt').fill('19')
    f('#applyCut').click()
    expect(f('#panelAlert')).to_contain_text('落点')
    f('#fromAt').fill('15.5')
    f('#ask').fill('这句适合做开场吗？')
    f('#applyCut').click()
    expect(f('.entry')).to_have_count(2)
    for w in (320,390,768,1280):
        p.set_viewport_size({'width':w,'height':844})
        assert f('#tray').evaluate('e=>e.ownerDocument.documentElement.scrollWidth<=e.ownerDocument.documentElement.clientWidth+1')
    f('#generate').click()
    f('#saveListen').wait_for(timeout=45000)
    mp=save(f('#saveListen'))
    backup=save(f('#keepMap'))
    assert json.loads(backup.read_bytes())['cards'][1]['anchor']==18000
    f('#x').click()
    standalone=save(f('#offline'))
    f('#replies').click()
    f('#replyText').fill('1 Sample answer')
    f('#place').click()
    f('#reviewReplies').click()
    f('#sendBack').click()
    assert get('[current().name,selected().cue.start,selected().start]')==['replies.txt',17550,390]
    local=save(loc('#offline'))
    for copy in (standalone,local):
        assert 'DEMO_PRIVATE_CHOICE' not in copy.read_text(encoding='utf8')
        assert 'Sample answer' not in copy.read_text(encoding='utf8')

    # New session. Use a freshly chosen pair, with no old notes and no audio sent to the recipient.
    p.goto(local.as_uri()+'#en',timeout=30000)
    loc('#requestListen').wait_for()
    click('#load')
    p.set_input_files('#before',DEMO/'before.mp3')
    p.set_input_files('#after',DEMO/'after.mp3')
    click('#start')
    expect(loc('#pick')).not_to_be_visible(timeout=20000)
    assert get('seeking && !current()')
    click('#deskListen')
    f('#replies:enabled').click()
    if mp.suffix in ('.mp4','.webm'):
        f('#oldCopy').set_input_files(mp)
        expect(f('#body')).to_contain_text('Recovered')
    else:
        f('#loadMap').set_input_files(backup)
        expect(f('#body')).to_contain_text('Opened a saved map')
    f('#replyText').fill('2 End the piece here.')
    f('#place').click()
    f('#reviewReplies').click()
    expect(f('#placedText')).to_contain_text('00:00:18.000 #02 End the piece here.')
    dialogs=[]
    def answer(d):
        dialogs.append(d.message)
        if len(dialogs)==1:d.dismiss()
        else:d.accept()
    p.on('dialog',answer)
    f('#sendBack').click()
    assert len(dialogs)==1 and 'before.mp3' in dialogs[0]
    assert get('!current()')
    f('#sendBack').click()
    assert len(dialogs)==2
    assert get('[current().cues.length,selected().cue.start,selected().start]')==[1,18000,840]
    assert '00:00:00,840' in save(loc('#overlay')).read_text(encoding='utf8')
    assert requests==([URL] if URL.startswith('http') else []),requests
    assert not errors,errors[:1]
    p.close()
    return mp.suffix

if __name__=='__main__':
    with sync_playwright() as pw:
        for name in sys.argv[1:] or ['chromium']:
            b=pw.chromium.launch(channel='chrome',args=['--mute-audio']) if name=='chrome' else getattr(pw,name).launch()
            try:
                with tempfile.TemporaryDirectory() as temp:
                    print(name,run(b,Path(temp)),'17.550 > 0.390, 18.000 > 0.840',flush=True)
            finally:b.close()
