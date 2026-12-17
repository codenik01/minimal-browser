// Loads the Rust addon if it has been built, otherwise a pure-JS twin with identical behaviour.
let impl, kind;
try { impl = require('./minimal_native.node'); kind = 'rust'; }
catch { impl = require('./fallback'); kind = 'js'; }
module.exports = { ...impl, kind };
