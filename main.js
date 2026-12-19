// wingly · WebGL sky + Lenis smooth scroll with light parallax
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let scrollY = window.scrollY;

  /* ---------- WebGL sky ---------- */
  const canvas = document.querySelector('.sky');
  const gl = canvas && canvas.getContext('webgl', { antialias: false, alpha: false });
  let drawSky = () => {};

  if (gl) {
    const vert = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;
    // gradient stops sit on Fibonacci percentages: 0, 21, 34, 55, 89
    const frag = `
      precision highp float;
      uniform vec2 r; uniform float t; uniform float s;
      const vec3 c0 = vec3(0.071, 0.208, 0.435);  // #12356f
      const vec3 c1 = vec3(0.106, 0.290, 0.561);  // #1b4a8f
      const vec3 c2 = vec3(0.165, 0.416, 0.710);  // #2a6ab5
      const vec3 c3 = vec3(0.373, 0.639, 0.863);  // #5fa3dc
      const vec3 c4 = vec3(0.945, 0.635, 0.612);  // #f1a29c
      vec3 sky(float y){
        vec3 c = mix(c0, c1, smoothstep(0.00, 0.21, y));
        c = mix(c, c2, smoothstep(0.21, 0.34, y));
        c = mix(c, c3, smoothstep(0.34, 0.55, y));
        return mix(c, c4, smoothstep(0.55, 0.89, y));
      }
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){
        vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      float fbm(vec2 p){
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 5; i++){ v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
        return v;
      }
      void main(){
        vec2 uv = gl_FragCoord.xy / r;
        float y = 1.0 - uv.y;                      // 0 at the top
        vec3 col = sky(y);

        // drifting clouds, scrolled a little slower than the page
        vec2 q = vec2(uv.x * r.x / r.y, uv.y) * 2.1;
        q.x += t * 0.013;
        q.y -= s / r.y * 0.6;
        float n = fbm(q + 0.6 * fbm(q * 0.6 + vec2(t * 0.006, 0.0)));
        float sides = smoothstep(0.08, 0.42, abs(uv.x - 0.5));   // keep the centre calm for the headline
        float c = smoothstep(0.52, 0.82, n) * mix(0.28, 1.0, sides);
        vec3 cloud = mix(vec3(1.0), vec3(1.0, 0.94, 0.93), smoothstep(0.5, 1.0, y));
        col = mix(col, cloud, c * 0.8);

        // soft light from the top right
        col += vec3(0.85, 0.92, 1.0) * 0.10 * exp(-length((uv - vec2(0.82, 1.08)) * vec2(1.0, 1.5)) * 2.6);
        gl_FragColor = vec4(col, 1.0);
      }`;

    const sh = (type, src) => {
      const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
      return o;
    };
    try {
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, vert));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, frag));
      gl.linkProgram(prog);
      gl.useProgram(prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'p');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      const uR = gl.getUniformLocation(prog, 'r');
      const uT = gl.getUniformLocation(prog, 't');
      const uS = gl.getUniformLocation(prog, 's');

      const scale = Math.min(window.devicePixelRatio || 1, 1.5) * 0.75; // soft sky, no need for full res
      const resize = () => {
        const w = Math.round(canvas.clientWidth * scale), h = Math.round(canvas.clientHeight * scale);
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
      };
      const start = performance.now();
      drawSky = (now = performance.now()) => {
        resize();
        gl.uniform2f(uR, canvas.width, canvas.height);
        gl.uniform1f(uT, reduce ? 0 : (now - start) / 1000);
        gl.uniform1f(uS, scrollY * scale);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };

      let visible = true;
      new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(canvas);
      if (reduce) {
        drawSky();
        addEventListener('resize', () => drawSky());
      } else {
        const loop = (now) => { if (visible) drawSky(now); requestAnimationFrame(loop); };
        requestAnimationFrame(loop);
      }
    } catch (err) {
      console.warn('Sky shader off, CSS gradient stays:', err);
      canvas.remove();
    }
  } else if (canvas) {
    canvas.remove();
  }

  /* ---------- Lenis + parallax ---------- */
  const layers = [...document.querySelectorAll('[data-speed]')].map(el => ({ el, k: parseFloat(el.dataset.speed) }));
  const wide = matchMedia('(min-width: 901px)');
  const parallax = () => {
    const on = wide.matches && !reduce;
    for (const { el, k } of layers) el.style.translate = on ? `0 ${(-scrollY * k).toFixed(1)}px` : '';
  };

  if (!reduce && window.Lenis) {
    const lenis = new Lenis({ autoRaf: true, anchors: true, lerp: 0.089 });
    lenis.on('scroll', ({ scroll }) => { scrollY = scroll; parallax(); if (reduce) drawSky(); });
  } else {
    addEventListener('scroll', () => { scrollY = window.scrollY; parallax(); drawSky(); }, { passive: true });
  }
  wide.addEventListener('change', parallax);
})();
