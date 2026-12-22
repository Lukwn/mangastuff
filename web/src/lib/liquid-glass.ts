// Refraction for the floating panels (`glass` in index.css): the page bends at their rim as it
// would under a thick pane with rounded edges. Only Chromium takes an SVG filter as a backdrop;
// anywhere else the panels keep the blur of the stylesheet, so nothing here is needed to read.

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Width of the curved rim, in px. Thin bars have a narrower one, to leave room for the text. */
const BEZEL = 26;
const BEZEL_SHARE = 0.3;
/** Height of the pane over the page, in px: how far the rim bends what is under it. */
const THICKNESS = 34;
const REFRACTIVE_INDEX = 1.5;
/** Red bends a little less and blue a little more, like in a real edge. */
const DISPERSION = [0.95, 1, 1.05] as const;
/** In px². Larger panels bend every colour alike: it hardly shows and costs three times less. */
const DISPERSION_AREA = 90_000;

/** How far inwards each step of the rim looks, from the edge (0) to the flat part (1). */
export function bezelProfile(steps: number, bezel: number, thickness: number): number[] {
  return Array.from({ length: steps }, (_, index) => {
    const t = (index + 0.5) / steps;
    // Squircle: steep at the edge and with no visible crease where it becomes flat.
    const rest = (1 - t) ** 4;
    const height = (1 - rest) ** 0.25;
    const slope = (((1 - t) ** 3 / (1 - rest) ** 0.75) * thickness) / bezel;
    const incidence = Math.atan(slope);
    const refraction = Math.asin(Math.sin(incidence) / REFRACTIVE_INDEX);
    return Math.tan(incidence - refraction) * height * thickness;
  });
}

/**
 * Displacement map of a rounded rectangle, as RGBA: red moves in x and green in y, 128 is
 * still; blue is how much of the rim there is. `scale` is what feDisplacementMap needs to turn it back into px.
 */
export function lensMap(width: number, height: number, radius: number) {
  // Never more than the corner radius: the sides would meet in a crease.
  const bezel = Math.max(1, Math.min(BEZEL, radius, Math.min(width, height) * BEZEL_SHARE));
  const profile = bezelProfile(64, bezel, THICKNESS);
  const peak = Math.max(...profile);
  const data = new Uint8ClampedArray(width * height * 4);
  const innerX = width / 2 - radius;
  const innerY = height / 2 - radius;
  for (let y = 0, at = 0; y < height; y++) {
    for (let x = 0; x < width; x++, at += 4) {
      const px = x + 0.5 - width / 2;
      const py = y + 0.5 - height / 2;
      const qx = Math.abs(px) - innerX;
      const qy = Math.abs(py) - innerY;
      const corner = qx > 0 && qy > 0;
      const reach = corner ? Math.hypot(qx, qy) : Math.max(qx, qy);
      const depth = (radius - reach) / bezel;
      let dx = 0;
      let dy = 0;
      let rim = 0;
      if (depth >= 0 && depth < 1) {
        rim = depth < 0.35 ? 1 : (Math.cos(((depth - 0.35) / 0.65) * Math.PI) + 1) / 2;
        const push = profile[Math.floor(depth * profile.length)]! / peak;
        if (corner) {
          dx = -Math.sign(px) * (qx / reach) * push;
          dy = -Math.sign(py) * (qy / reach) * push;
        } else if (qx > qy) dx = -Math.sign(px) * push;
        else dy = -Math.sign(py) * push;
      }
      data[at] = 128 + dx * 127;
      data[at + 1] = 128 + dy * 127;
      data[at + 2] = rim * 255;
      data[at + 3] = 255;
    }
  }
  return { data, scale: peak * 2 };
}

const refracts = typeof navigator !== 'undefined' && 'userAgentData' in navigator;
const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

let host: SVGSVGElement | undefined;
let nextId = 0;

function svg(name: string, attributes: Record<string, string | number>, parent: Element): SVGElement {
  const element = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  parent.append(element);
  return element;
}

function filterHost(): SVGSVGElement {
  if (!host) {
    host = document.createElementNS(SVG_NS, 'svg');
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    document.body.append(host);
  }
  return host;
}

/**
 * Filter for a panel of exactly this size, or null if the map cannot be drawn. The flat part
 * is frosted, so that text reads over it; the rim stays clear and bends the page.
 */
function buildFilter(width: number, height: number, radius: number, blur: number): SVGElement | null {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const { data, scale } = lensMap(width, height, radius);
  context.putImageData(new ImageData(data, width, height), 0, 0);

  const box = { x: 0, y: 0, width, height };
  const filter = svg(
    'filter',
    { id: `lens-${nextId++}`, filterUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB', ...box },
    filterHost(),
  );
  svg('feImage', { href: canvas.toDataURL(), preserveAspectRatio: 'none', result: 'map', ...box }, filter);
  svg('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: blur, result: 'frosted' }, filter);
  const bend = { in: 'SourceGraphic', in2: 'map', xChannelSelector: 'R', yChannelSelector: 'G' };
  if (width * height > DISPERSION_AREA) {
    svg('feDisplacementMap', { ...bend, scale, result: 'bent' }, filter);
  } else {
    // One pass per channel, added back together.
    DISPERSION.forEach((amount, channel) => {
      svg('feDisplacementMap', { ...bend, scale: scale * amount }, filter);
      const rows = [0, 1, 2].map((row) =>
        row === channel ? [0, 1, 2, 3, 4].map((column) => Number(column === row)) : [0, 0, 0, 0, 0],
      );
      svg('feColorMatrix', { values: [...rows, [0, 0, 0, 1, 0]].flat().join(' '), result: `c${channel}` }, filter);
    });
    svg('feBlend', { in: 'c0', in2: 'c1', mode: 'screen', result: 'c01' }, filter);
    svg('feBlend', { in: 'c01', in2: 'c2', mode: 'screen', result: 'bent' }, filter);
  }
  svg('feColorMatrix', { in: 'map', values: '0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1 0 0', result: 'rim' }, filter);
  svg('feComposite', { in: 'bent', in2: 'rim', operator: 'in', result: 'edge' }, filter);
  svg('feComposite', { in: 'edge', in2: 'frosted', operator: 'over' }, filter);
  return filter;
}

const panels = new Set<HTMLElement>();
let pointer: { x: number; y: number } | null = null;

/** The shine of every rim turns towards the mouse. */
function trackLight(event: PointerEvent) {
  if (event.pointerType !== 'mouse') return;
  const pending = pointer !== null;
  pointer = { x: event.clientX, y: event.clientY };
  if (pending) return;
  requestAnimationFrame(() => {
    if (!pointer) return;
    const { x, y } = pointer;
    pointer = null;
    for (const panel of panels) {
      const box = panel.getBoundingClientRect();
      const angle = Math.atan2(y - box.top - box.height / 2, x - box.left - box.width / 2);
      panel.style.setProperty('--light', `${Math.round((angle * 180) / Math.PI - 90)}deg`);
    }
  });
}

/** Ref for an element with the `glass` class. Follows its size until it is unmounted. */
export function liquidGlass(element: HTMLElement | null): (() => void) | undefined {
  if (!element) return undefined;
  let filter: SVGElement | null = null;
  let size = '';

  const fit = () => {
    const width = element.offsetWidth;
    const height = element.offsetHeight;
    if (width < 2 || height < 2) return;
    const style = getComputedStyle(element);
    const corner = Number.parseFloat(style.borderTopLeftRadius) || 0;
    const blur = Number.parseFloat(style.getPropertyValue('--glass-blur')) || 8;
    const radius = Math.min(corner, width / 2, height / 2);
    if (size === `${width} ${height} ${radius}`) return;
    size = `${width} ${height} ${radius}`;
    const previous = filter;
    filter = buildFilter(width, height, radius, blur);
    if (filter) element.style.setProperty('--lens', `url(#${filter.id})`);
    previous?.remove();
  };

  const observer = refracts ? new ResizeObserver(fit) : null;
  observer?.observe(element);
  if (!still) {
    if (panels.size === 0) window.addEventListener('pointermove', trackLight, { passive: true });
    panels.add(element);
  }
  return () => {
    observer?.disconnect();
    filter?.remove();
    element.style.removeProperty('--lens');
    if (panels.delete(element) && panels.size === 0) window.removeEventListener('pointermove', trackLight);
  };
}
