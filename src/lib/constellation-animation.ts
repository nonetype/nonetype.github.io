import { constellations, type Star } from './constellations';

const SVG_NS = 'http://www.w3.org/2000/svg';
const LEAD_MS = 1320;
const GROUP_ONSET_MS = 340;
const GROUP_MS = 1180;
let chartId = 0;

function svgNode<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string | number> = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  return node;
}

function falloff(id: string, stops: ReadonlyArray<readonly [offset: number, opacity: number]>) {
  const gradient = svgNode('radialGradient', { id });
  for (const [offset, opacity] of stops) {
    gradient.append(svgNode('stop', { offset, 'stop-color': 'currentColor', 'stop-opacity': opacity }));
  }
  return gradient;
}

function starGlyph([x, y, magnitude]: Star, lead: boolean, prefix: string) {
  const light = Math.max(0, Math.min(1, (5 - magnitude) / 5));
  const radius = (lead ? 0.95 : 0.7) + 0.34 * light;
  const star = svgNode('g', { class: 'chart-star', transform: `translate(${x} ${y})` });
  star.style.setProperty('--twinkle-period', `${Math.round(4200 + 2400 * light)}ms`);
  star.style.setProperty('--twinkle-lag', `${Math.round(2600 * Math.random())}ms`);
  star.append(svgNode('circle', {
    class: 'star-halo', r: radius * (lead ? 4.7 : 3.8), fill: `url(#${prefix}-halo)`, opacity: lead ? 0.11 : 0.07,
  }));
  if (lead) {
    star.classList.add('star-lead');
    star.style.setProperty('--entry-delay', '0ms');
    star.style.setProperty('--entry-duration', `${LEAD_MS}ms`);
    star.append(svgNode('path', {
      class: 'star-glint', transform: 'rotate(-19)', fill: `url(#${prefix}-core)`,
      d: 'M-5.1 0 Q-1.1 -.08 0 -.44 Q1.1 -.08 5.1 0 Q1.1 .08 0 .44 Q-1.1 .08 -5.1 0Z ' +
         'M0 -2.8 Q.06 -.7 .31 0 Q.06 .7 0 2.8 Q-.06 .7 -.31 0 Q-.06 -.7 0 -2.8Z',
    }));
  }
  const core = svgNode('circle', {
    class: 'star-core', r: radius, fill: `url(#${prefix}-core)`, opacity: (lead ? 0.35 : 0.23) + 0.16 * light,
  });
  core.style.setProperty('--core-peak', String(lead ? 0.93 + 0.04 * light : 0.41 + 0.17 * light));
  star.append(core);
  return star;
}

export function createChart(): SVGSVGElement {
  const { stars } = constellations[Math.floor(Math.random() * constellations.length)];
  const lead = stars.reduce((best, star, i) => star[2] < stars[best][2] ? i : best, 0);
  const distances = stars.map(([x, y]) => Math.hypot(x - stars[lead][0], y - stars[lead][1]));
  const svg = svgNode('svg', { viewBox: '-3 -3 106 106' });
  const prefix = `constellation-light-${++chartId}`;
  const defs = svgNode('defs');
  defs.append(
    falloff(`${prefix}-core`, [[0, 1], [0.38, 0.98], [0.73, 0.67], [1, 0]]),
    falloff(`${prefix}-halo`, [[0, 0.78], [0.24, 0.4], [0.53, 0.1], [1, 0]]),
  );
  const edges = svgNode('g', { class: 'constellation-edges' });
  const points = svgNode('g');
  points.style.setProperty('--entry-delay', `${GROUP_ONSET_MS}ms`);
  points.style.setProperty('--entry-duration', `${GROUP_MS}ms`);
  svg.append(defs, edges, points);

  let paintEnd = Math.max(LEAD_MS, GROUP_ONSET_MS + GROUP_MS);
  stars.forEach((star, i) => {
    if (i !== lead) points.append(starGlyph(star, false, prefix));
    for (const j of star[3]) {
      const [near, far] = distances[i] <= distances[j] ? [i, j] : [j, i];
      const [x, y] = stars[near];
      const [endX, endY] = stars[far];
      const delay = GROUP_ONSET_MS + 110 + Math.round(distances[near] * 2);
      const duration = 580 + Math.round(Math.hypot(endX - x, endY - y) * 9);
      const edge = svgNode('path', { class: 'constellation-edge', d: `M ${x} ${y} L ${endX} ${endY}`, pathLength: 1 });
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
