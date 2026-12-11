const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

// CLI-only loader for this project's local .ts modules. Does not load any .env file.
module.exports = function loadLocalTypescript() {
  const root = path.resolve(__dirname, '..');
  Module._extensions['.ts'] = function compileLocal(module, filename) {
    if (!filename.startsWith(root + path.sep)) throw new Error('Only project TypeScript modules are allowed');
    const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true }
    });
    module._compile(output.outputText, filename);
  };
};
