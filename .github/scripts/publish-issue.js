// What the author sends as an issue becomes one post. The publishing workflow and the local demo both run this.
const fs = require('fs');
const { FormError, contentPath, createContent, isWithdrawal, saveContent, withdrawContent } = require('./content-creator');
const { localizeImages } = require('./content-images');
const { loadFolio } = require('./folio');

async function publishIssue(issue, /** @type {Record<string, any>} */ { root = 'content', staticRoot = 'static', ...images } = {}) {
  if (isWithdrawal(issue.body)) {
    return { filename: withdrawContent(issue.body, issue.number, fs, root), contentPath: '', verb: 'withdraw' };
  }
  // The day where the author lives: just after midnight, GitHub may still be in the day before.
  const timeZone = loadFolio(process.env.FOLIO_ROOT).timezone || 'UTC';
  const created = createContent(issue.body, { defaultDate: new Date(issue.created_at).toLocaleDateString('sv-SE', { timeZone }), issueNumber: issue.number });
  const saved = await localizeImages(saveContent(created, fs, root), { staticRoot, ...images });
  return { filename: saved.filename, contentPath: contentPath(saved.filename), verb: saved.updated ? 'update' : 'add new' };
}

module.exports = { publishIssue, FormError };
