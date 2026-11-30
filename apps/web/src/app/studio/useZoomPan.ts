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
 * угол. Поэтому вид управляется мышью: колесо меняет масштат, а тянутая
 * кнопка двигает картинку.
 *
 * Масштаб всегда считается вокруг точки под курсором: иначе при приближении
 * чертёж уезжает из-под курсора и попасть в нужное место невозможно.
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

/** Ограничение числа в диапазон. */
function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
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
  // Текущее положение тянущей кнопки: при перерисовке не теряется.
  const drag = useRef<{ pointerX: number; pointerY: number; x: number; y: number } | null>(null);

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
    setTransform({
      scale,
      x: (rect.width - contentWidth * scale) / 2,
      y: (rect.height - contentHeight * scale) / 2,
    });
  }, [contentWidth, contentHeight]);

  // Колесо: масштаб вокруг курсора.
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const cursorX = event.clientX - rect.left;
      const cursorY = event.clientY - rect.top;
      setTransform((current) => {
        const factor = event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP;
        const scale = clamp(current.scale * factor, MIN_SCALE, MAX_SCALE);
        const ratio = scale / current.scale;
        return {
          scale,
          x: cursorX - (cursorX - current.x) * ratio,
          y: cursorY - (cursorY - current.y) * ratio,
        };
      });
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, []);

  /** Тянутая кнопка: двигаем чертёж. */
  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    drag.current = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      x: 0,
      y: 0,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }, []);

  const onPointerMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start) return;
    // Дельту считаем до обновления состояния: апдейтер React выполняется
    // позже, и если читать ref прямо в нём, к моменту расчёта указатель
    // уже сдвинулся — чертёж стоял бы на месте.
    const dx = event.clientX - start.pointerX;
    const dy = event.clientY - start.pointerY;
    start.pointerX = event.clientX;
    start.pointerY = event.clientY;
    setTransform((current) => ({ ...current, x: current.x + dx, y: current.y + dy }));
  }, []);

  const onPointerUp = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }, []);

  /** Приблизить или отдалить вокруг центра окна. */
  const zoomBy = useCallback((factor: number) => {
    const element = containerRef.current;
    const rect = element?.getBoundingClientRect();
    const centerX = rect ? rect.width / 2 : 0;
    const centerY = rect ? rect.height / 2 : 0;
    setTransform((current) => {
      const scale = clamp(current.scale * factor, MIN_SCALE, MAX_SCALE);
      const ratio = scale / current.scale;
      return {
        scale,
        x: centerX - (centerX - current.x) * ratio,
        y: centerY - (centerY - current.y) * ratio,
      };
    });
  }, []);

  return {
    containerRef,
    transform: `translate(${transform.x.toFixed(2)}px, ${transform.y.toFixed(2)}px) scale(${transform.scale})`,
    view: transform,
    zoomIn: useCallback(() => zoomBy(ZOOM_STEP), [zoomBy]),
    zoomOut: useCallback(() => zoomBy(1 / ZOOM_STEP), [zoomBy]),
    fit,
    onPointerDown,
    onPointerMove,
    onPointerUp,
  };
}
