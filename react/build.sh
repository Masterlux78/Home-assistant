set -e
npx @tailwindcss/cli -i src/styles.css -o dist/tw.css --minify 2>&1 | tail -1
npx esbuild src/main.tsx --bundle --minify --format=iife --target=es2020 --jsx=automatic --loader:.css=text \
  --alias:@=./src --define:process.env.NODE_ENV='"production"' --legal-comments=none \
  --banner:js='/* hjem-react: React-kort til Home Assistant. EvilCharts (MIT, (c) 2026 Gurbinder), Liquid Glass UI (MIT, (c) 2026 Bilal Abdullah Gürşen), BoardUI (MIT, (c) 2026 Mertcan Dundar Esmergul), Bencho (MIT, (c) 2026 Lorenzo Cabra) */' --outfile=../dist/hjem-react.js
ls -la ../dist/hjem-react.js; gzip -c ../dist/hjem-react.js | wc -c
