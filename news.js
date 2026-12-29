// Vercel function: up to 5 Arsenal headlines from today and yesterday (Singapore time)
const FEED = "https://news.google.com/rss/search?q=%22Arsenal%22+football+when:2d&hl=en-SG&gl=SG&ceid=SG:en";

const decode = s => s.replace(/<!\[CDATA\[|\]\]>/g, "")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const tag = (xml, name) => decode((xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`)) || [])[1] || "").trim();
const day = d => d.toLocaleDateString("en-CA", { timeZone: "Asia/Singapore" });

// Treat headlines that share most of their words as the same story
const words = t => new Set(t.toLowerCase().match(/[a-z]{4,}/g) || []);
const similar = (a, b) => {
  const x = words(a), y = words(b);
  return [...x].filter(w => y.has(w)).length >= Math.max(3, Math.min(x.size, y.size) * 0.5);
};

function pick(xml, now = new Date()) {
  const allowed = [day(now), day(new Date(now - 864e5))];
  const items = (xml.match(/<item>[\s\S]*?<\/item>/g) || []).map(x => {
    const source = tag(x, "source");
    let title = tag(x, "title");
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -source.length - 3);
    return { title, source, link: tag(x, "link"), date: new Date(tag(x, "pubDate")) };
  }).filter(i => i.title && i.link.startsWith("https://") && !isNaN(i.date) && allowed.includes(day(i.date)))
    .sort((a, b) => b.date - a.date);
  const out = [];
  for (const i of items) {
    if (out.length < 5 && !out.some(o => similar(o.title, i.title))) out.push(i);
  }
  return out;
}

module.exports = async (req, res) => {
  try {
    const r = await fetch(FEED);
    if (!r.ok) throw new Error(`Feed returned ${r.status}`);
    res.setHeader("Cache-Control", "s-maxage=600");
    res.status(200).json(pick(await r.text()));
  } catch (e) {
    res.status(502).json({ error: "News feed unavailable" });
  }
};
module.exports.pick = pick;
