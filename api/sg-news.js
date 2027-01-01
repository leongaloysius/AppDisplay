// GET /api/sg-news: the 5 newest stories from CNA's Singapore RSS feed
const FEED = "https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml&category=10416";

const decode = text => text
  .replace(/<!\[CDATA\[|\]\]>/g, "")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
  .trim();

export default async function handler(req, res) {
  try {
    const r = await fetch(FEED, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error();
    const xml = await r.text();
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)]
      .map(([, item]) => {
        const tag = name => decode(item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1] || "");
        return { title: tag("title"), link: tag("link"), date: new Date(tag("pubDate") || 0).toISOString(), source: "CNA", description: tag("description") };
      })
      .filter(i => i.title && i.link.startsWith("https://"))
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 5);
    if (!items.length) throw new Error();
    res.setHeader("Cache-Control", "s-maxage=300");
    res.status(200).json(items);
  } catch {
    res.status(502).json({ error: "Feed unavailable" });
  }
}
