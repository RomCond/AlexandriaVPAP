/*
 * The access rules the emulator tests run: firestore.rules with the sharing section from
 * docs/sharing-rules.txt in the place docs/firebase-setup.md says to paste it.
 */
const fs = require('fs');
const path = require('path');

const read = (...file) => fs.readFileSync(path.join(__dirname, '..', ...file), 'utf8');
const END = /\n  }\n}\s*$/;

const rules = read('firestore.rules');
if (!END.test(rules)) throw new Error('firestore.rules no longer ends with the two brackets the sharing section goes above');
module.exports = rules.replace(END, () => `\n\n${read('docs', 'sharing-rules.txt').trimEnd()}\n  }\n}\n`);
