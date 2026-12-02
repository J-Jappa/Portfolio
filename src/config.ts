// src/config.ts
export const SITE = {
  // Canonical URLs
  website: "https://jasperjapp.com",

  // Branding
  author: "Jasper Japp",
  title: "Jasper Japp's Portfolio",
  desc: "Jasper Japp's Engineering Portfolio",
  profile: "/avatar.png", // ensure this file exists in /public

  // UI behaviour
  lightAndDarkMode: false, // 2.0 is dark only
  showBackButton: true, // used by BackButton / layouts

  linkedinUrl: "https://www.linkedin.com/in/jasper-japp",

  // Adobe Fonts web project ID for Tachyon (the 2.0 display face), e.g.
  // "abc1def" from https://use.typekit.net/abc1def.css. Empty: Michroma
  // stands in. Check the CSS name Adobe gives the font matches the first
  // entry of --font-display in src/styles/global.css ("tachyon").
  adobeFontsKit: "xzs2eib",

  // Open Graph image
  ogImage: "og.jpg",

  // Locale
  lang: "en",
  dir: "ltr",
  timezone: "Australia/Sydney",
};
