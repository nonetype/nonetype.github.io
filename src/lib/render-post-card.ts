import { createRequire } from 'node:module';
import sharp, { type OverlayOptions } from 'sharp';

/** Plain text for the card, with empty strings for omitted summary or topics. */
export interface PostCard {
  brand: string;
  title: string;
  summary: string;
  topics: string;
  date: string;
}

interface TextBox {
  font: string;
  color: string;
  width: number;
  height: number;
  multiline?: boolean;
}

interface TextImage {
  input: Buffer;
  width: number;
  height: number;
}

const WIDTH = 1200;
const HEIGHT = 630;
const BODY_CENTER = 330;
const BODY_GAP = 30;
const FOOTER_LEFT = 92;
const FOOTER_RIGHT = 1108;
const FOOTER_TOP = 532;
const TEXT_LIMIT = 512;
const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const KOREAN_FONT = createRequire(import.meta.url).resolve(
  '@expo-google-fonts/nanum-gothic/400Regular/NanumGothic_400Regular.ttf',
);

const FRAME = Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">
  <rect width="${WIDTH}" height="${HEIGHT}" fill="#181818"/>
  <rect x="44" y="38" width="1112" height="554" rx="20" fill="#232323" stroke="#505050" stroke-width="2"/>
  <path d="M44 120H1156" stroke="#505050" stroke-width="2"/>
  <g fill="#adadad">
    <circle cx="85" cy="80" r="6"/>
    <circle cx="106" cy="80" r="6"/>
    <circle cx="127" cy="80" r="6"/>
  </g>
</svg>`);

async function renderText(value: string, box: TextBox): Promise<TextImage | undefined> {
  const escaped = value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  try {
    const { data, info } = await sharp({
      text: {
        text: `<span foreground="${box.color}" insert_hyphens="false">${escaped}</span>`,
        font: box.font,
        fontfile: KOREAN_FONT,
        rgba: true,
        ...(box.multiline ? { width: box.width, wrap: 'word-char' } : {}),
      },
    }).png().toBuffer({ resolveWithObject: true });
    return { input: data, width: info.width, height: info.height };
  } catch (error) {
    // Pango can lay out text with no visible glyphs, such as a lone joiner.
    if (error instanceof Error && error.message.includes('text: no text to render')) return;
    throw error;
  }
}

async function fitText(value: string, box: TextBox): Promise<TextImage | undefined> {
  const plain = value
    .replace(/[^\S ]+/g, ' ')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/ {3,}/g, '  ')
    .trim();
  if (!plain) return;

  const fits = ({ width, height }: TextImage) => width <= box.width && height <= box.height;
  if (plain.length <= TEXT_LIMIT) {
    const full = await renderText(plain.toWellFormed(), box);
    if (!full || fits(full)) return full;
  }

  // Keep the font size fixed. Search measured prefixes instead of clipping glyphs or shrinking type.
  const segments = Array.from(GRAPHEMES.segment(plain.slice(0, TEXT_LIMIT).toWellFormed()),
    ({ segment }) => segment);
  if (plain.length > TEXT_LIMIT) segments.pop(); // The last grapheme may be incomplete.
  let first = 0;
  let last = segments.length;
  let best: TextImage | undefined;
  while (first <= last) {
    const count = Math.floor((first + last) / 2);
    const prefix = segments.slice(0, count).join('').trimEnd();
    const candidate = await renderText(`${prefix}…`, box);
    if (candidate && fits(candidate)) {
      best = candidate;
      first = count + 1;
    } else {
      last = count - 1;
    }
  }
  return best;
}

/** Renders a 1200×630 share card PNG without a browser or network access. */
export async function renderPostCard(card: PostCard): Promise<Buffer> {
  const [brand, title, summary, date] = await Promise.all([
    fitText(`> ${card.brand}_`, {
      font: 'DejaVu Sans Mono Bold 28', color: '#e8e8e8', width: 943, height: 43,
    }),
    fitText(card.title, {
      font: 'DejaVu Sans Bold 64', color: '#fafafa', width: 1018, height: 226, multiline: true,
    }),
    fitText(card.summary, {
      font: 'DejaVu Sans 30', color: '#d0d0d0', width: 1000, height: 106, multiline: true,
    }),
    fitText(card.date, { font: 'DejaVu Sans Mono 23', color: '#bababa', width: 260, height: 36 }),
  ]);
  const dateLeft = FOOTER_RIGHT - (date?.width ?? 0);
  const topics = await fitText(card.topics, {
    font: 'DejaVu Sans Mono 24', color: '#bababa',
    width: dateLeft - FOOTER_LEFT - (date ? 28 : 0), height: 36,
  });

  const gap = title && summary ? BODY_GAP : 0;
  const titleHeight = title?.height ?? 0;
  const bodyHeight = titleHeight + gap + (summary?.height ?? 0);
  const bodyTop = Math.floor(BODY_CENTER - bodyHeight / 2);
  const layers: OverlayOptions[] = [];
  if (brand) layers.push({ input: brand.input, left: 165, top: 66 });
  if (title) layers.push({ input: title.input, left: 90, top: bodyTop });
  if (summary) layers.push({ input: summary.input, left: 92, top: bodyTop + titleHeight + gap });
  if (topics) layers.push({ input: topics.input, left: FOOTER_LEFT, top: FOOTER_TOP });
  if (date) layers.push({ input: date.input, left: dateLeft, top: FOOTER_TOP });
  return sharp(FRAME).composite(layers).png().toBuffer();
}
