import { defineConfig, envField } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import sitemap from "@astrojs/sitemap";
import remarkToc from "remark-toc";
import remarkCollapse from "remark-collapse";
import mdx from "@astrojs/mdx";

import {
  transformerNotationDiff,
  transformerNotationHighlight,
  transformerNotationWordHighlight,
} from "@shikijs/transformers";
import { transformerFileName } from "./src/utils/transformers/fileName";

// https://astro.build/config
export default defineConfig({
  site: "https://jasperjapp.com",
  // The globe used to live at /photographyglobe/, then /photoscope/ (as
  // PHOTO//SCOPE). It is Photo Earth now; keep old links working.
  redirects: {
    "/photographyglobe": "/photo-earth",
    "/photoscope": "/photo-earth",
  },
  // Fetch pages ahead of the click. Every internal link is fetched as it
  // scrolls into view (skipped on Save-Data and 2G), so by the time
  // someone clicks, the next page is already here and the client router
  // swaps it in at once.
  prefetch: {
    prefetchAll: true,
    defaultStrategy: "viewport",
  },
  integrations: [
    sitemap({
      // Keep the hidden/unlaunched pages out of the sitemap. Remove their paths
      // here (and the `noindex` in HiddenLayout) when you're ready to launch.
      filter: page => {
        // Keep the hidden/unlaunched pages out of the sitemap.
        const hidden = ["/writings", "/photography", "/photo-earth"];
        const { pathname } = new URL(page);
        return !hidden.some(h => pathname.startsWith(h));
      },
    }),
    mdx(),
  ],
  markdown: {
    remarkPlugins: [remarkToc, [remarkCollapse, { test: "Table of contents" }]],
    shikiConfig: {
      // For more themes, visit https://shiki.style/themes
      themes: { light: "min-light", dark: "night-owl" },
      defaultColor: false,
      wrap: false,
      transformers: [
        transformerFileName({ style: "v2", hideDot: false }),
        transformerNotationHighlight(),
        transformerNotationWordHighlight(),
        transformerNotationDiff({ matchAlgorithm: "v3" }),
      ],
    },
  },
  vite: {
    // eslint-disable-next-line
    // @ts-ignore
    // This will be fixed in Astro 6 with Vite 7 support
    // See: https://github.com/withastro/astro/issues/14030
    plugins: [tailwindcss()],
    optimizeDeps: {
      exclude: ["@resvg/resvg-js"],
    },
  },
  image: {
    responsiveStyles: true,
    layout: "constrained",
  },
  env: {
    schema: {
      PUBLIC_GOOGLE_SITE_VERIFICATION: envField.string({
        access: "public",
        context: "client",
        optional: true,
      }),
    },
  },
  experimental: {
    preserveScriptOrder: true,
  },
});
