const base = (process.env.SEO_BASE_URL || "https://pixform.ai").replace(/\/$/, "");
const canonicalOrigin = (process.env.SEO_CANONICAL_ORIGIN || base).replace(/\/$/, "");
const canonicalPaths = ["/", "/multiple-face-swap", "/pricing", "/about", "/privacy", "/terms"];
// Auto-discover a released coloring page from the same public sitemap; no extra scheduled task.
const initialSitemap = await fetch(`${base}/sitemap.xml`).then(r => r.text());
const coloringPublished = initialSitemap.includes(`${canonicalOrigin}/photo-to-coloring-page</loc>`);
if (coloringPublished) canonicalPaths.push("/photo-to-coloring-page");
if(initialSitemap.includes(`${canonicalOrigin}/text-remover</loc>`))canonicalPaths.push("/text-remover");
if(initialSitemap.includes(`${canonicalOrigin}/ai-clothes-swap</loc>`))canonicalPaths.push("/ai-clothes-swap");
const antigravityGuidePublished = initialSitemap.includes(`${canonicalOrigin}/nano-banana-3-antigravity</loc>`);
if (antigravityGuidePublished) canonicalPaths.push("/nano-banana-3-antigravity");
const retiredClaims = /without signup|without an account|no signup|no account|per IP|per hour|attempts per|attempts\s*\/\s*hour/i;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function mainHtml(html) {
  return html.match(/<main\b[^>]*>[\s\S]*?<\/main>/i)?.[0] || "";
}

function textContent(html) {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&(?:apos|#x27|#39);/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function wordCount(text) {
  return text.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g)?.length || 0;
}

function jsonLd(html) {
  return [...html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)]
    .flatMap((match) => {
      try {
        const value = JSON.parse(match[1]);
        return Array.isArray(value) ? value : [value];
      } catch {
        return [];
      }
    });
}

for (const path of ["/face-swap", "/face-swap/"]) {
  const response = await fetch(`${base}${path}`, { redirect: "manual" });
  assert(response.status === 301, `${path} returned ${response.status}; expected 301`);
  assert(new URL(response.headers.get("location"), base).href === `${base}/multiple-face-swap`, `${path} has the wrong redirect destination`);
}

const pages = new Map();
for (const path of canonicalPaths) {
  const response = await fetch(`${base}${path}`);
  const html = await response.text();
  assert(response.status === 200, `${path} returned ${response.status}`);
  assert(!/\bnoindex\b/i.test(response.headers.get("x-robots-tag") || ""), `${path} has an X-Robots noindex`);
  assert(!/<meta[^>]+name="robots"[^>]+content="[^"]*noindex/i.test(html), `${path} has a robots noindex`);
  const expectedCanonical = `${canonicalOrigin}${path}`;
  const declaredCanonical = html.match(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/i)?.[1];
  assert(declaredCanonical && new URL(declaredCanonical).href === new URL(expectedCanonical).href, `${path} is missing canonical ${expectedCanonical}`);
  pages.set(path, html);
}

for (const path of ["/", "/multiple-face-swap", "/about"]) {
  const main = mainHtml(pages.get(path));
  assert(/href="\/pricing"/.test(main), `${path} is missing a contextual link to /pricing`);
  assert(!retiredClaims.test(textContent(main)), `${path} still exposes a retired free-access claim`);
}
assert(!/href="[^"#]*\?style=/.test(mainHtml(pages.get("/"))), "homepage still exposes crawlable style query links");

assert(!/href="\/face-swap(?:[?#/][^\"]*)?"/.test(pages.get("/")), "homepage still links to the retired face-swap page");
assert(pages.get("/multiple-face-swap").includes("<title>Multiple Face Swap — Swap Several Faces in One Photo</title>"), "multiple face swap has the wrong title");

const expectedFaqCounts = new Map([["/", 8], ["/pricing", 8], ["/multiple-face-swap", 10]]);
if (coloringPublished) expectedFaqCounts.set("/photo-to-coloring-page", 8);
if (canonicalPaths.includes("/ai-clothes-swap")) expectedFaqCounts.set("/ai-clothes-swap", 8);
if (antigravityGuidePublished) expectedFaqCounts.set("/nano-banana-3-antigravity", 6);
for (const path of expectedFaqCounts.keys()) {
  const main = mainHtml(pages.get(path));
  const faq = jsonLd(main).find((entry) => entry?.["@type"] === "FAQPage");
  const visibleFaqs = [...main.matchAll(/<details\b[^>]*>([\s\S]*?)<\/details>/gi)].map((match) => {
    const block = match[1];
    const summary = block.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i)?.[1] || "";
    const answer = block.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1] || "";
    return {
      name: textContent(summary.replace(/<span\b[^>]*aria-hidden[^>]*>[\s\S]*?<\/span>/gi, "")),
      text: textContent(answer),
    };
  });
  assert(faq, `${path} is missing FAQPage structured data`);
  assert(visibleFaqs.length === expectedFaqCounts.get(path), `${path} shows ${visibleFaqs.length} FAQs; expected ${expectedFaqCounts.get(path)}`);
  assert(faq.mainEntity?.length === visibleFaqs.length, `${path} FAQ schema has ${faq.mainEntity?.length || 0} questions but the page shows ${visibleFaqs.length}`);
  faq.mainEntity.forEach((entry, index) => {
    assert(entry.name === visibleFaqs[index].name, `${path} FAQ ${index + 1} question text differs from JSON-LD`);
    assert(entry.acceptedAnswer?.text === visibleFaqs[index].text, `${path} FAQ ${index + 1} answer text differs from JSON-LD`);
  });
}
if (antigravityGuidePublished) {
  const html = pages.get("/nano-banana-3-antigravity");
  const main = mainHtml(html);
  const schema = jsonLd(main);
  assert(html.includes("<title>How to Use Nano Banana 3 in Google Antigravity</title>"), "Antigravity guide has the wrong title");
  assert(schema.some((entry) => entry?.["@type"] === "Article"), "Antigravity guide is missing Article structured data");
  assert(!schema.some((entry) => entry?.["@type"] === "WebApplication" || entry?.["@type"] === "HowTo"), "Antigravity guide must remain a documentation-based article");
  assert(main.includes('href="https://antigravity.google/blog/nano-banana-3/"'), "Antigravity guide is missing its official source");
  assert(main.includes('href="/pricing"') && !retiredClaims.test(textContent(main)), "Antigravity guide has inconsistent product copy");
  assert(pages.get("/about").includes('href="/nano-banana-3-antigravity"'), "About page is missing the guide entry");
}
if (coloringPublished) {
  for (const path of ["/", "/multiple-face-swap"]) assert(pages.get(path).includes('href="/photo-to-coloring-page"'), `${path} is missing the coloring-page link`);
  const main = mainHtml(pages.get("/photo-to-coloring-page"));
  assert(main.includes('href="/pricing"'), "coloring page is missing its pricing link");
  assert(!retiredClaims.test(textContent(main)), "coloring page exposes a retired free-access claim");
  assert(!main.includes("ISOLATED PREVIEW"), "coloring page still shows preview labels");
}
const pricingSchema = jsonLd(mainHtml(pages.get("/pricing")));
assert(pricingSchema.some((entry) => entry?.["@type"] === "WebPage"), "/pricing is missing WebPage structured data");
assert(!pricingSchema.some((entry) => entry?.["@type"] === "Product" || entry?.["@type"] === "Offer"), "/pricing still exposes merchant Product or Offer structured data");
assert(pages.get("/pricing").includes("<title>Pricing — 10 Free Credits, Pro from $9/mo | Pixform</title>"), "/pricing has the wrong title");
assert(pages.get("/pricing").includes('name="description" content="10 free credits to start, then Pro from $9/mo or one-time packs from $9. Image to Image costs 1 credit, AI Face Swap 2. Cancel anytime."'), "/pricing has the wrong meta description");

const pricingWords = wordCount(textContent(mainHtml(pages.get("/pricing"))));
assert(pricingWords >= 500 && pricingWords <= 700, `/pricing has ${pricingWords} words; expected 500-700`);

const sitemapResponse = await fetch(`${base}/sitemap.xml`);
const sitemap = await sitemapResponse.text();
assert(sitemapResponse.status === 200, `/sitemap.xml returned ${sitemapResponse.status}`);
const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
assert(locations.length === canonicalPaths.length, `sitemap has ${locations.length} URLs; expected ${canonicalPaths.length}`);
for (const path of canonicalPaths) assert(locations.includes(`${canonicalOrigin}${path}`), `sitemap is missing ${canonicalOrigin}${path}`);
assert(locations.every((location) => !location.includes("?")), "sitemap contains a parameter URL");

const robotsResponse = await fetch(`${base}/robots.txt`);
const robots = await robotsResponse.text();
assert(robotsResponse.status === 200, `/robots.txt returned ${robotsResponse.status}`);
assert(/Allow:\s*\//i.test(robots), "robots.txt does not allow the public site");
assert(robots.includes(`${canonicalOrigin}/sitemap.xml`), "robots.txt is missing the canonical sitemap URL");

if (base === canonicalOrigin && canonicalOrigin === "https://pixform.ai") {
  for (const path of ["/", "/terms", "/?style=anime"]) {
    const response = await fetch(`http://pixform.ai${path}`, { redirect: "manual" });
    assert(response.status === 308, `HTTP ${path} returned ${response.status}; expected 308`);
    assert(response.headers.get("location")?.startsWith("https://pixform.ai/"), `HTTP ${path} does not redirect to the HTTPS apex`);
  }
  const styleResponse = await fetch(`${base}/?style=anime`, { redirect: "manual" });
  assert(styleResponse.status === 308, `style parameter URL returned ${styleResponse.status}; expected 308`);
  assert(styleResponse.headers.get("location") === `${canonicalOrigin}/#studio-anime`, "style parameter URL has the wrong canonical destination");
}

for (const path of ["/icon?seo-check", "/apple-icon?seo-check", "/opengraph-image?seo-check", "/face-swap/opengraph-image"]) {
  const response = await fetch(`${base}${path}`);
  assert(response.status === 200, `${path} returned ${response.status}`);
  assert(/\bnoindex\b/i.test(response.headers.get("x-robots-tag") || ""), `${path} is missing X-Robots-Tag noindex`);
  assert((response.headers.get("content-type") || "").startsWith("image/"), `${path} is not served as an image`);
}

console.log(`SEO production smoke passed. /pricing visible word count: ${pricingWords}.`);
