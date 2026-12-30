import { build } from "esbuild";
import { writeFileSync, mkdirSync } from "node:fs";
const result = await build({
  stdin: {
    contents:
      "import {createRoot} from 'react-dom/client';import Home from './app/page';import './app/globals.css';createRoot(document.getElementById('root')).render(<Home/>);",
    resolveDir: process.cwd(),
    loader: "tsx",
  },
  outfile: "app3.js",
  bundle: true,
  minify: true,
  jsx: "automatic",
  define: {
    "process.env.NEXT_PUBLIC_NEURALDATA_PREVIEW": '"true"',
    "process.env.NODE_ENV": '"production"',
  },
  write: false,
});
const content = (ext) =>
  result.outputFiles.find((f) => f.path.endsWith(ext)).text;
mkdirSync("preview", { recursive: true });
writeFileSync(
  "preview/index.html",
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>NeuralData AgentOS 5.0</title><style>' +
    content(".css") +
    '</style><body><div id="root"></div><script>' +
    content(".js").replaceAll("</script", "<\\/script") +
    "</script></body></html>",
);
