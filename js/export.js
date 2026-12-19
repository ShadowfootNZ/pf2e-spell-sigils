// Spell Sigils: still-image and video export.

/* ---------------- the sigil as a standalone SVG ---------------- */
const EXPORT_MAX = 1200; // a PNG's long side, in pixels
const ANIMATION = {size:720, fps:30, hold:2000, bitrate:3e6};
// `alpha`: whether the format can be transparent. H.264 has no alpha channel; WebM keeps one beside the
// colour, as a second VP9 stream (makeAnimation)
const FORMATS = {
  mp4:  {label:'MP4', mime:'video/mp4', ext:'mp4', codec:'avc1.42001f', script:'js/vendor/mp4-muxer.js', alpha:false,
         muxer: target => new Mp4Muxer.Muxer({target, video:{codec:'avc', width:ANIMATION.size, height:ANIMATION.size, frameRate:ANIMATION.fps},
           fastStart:'in-memory', firstTimestampBehavior:'offset'}), target: () => new Mp4Muxer.ArrayBufferTarget()},
  webm: {label:'WebM', mime:'video/webm', ext:'webm', codec:'vp09.00.10.08', script:'js/vendor/webm-muxer.js', alpha:true,
         muxer: (target, alpha) => new WebMMuxer.Muxer({target, video:{codec:'V_VP9', width:ANIMATION.size, height:ANIMATION.size, frameRate:ANIMATION.fps, alpha},
           firstTimestampBehavior:'offset'}), target: () => new WebMMuxer.ArrayBufferTarget()},
};

// A baked SVG uses one predictable colour notation. Canvas parses every CSS colour form used by the
// live drawing, then gives it back in a form that can be reduced to six-digit hex.
const exportColourContext = document.createElement('canvas').getContext('2d');
function exportColourHex(value){
  if (!value || value === 'none' || value === 'transparent') return 'none';
  exportColourContext.fillStyle = '#010203';
  exportColourContext.fillStyle = value;
  const parsed = exportColourContext.fillStyle.toLowerCase();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(parsed);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  if (/^#[0-9a-f]{6}$/.test(parsed)) return parsed;
  const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/.exec(parsed);
  if (!rgb || (rgb[4] !== undefined && Number(rgb[4]) !== 1)) return rgb && Number(rgb[4]) === 0 ? 'none' : null;
  return `#${[rgb[1], rgb[2], rgb[3]].map(n => Math.round(Number(n)).toString(16).padStart(2, '0')).join('')}`;
}

// Read the source paint from attributes rather than computed style: in parchment mode computed style is
// already the reduced ink palette. SVG paint inherits, and filled symbol details commonly use currentColor.
function sourcePaint(element, prop, boundary){
  for (let e = element; e; e = e.parentElement){
    if (e.hasAttribute(prop)){
      const value = e.getAttribute(prop);
      return value.toLowerCase() === 'currentcolor' ? sourcePaint(element, 'color', boundary) : value;
    }
    if (e === boundary) break;
  }
  return prop === 'fill' ? 'black' : 'none';
}

function exportInkRole(element){
  if (element.closest('[data-part="glyph"], [data-part="skill"]')) return 'glyph';
  const owner = element.closest('[data-ink]');
  const role = owner && owner.getAttribute('data-ink');
  return /^s[0-3]$/.test(role || '') ? `ink-${Number(role.slice(1)) + 1}` : role;
}

// Clone the current sigil as standalone SVG. `box` fixes the frame; `ground` adds the mode's background;
// `tint` adds the resting glow; `bake` replaces CSS with attributes for other SVG readers. The clone is
// captured synchronously so every computed value comes from one moment.
function sigilSvgClone({keepComets = false, box = null, size = EXPORT_MAX, ground = false, tint = true, bake = false} = {}){
  const svgEl = document.getElementById('sigil');
  // the live viewBox widens past 0 0 600 600 only enough to keep ring medallions on screen (buildSigil),
  // and #sigil's own overflow:visible lets the glow spill further. A standalone exported SVG has
  // no such CSS to inherit, so it clips to its viewBox by default; getBBox() finds the *actual* rendered
  // extent (geometry only, not filter/glow spread, hence the generous padding) and the export uses that
  // instead of the nominal canvas size.
  if (!box){
    const bbox = document.getElementById('sigilRoot').getBBox(), pad = 40;
    box = {x:bbox.x - pad, y:bbox.y - pad, w:bbox.width + pad*2, h:bbox.height + pad*2};
  }
  const clone = svgEl.cloneNode(true);
  // the draw-on animations hold each element at its finished state without writing it back, and inline
  // they still say "undrawn": a raw clone would serialize the undrawn markup. Nor can commitStyles() be
  // trusted to write it back, since the browser drops a finished draw-on animation once an idle pulse
  // takes over the same element's opacity. So each element in the clone takes what's on screen: the
  // computed values of the three properties the animations move
  const liveEls = svgEl.querySelectorAll('*'), cloneEls = clone.querySelectorAll('*');
  if (!bake){
    liveEls.forEach((e, i) => {
      const cs = getComputedStyle(e), c = cloneEls[i].style;
      c.opacity = (!keepComets && e.dataset.heightenRestOpacity) || cs.opacity;
      if (keepComets && e.dataset.heightenRestWidth) c.strokeWidth = cs.strokeWidth;
      c.strokeDasharray = cs.strokeDasharray; c.strokeDashoffset = cs.strokeDashoffset;
    });
  } else {
    // Baked, every colour and opacity is an attribute, which any SVG reader understands, where Word and
    // others ignore CSS. Shapes also retain their parchment and source-colour roles for later editing.
    // A finished draw-on stroke is solid, so its dash goes, leaving only a drawing's own dashes. What the
    // ink rules hide goes, and so do the filters: ink doesn't glow. Nothing here touches an element's style
    // property: Chrome then writes an empty style attribute even once it's removed
    const SHAPES = new Set(['path', 'line', 'circle', 'ellipse', 'polygon', 'polyline', 'rect']);
    const hidden = [];
    liveEls.forEach((e, i) => {
      const cs = getComputedStyle(e), c = cloneEls[i];
      if (c.closest('defs')) return;
      const opacity = (!keepComets && e.dataset.heightenRestOpacity) || cs.opacity;
      if (cs.display === 'none' || opacity === '0'){ hidden.push(c); return; }
      c.removeAttribute('style'); c.removeAttribute('filter'); c.removeAttribute('color');
      c.removeAttribute('data-ink'); c.removeAttribute('data-colour');
      if (opacity !== '1') c.setAttribute('opacity', opacity); else c.removeAttribute('opacity');
      if (!SHAPES.has(c.localName)){
        c.removeAttribute('stroke'); c.removeAttribute('fill');
        return;
      }
      const roles = new Set();
      for (const prop of ['stroke', 'fill']){
        if (prop === 'fill' && c.localName === 'line'){ c.removeAttribute('fill'); continue; } // a line has no inside
        const hex = exportColourHex(cs[prop]);
        if (!hex) throw new Error(`Can't bake SVG colour ${cs[prop]}`);
        c.setAttribute(prop, hex);
        if (hex !== 'none'){
          const source = sourcePaint(e, prop, svgEl);
          const role = sigilSourceColours.get(source);
          if (role) roles.add(role);
          else if (!e.closest('.comet, [data-part="halos"]')) throw new Error(`No source role for ${source}`);
        }
      }
      if (['stroke', 'fill'].some(prop => c.getAttribute(prop) && c.getAttribute(prop) !== 'none') && !e.closest('.comet, [data-part="halos"]')){
        const ink = exportInkRole(e);
        if (!ink) throw new Error(`No ink role for ${e.localName}`);
        if (roles.size !== 1) throw new Error(`Expected one source role for ${e.localName}, found ${roles.size}`);
        c.setAttribute('data-ink', ink);
        c.setAttribute('data-colour', [...roles][0]);
      }
    });
    hidden.forEach(c => c.remove());
    clone.querySelectorAll('filter, style').forEach(f => f.remove()); // the slot inks' <style> too, now in the attributes
    clone.querySelector('#sigilRoot').removeAttribute('filter');
    clone.removeAttribute('style'); // the live sigil's glow colour, for the stylesheet
  }
  // the comets are light passing over the drawing, not part of a still image of it
  if (!keepComets) clone.querySelectorAll('.comet').forEach(c => c.remove());
  if (bake){
    const sourceByRole = new Map([...sigilSourceColours].map(([colour, role]) => [role, colour]));
    const used = [...new Set([...clone.querySelectorAll('#sigilRoot [data-colour]')].map(e => e.getAttribute('data-colour')))].sort();
    const colours = used.map(id => {
      const source = exportColourHex(sourceByRole.get(id));
      if (!source || source === 'none') throw new Error(`No source colour for ${id}`);
      return {id, source};
    });
    const metadata = el('metadata', {id:'spell-sigil-palette', 'data-format':'application/json'});
    metadata.textContent = JSON.stringify({version:1, colours});
    clone.insertBefore(metadata, clone.firstChild);
  }
  clone.setAttribute('xmlns', NS);
  clone.setAttribute('viewBox', `${box.x.toFixed(1)} ${box.y.toFixed(1)} ${box.w.toFixed(1)} ${box.h.toFixed(1)}`);
  // the image's own size, keeping the box's aspect ratio. The image is given this size, not left to its
  // natural one: with only a viewBox, an SVG image comes out 150px tall, and Safari draws its filters at
  // that size before scaling up, which left iPad copies soft, with blurred doubled lines
  const scale = size / Math.max(box.w, box.h), width = Math.round(box.w*scale), height = Math.round(box.h*scale);
  clone.setAttribute('width', width); clone.setAttribute('height', height);
  const layGround = (id, stops, cy) => {
    const g = el('radialGradient', {id, cx:'50%', cy, r:'70%'});
    stops.forEach(([offset, color]) => g.appendChild(el('stop', {offset, 'stop-color':color})));
    clone.querySelector('defs').appendChild(g);
    clone.insertBefore(el('rect', {x:box.x, y:box.y, width:box.w, height:box.h, fill:`url(#${id})`}), clone.firstChild);
  };
  // parchment gets the paper laid in and the ink rules embedded, since the paper is CSS on the stage and
  // the ink rules are a stylesheet, neither of which the standalone clone has; baked, the ink is already
  // in the attributes
  if (document.querySelector('.stage').classList.contains('parchment')){
    if (ground) layGround('paper', PARCHMENT.paper.map((c, i) => [[0, 0.7, 1][i], c]), '50%');
    if (!bake) clone.insertBefore(Object.assign(document.createElementNS(NS, 'style'), {textContent: inkRules('')}), clone.firstChild);
    // an inked sigil doesn't glow; on screen the stylesheet takes off any glow filter the sigil carries
    clone.querySelector('#sigilRoot').removeAttribute('filter');
  } else {
    // the page's own ground, as body's background in css/app.css draws it
    if (ground) layGround('ground', [[0, '#0b0d16'], [1, '#05060a']], '30%');
    // the glow filter, which on screen the sigil carries only while the glow shows: at rest its 0px halos
    // lay the faint tint that the stylesheet's drop-shadows give the live sigil, and the clone has no
    // stylesheet. Without the tint, the clone carries the filter just when the sigil does
    if (tint && !bake) clone.querySelector('#sigilRoot').setAttribute('filter', 'url(#sigilGlow)');
  }
  return { svgString: new XMLSerializer().serializeToString(clone), width, height };
}
function captureSigilSvg({ground = false} = {}){ return sigilSvgClone({ground}); }
// The sigil as an SVG file: scales to any size and needs nothing but attributes to draw (see bake above).
// A dark SVG keeps the source line colours but omits the glow, whose filters other programs draw
// unreliably; a parchment SVG keeps the reduced ink palette.
function sigilSvgFile({ground = false} = {}){
  const { svgString } = sigilSvgClone({ground, bake:true});
  return new Blob([svgString], {type:'image/svg+xml'});
}

// draws SVG markup onto a canvas context at width x height, replacing what was there only once the new
// picture is decoded, so a canvas on show never flashes blank
async function rasterize(svgString, ctx, width, height){
  const url = URL.createObjectURL(new Blob([svgString], {type:'image/svg+xml'}));
  try {
    const img = new Image();
    await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = url; });
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
  } finally { URL.revokeObjectURL(url); }
}

// returns a promise for the rasterized PNG blob — kept as a *pending* promise (not awaited here) so
// copying can hand it straight to ClipboardItem, which is what lets the eventual clipboard write still
// count against the click's transient user activation despite the decode/encode work taking a beat
function renderSigilBlob({ground = false} = {}){
  const { svgString, width, height } = captureSigilSvg({ground});
  return (async () => {
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    await rasterize(svgString, canvas.getContext('2d'), width, height);
    return await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  })();
}

/* ---------------- the animation ---------------- */
const loadedScripts = new Map();
function loadScript(src){
  if (!loadedScripts.has(src)) loadedScripts.set(src, new Promise((resolve, reject) => {
    document.head.appendChild(Object.assign(document.createElement('script'), {src, onload: resolve, onerror: () => reject(new Error(`couldn't load ${src}`))}));
  }));
  return loadedScripts.get(src);
}

// the square every frame shows: the whole drawing, centred, with a margin. Every element exists, undrawn,
// as soon as buildSigil returns, so the drawing's extent is known before the first line appears
function animationBox(){
  const b = document.getElementById('sigilRoot').getBBox(), pad = 30;
  const side = Math.max(b.width, b.height) + pad*2;
  return {x:b.x + b.width/2 - side/2, y:b.y + b.height/2 - side/2, w:side, h:side};
}

// Draws the current spell afresh and records it, frame by frame, as an MP4 or WebM blob. The sigil's
// clock is stepped exactly one frame at a time, so the video is smooth however slowly each frame
// renders; the Web Animations the sigil draws with run on the page's timeline, so each frame sets their
// times to match. The live sigil is the one recorded, and is left settled at the end, but it's hidden
// meanwhile: Safari repainting it, filters and all, at every step made a clip take five times as long.
// Each frame is drawn on `canvas`, which can be on show as a preview instead. A new spell drawn
// meanwhile, or `signal`, cancels it.
// Without `ground` the video is transparent, which only a format with `alpha` can carry. No browser's
// VideoEncoder keeps alpha (Chrome refuses alpha:'keep' for every codec), so each frame is encoded twice
// with the same settings: its colour, by an encoder that drops the alpha, and its alpha channel as a
// greyscale picture, by a second encoder. That is how WebM stores transparency, and the muxer keeps each
// alpha frame beside its colour frame (js/vendor/webm-muxer.js). Both come from getImageData, which gives
// the colour unpremultiplied, as a video with alpha stores it.
async function makeAnimation(format, {onProgress = () => {}, signal = new AbortController().signal, canvas = document.createElement('canvas'), ground = true} = {}){
  const f = FORMATS[format], {size, fps} = ANIMATION, transparent = !ground;
  if (transparent && !f.alpha) throw new Error(`${f.label} video can't have a transparent background`);
  await loadScript(f.script);
  const config = {codec:f.codec, width:size, height:size, bitrate:ANIMATION.bitrate, framerate:fps};
  if (typeof VideoEncoder !== 'function' || !(await VideoEncoder.isConfigSupported(config)).supported)
    throw new Error(`this browser can't make ${f.label} video`);
  const spell = SPELLS.find(s => s.slug === currentSlug);
  const effectiveRank = currentEffectiveRank;
  const stage = document.querySelector('.stage');
  const wasTooSlow = glowTooSlow, wasReduced = motionReduced;
  let endAt = Infinity;
  const onReady = () => { endAt = sigilClock.now() + ANIMATION.hold; };
  let encoder = null, alphaEncoder = null, failure = null;
  // every change to the page is made inside the try, so the finally puts the page back however far
  // the setup got
  try {
    stage.classList.add('exporting');
    // the flash is recorded even on a device too slow to show it live, since frames take as long as they need
    glowTooSlow = false;
    // and the drawing is recorded even when the system asks for reduced motion, since it's what was asked for
    motionReduced = false;
    sigilClock.startStepping();
    const t0 = sigilClock.now();
    document.addEventListener('sigil-ready', onReady, {once:true});
    const target = f.target(), muxer = f.muxer(target, transparent);
    // Safari leaves each chunk's duration empty, which mp4-muxer refuses, so a chunk goes in with its data
    // and the frame's duration given outright; WebM needs no duration. An error here would otherwise vanish
    // inside the encoder, so it's kept and rethrown by the frame loop
    const frameUs = Math.round(1e6 / fps);
    const keep = e => { failure = failure || e; };
    // transparent, each encoder gives out its chunks in order, so they're paired in order, and a frame is
    // a key frame only when both its halves are
    const colours = [], alphas = [];
    const pair = queue => (chunk, meta) => {
      try {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        queue.push({data, type:chunk.type, timestamp:chunk.timestamp, meta});
        while (colours.length && alphas.length){
          const c = colours.shift(), a = alphas.shift();
          if (c.timestamp !== a.timestamp) throw new Error(`alpha frame at ${a.timestamp} µs paired with colour at ${c.timestamp} µs`);
          muxer.addVideoChunkRaw(c.data, c.type === 'key' && a.type === 'key' ? 'key' : 'delta', c.timestamp, c.meta, a.data);
        }
      } catch (e){ keep(e); }
    };
    encoder = new VideoEncoder({output: transparent ? pair(colours) : (chunk, meta) => {
      try {
        if (format !== 'mp4') return muxer.addVideoChunk(chunk, meta);
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        muxer.addVideoChunkRaw(data, chunk.type, chunk.timestamp, chunk.duration || frameUs, meta);
      } catch (e){ keep(e); }
    }, error: keep});
    if (transparent) alphaEncoder = new VideoEncoder({output: pair(alphas), error: keep});
    buildSigil(spell, {effectiveRank});
    const myGen = blurGen; // buildSigil bumps it, so another spell drawn while recording shows up here
    const expected = readyTimer.due + ANIMATION.hold - t0; // readyTimer is a stepped timer while stepping
    encoder.configure(config);
    if (alphaEncoder) alphaEncoder.configure(config);
    const box = animationBox();
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    canvas.classList.toggle('transparent', transparent);
    // transparent, a frame is drawn on a canvas kept in memory for reading back, then copied to `canvas`.
    // The alpha picture is I420: the alpha as its brightness, and neutral colour planes
    const work = transparent ? Object.assign(document.createElement('canvas'), {width:size, height:size}) : canvas;
    const workCtx = transparent ? work.getContext('2d', {willReadFrequently:true}) : ctx;
    const alphaPlanes = transparent ? new Uint8Array(size*size*3/2).fill(128) : null;
    const starts = new Map(); // each Web Animation's start on the stepped clock, from when it's first seen
    for (let i = 0; ; i++){
      if (i) sigilClock.step(1000/fps);
      const now = sigilClock.now();
      if (now >= endAt) break;
      if (signal.aborted || blurGen !== myGen) throw new DOMException('cancelled', 'AbortError');
      if (failure) throw failure;
      for (const a of document.getElementById('sigil').getAnimations({subtree:true})){
        if (!starts.has(a)) starts.set(a, now);
        if (a.playState !== 'paused') a.currentTime = now - starts.get(a); // a paused pulse rests where it is
      }
      await rasterize(sigilSvgClone({keepComets:true, box, size, ground, tint:false}).svgString, workCtx, size, size);
      const timing = {timestamp: Math.round((now - t0) * 1000), duration: frameUs}, keyFrame = i % (fps*2) === 0;
      if (transparent){
        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(work, 0, 0);
        const rgba = workCtx.getImageData(0, 0, size, size).data;
        for (let p = 0; p < size*size; p++) alphaPlanes[p] = rgba[p*4 + 3];
        const colour = new VideoFrame(rgba, {format:'RGBA', codedWidth:size, codedHeight:size, ...timing});
        encoder.encode(colour, {keyFrame});
        colour.close();
        const alpha = new VideoFrame(alphaPlanes, {format:'I420', codedWidth:size, codedHeight:size, ...timing});
        alphaEncoder.encode(alpha, {keyFrame});
        alpha.close();
      } else {
        const frame = new VideoFrame(canvas, timing);
        encoder.encode(frame, {keyFrame});
        frame.close();
      }
      while (encoder.encodeQueueSize > 8 || (alphaEncoder && alphaEncoder.encodeQueueSize > 8)) await new Promise(r => setTimeout(r, 5));
      onProgress(Math.min(1, (now - t0) / (endAt === Infinity ? expected : endAt - t0)));
    }
    await encoder.flush();
    if (alphaEncoder) await alphaEncoder.flush();
    if (failure) throw failure;
    if (colours.length || alphas.length) throw new Error(`${colours.length} colour and ${alphas.length} alpha frames left unpaired`);
    muxer.finalize();
    return new Blob([target.buffer], {type:f.mime});
  } finally {
    document.removeEventListener('sigil-ready', onReady);
    if (encoder && encoder.state !== 'closed') encoder.close();
    if (alphaEncoder && alphaEncoder.state !== 'closed') alphaEncoder.close();
    glowTooSlow = wasTooSlow;
    motionReduced = wasReduced;
    if (sigilClock.stepped) sigilClock.stopStepping();
    stage.classList.remove('exporting');
  }
}

/* ---------------- the Export panel ---------------- */
// Still images wait for the live drawing to finish. Animations draw afresh. Sharing an animation takes two
// taps because the system sheet must open directly from user activation after the file has been prepared.
const exportOpen = document.getElementById('exportOpen');
const exportPanel = document.getElementById('exportPanel');
const exportFormat = document.getElementById('exportFormat');
const imageFormat = document.getElementById('imageFormat');
const exportGround = document.getElementById('exportGround'), exportGroundLabel = document.getElementById('exportGroundLabel');
const exportCopy = document.getElementById('exportCopy'), exportSave = document.getElementById('exportSave'), exportShare = document.getElementById('exportShare');
const exportProgress = document.getElementById('exportProgress'), exportProgressRow = document.getElementById('exportProgressRow');
const exportStatus = document.getElementById('exportStatus');
const exportPreview = document.getElementById('exportPreview'); // the frames as they're made, while the sigil is hidden
// browsers offer the clipboard for images only to a secure page, one served over https or from
// localhost; reached by a network address over plain http, as an iPad on the same network reaches a dev
// server, the API isn't there at all
const clipboardAvailable = window.isSecureContext && !!navigator.clipboard && typeof ClipboardItem === 'function';
const canShareType = type => typeof navigator.canShare === 'function' &&
  navigator.canShare({files:[new File([new Blob()], 'sigil', {type})]});

let sigilDrawing = true;   // between 'sigil-drawing' and 'sigil-ready'
let job = null;            // an animation being made: {controller, key}
let made = null;           // the last animation made: {key, blob}
let imageForShare = null;  // an image made ahead, so Share can open the sheet straight from the tap: {key, promise, blob}

const exportKind = () => exportPanel.querySelector('input[name="exportKind"]:checked').value;
const parchmentOn = () => document.querySelector('.stage').classList.contains('parchment');
const glowOn = () => maxGlowToggle.getAttribute('aria-pressed') === 'true';
const imageType = () => imageFormat.value;
// an MP4 always has its background, so the box shows it ticked and can't be changed
const groundFixed = () => exportKind() === 'animation' && !FORMATS[exportFormat.value].alpha;
const withGround = () => groundFixed() || exportGround.checked;
const animationKey = () => `${currentSlug}|${currentEffectiveRank}|${parchmentOn()}|${exportFormat.value}|${withGround()}`;
const imageKey = () => `${currentSlug}|${currentEffectiveRank}|${parchmentOn()}|${glowOn()}|${imageType()}|${exportGround.checked}`;
const makeImage = () => imageType() === 'svg' ? Promise.resolve(sigilSvgFile({ground:exportGround.checked}))
  : renderSigilBlob({ground:exportGround.checked});

// whether an export has its background, chosen for each mode and remembered, for images and videos
// apart: by default a glowing image comes on a transparent ground, to lay over something dark, an inked
// one on its paper, and a video with its background, as it had before WebM could leave it out
const groundChoice = {dark:false, parchment:true, 'dark-video':true, 'parchment-video':true};
try { Object.assign(groundChoice, JSON.parse(localStorage.getItem('sigils.exportGround')) || {}); } catch {}
const groundKey = () => (parchmentOn() ? 'parchment' : 'dark') + (exportKind() === 'animation' ? '-video' : '');
exportGround.addEventListener('change', () => {
  groundChoice[groundKey()] = exportGround.checked;
  try { localStorage.setItem('sigils.exportGround', JSON.stringify(groundChoice)); } catch {}
});
const setStatus = text => { exportStatus.textContent = text; };
// the shown spell's name, made safe as a file name everywhere: strips the characters Windows forbids
function fileName(ext){
  const name = (document.getElementById('roName').textContent || 'sigil').replace(/[\\/:*?"<>|]+/g, '').trim() || 'sigil';
  const spell = SPELLS.find(s => s.slug === currentSlug);
  const rank = spell && currentEffectiveRank > spell.rank ? `-rank-${currentEffectiveRank}` : '';
  return `${name}${rank}.${ext}`;
}
function download(blob, ext){
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), {href:url, download:fileName(ext)});
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
async function share(blob, ext){
  await navigator.share({files:[new File([blob], fileName(ext), {type:blob.type})], title:document.getElementById('roName').textContent});
}

function refreshExport(){
  const animation = exportKind() === 'animation', busy = !!job, parchment = parchmentOn();
  document.getElementById('replay').disabled = busy || sigilDrawing;
  exportFormat.disabled = !animation || busy;
  imageFormat.disabled = animation || busy;
  exportGround.checked = groundFixed() || groundChoice[groundKey()];
  exportGround.disabled = groundFixed() || busy;
  exportGroundLabel.textContent = parchment ? 'Paper background' : 'Dark background';
  exportCopy.disabled = busy || animation || sigilDrawing || imageType() === 'svg';
  exportSave.disabled = busy || (!animation && sigilDrawing);
  exportShare.hidden = !canShareType(animation ? FORMATS[exportFormat.value].mime : imageType() === 'svg' ? 'image/svg+xml' : 'image/png');
  exportShare.disabled = busy || (!animation && sigilDrawing);
  exportProgressRow.hidden = !busy;
  exportShare.classList.toggle('ready', animation && !busy && made && made.key === animationKey());
  if (!busy && !animation && sigilDrawing) setStatus('The image waits for the sigil to finish drawing.');
  // the image is made ahead whenever the panel is open on a finished sigil, so Share needs no wait
  if (!animation && !sigilDrawing && !exportPanel.hidden && !exportShare.hidden && (!imageForShare || imageForShare.key !== imageKey())){
    const entry = {key:imageKey(), promise:makeImage(), blob:null};
    entry.promise.then(b => { entry.blob = b; }).catch(() => {});
    imageForShare = entry;
  }
}

async function exportAnimation(then){
  const key = animationKey();
  if (made && made.key === key) return made.blob;
  const controller = new AbortController();
  job = {controller, key};
  exportProgress.value = 0;
  setStatus(`Drawing the ${FORMATS[exportFormat.value].label} animation…`);
  refreshExport();
  try {
    const blob = await makeAnimation(exportFormat.value, {onProgress: p => { exportProgress.value = p; }, signal: controller.signal,
      canvas: exportPreview, ground: withGround()});
    made = {key, blob};
    return blob;
  } finally {
    job = null;
    refreshExport();
  }
}

// what happened, in the panel's status line; a cancel or a closed share sheet isn't a failure
async function exportAction(label, action){
  try { setStatus(await action() || ''); }
  catch (err){
    if (err.name === 'AbortError') setStatus(job ? '' : 'Cancelled.');
    else { console.error(label + ' failed', err); setStatus(`${label} failed: ${err.message || err}`); }
  }
}

exportCopy.addEventListener('click', () => exportAction('Copy', async () => {
  if (!clipboardAvailable) return 'Copying an image needs the page on https. Save works anywhere.';
  await navigator.clipboard.write([new ClipboardItem({'image/png': renderSigilBlob({ground:exportGround.checked})})]);
  trackDaily('copy-png');
  return 'Image copied.';
}));
// each finished save or share is counted by its format (trackDaily in js/ui.js); a cancelled one isn't
exportSave.addEventListener('click', () => exportAction('Save', async () => {
  if (exportKind() === 'image'){
    const type = imageType();
    download(await makeImage(), type);
    trackDaily(`save-${type}`);
    return 'Image saved.';
  }
  const format = FORMATS[exportFormat.value];
  const blob = await exportAnimation();
  download(blob, format.ext);
  trackDaily(`save-${format.ext}`);
  return `Animation saved, ${(blob.size / 1e6).toFixed(1)} MB.`;
}));
exportShare.addEventListener('click', () => exportAction('Share', async () => {
  if (exportKind() === 'image'){
    const type = imageType();
    const ready = imageForShare && imageForShare.key === imageKey() && imageForShare.blob;
    await share(ready || await makeImage(), type);
    trackDaily(`share-${type}`);
    return '';
  }
  const format = FORMATS[exportFormat.value];
  if (!made || made.key !== animationKey()){
    await exportAnimation();
    return 'The animation is ready. Tap Share again to send it.';
  }
  await share(made.blob, format.ext);
  trackDaily(`share-${format.ext}`);
  return '';
}));
document.getElementById('exportCancel').addEventListener('click', () => { if (job) job.controller.abort(); });

exportPanel.addEventListener('change', () => {
  setStatus(exportKind() === 'animation' ? `Browsers can't copy a video: save or share it.${groundFixed() ? ' An MP4 always has its background.' : ''}`
    : imageType() === 'svg' ? `Copy takes a PNG: save or share the SVG.${parchmentOn() ? '' : ' SVG leaves out the glow.'}` : '');
  refreshExport();
});
['sigil-drawing', 'sigil-ready'].forEach(type => document.addEventListener(type, () => {
  sigilDrawing = type === 'sigil-drawing';
  if (!sigilDrawing && exportStatus.textContent.startsWith('The image waits')) setStatus('');
  refreshExport();
}));
// the image to share is made ahead for the mode and glow it shows
[document.getElementById('bgToggle'), maxGlowToggle].forEach(b => b.addEventListener('click', refreshExport));

function setExportPanel(open, focusInside){
  exportPanel.hidden = !open;
  exportOpen.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (open){ refreshExport(); if (focusInside) exportPanel.querySelector('input:checked').focus(); }
  else if (exportPanel.contains(document.activeElement)) exportOpen.focus();
}
// a click from Enter or Space has no pointer position, and reports detail 0
exportOpen.addEventListener('click', e => {
  if (exportPanel.hidden) trackDaily('export');
  setExportPanel(exportPanel.hidden, e.detail === 0);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !exportPanel.hidden) setExportPanel(false); });
document.addEventListener('pointerdown', e => {
  if (!exportPanel.hidden && !exportPanel.contains(e.target) && !exportOpen.contains(e.target)) setExportPanel(false);
});
// and when keyboard focus moves on past it
exportPanel.addEventListener('focusout', e => {
  if (e.relatedTarget && !exportPanel.contains(e.relatedTarget) && e.relatedTarget !== exportOpen) setExportPanel(false);
});
