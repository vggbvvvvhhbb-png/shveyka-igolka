"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

/**
 * Живой образец: ромашка луговая на плите.
 *
 * Модель приезжает сжатой (meshopt) и с текстурами webp, поэтому грузится
 * `GLTFLoader` с декодером meshopt. Сцена прозрачная — сквозь неё видно
 * подложку ячейки, а тень ложится на неё отдельной плоскостью.
 *
 * Компонент ничего не решает сам: загрузку запускает родитель, а сюда
 * приходит уже готовая сцена. Ошибка WebGL или модели уходит в onFail —
 * тогда родитель показывает плоский постер.
 */

/** Файл модели в public. */
const MODEL_SRC = "/specimens/daisy.glb";

/** Высота модели в условных единицах: под неё подбирается камера. */
const TARGET_HEIGHT = 2.4;

/** Скорость вращения, радиан в секунду. Медленно — образец, а не карусель. */
const TURN_SPEED = 0.22;

type SpecimenCanvasProps = {
  /** Классы корневого div — размер ячейки задаёт разметка. */
  className?: string;
  /** Пока образец не в кадре, кадры не рисуются. */
  active?: boolean;
  /** Модель загрузилась и отрисована. */
  onReady?: () => void;
  /** WebGL недоступен или модель не приехала. */
  onFail?: () => void;
};

export default function SpecimenCanvas({
  className,
  active = true,
  onReady,
  onFail,
}: SpecimenCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const controlRef = useRef<{ start: () => void; stop: () => void } | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let frame = 0;
    let running = false;
    let renderer: THREE.WebGLRenderer;

    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      onFail?.();
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);

    // Мягкий студийный свет: комната из аддонов three.
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const key = new THREE.DirectionalLight(0xfff4e2, 2.1);
    key.position.set(1.8, 3.4, 2.4);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 12;
    key.shadow.camera.left = -2;
    key.shadow.camera.right = 2;
    key.shadow.camera.top = 3;
    key.shadow.camera.bottom = -1;
    key.shadow.bias = -0.0012;
    scene.add(key);

    const fill = new THREE.DirectionalLight(0xcfe3ff, 0.55);
    fill.position.set(-2.6, 1.6, -1.8);
    scene.add(fill);

    scene.add(new THREE.AmbientLight(0xdfe8e2, 0.5));

    // Плоскость ловит тень: на прозрачном фоне иначе образец «висит».
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 8),
      new THREE.ShadowMaterial({ opacity: 0.38, color: 0x000000 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const pivot = new THREE.Group();
    scene.add(pivot);

    let lastFrame = performance.now();

    const draw = () => {
      frame = window.requestAnimationFrame(draw);
      const now = performance.now();
      const delta = Math.min((now - lastFrame) / 1000, 0.1);
      lastFrame = now;
      pivot.rotation.y += delta * TURN_SPEED;
      renderer.render(scene, camera);
    };

    const start = () => {
      if (running || disposed) return;
      running = true;
      lastFrame = performance.now();
      frame = window.requestAnimationFrame(draw);
    };

    const stop = () => {
      if (!running) return;
      running = false;
      window.cancelAnimationFrame(frame);
    };

    controlRef.current = { start, stop };

    // Пока модель не приехала, камеру пересчитывать нечего.
    let fitCamera: (() => void) | null = null;

    const resize = () => {
      const width = host.clientWidth || 1;
      const height = host.clientHeight || 1;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      // Смена пропорций ячейки меняет кадр: образец должен остаться целиком.
      fitCamera?.();
    };

    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);

    loader.load(
      MODEL_SRC,
      (gltf) => {
        if (disposed) return;

        const root = gltf.scene;
        root.traverse((node) => {
          if (!(node instanceof THREE.Mesh)) return;
          node.castShadow = true;
          node.receiveShadow = true;
        });

        // Нормализуем модель: своя высота — своя система координат.
        const box = new THREE.Box3().setFromObject(root);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const scale = TARGET_HEIGHT / Math.max(size.y, 0.0001);

        root.scale.setScalar(scale);
        // Ставим стебель в начало координат, ось вращения — по центру куста.
        root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
        pivot.add(root);

        const framed = new THREE.Box3().setFromObject(pivot);
        const framedSize = framed.getSize(new THREE.Vector3());
        const framedCenter = framed.getCenter(new THREE.Vector3());

        // Камеру ставим так, чтобы весь образец влез в кадр по обеим осям.
        const fit = () => {
          const halfFov = (camera.fov * Math.PI) / 360;
          const fitHeight = framedSize.y / 2 / Math.tan(halfFov);
          const fitWidth = framedSize.x / 2 / Math.tan(halfFov) / camera.aspect;
          const distance = Math.max(fitHeight, fitWidth) * 1.22;
          camera.position.set(0, framedCenter.y + framedSize.y * 0.04, distance);
          camera.lookAt(0, framedCenter.y, 0);
        };

        fitCamera = fit;
        resize();
        renderer.render(scene, camera);
        onReady?.();
      },
      undefined,
      () => {
        if (disposed) return;
        onFail?.();
      }
    );

    return () => {
      disposed = true;
      stop();
      controlRef.current = null;
      observer.disconnect();
      // Сцена снимается с GPU целиком: иначе текстуры модели остаются в памяти.
      const textures = new Set<THREE.Texture>();
      scene.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        node.geometry.dispose();
        const material = node.material;
        const list = Array.isArray(material) ? material : [material];
        for (const item of list) {
          for (const value of Object.values(item)) {
            if (value instanceof THREE.Texture) textures.add(value);
          }
          item.dispose();
        }
      });
      textures.forEach((texture) => texture.dispose());
      renderer.dispose();
      if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement);
    };
    // Колбэки — разовые сигналы родителя; сцену из-за них не пересоздаём.
  }, []);

  // Образец уходит за край экрана — кадры останавливаются, чтобы не жечь батарею.
  useEffect(() => {
    const control = controlRef.current;
    if (!control) return;
    if (active) control.start();
    else control.stop();
  }, [active]);

  return <div ref={hostRef} className={className} aria-hidden="true" />;
}
