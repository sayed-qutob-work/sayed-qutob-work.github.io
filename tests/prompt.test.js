// node --test tests/   (checks the prompt's command parser and Tab completion)
const test = require('node:test');
const assert = require('node:assert/strict');
const { run, complete, rank } = require('../main.js');

const ctx = { theme: 'inkypinky', projects: {
  'kokoro-read-aloud': '#kokoro', 'mirofish-benchmark': '#mirofish', 'chess-overlay': '#chess-overlay' } };

test('navigation', () => {
  assert.deepEqual(run('cat about.md', ctx), { go: 'about' });
  assert.deepEqual(run('cat ~/projects/kokoro-read-aloud.md', ctx), { go: 'kokoro' });
  assert.deepEqual(run('open chess-overlay/', ctx), { go: 'chess-overlay' });
  assert.deepEqual(run('cat history/skills.txt', ctx), { go: 'skills' });
  assert.deepEqual(run('cd', ctx), { go: 'ws1' });
  assert.deepEqual(run('cd 3', ctx), { go: 'ws3' });
  assert.deepEqual(run('cd projects/', ctx), { go: 'ws2' });
  assert.deepEqual(run('contact', ctx), { go: 'contact' });
});

test('errors say what to try', () => {
  assert.match(run('cd 5', ctx).out, /Try 1 to 4/);
  assert.match(run('cat nope', ctx).out, /No such file/);
  assert.match(run('rm -rf /', ctx).out, /command not found: rm\. Try help/);
  assert.match(run('open', ctx).out, /Try ls projects/);
  assert.deepEqual(run('   ', ctx), {});
});

test('theme, cv and ls', () => {
  assert.equal(run('theme event-horizon', ctx).theme, 'event-horizon');
  assert.equal(run('theme neon', ctx).theme, undefined);
  assert.match(run('theme', ctx).out, /now: inkypinky/);
  assert.equal(run('cv', ctx).download, true);
  assert.equal(run('ls projects', ctx).out, 'kokoro-read-aloud  mirofish-benchmark  chess-overlay');
  assert.equal(run('ls ~/history/', ctx).out, 'skills.txt  certs.txt  now.md');
});

test('tab completion', () => {
  assert.deepEqual(complete('wh', ctx), { line: 'whoami ' });
  assert.deepEqual(complete('cat ko', ctx), { line: 'cat kokoro-read-aloud ' });
  assert.deepEqual(complete('cd pro', ctx), { line: 'cd projects ' });
  assert.deepEqual(complete('c', ctx).choices, ['cat', 'cd', 'contact', 'cv', 'clear', 'chess']);
});

test('easter eggs and new commands', () => {
  assert.deepEqual(run('sudo hire sayed', ctx).go, 'contact');
  assert.match(run('sudo rm -rf /', ctx).out, /not in the sudoers file/);
  assert.match(run('chess', ctx).out, /chess-overlay/);
  assert.deepEqual(run('find', ctx), { find: true });
  assert.deepEqual(run('cd 0', ctx), { go: 'overview' });
  assert.equal(run('theme light', ctx).theme, 'light');
});

test('launcher ranking', () => {
  const items = [{ label: 'home' }, { label: 'kokoro-read-aloud', extra: 'Kokoro Read-Aloud text to speech' },
    { label: 'phone-scroll' }, { label: 'theme: light' }, { label: 'mindquest' }];
  const labels = q => rank(items, q).map(i => i.label);
  assert.deepEqual(labels(''), items.map(i => i.label));        // empty query lists everything in order
  assert.deepEqual(labels('ko'), ['kokoro-read-aloud']);        // prefix
  assert.deepEqual(labels('scroll'), ['phone-scroll']);         // word start
  assert.deepEqual(labels('speech'), ['kokoro-read-aloud']);    // found through the extra words
  assert.deepEqual(labels('light'), ['theme: light']);
  assert.deepEqual(labels('mq'), ['mindquest']);                // letters in order
  assert.deepEqual(labels('zzz'), []);
});
