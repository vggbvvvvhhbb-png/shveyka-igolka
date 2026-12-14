"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";

/**
 * Зум и панорама для чертежа.
 *
 * Выкройка часто больше экрана, а человек хочет увидеть её целиком — как
 * собранный из листов чертёж — и потом подетально рассмотреть нужный
 * угол. Поэтому вид управляется и мышью, и пальцем.
 *
 * Масштаб всегда считается вокруг точки под курсором: иначе при приближении
 * чертёж уезжает из-под курсора и попасть в нужное место невозможно.
 *
 * На телефоне жест двумя пальцами меняет масштаб, одним — двигает чертёж.
 * Без этого «приблизить» на телефоне можно было только кнопкой: жест
 * браузера был заблокирован, а колеса мыши на телефоне нет.
 */

/** Текущий вид: масштаб и смещение в пикселях. */
export type ViewTransform = {
  /** Во сколько раз картинка больше исходной. */
  scale: number;
  /** Смещение по горизонтали, пиксели. */
  x: number;
  /** Смещение по вертикали, пиксели. */
  y: number;
};

/** Ниже этого масштаба чертёж превращается в пятно. */
export const MIN_SCALE = 0.15;

/** Выше — картинка не помещается в память браузера. */
export const MAX_SCALE = 12;

/** Шаг изменения масштаба за одно колесо. */
const ZOOM_STEP = 1.15;

/** Точка на экране: пиксели контейнера. */
export type ScreenPoint = { x: number; y: number };

/**
 * Состояние щипка: то, что было зафиксировано в момент начала жеста.
 *
 * `anchor` — опорная точка слоя в координатах чертежа. Она не двигается, пока
 * пальцы на экране: поэтому точка чертежа, которая была под пальцами, остаётся
 * под ними и при изменении масштаба, и при сдвиге середины жеста.
 */
export type PinchState = {
  /** Опорная точка слоя, миллиметры чертежа. */
  anchor: ScreenPoint;
  /** Расстояние между пальцами в начале жеста, пиксели. */
  distance: number;
};

/** Ограничение числа в диапазон. */
function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Новый вид при щипке двумя пальцами.
 *
 * Чистая функция: на входе текущий вид, зафиксированное состояние жеста и
 * текущее положение пальцев — на выходе новый вид. Так жест можно проверить
 * тестом, не поднимая браузер.
 */
export function applyPinch(
  view: ViewTransform,
  pinch: PinchState,
  next: { distance: number; center: ScreenPoint }
): ViewTransform {
  const factor = pinch.distance > 0 ? next.distance / pinch.distance : 1;
  const scale = clamp(view.scale * factor, MIN_SCALE, MAX_SCALE);
  return {
    scale,
    x: next.center.x - pinch.anchor.x * scale,
    y: next.center.y - pinch.anchor.y * scale,
  };
}

/** Что хук отдаёт наружу. */
export type ZoomPan = {
  /** Контейнер, к которому цепляются слушатели. */
  containerRef: RefObject<HTMLDivElement | null>;
  /** Готовый CSS-трансформ для слоя с чертежом. */
  transform: string;
  /**
   * Текущее положение вида: масштаб и смещение.
   *
   * Нужно канвасу, чтобы перевести координаты указателя в миллиметры чертежа:
   * экранные пиксели делятся на масштаб.
   */
  view: ViewTransform;
  /** Приблизить. */
  zoomIn: () => void;
  /** Отдалить. */
  zoomOut: () => void;
  /** Показать целиком. */
  fit: () => void;
  /**
   * Показать область чертежа: центр и размер в единицах слоя.
   *
   * Это «показать деталь»: человек выбирает лекало в списке и видит его во
   * весь экран, а не ищет глазами среди остальных.
   */
  focusOn: (center: ScreenPoint, size: { width: number; height: number }) => void;
  /** Сдвинуть вид на заданное количество пикселей. */
  pan: (dx: number, dy: number) => void;
  /** Начало перетаскивания: цепляется к контейнеру. */
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  /** Движение при перетаскивании. */
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  /** Конец перетаскивания. */
  onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
};

/**
 * Хук зума и панорамы.
 *
 * `contentWidth` и `contentHeight` — размер чертежа в единицах слоя (миллиметры
 * ядра). По ним считается масштаб «показать целиком».
 */
export function useZoomPan(contentWidth: number, contentHeight: number): ZoomPan {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [transform, setTransform] = useState<ViewTransform>({ scale: 1, x: 0, y: 0 });

  // Текущий вид держим и в ref: обработчики указателей читают его в момент
  // события, а состояние React на этот момент может быть ещё не обновлено.
  const viewRef = useRef<ViewTransform>(transform);

  // Положение каждого указателя: по нему считается и сдвиг, и щипок.
  const pointers = useRef(new Map<number, ScreenPoint>());

  // Состояние щипка: оно появляется, когда указателей стало два.
  const pinch = useRef<PinchState | null>(null);

  /** Записать новый вид. */
  const apply = useCallback((next: ViewTransform) => {
    viewRef.current = next;
    setTransform(next);
  }, []);

  /** Показать весь чертёж целиком и по центру. */
  const fit = useCallback(() => {
    const element = containerRef.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const scale = clamp(
      Math.min(rect.width / contentWidth, rect.height / contentHeight) * 0.96,
      MIN_SCALE,
      MAX_SCALE
    );
    apply({
      scale,
      x: (rect.width - contentWidth * scale) / 2,
      y: (rect.height - contentHeight * scale) / 2,
    });
  }, [apply, contentWidth, contentHeight]);

  // Колесо: масштаб вокруг курсора.
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const cursorX = event.clientX - rect.left;
      const cursorY = event.clientY - rect.top;
      const current = viewRef.current;
      const factor = event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP;
      const scale = clamp(current.scale * factor, MIN_SCALE, MAX_SCALE);
      const ratio = scale / current.scale;
      apply({
        scale,
        x: cursorX - (cursorX - current.x) * ratio,
        y: cursorY - (cursorY - current.y) * ratio,
      });
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [apply]);

  /** Точка события в пикселях контейнера. */
  const localPoint = useCallback((clientX: number, clientY: number): ScreenPoint => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: clientX, y: clientY };
    return { x: clientX - rect.left, y: clientY - rect.top };
  }, []);

  /** Нажатие: запоминаем указатель, при двух — начинаем щипок. */
  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const point = localPoint(event.clientX, event.clientY);
      pointers.current.set(event.pointerId, point);
      event.currentTarget.setPointerCapture(event.pointerId);

      if (pointers.current.size === 2) {
        const [a, b] = [...pointers.current.values()];
        const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const distance = Math.hypot(b.x - a.x, b.y - a.y);
        const current = viewRef.current;
        // Опорная точка — то место слоя, которое сейчас под серединой пальцев.
        pinch.current = {
          anchor: {
            x: (center.x - current.x) / current.scale,
            y: (center.y - current.y) / current.scale,
          },
          distance,
        };
      }
    },
    [localPoint]
  );

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const previous = pointers.current.get(event.pointerId);
      if (!previous) return;
      const point = localPoint(event.clientX, event.clientY);
      pointers.current.set(event.pointerId, point);

      const state = pinch.current;
      if (state && pointers.current.size >= 2) {
        // Щипок: масштаб — по расстоянию между пальцами, сдвиг — по середине.
        const [a, b] = [...pointers.current.values()];
        const next = {
          distance: Math.hypot(b.x - a.x, b.y - a.y),
          center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        };
        apply(applyPinch(viewRef.current, state, next));
        return;
      }

      // Один указатель: чертёж едет за пальцем.
      const dx = point.x - previous.x;
      const dy = point.y - previous.y;
      const current = viewRef.current;
      apply({ ...current, x: current.x + dx, y: current.y + dy });
    },
    [apply, localPoint]
  );

  const onPointerUp = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }, []);

  /**
   * Показать область чертежа: центр и размер в единицах слоя.
   *
   * Область вписывается в окно с запасом: деталь должна быть видна целиком,
   * а не обрезаться по краю экрана.
   */
  const focusOn = useCallback(
    (center: ScreenPoint, size: { width: number; height: number }) => {
      const element = containerRef.current;
      if (!element) return;
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const scale = clamp(
        Math.min(rect.width / Math.max(size.width, 1), rect.height / Math.max(size.height, 1)) *
          0.9,
        MIN_SCALE,
        MAX_SCALE
      );
      apply({
        scale,
        x: rect.width / 2 - center.x * scale,
        y: rect.height / 2 - center.y * scale,
      });
    },
    [apply]
  );

  /** Приблизить или отдалить вокруг центра окна. */
  const zoomBy = useCallback(
    (factor: number) => {
      const element = containerRef.current;
      const rect = element?.getBoundingClientRect();
      const centerX = rect ? rect.width / 2 : 0;
      const centerY = rect ? rect.height / 2 : 0;
      const current = viewRef.current;
      const scale = clamp(current.scale * factor, MIN_SCALE, MAX_SCALE);
      const ratio = scale / current.scale;
      apply({
        scale,
        x: centerX - (centerX - current.x) * ratio,
        y: centerY - (centerY - current.y) * ratio,
      });
    },
    [apply]
  );

  /** Сдвинуть вид на заданное количество пикселей. */
  const pan = useCallback((dx: number, dy: number) => {
    const current = viewRef.current;
    apply({ ...current, x: current.x + dx, y: current.y + dy });
  }, [apply]);

  return {
    containerRef,
    transform: `translate(${transform.x.toFixed(2)}px, ${transform.y.toFixed(2)}px) scale(${transform.scale})`,
    view: transform,
    zoomIn: useCallback(() => zoomBy(ZOOM_STEP), [zoomBy]),
    zoomOut: useCallback(() => zoomBy(1 / ZOOM_STEP), [zoomBy]),
    fit,
    focusOn,
    pan,
    onPointerDown,
    onPointerMove,
    onPointerUp,
  };
}
