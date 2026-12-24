import * as THREE from 'three';
import { GpuTimer } from '../core/RenderScale.js';

// ============================================================
//  ZMF §8.1 (Visual) : bloom, chromatic aberration along the thrust vector,
//  jerk-triggered radial speed lines, and a vignette.
//
//  The scene is drawn once into an HDR target and resolved once to the
//  screen. Between those two, the bright parts are split off and blurred:
//  this game is mostly dark, and almost everything that matters in it —
//  beams, tracers, thruster flames, blade glow, explosions — is a light
//  source. Without bloom those read as flat coloured shapes; with it they
//  read as light.
//
//  Deliberately hand-rolled rather than pulled from three's examples: the
//  whole chain is four small passes, and owning them keeps this file the
//  single place the look is decided. No composer dependency.
// ============================================================

const VERT = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** Keep only what is brighter than the threshold, with a soft knee. */
const BRIGHT_FRAG = /* glsl */`
precision highp float;
uniform sampler2D tDiffuse;
uniform float uThreshold;
uniform float uKnee;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  float l = max(c.r, max(c.g, c.b));
  // Soft knee: a hard cut makes the bloom pop on and off as things drift
  // past the threshold, which reads as flicker.
  float soft = clamp(l - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  soft = soft * soft / (4.0 * uKnee + 1e-5);
  float w = max(soft, l - uThreshold) / max(l, 1e-5);
  gl_FragColor = vec4(c * w, 1.0);
}
`;

/**
 * One axis of a Gaussian blur. Separable, so two of these give a 2D blur
 * for a fraction of the samples a single 2D kernel would need.
 */
const BLUR_FRAG = /* glsl */`
precision highp float;
uniform sampler2D tDiffuse;
uniform vec2 uStep;          // one texel along the axis being blurred
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb * 0.227027;
  c += texture2D(tDiffuse, vUv + uStep * 1.3846).rgb * 0.316216;
  c += texture2D(tDiffuse, vUv - uStep * 1.3846).rgb * 0.316216;
  c += texture2D(tDiffuse, vUv + uStep * 3.2308).rgb * 0.070270;
  c += texture2D(tDiffuse, vUv - uStep * 3.2308).rgb * 0.070270;
  gl_FragColor = vec4(c, 1.0);
}
`;

const FRAG = /* glsl */`
precision highp float;
uniform sampler2D tDiffuse;
uniform sampler2D tBloomA;  // wide, soft halo
uniform sampler2D tBloomB;  // tight core glow
uniform float uBloom;      // 0..1 overall strength
uniform vec2  uDir;        // screen-space thrust direction
uniform float uChroma;     // 0..1
uniform float uLines;      // 0..1  speed-line intensity
uniform float uNoise;      // 0..1  jerk grain
uniform float uFlash;      // 0..1  impact flash
uniform float uTime;
uniform float uVignette;
uniform vec2  uTexel;      // one pixel of the scene buffer
uniform float uSharp;      // 0 at full size
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec2 uv = vUv;
  vec2 c  = uv - 0.5;
  float r = length(c) * 2.0;

  // --- chromatic aberration, biased along the direction of thrust
  vec2 off = (uDir * 0.5 + normalize(c + 1e-5) * 0.5) * uChroma * (0.0008 + r * 0.0024);
  vec3 col;
  col.r = texture2D(tDiffuse, uv + off).r;
  col.g = texture2D(tDiffuse, uv).g;
  col.b = texture2D(tDiffuse, uv - off).b;

  // --- give back the edge that stretching took off.
  // Held between the darkest and brightest of its own neighbours, so it can
  // steepen an edge and cannot invent one: without that, every lamp in a
  // dark arena gets a black outline.
  if (uSharp > 0.001) {
    vec3 n = texture2D(tDiffuse, uv + vec2(0.0, uTexel.y)).rgb;
    vec3 s = texture2D(tDiffuse, uv - vec2(0.0, uTexel.y)).rgb;
    vec3 e = texture2D(tDiffuse, uv + vec2(uTexel.x, 0.0)).rgb;
    vec3 w = texture2D(tDiffuse, uv - vec2(uTexel.x, 0.0)).rgb;
    vec3 lo = min(col, min(min(n, s), min(e, w)));
    vec3 hi = max(col, max(max(n, s), max(e, w)));
    col = clamp(col + (col - (n + s + e + w) * 0.25) * uSharp, lo, hi);
  }

  // --- bloom, two scales at once: a tight glow right around the source
  // and a wide halo well beyond it. One blur radius can be one or the
  // other, never both, and light does both.
  if (uBloom > 0.001) {
    vec3 tight = texture2D(tBloomB, uv).rgb;
    vec3 wide  = texture2D(tBloomA, uv).rgb;
    col += (tight * 0.55 + wide * 0.38) * uBloom;
  }

  // --- radial speed lines: only near the edge, only under jerk
  if (uLines > 0.001) {
    float ang = atan(c.y, c.x);
    float streak = hash(vec2(floor(ang * 190.0), floor(uTime * 14.0)));
    float band = smoothstep(0.80, 1.35, r);
    float line = smoothstep(0.93, 1.0, streak) * band * uLines;
    col += vec3(0.62, 0.90, 0.94) * line * 0.22;
  }

  // --- jerk grain
  //
  // On the light that is there, and by the pixel. It was ADDED, a tenth of
  // full white over a night scene, and rolled from the screen position times
  // a number that beat against the pixel grid: every dash laid diagonal
  // hatching over the whole picture, floor and sky and all.
  if (uNoise > 0.001) {
    float n = hash(gl_FragCoord.xy + floor(fract(uTime) * 30.0) * vec2(37.0, 17.0)) - 0.5;
    col *= 1.0 + n * uNoise * 0.22;
  }

  // --- impact flash: the picture is overexposed, not painted over.
  //
  // It was a mix toward white, and most of a night is near black — so the
  // frame a machine blew up on came out as an even grey fog, with the
  // explosion the palest thing in it. Turned UP instead, what was already
  // bright goes off the top and what was dark stays dark. The edge gets a
  // little heat of its own, so being hit with nothing lit in view still says
  // so.
  col *= 1.0 + uFlash * 1.5;
  col += vec3(1.0, 0.42, 0.20) * uFlash * 0.16 * smoothstep(0.55, 1.45, r);

  // --- vignette
  col *= 1.0 - uVignette * smoothstep(0.55, 1.35, r);

  gl_FragColor = vec4(col, 1.0);

  // The scene was rendered into a linear HDR target, which skips three's
  // tone mapping and output encoding. This pass is what finally lands on the
  // screen, so it has to do both — without these two chunks the whole game
  // renders as un-encoded linear light, i.e. far too dark.
  #include <tonemapping_fragment>
  #include <colorspace_fragment>

  // Half a step of noise, on the very last write. These are night skies: a
  // long slow ramp through the darkest dozen values a screen has, and
  // without it they come out as contour lines.
  gl_FragColor.rgb += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
}
`;

/** Half-float colour target, no depth — what every bloom step draws into. */
function bloomTarget(w, h) {
  const t = new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    type: THREE.HalfFloatType,
    depthBuffer: false,
    stencilBuffer: false,
  });
  t.texture.generateMipmaps = false;
  return t;
}

/**
 * The buffer the scene is drawn into.
 *
 * `resolveDepthBuffer: false` is the interesting line. A multisampled target
 * is copied down to an ordinary one when it is finished with, and three
 * copies the DEPTH as well unless told not to — for shaders that want to
 * read it afterwards, which nothing here does. Measured on an integrated
 * GPU at 1280×960 that copy was 3.6 ms of a 25.8 ms frame: more than the
 * whole shadow pass, spent on something nobody looked at.
 */
function sceneTarget(w, h, samples) {
  return new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    type: THREE.HalfFloatType,
    depthBuffer: true,
    stencilBuffer: false,
    resolveDepthBuffer: false,
    // MSAA on the offscreen target. `antialias: true` on the canvas does
    // nothing once the scene is drawn into a target instead, which is why
    // every edge in the game used to be a staircase.
    samples,
  });
}

export class PostFX {
  constructor(renderer, { bloom = 0.85 } = {}) {
    this.renderer = renderer;
    this.enabled = true;
    this.bloomStrength = bloom;
    /** Whether the bloom chain runs at all; see setQuality. */
    this.bloomEnabled = true;
    /** What the scene target was actually built with. */
    this._samples = 4;

    /** How much of the screen's own resolution the scene is drawn at. */
    this.scale = 1;
    /** Times what the GPU spends on a frame. See core/RenderScale.js. */
    this.timer = new GpuTimer(renderer.getContext?.());

    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    this._full = [size.x, size.y];
    this.target = sceneTarget(size.x, size.y, 4);

    // ---- bloom chain, three sizes deep.
    //
    // The bright pass runs at HALF resolution and the blurs at a quarter and
    // an eighth. Bright-passing straight into a quarter would skip texels and
    // make thin bright things — a beam, a tracer — sparkle as they move; one
    // clean halving first is what stops that. The blurs then work on a
    // sixteenth of the pixels, which is where the cost goes.
    this.bright = bloomTarget(size.x / 2, size.y / 2);
    this.bloomA = [bloomTarget(size.x / 4, size.y / 4), bloomTarget(size.x / 4, size.y / 4)];
    this.bloomB = [bloomTarget(size.x / 8, size.y / 8), bloomTarget(size.x / 8, size.y / 8)];

    this.brightUniforms = {
      tDiffuse: { value: this.target.texture },
      uThreshold: { value: 1.05 },
      uKnee: { value: 0.35 },
    };
    this.brightMaterial = new THREE.ShaderMaterial({
      uniforms: this.brightUniforms,
      vertexShader: VERT,
      fragmentShader: BRIGHT_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.blurUniforms = {
      tDiffuse: { value: null },
      uStep: { value: new THREE.Vector2() },
    };
    this.blurMaterial = new THREE.ShaderMaterial({
      uniforms: this.blurUniforms,
      vertexShader: VERT,
      fragmentShader: BLUR_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.uniforms = {
      tDiffuse: { value: this.target.texture },
      tBloomA: { value: this.bloomB[0].texture },   // wide halo, 1/8
      tBloomB: { value: this.bloomA[0].texture },   // tight glow, 1/4
      uBloom: { value: bloom },
      uDir: { value: new THREE.Vector2(0, 0) },
      uChroma: { value: 0 },
      uLines: { value: 0 },
      uNoise: { value: 0 },
      uFlash: { value: 0 },
      uTime: { value: 0 },
      /*
       * Eased from 0.30.
       *
       * A vignette darkens the edge of every frame, and at 0.30 it was
       * taking a third of the light off the outside of the picture — which
       * is most of the arena, since the machine is in the middle. It still
       * holds the eye where the fight is; it no longer makes the place look
       * unlit.
       */
      uVignette: { value: 0.17 },
      uTexel: { value: new THREE.Vector2(1 / size.x, 1 / size.y) },
      uSharp: { value: 0 },
    };

    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.quad);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  setSize(w, h) {
    const pr = this.renderer.getPixelRatio();
    const dw = Math.max(1, Math.floor(w * pr));
    const dh = Math.max(1, Math.floor(h * pr));
    this._full = [dw, dh];
    this._fitScene();
    // The glow stays the size it was, whatever the scene is drawn at. Its
    // reach is counted in its own pixels, so a smaller one would spread
    // wider across the screen, and every lamp in the arena would swell each
    // time the scale came down a step. The whole chain is 0.9 ms.
    this.bright.setSize(Math.max(1, dw >> 1), Math.max(1, dh >> 1));
    for (const t of this.bloomA) t.setSize(Math.max(1, dw >> 2), Math.max(1, dh >> 2));
    for (const t of this.bloomB) t.setSize(Math.max(1, dw >> 3), Math.max(1, dh >> 3));
  }

  /** Size the scene buffer to the screen, at whatever scale is in force. */
  _fitScene() {
    const w = Math.max(1, Math.floor(this._full[0] * this.scale));
    const h = Math.max(1, Math.floor(this._full[1] * this.scale));
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    this.uniforms.uTexel.value.set(1 / w, 1 / h);
    // More of it the further it is being stretched, and none at all when it
    // is not: a frame drawn at full size has lost nothing to put back.
    this.uniforms.uSharp.value = this.scale < 1 ? 0.35 + (1 - this.scale) * 0.9 : 0;
    return this;
  }

  /**
   * Draw the scene at a fraction of the screen's resolution.
   *
   * Only the scene. The read-out is its own canvas and stays sharp, which
   * is most of why this can be done during a fight without being noticed.
   */
  setScale(scale) {
    const next = Math.max(0.4, Math.min(1, Number(scale) || 1));
    if (next === this.scale) return false;
    this.scale = next;
    this._fitScene();
    return true;
  }

  /** How much light spills. 0 turns the whole chain off, cost included. */
  /**
   * Turn the expensive parts down, or off.
   *
   * Bloom is the whole chain — bright pass plus six blur passes at three
   * scales — so switching it off is not a small saving. MSAA is a property
   * of the render target, which cannot be changed in place, so the target
   * is rebuilt; that is why this is a setting rather than a slider.
   *
   * @param {{bloom?: boolean, msaa?: number}} opts
   */
  setQuality({ bloom = true, msaa = 4 } = {}) {
    this.bloomEnabled = bloom !== false;
    this.uniforms.uBloom.value = this.bloomEnabled ? this.bloomStrength : 0;

    const want = Math.max(0, Math.round(msaa));
    if (want !== this._samples) {
      this._samples = want;
      const { width, height } = this.target;
      this.target.dispose();
      this.target = sceneTarget(width, height, want);
      /*
       * `tDiffuse`, which is what this uniform is actually called.
       *
       * There is no `tScene`, so this line was `undefined.value = ...` and
       * threw. It only ever ran when the sample count CHANGED, and the
       * default quality is the one this class is constructed with — so it
       * was unreachable at rest and hit the moment anybody moved the
       * graphics setting off "きれい". Which is a setting that exists for
       * people whose machines are struggling: the one group who would
       * certainly touch it, meeting a crash instead of a faster game.
       */
      this.uniforms.tDiffuse.value = this.target.texture;
    }
    return this;
  }

  setBloom(amount) {
    this.bloomStrength = Math.max(0, amount);
    this.uniforms.uBloom.value = this.bloomStrength;
    return this;
  }

  /** Draw the fullscreen quad with `material` into `target` (null = screen). */
  _pass(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Bright-pass the frame, then blur it twice at two scales. Both blurs are
   * separable — horizontal into one buffer, vertical back into the other —
   * so the whole chain is five small draws over a quarter of the pixels.
   */
  _bloom() {
    if (this.bloomStrength <= 0) return;
    const blur = (src, pair, radius) => {
      const w = pair[0].width;
      const h = pair[0].height;
      this.blurUniforms.tDiffuse.value = src;
      this.blurUniforms.uStep.value.set(radius / w, 0);
      this._pass(this.blurMaterial, pair[1]);
      this.blurUniforms.tDiffuse.value = pair[1].texture;
      this.blurUniforms.uStep.value.set(0, radius / h);
      this._pass(this.blurMaterial, pair[0]);
    };

    this.brightUniforms.tDiffuse.value = this.target.texture;
    this._pass(this.brightMaterial, this.bright);
    blur(this.bright.texture, this.bloomA, 1.0);
    blur(this.bloomA[0].texture, this.bloomB, 1.4);
  }

  /**
   * How much of the motion effects to apply, 0..1.
   *
   * The reduce-motion setting used to reach the camera and nothing else,
   * so the screen went on wobbling, flashing and streaking for somebody
   * who had asked it not to. Bloom is left alone: it is brightness, not
   * movement, and turning it off changes what the arena looks like rather
   * than how much it moves.
   */
  /** @param {{chroma:number, lines:number, noise:number, flash:number, dir:THREE.Vector2}} v */
  set(v, time) {
    const m = this.motionScale ?? 1;
    this.uniforms.uChroma.value = (v.chroma ?? 0) * m;
    this.uniforms.uLines.value = (v.lines ?? 0) * m;
    this.uniforms.uNoise.value = (v.noise ?? 0) * m;
    // The flash is halved rather than removed: being hit has to remain
    // legible, and it is the one of these that carries information.
    this.uniforms.uFlash.value = (v.flash ?? 0) * (m < 1 ? 0.5 : 1);
    this.uniforms.uTime.value = time;
    if (v.dir) this.uniforms.uDir.value.copy(v.dir);
  }

  /**
   * @param {THREE.WebGLRenderTarget|null} out where the finished frame goes.
   *   Null is the screen, which is what the game wants. A target is what a
   *   TEST wants: the contents of the canvas are not readable once the
   *   browser has composited them — and in a window nobody is looking at,
   *   the browser may not have drawn them at all.
   */
  render(scene, camera, out = null) {
    const r = this.renderer;
    if (!this.enabled) {
      r.setRenderTarget(out);
      r.render(scene, camera);
      r.setRenderTarget(null);
      return;
    }
    if (!out) this.timer.begin();
    r.setRenderTarget(this.target);
    r.clear();
    r.render(scene, camera);

    this._bloom();

    this.quad.material = this.material;
    r.setRenderTarget(out);
    r.render(this.scene, this.camera);
    if (out) r.setRenderTarget(null);
    else this.timer.end();
  }

  dispose() {
    this.target.dispose();
    this.bright.dispose();
    for (const t of [...this.bloomA, ...this.bloomB]) t.dispose();
    this.material.dispose();
    this.brightMaterial.dispose();
    this.blurMaterial.dispose();
    this.quad.geometry.dispose();
  }
}
