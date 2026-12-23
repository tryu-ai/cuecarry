"""Optional Playwright round trip with two fresh, independent contexts.
Use Python 3.11+ with Playwright and installed browsers. Does not read or
change your clipboard or use an account. Only the example audio is processed.
"""
import json, os, re, sys, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

HERE=Path(__file__).resolve().parent
EX=HERE.parent/'example'
URL=os.environ.get('BOOKMARK_URL') or (HERE/'index.html').as_uri()
SNAPS=Path(os.environ['BOOKMARK_SHOTS']) if os.environ.get('BOOKMARK_SHOTS') else None
CLIP="""(() => {
  let memory = ''
  window.testText = () => memory
  Object.defineProperty(navigator,'clipboard',{value:{writeText:async v=>{memory=v}},configurable:true})
  window.plays=[]
  const play=AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start=function(...args){
    const result=play.apply(this,args)
    if(this.context instanceof AudioContext){
      const b=this.buffer, track=b.getChannelData(0)
      let energy=0
      for(let i=0;i<track.length;i+=8)energy+=track[i]*track[i]
      window.plays.push([b.duration,energy])
    }
    return result
  }
})()"""
def browser(p,name):
    if name=='chrome':return p.chromium.launch(channel='chrome',args=['--mute-audio'])
    if name=='firefox':return p.firefox.launch(firefox_user_prefs={'media.volume_scale':'0.0'})
    return getattr(p,name).launch()

class Session:
    def __init__(self,p,engine,fragment,width=1070):
        self.name=engine
        self.br=browser(p,engine)
        self.ctx=self.br.new_context(viewport={'width':width,'height':844},locale='en-US',accept_downloads=True,reduced_motion='reduce')
        self.ctx.add_init_script(CLIP)
        self.x=self.ctx.new_page()
        self.errors=[]
        self.requests=[]
        self.x.on('pageerror',lambda e:self.errors.append(str(e)[:150]))
        self.x.on('request',lambda req:self.requests.append(req.url.split('#',1)[0]) if req.url.startswith(('https://','http://')) else None)
        self.x.set_default_timeout(16000)
        self.x.goto(URL+fragment,wait_until='load',timeout=90000)
        self.ctx.set_offline(True)
        self.l=self.x.locator
    def btn(self,key):return self.l('[data-act="'+key+'"]').first
    def hit(self,key):self.btn(key).click()
    def send_file(self,which,file):self.l('#'+which).set_input_files(file)
    def down(self,key,dest):
        with self.x.expect_download()as link:self.hit(key)
        link.value.save_as(dest)
        return dest.read_text('utf-8')
    def snap(self,tag):
        self.l('#title').wait_for()
        assert self.x.evaluate('document.body.scrollWidth<=innerWidth'),(tag,self.name)
        if SNAPS:
            SNAPS.mkdir(parents=True,exist_ok=True)
            self.x.screenshot(path=SNAPS/(self.name+'-'+tag+'.png'),full_page=True)
    def close(self):
        try:
            assert not self.errors,self.errors
            assert self.requests==([URL] if URL.startswith('http') else []),self.requests
        finally:self.br.close()

def send(p,engine,tmp):
    a=Session(p,engine,'#zh')
    try:
        a.l('.demo').wait_for()
        a.snap('example')
        assert a.l('.decktop strong').all_text_contents()==['00:18','00:00.84']
        a.hit('compare')
        expect(a.btn('compare')).to_have_attribute('data-playing','true')
        expect(a.btn('compare')).to_have_attribute('data-playing','false',timeout=13000)
        played=a.x.evaluate('window.plays')
        assert len(played)==2 and all(3.3<duration<3.8 and energy>0 for duration,energy in played),played
        a.hit('step')
        expect(a.btn('demoAfter')).to_be_disabled()
        a.hit('step')
        assert a.l('.decktop strong').all_text_contents()==['00:24.83','00:21.55']
        a.hit('send')
        a.send_file('audio',EX/'before.mp3')
        a.l('#from').fill('00:18')
        a.l('#note').fill('把这句放在开头？')
        a.hit('make')
        a.hit('copyMark')
        content=a.x.evaluate('testText()')
        assert content.startswith('把这句放在开头？\nhttps://tryu-ai.github.io/cuecarry/at/#zh/at1.')
        assert len(content.split('/')[-1])==183
        assert 'before.mp3' not in content
        a.hit('dismiss')
        pristine=a.down('offline',tmp/'empty.html')
        assert '把这句放在开头？' not in pristine and content.split('#zh/')[-1] not in pristine
        offline=a.ctx.new_page()
        offline.goto((tmp/'empty.html').as_uri()+'#en')
        offline.locator('.demo').wait_for(timeout=20000)
        assert offline.locator('.decktop strong').all_text_contents()==['00:18','00:00.84']
        offline.close()
        a.snap('one')
        a.hit('batch')
        a.send_file('notes',EX/'notes.zh.txt')
        expect(a.l('#draft')).to_have_value((EX/'notes.zh.txt').read_text())
        a.hit('make')
        a.l('.results').wait_for()
        assert a.l('.markrow').count()==5
        expect(a.btn('exportNotes')).to_be_disabled()
        a.hit('selectAll')
        a.l('.sendCheck').nth(1).uncheck()
        a.hit('copySheet')
        text_json=a.x.evaluate('testText()')
        a.hit('dismiss')
        limited=json.loads(a.down('exportNotes',tmp/'limited.json'))
        assert limited==json.loads(text_json) and len(limited['items'])==4
        assert all(x['from']!=7500 for x in limited['items'])
        a.l('.sendCheck').nth(1).check()
        a.snap('batch')
        sheet=json.loads(a.down('exportNotes',tmp/'transfer.json'))
        assert sheet['items'][1]['token'] not in text_json and sheet['items'][1]['note'] not in text_json
        assert set(sheet)=={'format','items'} and sheet['format']=='cuecarry-notes/1'
        for row in sheet['items']:
            assert set(row)=={'note','from','token'} and len(row['token'])==183
        return content
    finally:a.close()

def receive(p,engine,tmp,content):
    code='#'+content.split('#')[-1]
    b=Session(p,engine,code,375)
    try:
        expect(b.l('.received strong')).to_contain_text('00:18')
        b.snap('link')
        b.send_file('audio',EX/'after.mp3')
        b.l('.hit').wait_for()
        expect(b.l('.chip')).to_have_text('00:00.84')
        expect(b.btn('exportTimes')).to_be_disabled()
        b.hit('hearAt')
        expect(b.btn('toggle')).to_have_attribute('data-playing','true')
        assert b.x.evaluate('window.plays.length')>=1
        b.hit('choose')
        assert b.down('exportTimes',tmp/'one.txt')=='00:00.840\n'
        b.hit('another')
        assert b.x.evaluate('location.hash')=='#zh'
        b.l('#incoming').fill(content)
        b.hit('read')
        expect(b.l('.hit h3')).to_have_text('把这句放在开头？')
        b.hit('another')
        b.send_file('notes',tmp/'transfer.json')
        b.l('.hit').first.wait_for()
        b.snap('receive')
        assert b.l('.hit').count()==5
        assert b.l('.hold').count()==3
        assert b.l('.hit').nth(1).locator('.chip').count()==0
        ready=b.down('exportTimes',tmp/'two.txt')
        assert ready=='00:12.710 鞋子要留在画面里。\n00:21.550 说到爸爸笑之前，停顿留着。\n',repr(ready)
        labels=b.down('exportLabels',tmp/'labels.txt')
        assert labels=='12.710000\t12.710000\t鞋子要留在画面里。\n21.550000\t21.550000\t说到爸爸笑之前，停顿留着。\n'
        b.hit('choose')
        b.hit('language')
        expect(b.l('.resultHead')).to_contain_text('3 of 5')
        moved=b.down('exportTimes',tmp/'three.txt')
        assert moved=='00:00.840 这句放开头怎么样？\n'+ready
        b.hit('undo')
        expect(b.l('.resultHead')).to_contain_text('2 of 5')
        b.x.set_viewport_size({'width':1120,'height':910})
        b.snap('review')
        b.hit('skip')
        expect(b.l('.resultHead')).to_contain_text('1 of 5')
        b.hit('undo')
        b.hit('editMoment')
        b.l('input.manualTime:visible').fill('01:55')
        b.hit('saveMoment')
        expect(b.l('#news')).to_have_text('This time is outside the recording.')
        b.hit('dismiss')
        b.l('input.manualTime:visible').fill('00:01.550')
        b.hit('saveMoment')
        manual=b.down('exportTimes',tmp/'correction.txt')
        assert manual.startswith('00:01.550 这句放开头怎么样？')
        b.hit('another')
        b.l('#incoming').fill('https://example.org/#bad')
        b.hit('read')
        expect(b.l('#news')).to_be_visible()
        assert b.l('.hit').count()==0
        b.hit('dismiss')
        note='<img src=x> & <svg> plain text'
        b.l('#incoming').fill(note+'\n'+content.split('\n')[1])
        b.hit('read')
        expect(b.l('.hit h3')).to_have_text(note)
        assert not b.l('h3 svg,h3 img').count()
        b.hit('another')
        b.hit('testSheet')
        b.l('.hit').first.wait_for()
        assert b.l('.hit').count()==3
        b.hit('reset')
        assert b.l('.player').count()==0
        b.l('#incoming').fill('bad link')
        b.hit('read')
        b.hit('dismiss')
        b.hit('send')
        b.hit('exampleFile')
        b.l('#note').fill('Can you hear it too?')
        b.hit('make')
        b.x.evaluate("Object.defineProperty(navigator,'clipboard',{value:null})")
        b.hit('copyMark')
        expect(b.l('#manual')).to_be_visible()
        assert b.l('#manual').input_value().startswith('Can you hear it too?')
        b.hit('dismiss')
        b.hit('copyMark')
        expect(b.l('#manual')).to_be_visible()
        b.hit('dismiss')
        # A draft in either tab belongs to the current recording.
        b.x.once('dialog',lambda d:d.dismiss())
        b.send_file('audio',EX/'after.mp3')
        expect(b.l('#note')).to_have_value('Can you hear it too?')
        b.x.once('dialog',lambda d:d.accept())
        b.send_file('audio',EX/'after.mp3')
        expect(b.l('.filename')).to_have_text('after.mp3')
        expect(b.l('#note')).to_have_value('')
        b.hit('batch')
        expect(b.l('#draft')).to_have_value('')
        b.hit('reset')
        print(engine,'five notes, two ready, three held. Playback and export OK.',flush=True)
    finally:b.close()

if __name__=='__main__':
    names=sys.argv[1:]or ['chrome','firefox','webkit']
    with sync_playwright()as p,tempfile.TemporaryDirectory()as f:
        base=Path(f)
        for i,name in enumerate(names):
            text=send(p,name,base)
            receive(p,names[(i+1)%len(names)],base,text)
