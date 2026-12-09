import stylesheet from '../styles/constellation.css?inline';
import { constellations, type Star } from './constellations';

// Astro hoists plain CSS imports into the page, even for this lazy renderer.
const drawingStyle = document.createElement('style');
drawingStyle.textContent = stylesheet;

const SVG_NS = 'http://www.w3.org/2000/svg';
const LEAD_MS = 1800;
const GROUP_ONSET_MS = 1200;
const GROUP_MS = 1180;
const WING_COLOR = { blue: '#c9dfff', neutral: 'currentColor', cream: '#ffe7cb', amber: '#ffd0aa' };

// A sampled Moffat point-spread profile preserves a sharp center and faint, extended wings.
const POINT_SPREAD = [0, 0.09, 0.18, 0.29, 0.44, 0.62, 0.82, 1].map((r): [number, number] =>
  [r, r === 1 ? 0 : (1 + (r / 0.4) ** 2) ** -2.5]);
let chartId = 0;

function svgNode<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string | number> = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  return node;
}

function stellarTone(colorIndex?: number): keyof typeof WING_COLOR {
  if (colorIndex === undefined) return 'neutral';
  if (colorIndex < 0.12) return 'blue';
  if (colorIndex < 0.55) return 'neutral';
  return colorIndex < 1.1 ? 'cream' : 'amber';
}

function falloff(id: string, stops: ReadonlyArray<readonly [offset: number, opacity: number]>, tint = 'currentColor') {
  const gradient = svgNode('radialGradient', { id });
  for (const [offset, opacity] of stops) {
    gradient.append(svgNode('stop', {
      offset, 'stop-color': offset <= 0.09 ? 'currentColor' : tint, 'stop-opacity': opacity,
    }));
  }
  return gradient;
}

function opticalDefs(prefix: string, stars: readonly Star[]) {
  const defs = svgNode('defs');
  for (const tone of new Set(stars.map((star) => stellarTone(star[4])))) {
    defs.append(falloff(`${prefix}-${tone}`, POINT_SPREAD, WING_COLOR[tone]));
  }
  const rays = svgNode('g', { id: `${prefix}-rays`, transform: 'rotate(-19)', fill: `url(#${prefix}-ray-falloff)` });
  rays.append(svgNode('ellipse', { rx: 5.7, ry: 0.39 }), svgNode('ellipse', { rx: 0.31, ry: 4.2, opacity: 0.82 }));
  defs.append(falloff(`${prefix}-ray-falloff`, [[0, 1], [0.28, 0.81], [0.55, 0.46], [0.8, 0.16], [1, 0]]), rays);
  return defs;
}

function starGlyph([x, y, magnitude, , colorIndex]: Star, lead: boolean, prefix: string) {
  const light = Math.max(0, Math.min(1, (5 - magnitude) / 5));
  const radius = 1.85 + 1.45 * light;
  const profile = `url(#${prefix}-${stellarTone(colorIndex)})`;
  const star = svgNode('g', { class: 'chart-star', transform: `translate(${x} ${y})` });
  star.style.setProperty('--twinkle-period', `${Math.round(4200 + 2400 * light)}ms`);
  star.style.setProperty('--twinkle-lag', `${Math.round(2600 * Math.random())}ms`);
  star.append(svgNode('circle', {
    class: 'star-halo', r: radius * 2.15, fill: profile, opacity: 0.09 + 0.12 * light,
  }));
  if (lead) {
    star.classList.add('star-lead');
    star.style.setProperty('--entry-delay', '0ms');
    star.style.setProperty('--entry-duration', `${LEAD_MS}ms`);
  }
  const rayLight = Math.max(0, (light - 0.3) / 0.7);
  if (rayLight > 0 || lead) {
    const strength = 0.55 * rayLight ** 1.25;
    const rays = svgNode('use', {
      class: 'star-glint', href: `#${prefix}-rays`, opacity: strength, transform: `scale(${0.44 + 0.93 * light})`,
    });
    rays.style.setProperty('--glint-peak', String(lead ? 0.92 : strength + 0.12 * rayLight));
    star.append(rays);
  }
  const core = svgNode('circle', { class: 'star-core', r: radius, fill: profile, opacity: 0.33 + 0.34 * light });
  core.style.setProperty('--core-peak', String(lead ? 1 : 0.51 + 0.2 * light));
  star.append(core);
  return star;
}

export function createChart(): SVGSVGElement {
  if (!drawingStyle.isConnected) document.head.append(drawingStyle);
  const { stars } = constellations[Math.floor(Math.random() * constellations.length)];
  const lead = stars.reduce((best, star, i) => star[2] < stars[best][2] ? i : best, 0);
  const distances = stars.map(([x, y]) => Math.hypot(x - stars[lead][0], y - stars[lead][1]));
  const svg = svgNode('svg', { viewBox: '-3 -3 106 106' });
  const prefix = `constellation-light-${++chartId}`;
  const edges = svgNode('g', { class: 'constellation-edges' });
  const points = svgNode('g');
  points.style.setProperty('--entry-delay', `${GROUP_ONSET_MS}ms`);
  points.style.setProperty('--entry-duration', `${GROUP_MS}ms`);
  svg.append(opticalDefs(prefix, stars), edges, points);

  let paintEnd = Math.max(LEAD_MS, GROUP_ONSET_MS + GROUP_MS);
  stars.forEach((star, i) => {
    if (i !== lead) points.append(starGlyph(star, false, prefix));
    for (const j of star[3]) {
      const [near, far] = distances[i] <= distances[j] ? [i, j] : [j, i];
      const [x, y] = stars[near];
      const [endX, endY] = stars[far];
      const dx = endX - x;
      const dy = endY - y;
      const length = Math.hypot(dx, dy);
      const delay = GROUP_ONSET_MS + 110 + Math.round(distances[near] * 2);
      const duration = 580 + Math.round(length * 9);
      // Grow along the line's local x axis without repainting a dashed stroke each frame.
      const edge = svgNode('line', { class: 'constellation-edge', x2: length });
      edge.style.translate = `${x}px ${y}px`;
      edge.style.rotate = `${Math.atan2(dy, dx)}rad`;
      edge.style.animationDelay = `${delay}ms`;
      edge.style.animationDuration = `${duration}ms`;
      edges.append(edge);
      paintEnd = Math.max(paintEnd, delay + duration);
    }
  });
  points.append(starGlyph(stars[lead], true, prefix));
  points.style.setProperty('--formed-at', `${paintEnd}ms`);

  const hold = 15_000 + Math.random() * 15_000;
  svg.style.animationDelay = `${paintEnd + hold}ms`;
  return svg;
}
