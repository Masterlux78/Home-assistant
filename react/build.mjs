// Bygger hjem-react.js. CSS-moduler (Arc UI) bliver til faste klassenavne "arc_<fil>_<klasse>",
// og deres CSS samles i window.__hjemModuleCss, som main.tsx lægger i kortenes stilark.
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";

const modules = {
  name: "css-modules",
  setup(b) {
    b.onLoad({ filter: /\.module\.css$/ }, async (a) => {
      const base = path.basename(a.path, ".module.css").replace(/[^a-z0-9]/gi, "_");
      let css = fs.readFileSync(a.path, "utf8");
      const map = {};
      // kun klasser i selektorer, ikke tal som .5em eller inde i url()
      css = css.replace(/(^|[^\w-])\.(-?[_a-zA-Z][\w-]*)(?=[^{}]*\{|[^{}]*,)/gm, (m, p, n) => { map[n] = `arc_${base}_${n}`; return `${p}.${map[n]}`; });
      const contents = `(window.__hjemModuleCss = window.__hjemModuleCss || []).push(${JSON.stringify(css)});\nexport default ${JSON.stringify(map)};`;
      return { contents, loader: "js" };
    });
  },
};

await esbuild.build({
  entryPoints: ["src/main.tsx"], bundle: true, minify: true, format: "iife", target: "es2020", jsx: "automatic",
  loader: { ".css": "text" }, alias: { "@": "./src" }, define: { "process.env.NODE_ENV": '"production"' }, legalComments: "none",
  banner: { js: fs.readFileSync("banner.txt", "utf8").trim() }, outfile: "../dist/hjem-react.js", plugins: [modules], logLevel: "warning",
});
