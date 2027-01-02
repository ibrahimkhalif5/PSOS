/*
 * <parentsos-hero-reel>: the homepage reel supplied by Lynnette (Dec 14, 2026).
 * Timing and drawing are hers. The wording is in HeroReelTimeline.js and the
 * styles are in HeroReelAnimation.css.
 * Attribute: photo (background picture). Pauses when off-screen or in a hidden tab,
 * and shows a still picture to visitors who prefer reduced motion.
 */
import { LOOP, STATIC_T, MSGS, WEEK, SOURCE, SUGGEST, SUGGEST_COUNT } from './HeroReelTimeline'

// The logo is two layers so its signal arcs can pulse on their own.
const LOGO_BASE = "/assets/parentsos-logo-base.png";
const LOGO_ARCS = "/assets/parentsos-logo-arcs.png";
const LOGO_HTML = `<span class="psr-lg"><img class="psr-lg-b" src="${LOGO_BASE}" alt=""><img class="psr-lg-a" src="${LOGO_ARCS}" alt=""></span>`;

const IC = {
  email:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
  cal:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  school:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m3 10 9-6 9 6"/><path d="M5 10v9h14v-9M10 19v-5h4v5"/></svg>',
  team:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="m12 7 4 3-1.5 5h-5L8 10z"/></svg>',
  dance:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>',
  chat:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>',
  pay:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>',
  bell:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10 21a2 2 0 0 0 4 0"/></svg>'
};
IC.car = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 17h14M6 17v2M18 17v2M4 13l2-6h12l2 6v4H4z"/><circle cx="8" cy="14" r="1"/><circle cx="16" cy="14" r="1"/></svg>';
IC.clip = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 12l2 2 4-4"/></svg>';
IC.bag = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9a6 6 0 0 1 12 0v11H6z"/><path d="M9 4.5V3h6v1.5M9 14h6"/></svg>';
IC.book = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M8 7h7"/></svg>';
IC.spark = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l1.8 5.6L19 9.4l-5.2 1.8L12 17l-1.8-5.8L5 9.4l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>';
IC.moon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>';
IC.plus = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M12 5v14M5 12h14"/></svg>';
const COL = {email:"#4a74c9",cal:"#d4574a",school:"#3f8a5c",team:"#7a5bc0",dance:"#c45a8e",chat:"#2a9d8f",pay:"#aa874e",bell:"#e08a3c"};

const clamp = (v,a=0,b=1)=>Math.min(b,Math.max(a,v));
const prog = (t,a,b)=>clamp((t-a)/(b-a));
const outBack = p => { const c1=1.70158, c3=c1+1; return 1 + c3*Math.pow(p-1,3) + c1*Math.pow(p-1,2); };
const outCubic = p => 1 - Math.pow(1-p,3);
const inCubic = p => p*p*p;
const inOutCubic = p => p<.5 ? 4*p*p*p : 1 - Math.pow(-2*p+2,3)/2;
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

function createHeroReel() {
return class extends HTMLElement {
  constructor(){ super(); this.t = 0; this._playing = true; this.speed = 1; this.forceStatic = false; this._raf = 0; this._visible = true; }

  get time(){ return this.t; }
  get playing(){ return this._playing; }
  play(){ this._playing = true; this._kick(); }
  pause(){ this._playing = false; }
  seek(s){ this.t = ((s % LOOP) + LOOP) % LOOP; this._render(this.t); }

  connectedCallback(){
    if (this._built) { this._listen(); this._layout(); this._kick(); return; }
    this._built = true;
    // text widths change once the site font arrives, so measure again
    document.fonts?.ready.then(() => { if (this.isConnected) this._layout(); });
    this.innerHTML = `<svg width="0" height="0" aria-hidden="true" style="position:absolute"><defs><filter id="psr-goo" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur in="SourceGraphic" stdDeviation="7" result="b"/><feColorMatrix in="b" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -9" result="g"/><feBlend in="SourceGraphic" in2="g"/></filter></defs></svg><div class="psr-frame" aria-hidden="true">
        <div class="psr-photo"></div><div class="psr-tint"></div><div class="psr-pile"></div>
        <div class="psr-badge">0</div>
        <div class="psr-week">
          <div class="psr-week-h"><div class="psr-brand">${LOGO_HTML}</div><div class="psr-pill">THIS WEEK</div></div>
          <div class="psr-head"><h3>Your week, at a glance</h3>
          <div class="psr-sum"><strong>47 updates</strong> → 4 things need you</div></div>
          <div class="psr-rows"></div>
        </div>
        <div class="psr-plan">
          <div class="psr-plan-bg"></div>
          <div class="psr-plan-in">
            <div class="psr-plan-h"><b>${IC.spark}ParentsOS suggests</b><span class="psr-count">1 calendar item → ${SUGGEST_COUNT} suggestions</span></div>
            <div class="psr-srcc"><div class="psr-date"><small>${SOURCE.dow}</small><span>${SOURCE.day}</span></div>
              <div><div class="psr-t">${esc(SOURCE.title)}</div><div class="psr-s">${esc(SOURCE.sub)}</div><div class="psr-from">${IC.email}${esc(SOURCE.from)}</div></div></div>
            <div class="psr-tree"><div class="psr-trunk"></div>${SUGGEST.map(g=>`<div class="psr-sug"><span class="psr-stub"></span><div class="psr-ico" style="background:${g[1]}">${IC[g[0]]}</div><div><div class="psr-kind" style="color:${g[1]}">${esc(g[2])}</div>${g[3].length===1 ? `<div class="psr-t">${esc(g[3][0][1])}</div>` : g[3].map(it=>`<div class="psr-li"><span style="color:${g[1]}">${IC[it[0]]}</span>${esc(it[1])}</div>`).join("")}</div></div>`).join("")}</div>
          </div>
        </div>
        <div class="psr-logo"><div class="psr-halo"></div><div class="psr-logo-bg"></div><span class="psr-word">${LOGO_HTML}</span></div>
      </div>`;
    const q = s => this.querySelector(s);
    this.$ = { frame:q(".psr-frame"), photo:q(".psr-photo"), tint:q(".psr-tint"), pile:q(".psr-pile"), badge:q(".psr-badge"),
      week:q(".psr-week"), brand:q(".psr-brand"), head:q(".psr-head"), pill:q(".psr-pill"), rows:q(".psr-rows"), logo:q(".psr-logo"), logoBg:q(".psr-logo-bg"),
      halo:q(".psr-halo"), word:q(".psr-word"),
      plan:q(".psr-plan"), planBg:q(".psr-plan-bg"), planH:q(".psr-plan-h"), count:q(".psr-count"), srcc:q(".psr-srcc"),
      trunk:q(".psr-trunk") };
    this.$.sugs = [...this.querySelectorAll(".psr-sug")];
    this.$.stubs = [...this.querySelectorAll(".psr-stub")];
    this.$.arcs = this.$.word.querySelector(".psr-lg-a");
    const photo = this.getAttribute("photo");
    if (photo) this.$.photo.style.backgroundImage = `url("${photo.replace(/"/g,'%22')}")`;
    this._buildCards();
    this.$.rowEls = WEEK.map((w,i)=>{
      const d = document.createElement("div"); d.className = "psr-row";
      d.innerHTML = `<div class="psr-ico" style="background:${COL[w[0]]}">${IC[w[0]]}</div><div><div class="psr-t">${esc(w[1])}</div><div class="psr-s">${esc(w[2])}</div></div>${i===0?`<div class="psr-chip">${IC.spark}${SUGGEST_COUNT} suggestions</div>`:(w[3]?'<div class="psr-flag"></div>':'<div></div>')}`;
      this.$.rows.appendChild(d); return d;
    });
    this.$.chip = this.querySelector(".psr-chip");

    this._listen();
    this._layout(); this._kick();
  }
  _listen(){
    this._onVis = ()=>this._kick();
    this._mq = window.matchMedia("(prefers-reduced-motion: reduce)"); this._mq.addEventListener("change", this._onVis);
    this._ro = new ResizeObserver(()=>{ this._layout(); this._render(this._isStatic() ? STATIC_T : this.t); });
    this._ro.observe(this);
    this._io = new IntersectionObserver(es=>{ this._visible = es[0].isIntersecting; this._kick(); }, {threshold:0.1});
    this._io.observe(this);
    document.addEventListener("visibilitychange", this._onVis);
  }
  disconnectedCallback(){
    cancelAnimationFrame(this._raf); this._raf = 0;
    this._ro.disconnect(); this._io.disconnect();
    this._mq.removeEventListener("change", this._onVis);
    document.removeEventListener("visibilitychange", this._onVis);
  }

  _isStatic(){ return this.forceStatic || this.hasAttribute("static") || (this._mq && this._mq.matches); }

  _buildCards(){
    let seed = 7; const rnd = () => (seed = (seed*16807) % 2147483647, (seed-1)/2147483646);
    const cards = this.cards = [];
    const pile = this.$.pile;
    const mk = m => {
      const el = document.createElement("div"); el.className = "psr-note";
      el.innerHTML = `<div class="psr-ico" style="background:${COL[m[0]]}">${IC[m[0]]}</div><div><div class="psr-meta"><span class="psr-src">${esc(m[1])}</span><span>${esc(m[3])}</span></div><div class="psr-ttl">${esc(m[2])}</div></div>`;
      pile.appendChild(el); return el;
    };
    [1.5,2.1,2.7,3.2,3.6].forEach((at,i)=> cards.push({el:mk(MSGS[i*3 % MSGS.length]), row:i, rot:0, at, trickle:true}));
    const grid = [], cols = [0.16,0.5,0.84], rows = 11;
    for (let r=0;r<rows;r++) for (let c=0;c<cols.length;c++)
      grid.push({fx: cols[c] + (rnd()-.5)*0.12 + (r%2?0.06:-0.06), fy:(r+0.5)/rows + (rnd()-.5)*0.04});
    for (let k=0;k<8;k++) grid.push({fx:rnd(), fy:rnd(), extra:true});
    for (let i=grid.length-1;i>0;i--){ const j=Math.floor(rnd()*(i+1)); [grid[i],grid[j]]=[grid[j],grid[i]]; }
    const N = grid.length;
    grid.forEach((g,i)=> cards.push({el:mk(MSGS[(i*7+3)%MSGS.length]), fx:g.fx, fy:g.fy, extra:!!g.extra,
      rot:(rnd()-.5)*16, at: 4 + 3.0*Math.pow(i/(N-1), 0.62), trickle:false}));
    cards.forEach((c,i)=> c.el.style.zIndex = i+1);
  }

  _layout(){
    const W = this.W = this.$.frame.clientWidth || 460, H = this.H = this.$.frame.clientHeight || 480;
    const s = this.S = W/460, CW = 250, CH = 58;
    const narrow = W < 380; let maxD = 0;
    for (const c of this.cards){
      c.skip = narrow && c.extra;
      if (c.trickle){ c.cx = W/2; c.cy = 18*s + CH*s/2 + c.row*(CH+8)*s; }
      else { c.cx = c.fx*W; c.cy = c.fy*H; }
      c.x = c.cx - CW/2; c.y = c.cy - CH/2;
      c.d = Math.hypot(c.cx - W/2, c.cy - H/2); maxD = Math.max(maxD, c.d);
    }
    for (const c of this.cards) c.melt = 8.2 + 0.95*(1 - c.d/maxD);
    this.visibleCount = this.cards.filter(c=>!c.skip).length;

    // Measure where the logo should land: the brand mark inside the week card at its final size.
    const wk = this.$.week, prev = [wk.style.transform, wk.style.clipPath, wk.style.opacity];
    wk.style.transform = `translate(-50%,-50%) scale(${s})`; wk.style.clipPath = "none";
    const fr = this.$.frame.getBoundingClientRect(), br = this.$.brand.getBoundingClientRect();
    [wk.style.transform, wk.style.clipPath, wk.style.opacity] = prev;
    this.logoTarget = { dx: (br.left + br.width/2) - (fr.left + fr.width/2), dy: (br.top + br.height/2) - (fr.top + fr.height/2), k: 104/230 };

    // Measure the hand-off from the week card's "School trip" row to the suggestions panel's source card.
    const pl = this.$.plan, sc = this.$.srcc, pPrev = [pl.style.transform, sc.style.transform];
    wk.style.transform = `translate(-50%,-50%) scale(${s})`;
    pl.style.transform = `translate(-50%,-50%) scale(${s})`; sc.style.transform = "none";
    const rr = this.$.rowEls[0].getBoundingClientRect(), sr = sc.getBoundingClientRect();
    [pl.style.transform, sc.style.transform] = pPrev; wk.style.transform = prev[0];
    this.srcFrom = { dx: ((rr.left + rr.width/2) - (sr.left + sr.width/2))/s, dy: ((rr.top + rr.height/2) - (sr.top + sr.height/2))/s, k: rr.width/sr.width };
    // Trunk length (unscaled layout px) and where each branch sits along it.
    const sugs = this.$.sugs, last = sugs[sugs.length-1];
    const trunkH = last.offsetTop + last.offsetHeight/2 + 10;
    this.$.trunk.style.height = trunkH + "px";
    this.branchAt = sugs.map(g => (g.offsetTop + g.offsetHeight/2 + 10)/trunkH);
  }

  _kick(){
    if (!this.isConnected) return;
    const shouldRun = this._visible && !document.hidden && !this._isStatic();
    if (!shouldRun){ cancelAnimationFrame(this._raf); this._raf = 0; this._render(this._isStatic() ? STATIC_T : this.t); return; }
    if (this._raf) return;
    this._last = performance.now();
    const tick = now => {
      const dt = Math.min(0.05, (now - this._last)/1000); this._last = now;
      if (this._playing){ this.t += dt*this.speed; if (this.t >= LOOP) this.t -= LOOP; }
      this._render(this.t);
      this._raf = (this._visible && !document.hidden && !this._isStatic()) ? requestAnimationFrame(tick) : 0;
    };
    this._raf = requestAnimationFrame(tick);
  }

  _render(t){
    const $ = this.$, W = this.W, H = this.H, S = this.S, CW = 250, CH = 58;
    let arrived = 0, lastAt = 0;
    for (const c of this.cards){
      const el = c.el;
      if (c.skip || t < c.at){ el.style.opacity = 0; continue; }
      arrived++; lastAt = c.at;
      const a = prog(t, c.at, c.at + 0.38);
      let x = c.x, y = c.y - (1-outCubic(a))*24*S, sc = S*(0.7 + 0.3*outBack(a)), rot = c.rot*outCubic(a), op = clamp(a*2.2), blur = 0, sat = 1;
      if (t > 7.5 && t < 8.4){ x += Math.sin(t*90 + c.at*13)*1.2*S; y += Math.cos(t*77 + c.at*7)*0.8*S; }
      if (t >= c.melt){
        const m = inCubic(prog(t, c.melt, c.melt + 0.85));
        const tx = W/2 - CW/2, ty = H/2 - CH/2;
        x += (tx - x)*m; y += (ty - y)*m; sc *= 1 - 0.94*m; rot *= 1 - m; blur = 12*m; sat = 1 - m; op *= 1 - prog(m, .7, 1);
      }
      el.style.opacity = op;
      el.style.transform = `translate(${x}px,${y}px) rotate(${rot}deg) scale(${sc})`;
      el.style.filter = (blur>0 || sat<1) ? `blur(${blur}px) saturate(${sat})` : "none";
    }
    $.pile.classList.toggle("psr-goo", t > 8.25 && t < 10.1);

    const flood = prog(t, 4, 7.5), clear = prog(t, 8.4, 10);
    const focus = prog(t, 13.3, 13.9)*(1 - prog(t, 18.2, 18.9));
    $.tint.style.opacity = 0.32*flood*(1-clear) + 0.18*focus;
    const pb = 4*flood*(1-clear);
    $.photo.style.filter = pb>0.05 ? `blur(${pb}px)` : "none";
    $.photo.style.transform = `scale(${1 + 0.04*flood*(1-clear)})`;

    // unread badge
    if (t >= 1.5 && t < 9.2){
      $.badge.textContent = Math.min(47, Math.round(arrived*47/this.visibleCount));
      const pop = prog(t, lastAt, lastAt+.2), out = prog(t, 8.2, 9.2);
      $.badge.style.opacity = prog(t,1.5,1.7)*(1-out);
      $.badge.style.transform = `translate(${-out*(W/2-40)}px,${out*(H/2-30)}px) scale(${(1+0.18*(1-pop))*(1-0.8*out)})`;
    } else $.badge.style.opacity = 0;

    // ParentsOS logo: appears 8.0, absorbs the pile, then glides into the week card's header (10.0–10.75)
    const L = this.logoTarget;
    if (t >= 8.0 && t < 10.85){
      const ap = outBack(prog(t, 8.0, 8.5));
      const absorbing = prog(t, 8.5, 10);
      const pulse = 1 + 0.06*Math.sin(absorbing*Math.PI*6)*(t<10?1:0);
      const grow = 1 + 0.12*prog(t, 9.3, 10);
      const mv = inOutCubic(prog(t, 10, 10.75));
      const scale = S*ap*pulse*grow*(1 + (L.k - 1)*mv);
      $.logo.style.opacity = clamp(prog(t, 8.0, 8.2)) * (1 - prog(t, 10.7, 10.85));
      $.logo.style.transform = `translate(calc(-50% + ${L.dx*mv}px), calc(-50% + ${L.dy*mv}px)) scale(${scale})`;
      $.logoBg.style.opacity = 1 - prog(t, 10, 10.45);
      const ring = 16*absorbing*(1 - prog(t,10,10.3));
      $.halo.style.boxShadow = `0 0 0 ${ring}px rgba(227,136,82,${0.22*(1-prog(t,10,10.3))})`;
      // the logo's signal arcs pulse as notifications are pulled in
      const beat = t < 10 ? Math.max(0, Math.sin(absorbing*Math.PI*10)) : 0;
      $.arcs.style.opacity = 0.55 + 0.45*(t < 10 ? beat : 1);
      $.arcs.style.transform = `scale(${1 + 0.18*beat})`;
    } else $.logo.style.opacity = 0;

    // week card
    if (t >= 10 && t < LOOP){
      const inP = outCubic(prog(t, 10, 10.6)), outP = prog(t, 13.2, 13.5);
      $.week.style.opacity = inP*(1-outP);
      $.week.style.transform = `translate(-50%,-50%) scale(${S*(0.6 + 0.4*inP - 0.03*outP)})`;
      $.week.style.clipPath = `circle(${8 + 92*inP}% at 50% 50%)`;
      $.brand.style.opacity = prog(t, 10.7, 10.8);
      const hp = outCubic(prog(t, 10.7, 11.0));
      $.head.style.opacity = hp; $.head.style.transform = `translateY(${(1-hp)*6}px)`;
      $.pill.style.opacity = prog(t, 10.75, 10.95);
      $.rowEls.forEach((r,i)=>{ const rp = outCubic(prog(t, 10.8 + i*0.18, 11.2 + i*0.18)); r.style.opacity = rp; r.style.transform = `translateY(${(1-rp)*8}px)`; });
      // the "School trip" row lights up: ParentsOS has suggestions for it
      const hl = prog(t, 12.3, 12.6);
      $.rowEls[0].style.background = `rgba(28,66,72,${0.08*hl})`;
      $.rowEls[0].style.boxShadow = `inset 0 0 0 ${1.5*hl}px rgba(28,66,72,${hl})`;
      $.chip.style.opacity = prog(t, 12.45, 12.7);
      $.chip.style.transform = `scale(${0.8 + 0.2*outBack(prog(t, 12.45, 12.75))})`;
    } else $.week.style.opacity = 0;

    // One calendar item → suggestions (13.2–18.9)
    if (t >= 13.2 && t < LOOP){
      const out = prog(t, 18.2, 18.9);
      $.plan.style.opacity = 1 - out;
      $.plan.style.transform = `translate(-50%,-50%) scale(${S*(1 - 0.03*out)})`;
      // the row lifts out of the week card and becomes the source card
      const mv = inOutCubic(prog(t, 13.2, 13.85)), F = this.srcFrom;
      $.srcc.style.opacity = prog(t, 13.2, 13.35);
      $.srcc.style.transform = `translate(${F.dx*(1-mv)}px,${F.dy*(1-mv)}px) scale(${F.k + (1-F.k)*mv})`;
      $.planBg.style.opacity = outCubic(prog(t, 13.45, 13.9));
      $.planH.style.opacity = prog(t, 13.6, 13.9);
      // connector grows down from the event; each suggestion branches off as the line reaches it
      const T0 = 13.95, TL = 1.3;
      $.trunk.style.transform = `scaleY(${prog(t, T0, T0 + TL)})`;
      $.sugs.forEach((g,i)=>{
        const at = T0 + TL*this.branchAt[i];
        const st = outCubic(prog(t, at - 0.05, at + 0.12)), cp = outCubic(prog(t, at + 0.05, at + 0.4));
        $.stubs[i].style.transform = `scaleX(${st})`;
        g.style.opacity = cp; g.style.transform = `translateX(${(1-cp)*-12}px)`;
      });
      const cnt = prog(t, T0 + TL + 0.1, T0 + TL + 0.4);
      $.count.style.opacity = cnt; $.count.style.transform = `scale(${0.85 + 0.15*outBack(cnt)})`;
    } else $.plan.style.opacity = 0;
  }
}
}

if (typeof window !== 'undefined' && !window.customElements.get('parentsos-hero-reel')) {
  window.customElements.define('parentsos-hero-reel', createHeroReel())
}
