// Writes vercel.json for the split deploy (task A10): Vercel serves the client;
// /api/*, the share page and its image are rewritten to the Render API so the
// session cookie is first-party and share links get server-rendered OG tags.
//   node scripts/vercel-config.mjs https://<render-service>.onrender.com
//   node scripts/vercel-config.mjs --check     fails while the placeholder remains (runs on Vercel builds)
import fs from "node:fs";
import path from "node:path";

const file = path.resolve(import.meta.dirname, "../vercel.json");
export const PLACEHOLDER = "https://RENDER_API_ORIGIN";
const BOT_UA =
  "(?i).*(bot|crawler|spider|facebookexternalhit|facebookcatalog|twitterbot|discordbot|slackbot|whatsapp|telegrambot|linkedinbot|embedly|pinterest|redditbot|skypeuripreview|vkshare|quora link preview|applebot|google-inspectiontool|iframely).*";

// Every route in client/src/App.tsx (server/vercel-routes.test.ts checks this).
export const SPA_ROUTES = [
  "/",
  "/signin",
  "/auth/verify",
  "/sanctum",
  "/create",
  "/library",
  "/codex",
  "/battle",
  "/spell/:id",
  "/s/:id",
  "/reviews",
  "/feedback",
  "/privacy",
  "/terms",
  "/admin/metrics",
  "/admin/moderation",
  "/admin/feedback",
];

// Requests Vercel passes to Render carry ORIGIN_SECRET (a Vercel environment variable), so the API can
// tell them from callers who go straight to Render with a forged address (server/_core/client-ip.ts).
// "set" replaces whatever a visitor sent. `continue` hands the request on to the rewrites below.
const originSecret = (src) => ({
  src,
  transforms: [{ type: "request.headers", op: "set", target: { key: "x-origin-secret" }, args: "$ORIGIN_SECRET", env: ["ORIGIN_SECRET"] }],
  continue: true,
});

export function buildConfig(origin) {
  return {
    buildCommand: "pnpm build:client",
    outputDirectory: "dist/public",
    headers: [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value:
              "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: https://res.cloudinary.com; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        ],
      },
    ],
    routes: ["/api/(.*)", "/health", "/spell/(.*)"].map(originSecret),
    // Order matters: API and share routes before the SPA catch-all.
    rewrites: [
      { source: "/api/:path*", destination: `${origin}/api/:path*` },
      { source: "/health", destination: `${origin}/health` },
      { source: "/spell/:id/image", destination: `${origin}/spell/:id/image` },
      // Only link-preview bots get Render's OG page; people get this deploy's SPA,
      // so share pages never depend on Render's asset hashes matching Vercel's.
      // Keep in sync with PREVIEW_BOT_UA in server/_core/app.ts.
      { source: "/spell/:id", has: [{ type: "header", key: "user-agent", value: BOT_UA }], destination: `${origin}/spell/:id` },
      // Only real pages get the SPA, so any other address is a true 404 (public/404.html).
      ...SPA_ROUTES.map((source) => ({ source, destination: "/index.html" })),
    ],
  };
}

const arg = process.argv[2];
if (arg === "--check") {
  const config = fs.readFileSync(file, "utf8");
  if (process.env.VERCEL && config.includes(PLACEHOLDER)) {
    console.error("vercel.json still points at RENDER_API_ORIGIN. Run: node scripts/vercel-config.mjs https://<render-service>.onrender.com");
    process.exit(1);
  }
} else if (arg) {
  const origin = arg.replace(/\/+$/, "");
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(origin)) throw new Error(`Not an https origin: ${arg}`);
  fs.writeFileSync(file, JSON.stringify(buildConfig(origin), null, 2) + "\n");
  console.log(`vercel.json now rewrites to ${origin}`);
} else {
  fs.writeFileSync(file, JSON.stringify(buildConfig(PLACEHOLDER), null, 2) + "\n");
  console.log("vercel.json written with the placeholder origin");
}
