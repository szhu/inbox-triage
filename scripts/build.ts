#!/usr/bin/env bun
import { readdir } from "node:fs/promises";
import { PAGE_HTML } from "../src/client/page";

const root = new URL("..", import.meta.url).pathname;

async function buildFile(
  entry: string,
  outfile: string,
  bundle: boolean,
  minify = false,
) {
  const args = [
    "bun",
    "build",
    entry,
    "--outfile",
    outfile,
    "--target",
    "browser",
  ];
  if (!bundle) args.push("--no-bundle");
  if (minify) args.push("--minify");
  const proc = Bun.spawn(args, {
    cwd: root,
    stdout: "inherit",
    stderr: "inherit",
    env: { ...process.env, NODE_ENV: "production" },
  });
  if ((await proc.exited) !== 0) throw new Error(`Failed to build ${entry}`);
}

const serverFiles = (await readdir(`${root}src/server`)).filter((f) =>
  f.endsWith(".ts"),
);
for (const file of serverFiles) {
  await buildFile(
    `src/server/${file}`,
    `dist/${file.replace(/\.ts$/, ".js")}`,
    false,
  );
}

await buildFile("src/client/apps-script.tsx", ".build/client.js", true, true);
const clientJs = await Bun.file(`${root}.build/client.js`).text();
const mainJs = await Bun.file(`${root}dist/main.js`).text();
const html = PAGE_HTML.replace("__HEAD__", '<base target="_top">').replace(
  "__SCRIPT__",
  () =>
    "<script>__BOOTSTRAP__\n" +
    clientJs.replace(/<\/script/gi, "<\\/script") +
    "</script>",
);
await Bun.write(
  `${root}dist/main.js`,
  mainJs.replace("__PAGE_HTML__", () => JSON.stringify(html)),
);

await Bun.write(
  `${root}dist/appsscript.json`,
  Bun.file(`${root}appsscript.json`),
);
