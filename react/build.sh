set -e
npx @tailwindcss/cli -i src/styles.css -o dist/tw.css --minify 2>&1 | tail -1
node build.mjs
ls -la ../dist/hjem-react.js; gzip -c ../dist/hjem-react.js | wc -c
