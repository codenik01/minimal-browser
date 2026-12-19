// Runs in every page and frame of a tab (sandboxed). Reduces what scripts can learn to tell you apart:
// fixed core count / memory, one language, rounded screen size, a generic GPU name, and per-site "farbled" canvas pixels.
// This is a reduction, not anonymity: fonts, timing, audio, workers and server-side signals are untouched.
const { contextBridge } = require('electron');
const arg = k => ((process.argv.find(a => a.startsWith('--mb-' + k + '=')) || '').split('=')[1] || '');
if (arg('fp') === '1') {
  contextBridge.executeInMainWorld({
    args: [parseInt(arg('seed'), 10) || 1],
    func: seed => {
      try {
        const H = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
        let host = ''; try { host = location.hostname; } catch {}
        const s0 = (seed ^ H(host)) >>> 0;
        const def = (o, k, v) => { try { Object.defineProperty(o, k, { get: () => v, configurable: true, enumerable: true }); } catch {} };
        def(Navigator.prototype, 'hardwareConcurrency', 4);
        if ('deviceMemory' in Navigator.prototype) def(Navigator.prototype, 'deviceMemory', 8);
        const lang = (navigator.languages && navigator.languages[0]) || 'en-US';
        def(Navigator.prototype, 'languages', Object.freeze([lang])); def(Navigator.prototype, 'language', lang);
        for (const k of ['width', 'height', 'availWidth', 'availHeight']) def(Screen.prototype, k, Math.round(screen[k] / 100) * 100);
        const rnd = n => { let x = (s0 + Math.imul(n + 1, 0x9E3779B1)) >>> 0; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; return x >>> 0; };
        const farble = d => { for (let i = 0; i < d.length; i += 4) { const r = rnd(i >> 2); if ((r & 31) === 0) d[i + ((r >>> 5) % 3)] ^= 1; } }; // flips 1 low bit in ~3% of pixels
        const gid = CanvasRenderingContext2D.prototype.getImageData;
        CanvasRenderingContext2D.prototype.getImageData = function (...a) { const img = gid.apply(this, a); try { farble(img.data); } catch {} return img; };
        for (const name of ['toDataURL', 'toBlob']) {
          const o = HTMLCanvasElement.prototype[name];
          HTMLCanvasElement.prototype[name] = function (...a) {
            try {
              const n = this.width * this.height;
              if (n > 0 && n < 16e6) { const c = document.createElement('canvas'); c.width = this.width; c.height = this.height; const x = c.getContext('2d'); x.drawImage(this, 0, 0); const id = gid.call(x, 0, 0, c.width, c.height); farble(id.data); x.putImageData(id, 0, 0); return o.apply(c, a); }
            } catch {}
            return o.apply(this, a);
          };
        }
        for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
          if (!C) continue; const gp = C.prototype.getParameter;
          C.prototype.getParameter = function (p) { if (p === 0x9245) return 'Google Inc.'; if (p === 0x9246) return 'ANGLE (Generic Renderer)'; return gp.call(this, p); };
        }
      } catch {}
    },
  });
}
