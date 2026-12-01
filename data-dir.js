'use strict';
/*
 * Where the site keeps what it must not lose on a redeploy: the database, the panel settings and the enquiry backup.
 *
 *   GPC_DATA_DIR        folder for all of it
 *   GPC_SETTINGS_FILE   settings file (its folder is used when GPC_DATA_DIR is not set)
 *   GPC_DB_FILE         database file
 *
 * Without these: on the Linux host a folder in the home directory (gpc-data), which a redeploy does not touch;
 * on a developer machine the git-ignored data/ folder of the project.
 * Must be loaded before Next.js, because it also tells Prisma where the database is.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const APP = __dirname;
const LOCAL = path.join(APP, 'data');

function writable(dir) {
  try { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); fs.accessSync(dir, fs.constants.W_OK); return true; } catch (e) { return false; }
}

function pickDir() {
  if (process.env.GPC_DATA_DIR) return path.resolve(process.env.GPC_DATA_DIR);
  if (process.env.GPC_SETTINGS_FILE) return path.dirname(path.resolve(process.env.GPC_SETTINGS_FILE));
  const home = os.homedir();
  if (process.platform === 'linux' && home && home !== '/') {
    const dir = path.join(home, 'gpc-data');
    if (writable(dir)) return dir;
  }
  return LOCAL;
}

const DIR = pickDir();
const SETTINGS_FILE = process.env.GPC_SETTINGS_FILE || path.join(DIR, 'site-settings.json');
const DB_FILE = path.resolve(process.env.GPC_DB_FILE || path.join(DIR, 'gpc.db'));

const hasContent = (f) => { try { return fs.statSync(f).size > 0; } catch (e) { return false; } };

/* copies the first existing source to a target that does not exist yet; never overwrites */
function adopt(target, sources) {
  if (hasContent(target)) return true;
  for (const src of sources) {
    if (path.resolve(src) === path.resolve(target) || !hasContent(src)) continue;
    try {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      try { if (fs.statSync(target).size === 0) fs.unlinkSync(target); } catch (e) { /* not there */ }
      fs.copyFileSync(src, target, fs.constants.COPYFILE_EXCL);
      try { fs.chmodSync(target, 0o600); } catch (e) { /* not supported */ }
      console.log(`[data] created ${target} from ${src}`);
      return true;
    } catch (e) {
      if (e.code === 'EEXIST') return true;
      console.error(`[data] could not create ${target}: ${e.message}`);
    }
  }
  return false;
}

// settings saved by an earlier version inside the app folder move with us
adopt(SETTINGS_FILE, [path.join(LOCAL, 'site-settings.json')]);

// the database starts as a copy of the one shipped with the project (tables and default prices)
const ready = adopt(DB_FILE, [path.join(APP, '..', '..', 'prisma', 'dev.db'), path.join(APP, 'prisma', 'dev.db')]);
if (!ready) console.error('[data] no database file: enquiries will go to the backup file');
process.env.GPC_DATABASE_URL = 'file:' + DB_FILE.replace(/\\/g, '/');

console.log(`[data] database: ${DB_FILE}`);

module.exports = { DIR, SETTINGS_FILE, DB_FILE };
