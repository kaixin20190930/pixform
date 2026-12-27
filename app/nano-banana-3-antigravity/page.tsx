import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import styles from "./page.module.css";
import { notFound } from "next/navigation";
import { ANTIGRAVITY_GUIDE_PUBLISHED } from "@/lib/release";

const path = "/nano-banana-3-antigravity";
const url = `https://pixform.ai${path}`;
const title = "How to Use Nano Banana 3 in Google Antigravity";
const heading = "How to Use Nano Banana 3 in Antigravity";
const description = "Learn to use Nano Banana 3 in Google Antigravity for project visuals and transparent assets, with prompts, reference-image tips and availability notes.";
const source = "https://antigravity.google/blog/nano-banana-3/";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: path },
  robots: { index: true, follow: true },
  openGraph: {
    title,
    description: "A practical guide to Antigravity’s Nano Banana 3 image-generation workflow, with prompt examples and availability notes.",
    url: path,
    type: "article",
  },
  twitter: { card: "summary_large_image", title, description },
};

const faqs = [
  ["Is Nano Banana 3 available in Google Antigravity?", "Google announced on December 8, 2026 that Nano Banana 3 was rolling out in Google Antigravity. Availability may vary by account and region. Our December 11 desktop test was blocked by a Gemini Code Assist location eligibility error before image generation, so we could not verify the image model or output."],
  ["Do I need to install a separate image model?", "Google says the model is used through Antigravity’s built-in image-generation subagent and that users included in the rollout do not need extra setup. The exact interface may change."],
  ["Can I use my own images as references?", "Google says you can reference an existing image in your workspace. A reference can help guide the visual style, but review the result for differences."],
  ["Can Nano Banana 3 create transparent-background assets?", "Google’s announcement describes generating assets on transparent backgrounds. Verify the actual output in your current workflow before using it in production."],
  ["Can I use Nano Banana 3 through Pixform?", "No. This guide does not provide access to Nano Banana 3. Pixform is a separate image-to-image service; check its tool pages for supported features."],
  ["Is this an official Google guide?", "No. This is an independent guide based on Google Antigravity’s published announcement. For official product information, read the Google Antigravity announcement linked below."],
] as const;

const prompts = [
  ["Transparent app icon", "Create a clean 2D app icon for [PRODUCT]. Use [PRIMARY HEX] and [ACCENT HEX], with a simple [SUBJECT OR SYMBOL], crisp edges, and no lettering. Use a transparent background. Keep the icon centered with enough padding for a rounded-square crop. Add the result as an asset to this project."],
  ["Empty-state illustration", "Create a friendly, minimal empty-state illustration for [SCREEN OR FEATURE]. Match the visual style of the referenced project screenshot. Use [HEX COLORS] and [FONT NAME] only if text is needed. Keep the composition uncluttered and leave clear space for interface copy. Use a transparent background if available."],
  ["Brand-aligned hero visual", "Create a hero illustration for [PRODUCT PAGE]. Use the workspace image I referenced as a visual reference, not as content to copy. Follow these brand colors: [HEX CODES]. Place the main subject on the [LEFT OR RIGHT] so the other side remains open for page text. Do not add logos or unrequested text."],
] as const;

export default function AntigravityGuide() {
  if (!ANTIGRAVITY_GUIDE_PUBLISHED) notFound();
  const schema = [
    {
      "@context": "https://schema.org",
      "@type": "Article",
      "@id": `${url}#article`,
      headline: heading,
      description,
      url,
      mainEntityOfPage: url,
      inLanguage: "en-US",
      author: { "@type": "Organization", name: "Pixform", url: "https://pixform.ai/" },
      citation: source,
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faqs.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Pixform", item: "https://pixform.ai/" },
        { "@type": "ListItem", position: 2, name: heading, item: url },
      ],
    },
  ];

  return <main id="main" className={`wrap ${styles.guide}`}>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, "\\u003c") }} />
    <article>
      <header className={styles.intro}>
        <div className="section-label">INDEPENDENT GUIDE</div>
        <h1>{heading}</h1>
        <p className={styles.byline}>By Pixform · Source and account availability checked <time dateTime="2026-12-11">December 11, 2026</time></p>
        <p>Google Antigravity announced Nano Banana 3 for its built-in image-generation workflow on December 8, 2026. You can describe a visual you need—or reference an image already in your workspace—and ask your Antigravity agent to create an asset for your project.</p>
        <p>This guide explains the workflow, shares prompt examples, and covers what to check before using a generated asset. Availability is rolling out, so the model and interface may differ between accounts.</p>
        <aside className={styles.note} aria-label="About this guide">
          <strong>Documented workflow; generation test blocked.</strong> The workflow below follows the <a href={source}>official announcement</a>. We signed in and submitted one image request in Antigravity 2.39.0 on December 11, but an account location eligibility error stopped the agent before generation. No image, refinement, transparency, or saved output was verified. See the <a href="#availability">actual screenshots and test limits</a>. This is an independent guide, and Pixform does not provide access to Nano Banana 3.
        </aside>
      </header>

      <nav className={styles.contents} aria-label="On this page">
        <strong>On this page</strong>
        <ul>
          <li><a href="#what-it-is">What Nano Banana 3 does in Antigravity</a></li>
          <li><a href="#workflow">The five-step workflow</a></li>
          <li><a href="#prompts">Three prompt examples</a></li>
          <li><a href="#review">Reviewing your results</a></li>
          <li><a href="#availability">Availability and limitations</a></li>
          <li><a href="#faq">Frequently asked questions</a></li>
        </ul>
      </nav>

      <section id="what-it-is">
        <h2>What is Nano Banana 3 in Google Antigravity?</h2>
        <p>Nano Banana 3 is an image model that Google is rolling out through Antigravity’s built-in image-generation subagent. Instead of making image creation a separate step, the workflow lets you request a visual while working on a project.</p>
        <p>Google describes transparent-background assets, reference images, and generated assets placed into a project. Its announcement also highlights improvements to visual quality, speed, text rendering, and consistency across refinement turns. These are Google’s product claims, rather than results from a Pixform benchmark.</p>
        <p>Review generated images before use. Check details, spelling, transparency, and how the asset fits your project.</p>
      </section>

      <section id="workflow">
        <h2>How to use Nano Banana 3 in Antigravity</h2>
        <p>The successful generation workflow below is based on documentation. Our desktop check verified project selection and prompt submission, but stopped at an account eligibility error. The remaining generation and refinement steps are not a completed walkthrough. Controls can change during the rollout.</p>
        <h3>1. Open the project you are working on</h3>
        <p>Open the workspace or project where you want to use the asset. In our desktop check, we selected a separate test project, with “This Computer” as the environment. Check account eligibility before relying on image generation for a deadline: signing in and seeing a model selector did not establish access in our test.</p>
        <h3>2. Describe the visual you need</h3>
        <p>Tell the Antigravity agent what to create and where you plan to use it. Include the subject, style, composition, colors, background, and any text that must appear. Describe the part of the interface the asset needs to fit.</p>
        <p>Instead of asking for “an app icon,” describe the product, visual idea, palette, shape, and whether the background should be transparent.</p>
        <h3>3. Reference an existing workspace image</h3>
        <p>When useful, refer to a screenshot, product image, or brand visual already in the workspace. Include exact HEX colors and named fonts when those details matter. Use reference images you have permission to use.</p>
        <p>Compare the output with your reference. A request for specific colors or typography is a direction to review, rather than a guarantee of an exact match.</p>
        <h3>4. Refine and review the result</h3>
        <p>Ask for a focused revision when the composition, colors, or details need work. For example, change the subject’s position while asking to retain the remaining layout. Keep the earlier version so you can compare the revision.</p>
        <p>Proofread any lettering and inspect important shapes. If you requested transparency, check the file against both a light and a dark background.</p>
        <h3>5. Confirm the asset is in your project</h3>
        <p>Google says Antigravity can place generated assets into the project. Check the actual file and its location. Verify the format, dimensions, transparency, and appearance in the layout where you intend to use it before shipping a build.</p>
      </section>

      <section id="prompts">
        <h2>Nano Banana 3 prompt examples for Antigravity</h2>
        <p>These are suggested starting points, not tested commands or guaranteed results. Replace the bracketed fields with your project details, then inspect the output.</p>
        {prompts.map(([name, prompt]) => <div key={name} className={styles.prompt}>
          <h3>{name}</h3>
          <blockquote><p>{prompt}</p></blockquote>
        </div>)}
      </section>

      <section id="review">
        <h2>Tips for better results</h2>
        <ul>
          <li>Describe the asset’s purpose and where it will appear.</li>
          <li>Provide a reference when visual consistency matters.</li>
          <li>Specify HEX values and font names instead of vague color descriptions.</li>
          <li>Request transparency when needed, then verify the actual background.</li>
          <li>Keep text inside images short and proofread it.</li>
          <li>Make focused revisions so you can assess what changed.</li>
          <li>Treat generated work as a draft that needs review before shipping.</li>
        </ul>
      </section>

      <section id="availability">
        <h2>Availability and limitations</h2>
        <p>The <a href={source}>December 8 announcement</a> describes a rollout to personal Google Accounts with no extra setup required. A rollout does not establish that every account has the same feature or interface immediately. Check your workspace and Google’s current information.</p>
        <h3>Our December 11 account check</h3>
        <p>We used the Antigravity desktop app on macOS, updated from version 2.0.1 to 2.39.0, and selected a separate “Pixform guide test” project. We prepared an original geometric reference icon and submitted one request for a transparent PNG through the built-in image-generation subagent. The conversation model selector showed Gemini 4 Hydrogen High; that is not evidence of which image model would have run.</p>
        <figure className={styles.evidence}>
          <a href="/guides/antigravity/01-generation-prompt.png"><Image src="/guides/antigravity/01-generation-prompt.png" alt="Antigravity desktop composer with the Pixform guide test project and one transparent-icon generation request ready to send" width={2800} height={1800} unoptimized /></a>
          <figcaption>Actual test setup and prompt before submission. Open the screenshot to read it at full size. The reference was prepared in the workspace; the agent did not reach a successful reference-image or generation step.</figcaption>
        </figure>
        <p>The agent returned a Gemini Code Assist for individuals eligibility error saying it was “not currently available in your location.” It terminated before producing an image. We stopped without retrying, changing the network location, upgrading a plan, or substituting another provider.</p>
        <figure className={styles.evidence}>
          <a href="/guides/antigravity/02-region-eligibility-error.png"><Image src="/guides/antigravity/02-region-eligibility-error.png" alt="Antigravity displays an agent termination error because Gemini Code Assist for individuals is unavailable in the current account location" width={2800} height={1800} unoptimized /></a>
          <figcaption>Actual response to the submitted request. This is a failed access check, not a generated image or a Nano Banana 3 quality result.</figcaption>
        </figure>
        <p>We therefore cannot confirm reference ingestion, the image model used, PNG transparency, a refinement turn, or an asset saved to the project. The three prompt examples remain unverified suggestions. If you see the same error, check Google’s current eligibility information or contact support before spending time adjusting the image prompt. One account failure does not establish availability for every account or region.</p>
        <p>This guide does not promise unlimited generation, a particular output size or file format in every workflow, or identical results across accounts. Confirm those details before planning a production process. It also makes no claim about commercial rights to a particular output: check the terms and the rights to your references.</p>
      </section>

      <section id="pixform">
        <h2>Nano Banana 3 in Antigravity vs. Pixform</h2>
        <p>Google describes an image-generation workflow for creating project assets in Antigravity. <Link href="/">Pixform</Link> is a separate site for editing and transforming photos. This guide does not connect Pixform to Google’s model or supply an Antigravity tool.</p>
        <p>To explore a separate photo transformation workflow, visit <Link href="/">Pixform</Link>. See the relevant tool page for its supported features and <Link href="/pricing">pricing</Link> for current credit costs.</p>
      </section>

      <section id="faq" className={styles.faq}>
        <h2>Frequently asked questions</h2>
        {faqs.map(([question, answer]) => <details key={question}>
          <summary>{question}</summary>
          <p>{answer}</p>
        </details>)}
      </section>

      <section id="official-source" className={styles.source}>
        <h2>Official source</h2>
        <p><a href={source}>Nano Banana 3 in Google Antigravity — Google Antigravity Blog</a><br />Published December 8, 2026 · Checked December 11, 2026.</p>
      </section>
    </article>
  </main>;
}
