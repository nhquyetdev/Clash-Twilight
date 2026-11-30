// Chạy: node tests/duel.js  (đấu tay đôi 3 hero ở level 3/10/15/20)
const { Match } = require('../server/game.js');
const Heroes = require('../server/heroes.js');
function duel(a, b, lv, kite=false) {
  const m = new Match({ slots:{blue_cmd:'x',red_cmd:'y',blue_hero:'p',red_hero:'q'}, heroTypes:{blue:a, red:b}, onSnapshot(){}, onEvent(){}, onEnd(){} });
  m.checkEnd=()=>{};
  for (const tw of m.towers) { tw.active=false; tw.hp=tw.maxHp=1e9; }
  const A=m.heroes.blue, B=m.heroes.red;
  Heroes.setLevel(m,A,lv); Heroes.setLevel(m,B,lv); Heroes.autoUpgrade(A); Heroes.autoUpgrade(B);
  A.hp=A.maxHp; B.hp=B.maxHp;
  A.x=9; A.y=22; B.x=9; B.y=19.5; // cùng bên xanh, không có tower bắn
  m.time = (lv-1)*30; const dt=0.05; let t=0;
  while (t<120 && !A.dead && !B.dead) {
    if (Math.round(t/dt)%5===0) for (const [h,e] of [[A,B],[B,A]]) {
      for (const s of ['ult','s1','s2']) if (!(h.type==='godk'&&s==='s2'&&h.mark)) Heroes.handleInput(m,h,{kind:'hero_skill',slot:s,x:e.x,y:e.y});
      if (h.type==='godk' && h.mark && h.hp/h.maxHp<0.5) Heroes.handleInput(m,h,{kind:'hero_skill',slot:'s2'});
      if (kite && h.type==='winter' && !e.ranged && Math.hypot(h.x-e.x,h.y-e.y)<2.5) {
        const dx=h.x-e.x, dy=h.y-e.y, l=Math.hypot(dx,dy)||1;
        Heroes.handleInput(m,h,{kind:'hero_move',x:h.x+dx/l*3,y:Math.min(31,h.y+dy/l*3)});
      } else if (!h.cmd || h.cmd.type!=='attack' && h.cmd.type!=='move') Heroes.handleInput(m,h,{kind:'hero_attack'});
    }
    t+=dt; m.update(dt);
  }
  const w = A.dead? b : B.dead? a : 'none';
  return `${a} vs ${b} lv${lv}${kite?' (kite)':''}: winner ${w} in ${t.toFixed(1)}s  hp left A ${Math.ceil(A.hp)}/${A.maxHp} B ${Math.ceil(B.hp)}/${B.maxHp}`;
}
for (const lv of [3,10,15,20]) {
  console.log(duel('alpha','winter',lv));
  console.log(duel('godk','alpha',lv));
  console.log(duel('winter','godk',lv));
  console.log(duel('winter','godk',lv,true));
}
