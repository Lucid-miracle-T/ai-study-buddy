/* jsdom tests need local <script src="..."> modules inlined.
 * jsdom does not fetch external scripts unless resources:'usable'; the site is a
 * static single page, so tests read index.html and inline the local modules. */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

function inlineLocalScripts(html) {
  return String(html).replace(/<script src="([^"]+)"><\/script>/g, function (match, src) {
    if (/^(?:https?:)?\/\//.test(src)) return match;
    const file = path.join(ROOT, src);
    if (!fs.existsSync(file)) return match;
    const code = fs.readFileSync(file, 'utf8').replace(/<\/script>/gi, '<\\/script>');
    return '<script>\n' + code + '\n</script>';
  });
}

module.exports = {
  inlineLocalScripts,
  readSite: () => inlineLocalScripts(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'))
};
