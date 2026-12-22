set -e
npx @tailwindcss/cli -i src/styles.css -o dist/tw.css --minify 2>&1 | tail -1
npx esbuild src/main.tsx --bundle --minify --format=iife --target=es2020 --jsx=automatic --loader:.css=text \
  --alias:@=./src --define:process.env.NODE_ENV='"production"' --legal-comments=none \
  --banner:js='/* hjem-react: strømkort bygget med React 19, Recharts og EvilCharts (MIT, (c) 2026 Gurbinder) */' --outfile=../dist/hjem-react.js
ls -la ../dist/hjem-react.js; gzip -c ../dist/hjem-react.js | wc -c
