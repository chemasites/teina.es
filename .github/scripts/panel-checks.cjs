// The panel with the kinds of this site: each one opens on a phone, asks for all its fields and says what is missing.
const assert = require('node:assert/strict');
const { startDemo } = require('./author-demo.cjs');
const { closeBrowser, openBrowser, overflows, runChecks } = require('./browser-tools.cjs');
const { loadFolio } = require('./folio');

runChecks(async () => {
  const demo = await startDemo({ delay: 50 });
  const browser = await openBrowser();
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
    await context.route(url => url.origin !== demo.origin, route => route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.message));
    for (const [kind, { name, fields }] of Object.entries(loadFolio().kinds)) {
      await page.goto('about:blank');
      await page.goto(`${demo.origin}/admin/#crear-${kind}`);
      await page.locator('.desk-sheet').waitFor();
      for (const { id } of fields) {
        const place = { image: '.desk-cover .desk-pick', content: '.desk-body .ProseMirror' }[id] ?? `.desk-sheet [data-field="${id}"]:visible`;
        assert.ok(await page.locator(place).count(), `${name}: the panel does not ask for ${id}`);
      }
      assert.equal(await overflows(page), false, `${name}: wider than a phone`);
      await page.locator('.desk-publish').click();
      await page.locator('.desk-message', { hasText: 'Para publicar falta' }).waitFor();
    }
    assert.deepEqual(errors, []);
    console.log('Panel checks passed');
  } finally {
    await closeBrowser(browser);
    await demo.close();
  }
});
