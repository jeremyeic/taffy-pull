"""Every screen at once, for looking at: look.py [names]  ->  shots/<name>.png and shots/sheet.png"""
import sys; sys.path.insert(0, 'tests')
from PIL import Image
from shot import shoot
go = "UI.P.level=1;UI.acts.startsolo();"
# play on by itself for a while: both seats computer-driven, without waiting for real time
RUN = "const S=UI.S;let now=Date.now()+4000;S.match.sa-=4000;const n=%d;for(let i=0;i<n;i++){const s=S.live;if(i%%22==0){const q=BOT.choose(s,0,2,Math.random);q&&E.step&&S.act(0,q);}UI.step(Date.now());S.match.sa-=33.4;}"
fast = lambda n: RUN % n
duo = "UI.P.tws=false;UI.acts.startduo();"
J = {'home': (393, 852, [('', 900)]), 'solo': (393, 852, [("UI.acts.solo()", 500)]), 'play': (393, 852, [(go, 300), (fast(700), 350)]), 'intro': (393, 852, [(go, 500)]), 'end': (393, 852, [(go, 300), ("UI.S.live.score[0]=4;UI.S.live.goal=[1,5];" + fast(3000), 2200)]),
     'online': (393, 852, [("UI.acts.online()", 500)]), 'lobby': (393, 852, [("UI.connectTest&&0;UI.acts.online();document.querySelector('[data-act=host]').click()", 900)]), 'duo0': (393, 852, [("UI.acts.duo()", 500)]), 'duo': (393, 852, [(duo, 300), (fast(500), 300)]),
     'learn': (393, 852, [("UI.acts.learn()", 700)]), 'learn4': (393, 660, [("UI.acts.learn();UI.lessonStep(3)", 900)]), 'guide': (393, 852, [("UI.acts.guide()", 600)]), 'settings': (393, 660, [("UI.acts.settings()", 600)]), 'pause': (393, 660, [(go, 4200), ("UI.acts.pause()", 500)]),
     'small': (360, 560, [(go, 300), (fast(400), 300)]), 'homesmall': (360, 560, [('', 700)]), 'side': (852, 393, [(go, 300), (fast(500), 300)]), 'homeside': (852, 393, [('', 700)]), 'ipad': (820, 1180, [(go, 300), (fast(500), 300)]), 'ipadside': (1180, 820, [(duo, 300), (fast(500), 300)])}
names = sys.argv[1:] or list(J)
if __name__ == '__main__':
    shoot([(f'shots/{n}.png', *J[n]) for n in names], scale=2)
    H = 760; a = [Image.open(f'shots/{n}.png').convert('RGB') for n in names]; a = [i.resize((i.width * H // i.height, H)) if i.height > i.width else i.resize((760, i.height * 760 // i.width)) for i in a]
    rows, row, x = [], [], 0
    for i in a:
        if x + i.width > 2000: rows.append(row); row, x = [], 0
        row.append(i); x += i.width + 16
    rows.append(row); s = Image.new('RGB', (2000, sum(max(i.height for i in r) + 16 for r in rows)), '#777'); y = 0
    for r in rows:
        x = 0
        for i in r: s.paste(i, (x, y)); x += i.width + 16
        y += max(i.height for i in r) + 16
    s.save('shots/sheet.png'); print(s.size)
