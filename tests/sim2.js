// Chạy: node tests/sim2.js  (giả lập 1 trận thả quân ngẫu nhiên)
const { Match } = require('../server/game.js');
const { CARDS } = require('../shared/cards.js');
const C = require('../shared/config.js');
let ended=null; const ev={};
const m = new Match({ slots:{blue_cmd:'a',red_cmd:'b'}, onSnapshot(){}, onEvent(e){ev[e.e+(e.reason?':'+e.reason:'')]=(ev[e.e+(e.reason?':'+e.reason:'')]||0)+1}, onEnd(r){ended=r} });
const dt=0.05; let maxUnits=0, snapBytes=0, n=0;
const origErr = console.error; console.error=(...a)=>{origErr(...a); process.exit(1)};
while(!ended){
  for (const team of ['blue','red']) {
    const tm=m.teams[team];
    const card = tm.hand[Math.floor(Math.random()*4)];
    if (tm.elixir >= CARDS[card].cost + Math.random()*6) {
      let x = 2+Math.random()*14, y = card==='fire_rain' ? 6+Math.random()*4 : 20+Math.random()*9;
      if (team==='red') { const p=C.mirror(x,y); x=p.x; y=p.y; }
      m.input(team+'_cmd', {kind:'deploy', card, x, y});
    }
  }
  m.update(dt);
  maxUnits=Math.max(maxUnits, m.ents.filter(e=>e.kind==='unit').length);
  if (++n%40===0) snapBytes=Math.max(snapBytes, JSON.stringify(m.snapshot()).length);
  if (n%(20*120)===0) console.log(Math.round(m.time)+'s', m.towers.map(t=>t.id.replace('_','.')+':'+Math.ceil(t.hp)).join(' '), 'units', m.ents.filter(e=>e.kind==='unit').length, 'heroes', m.heroes.blue.type, m.heroes.blue.lv, m.heroes.red.type);
}
console.log('END', JSON.stringify(ended)); console.log(ev); console.log('max units', maxUnits, 'max snapshot bytes', snapBytes);
