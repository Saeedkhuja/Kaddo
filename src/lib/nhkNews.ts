export type NhkCategory = '0' | '2' | '3' | '5' | '6' | '7';

export interface NhkNewsItem {
  id: string;
  title: string;
  description: string;
  link: string;
  pubDate: string;
}

export const NHK_CATEGORIES: { id: NhkCategory; label: string }[] = [
  { id: '0', label: 'Asosiy' },
  { id: '2', label: 'Madaniyat' },
  { id: '3', label: 'Fan va tibbiyot' },
  { id: '5', label: 'Iqtisodiyot' },
  { id: '6', label: 'Dunyo' },
  { id: '7', label: 'Sport' },
];

export function formatJapaneseNewsDate(pubDate: string): string {
  const d = new Date(pubDate);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('uz-UZ', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Fetches authentic, live Japanese news directly from NHK public RSS XML feeds.
 */
export async function fetchNhkNews(category: NhkCategory = '0'): Promise<NhkNewsItem[]> {
  const url = `https://www3.nhk.or.jp/rss/news/cat${category}.xml`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`NHK yangiliklarini yuklab bo‘lmadi (${res.status})`);
  }

  const xmlText = await res.text();
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const items = Array.from(doc.querySelectorAll('item')).slice(0, 6);

  return items.map((item, idx) => {
    const title = item.querySelector('title')?.textContent?.trim() || '';
    const description = item.querySelector('description')?.textContent?.trim() || '';
    const link = item.querySelector('link')?.textContent?.trim() || 'https://www3.nhk.or.jp/news/';
    const pubDate = item.querySelector('pubDate')?.textContent?.trim() || '';
    return {
      id: `${category}-${idx}-${title.slice(0, 16)}`,
      title,
      description,
      link,
      pubDate,
    };
  });
}
