// GET /api/world-news : 5 headlines, today's (Singapore time) first, topped up with the most recent earlier ones
const FEEDS = [
  { source: "BBC", url: "https://feeds.bbci.co.uk/news/world/us_and_canada/rss.xml" },
  { source: "CNA", url: "https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml&category=6511",
    match: /\b(ASEAN|Indonesia|Malaysia|Thai|Vietnam|Philippine|Filipino|Myanmar|Cambodia|Lao|Brunei|Timor)/i }
];
const LIMIT = 5;

const decode = s => s
  .replace(/<!\[CDATA\[|\]\]>/g, "")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'").replace(/&amp;/g, "&")
  .trim();

const day = d => new Date(d).toLocaleDateString("en-CA", { timeZone: "Asia/Singapore" });
const newest = (a, b) => new Date(b.date) - new Date(a.date);

async function read({ url, source, match }) {
  const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Feed returned ${r.status}`);
  const xml = await r.text();

  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, item]) => {
    const tag = name => decode(item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1] || "");
    return { title: tag("title"), source, link: tag("link"), date: tag("pubDate"), description: tag("description") };
  })
    // Skip items without a readable date, as they can't be ordered
    .filter(i => i.title && i.link.startsWith("https://") && !Number.isNaN(Date.parse(i.date)))
    .filter(i => !match || match.test(`${i.title} ${i.description}`))
    .sort(newest);
}

export default async function handler(req, res) {
  const results = await Promise.allSettled(FEEDS.map(read));
  const lists = results.filter(r => r.status === "fulfilled").map(r => r.value);
  if (!lists.length) return res.status(502).json({ error: "News feeds unavailable" });

  const picked = [], seen = new Set();
  const add = item => {
    if (picked.length >= LIMIT || seen.has(item.title)) return;
    seen.add(item.title);
    picked.push(item);
  };

  // 1. Today's headlines, alternating between US and ASEAN so that both are represented
  const today = day(Date.now());
  const todays = lists.map(list => list.filter(i => day(i.date) === today));
  const longest = Math.max(...todays.map(l => l.length));
  for (let n = 0; n < longest; n++) {
    for (const list of todays) {
      if (list[n]) add(list[n]);
    }
  }

  // 2. Fill any empty spots with the most recent earlier headlines from either feed
  lists.flat().sort(newest).forEach(add);

  res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=60");
  res.status(200).json(picked.sort(newest));
}
