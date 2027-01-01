// GET /api/world-news : up to 5 headlines published today (Singapore time), newest first
const feed = q =>
  `https://news.google.com/rss/search?q=${encodeURIComponent(q + " when:1d")}&hl=en-SG&gl=SG&ceid=SG:en`;

const FEEDS = [
  feed('"United States" OR Washington OR "White House"'),
  feed("ASEAN OR Indonesia OR Malaysia OR Thailand OR Vietnam OR Philippines OR Myanmar OR Cambodia OR Laos OR Brunei OR Timor-Leste")
];

const decode = s => s
  .replace(/<!\[CDATA\[|\]\]>/g, "")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'").replace(/&amp;/g, "&")
  .trim();

const day = d => new Date(d).toLocaleDateString("en-CA", { timeZone: "Asia/Singapore" });
const newest = (a, b) => new Date(b.date) - new Date(a.date);

async function read(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Feed returned ${r.status}`);
  const xml = await r.text();
  const today = day(Date.now());

  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, item]) => {
    const tag = name => decode(item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1] || "");
    const source = tag("source");
    let title = tag("title");
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3));
    return { title, source, link: tag("link"), date: tag("pubDate") };
  })
    .filter(i => i.title && i.link && !isNaN(Date.parse(i.date)) && day(i.date) === today)
    .sort(newest);
}

export default async function handler(req, res) {
  const results = await Promise.allSettled(FEEDS.map(read));
  const lists = results.filter(r => r.status === "fulfilled").map(r => r.value);
  if (!lists.length) return res.status(502).json({ error: "News feeds unavailable" });

  // Alternate between US and ASEAN so that both are represented
  const picked = [], seen = new Set();
  const longest = Math.max(...lists.map(l => l.length));
  for (let n = 0; n < longest && picked.length < 5; n++) {
    for (const list of lists) {
      const item = list[n];
      if (!item || picked.length >= 5 || seen.has(item.title)) continue;
      seen.add(item.title);
      picked.push(item);
    }
  }

  res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=60");
  res.status(200).json(picked.sort(newest));
}
