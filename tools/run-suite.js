// Full Test Suite from the command line (base data): node tools/run-suite.js [battlesPerStep=10] [maxEnemies=64]
// Prints the break-even table and writes grelth-test-suite.csv next to this file.
const path = require('path'), fs = require('fs');
const js = (f) => require(path.join(__dirname, '..', 'js', f));
const { CONFIG } = js('config.js');
const { Scenarios } = js('scenarios.js');
const battles = +process.argv[2] || 10, maxEnemies = +process.argv[3] || 64;
const T = CONFIG.unitTemplates, I = CONFIG.itemTemplates;
const suite = new Scenarios.Suite(T, { battles, maxEnemies });
const t0 = Date.now();
let job;
while ((job = suite.job())) {
  let wins = 0, time = 0;
  for (let i = 0; i < job.battles; i++) {
    const r = Scenarios.battle(CONFIG, T, I, 'adventurer', job.nAdv, job.enemy, job.n, Scenarios.DEFAULTS.maxTime);
    if (r.win) wins++; time += r.time;
  }
  suite.report(job, wins, time / job.battles);
  process.stderr.write(`\r${(suite.progress() * 100).toFixed(0)}%  ${job.nAdv} Adv vs ${job.n} ${job.enemy}      `);
}
const res = suite.results(), names = {};
for (const [id, t] of Object.entries(T)) names[id] = t.name;
const sizes = [...new Set(res.map((r) => r.nAdv))], enemies = [...new Set(res.map((r) => r.enemy))];
const cell = (r) => (!r.breakEven ? '<1' : r.breakEven.open ? '>=' + r.breakEven.at : String(r.breakEven.at));
console.log(`\n\nEnemies for 50% Adventurer wins (${battles} battles/step, ${((Date.now() - t0) / 1000).toFixed(0)} s)\n`);
console.log(['Enemy'.padEnd(12), ...sizes.map((n) => (n + ' Adv').padStart(8))].join(''));
for (const e of enemies) console.log([(names[e] || e).padEnd(12), ...sizes.map((n) => cell(res.find((r) => r.nAdv === n && r.enemy === e)).padStart(8))].join(''));
const rcell = (r) => { const x = Scenarios.ratio(r, T, 'adventurer'); return !x ? '-' : x.open ? '>=' + x.at : String(x.at); };
console.log(`\nPower ratio at 50% (enemy power / Adventurer power; 1 = cost matches strength)\n`);
console.log(['Enemy'.padEnd(12), ...sizes.map((n) => (n + ' Adv').padStart(8))].join(''));
for (const e of enemies) console.log([(names[e] || e).padEnd(12), ...sizes.map((n) => rcell(res.find((r) => r.nAdv === n && r.enemy === e)).padStart(8))].join(''));
fs.writeFileSync(path.join(__dirname, 'grelth-test-suite.csv'), Scenarios.csv(res, names, T, 'adventurer'));
