const { join, resolve } = require('node:path');
const { readdirSync, mkdirSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const windows = process.env.SystemRoot;
const framework = join(windows, 'Microsoft.NET', 'Framework64', 'v4.0.30319');
const gac = join(windows, 'Microsoft.NET', 'assembly', 'GAC_MSIL');
const assemblies = [
  'System.Runtime.WindowsRuntime',
  'System.Runtime',
  'System.Threading.Tasks',
  'System.IO',
];
const references = assemblies.map((name) => {
  const base = join(gac, name);
  return join(
    base,
    readdirSync(base).find((version) => version.startsWith('v4.0_')),
    name + '.dll',
  );
});
for (const name of ['Foundation', 'Data', 'Storage', 'Graphics'])
  references.push(
    join(windows, 'System32', 'WinMetadata', 'Windows.' + name + '.winmd'),
  );
const output = resolve('out', 'printing');
mkdirSync(output, { recursive: true });
execFileSync(
  join(framework, 'csc.exe'),
  [
    '/nologo',
    '/platform:x64',
    '/optimize+',
    '/out:' + join(output, 'PdfPages.exe'),
    ...references.map((file) => '/reference:' + file),
    resolve('resources', 'printing', 'PdfPages.cs'),
  ],
  { stdio: 'inherit' },
);
