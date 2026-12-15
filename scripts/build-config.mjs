// Netlify build step: writes public/config.js from environment variables.
// No env vars set -> leaves the empty (demo mode) config untouched.
import { writeFileSync } from "node:fs";
const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_ANON_KEY;
if (!url || !key) { console.log("SUPABASE_URL / SUPABASE_ANON_KEY not set: building in demo mode."); process.exit(0); }
writeFileSync("public/js/config.js",
  `window.UNITIME_CONFIG = ${JSON.stringify({ url, key })};\n`);
console.log("Wrote public/js/config.js from environment variables.");
