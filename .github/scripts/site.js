// What kind of site this is. One made with `folio.mjs new` has the pages of zola-folio; an adopted one has its own, and only
// the panel and the publisher come from here.
const fs = require('fs');
const path = require('path');

const configFile = root => ['zola.toml', 'config.toml'].map(name => path.join(root, name)).find(file => fs.existsSync(file));
const readConfig = root => fs.readFileSync(configFile(root), 'utf8');

function isAdopted(root) {
  const lock = path.join(root, 'folio.lock.json');
  return fs.existsSync(lock) && JSON.parse(fs.readFileSync(lock, 'utf8')).adopted === true;
}

module.exports = { configFile, isAdopted, readConfig };
