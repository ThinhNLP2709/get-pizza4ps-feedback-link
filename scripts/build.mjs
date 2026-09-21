import { mkdir, copyFile, writeFile } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
const output = new URL('dist/', root);
await mkdir(output, { recursive: true });
for (const file of ['index.html', 'styles.css', 'app.js', 'feedback.js']) {
  await copyFile(new URL(file, root), new URL(file, output));
}
await writeFile(new URL('.nojekyll', output), '');
console.log('Static website ready in dist/');
