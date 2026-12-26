(() => {
'use strict';
const $ = id => document.getElementById(id);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ramp = (p, a, b) => clamp((p - a) / (b - a));
const smooth = t => t * t * (3 - 2 * t);

/* ---------- Сценарій: частки прокрутки від 0 до 1 ---------- */
const T = {
  release: [0.05, 0.075],   // долоня розкривається
  rise:    [0.06, 0.66],    // кулька летить до центру екрана
  camera:  [0.13, 0.68],    // камера піднімається в небо
  grow:    [0.10, 0.70],    // кулька росте
  blur:    [0.22, 0.50],    // фон розмивається
  strain:  [0.70, 0.78],    // остання мить перед вибухом
  pop:      0.78,           // хлоп
  climb:   [0.80, 1.02],    // піднімаємося крізь хмари до краєвиду
  zoom:    [0.84, 1.50],    // краєвид плавно віддаляється, поки гортаємо
  leave:   [1.56, 1.88],    // дирижабль летить далі вправо й зникає
  higher:  [1.60, 2.06],    // піднімаємося вище, до повітряних куль
  night:   [2.22, 2.66],    // останній підйом: у ніч, до зірок
  link:    [2.60, 2.88],    // нитка з'єднує зірки в сузір'я Лева
  words:   [2.76, 2.92],    // фінальна фраза й контакти
  fly:     [1.00, 1.46]     // дирижабль прилітає разом із прокруткою
};
const END = 3.00;           // де закінчується прокрутка (висота .journey у style.css = 1 + 3.2 * END)
const CLIMB = 2.1;          // висота підйому камери, в екранах
const SHARD_SECONDS = 2.3;  // великі клаптики
const POP_SECONDS = 4.2;    // разом із дрібним конфеті

/* ---------- Геометрія зображень (частки їхнього розміру) ---------- */
const ART = 2560 / 1448;
const GIRL = { x: .5587, y: .452, h: .4226, ratio: 900 / 1206, handX: .777, handY: .05 };
const BALL = { cx: .4904, cy: .459, body: .7544, knotY: .955, x: .700, y: .237, d: .126 };

const stage = $('stage'), view = $('view'), journey = $('journey');
const ground = $('ground'), sky = $('sky'), groundSoft = $('groundSoft');
const girl = $('girl'), girlHold = $('girlHold'), girlRelease = $('girlRelease'), grass = $('grass');
const clouds = [$('cloudA'), $('cloudB')];
const balloon = $('balloon'), balloonImg = $('balloonImg');
const string = $('string'), stringShade = $('stringShade'), stringLayer = $('stringLayer');
const canvas = $('confetti'), ctx = canvas.getContext('2d');
const air = $('air'), around = $('around'), bank = $('bank'), topBox = $('top'), high = $('high');
const flight = $('flight'), airship = $('airship'), prop = $('prop'), tow = $('tow'), tctx = tow.getContext('2d'), clothCanvas = $('cloth');
const hint = $('hint'), langBox = $('lang');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

const rng = seed => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;

/* ---------- Розкладка ---------- */
const touch = matchMedia('(hover: none) and (pointer: coarse)').matches;
const root = document.documentElement, themeMeta = document.querySelector('meta[name=theme-color]');
let g = {}, shardTimer = 0, under = 0;

/* На телефоні висоту сцени фіксуємо один раз: коли адресний рядок ховається, нічого не перераховується */
function fixHeight() {
  if (!touch) return;
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;visibility:hidden;height:100vh;height:100lvh';
  document.body.append(probe); const lvh = probe.offsetHeight; probe.remove();
  const portrait = innerHeight > innerWidth;
  const h = portrait ? Math.max(lvh, Math.round(Math.max(screen.width, screen.height) * .93)) : Math.max(lvh, innerHeight);
  root.style.setProperty('--h', h + 'px');
  root.style.setProperty('--bleed', '120px');
  under = clamp(h - innerHeight, 0, 170);         // скільки сцени ховають панелі браузера на старті
  root.style.setProperty('--under', under + 'px');
}

function layout() {
  const W = view.clientWidth, H = view.clientHeight, tall = W <= H;
  const cover = (w, h) => w / h > ART ? [w, w / ART] : [h * ART, h];

  // земля
  const [sw, sh] = tall ? (h => [h * ART, h])(Math.max(H * .62, W / .58 / ART)) : cover(W, H);
  const girlAt = tall ? { x: .352, h: .473 } : GIRL;
  girlAt.y = tall ? .878 - .983 * girlAt.h : GIRL.y;
  const gh = girlAt.h * sh, gw = gh * GIRL.ratio;
  const sx = tall ? clamp(-.128 * sw, W - .66 * sw, -.06 * sw)
                  : clamp(W * .66 - (GIRL.x + .5 * GIRL.h * GIRL.ratio / ART) * sw, W - sw, 0);
  const sy = H - sh;
  Object.assign(ground.style, { width: sw + 'px', height: sh + 'px' });
  Object.assign(girl.style, { left: girlAt.x * sw + 'px', top: girlAt.y * sh + 'px', width: gw + 'px', height: gh + 'px' });
  const figure = { x: girlAt.x * sw, y: girlAt.y * sh, w: gw, h: gh };
  const hand = { x: sx + girlAt.x * sw + GIRL.handX * gw, y: sy + girlAt.y * sh + GIRL.handY * gh };
  drawGrass(girlAt.x * sw + .57 * gw, (girlAt.y + girlAt.h * .985) * sh, gh);

  // небо: м'який нижній край завжди лишається за кадром
  const [kw, kh] = tall ? (h => [h * ART, h])(Math.max(H * .62, W / .54 / ART)) : cover(W, H * 1.16);
  Object.assign(sky.style, { width: kw + 'px', height: kh + 'px' });
  const kx = tall ? clamp(-.155 * kw, W - .68 * kw, -.12 * kw) : (W - kw) / 2;
  const skyRest = tall ? H - kh * .955 : -(kh - H * 1.16) / 2;

  // кулька
  const d0 = (tall ? .2 : BALL.d) * sh;
  const d1 = Math.max(.86 * Math.min(W, H), .55 * Math.max(W, H));   // розмір кульки перед вибухом
  const start = tall ? { x: hand.x - d0 * .05, y: sy - .03 * sh } : { x: sx + BALL.x * sw, y: Math.max(sy + BALL.y * sh, d0 * .62) };
  const size = d1 / BALL.body;
  Object.assign(balloon.style, { width: size + 'px', height: size + 'px' });

  const cw = tall ? W * .56 : Math.max(W * .34, 260);
  clouds.forEach(c => c.style.width = cw + 'px');
  layoutPuffs(W, H, tall); closeCard(); layoutNight(W, H, tall);

  const dpr = Math.min(devicePixelRatio || 1, 2), bleed = view.offsetTop;
  const popDpr = Math.min(dpr, 1.25);               // клаптики швидко летять, висока чіткість тут зайва
  canvas.width = W * popDpr; canvas.height = (H + bleed) * popDpr;
  stringLayer.setAttribute('viewBox', `0 0 ${W} ${H}`);

  g = { W, H, tall, bleed, sw, sh, sx, sy, kw, kh, kx, skyRest, figure, hand, d0, d1, start, size, cw, dpr, popDpr };
  layoutFlight(); if (sg) sceneShape();
  shards = null;
  clearTimeout(shardTimer);
  shardTimer = setTimeout(() => { if (!shards && balloonImg.naturalWidth) buildShards(); }, 500);  // заздалегідь, до прокрутки
}

/* ---------- Хмари підйому ----------
   Обидві картинки мають рівний правий край, тому кожна хмара виходить з-за краю екрана */
const PUFF_PX = 380;       // хмара малюється один раз невеликою, далі її збільшує відеокарта: так значно легше
const PUFF = { a: 627 / 756, b: 495 / 656 };
const puff = (box, kind, right, extra) => {
  const make = soft => { const i = new Image(); i.className = 'puff'; i.alt = ''; i.draggable = false; i.src = `assets/cloud-${kind}${soft ? '-blur' : ''}.webp`; box.append(i); return i; };
  return { ...extra, kind, right, el: make(false), soft: extra.soft ? make(true) : null };
};
// y: де хмара висить, коли кулька лопається (частка екрана); w: ширина; far: швидкість (ближчі рухаються швидше)
const near = [
  puff(around, 'b', true,  { soft: true, y: .02, w: .34, far: .8 }),
  puff(around, 'a', false, { soft: true, y: .10, w: .40, far: 1 }),
  puff(around, 'a', true,  { soft: true, y: .46, w: .46, far: 1.25 }),
  puff(around, 'b', false, { soft: true, y: .66, w: .42, far: 1.4 })
];
// from: коли хмара починає свій шлях крізь екран (частка підйому); їх лише три, по черзі з різних боків
const rows = [
  ['a', false, .00, 1.05], ['b', true, .12, 1], ['a', true, .30, 1.1]
].map(([kind, right, from, w]) => puff(bank, kind, right, { from, w }));
bank.append(...rows.map(r => r.el));

/* ---------- Птахи: крила змахують, самі птахи кружляють неподалік ----------
   box: місце на картинці пейзажу [зліва, згори, ширина, висота] у частках */
const birds = [
  ['l0', ground, [.30469, .18816, .04688, .05461]], ['l1', ground, [.34263, .25132, .04613, .05461]], ['l2', ground, [.28906, .28355, .04501, .05263]],
  ['s0', sky, [.28795, .26645, .04055, .04671]], ['s1', sky, [.32738, .31447, .03869, .04539]], ['s2', sky, [.26414, .32829, .04167, .04671]]
].map(([name, box, r], i) => {
  const e = document.createElement('div'); e.className = 'bird';
  e.style.cssText = `left:${r[0] * 100}%;top:${r[1] * 100}%;width:${r[2] * 100}%;height:${r[3] * 100}%`;
  e.innerHTML = ['sh', 'wl', 'wr', 'bd'].map(c => `<img class="${c}" src="assets/bird-${name}.webp" alt="" draggable="false">`).join('');
  if (box === ground) box.insertBefore(e, girl); else box.append(e);
  return { e, i, box, wl: e.children[1], wr: e.children[2], ph: i * 2.3 + (i % 3) * .7 };
});
function flyBirds(box, size, time) {
  for (const b of birds) {
    if (b.box !== box) continue;
    const t = time + b.ph * 3, effort = smooth(clamp(.5 + .9 * Math.sin(t * .55)));       // то махає, то ширяє
    const beat = Math.sin(t * 6.2 + Math.sin(t * .7)), up = 5 * Math.sin(t * .9) * (1 - effort) + effort * (beat * 21 + 3);
    const x = (Math.sin(t * .21) * .021 + Math.sin(t * .47 + 1) * .006) * size, y = (Math.sin(t * .29 + 2) * .011 + Math.cos(t * .53) * .004) * size - effort * beat * size * .0011;
    b.e.style.transform = `translate3d(${x}px,${y}px,0) rotate(${Math.sin(t * .33) * 5}deg)`;
    b.wl.style.transform = `rotate(${up}deg)`; b.wr.style.transform = `rotate(${-up * .9}deg)`;
  }
}

/* ---------- Вітер у пейзажах (WebGL) ----------
   Обидва пейзажі малює одне полотно: дерева, трава й намальовані хмари м'яко вигинаються за маскою.
   Без WebGL або з «зменшенням руху» лишаються звичайні нерухомі картинки. */
const sceneCanvas = $('scene');
let sg = null, su = null, tex = {};
// еліпси [x, y, rx, ry, сила] у частках картинки
const SOFT = {
  tree: [[.085, .28, .19, .25, 1], [.17, .41, .1, .13, .5], [.098, .54, .032, .19, .75], [.128, .575, .028, .17, .7]],
  cloudsLow: [[.13, .15, .2, .17, 1], [.24, .27, .1, .07, .8], [.92, .32, .23, .2, 1], [.88, .57, .17, .055, .8]],
  cloudsHigh: [[.07, .19, .19, .15, 1], [.06, .38, .15, .1, 1], [.92, .5, .19, .1, 1], [.22, .645, .16, .045, .8], [.73, .63, .08, .03, .7]],
  cloudsNear: [[.02, .7, .22, .22, 1], [.2, .92, .3, .22, 1], [.5, 1, .3, .14, 1], [.8, .92, .33, .24, 1], [.99, .72, .2, .24, 1]]
};
const GRASS_TOP = [[0, .75], [.08, .77], [.12, .83], [.3, .87], [.34, .8], [.5, .77], [.58, .82], [.63, .885], [.7, .87], [.76, .77], [.84, .75], [.9, .69], [1, .73]];
/* Дівчина: волосся рухається дедалі більше до кінчиків, сукня до подолу; голова, руки й ноги нерухомі */
function girlWind(x, y) {
  const hair = smooth(clamp((.53 - x) / .31)) * (1 - smooth(clamp((y - .355) / .05))) * (y > .08 ? 1 : 0);
  const k = clamp(((x - .5) * -.1 + (y - .41) * .14) / (.01 + .0196)), arm = Math.hypot(x - (.5 - .1 * k), y - (.41 + .14 * k));   // відстань до опущеної руки
  const legs = x > .46 ? 1 - smooth(clamp((y - .8) / .055)) * smooth(clamp((x - .46) / .03)) : 1;
  const dress = smooth(clamp((y - .44) / .3)) * lerp(.3, 1, smooth(clamp((.76 - x) / .5))) * smooth(clamp((arm - .035) / .07)) * legs;
  return [hair, dress];
}
function windMask(kind) {
  const w = 256, h = 144, d = new Uint8Array(w * h * 4);
  const soft = (list, x, y) => { let v = 0; for (const [cx, cy, rx, ry, a] of list) { const q = Math.hypot((x - cx) / rx, (y - cy) / ry); if (q < 1) v = Math.max(v, a * smooth(1 - q)); } return v; };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = (i + .5) / w, y = (j + .5) / h, o = (j * w + i) * 4;
    if (kind === 'girl') { const v = girlWind(x, y); d[o] = 255 * v[0]; d[o + 1] = 255 * v[1]; }
    else if (kind === 'ground') {
      let k = 1; while (k < GRASS_TOP.length - 1 && GRASS_TOP[k][0] < x) k++;
      const [a, b] = [GRASS_TOP[k - 1], GRASS_TOP[k]], top = lerp(a[1], b[1], smooth(clamp((x - a[0]) / (b[0] - a[0])))), q = (1 - y) / (1 - top);
      d[o] = 255 * soft(SOFT.tree, x, y);
      d[o + 1] = 255 * (q < 1 ? Math.pow(q, 1.35) : 1 - smooth(clamp((q - 1) / .3)));
      d[o + 2] = 255 * soft(SOFT.cloudsLow, x, y);
    } else { d[o + 1] = 255 * soft(SOFT.cloudsNear, x, y); d[o + 2] = 255 * soft(SOFT.cloudsHigh, x, y); }
    d[o + 3] = 255;
  }
  return { w, h, d };
}
function initScene() {
  const gl2 = sceneCanvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true });
  if (!gl2) return;
  const c = gl2, sh = (type, src) => { const o = c.createShader(type); c.shaderSource(o, src); c.compileShader(o); return o; }, pr = c.createProgram();
  c.attachShader(pr, sh(c.VERTEX_SHADER, `attribute vec2 q;uniform vec4 box;uniform vec2 view;uniform float top;varying vec2 b;
    void main(){b=vec2(q.x,mix(top,1.,q.y));vec2 p=(box.xy+b*box.zw)/view*2.-1.;gl_Position=vec4(p.x,-p.y,0.,1.);}`));
  c.attachShader(pr, sh(c.FRAGMENT_SHADER, `precision highp float;varying vec2 b;uniform sampler2D img,soft,mask;uniform vec4 map;uniform float t,blur,alpha,kind;
    void main(){
      if(kind>2.5){vec2 e=b*2.-1.;float a=.6*max(0.,1.-length(e));gl_FragColor=vec4(vec3(.078,.133,.18)*a,a)*alpha;return;}   // тінь під ногами
      vec3 m=b.y<0.?vec3(0.):texture2D(mask,b).rgb;vec2 d=vec2(0.);
      float g=.7+.3*sin(t*.41)+.18*sin(t*.93+1.);
      if(kind>1.5){
        float q=.53-b.x,p=(.76-b.x)+(b.y-.42)*.8;
        d+=m.r*g*vec2(.013*sin(t*1.45-q*6.),.017*sin(t*2.15-q*12.+b.y*7.)+.007*sin(t*3.6-q*23.-b.y*16.));                    // волосся
        d+=m.g*g*vec2(.013*sin(t*1.2-p*4.),.014*sin(t*1.75-p*7.)+.0055*sin(t*3.1-p*14.+1.));                                  // сукня
      }else if(kind<.5){
        d+=m.r*g*vec2(-.0016+.0036*sin(t*.95-b.y*4.)+.0014*sin(t*1.9+b.x*34.+b.y*16.),.0013*sin(t*1.6+b.x*30.-b.y*12.));   // крона й кипариси
        d.x+=m.g*g*(-.0014+.0030*sin(t*1.25+b.x*15.)+.0013*sin(t*2.3+b.x*37.));                                            // трава, хвилею справа наліво
      }else{
        d+=m.g*vec2(.0052*sin(t*.33+b.x*4.),.0042*sin(t*.42+b.x*7.+1.));                                                     // ближні хмари «дихають»
      }
      if(kind<1.5)d+=m.b*vec2(.0060*sin(t*.27+b.y*3.+kind),.0026*sin(t*.38+b.x*5.));                                                    // хмари пливуть
      vec2 uv=(b-d-map.xy)/map.zw;vec4 c=texture2D(img,uv);if(blur>0.)c=mix(c,texture2D(soft,uv),blur);
      if(uv.x<0.||uv.x>1.||uv.y<0.)c=vec4(0.);gl_FragColor=c*alpha;}`));
  c.linkProgram(pr); if (!c.getProgramParameter(pr, c.LINK_STATUS)) return;
  c.useProgram(pr);
  c.bindBuffer(c.ARRAY_BUFFER, c.createBuffer()); c.bufferData(c.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), c.STATIC_DRAW);
  const q = c.getAttribLocation(pr, 'q'); c.enableVertexAttribArray(q); c.vertexAttribPointer(q, 2, c.FLOAT, false, 0, 0);
  su = Object.fromEntries(['box', 'view', 'top', 'img', 'soft', 'mask', 'map', 't', 'blur', 'alpha', 'kind'].map(n => [n, c.getUniformLocation(pr, n)]));
  c.uniform1i(su.img, 0); c.uniform1i(su.soft, 1); c.uniform1i(su.mask, 2);
  c.enable(c.BLEND); c.blendFunc(c.ONE, c.ONE_MINUS_SRC_ALPHA);
  const make = () => { const t = c.createTexture(); c.bindTexture(c.TEXTURE_2D, t); for (const [k, v] of [[c.TEXTURE_WRAP_S, c.CLAMP_TO_EDGE], [c.TEXTURE_WRAP_T, c.CLAMP_TO_EDGE], [c.TEXTURE_MIN_FILTER, c.LINEAR], [c.TEXTURE_MAG_FILTER, c.LINEAR]]) c.texParameteri(c.TEXTURE_2D, k, v); return t; };
  c.activeTexture(c.TEXTURE0); tex = {};
  for (const kind of ['ground', 'sky', 'girl']) { const m = windMask(kind); tex[kind + 'Mask'] = make(); c.texImage2D(c.TEXTURE_2D, 0, c.RGBA, m.w, m.h, 0, c.RGBA, c.UNSIGNED_BYTE, m.d); }
  c.pixelStorei(c.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const plates = { ground: $('groundPlate'), soft: groundSoft, sky: $('skyPlate') };
  for (const [name, img] of Object.entries(plates)) {
    if (!img.naturalWidth) return;               // картинка не прийшла: лишаємо звичайний режим
    tex[name] = make(); c.texImage2D(c.TEXTURE_2D, 0, c.RGBA, c.RGBA, c.UNSIGNED_BYTE, img);
  }
  for (const [name, img] of [['hold', girlHold], ['release', girlRelease]]) {      // квадратна копія, щоб зменшувалась без мерехтіння
    if (!img.naturalWidth) return;
    const k = document.createElement('canvas'); k.width = k.height = 1024; k.getContext('2d').drawImage(img, 0, 0, 1024, 1024);
    tex[name] = make(); c.texImage2D(c.TEXTURE_2D, 0, c.RGBA, c.RGBA, c.UNSIGNED_BYTE, k);
    c.texParameteri(c.TEXTURE_2D, c.TEXTURE_MIN_FILTER, c.LINEAR_MIPMAP_LINEAR); c.generateMipmap(c.TEXTURE_2D);
  }
  sg = c; sceneShape();
}
/* Телефонні картинки вирізані інакше: tex.tall каже, які саме зараз завантажені */
const isTall = () => /-m\.webp/.test($('groundPlate').currentSrc);
function sceneShape() { if (!g.W) return; sceneCanvas.width = Math.round(g.W * g.dpr); sceneCanvas.height = Math.round((g.H + g.bleed) * g.dpr); tex.tall = isTall(); }
let sceneTimer = 0;
for (const id of ['groundPlate', 'groundSoft', 'skyPlate']) $(id).addEventListener('load', () => { if (!sg) return; clearTimeout(sceneTimer); sceneTimer = setTimeout(initScene, 60); });   // поворот екрана міняє картинки
sceneCanvas.addEventListener('webglcontextlost', e => { e.preventDefault(); sg = null; });
sceneCanvas.addEventListener('webglcontextrestored', initScene);
let sceneOn = null, sceneClear = false;
function drawScene(time, land, high) {           // land, high: { x, y, w, h, alpha, blur } або null
  const use = !!sg && !reduced.matches;
  if (sceneOn !== use) { sceneOn = use; view.classList.toggle('gl', use); }
  if (!use || (!land && !high && sceneClear)) return;
  const c = sg, d = g.dpr;
  c.viewport(0, 0, sceneCanvas.width, sceneCanvas.height); c.clearColor(0, 0, 0, 0); c.clear(c.COLOR_BUFFER_BIT);
  sceneClear = !land && !high;
  const bind = (i, t) => { c.activeTexture(c.TEXTURE0 + i); c.bindTexture(c.TEXTURE_2D, t); };
  c.uniform2f(su.view, g.W, g.H + g.bleed); c.uniform1f(su.t, time % 3600);
  for (const [v, kind] of [[land, 0], [high, 1]]) {
    if (!v) continue;
    bind(0, kind ? tex.sky : tex.ground); bind(1, tex.soft); bind(2, kind ? tex.skyMask : tex.groundMask);
    const m = !tex.tall ? [0, 0, 1, 1] : kind ? [.12, -1.1, .56, 2.1] : [.06, -.9, .6, 1.9];   // ті самі рамки, що й у style.css
    c.uniform4f(su.map, ...m); c.uniform1f(su.top, m[1]); c.uniform1f(su.kind, kind);
    c.uniform4f(su.box, v.x, v.y + g.bleed, v.w, v.h); c.uniform1f(su.blur, v.blur || 0); c.uniform1f(su.alpha, v.alpha);
    c.drawArrays(c.TRIANGLE_STRIP, 0, 4);
    if (kind) continue;
    // дівчина стоїть на землі: тінь, далі дві пози з переходом між ними
    const q = g.figure, X = v.x + q.x, Y = v.y + q.y + g.bleed;
    c.uniform4f(su.map, 0, 0, 1, 1); c.uniform1f(su.top, 0); c.uniform1f(su.blur, 0);
    c.uniform1f(su.kind, 3); c.uniform1f(su.alpha, 1); c.uniform4f(su.box, X + q.w * .38, Y + q.h * .93, q.w * .62, q.h * .07); c.drawArrays(c.TRIANGLE_STRIP, 0, 4);
    c.uniform1f(su.kind, 2); c.uniform4f(su.box, X, Y, q.w, q.h); bind(2, tex.girlMask);
    for (const [t, a] of [[tex.hold, v.open > .5 ? 2 - v.open * 2 : 1], [tex.release, v.open > .5 ? 1 : v.open * 2]]) if (a > 0) { bind(0, t); c.uniform1f(su.alpha, a); c.drawArrays(c.TRIANGLE_STRIP, 0, 4); }
  }
}

/* ---------- П'ять повітряних куль ----------
   x, y: центр кулі, h: висота (усе в частках екрана); far: наскільки швидше за тло вона рухається */
const HOT_RATIO = 620 / 900;
const HOT = [
  { name: 'terracotta', key: 'years',        color: '#b4532a', wide: { x: .114, y: .37, h: .50 }, tall: { x: .245, y: .215, h: .29 }, far: .95 },
  { name: 'gold',       key: 'requirements', color: '#b87410', wide: { x: .302, y: .63, h: .60 }, tall: { x: .72,  y: .35,  h: .33 }, far: 1.25 },
  { name: 'blue',       key: 'stakeholders', color: '#37608a', wide: { x: .495, y: .31, h: .47 }, tall: { x: .265, y: .505, h: .31 }, far: .8 },
  { name: 'sage',       key: 'ai',           color: '#4c7560', wide: { x: .69,  y: .61, h: .56 }, tall: { x: .745, y: .665, h: .28 }, far: 1.15 },
  { name: 'plum',       key: 'leadership',   color: '#94405a', wide: { x: .876, y: .39, h: .51 }, tall: { x: .28,  y: .80,  h: .29 }, far: 1.05 }
];
const topFar = [
  puff(topBox, 'b', false, { soft: true, y: .60, w: .22, far: .75 }),
  puff(topBox, 'a', true,  { soft: true, y: .10, w: .20, far: .7 })
];
// стрічка з написом огинає купол; координати в системі картинки кулі 620 x 900
const ribbon = b => `<svg viewBox="0 0 620 900" aria-hidden="true"><defs>
  <linearGradient id="rb-${b.key}"><stop offset="0" stop-color="#cdb797"/><stop offset=".14" stop-color="#f3e6d2"/><stop offset=".42" stop-color="#fffaf0"/><stop offset=".84" stop-color="#f0e1ca"/><stop offset="1" stop-color="#bfa583"/></linearGradient>
  <path id="rt-${b.key}" d="M30 327Q300 401 570 327"/></defs>
  <path d="M66 296L0 268L26 322L0 372L66 392ZM534 296L600 268L574 322L600 372L534 392Z" fill="${b.color}"/><path d="M66 296L0 268L26 322L0 372L66 392ZM534 296L600 268L574 322L600 372L534 392Z" fill="rgba(20,20,34,.22)"/>
  <path d="M36 262Q300 336 564 262L564 362Q300 436 36 362Z" transform="translate(5 12)" fill="rgba(22,24,40,.3)"/>
  <path d="M30 254Q300 328 570 254L570 354Q300 428 30 354Z" fill="${b.color}"/>
  <path d="M30 262Q300 336 570 262L570 346Q300 420 30 346Z" fill="url(#rb-${b.key})"/>
  <text text-anchor="middle"><textPath href="#rt-${b.key}" startOffset="50%"></textPath></text></svg>`;
for (const b of HOT) {
  const e = document.createElement('button');
  e.type = 'button'; e.className = 'puff hot'; e.inert = true;
  e.setAttribute('aria-expanded', 'false'); e.setAttribute('aria-controls', 'card');
  e.innerHTML = `<img src="assets/hot-${b.name}.webp" alt="" draggable="false">${ribbon(b)}<i class="hit"></i>`;
  topBox.append(e); b.el = e; b.f = 0;
}
const topNear = [
  puff(topBox, 'a', false, { soft: true, y: .80, lift: .13, w: .40, far: 1.5 }),
  puff(topBox, 'b', true,  { soft: true, y: .76, lift: .12, w: .44, far: 1.6 })
];
function layoutHot(W, H, tall) {
  for (const b of HOT) {
    const q = tall ? b.tall : b.wide;
    b.h = q.h * Math.min(H, W * (tall ? 2.05 : .625));
    b.x = q.x * W; b.y = q.y * H; b.off = false;
    b.el.style.width = b.h * HOT_RATIO + 'px'; b.el.style.height = b.h + 'px';
  }
}
// u: 0 ще внизу, біля панорами .. 1 нагорі, серед куль
function drawTop(u, time, edge, dt, n = 0) {
  const { W, H } = g, on = (u > 0 || edge > 0) && n < 1, k = 1 - Math.exp(-dt * 9);
  if (opened && (u < .985 || n > .015)) closeCard();            // гортаємо далі: картка ховається
  const ready = u > .9 && n < .1;
  if (hotReady !== ready) { hotReady = ready; HOT.forEach(b => b.el.inert = !hotReady); }
  blurK += ((opened ? 1 : 0) - blurK) * k; if (blurK < .002) blurK = 0;
  high.style.transform = `translate3d(0,${on ? (-1.5 + edge * .2 + u * 1.08) * H : -3 * H}px,0)`;
  HOT.forEach((b, i) => {
    if (!on && b.off) return;
    b.off = !on;
    b.f += ((opened === b ? 1 : 0) - b.f) * k; if (b.f < .001) b.f = 0;
    let y = b.y - (1 - u) * (.95 + .25 * b.far) * H * b.far + n * 2 * b.far * H + Math.sin(time * (.5 + i * .06) + i * 2.1) * b.h * .022;
    let x = b.x + Math.sin(time * (.31 + i * .04) + i * 1.3) * b.h * .02;
    if (g.tall) { x = lerp(x, W / 2, b.f); y = lerp(y, focusY(), b.f); }    // на телефоні вибрана куля випливає вгору по центру
    b.el.style.transform = `translate3d(${on ? x - b.h * HOT_RATIO * .484 : -9999}px,${y - b.h / 2}px,0) rotate(${Math.sin(time * (.62 + i * .05) + i) * 1.6 * (1 - b.f)}deg) scale(${1 + b.f * .05})`;
  });
  for (const c of [...topFar, ...topNear]) putPuff(c, .12 + Math.sin(time * .27 + c.y * 20) * .04, (c.y - (g.tall ? 0 : c.lift || 0) - (1 - u) * 1.35 * c.far + n * 1.8 * c.far) * H, 1, W, H, on, blurK);
}
const focusY = () => Math.max(g.H * .24, HOT[0].h * .5 + 12);

/* ---------- Картка про навичку ---------- */
let calmP = -1, opened = null, hotReady = false, blurK = 0, cardTimer = 0;
const card = $('card'), veil = $('veil');
function fillCard(b) {
  const t = (TEXT[root.lang] || TEXT.uk).skills[b.key];
  $('cardTitle').textContent = t.title; $('cardText').textContent = t.text;
  $('cardList').replaceChildren(...t.list.map(v => { const li = document.createElement('li'); li.textContent = v; return li; }));
  card.style.setProperty('--tone', b.color);
}
function placeCard(b) {
  const { W, H } = g, w = card.offsetWidth, h = card.offsetHeight;
  if (g.tall) {
    const top = focusY() + b.h * .5;
    card.style.left = (W - w) / 2 + 'px'; card.style.top = Math.max(12, Math.min(top, H - h - 24)) + 'px';
  } else {                                      // поруч із кулею, з того боку, де більше місця
    const right = b.x < W / 2, gap = b.h * .5 * .6 + 34;
    card.style.left = clamp(right ? b.x + gap : b.x - gap - w, 20, W - w - 20) + 'px';
    card.style.top = clamp(b.y - b.h * .12 - h / 2, 28, Math.max(28, H - h - 28)) + 'px';
  }
}
function openCard(b) {
  clearTimeout(cardTimer);
  if (opened === b || !hotReady) return;
  if (opened) { opened.el.classList.remove('on'); opened.el.setAttribute('aria-expanded', 'false'); }
  opened = b; calmP = -1;
  b.el.classList.add('on'); b.el.setAttribute('aria-expanded', 'true');
  topBox.classList.add('open'); fillCard(b); placeCard(b);
  card.classList.remove('show'); void card.offsetWidth; card.classList.add('show');
}
function closeCard() {
  clearTimeout(cardTimer);
  if (!opened) return;
  opened.el.classList.remove('on'); opened.el.setAttribute('aria-expanded', 'false');
  opened = null; calmP = -1; topBox.classList.remove('open'); card.classList.remove('show');
}
const later = (fn, ms) => { clearTimeout(cardTimer); cardTimer = setTimeout(fn, ms); };
for (const b of HOT) {
  b.el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') opened === b ? clearTimeout(cardTimer) : later(() => openCard(b), opened ? 160 : 70); });
  b.el.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') later(closeCard, 220); });
  b.el.addEventListener('focus', () => { if (b.el.matches(':focus-visible')) openCard(b); });
  b.el.addEventListener('blur', () => { if (opened === b && !card.matches(':hover')) closeCard(); });
  b.el.addEventListener('click', e => { e.stopPropagation(); e.pointerType && e.pointerType !== 'mouse' && opened === b ? closeCard() : openCard(b); });
}
card.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') clearTimeout(cardTimer); });
card.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') later(closeCard, 220); });
card.addEventListener('click', e => e.stopPropagation());
$('cardClose').addEventListener('click', closeCard);
document.addEventListener('click', e => { if (!e.target.closest('#lang')) closeCard(); });
addEventListener('keydown', e => { if (e.key === 'Escape') closeCard(); });
function layoutPuffs(W, H, tall) {
  layoutHot(W, H, tall);
  for (const c of [...near, ...rows, ...topFar, ...topNear]) {
    c.off = false;
    c.pw = c.from === undefined ? c.w * (tall ? W * 1.45 : W) : c.w * (tall ? W * 1.05 : Math.max(W * .5, H * .7));
    c.ph = c.pw * PUFF[c.kind];
    for (const e of [c.el, c.soft]) if (e) { e.style.width = PUFF_PX + 'px'; e.style.height = PUFF_PX * PUFF[c.kind] + 'px'; }
  }
}
// out: наскільки хмара відсунута за свій край, у частках ширини
function putPuff(c, out, y, scale, W, H, shown, blurred) {
  const w = c.pw * scale, k = w / PUFF_PX, on = shown && y < H && y + c.ph * scale > -130;
  if (!on && c.off) return;
  c.off = !on;                                  // схована хмара просто чекає за екраном, щоб не готувати її заново
  const x = on ? (c.right ? W - w + out * w : w - out * w) : -9999;
  const t = `translate3d(${x}px,${y}px,0) scale(${c.right ? k : -k},${k})`;
  c.el.style.transform = t;
  if (c.soft) { c.soft.style.transform = t; c.soft.style.opacity = blurred; }
}

/* ---------- Фінал: ніч, сузір'я Лева з навичками і дівчина на місяці ---------- */
const night = $('night'), skyStars = [$('starsFar'), $('starsNear')], constel = $('constel'), finale = $('finale');
const moon = $('moon');
// сузір'я Лева за справжніми координатами зірок (градуси: x зліва направо, y вгору); key: навичка біля зірки
const LEO = {
  denebola: { x: 0,     y: 14.57, key: 'years',        at: [0, 1] },
  zosma:    { x: 8.27,  y: 20.52, key: 'requirements', at: [0, -1] },
  algieba:  { x: 21.06, y: 19.84, key: 'stakeholders', at: [-1, 1] },
  adhafera: { x: 21.84, y: 23.42 },
  rasalas:  { x: 27.5,  y: 26.01 },
  epsilon:  { x: 29.13, y: 23.77, key: 'ai',           at: [1, 0] },
  eta:      { x: 24.05, y: 16.76 },
  regulus:  { x: 23.81, y: 11.97, key: 'leadership',   at: [0, 1] },
  chertan:  { x: 8.24,  y: 15.43 }
};
const LEO_LINES = ['denebola zosma', 'zosma algieba', 'algieba adhafera', 'adhafera rasalas', 'rasalas epsilon', 'algieba eta', 'eta regulus', 'regulus chertan', 'chertan denebola', 'chertan zosma'].map(v => v.split(' '));
let nt = null;
function starPath(R, r, n = 5) {                                     // паперова зірка із заокругленими кутами
  const q = Array.from({ length: n * 2 }, (_, i) => { const a = -Math.PI / 2 + Math.PI * i / n, d = i % 2 ? r : R; return [Math.cos(a) * d, Math.sin(a) * d]; });
  const mid = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)], f2 = v => v.map(z => z.toFixed(1)).join(' ');
  return q.map((c, i) => { const a = q[(i + q.length - 1) % q.length], b = q[(i + 1) % q.length]; return `${i ? 'L' : 'M'}${f2(mid(c, a, .22))}Q${f2(c)} ${f2(mid(c, b, .22))}`; }).join('') + 'Z';
}
function layoutNight(W, H, tall) {
  const m = tall ? Math.min(H * .32, W * .8) : Math.min(H * .63, W * .41), d = Math.min(devicePixelRatio || 1, 2);
  nt = { m, x: tall ? W - m - W * .01 : W * .965 - m, y: H * .985 - m, tall, W, H, state: -1 };
  Object.assign(moon.style, { width: m + 'px', height: m + 'px' }); if (mg) moonShape();
  // розсип зірок: дрібні далекі й більші паперові
  skyStars.forEach((c, l) => {
    const r = rng(l ? 21 : 8), h = H * 1.25, x = c.getContext('2d'); c.width = W * d; c.height = h * d; c.style.height = h + 'px';
    x.setTransform(d, 0, 0, d, 0, 0);
    const count = Math.round((l ? 16 : 85) * clamp(W * H / 1.1e6, .55, 1.6));
    for (let i = 0; i < count; i++) {
      const R = l ? 3.5 + r() * 4.5 : .7 + r() * 1.3;
      x.save(); x.translate(r() * W, r() * h); x.rotate(r()); x.globalAlpha = l ? .85 : .35 + r() * .5;
      x.fillStyle = r() > .3 ? '#f6ebdd' : '#ffd98a';
      if (l) { x.shadowColor = 'rgba(4,8,20,.6)'; x.shadowBlur = 5 * d; x.shadowOffsetY = 2 * d; x.fill(new Path2D(starPath(R, R * .42, r() > .5 ? 5 : 4))); }
      else { x.beginPath(); x.arc(0, 0, R, 0, 7); x.fill(); }
      x.restore();
    }
  });
  // сузір'я
  const wide = tall ? Math.min(W * .74, H * .3) : Math.min(W * .45, H * .62), k = wide / 29.13;
  const left = tall ? (W - wide) / 2 - W * .02 : W * .085, top = H * (tall ? .118 : .085);
  const pos = q => [left + q.x * k, top + (26.01 - q.y) * k], labels = (TEXT[root.lang] || TEXT.uk).skills, names = Object.keys(LEO);
  const big = tall ? 9 : clamp(H * .0155, 10, 16), gap = tall ? 13 : 20;
  constel.setAttribute('viewBox', `0 0 ${W} ${H}`);
  constel.innerHTML = '<defs><radialGradient id="glow"><stop offset="0" stop-color="#fff3d0" stop-opacity=".55"/><stop offset="1" stop-color="#fff3d0" stop-opacity="0"/></radialGradient></defs>' +
    LEO_LINES.map(([a, b]) => { const [p, q] = [pos(LEO[a]), pos(LEO[b])]; return `<path class="ln" pathLength="1" d="M${p[0].toFixed(1)} ${p[1].toFixed(1)}L${q[0].toFixed(1)} ${q[1].toFixed(1)}"/>`; }).join('') +
    names.map((name, i) => {                     // такі самі зірки, як на тлі, лише більші та яскравіші
      const q = LEO[name], [x, y] = pos(q), R = q.key ? big : big * .72, shape = starPath(R, R * .42, i % 3 ? 5 : 4), [dx, dy] = q.at || [0, 0];
      const text = q.key ? `<text x="${dx * gap}" y="${dy * (gap + (tall ? 8 : 10)) + (dy < 0 ? 8 : dy ? 0 : 5)}" style="text-anchor:${dx < 0 ? 'end' : dx ? 'start' : 'middle'}">${labels[q.key].label}</text>` : '';
      return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><g class="st"><circle r="${(R * 2.6).toFixed(1)}" fill="url(#glow)"/><path d="${shape}" fill="${i % 3 === 1 ? '#ffe3a0' : '#fff8ea'}"/></g>${text}</g>`;
    }).join('');
  nt.lines = [...constel.querySelectorAll('.ln')]; nt.stars = [...constel.querySelectorAll('g > .st')]; nt.names = nt.stars.map(e => e.parentNode.querySelector('text'));
  // нитка тягнеться від зірки до зірки: для кожної лінії й зірки рахуємо, на якій частці шляху настає її черга
  let sum = 0; const reach = {};
  nt.span = LEO_LINES.map(([a, b]) => { const from = sum; reach[a] ??= sum; sum += Math.hypot(LEO[a].x - LEO[b].x, LEO[a].y - LEO[b].y); reach[b] ??= sum; return [from, sum]; }).map(v => v.map(z => z / sum));
  nt.at = names.map(v => reach[v] / sum * .95); nt.link = -1;
}
function drawNight(n, link, words, time) {
  if (!nt) return;
  const { m, W, H } = nt, on = n > 0;
  if (!on && nt.state === 0) return;
  nt.state = on ? 1 : 0;
  night.style.visibility = on ? 'visible' : 'hidden';
  night.style.opacity = smooth(ramp(n, .1, .7));
  const drop = 1 - n;
  skyStars.forEach((c, l) => c.style.transform = `translate3d(0,${-H * .22 - drop * H * (l ? .75 : .4)}px,0)`);
  constel.style.transform = `translate3d(0,${-drop * H * 1.05}px,0)`;
  if (nt.link !== link) { nt.link = link; nt.lines.forEach((e, i) => { const q = ramp(link, ...nt.span[i]); e.style.strokeDashoffset = 1 - q; e.style.visibility = q > 0 ? 'visible' : 'hidden'; }); }
  nt.stars.forEach((e, i) => {
    const lit = smooth(ramp(link, nt.at[i] - .06, nt.at[i] + .04)) * (link > 0 ? 1 : 0), pulse = 1 + Math.sin(time * 1.3 + i * 1.7) * .07;
    e.setAttribute('transform', `scale(${((.66 + .34 * lit) * pulse).toFixed(3)})`);
    e.style.opacity = .45 + .55 * lit; if (nt.names[i]) nt.names[i].style.opacity = lit;
  });
  // місяць тихенько гойдається
  const tilt = Math.sin(time * .45) * 1.4;
  moon.style.transform = `translate3d(${nt.x}px,${nt.y - drop * H * 1.5 + Math.sin(time * .6) * m * .008}px,0) rotate(${tilt}deg)`;
  drawMoon(time);
  // фраза й контакти з'являються одне за одним
  [...finale.children].forEach((e, i) => { const q = smooth(ramp(words, i * .22, i * .22 + .5)); e.style.opacity = q; e.style.transform = `translateY(${(1 - q) * 22}px)`; });
  finale.inert = words < .6; finale.style.visibility = words > 0 ? 'visible' : 'hidden';
}
/* Волосся дівчини на місяці: окреме маленьке полотно; місяць, голова й сукня нерухомі */
const moonCanvas = $('moonWind'), moonImg = $('moonImg');
let mg = null, mu = null;
function initMoon() {
  if (!moonImg.naturalWidth || !nt) return;
  const c = moonCanvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true });
  if (!c) return;
  const sh = (type, src) => { const o = c.createShader(type); c.shaderSource(o, src); c.compileShader(o); return o; }, pr = c.createProgram();
  c.attachShader(pr, sh(c.VERTEX_SHADER, 'attribute vec2 q;varying vec2 b;void main(){b=q;gl_Position=vec4(q.x*2.-1.,1.-q.y*2.,0.,1.);}'));
  c.attachShader(pr, sh(c.FRAGMENT_SHADER, `precision highp float;varying vec2 b;uniform sampler2D img;uniform float t;
    void main(){
      float h=max(0.,.4-b.y),edge=.21+2.2*h*h;                    // внутрішній край місяця, він не ворушиться
      float w=smoothstep(.53,.30,b.x)*smoothstep(edge+.014,edge+.052,b.x)*smoothstep(.19,.24,b.y)*(1.-smoothstep(.45,.5,b.y));     // лише пасма, дедалі більше до кінчиків
      float q=.53-b.x,g=.75+.25*sin(t*.4)+.15*sin(t*.9+1.);
      vec2 d=w*g*vec2(.0085*sin(t*1.25-q*8.),.0115*sin(t*1.85-q*15.+b.y*8.)+.0045*sin(t*3.1-q*29.-b.y*18.));
      gl_FragColor=texture2D(img,b-d);}`));
  c.linkProgram(pr); if (!c.getProgramParameter(pr, c.LINK_STATUS)) return;
  c.useProgram(pr);
  c.bindBuffer(c.ARRAY_BUFFER, c.createBuffer()); c.bufferData(c.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), c.STATIC_DRAW);
  const q = c.getAttribLocation(pr, 'q'); c.enableVertexAttribArray(q); c.vertexAttribPointer(q, 2, c.FLOAT, false, 0, 0);
  const k = document.createElement('canvas'); k.width = k.height = nt.m * g.dpr > 800 ? 2048 : 1024; k.getContext('2d').drawImage(moonImg, 0, 0, k.width, k.width);
  c.pixelStorei(c.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); c.bindTexture(c.TEXTURE_2D, c.createTexture());
  c.texImage2D(c.TEXTURE_2D, 0, c.RGBA, c.RGBA, c.UNSIGNED_BYTE, k);
  for (const [n, v] of [[c.TEXTURE_WRAP_S, c.CLAMP_TO_EDGE], [c.TEXTURE_WRAP_T, c.CLAMP_TO_EDGE], [c.TEXTURE_MIN_FILTER, c.LINEAR_MIPMAP_LINEAR], [c.TEXTURE_MAG_FILTER, c.LINEAR]]) c.texParameteri(c.TEXTURE_2D, n, v);
  c.generateMipmap(c.TEXTURE_2D);
  mu = c.getUniformLocation(pr, 't'); mg = c; moonShape();
}
function moonShape() { moonCanvas.width = moonCanvas.height = Math.round(nt.m * Math.min(devicePixelRatio || 1, 2)); }
moonCanvas.addEventListener('webglcontextlost', e => { e.preventDefault(); mg = null; });
moonCanvas.addEventListener('webglcontextrestored', initMoon);
function drawMoon(time) {
  const use = !!mg && !reduced.matches;
  if (moon.classList.contains('wind') !== use) moon.classList.toggle('wind', use);
  if (!use) return;
  mg.viewport(0, 0, moonCanvas.width, moonCanvas.height); mg.uniform1f(mu, time % 3600); mg.drawArrays(mg.TRIANGLE_STRIP, 0, 4);
}

/* Повернення на землю: швидкий плавний спуск крізь усі сцени; будь-який рух користувача його зупиняє */
const LAND_MS = 2800;
let landing = 0;
function land() {
  if (document.activeElement) document.activeElement.blur();
  if (reduced.matches) return scrollTo(0, 0);
  cancelAnimationFrame(landing);
  const from = scrollY, t0 = performance.now();
  const step = now => {
    const k = clamp((now - t0) / LAND_MS), e = k < .5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k);
    scrollTo({ top: from * (1 - e), behavior: 'instant' });
    landing = k < 1 ? requestAnimationFrame(step) : 0;
  };
  landing = requestAnimationFrame(step);
}
const stopLanding = () => { cancelAnimationFrame(landing); landing = 0; };
for (const e of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(e, stopLanding, { passive: true });
$('toEarth').addEventListener('click', land);
document.querySelectorAll('[data-stub]').forEach(a => a.addEventListener('click', e => e.preventDefault()));   // заглушки, доки немає справжніх посилань

/* Паперова трава перед ступнями: кущики, корінь нерухомий, вітер гне стебло дугою */
let blades = [];
function drawGrass(cx, footY, gh) {
  const r = rng(7), tones = [['#35525f', '#4f7078'], ['#456670', '#7b9a8c'], ['#3b5a66', '#64857f'], ['#4a6b6c', '#9db096']];
  const grad = (id, c0, c1, o) => `<linearGradient id="${id}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${c0}" stop-opacity="0"/><stop offset=".3" stop-color="${c0}" stop-opacity="${o}"/><stop offset="1" stop-color="${c1}" stop-opacity="${o}"/></linearGradient>`;
  let html = '<defs>' + tones.map((t, i) => grad('gr' + i, t[0], t[1], 1)).join('') + grad('grS', '#0f1c28', '#0f1c28', .3) + grad('grE', '#f6ebdd', '#f6ebdd', .38) + '</defs>';
  const list = [];
  // кущики: [зсув від дівчини, висота, кількість стебел]
  for (const [ox, size, count] of [[-.2, .1, 5], [-.115, .125, 6], [-.035, .085, 5], [.045, .095, 5], [.125, .12, 6], [.205, .09, 5]]) {
    const rootY = footY + gh * (.03 + r() * .018);
    for (let i = 0; i < count; i++) {
      const k = count > 1 ? i / (count - 1) * 2 - 1 : 0;                            // -1..1: від лівого краю кущика до правого
      const h = gh * size * (1 - .38 * Math.abs(k)) * (.82 + r() * .3), w = gh * (.0042 + r() * .0028);
      list.push({ x: cx + gh * (ox + k * .013), y: rootY + r() * gh * .006, h, w, lean: h * (k * .55 - .1 + (r() - .5) * .16),
        u: ox + k * .02, flex: h * (.6 + .4 * h / (gh * .135)) * (.85 + r() * .3), ph: r() * .8, tone: r() * 4 | 0 });
    }
  }
  for (const b of list) html += `<g><path transform="translate(1.6 1.8)" fill="url(#grS)"/><path fill="url(#gr${b.tone})" stroke="url(#grE)" stroke-width=".8"/></g>`;
  Object.assign(grass.style, { left: 0, top: 0, width: '100%', height: '100%' });
  grass.innerHTML = html;
  const groups = grass.querySelectorAll('g');
  blades = list.map((b, i) => Object.assign(b, { paths: [...groups[i].children] }));
  bendGrass(0, 0);
}
/* Спільний вітер, у той самий бік, що й волосся та сукня: пориви йдуть справа наліво */
function bendGrass(time, power) {
  const n = v => v.toFixed(2);
  for (const b of blades) {
    const t = time + b.u * 1.8;
    const gust = .5 + .3 * Math.sin(t * .6) + .2 * Math.sin(t * 1.03 + 1.3);        // сила пориву, 0..1
    const flutter = Math.sin(t * 2.2 + b.ph) * (.25 + .75 * gust);                  // пружне погойдування
    const dx = -power * b.flex * (.34 * gust + .05 * flutter);
    const { x, y, h, w, lean } = b, tip = lean + dx;
    const top = Math.sqrt(Math.max(h * h * .3, h * h + lean * lean - tip * tip));   // довжина стебла не змінюється
    const mx = x + tip * .22, my = y - top * .55;                                   // середина відхиляється менше, ніж кінчик
    const d = `M${n(x - w * .4)} ${n(y)}Q${n(mx - w * 1.5)} ${n(my)} ${n(x + tip)} ${n(y - top)}Q${n(mx + w * 1.5)} ${n(my)} ${n(x + w * .4)} ${n(y)}Z`;
    b.paths[0].setAttribute('d', d); b.paths[1].setAttribute('d', d);
  }
}

/* ---------- Клаптики паперу, вирізані з самої кульки ---------- */
let shards = null;
function buildShards() {
  const r = rng(42), list = [], src = balloonImg, N = src.naturalWidth;
  const R = g.d1 / 2 * 1.05, k = N / g.size, out = Math.min(g.dpr, 1.5);
  const rings = [[0, .3, 7], [.3, .56, 12], [.56, .8, 17], [.8, 1.03, 22]];
  rings.forEach(([r0, r1, n], ri) => {
    for (let i = 0; i < n; i++) {
      const a0 = (i + ri * .37) / n * Math.PI * 2, a1 = a0 + Math.PI * 2 / n, pts = [];
      const zig = 5;
      for (let j = 0; j <= zig; j++) { const a = lerp(a0, a1, j / zig), q = r1 * (r1 > 1 ? 1 : 1 + (j % 2 ? .06 : -.05) * r()); pts.push([Math.cos(a) * q * R, Math.sin(a) * q * R]); }
      if (r0) for (let j = zig; j >= 0; j--) { const a = lerp(a0, a1, j / zig), q = r0 * (1 + (j % 2 ? .06 : -.05) * r()); pts.push([Math.cos(a) * q * R, Math.sin(a) * q * R]); }
      else pts.push([0, 0]);
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      const x0 = Math.min(...xs) - 3, y0 = Math.min(...ys) - 3, w = Math.max(...xs) - x0 + 3, h = Math.max(...ys) - y0 + 3;
      const c = document.createElement('canvas'); c.width = Math.ceil(w * out); c.height = Math.ceil(h * out);
      const x = c.getContext('2d'); x.scale(out, out); x.translate(-x0, -y0);
      x.beginPath(); pts.forEach((p, j) => j ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.closePath();
      x.save(); x.clip();
      x.drawImage(src, -BALL.cx * g.size, -BALL.cy * g.size, g.size, g.size);
      x.globalCompositeOperation = 'source-atop'; x.lineWidth = 3; x.strokeStyle = 'rgba(255,236,190,.75)'; x.stroke(); x.restore();
      const mx = x0 + w / 2, my = y0 + h / 2, a = Math.atan2(my, mx) + (r() - .5) * .5;
      list.push({ c, w, h, mx, my, a, v: (.55 + r() * .75) * g.d1 * .4, spin: (r() - .5) * 7, flip: 3 + r() * 6, ph: r() * .6, fall: .75 + r() * .6, sway: (r() - .5) * 60 });
    }
  });
  shards = list;
}

/* Дрібне паперове конфеті, що повільно опускається після вибуху */
const bits = (() => {
  const r = rng(99), tones = ['#f7b021', '#ffd36b', '#f6ebdd', '#e2940c', '#fff6e4'];
  return Array.from({ length: 90 }, () => ({
    a: r() * Math.PI * 2, r0: Math.sqrt(r()) * .42, v: .25 + r() * .75, w: 5 + r() * 8, h: 4 + r() * 6,
    fall: .05 + r() * .09, sway: 10 + r() * 26, f: 1.4 + r() * 2.2, ph: r() * 6.28, flip: 3 + r() * 5, tone: tones[r() * 5 | 0], end: 2.6 + r() * 1.6
  }));
})();
function drawBits(t, cx, cy) {
  const burst = 1 - Math.exp(-4.2 * t), unit = clamp(Math.min(g.W, g.H) / 800, .7, 1.4);
  for (const b of bits) {
    const life = 1 - smooth(ramp(t, b.end - .9, b.end));
    if (!life) continue;
    const q = b.r0 * g.d1 + b.v * Math.max(g.W, g.H) * .42 * burst;
    const x = cx + Math.cos(b.a) * q + Math.sin(t * b.f + b.ph) * b.sway * unit * Math.min(1, t);
    const y = cy + Math.sin(b.a) * q * .8 + b.fall * g.H * t * Math.min(2.4, .6 + t);
    ctx.save(); ctx.globalAlpha = life; ctx.translate(x, y); ctx.rotate(b.ph + Math.sin(t * b.f) * .9);
    ctx.scale(unit, unit * (.2 + .8 * Math.abs(Math.cos(b.flip * t + b.ph))));
    ctx.fillStyle = b.tone; ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); ctx.restore();
  }
}

let canvasDirty = false;
function drawPop(t, cx, cy, scale) {
  const live = t > 0 && t < POP_SECONDS && cy < g.H * 1.45;   // під час підйому конфеті лишається внизу
  if (!live && !canvasDirty) return;            // у спокої полотно не чіпаємо
  canvasDirty = live;
  ctx.setTransform(g.popDpr, 0, 0, g.popDpr, 0, g.bleed * g.popDpr);
  ctx.clearRect(0, -g.bleed, g.W, g.H + g.bleed);
  if (!live) return;
  if (!balloonImg.naturalWidth) return;         // картинка не завантажилась: сцена має йти далі
  if (!shards) buildShards();
  const flash = clamp(1 - t / .32);
  if (flash) {
    const R = g.d1 * (.45 + t * 1.6), gr = ctx.createRadialGradient(cx, cy, R * .2, cx, cy, R);
    gr.addColorStop(0, `rgba(255,246,222,${.75 * flash})`); gr.addColorStop(1, 'rgba(255,246,222,0)');
    ctx.fillStyle = gr; ctx.fillRect(0, -g.bleed, g.W, g.H + g.bleed);
  }
  const burst = 1 - Math.exp(-5.5 * t), fade = 1 - smooth(ramp(t, SHARD_SECONDS * .62, SHARD_SECONDS));
  drawBits(t, cx, cy);
  ctx.globalAlpha = fade;
  if (fade > 0) for (const s of shards) {
    const x = cx + s.mx * scale + Math.cos(s.a) * s.v * burst + Math.sin(t * 4 + s.ph * 9) * s.sway * t;
    const y = cy + s.my * scale + Math.sin(s.a) * s.v * burst + s.fall * g.H * .27 * t * t;
    const shrink = scale * lerp(1, .62, burst);
    ctx.save(); ctx.translate(x, y); ctx.rotate(s.spin * t * .8);
    ctx.scale(shrink * (.25 + .75 * Math.abs(Math.cos(s.flip * t))), shrink);
    ctx.drawImage(s.c, -s.w / 2, -s.h / 2, s.w, s.h); ctx.restore();
  }
  ctx.globalAlpha = 1;
}

/* ---------- Дирижабль тягне банер ---------- */
const SHIP = { ratio: 2591 / 1384, tail: [.014, .4], keel: [[.36, .985], [.68, .985]] };   // місця кріплення мотузок
let f = null, flyK = 0, drag = 0;
function layoutFlight() {
  const { W, H, tall } = g, pad = 44;
  let sw, bw, bh, ship, ban, x, y;
  if (tall) {                                   // телефон: банер висить під дирижаблем
    sw = Math.min(W * .74, H * .36); bw = Math.min(W * .9, H * .56); bh = bw * .5;
    const sh = sw / SHIP.ratio;
    ship = [pad + (bw - sw) * .5, 0]; ban = [pad, sh + bh * .2];
    x = (W - bw) / 2 - pad; y = Math.max(H * .1, 84);
  } else {                                      // ноутбук: банер летить позаду
    const u = Math.min(W, H * 1.75);
    sw = u * .3; bw = u * .465; bh = bw * .325;
    const gap = u * .075, sh = sw / SHIP.ratio;
    ship = [pad + bw + gap, 0]; ban = [pad, sh * .42 - bh * .42];
    if (ban[1] < pad) { ship[1] += pad - ban[1]; ban[1] = pad; }
    x = (W - bw - gap - sw) / 2 - pad; y = Math.max(8, H * .2 - (ship[1] + sh * .5));
  }
  const sh = sw / SHIP.ratio;
  const cw = Math.ceil(Math.max(ban[0] + bw, ship[0] + sw) + pad), ch = Math.ceil(Math.max(ban[1] + bh * 1.2, ship[1] + sh) + pad);
  for (const c of [tow, clothCanvas]) {
    c.width = cw * g.dpr; c.height = ch * g.dpr;
    Object.assign(c.style, { width: cw + 'px', height: ch + 'px' });
  }
  Object.assign(airship.style, { width: sw + 'px', height: sh + 'px' });
  f = { sw, sh, bw, bh, ship, ban, x, y, cw, ch, art: null, shade: null,
    holes: tall ? [[.06, .055], [.94, .055]] : [[.014, .05], [.014, .95]] };   // отвори для мотузок: [від переднього краю, згори]
  buildBanner();
}

/* Банер малюється один раз на кожну мову, далі лише хвилюється */
function buildBanner() {
  if (!f) return;
  const { bw, bh } = f, k = g.dpr, t = TEXT[root.lang] || TEXT.uk, r = rng(5);
  const make = () => { const c = document.createElement('canvas'); c.width = Math.ceil(bw * k); c.height = Math.ceil(bh * k); const x = c.getContext('2d'); x.scale(k, k); return [c, x]; };
  // полотно: ліворуч ластівчин хвіст, праворуч край із отворами для мотузок; тильний аркуш трохи більший за передній
  const sheet = (x, i, notch) => {
    x.beginPath(); x.moveTo(bw - i, i); x.lineTo(i * 1.6, i); x.lineTo(i * 1.6 + notch, bh / 2); x.lineTo(i * 1.6, bh - i); x.lineTo(bw - i, bh - i); x.closePath();
  };
  const [c, x] = make(), notch = g.tall ? 0 : bh * .22, e = Math.max(3, bh * .035);
  sheet(x, 2, notch); x.fillStyle = '#e9a31b'; x.fill();
  x.save(); x.shadowColor = 'rgba(60,35,10,.5)'; x.shadowBlur = 4 * k; x.shadowOffsetY = 1.5 * k; sheet(x, e, notch); x.fillStyle = '#f8eedf'; x.fill(); x.restore();
  x.save(); sheet(x, e, notch); x.clip();
  for (let i = 0; i < bw * bh / 26; i++) {      // волокна паперу
    x.strokeStyle = r() > .5 ? 'rgba(255,255,255,.5)' : 'rgba(150,120,85,.13)'; x.lineWidth = .6;
    const px = r() * bw, py = r() * bh, a = (r() - .5) * .9, l = 2 + r() * 6;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
  }
  x.restore();
  sheet(x, e * 2.1, notch); x.strokeStyle = 'rgba(61,86,107,.42)'; x.lineWidth = Math.max(1, bh * .007); x.stroke();
  // металеві кільця, за які прив'язані мотузки
  for (const [u, v] of f.holes) {
    const R = Math.max(3.2, bh * .022), px = Math.min(bw - R - 3, bw * (1 - u)), py = clamp(bh * v, R + 3, bh - R - 3);
    x.beginPath(); x.arc(px, py, R, 0, 7); x.fillStyle = '#b9772a'; x.fill();
    x.beginPath(); x.arc(px, py, R * .5, 0, 7); x.fillStyle = '#4a3423'; x.fill();
  }
  // текст
  const L = notch + e * 3.4, R = bw - e * 3.6, mid = (L + R) / 2, room = R - L;
  const serif = 'Georgia,"Noto Serif","Times New Roman",serif', sans = getComputedStyle(document.body).fontFamily;
  const put = (text, y, size, font, color, space) => {
    const set = q => { x.font = font.replace('$', q); if ('letterSpacing' in x) x.letterSpacing = q * space + 'px'; };
    set(size); const w = x.measureText(text).width; if (w > room) set(size * room / w);
    x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    x.fillStyle = 'rgba(255,255,255,.9)'; x.fillText(text, mid, y + 1); x.fillStyle = color; x.fillText(text, mid, y);
  };
  const navy = '#26384a', small = '#33495c', brown = '#8f4a1c', dot = '  ·  ';
  if (g.tall) {                                 // на телефоні факти у два рядки, щоб були більші
    put(t.name, bh * .36, bh * .23, 'bold $px ' + serif, navy, .005);
    put(t.role, bh * .54, bh * .118, '700 $px ' + sans, brown, .02);
    put(t.facts[0], bh * .7, bh * .092, '600 $px ' + sans, small, .01);
    put(t.facts.slice(1).join(dot), bh * .83, bh * .092, '600 $px ' + sans, small, .01);
  } else {
    put(t.name, bh * .43, bh * .27, 'bold $px ' + serif, navy, .005);
    put(t.role, bh * .635, bh * .135, '700 $px ' + sans, brown, .02);
    put(t.facts.join(dot), bh * .81, bh * .098, '600 $px ' + sans, small, .01);
  }
  // м'яка тінь: сама фігура лишається за кадром, у текстуру потрапляє лише розмиття
  const [d, y] = make(), m = Math.max(5, bh * .05);
  y.shadowColor = '#142230'; y.shadowBlur = m * k; y.shadowOffsetX = bw * 2 * k; y.translate(-bw * 2, 0);
  sheet(y, m, notch); y.fill();
  f.art = c; f.shade = d;
  if (gl) upload();
}

/* ---------- Полотно банера: сітка, яку гне вітер (WebGL) ---------- */
const NX = 60, NY = 14, verts = new Float32Array((NX + 1) * (NY + 1) * 5), depth = new Float32Array((NX + 1) * (NY + 1));
let gl = null, loc = null, texArt = null, texShade = null;
function initCloth() {
  gl = clothCanvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true });
  if (!gl) return;
  const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); return o; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, `attribute vec2 p;attribute vec2 uv;attribute float l;uniform vec2 size;uniform vec2 off;varying vec2 t;varying float s;
    void main(){t=uv;s=l;vec2 q=(p+off)/size*2.-1.;gl_Position=vec4(q.x,-q.y,0.,1.);}`));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, `precision mediump float;varying vec2 t;varying float s;uniform sampler2D tex;uniform float shadow;
    void main(){vec4 c=texture2D(tex,t);if(shadow>0.){gl_FragColor=c*shadow;return;}
      float d=clamp(-s,0.,1.),h=clamp(s,0.,1.);
      c.rgb*=mix(vec3(1.),vec3(.52,.47,.46),d);          // тінь у складці
      c.rgb+=(vec3(1.,.98,.92)*c.a-c.rgb)*h*.3;          // світло на гребені
      gl_FragColor=c;}`));
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { gl = null; return; }
  gl.useProgram(pr);
  const idx = [];
  for (let i = 0; i < NX; i++) for (let j = 0; j < NY; j++) { const a = i * (NY + 1) + j, b = a + NY + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, verts.byteLength, gl.DYNAMIC_DRAW);
  [['p', 2, 0], ['uv', 2, 8], ['l', 1, 16]].forEach(([n, c, o]) => { const a = gl.getAttribLocation(pr, n); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, c, gl.FLOAT, false, 20, o); });
  loc = Object.fromEntries(['size', 'off', 'shadow'].map(n => [n, gl.getUniformLocation(pr, n)]));
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  texArt = gl.createTexture(); texShade = gl.createTexture();
}
function upload() {
  for (const [t, img] of [[texArt, f.art], [texShade, f.shade]]) {
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  }
}
clothCanvas.addEventListener('webglcontextlost', e => { e.preventDefault(); gl = null; });
clothCanvas.addEventListener('webglcontextrestored', () => { initCloth(); if (gl && f) upload(); });
initCloth();

/* Глибина складки в точці. u: 0 передній край .. 1 хвіст, v: 0 верх .. 1 низ */
function fold(u, v, t, gust) {
  const { bw, bh, holes } = f, k = bw / bh;
  const amp = bh * gust * (g.tall ? (.075 + .015 * u) * (.5 + .5 * v) : .062 + .085 * u);
  let z = amp * (Math.sin(6.4 * u + .9 * v - 2.5 * t) + .45 * Math.sin(12 * u - 1.6 * v - 3.9 * t + 1) + .2 * Math.sin(20 * u + 2.6 * v - 6.1 * t + 2.4));
  let free = 1, crease = 0;
  for (const [hu, hv] of holes) {               // біля мотузок полотно натягнуте, від них розходяться зморшки
    const dx = (u - hu) * k, dy = v - hv, d = Math.hypot(dx, dy);
    free *= 1 - Math.exp(-d * d * 14);
    crease += Math.exp(-d * 3) * Math.min(1, d * 5) * Math.sin(Math.atan2(dy, dx) * 11 + Math.sin(t * 1.7) * .5);
  }
  return z * free + crease * bh * .016;
}
function place(u, v, t, gust, z) {
  const { bw, bh } = f, belly = Math.sin(Math.PI * v), lead = Math.pow(1 - u, 7);
  if (g.tall) {
    const s = clamp((u - .06) / .88), sag = Math.sin(Math.PI * s) * .045;
    return [bw * (1 - u) + z * .2, bh * v + z * .42 + bh * sag * (1 - .35 * v)];
  }
  // передній край увігнутий між мотузками й дихає від вітру; хвіст трохи провисає
  const pull = lead * belly * bh * (.1 + .03 * Math.sin(t * 2.3));
  return [bw * (1 - u) - pull + z * .24, bh * v + z * .46 + bh * .07 * Math.pow(u, 1.7) * (1.2 - Math.min(.6, drag))];
}
function drawCloth(ox, oy, t, gust) {
  const { bw, bh } = f, hx = bw / NX, hy = bh / NY, R = NY + 1;
  for (let i = 0; i <= NX; i++) for (let j = 0; j <= NY; j++) depth[i * R + j] = fold(i / NX, j / NY, t, gust);
  for (let i = 0, n = 0; i <= NX; i++) for (let j = 0; j <= NY; j++, n += 5) {
    const o = i * R + j, i0 = Math.max(0, i - 1), i1 = Math.min(NX, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(NY, j + 1);
    const sx = (depth[i1 * R + j] - depth[i0 * R + j]) / ((i1 - i0) * hx), sy = (depth[i * R + j1] - depth[i * R + j0]) / ((j1 - j0) * hy);
    const q = place(i / NX, j / NY, t, gust, depth[o]);
    verts[n] = ox + q[0]; verts[n + 1] = oy + q[1]; verts[n + 2] = 1 - i / NX; verts[n + 3] = j / NY;
    verts[n + 4] = clamp(sx * 1.25 + sy * .55, -1, 1);     // світло падає зліва згори
  }
  gl.viewport(0, 0, clothCanvas.width, clothCanvas.height);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts);
  gl.uniform2f(loc.size, f.cw, f.ch);
  const pass = (tex, x, y, a) => { gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform2f(loc.off, x, y); gl.uniform1f(loc.shadow, a); gl.drawElements(gl.TRIANGLES, NX * NY * 6, gl.UNSIGNED_SHORT, 0); };
  pass(texShade, bh * .035, bh * .075, .42); pass(texArt, 0, 0, 0);
}

function drawFlight(time, still) {
  const on = flyK > .001 && flyK < 1.999, come = Math.min(1, flyK), go = Math.pow(Math.max(0, flyK - 1), 1.5);
  if (!f) return;
  if (!on) {                                    // чекає за краєм екрана вже готовий, щоб поява не смикалась
    if (!f.parked) flight.style.transform = `translate3d(${flyK > 1 ? g.W + 60 : -f.cw - 60}px,${f.y}px,0)`;
    f.parked = true; return;
  }
  f.parked = false;
  const { sw, sh, bw, bh, ship, ban } = f, live = still ? 0 : 1;
  const x = lerp(-f.cw - 60, f.x, 1 - Math.pow(1 - come, 1.7)) + go * (g.W - f.x + 70);
  flight.style.transform = `translate3d(${x}px,${f.y + Math.sin(come * Math.PI) * g.H * .035 + go * g.H * .1}px,0)`;
  // дирижабль
  const by = live * Math.sin(time * .9) * sh * .028, bx = live * Math.sin(time * .5) * sw * .008;
  const tilt = live * Math.sin(time * .7 + .6) * .9 - Math.min(1, drag) * 2;
  airship.style.transform = `translate3d(${ship[0] + bx}px,${ship[1] + by}px,0) rotate(${tilt}deg)`;
  prop.style.transform = `scaleY(${still ? 1 : .12 + .88 * Math.abs(Math.cos(time * 13))})`;
  const rad = tilt * Math.PI / 180, at = ([u, v]) => {
    const dx = (u - .5) * sw, dy = (v - .4) * sh;
    return [ship[0] + bx + sw / 2 + dx * Math.cos(rad) - dy * Math.sin(rad), ship[1] + by + sh * .4 + dx * Math.sin(rad) + dy * Math.cos(rad)];
  };
  // банер із невеликим запізненням повторює рух дирижабля
  const oy = ban[1] + live * Math.sin(time * .9 - .9) * sh * .035, ox = ban[0] + bx * .6 - (g.tall ? Math.min(1, drag) * bw * .05 : 0);
  const t = still ? 1.2 : time, gust = .82 + .2 * Math.sin(t * .47) + .13 * Math.sin(t * .83 + 2) + Math.min(.45, drag * .5);
  const c = tctx, d = g.dpr;
  c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, f.cw, f.ch);
  if (gl) drawCloth(ox, oy, t, gust); else c.drawImage(f.art, ox, oy, bw, bh);   // без WebGL банер просто рівний
  // мотузки
  const ends = f.holes.map(([u, v]) => { const q = gl ? place(u, v, t, gust, fold(u, v, t, gust)) : [bw * (1 - u), bh * v]; return [ox + q[0], oy + q[1]]; });
  const lw = Math.max(1.6, sw * .005), rope = (a, b, sag) => {
    c.lineCap = 'round';
    for (const [col, o] of [['rgba(25,40,54,.3)', 2.5], ['#fbf1e2', 0]]) {
      c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.moveTo(a[0] + o, a[1] + o);
      c.quadraticCurveTo((a[0] + b[0]) / 2 + o, (a[1] + b[1]) / 2 + sag + o, b[0] + o, b[1] + o); c.stroke();
    }
  };
  if (g.tall) { rope(at(SHIP.keel[1]), ends[0], 2); rope(at(SHIP.keel[0]), ends[1], 2); }
  else {                                        // одна мотузка від хвоста, далі вузол і дві стропи
    const tail = at(SHIP.tail), mid = (ends[0][1] + ends[1][1]) / 2, edge = Math.max(ends[0][0], ends[1][0]);
    const knot = [lerp(tail[0], edge, .42), lerp(tail[1], mid, .42) + bh * .012 * (1 + live * Math.sin(time * 2.1))];
    rope(tail, knot, bh * .012); for (const q of ends) rope(knot, q, bh * .01);
    c.fillStyle = '#e9d6ba'; c.beginPath(); c.arc(knot[0], knot[1], lw * 1.7, 0, 7); c.fill();
  }
}

/* Колір смуг браузера змінюється разом із небом */
let barColor = '';
function tintBars(t, u = 0, n = 0) {
  t = Math.round(t * 5) / 5; u = Math.round(u * 5) / 5; n = Math.round(n * 5) / 5;                    // кілька кроків замість зміни щокадру
  const c = 'rgb(' + [[112, 101, 89, 17], [137, 127, 116, 28], [158, 154, 145, 54]].map(([a, b, c, d]) => Math.round(lerp(lerp(lerp(a, b, t), c, u), d, n))).join(',') + ')';
  if (c === barColor) return;
  barColor = c; themeMeta.content = c;
  root.style.backgroundColor = document.body.style.backgroundColor = c;
}

/* ---------- Один кадр ---------- */
let popT = 0;
function frame(p, time, dt) {
  const { W, H } = g;
  const cam = smooth(ramp(p, ...T.camera));
  const popped = p >= T.pop;
  if (!popped) popT = Math.min(popT, SHARD_SECONDS);   // назад кулька збирається швидко
  popT = clamp(popT + (popped ? dt : -dt * (landing ? 11 : 2.6)), 0, POP_SECONDS);
  const opening = 1 - Math.pow(1 - clamp(popT / 1.5), 3);

  // фон
  const lift = under * (1 - smooth(ramp(p, 0, .065)));   // на старті сцена стоїть над панелями браузера
  const blur = smooth(ramp(p, ...T.blur));
  const landY = g.sy - lift + cam * CLIMB * H, landOn = landY + (g.tall ? -.9 : 0) * g.sh < H;
  ground.style.transform = `translate3d(${g.sx}px,${landY}px,0)`;
  if (landOn) flyBirds(ground, g.sw, time);
  groundSoft.style.opacity = blur;
  const climb = ramp(p, ...T.climb), up = smooth(climb);
  air.style.transform = `translate3d(0,${(cam * CLIMB * H * .5 + up * H * .6) % 750}px,0)`;
  // краєвид проступає за хмарами й плавно стає на місце; до того він уже готовий, лише невидимий
  const u = smooth(ramp(p, ...T.higher)), edge = smooth(ramp(p, 1.56, 1.67));
  const n = smooth(ramp(p, ...T.night));
  drawTop(u, time, edge, dt, n);
  drawNight(n, smooth(ramp(p, ...T.link)), ramp(p, ...T.words), time);
  const away = Math.pow(1 - ramp(p, ...T.zoom), 1.5);   // 1: краєвид найближче, 0: на своєму місці
  const skyA = smooth(ramp(climb, .2, .62)), skyY = g.skyRest - away * H * (g.tall ? .03 : .05) + u * H * 1.08, skyS = 1.02 + .17 * away;
  const skyOn = skyA > 0 && u < .995, open = smooth(ramp(p, ...T.release));
  sky.style.opacity = p < .3 ? 0 : sg ? (skyOn ? skyA : 0) : Math.max(.004, skyA);
  sky.style.transform = `translate3d(${g.kx}px,${skyY}px,0) scale(${skyS})`;
  if (skyOn) flyBirds(sky, g.kw, time);
  drawScene(time, landOn ? { x: g.sx, y: landY, w: g.sw, h: g.sh, alpha: 1, blur, open } : null,
    skyOn ? { x: g.kx - g.kw * (skyS - 1) / 2, y: skyY - g.kh * (skyS - 1) / 2, w: g.kw * skyS, h: g.kh * skyS, alpha: skyA } : null);
  tintBars(smooth(ramp(climb, .25, .6)), u, n);
  near.forEach((c, i) => {
    const arrive = 1 - smooth(ramp(p, .34 + i * .03, .68)), q = climb * c.far;
    const y = (c.y - arrive * (1.2 + c.far * .3)) * H + q * H * 1.9, s = 1 + q * 1.1;
    putPuff(c, .06 + q * .25 + Math.sin(time * .3 + i * 1.9) * .035, y + Math.sin(time * .4 + i * 1.3) * c.ph * .02, s, W, H, true, 1 - opening);
  });
  rows.forEach((c, i) => {
    const q = ramp(climb, c.from, c.from + .7), s = lerp(.8, 1.4, q);
    const y = lerp(-c.ph * .8 - 130, H + 40, q);
    putPuff(c, .34 - .3 * Math.sin(Math.PI * q) + q * q * .2 + Math.sin(time * .35 + i) * .006, y, s, W, H, q > 0 && q < 1, 0);
  });
  clouds.forEach((c, i) => {
    const y = lerp(i ? -1.15 : g.tall ? .05 : -.62, i ? 1.9 : g.tall ? 2.3 : 2.0, cam) * H - lift, drift = Math.sin(time * .23 + i * 2) * g.cw * .045, bob = Math.sin(time * .34 + i) * g.cw * .012;
    c.style.transform = i ? `translate3d(${drift - g.cw * .05}px,${y + bob}px,0) scaleX(-1)` : `translate3d(${W - g.cw * .95 + drift}px,${y + bob}px,0)`;
  });

  // дівчина
  girlRelease.style.opacity = open > .5 ? 1 : open * 2;
  girlHold.style.opacity = open > .5 ? 2 - open * 2 : 1;
  if (!touch && !reduced.matches && cam < .5) bendGrass(time, 1);

  // кулька
  const free = smooth(ramp(p, .055, .16));
  const rise = smooth(ramp(p, ...T.rise)), grow = ramp(p, ...T.grow), strain = ramp(p, ...T.strain);
  const sway = Math.sin(time * 1.05), calm = 1 - .8 * grow;
  const arc = Math.sin(rise * Math.PI);
  let bx = lerp(g.start.x, W * .5, rise) + sway * g.d0 * .07 * calm + arc * W * .035 * Math.sin(rise * 7);
  let by = lerp(g.start.y - lift, H * .5, smooth(rise)) - arc * H * .06 + Math.cos(time * .8) * g.d0 * .035 * calm;
  const d = g.d0 * Math.pow(g.d1 / g.d0, smooth(grow)) * (1 + .055 * strain * strain);
  const shake = strain * strain * 2.4 * (popped ? 0 : 1);
  bx += Math.sin(time * 47) * shake; by += Math.cos(time * 53) * shake;
  const tilt = sway * 2.6 * calm + Math.sin(rise * 7) * 4 * arc;
  const s = d / g.d1, rad = tilt * Math.PI / 180;
  const ox = BALL.cx * g.size * s, oy = BALL.cy * g.size * s;
  balloon.style.transform = `translate3d(${bx}px,${by}px,0) rotate(${tilt}deg) translate(${-ox}px,${-oy}px) scale(${s})`;
  balloon.style.visibility = popT > 0 ? 'hidden' : 'visible';

  // нитка
  const kd = (BALL.knotY - BALL.cy) * g.size * s;
  const kx = bx - Math.sin(rad) * kd, ky = by + Math.cos(rad) * kd;
  const len = Math.hypot(g.hand.x - g.start.x, g.hand.y - (g.start.y + (BALL.knotY - BALL.cy) * g.size * g.d0 / g.d1)) * Math.sqrt(d / g.d0);
  const handY = g.hand.y - lift + cam * CLIMB * H;
  const dropY = popT * popT * H * .9;
  const ex = lerp(g.hand.x, kx + Math.sin(time * 1.4) * len * .1 - Math.sin(rad) * len, free);
  const ey = lerp(handY, ky + len, free);
  const bend = len * .09 * (1 + free * .8), wob = Math.sin(time * 1.7) * .4 + 1;
  const path = `M${kx} ${ky + dropY}C${kx - bend * wob} ${ky + (ey - ky) * .33 + dropY} ${ex + bend * 1.3 * wob} ${ky + (ey - ky) * .66 + dropY} ${ex} ${ey + dropY}`;
  string.setAttribute('d', path); stringShade.setAttribute('d', path);
  const sw = clamp(g.sh * .0024, 1.5, 3) * Math.pow(d / g.d0, .45);
  string.style.strokeWidth = sw; stringShade.style.strokeWidth = sw;
  stringShade.style.transform = `translate(${sw * 1.6}px,${sw * 1.2}px)`;
  stringLayer.style.opacity = 1 - clamp(popT / .7);

  drawPop(popT, W * .5, H * (.5 + up * 1.6), 1.055);

  // дирижабль: його веде прокрутка, але не швидше, ніж може летіти
  const want = popped ? ramp(p, ...T.fly) + ramp(p, ...T.leave) : 0,   // 0..1 прилітає, 1..2 відлітає
     limit = landing ? 9 : popped && u < .3 ? 1.1 : 4;   // серед куль дирижабль уже не затримується
  const speed = clamp((want - flyK) * (landing ? 16 : 7), -limit, limit);
  flyK = clamp(flyK + speed * dt, 0, 2); if (Math.abs(want - flyK) < .0005) flyK = want;
  drag += (Math.abs(speed) * 1.6 - drag) * Math.min(1, dt * 3);
  drawFlight(time, false);
  flight.style.opacity = popped || !flyK ? 1 - ramp(u, .6, .85) : clamp(popT / .8);

  // стрілка на старті й ще раз після вибуху: далі теж є що гортати
  hint.style.opacity = popped ? ramp(popT, 2, 2.8) * (1 - ramp(p, .81, .85)) : 1 - ramp(p, .01, .04);
  langBox.classList.toggle('on', popT > .35);
}

/* Без анімації: дві спокійні сцени з плавним переходом */
function calmFrame(p) {
  const t = smooth(ramp(p, .12, .28)), u = smooth(ramp(p, .42, .56)), n = smooth(ramp(p, .74, .9));
  frame(0, 0, 10);
  tintBars(t, u, n); sky.style.opacity = t; hint.style.opacity = 1 - t;
  sky.style.transform = `translate3d(${g.kx}px,${g.skyRest}px,0)`;
  balloon.style.opacity = 1 - t; stringLayer.style.opacity = 1 - t;
  flyK = t > 0 ? 1 : 0; drag = 0; drawFlight(0, true); flight.style.opacity = t * (1 - u);
  if (u > 0) drawTop(1, 0, 1, 10, n > .02 ? .02 : 0);
  drawNight(n > 0 ? 1 : 0, 1, n > 0 ? 1 : 0, 0); night.style.opacity = n;
  topBox.style.opacity = u;
  langBox.classList.toggle('on', t > .8);
}

/* ---------- Цикл ---------- */
const progress = () => clamp(-journey.getBoundingClientRect().top / (journey.offsetHeight - g.H)) * (reduced.matches ? 1 : END);
let shown = null, last = 0, wasCalm = false;
function tick(now) {
  const dt = Math.min(.05, (now - (last || now)) / 1000); last = now;
  const target = progress();
  if (reduced.matches) {
    if (calmP !== target) calmFrame(calmP = target);
    wasCalm = true; shown = target;
  } else {
    if (wasCalm) { sky.style.opacity = balloon.style.opacity = topBox.style.opacity = ''; wasCalm = false; calmP = -1; flyK = 0; }
    shown = shown === null ? target : shown + (target - shown) * (1 - Math.exp(-dt * 8));
    if (Math.abs(target - shown) < .0002) shown = target;
    frame(shown, now / 1000, dt);
  }
  requestAnimationFrame(tick);
}

/* ---------- Мова ---------- */
const TEXT = {
  // ЧЕРНЕТКА: тексти skills треба перевірити з Оленою
  uk: { close: 'Закрити', final: 'Я з’єдную точки між ідеєю та результатом', cv: 'Завантажити CV', earth: 'Повернутися на землю', skills: {
    years: { label: 'Досвід', title: '7+ років у бізнес-аналізі', text: 'Понад сім років допомагаю бізнесу й командам розробки створювати продукти, які розв\'язують реальні задачі.', list: ['Домен: e-commerce', 'Роль: старша бізнес-аналітикиня', 'Також Scrum Master'] },
    requirements: { label: 'Вимоги', title: 'Робота з вимогами', text: 'Перетворюю ідеї бізнесу на зрозумілі вимоги, за якими команда може впевнено працювати.', list: ['Інтерв\'ю та воркшопи для збору вимог', 'User stories з критеріями приймання', 'Зрозумілий і пріоритезований беклог'] },
    stakeholders: { label: 'Стейкхолдери', title: 'Робота зі стейкхолдерами', text: 'Поєдную бізнес і розробку, щоб усі однаково розуміли мету та очікуваний результат.', list: ['З\'ясовую справжні потреби кожної сторони', 'Узгоджую обсяг робіт і пріоритети', 'Тримаю всіх у курсі прогресу'] },
    ai: { label: 'AI', title: 'AI в щоденній роботі', text: 'Використовую AI як помічника: він прискорює рутину, а рішення лишаються за людьми.', list: ['Чернетки документації та user stories', 'Підсумки зустрічей і досліджень', 'Пошук прогалин у вимогах'] },
    leadership: { label: 'Лідерство', title: 'Лідерство', text: 'Як Scrum Master допомагаю команді тримати ритм і зосереджуватися на результаті.', list: ['Проводжу Scrum-події', 'Допомагаю усувати перешкоди', 'Підтримую колег і ділюся знаннями'] }
  }, title: 'Олена Гулько | CV', name: 'Олена Гулько', role: 'Старша бізнес-аналітикиня', facts: ['7+ років досвіду', 'E-commerce', 'Scrum Master'], group: 'Мова сайту', scene: 'Дівчина відпускає жовту повітряну кульку. Кулька піднімається в небо, лопається, відкривається краєвид над хмарами, і прилітає дирижабль із банером. Вище в небі літають п\'ять різнокольорових повітряних куль. Ще вище, у нічному небі, дівчина сидить на місяці, а зірки з\'єднуються в сузір\'я Лева.' },
  en: { close: 'Close', final: 'I connect the dots between idea and outcome', cv: 'Download CV', earth: 'Back to earth', skills: {
    years: { label: 'Experience', title: '7+ years in business analysis', text: 'For more than seven years I have been helping businesses and development teams build products that solve real problems.', list: ['Domain: e-commerce', 'Role: Senior Business Analyst', 'Also a Scrum Master'] },
    requirements: { label: 'Requirements', title: 'Requirements', text: 'I turn business ideas into clear requirements that a team can confidently build from.', list: ['Interviews and workshops to gather needs', 'User stories with acceptance criteria', 'A clear, prioritised backlog'] },
    stakeholders: { label: 'Stakeholders', title: 'Stakeholder management', text: 'I connect business and development so that everyone shares the same goal and expectations.', list: ['Finding out what each side really needs', 'Agreeing on scope and priorities', 'Keeping everyone up to date'] },
    ai: { label: 'AI', title: 'AI in everyday work', text: 'I use AI as an assistant: it speeds up routine work, while decisions stay with people.', list: ['Drafts of documentation and user stories', 'Summaries of meetings and research', 'Spotting gaps in requirements'] },
    leadership: { label: 'Leadership', title: 'Leadership', text: 'As a Scrum Master I help the team keep its rhythm and stay focused on results.', list: ['Running Scrum events', 'Helping to remove blockers', 'Supporting colleagues and sharing knowledge'] }
  }, title: 'Olena Hulko | CV', name: 'Olena Hulko', role: 'Senior Business Analyst', facts: ['7+ years of experience', 'E-commerce', 'Scrum Master'], group: 'Site language', scene: 'A girl lets go of a yellow balloon. It rises into the sky, pops, and reveals a view above the clouds, where an airship tows a banner. Higher up, five colourful hot air balloons are floating. At the very top, in the night sky, the girl sits on the moon while stars join into the constellation Leo.' }
};
function setLang(l, save) {
  const t = TEXT[l]; if (!t) return;
  document.documentElement.lang = l; document.title = t.title;
  langBox.setAttribute('aria-label', t.group); $('sceneText').textContent = t.scene;
  $('cvName').textContent = t.name; $('cvRole').textContent = t.role; $('cvFacts').textContent = t.facts.join(', ');
  $('cvSkills').replaceChildren(...HOT.flatMap(b => { const k = t.skills[b.key]; return [['h2', k.title], ['p', k.text + ' ' + k.list.join('; ') + '.']].map(([n, v]) => { const e = document.createElement(n); e.textContent = v; return e; }); }));
  for (const b of HOT) {                        // написи на стрічках; довгі слова трохи зменшуються, щоб уміститися
    const text = b.el.querySelector('text'), label = t.skills[b.key].label;
    b.el.setAttribute('aria-label', label); text.style.fontSize = ''; text.firstElementChild.textContent = label;
    const w = text.getComputedTextLength(); if (w > 460) text.style.fontSize = 62 * 460 / w + 'px';
  }
  $('finalWords').textContent = t.final; $('cvFile').textContent = t.cv; $('toEarthText').textContent = t.earth;
  if (nt) { layoutNight(nt.W, nt.H, nt.tall); }
  $('cardClose').setAttribute('aria-label', t.close);
  if (opened) { fillCard(opened); placeCard(opened); }
  buildBanner(); calmP = -1;
  langBox.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === l));
  if (save) try { localStorage.setItem('lang', l); } catch {}
}
langBox.addEventListener('click', e => { const b = e.target.closest('button'); if (b) setLang(b.dataset.lang, true); });
let saved; try { saved = localStorage.getItem('lang'); } catch {}
setLang(TEXT[saved] ? saved : 'uk');

/* ---------- Старт ---------- */
let lastW = 0, lastH = 0;
function relayout() {
  if (touch && innerWidth === lastW) return;      // зміна лише висоти = рух адресного рядка
  fixHeight();
  if (view.clientWidth === lastW && view.clientHeight === lastH) return;
  lastW = view.clientWidth; lastH = view.clientHeight;
  layout(); calmP = -1; canvasDirty = true;
}
addEventListener('resize', relayout);
addEventListener('orientationchange', () => setTimeout(relayout, 250));
relayout();
// усі зображення розкодовуємо до початку руху, щоб перша прокрутка не смикалась
const load = (i, tries = 3) => i.decode().catch(() => {   // якщо мережа підвела, пробуємо ще раз
  if (!tries || i.naturalWidth) return;
  return new Promise(r => setTimeout(r, 600)).then(() => { const src = i.src; i.removeAttribute('src'); i.src = src; return load(i, tries - 1); });
});
const ready = Promise.all([...stage.querySelectorAll('img')].map(i => load(i)));
Promise.race([ready, new Promise(r => setTimeout(r, 2500))]).then(() => { initScene(); initMoon(); requestAnimationFrame(tick); });
frame(0, 0, 0);
})();
