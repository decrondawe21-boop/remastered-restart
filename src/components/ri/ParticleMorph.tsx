import { useEffect, useId, useRef, useState } from 'react';
import { Circle, Grid3X3, Heart, Moon, Pause, Play, Sun, Type, Waves } from 'lucide-react';
import './particle-morph.css';

const particleShapes = ['circle', 'heart', 'wave', 'grid'] as const;
export type ParticleShape = (typeof particleShapes)[number];
export type ParticleAppearance = 'dark' | 'light';
export type ParticleSettings = {
  word: string;
  mode: 'word' | 'shape';
  shape: ParticleShape;
  playing: boolean;
  appearance?: ParticleAppearance;
};

export type ParticleMorphProps = {
  initialSettings?: ParticleSettings;
  onSettingsChange?: (settings: ParticleSettings) => void;
  presentation?: boolean;
  pulse?: boolean;
  className?: string;
};

type Point = { x: number; y: number };
type Particle = Point & { vx: number; vy: number };

const PARTICLE_COUNT = 12000;
const MORPH_DURATION = 2800;
const CYCLE_DURATION = 6000;
const POINTER_RADIUS = 55;
const POINTER_STRENGTH = 3.5;
const WIDTH = 640;
const HEIGHT = 360;
const DEFAULT_SETTINGS: ParticleSettings = {
  word: 'REST||ART Integrace',
  mode: 'word',
  shape: 'circle',
  playing: false,
  appearance: 'dark'
};

const shapes = [
  { value: 'circle', label: 'Kruh', icon: Circle },
  { value: 'heart', label: 'Srdce', icon: Heart },
  { value: 'wave', label: 'Vlna', icon: Waves },
  { value: 'grid', label: 'Mřížka', icon: Grid3X3 }
] as const;

function particleRandom(index: number, salt = 0) {
  let value = Math.imul(index + 1, 374761393) ^ Math.imul(salt + 1, 668265263);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}

function particleCloud(index: number): Point {
  return {
    x: 40 + particleRandom(index, 1) * 560,
    y: 180 + (particleRandom(index, 2) + particleRandom(index, 3) - 1) * 180
  };
}

function particleDrift(index: number, time: number): Point {
  const phase = particleRandom(index, 5) * Math.PI * 2;
  const amplitude = 0.5 + particleRandom(index, 6) * 1.5;
  return {
    x: Math.sin(time * 0.00055 + phase) * amplitude + Math.sin(time * 0.00115 + phase * 3) * 0.5,
    y: Math.cos(time * 0.0007 + phase) * amplitude
  };
}

function morphPosition(start: Point, target: Point, index: number, elapsed: number): Point {
  const seed = particleRandom(index);
  const delay = seed * 420;
  const progress = Math.max(0, Math.min(1, (elapsed - delay) / (MORPH_DURATION - 420)));
  if (progress === 0) return start;
  if (progress === 1) return target;
  const angle = seed * Math.PI * 2;
  const cloud = particleCloud(index);
  const dispersing = progress < 0.35;
  const local = dispersing ? progress / 0.35 : (progress - 0.35) / 0.65;
  const mix = local ** 3 * (local * (local * 6 - 15) + 10);
  const from = dispersing ? start : cloud;
  const to = dispersing ? cloud : target;
  const envelope = Math.sin(Math.PI * mix);
  const turn = angle + mix * Math.PI * (1 + particleRandom(index, 4) * 2);
  const curl = envelope * (12 + particleRandom(index, 7) * 35);
  return {
    x: from.x + (to.x - from.x) * mix + Math.cos(turn) * curl,
    y: from.y + (to.y - from.y) * mix + Math.sin(turn) * curl * 0.65
  };
}

function advanceParticle(particle: Particle, target: Point, pointer: Point | null, dt: number) {
  let forceX = 0;
  let forceY = 0;
  if (pointer) {
    const dx = particle.x - pointer.x;
    const dy = particle.y - pointer.y;
    const distance = Math.hypot(dx, dy);
    if (distance < POINTER_RADIUS) {
      const strength = (1 - distance / POINTER_RADIUS) ** 2 * POINTER_STRENGTH;
      forceX = distance < 0.01 ? strength : dx / distance * strength;
      forceY = distance < 0.01 ? 0 : dy / distance * strength;
    }
  }
  const damping = Math.pow(0.82, dt);
  particle.vx = (particle.vx + (target.x - particle.x) * 0.045 * dt + forceX * dt) * damping;
  particle.vy = (particle.vy + (target.y - particle.y) * 0.045 * dt + forceY * dt) * damping;
  particle.x += particle.vx * dt;
  particle.y += particle.vy * dt;
}

function fieldPosition(index: number, shape: ParticleShape): Point {
  const u = (index * 0.61803398875) % 1;
  const v = (index * 0.754877666 + 0.5) % 1;
  const angle = u * Math.PI * 2;
  if (shape === 'circle') {
    const radius = Math.sqrt(v) * 118;
    return { x: 320 + Math.cos(angle) * radius, y: 180 + Math.sin(angle) * radius };
  }
  if (shape === 'heart') {
    const scale = Math.sqrt(v) * 7.5;
    return {
      x: 320 + 16 * Math.sin(angle) ** 3 * scale,
      y: 170 - (13 * Math.cos(angle) - 5 * Math.cos(2 * angle) - 2 * Math.cos(3 * angle) - Math.cos(4 * angle)) * scale
    };
  }
  if (shape === 'wave') return { x: 85 + u * 470, y: 180 + Math.sin(u * Math.PI * 4) * 60 + (v - 0.5) * 65 };
  return { x: 145 + u * 350, y: 75 + v * 210 };
}

function wordTargets(context: CanvasRenderingContext2D, word: string): Point[] {
  context.clearRect(0, 0, WIDTH, HEIGHT);
  context.font = '600 150px "Poppins", sans-serif';
  const textWidth = context.measureText(word).width;
  const fontSize = Math.min(150, 150 * 570 / Math.max(textWidth, 1));
  context.font = `600 ${fontSize}px "Poppins", sans-serif`;
  context.fillStyle = '#fff';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(word, 320, 180);
  const pixels = context.getImageData(0, 0, WIDTH, HEIGHT).data;
  const points: Point[] = [];
  for (let y = 65; y < 295; y++) {
    for (let x = 40; x < 600; x++) {
      if (pixels[(y * WIDTH + x) * 4 + 3] > 100) points.push({ x, y });
    }
  }
  return Array.from({ length: PARTICLE_COUNT }, (_, index) => {
    const point = points[Math.floor(particleRandom(index, 8) * points.length)];
    return point
      ? { x: point.x + (particleRandom(index, 9) - 0.5) * 2, y: point.y + (particleRandom(index, 10) - 0.5) * 2 }
      : fieldPosition(index, 'circle');
  });
}

function initialParticleSettings(settings: ParticleSettings): ParticleSettings {
  return {
    word: typeof settings.word === 'string' ? settings.word.slice(0, 24) : DEFAULT_SETTINGS.word,
    mode: settings.mode === 'shape' ? 'shape' : 'word',
    shape: particleShapes.includes(settings.shape) ? settings.shape : 'circle',
    playing: settings.playing === true,
    appearance: settings.appearance === 'light' ? 'light' : 'dark'
  };
}

// Local port of the supplied particle field, with a visibility-aware renderer.
export function ParticleMorph({
  initialSettings = DEFAULT_SETTINGS,
  onSettingsChange,
  presentation = false,
  pulse = false,
  className = ''
}: ParticleMorphProps = {}) {
  const [settings, setSettings] = useState(() => initialParticleSettings(initialSettings));
  const [reducedMotion, setReducedMotion] = useState(true);
  const [active, setActive] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const glowRef = useRef<HTMLCanvasElement>(null);
  const particlesRef = useRef<Particle[]>([]);
  const pointerRef = useRef<Point | null>(null);
  const settingsChangeRef = useRef(onSettingsChange);
  const id = useId();
  const { word, mode, shape, playing, appearance = 'dark' } = settings;
  const renderedWord = word.trim() || 'REST||ART';
  const activeShape = shapes.find((item) => item.value === shape) ?? shapes[0];
  const imageDescription = `Částicový obrazec ${mode === 'word' ? renderedWord : activeShape.label}, 12 000 částic.`;

  useEffect(() => {
    settingsChangeRef.current = onSettingsChange;
  }, [onSettingsChange]);

  useEffect(() => {
    settingsChangeRef.current?.(settings);
  }, [settings]);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      setReducedMotion(preference.matches);
      if (preference.matches) setSettings((current) => current.playing ? { ...current, playing: false } : current);
    };
    update();
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!playing || reducedMotion || !active) return;
    const timer = window.setInterval(() => {
      setSettings((current) => {
        if (current.mode === 'word') return { ...current, mode: 'shape', shape: particleShapes[0] };
        const nextShapeIndex = particleShapes.indexOf(current.shape) + 1;
        return nextShapeIndex < particleShapes.length
          ? { ...current, shape: particleShapes[nextShapeIndex] }
          : { ...current, mode: 'word' };
      });
    }, CYCLE_DURATION);
    return () => window.clearInterval(timer);
  }, [playing, reducedMotion, active]);

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    const glowContext = glowRef.current?.getContext('2d');
    const glowImage = glowContext?.createImageData(WIDTH / 2, HEIGHT / 2);
    const colorProbe = document.createElement('canvas');
    colorProbe.width = colorProbe.height = 1;
    const colorContext = colorProbe.getContext('2d', { willReadFrequently: true });
    const mask = document.createElement('canvas');
    mask.width = WIDTH;
    mask.height = HEIGHT;
    const maskContext = mask.getContext('2d', { willReadFrequently: true });
    let targets: Point[] = [];
    let origins: Point[] = [];
    let bands: number[][] = [[], [], [], []];
    let colors: string[] = [];
    let glowColors: string[] = [];
    let glowPalette: Uint8ClampedArray[] = [];
    let neon = false;
    let frame: number | null = null;
    let lastFrame: number | null = null;
    let elapsed = 0;
    let inView = !('IntersectionObserver' in window);
    let disposed = false;

    if (particlesRef.current.length === 0) {
      particlesRef.current = Array.from({ length: PARTICLE_COUNT }, (_, index) => ({ ...particleCloud(index), vx: 0, vy: 0 }));
    }

    const updateTargets = () => {
      targets = mode === 'word' && maskContext
        ? wordTargets(maskContext, renderedWord)
        : Array.from({ length: PARTICLE_COUNT }, (_, index) => fieldPosition(index, shape));
      origins = particlesRef.current.map(({ x, y }) => ({ x, y }));
      bands = [[], [], [], []];
      targets.forEach((target, index) => {
        const band = Math.max(0, Math.min(3, Math.floor(target.x / WIDTH * 4)));
        bands[band].push(index);
      });
      elapsed = 0;
      lastFrame = null;
      if (reducedMotion) particlesRef.current = targets.map((point) => ({ ...point, vx: 0, vy: 0 }));
    };

    const updateColors = () => {
      const style = getComputedStyle(root);
      colors = ['--ri-particle-ink-1', '--ri-particle-ink-2', '--ri-particle-ink-3', '--ri-particle-ink-4']
        .map((token) => style.getPropertyValue(token).trim());
      glowColors = ['--ri-particle-glow-1', '--ri-particle-glow-2', '--ri-particle-glow-3', '--ri-particle-glow-4']
        .map((token) => style.getPropertyValue(token).trim());
      glowPalette = glowColors.map((color) => {
        if (!colorContext) return new Uint8ClampedArray([0, 0, 0, 0]);
        colorContext.clearRect(0, 0, 1, 1);
        colorContext.fillStyle = color;
        colorContext.fillRect(0, 0, 1, 1);
        return colorContext.getImageData(0, 0, 1, 1).data;
      });
      neon = root.dataset.appearance === 'light';
    };

    const resizeCanvas = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
      const height = Math.max(1, Math.round(canvas.clientWidth * HEIGHT / WIDTH * ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
    };

    const paint = (now: number) => {
      const milliseconds = lastFrame === null ? 16.67 : Math.max(0, now - lastFrame);
      lastFrame = now;
      elapsed += milliseconds;
      const dt = Math.min(2, Math.max(0.2, milliseconds / 16.67));
      context.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, 0, 0);
      context.clearRect(0, 0, WIDTH, HEIGHT);
      if (neon) glowImage?.data.fill(0);
      for (let color = 0; color < colors.length; color++) {
        context.fillStyle = colors[color];
        const path = new Path2D();
        for (const index of bands[color]) {
          const particle = particlesRef.current[index];
          const target = targets[index];
          if (!reducedMotion) {
            const drift = particleDrift(index, now);
            const destination = elapsed < MORPH_DURATION ? morphPosition(origins[index], target, index, elapsed) : target;
            advanceParticle(particle, { x: destination.x + drift.x, y: destination.y + drift.y }, pointerRef.current, dt);
          }
          const radius = 0.3 + particleRandom(index, 11) * 0.22;
          path.moveTo(particle.x + radius, particle.y);
          path.arc(particle.x, particle.y, radius, 0, Math.PI * 2);
          if (neon && glowImage) {
            const x = Math.floor(particle.x / 2);
            const y = Math.floor(particle.y / 2);
            const rgb = glowPalette[color];
            for (let dy = 0; dy < 2; dy++) {
              for (let dx = 0; dx < 2; dx++) {
                const px = x + dx;
                const py = y + dy;
                if (px < 0 || px >= WIDTH / 2 || py < 0 || py >= HEIGHT / 2) continue;
                const offset = (py * WIDTH / 2 + px) * 4;
                glowImage.data[offset] = rgb[0];
                glowImage.data[offset + 1] = rgb[1];
                glowImage.data[offset + 2] = rgb[2];
                glowImage.data[offset + 3] = Math.min(220, glowImage.data[offset + 3] + 90);
              }
            }
          }
        }
        context.fill(path);
      }
      // A small raster halo avoids expensive per-particle shadow and stroke passes.
      if (neon && glowImage) glowContext?.putImageData(glowImage, 0, 0);
    };

    const tick = (now: number) => {
      frame = null;
      if (disposed || !inView || document.hidden) return;
      paint(now);
      frame = window.requestAnimationFrame(tick);
    };

    const requestDraw = () => {
      if (disposed || !inView || document.hidden) return;
      if (reducedMotion) {
        paint(performance.now());
      } else if (frame === null) {
        frame = window.requestAnimationFrame(tick);
      }
    };

    const syncVisibility = () => {
      const visible = inView && !document.hidden;
      setActive(visible);
      if (!visible) {
        if (frame !== null) window.cancelAnimationFrame(frame);
        frame = null;
        lastFrame = null;
        pointerRef.current = null;
        return;
      }
      resizeCanvas();
      requestDraw();
    };

    const onResize = () => {
      resizeCanvas();
      requestDraw();
    };
    const onThemeChange = () => {
      updateColors();
      requestDraw();
    };
    const intersectionObserver = 'IntersectionObserver' in window
      ? new IntersectionObserver(([entry]) => {
          inView = entry.isIntersecting;
          syncVisibility();
        })
      : null;
    const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onResize);
    const themeObserver = new MutationObserver(onThemeChange);
    let ancestor: HTMLElement | null = root;
    while (ancestor) {
      themeObserver.observe(ancestor, { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-appearance'] });
      ancestor = ancestor.parentElement;
    }
    const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');

    updateTargets();
    updateColors();
    intersectionObserver?.observe(canvas);
    resizeObserver?.observe(canvas);
    document.addEventListener('visibilitychange', syncVisibility);
    window.addEventListener('resize', onResize);
    colorScheme.addEventListener('change', onThemeChange);
    syncVisibility();

    if (mode === 'word' && document.fonts) {
      void document.fonts.load('600 150px "Poppins"', renderedWord).then(() => {
        if (disposed) return;
        updateTargets();
        requestDraw();
      }).catch(() => undefined);
    }

    return () => {
      disposed = true;
      if (frame !== null) window.cancelAnimationFrame(frame);
      intersectionObserver?.disconnect();
      resizeObserver?.disconnect();
      themeObserver.disconnect();
      document.removeEventListener('visibilitychange', syncVisibility);
      window.removeEventListener('resize', onResize);
      colorScheme.removeEventListener('change', onThemeChange);
      pointerRef.current = null;
    };
  }, [renderedWord, mode, shape, reducedMotion]);

  return (
    <section
      ref={rootRef}
      className={['ri-particle-morph', presentation ? 'ri-particle-morph--presentation' : '', className].filter(Boolean).join(' ')}
      data-appearance={appearance}
      data-pulse={pulse || undefined}
      data-animating={active && !reducedMotion || undefined}
      aria-labelledby={presentation ? undefined : `${id}-heading`}
      aria-label={presentation ? imageDescription : undefined}
    >
      {!presentation && <header className="ri-particle-morph__header">
        <div className="ri-particle-morph__header-top">
          <span className="ri-particle-morph__tag">ParticleMorph</span>
          <div className="ri-particle-morph__appearance" role="group" aria-label="Vzhled částic">
            <button className="ri-particle-morph__button" type="button" aria-pressed={appearance === 'dark'} onClick={() => setSettings((current) => ({ ...current, appearance: 'dark' }))}><Moon size={15} aria-hidden="true" /> Tmavá</button>
            <button className="ri-particle-morph__button" type="button" aria-pressed={appearance === 'light'} onClick={() => setSettings((current) => ({ ...current, appearance: 'light' }))}><Sun size={15} aria-hidden="true" /> Světlá neon</button>
          </div>
        </div>
        <h2 id={`${id}-heading`} className="ri-particle-morph__heading">Tvar v pohybu</h2>
        <p className="ri-particle-morph__muted">{PARTICLE_COUNT.toLocaleString('cs-CZ')} částic</p>
      </header>}
      <div className="ri-particle-morph__stage">
        <canvas ref={glowRef} width={WIDTH / 2} height={HEIGHT / 2} className="ri-particle-morph__glow" aria-hidden="true" />
        <canvas
          ref={canvasRef}
          width={WIDTH}
          height={HEIGHT}
          className="ri-particle-morph__canvas"
          role="img"
          aria-label={imageDescription}
          aria-describedby={`${id}-canvas-help`}
          onPointerMove={(event) => {
            if (reducedMotion) return;
            const bounds = event.currentTarget.getBoundingClientRect();
            if (!bounds.width || !bounds.height) return;
            pointerRef.current = {
              x: (event.clientX - bounds.left) / bounds.width * WIDTH,
              y: (event.clientY - bounds.top) / bounds.height * HEIGHT
            };
          }}
          onPointerLeave={() => { pointerRef.current = null; }}
          onPointerCancel={() => { pointerRef.current = null; }}
          onPointerUp={(event) => { if (event.pointerType !== 'mouse') pointerRef.current = null; }}
        >
          {imageDescription} {!presentation && 'Níže můžete změnit slovo nebo vybrat kruh, srdce, vlnu a mřížku.'}
        </canvas>
      </div>
      <p id={`${id}-canvas-help`} className="ri-particle-morph__sr-only">
        Pohyb ukazatele rozptyluje částice. {!presentation && 'Obrazec lze změnit také tlačítky pod náhledem.'}
      </p>
      {!presentation && <footer className="ri-particle-morph__controls">
        <label htmlFor={`${id}-word`} className="ri-particle-morph__label">Vlastní slovo</label>
        <div className="ri-particle-morph__input-wrap">
          <Type size={18} aria-hidden="true" />
          <input
            id={`${id}-word`}
            className="ri-particle-morph__input"
            type="text"
            value={word}
            maxLength={24}
            aria-describedby={`${id}-word-help`}
            onChange={(event) => setSettings((current) => ({ ...current, word: event.target.value.slice(0, 24), mode: 'word', playing: false }))}
          />
        </div>
        <span id={`${id}-word-help`} className="ri-particle-morph__sr-only">Nejvýše 24 znaků.</span>
        <div role="group" aria-label="Vyberte tvar částic" className="ri-particle-morph__shape-buttons">
          <button
            type="button"
            className="ri-particle-morph__button"
            aria-pressed={mode === 'word'}
            onClick={() => setSettings((current) => ({ ...current, mode: 'word', playing: false }))}
          >
            <Type size={16} aria-hidden="true" /> Slovo
          </button>
          {shapes.map((item) => {
            const ShapeIcon = item.icon;
            return (
              <button
                key={item.value}
                type="button"
                className="ri-particle-morph__button"
                aria-pressed={mode === 'shape' && shape === item.value}
                onClick={() => setSettings((current) => ({ ...current, playing: false, mode: 'shape', shape: item.value }))}
              >
                <ShapeIcon size={16} aria-hidden="true" /> {item.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className="ri-particle-morph__button ri-particle-morph__playback"
          disabled={reducedMotion}
          aria-pressed={playing}
          aria-describedby={reducedMotion ? `${id}-motion-help` : undefined}
          onClick={() => setSettings((current) => ({ ...current, playing: !current.playing }))}
        >
          {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          {playing ? 'Pozastavit' : 'Přehrát'}
        </button>
        {reducedMotion && <p id={`${id}-motion-help`} className="ri-particle-morph__muted">Omezení pohybu je zapnuté. Tvary se mění bez animace.</p>}
      </footer>}
    </section>
  );
}
