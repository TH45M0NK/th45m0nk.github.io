// gpu-discs.js
// ------------------------------------------------------------
// Draws thousands of little circles (and small pictures) in ONE call on the graphics card.
//
// The p5 canvas draws every ball with its own fill() and circle() call. With
// thousands of balls that is thousands of separate drawing commands every frame,
// and that is what makes the labs slow. Here every ball just writes its numbers into
// a list, and flush() sends the whole list to the GPU once. The GPU draws all the
// balls in the same order they were added, then the result is laid over the p5 canvas.
//
// So p5 still owns the background, the trails, the video and the text. The balls
// (their positions, their random movement, their reactions) are still computed in
// each lab's sketch. Only the painting moved to the GPU.
//
// If the browser has no WebGL2, GpuDiscs.ready stays false and each lab keeps
// using its original fill() + circle() lines, so nothing breaks.
// ------------------------------------------------------------
(function (global) {
  const STRIDE = 12; // floats per ball: x y halfW halfH  r g b a  kind layer stroke radius
  const SPRITE_SIZE = 128; // every picture is stored at 128 x 128
  const MAX_SPRITES = 4;

  const VERT = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 a_pos;
layout(location = 2) in vec4 a_col;
layout(location = 3) in vec4 a_a;
uniform vec2 u_size;
out vec2 v_local;
out vec4 v_col;
flat out vec4 v_a;
flat out vec2 v_half;
void main() {
  vec2 local = corner * a_pos.zw;
  vec2 pos = a_pos.xy + local;
  gl_Position = vec4(pos.x / u_size.x * 2.0 - 1.0, 1.0 - pos.y / u_size.y * 2.0, 0.0, 1.0);
  v_local = local;
  v_col = a_col;
  v_a = a_a;
  v_half = a_pos.zw;
}`;

  // a_a = (kind, layer, strokeWidth, radius)   kind 0 = circle, 1 = picture
  const FRAG = `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec2 v_local;
in vec4 v_col;
flat in vec4 v_a;
flat in vec2 v_half;
uniform float u_pixel;          // the size of one real pixel, in canvas units (1 / pixelDensity)
uniform sampler2DArray u_sprites;
uniform float u_ring;
out vec4 outColor;

// How much of this pixel is covered by the circle, and by its outline ring.
// The pixel is sampled 4 x 4 times, so even circles smaller than a pixel get the same
// amount of ink the 2D canvas would draw.
vec2 coverage(vec2 p, float R, float sw) {
  float fillHits = 0.0;
  float ringHits = 0.0;
  for (int i = 0; i < 4; i++) {
    for (int j = 0; j < 4; j++) {
      vec2 o = (vec2(float(i), float(j)) + 0.5) / 4.0 - 0.5;
      float q = length(p + o * u_pixel);
      fillHits += step(q, R);
      ringHits += step(abs(q - R), sw * 0.5);
    }
  }
  return vec2(fillHits, ringHits) / 16.0;
}

void main() {
  if (v_a.x > 0.5) {
    // a small picture (an emoji). the pictures are stored premultiplied.
    vec2 uv = v_local / v_half * 0.5 + 0.5;
    vec4 t = texture(u_sprites, vec3(uv, v_a.y));
    outColor = t * v_col.a;
    return;
  }
  float R = v_a.w;
  float sw = v_a.z;
  float q0 = length(v_local);
  float edge = sw * 0.5 + u_pixel; // only the thin band around the edge needs the 4 x 4 sampling
  vec2 cov;
  if (q0 > R + edge) {
    discard; // clearly outside
  } else if (q0 < R - edge) {
    cov = vec2(1.0, 0.0); // clearly inside
  } else {
    cov = coverage(v_local, R, sw);
  }

  // premultiplied fill, then the black outline painted over it
  float fillA = cov.x * v_col.a;
  vec4 result = vec4(v_col.rgb * fillA, fillA);
  if (sw > 0.0) {
    float ring = cov.y * u_ring;
    result = result * (1.0 - ring) + vec4(0.0, 0.0, 0.0, ring);
  }
  outColor = result;
}`;

  function compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  const GpuDiscs = {
    ready: false, // true when the GPU path is on
    count: 0, // balls waiting for the next flush()
    flushes: 0, // how many times the GPU drew (the tests look at this)
    ringScale: 1, // how dark the outline is (set in init)

    // width / height are the p5 canvas size, density is pixelDensity()
    init(width, height, density) {
      this.ready = false;
      try {
        this.width = width;
        this.height = height;
        this.density = density || 1;
        // The 2D canvas draws very thin outlines a little lighter than an exact ring would.
        // On normal screens (density 1) that matters for tiny circles, so the outline is
        // scaled to match what the 2D canvas puts on screen (measured on Lab 05).
        this.ringScale = this.density <= 1 ? 0.92 : this.density >= 2 ? 0.99 : 0.92 + (this.density - 1) * 0.07;
        const cv = document.createElement("canvas");
        cv.width = Math.round(width * this.density);
        cv.height = Math.round(height * this.density);
        const gl = cv.getContext("webgl2", {
          alpha: true,
          premultipliedAlpha: true,
          antialias: false,
          depth: false,
          stencil: false,
          preserveDrawingBuffer: false,
        });
        if (!gl) return false;
        this.canvas = cv;
        this.gl = gl;

        const prog = gl.createProgram();
        gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
        gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
        this.prog = prog;
        this.uSize = gl.getUniformLocation(prog, "u_size");
        this.uPixel = gl.getUniformLocation(prog, "u_pixel");
        this.uSprites = gl.getUniformLocation(prog, "u_sprites");
        this.uRing = gl.getUniformLocation(prog, "u_ring");

        this.vao = gl.createVertexArray();
        gl.bindVertexArray(this.vao);

        // the four corners of a square, shared by every ball
        const quad = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, quad);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

        // one row of numbers per ball
        this.capacity = 16384;
        this.data = new Float32Array(this.capacity * STRIDE);
        this.buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
        gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
        for (let i = 0; i < 3; i++) {
          gl.enableVertexAttribArray(1 + i);
          gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, STRIDE * 4, i * 16);
          gl.vertexAttribDivisor(1 + i, 1);
        }

        // room for a few small pictures (the emojis)
        this.spriteTex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.spriteTex);
        gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, SPRITE_SIZE, SPRITE_SIZE, MAX_SPRITES);
        gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        this.spriteCount = 0;

        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        // everything is premultiplied, so this is the normal "paint over" blending
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

        cv.addEventListener("webglcontextlost", (e) => {
          e.preventDefault();
          this.ready = false; // the labs go back to their own fill() + circle()
        });

        this.count = 0;
        this.ready = true;
        return true;
      } catch (err) {
        console.warn("GPU drawing is not available, using the normal canvas:", err);
        this.ready = false;
        return false;
      }
    },

    // stores a small picture (a canvas or p5.Graphics element) on the GPU. Returns its number.
    addSprite(source) {
      if (!this.ready || this.spriteCount >= MAX_SPRITES) return -1;
      const gl = this.gl;
      const tmp = document.createElement("canvas");
      tmp.width = tmp.height = SPRITE_SIZE;
      tmp.getContext("2d").drawImage(source.elt || source, 0, 0, SPRITE_SIZE, SPRITE_SIZE);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.spriteTex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, this.spriteCount, SPRITE_SIZE, SPRITE_SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE, tmp);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      return this.spriteCount++;
    },

    grow() {
      this.capacity *= 2;
      const bigger = new Float32Array(this.capacity * STRIDE);
      bigger.set(this.data);
      this.data = bigger;
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    },

    // one circle. x, y = center, diameter, r g b a = 0 to 255, stroke = outline width (0 = none, 1 = p5's default black outline)
    disc(x, y, diameter, r, g, b, a, stroke) {
      if (this.count >= this.capacity) this.grow();
      const sw = stroke || 0;
      const R = diameter / 2;
      const half = R + sw / 2 + 1.5 * (1 / this.density) + 0.5; // a little room for the soft edge
      const o = this.count++ * STRIDE;
      const d = this.data;
      d[o] = x;
      d[o + 1] = y;
      d[o + 2] = half;
      d[o + 3] = half;
      d[o + 4] = r / 255;
      d[o + 5] = g / 255;
      d[o + 6] = b / 255;
      d[o + 7] = a / 255;
      d[o + 8] = 0;
      d[o + 9] = 0;
      d[o + 10] = sw;
      d[o + 11] = R;
    },

    // one picture, drawn size x size centered on x, y
    sprite(id, x, y, width, height, alpha) {
      if (this.count >= this.capacity) this.grow();
      const o = this.count++ * STRIDE;
      const d = this.data;
      d[o] = x;
      d[o + 1] = y;
      d[o + 2] = width / 2;
      d[o + 3] = height / 2;
      d[o + 4] = 1;
      d[o + 5] = 1;
      d[o + 6] = 1;
      d[o + 7] = alpha === undefined ? 1 : alpha;
      d[o + 8] = 1;
      d[o + 9] = id;
      d[o + 10] = 0;
      d[o + 11] = 0;
    },

    // sends everything to the GPU, then lays the result over the p5 canvas (ctx = drawingContext)
    flush(ctx) {
      const n = this.count;
      this.count = 0;
      if (!this.ready || n === 0) return;
      const gl = this.gl;
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(this.prog);
      gl.bindVertexArray(this.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, n * STRIDE);
      gl.uniform2f(this.uSize, this.width, this.height);
      gl.uniform1f(this.uPixel, 1 / this.density);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.spriteTex);
      gl.uniform1i(this.uSprites, 0);
      gl.uniform1f(this.uRing, this.ringScale);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
      ctx.drawImage(this.canvas, 0, 0, this.width, this.height);
      this.flushes++;
    },
  };

  global.GpuDiscs = GpuDiscs;
})(window);
