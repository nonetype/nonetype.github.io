import { XMLParser } from 'fast-xml-parser';

export async function readFeed(readDistFile) {
  const xml = await readDistFile('rss.xml');
  return new XMLParser({ ignoreAttributes: false }).parse(xml).rss;
}
