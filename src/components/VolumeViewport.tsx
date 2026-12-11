import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createMandelbulbMaterial } from '../shaders/volumeRaymarchShader';

const _orbitOffset = new THREE.Vector3();
const _yAxis = new THREE.Vector3(0, 1, 0);
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();

const INITIAL_ANG1 = 2.8;
const INITIAL_ANG2 = 0.4;
const AUTO_PIXEL_BUDGET = 420_000;
const SOFTWARE_PIXEL_BUDGET = 90_000;
const SLOW_ROTATION_SPEED = 0.14;
const MODEL_BOUND_RADIUS = 1.18;
const VIEWPORT_FILL_RATIO = 0.76;

function getResponsiveFitDistance(width: number, height: number): number {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const minProjScale = (2 * Math.min(w, h)) / (w + h);
  const tanHalf = VIEWPORT_FILL_RATIO * minProjScale;
  return MODEL_BOUND_RADIUS * Math.sqrt(1 + 1 / (tanHalf * tanHalf));
}

function isSoftwareContext(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function getAutoBufferSize(
  cssWidth: number,
  cssHeight: number,
  isSoftwareGl: boolean
): { bufW: number; bufH: number } {
  const w = Math.max(1, cssWidth);
  const h = Math.max(1, cssHeight);
  const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
  const maxPixels = isSoftwareGl ? SOFTWARE_PIXEL_BUDGET : AUTO_PIXEL_BUDGET;
  const nativePixels = w * dpr * (h * dpr);
  const scale = nativePixels > maxPixels ? Math.sqrt(maxPixels / nativePixels) : 1;

  return {
    bufW: Math.max(1, Math.round(w * dpr * scale)),
    bufH: Math.max(1, Math.round(h * dpr * scale)),
  };
}

export default function VolumeViewport() {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;

    // Create a single WebGL2 context directly without probing/losing a throwaway context
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'default',
    });
    if (!gl) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        context: gl,
        antialias: false,
        powerPreference: 'default',
        alpha: false,
        depth: false,
        stencil: false,
      });
    } catch {
      return;
    }

    const isSoftwareGl = isSoftwareContext(gl);

    renderer.setClearColor(0x000000, 1);
    renderer.setPixelRatio(1);

    let width = container.clientWidth || window.innerWidth;
    let height = container.clientHeight || window.innerHeight;
    let bufW = 1;
    let bufH = 1;

    const applyBufferSize = () => {
      const next = getAutoBufferSize(width, height, isSoftwareGl);
      if (next.bufW !== bufW || next.bufH !== bufH) {
        bufW = next.bufW;
        bufH = next.bufH;
        renderer.setSize(bufW, bufH, false);
      }
    };

    applyBufferSize();
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    let currentFitDist = getResponsiveFitDistance(width, height);
    const fov = THREE.MathUtils.radToDeg(2 * Math.atan((2 * height) / (width + height)));
    const camera = new THREE.PerspectiveCamera(fov, width / height, 0.01, 50);
    camera.position.set(
      currentFitDist * Math.cos(INITIAL_ANG1) * Math.cos(INITIAL_ANG2),
      currentFitDist * Math.sin(INITIAL_ANG2),
      currentFitDist * Math.sin(INITIAL_ANG1) * Math.cos(INITIAL_ANG2)
    );

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0, 0);
    controls.enablePan = false;
    controls.screenSpacePanning = false;
    controls.enableRotate = true;
    controls.enableZoom = true;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.14;
    controls.minDistance = 0.35;
    controls.maxDistance = Math.max(6.0, currentFitDist * 2.5);
    controls.rotateSpeed = 0.75;
    controls.zoomSpeed = 0.9;
    controls.update();

    const quadGeo = new THREE.PlaneGeometry(2, 2);
    const material = createMandelbulbMaterial();
    material.uniforms.uMaxSteps.value = isSoftwareGl ? 150 : 220;
    const quadMesh = new THREE.Mesh(quadGeo, material);
    quadMesh.frustumCulled = false;
    scene.add(quadMesh);

    let frameId = 0;
    let lastTime = performance.now();
    let userInteracting = false;
    let renderBusy = false;
    let renderDirty = false;

    function syncShaderUniforms() {
      camera.updateMatrixWorld();
      _forward.set(0, 0, 0).sub(camera.position);
      const dist = Math.max(0.05, _forward.length());
      _forward.divideScalar(dist);

      _right.crossVectors(_forward, camera.up);
      if (_right.lengthSq() < 1e-8) {
        _right.set(1, 0, 0);
      } else {
        _right.normalize();
      }
      _up.crossVectors(_right, _forward).normalize();

      material.uniforms.uOrigin.value.copy(camera.position);
      material.uniforms.uForward.value.copy(_forward);
      material.uniforms.uRight.value.copy(_right);
      material.uniforms.uUp.value.copy(_up);
      material.uniforms.uProjScale.value.set((2 * width) / (width + height), (2 * height) / (width + height));
      material.uniforms.uLen.value = dist;
    }

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const webgl2 = renderer.getContext() as WebGL2RenderingContext;
      if (typeof webgl2.fenceSync === 'function') {
        const sync = webgl2.fenceSync(webgl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
        webgl2.flush();
        const poll = () => {
          if (disposed) {
            if (sync) webgl2.deleteSync(sync);
            return;
          }
          const state = sync ? webgl2.getSyncParameter(sync, webgl2.SYNC_STATUS) : webgl2.SIGNALED;
          if (state === webgl2.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) webgl2.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function renderFrame(now: number) {
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;

      if (!userInteracting && !isSoftwareGl) {
        _orbitOffset.copy(camera.position);
        _orbitOffset.applyAxisAngle(_yAxis, -dt * SLOW_ROTATION_SPEED);
        camera.position.copy(_orbitOffset);
      }

      controls.target.set(0, 0, 0);
      controls.update();
      syncShaderUniforms();
      renderer.render(scene, camera);
    }

    function requestSoftwareRender() {
      if (disposed || document.hidden) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        if (disposed) return;
        renderDirty = false;
        renderFrame(now);
        afterDraw(() => {
          renderBusy = false;
          if (renderDirty) {
            requestSoftwareRender();
          }
        });
      });
    }

    function tick(now: number) {
      if (disposed || document.hidden) return;
      renderFrame(now);
      frameId = requestAnimationFrame(tick);
    }

    function startLoop() {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      renderBusy = false;
      renderDirty = false;
      lastTime = performance.now();
      if (isSoftwareGl) {
        requestSoftwareRender();
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    const onControlsStart = () => {
      userInteracting = true;
    };
    const onControlsEnd = () => {
      userInteracting = false;
    };
    const onControlsChange = () => {
      if (isSoftwareGl) {
        requestSoftwareRender();
      }
    };

    controls.addEventListener('start', onControlsStart);
    controls.addEventListener('end', onControlsEnd);
    controls.addEventListener('change', onControlsChange);

    const onResize = () => {
      if (!container) return;
      width = container.clientWidth || window.innerWidth;
      height = container.clientHeight || window.innerHeight;
      const nextFitDist = getResponsiveFitDistance(width, height);
      controls.maxDistance = Math.max(6.0, nextFitDist * 2.5);
      if (currentFitDist > 0) {
        camera.position.multiplyScalar(nextFitDist / currentFitDist);
      }
      currentFitDist = nextFitDist;
      camera.aspect = width / height;
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan((2 * height) / (width + height)));
      camera.updateProjectionMatrix();
      controls.update();
      applyBufferSize();
      if (isSoftwareGl) {
        requestSoftwareRender();
      }
    };
    window.addEventListener('resize', onResize);

    const onVisibilityChange = () => {
      if (document.hidden) {
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
      } else {
        startLoop();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const onContextMenu = (e: Event) => e.preventDefault();
    document.addEventListener('contextmenu', onContextMenu);

    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toUpperCase();
      if (
        e.key === 'F12' ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && (key === 'I' || key === 'J' || key === 'C')) ||
        ((e.ctrlKey || e.metaKey) && (key === 'U' || key === 'S'))
      ) {
        e.preventDefault();
      }
    };
    document.addEventListener('keydown', onKeyDown);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
    };
    const onContextRestored = () => {
      startLoop();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    startLoop();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('keydown', onKeyDown);
      controls.removeEventListener('start', onControlsStart);
      controls.removeEventListener('end', onControlsEnd);
      controls.removeEventListener('change', onControlsChange);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      quadGeo.dispose();
      material.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div ref={mountRef} className="h-full w-full select-none touch-none" />;
}
