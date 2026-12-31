const path = require('path');
const { readConfig } = require('./site');
const { deriveKey, sealPage } = require('./lock-page');
const { changePassword, deploy, link, problems, randomPassword } = require('./author-access');

// Whatever the names of this site are.
const config = readConfig(path.join(__dirname, '../..'));
const [SITE, DRAFTS] = ['repository', 'drafts_repository'].map(name => new RegExp(`^${name} = "([^#"]+)`, 'm').exec(config)[1]);

const DOOR = '<form data-sealed=SEALED_PAGE></form>';
const page = password => sealPage('<div data-site-key=llave></div>', DOOR, deriveKey(password));

// GitHub's command line: a deploy that starts, takes a while and ends.
function fakeTools({ conclusion = 'success', web }) {
  const calls = [];
  let looks = null;
  const said = [];
  return {
    calls,
    said,
    say: words => said.push(words),
    wait: async () => {},
    read: async () => web(),
    gh(args, input) {
      calls.push({ args, input });
      if (args[0] === 'workflow') looks = 0;
      if (args[0] !== 'run') return '';
      if (looks === null) return '[{"databaseId":1,"status":"completed","conclusion":"failure"}]';
      looks += 1;
      return JSON.stringify([looks < 2 ? { databaseId: 1, status: 'completed', conclusion: 'failure' } : { databaseId: 2, status: looks < 4 ? 'in_progress' : 'completed', conclusion, url: 'https://github.com/runs/2' }]);
    },
  };
}

describe('the password', () => {
  it('is six words that nobody chose', () => {
    const [one, other] = [randomPassword(), randomPassword()];
    expect(one).toMatch(/^[a-z]{4,8}(-[a-z]{4,8}){5}$/);
    expect(one).not.toBe(other);
  });

  it('is stored, published and tried on the web, and is never shown', async () => {
    const password = 'zaguán con olor a cal';
    const tools = fakeTools({ web: () => page(password) });
    await changePassword(password, tools);
    expect(tools.calls[0]).toEqual({ args: expect.arrayContaining(['secret', 'set', 'AUTHOR_PASSWORD']), input: password });
    expect(tools.calls.some(({ args }) => args.join(' ').includes('workflow run deploy.yml'))).toBe(true);
    expect(JSON.stringify([tools.calls.map(({ args }) => args), tools.said])).not.toContain(password);
  });

  it('is not called done when the page on the web does not open with it', async () => {
    await expect(changePassword('zaguán con olor a cal', fakeTools({ web: () => page('la contraseña de antes') }))).rejects.toThrow('does not open');
  });
});

it('says which deploy failed', async () => {
  await expect(deploy(fakeTools({ conclusion: 'failure' }))).rejects.toThrow('https://github.com/runs/2');
});

describe('a token', () => {
  // `may`: the addresses where it can write. An empty write answers 422 there, and 403 anywhere else.
  const github = ({ sees = [], may = [], status = 200 }) => async (url, { method }) => ({
    status: method === 'GET' ? status : may.some(place => url.includes(place)) ? 422 : 403,
    headers: new Headers({ 'github-authentication-token-expiration': '2027-12-31 23:00:00 UTC' }),
    json: async () => sees.map(name => ({ full_name: name })),
  });
  const annex = DRAFTS;
  const site = SITE;

  it('is accepted when it can do its job and nothing else', async () => {
    expect(await problems('drafts', 'x', github({ sees: [annex], may: [`${annex}/contents`] }))).toEqual([]);
    expect(await problems('issues', 'x', github({ may: [`${site}/issues`] }))).toEqual([]);
  });

  it.each([
    ['drafts', { sees: [annex, 'propietario/otro'], may: [`${annex}/contents`] }, 'propietario/otro'],
    ['drafts', { sees: [annex] }, 'cannot write'],
    ['drafts', { sees: [annex], may: [`${annex}/contents`, `${site}/issues`] }, 'more than it should'],
    ['issues', { may: [`${site}/issues`, `${site}/contents`] }, 'more than it should'],
    ['issues', { sees: [annex], may: [`${site}/issues`] }, annex],
    ['issues', { status: 401 }, 'does not accept'],
  ])('for %s is refused with %j', async (kind, answers, words) => {
    expect((await problems(kind, 'x', github(answers))).join(' ')).toContain(words);
  });

  it('is asked for with a link that fills in what matters', () => {
    const drafts = new URL(link('drafts')).searchParams;
    expect([drafts.get('target_name'), drafts.get('contents'), drafts.get('issues'), drafts.get('expires_in')]).toEqual([DRAFTS.split('/')[0], 'write', null, '365']);
    const issues = new URL(link('issues')).searchParams;
    expect([issues.get('target_name'), issues.get('contents'), issues.get('issues')]).toEqual([SITE.split('/')[0], null, 'write']);
  });
});
