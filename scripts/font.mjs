// Embeds the Archivo font in a stylesheet, so it loads even when index.html
// is opened straight from disk (browsers block separate font files there).
import { readFileSync, writeFileSync } from 'node:fs';

const font = readFileSync('node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2');
writeFileSync('assets/font.css', `/* Archivo, SIL Open Font License. See assets/OFL.txt */
@font-face {
  font-family: 'Archivo';
  src: url(data:font/woff2;base64,${font.toString('base64')}) format('woff2');
  font-weight: 100 900;
  font-stretch: 62% 125%;
  font-display: swap;
}
`);