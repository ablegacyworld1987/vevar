#!/bin/sh
# Publishes dist/ to the gh-pages branch, which GitHub Pages serves.
set -e
cd dist
touch .nojekyll
cp index.html 404.html
rm -rf .git
git init -q -b gh-pages
git add -A
git commit -q -m "Deploy $(date -u +%Y-%m-%dT%H:%M:%SZ)"
git push -q -f "$(git -C .. remote get-url origin)" gh-pages
rm -rf .git
echo "Published to gh-pages"
