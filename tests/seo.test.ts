import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalRedirectLocation, faceSwapRedirect } from "../lib/canonical-url.ts";

test("production HTTP and www URLs permanently converge on HTTPS apex", () => {
  assert.equal(canonicalRedirectLocation("http://pixform.ai/terms"), "https://pixform.ai/terms");
  assert.equal(canonicalRedirectLocation("http://www.pixform.ai/about"), "https://pixform.ai/about");
  assert.equal(canonicalRedirectLocation("https://www.pixform.ai/privacy"), "https://pixform.ai/privacy");
  assert.equal(canonicalRedirectLocation("https://pixform.ai/face-swap"), null);
});

test("style query URLs converge on a clean homepage with a client-only style hash", () => {
  assert.equal(canonicalRedirectLocation("https://pixform.ai/?style=anime"), "https://pixform.ai/#studio-anime");
  assert.equal(canonicalRedirectLocation("http://pixform.ai/?style=oil-painting"), "https://pixform.ai/#studio-oil-painting");
  assert.equal(canonicalRedirectLocation("https://pixform.ai/?style=unknown"), "https://pixform.ai/");
  assert.equal(canonicalRedirectLocation("http://localhost:3000/?style=anime"), null);
});


test("old face-swap pages redirect directly with 301, preserving queries and image routes", () => {
  for (const origin of ["https://pixform.ai", "http://pixform.ai", "http://www.pixform.ai", "https://www.pixform.ai"]) {
    for (const path of ["/face-swap", "/face-swap/"]) {
      const response = faceSwapRedirect(`${origin}${path}?utm_source=test`);
      assert.equal(response?.status, 301);
      assert.equal(response?.headers.get("location"), "https://pixform.ai/multiple-face-swap?utm_source=test");
    }
  }
  assert.equal(faceSwapRedirect("https://pixform.ai/face-swap/opengraph-image"), null);
  assert.equal(faceSwapRedirect("https://pixform.ai/api/face-swap"), null);
  assert.equal(faceSwapRedirect("https://pixform.ai/multiple-face-swap"), null);
});
