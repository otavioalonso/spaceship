import * as THREE from 'three';

// Galaxies are drawn as soft Gaussian dots whose total light ("flux") does not
// depend on the screen. GPUs never draw a point smaller than one pixel, so a
// distant galaxy that should cover a hundredth of a pixel used to become a
// full-brightness pixel. How bright the map looked then depended on how many
// pixels the screen had (Retina vs not, window size) and on the GPU driver.
// Here a galaxy that is too small to draw is drawn at the minimum size but
// dimmed so its total light stays the same, which makes the result independent
// of pixel ratio and resolution.
//
// All points are added up in a high-precision buffer, then a tone-mapping pass
// compresses bright regions smoothly instead of clipping them to white.

// Smallest drawn dot, as a Gaussian sigma in device pixels. Below ~0.5 the dot
// covers too few pixels and its brightness flickers as it moves across them.
const MIN_SIGMA_PX = 0.6;
// The dot is drawn out to this many sigmas from its centre.
const SPRITE_RADIUS_SIGMAS = 2.5;
// Nearby galaxies grow with perspective; cap the dot so a galaxy right next
// to the camera doesn't fill the screen (and stays under every GPU's limit).
const MAX_SPRITE_CSS_PX = 64;

const vertexShader = /* glsl */ `
  uniform float uSize;        // galaxy size in scene units (same meaning as PointsMaterial.size)
  uniform float uScale;       // drawing-buffer height / 2, as three.js uses for point sizes
  uniform float uMaxSprite;   // largest sprite diameter in device pixels
  uniform float uUseColors;   // 0 = white, 1 = colour by tracer

  attribute vec3 tracerColor;

  varying vec3 vColor;
  varying float vIntensity;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float depth = max(-mvPosition.z, 1e-3);
    float wantedSigma = 0.25 * uSize * uScale / depth;   // device pixels

    float sigma = clamp(wantedSigma, ${MIN_SIGMA_PX.toFixed(2)}, uMaxSprite / ${(2 * SPRITE_RADIUS_SIGMAS).toFixed(2)});

    // A dot drawn wider than wanted is dimmed by the area ratio, so its total
    // light is unchanged. Dots shrunk by the size cap keep full brightness.
    vIntensity = min(1.0, (wantedSigma * wantedSigma) / (sigma * sigma));

    gl_PointSize = ${(2 * SPRITE_RADIUS_SIGMAS).toFixed(2)} * sigma;
    vColor = mix(vec3(1.0), tracerColor, uUseColors);
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vIntensity;

  void main() {
    // Distance from the dot centre in sigmas
    float r = length(gl_PointCoord - 0.5) * ${(2 * SPRITE_RADIUS_SIGMAS).toFixed(2)};
    if (r > ${SPRITE_RADIUS_SIGMAS.toFixed(2)}) discard;
    float profile = exp(-0.5 * r * r);
    gl_FragColor = vec4(vColor * (vIntensity * profile), 1.0);
  }
`;

export function createGalaxyMaterial(showColors) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSize: { value: 2 },
      uScale: { value: 1 },
      uMaxSprite: { value: MAX_SPRITE_CSS_PX },
      uUseColors: { value: showColors ? 1 : 0 },
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

const toneMapVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const toneMapFragmentShader = /* glsl */ `
  uniform sampler2D tAccumulated;
  uniform float uExposure;
  varying vec2 vUv;

  void main() {
    vec3 light = texture2D(tAccumulated, vUv).rgb;
    // Reinhard curve: approaches white without clipping, so dense regions keep their structure
    vec3 x = uExposure * light;
    gl_FragColor = vec4(x / (1.0 + x), 1.0);
    #include <colorspace_fragment>
  }
`;

// Renders a scene of additive points into a high-precision buffer, then
// tone-maps it to the screen.
export class GalaxyRenderer {
  constructor(renderer) {
    this.renderer = renderer;

    // Half-float colour buffers are standard on WebGL2 desktops and current
    // mobiles; fall back to 8-bit (which clips bright regions) if unavailable.
    const ext = renderer.extensions;
    const canUseHalfFloat = ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float');
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: canUseHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false,
    });

    this.toneMapMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tAccumulated: { value: this.target.texture },
        uExposure: { value: 1 },
      },
      vertexShader: toneMapVertexShader,
      fragmentShader: toneMapFragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    this.screenQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.toneMapMaterial);
    this.screenQuad.frustumCulled = false;
    this.screenScene = new THREE.Scene();
    this.screenScene.add(this.screenQuad);
    this.screenCamera = new THREE.Camera();

    this.setSize();
  }

  // Call after renderer.setSize / setPixelRatio
  setSize() {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.target.setSize(size.x, size.y);
    this.bufferHeight = size.y;
    this.pixelRatio = this.renderer.getPixelRatio();
  }

  set exposure(value) { this.toneMapMaterial.uniforms.uExposure.value = value; }
  get exposure() { return this.toneMapMaterial.uniforms.uExposure.value; }

  render(scene, camera, galaxyMaterial) {
    if (galaxyMaterial) {
      galaxyMaterial.uniforms.uScale.value = this.bufferHeight / 2;
      galaxyMaterial.uniforms.uMaxSprite.value = MAX_SPRITE_CSS_PX * this.pixelRatio;
    }
    const renderer = this.renderer;
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(this.screenScene, this.screenCamera);
  }
}
