// Three isolated browser runs of the editor followed by village checks and sampling.
// Reuse only synthetic authentication cookies within this Node process.
process.argv.push('--audit', '--door-race');
await import('./world-studio-check.mjs?race');
process.argv.pop();
for (const run of [1, 2]) await import('./world-studio-check.mjs?run=' + run);
await import('./ford-village-check.mjs');
await import('./spatial-audit.mjs');
