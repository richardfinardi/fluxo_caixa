import { readFileSync, writeFileSync } from "node:fs";
// The existing frontend already uses this URL. Do not print it in build logs.
const html=readFileSync(new URL("../../index.html",import.meta.url),"utf8");
const match=html.match(/const\s+GOOGLE_API_URL\s*=\s*["'](https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec)["']/);
if(!match) throw new Error("Endpoint Apps Script não localizado no frontend.");
writeFileSync(new URL("../src/backend.generated.js",import.meta.url),"export const backendUrl = "+JSON.stringify(match[1])+";\n");
