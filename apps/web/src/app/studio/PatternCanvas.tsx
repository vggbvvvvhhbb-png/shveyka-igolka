"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { PatternPiece, Point } from "@shveyka/core/pattern/contracts";
import type { EditHandle } from "@shveyka/core/pattern/handles";
import {
  dimensionArcsPath,
  dimensionLabelTransform,
  dimensionLinesPath,
  findEdge,
  layoutForPrint,
  pieceDimensions,
  pieceLabel,
  pieceSvgPaths,
  pathBBox,
  pickPlacedEdge,
  seamPartner,
  segmentToPathD,
  tileGrid,
  translatePath,
  type PlacedPick,
} from "@shveyka/pattern/client";
import { btnGhostCls } from "@/components/ui";
import {
  DIMENSION_LEVEL_LABELS,
  HANDLE_PX,
  LABEL_PX,
  STROKE_PX,
  dimensionVisibleAtLevel,
  fontSizeMm,
  gridStepMm,
  rulerLabelStepMm,
  type DimensionLevel,
} from "./canvas-legibility";
import { SheetCanvas } from "./SheetCanvas";
import { useZoomPan } from "./useZoomPan";

/**
 * Канвас выкройки: свой SVG-слой, без сторонних канвасов.
 *
 * Внутри координаты ядра — миллиметры, ось Y вверх. Экран переворачивает
 * слой целиком, а подписи и линейки рисуются отдельными группами, чтобы цифры
 * не оказались зеркальными.
 *
 * Два режима показа:
 *
 * - «детали» — привычный чертёж: детали на полотне, сетка, линейки;
 * - «листы» — та же выкройка, собранная из листов A4 впритык: видно ровные
 *   границы листов, миллиметровку и коды листов.
 *
 * Оба режима управляются мышью: колесо — масштаб, тянутая кнопка — сдвиг.
 * Кнопка «показать целиком» возвращает всю картину в экран.
 *
 * Слои: сетка, линейки, припуски (выключаются), линия сшивания, надсечки,
 * долевая, линия сгиба, подписи деталей.
 *
 * ## Работа с ребром
 *
 * Курсор ловит ребро с допуском 5 экранных пикселей (допуск в миллиметрах
 * пересчитывается на текущий масштаб, иначе на мелком масштабе ребро было бы
 * не поймать, а на крупном — цеплялось бы всё подряд). Клик по ребру
 * подсвечивает его и парный шов другой детали: так видно, что с чем
 * сшивается. Наведение подсвечивает пару так же — парой бликают оба шва.
 *
 * «Рулетка» меряет расстояние между двумя точками: клик, клик — и длина
 * появляется на чертеже.
 */

const FABRIC_WIDTH_MM = 1400;

const PADDING_MM = 20;

const RULER_MM = 10;

/**
 * Допуск захвата ребра курсором, экранные пиксели.
 *
 * Пять пикселей — как в промте: хватает, чтобы попасть в шов на глаз.
 */
const PICK_TOLERANCE_PX = 5;

/** Режим работы с чертежом. */
export type CanvasTool = "select" | "measure";

/** Режим показа чертежа. */
export type CanvasMode = "pieces" | "sheets";

export type PatternCanvasProps = {
  pieces: readonly PatternPiece[];
  /** Показывать припуски на швы. */
  showAllowance?: boolean;
  /**
   * Детали, которые нужно подсветить.
   *
   * Список приходит из трассы: человек кликает по замечанию контролёра и
   * видит, о какой детали оно говорит.
   */
  highlightPieces?: string[];
  /** Режим показа: детали по отдельности или собранные из листов. */
  mode?: CanvasMode;
  /** Показывать размерные подписи: длины, ширины, радиусы дуг. */
  showDimensions?: boolean;
  /**
   * Уровень размерных подписей: габариты, рёбра или углы.
   *
   * По умолчанию — габариты: на телефоне десятки подписей нечитаемы, а габариты
   * отвечают на вопрос «какого размера это деталь» первыми.
   */
  dimensionLevel?: DimensionLevel;
  /**
   * Смена уровня размерных подписей.
   *
   * Если обработчик задан, канвас показывает переключатель уровней: без него
   * человек не может увидеть углы вершин, даже если они нужны для раскроя.
   */
  onDimensionLevelChange?: (level: DimensionLevel) => void;
  /**
   * Деталь, которую нужно показать во весь экран.
   *
   * Приходит из списка лекал: человек выбирает деталь — и она открывается
   * крупно, а не ищется глазами среди остальных на общем полотне.
   */
  focusPieceId?: string;
  /**
   * Показывать границы листов печати поверх чертежа.
   *
   * Это та же сетка A4, что и в PDF: человек видит, где чертёж уйдёт на
   * другой лист, ещё до печати.
   */
  showTileOverlay?: boolean;
  /** Ширина полотна ткани для раскладки, миллиметры. */
  fabricWidthMm?: number;
  /**
   * Сообщает о выбранном ребре.
   *
   * Родитель может показать это в чате: какая деталь и какой шов выбраны.
   */
  onEdgeSelect?: (pick: PlacedPick | null) => void;
  /**
   * «Ручки» — точки, за которые можно тянуть мышью.
   *
   * Точки лежат в координатах своей детали: чертёж сам знает, где деталь
   * стоит на полотне.
   */
  handles?: EditHandle[];
  /**
   * Человек отпустил ручку.
   *
   * Родитель пересчитывает выкройку: ручка меняет параметр спецификации, а
   * не путь. На сервере параметр проверяется схемой, выкройка пересобирается
   * целиком и сохраняется новой версией.
   */
  onHandleDrag?: (handleId: string, point: Point) => void;
  /**
   * Смена режима показа: детали отдельно / листы встык.
   *
   * Если задан — в тулбаре появляется переключатель режимов.
   */
  onModeChange?: (mode: CanvasMode) => void;
};

export function PatternCanvas({
  pieces,
  showAllowance = true,
  highlightPieces = [],
  mode = "pieces",
  showDimensions = true,
  dimensionLevel = "bounds",
  onDimensionLevelChange,
  onModeChange,
  focusPieceId,
  showTileOverlay = false,
  fabricWidthMm = FABRIC_WIDTH_MM,
  onEdgeSelect,
  handles = [],
  onHandleDrag,
}: PatternCanvasProps) {
  // Вспомогательная функция для создания хеша контура детали.
  const computeOutlineHash = useCallback((outline: PatternPiece["outline"]): string => {
    return outline
      .map((s) => {
        if (s.kind === "line") {
          return `line:${s.a.x.toFixed(1)}:${s.a.y.toFixed(1)}:${s.b.x.toFixed(1)}:${s.b.y.toFixed(1)}`;
        } else if (s.kind === "arc") {
          return `arc:${s.center.x.toFixed(1)}:${s.center.y.toFixed(1)}:${s.r.toFixed(1)}:${s.from.toFixed(1)}:${s.to.toFixed(1)}`;
        } else if (s.kind === "bezier") {
          return `bezier:${s.a.x.toFixed(1)}:${s.a.y.toFixed(1)}:${s.c1.x.toFixed(1)}:${s.c1.y.toFixed(1)}:${s.c2.x.toFixed(1)}:${s.c2.y.toFixed(1)}:${s.b.x.toFixed(1)}:${s.b.y.toFixed(1)}`;
        }
        return "unknown";
      })
      .join("|");
  }, []);

  // Общая раскладка: вычисляем один раз и используем в dimensionsCache и view.
  const layout = useMemo(() => {
    const { placed } = layoutForPrint(pieces as PatternPiece[], {
      maxWidthMm: fabricWidthMm,
      gapMm: 20,
    });

    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const item of placed) {
      const box = pathBBox(item.piece.outline);
      minX = Math.min(minX, box.minX + item.offset.x);
      minY = Math.min(minY, box.minY + item.offset.y);
      maxX = Math.max(maxX, box.maxX + item.offset.x);
      maxY = Math.max(maxY, box.maxY + item.offset.y);
    }
    if (!Number.isFinite(minX)) {
      minX = 0;
      minY = 0;
      maxX = 100;
      maxY = 100;
    }

    const shiftX = PADDING_MM - minX;
    const shiftY = PADDING_MM - minY;
    const width = maxX - minX + PADDING_MM * 2;
    const height = maxY - minY + PADDING_MM * 2;

    // Предварительно вычисляем хеши контуров для всех деталей.
    const placedWithHash = placed.map((item) => ({
      ...item,
      outlineHash: computeOutlineHash(item.piece.outline),
      dx: item.offset.x + shiftX,
      dy: item.offset.y + shiftY,
    }));

    return { placed: placedWithHash, shiftX, shiftY, width, height, minX, minY, maxX, maxY };
  }, [pieces, fabricWidthMm, computeOutlineHash]);

  // Кэшируем размерные подписи для каждой детали, чтобы не пересчитывать их при каждом рендере.
  // Ключ кэша: id детали + её outline + смещение + уровень размеров + fabricWidthMm.
  const dimensionsCache = useMemo(() => {
    if (!showDimensions) return new Map();

    const cache = new Map<string, ReturnType<typeof pieceDimensions>>();

    for (const item of layout.placed) {
      const cacheKey = `${item.piece.id}:${item.outlineHash}:${item.dx.toFixed(1)}:${item.dy.toFixed(1)}:${dimensionLevel}:${fabricWidthMm}`;

      if (!cache.has(cacheKey)) {
        const dims = pieceDimensions({
          ...item.piece,
          outline: translatePath(item.piece.outline, item.dx, item.dy),
          grain: {
            from: { x: item.piece.grain.from.x + item.dx, y: item.piece.grain.from.y + item.dy },
            to: { x: item.piece.grain.to.x + item.dx, y: item.piece.grain.to.y + item.dy },
          },
        });
        cache.set(cacheKey, dims);
      }
    }

    return cache;
  }, [layout.placed, showDimensions, dimensionLevel, fabricWidthMm]);

  const view = useMemo(() => {
    const { placed, shiftX, shiftY, width, height } = layout;

    // Сетка листов печати: по ней и по краям листа виден чертёж.
    const grid = tileGrid(width - PADDING_MM * 2, height - PADDING_MM * 2);

    const items = placed.map((item) => {
      const paths = pieceSvgPaths(item.piece);
      const box = pathBBox(item.piece.outline);
      return {
        piece: item.piece,
        paths,
        transform: `translate(${item.dx.toFixed(2)} ${item.dy.toFixed(2)})`,
        // Смещение в координатах чертежа: по нему ищется ребро под курсором.
        offset: { x: item.dx, y: item.dy },
        // Подпись ставим у левого нижнего угла детали — в координатах ядра.
        label: {
          x: item.dx + box.minX + 8,
          y: item.dy + box.minY + 8,
        },
      };
    });

    // Размерные подписи берём из кэша и фильтруем по уровню.
    const dimensions = showDimensions
      ? placed.flatMap((item) => {
          const cacheKey = `${item.piece.id}:${item.outlineHash}:${item.dx.toFixed(1)}:${item.dy.toFixed(1)}:${dimensionLevel}:${fabricWidthMm}`;
          const cached = dimensionsCache.get(cacheKey);
          return cached
            ? cached.filter((d: { kind: string }) =>
                dimensionVisibleAtLevel(
                  dimensionLevel,
                  d.kind as "width" | "height" | "edge" | "radius" | "angle"
                )
              )
            : [];
        })
      : [];

    return {
      items,
      width,
      height,
      grid,
      shiftX,
      shiftY,
      dimensions,
      dimensionPath: dimensionLinesPath(dimensions),
      dimensionArcs: dimensionArcsPath(dimensions),
    };
  }, [layout, showDimensions, dimensionLevel, fabricWidthMm, dimensionsCache]);

  // Размер собранного полотна приходит от самого холста: он считает сетку листов.
  const [sheetSize, setSheetSize] = useState<{ width: number; height: number } | null>(null);
  const handleSheetSize = useCallback((size: { width: number; height: number }) => {
    setSheetSize((current) =>
      current && current.width === size.width && current.height === size.height ? current : size
    );
  }, []);

  const contentWidth = mode === "sheets" ? (sheetSize?.width ?? view.width) : view.width;
  const contentHeight = mode === "sheets" ? (sheetSize?.height ?? view.height) : view.height;

  const {
    containerRef,
    transform,
    view: zoomView,
    zoomIn,
    zoomOut,
    fit,
    focusOn,
    pan,
    onPointerDown,
    onPointerMove,
    onPointerUp,
  } = useZoomPan(contentWidth, contentHeight);

  // Смена режима или размера — снова показываем чертёж целиком.
  useEffect(() => {
    fit();
  }, [fit, mode]);

  // Показать выбранную деталь: человек выбрал лекало в списке — оно открылось
  // крупно. Слой перевёрнут, поэтому Y считается наоборот.
  useEffect(() => {
    if (!focusPieceId) return;
    const item = view.items.find((entry) => entry.piece.id === focusPieceId);
    if (!item) return;
    const box = pathBBox(item.piece.outline);
    const center = {
      x: RULER_MM + item.offset.x + (box.minX + box.maxX) / 2,
      y: RULER_MM + view.height - (item.offset.y + (box.minY + box.maxY) / 2),
    };
    focusOn(center, { width: box.width + 40, height: box.height + 40 });
  }, [focusPieceId, focusOn, view.height, view.items]);

  // ======================================================================
  // РАБОТА С РЕБРОМ И РУЛЕТКА
  // ======================================================================

  const [tool, setTool] = useState<CanvasTool>("select");
  const [hover, setHover] = useState<PlacedPick | null>(null);
  const [selected, setSelected] = useState<PlacedPick | null>(null);
  const [measurePoints, setMeasurePoints] = useState<{ x: number; y: number }[]>([]);
  // Точка, где указатель нажали: по ней отличаем клик от перетаскивания.
  const pointerStart = useRef<{ x: number; y: number } | null>(null);

  /**
   * Состояние перетаскивания ручки.
   *
   * `point` — текущее положение призрака в координатах детали. Геометрия при
   * этом не меняется: чертёж остаётся прежним, показывается только точка,
   * которая уедет после отпускания.
   */
  const [drag, setDrag] = useState<{
    id: string;
    pieceId: string;
    point: Point;
    /** Где указатель нажали, экранные пиксели: по ним отличаем клик от тяги. */
    startX: number;
    startY: number;
  } | null>(null);

  /**
   * Координаты указателя в координатах слоя чертежа, миллиметры.
   *
   * Слой лежит под CSS-трансформом, поэтому экранные пиксели делятся на
   * масштаб и вычитается сдвиг.
   */
  const layerPoint = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } | null => {
      const element = containerRef.current;
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return {
        x: (clientX - rect.left - zoomView.x) / zoomView.scale,
        y: (clientY - rect.top - zoomView.y) / zoomView.scale,
      };
    },
    [containerRef, zoomView]
  );

  /**
   * Точка указателя в координатах ядра (миллиметры, ось Y вверх).
   *
   * Слой с деталями перевёрнут, поэтому Y считается наоборот.
   */
  const corePoint = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } | null => {
      const layer = layerPoint(clientX, clientY);
      if (!layer) return null;
      return {
        x: layer.x - RULER_MM,
        y: view.height + RULER_MM - layer.y,
      };
    },
    [layerPoint, view.height]
  );

  /** Ребро под курсором: ищем с допуском в 5 экранных пикселей. */
  const pickAt = useCallback(
    (clientX: number, clientY: number): PlacedPick | null => {
      const core = corePoint(clientX, clientY);
      if (!core) return null;
      const toleranceMm = PICK_TOLERANCE_PX / Math.max(zoomView.scale, 0.0001);
      return pickPlacedEdge(
        view.items.map((item) => ({ piece: item.piece, offset: item.offset })),
        core,
        toleranceMm
      );
    },
    [corePoint, view.items, zoomView.scale]
  );

  // Парный шов: для наведённого и для выбранного ребра.
  const hoverPartner = useMemo(
    () =>
      hover
        ? seamPartner(pieces as PatternPiece[], {
            pieceId: hover.pieceId,
            edgeName: hover.edgeName,
          })
        : null,
    [hover, pieces]
  );
  const selectedPartner = useMemo(
    () =>
      selected
        ? seamPartner(pieces as PatternPiece[], {
            pieceId: selected.pieceId,
            edgeName: selected.edgeName,
          })
        : null,
    [selected, pieces]
  );

  // Memoize selected partner piece name for display to avoid repeated .find() in JSX
  const selectedPartnerPieceName = useMemo(
    () =>
      selectedPartner ? (pieces.find((p) => p.id === selectedPartner.pieceId)?.name ?? "") : "",
    [selectedPartner, pieces]
  );

  /** Отклик родителю: какое ребро выбрано. */
  useEffect(() => {
    onEdgeSelect?.(selected);
  }, [onEdgeSelect, selected]);

  /**
   * Радиус невидимой мишени ручки, миллиметры.
   *
   * Захват ручки должен быть таким же удобным, как захват шва: пять
   * экранных пикселей, переведённые в миллиметры чертежа.
   * На touch-устройствах делаем мишень 44px (WCAG minimum touch target) для удобства пальца.
   */
  const isTouchDevice =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;
  const handleGrabRadiusPx = isTouchDevice ? 22 : PICK_TOLERANCE_PX; // 22px радиус = 44px диаметр (WCAG)
  const handleGrabRadiusMm = handleGrabRadiusPx / Math.max(zoomView.scale, 0.0001);

  /**
   * Клавиатурная навигация по ручкам.
   *
   * Tab — переключение фокуса между ручками.
   * Стрелки — перемещение выбранной ручки (в режиме фокуса ручки).
   * Enter/Space — подтверждение позиции.
   * Escape — отмена/снятие фокуса.
   */
  const [focusedHandleIndex, setFocusedHandleIndex] = useState<number | null>(null);
  const allHandles = useMemo(() => {
    const result: EditHandle[] = [];
    for (const handle of handles) {
      const piece = pieces.find((p) => p.id === handle.pieceId);
      if (piece) result.push(handle);
    }
    return result;
  }, [handles, pieces]);

  // Клавиатурные сокращения для ручек.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) {
        return;
      }

      // Если есть фокус на ручке — обрабатываем стрелки для перемещения
      if (focusedHandleIndex !== null && focusedHandleIndex < allHandles.length) {
        const handle = allHandles[focusedHandleIndex];
        const MOVE_STEP_MM = event.shiftKey ? 10 : 1; // мм за нажатие, Shift = быстрее

        switch (event.key) {
          case "ArrowLeft":
            event.preventDefault();
            onHandleDrag?.(handle.id, { x: handle.point.x - MOVE_STEP_MM, y: handle.point.y });
            break;
          case "ArrowRight":
            event.preventDefault();
            onHandleDrag?.(handle.id, { x: handle.point.x + MOVE_STEP_MM, y: handle.point.y });
            break;
          case "ArrowUp":
            event.preventDefault();
            onHandleDrag?.(handle.id, { x: handle.point.x, y: handle.point.y + MOVE_STEP_MM });
            break;
          case "ArrowDown":
            event.preventDefault();
            onHandleDrag?.(handle.id, { x: handle.point.x, y: handle.point.y - MOVE_STEP_MM });
            break;
          case "Enter":
          case " ":
            event.preventDefault();
            setFocusedHandleIndex(null); // подтверждаем и снимаем фокус
            break;
          case "Escape":
            event.preventDefault();
            setFocusedHandleIndex(null); // отмена
            break;
          case "Tab": {
            // Tab переключает фокус на следующую ручку
            event.preventDefault();
            const nextIndex = (focusedHandleIndex + 1) % allHandles.length;
            setFocusedHandleIndex(nextIndex);
            break;
          }
        }
        return;
      }

      // Если фокуса на ручке нет — Tab входит в режим ручек
      if (event.key === "Tab" && allHandles.length > 0) {
        event.preventDefault();
        setFocusedHandleIndex(0);
        return;
      }

      // Escape снимает фокус с ручки
      if (event.key === "Escape" && focusedHandleIndex !== null) {
        event.preventDefault();
        setFocusedHandleIndex(null);
        return;
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [focusedHandleIndex, allHandles, onHandleDrag]);

  /**
   * Захват ручки.
   *
   * Указатель «захватывается» точкой: дальше события идут этой же точке,
   * поэтому перетаскивание не прерывается, когда курсор уходит с ручки.
   */
  const startHandleDrag = useCallback(
    (event: ReactPointerEvent<SVGGElement>, handle: EditHandle) => {
      event.stopPropagation();
      const target = event.currentTarget;
      target.setPointerCapture?.(event.pointerId);
      setDrag({
        id: handle.id,
        pieceId: handle.pieceId,
        point: handle.point,
        startX: event.clientX,
        startY: event.clientY,
      });
    },
    []
  );

  /** Движение ручки: показываем призрак, геометрию не трогаем. */
  const moveHandleDrag = useCallback(
    (event: ReactPointerEvent<SVGGElement>) => {
      setDrag((current) => {
        if (!current) return current;
        const core = corePoint(event.clientX, event.clientY);
        if (!core) return current;
        const item = view.items.find((entry) => entry.piece.id === current.pieceId);
        if (!item) return current;
        return {
          ...current,
          point: { x: core.x - item.offset.x, y: core.y - item.offset.y },
        };
      });
    },
    [corePoint, view.items]
  );

  /** Отпускание ручки: параметр пересчитает родитель. */
  const endHandleDrag = useCallback(
    (event: ReactPointerEvent<SVGGElement>) => {
      const current = drag;
      setDrag(null);
      if (!current) return;
      event.stopPropagation();
      // Клик без движения ничего не меняет: человек просто посмотрел на ручку.
      const moved = Math.hypot(event.clientX - current.startX, event.clientY - current.startY);
      if (moved <= 3) return;
      const core = corePoint(event.clientX, event.clientY);
      if (!core) return;
      const item = view.items.find((entry) => entry.piece.id === current.pieceId);
      if (!item) return;
      onHandleDrag?.(current.id, { x: core.x - item.offset.x, y: core.y - item.offset.y });
    },
    [corePoint, drag, onHandleDrag, view.items]
  );

  /** Отмена перетаскивания ручки по Escape. */
  const cancelHandleDrag = useCallback(() => {
    setDrag(null);
  }, []);

  /** Клавиатурные сокращения для холста. */
  useEffect(() => {
    const PAN_STEP_PX = 50; // пикселей за нажатие стрелки

    function onKeyDown(event: KeyboardEvent) {
      // Не перехватываем ввод в полях.
      const target = event.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) {
        return;
      }

      switch (event.key) {
        case "Escape":
          if (drag) {
            event.preventDefault();
            cancelHandleDrag();
          }
          break;
        case "+":
        case "=":
          event.preventDefault();
          zoomIn();
          break;
        case "-":
        case "_":
          event.preventDefault();
          zoomOut();
          break;
        case "0":
          event.preventDefault();
          fit();
          break;
        case "f":
        case "F":
          event.preventDefault();
          fit();
          break;
        case "m":
        case "M":
          event.preventDefault();
          setTool((current) => (current === "select" ? "measure" : "select"));
          break;
        case "ArrowLeft":
          event.preventDefault();
          pan(-PAN_STEP_PX, 0);
          break;
        case "ArrowRight":
          event.preventDefault();
          pan(PAN_STEP_PX, 0);
          break;
        case "ArrowUp":
          event.preventDefault();
          pan(0, -PAN_STEP_PX);
          break;
        case "ArrowDown":
          event.preventDefault();
          pan(0, PAN_STEP_PX);
          break;
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drag, cancelHandleDrag, zoomIn, zoomOut, fit, pan]);

  /** Движение указателя: подсветка ребра и пары. */
  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      onPointerMove(event);
      const start = pointerStart.current;
      if (start) {
        // Идёт перетаскивание — чертёж едет, ребро ловить незачем.
        const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y);
        if (moved > 3) {
          setHover(null);
          return;
        }
      }
      if (tool === "measure") {
        setHover(null);
        return;
      }
      setHover(pickAt(event.clientX, event.clientY));
    },
    [onPointerMove, pickAt, tool]
  );

  /** Нажатие: запоминаем точку, чтобы отличить клик от перетаскивания. */
  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      pointerStart.current = { x: event.clientX, y: event.clientY };
      onPointerDown(event);
    },
    [onPointerDown]
  );

  /** Отпускание: клик выбирает ребро или ставит точку рулетки. */
  const handlePointerUp = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      onPointerUp(event);
      const start = pointerStart.current;
      pointerStart.current = null;
      if (!start) return;
      const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y);
      if (moved > 3) return;

      if (tool === "measure") {
        const point = layerPoint(event.clientX, event.clientY);
        if (!point) return;
        setMeasurePoints((current) => (current.length >= 2 ? [point] : [...current, point]));
        return;
      }

      const pick = pickAt(event.clientX, event.clientY);
      setSelected(pick);
    },
    [layerPoint, onPointerUp, pickAt, tool]
  );

  // ======================================================================
  // ОТРИСОВКА
  // ======================================================================

  // Шаг сетки и подписей линейки зависят от масштаба: на телефоне шаг 10 мм
  // сливается в серую пелену и заслоняет контур детали.
  const gridStep = useMemo(() => gridStepMm(zoomView.scale), [zoomView.scale]);
  const rulerStep = useMemo(() => rulerLabelStepMm(zoomView.scale), [zoomView.scale]);

  // Размеры подписей в единицах чертежа: на экране они остаются постоянными.
  const pieceFontMm = fontSizeMm(LABEL_PX.piece, zoomView.scale);
  const dimensionFontMm = fontSizeMm(LABEL_PX.dimension, zoomView.scale);
  const rulerFontMm = fontSizeMm(LABEL_PX.ruler, zoomView.scale);
  const measureFontMm = fontSizeMm(LABEL_PX.measure, zoomView.scale);
  // Точка-ручка: тоже экранный размер, иначе на уменьшенном чертеже её нет.
  // На touch-устройствах делаем ручку крупнее (12 пикселей) для удобства пальца.
  const handleRadiusPx = isTouchDevice ? 12 : HANDLE_PX;
  const handleRadiusMm = fontSizeMm(handleRadiusPx, zoomView.scale);

  // Сетка: линии через весь холст с шагом, подходящим под масштаб.
  const gridLines = useMemo(() => {
    const lines: string[] = [];
    for (let x = 0; x <= view.width; x += gridStep) {
      const px = (x + RULER_MM).toFixed(1);
      lines.push(`M ${px} ${RULER_MM} L ${px} ${(RULER_MM + view.height).toFixed(1)}`);
    }
    for (let y = 0; y <= view.height; y += gridStep) {
      const py = (y + RULER_MM).toFixed(1);
      lines.push(`M ${RULER_MM} ${py} L ${(RULER_MM + view.width).toFixed(1)} ${py}`);
    }
    return lines.join(" ");
  }, [gridStep, view.width, view.height]);

  // Линейки: деления по шагу сетки, подпись — заметно реже.
  const rulerTicks = useMemo(() => {
    const ticks: { x: number; y: number; label?: string; vertical: boolean }[] = [];
    for (let x = 0; x <= view.width; x += gridStep) {
      ticks.push({
        x: x + RULER_MM,
        y: RULER_MM,
        label: x % rulerStep === 0 ? String(x) : undefined,
        vertical: false,
      });
    }
    for (let y = 0; y <= view.height; y += gridStep) {
      ticks.push({
        x: RULER_MM,
        y: y + RULER_MM,
        label: y % rulerStep === 0 ? String(y) : undefined,
        vertical: true,
      });
    }
    return ticks;
  }, [gridStep, rulerStep, view.width, view.height]);

  // Границы листов печати поверх чертежа.
  const tileOverlay = useMemo(() => {
    const lines: string[] = [];
    for (let col = 0; col <= view.grid.cols; col += 1) {
      const x = PADDING_MM + col * view.grid.tileW;
      lines.push(
        `M ${x.toFixed(1)} ${PADDING_MM} L ${x.toFixed(1)} ${(PADDING_MM + view.grid.height).toFixed(1)}`
      );
    }
    for (let row = 0; row <= view.grid.rows; row += 1) {
      const y = PADDING_MM + row * view.grid.tileH;
      lines.push(
        `M ${PADDING_MM} ${y.toFixed(1)} L ${(PADDING_MM + view.grid.width).toFixed(1)} ${y.toFixed(1)}`
      );
    }
    return lines.join(" ");
  }, [view.grid]);

  /** Путь ребра для подсветки. */
  const highlightPaths = useMemo(() => {
    const result: { pieceId: string; d: string; kind: "hover" | "selected" | "partner" }[] = [];
    const add = (pieceId: string, edgeName: string, kind: "hover" | "selected" | "partner") => {
      const piece = pieces.find((item) => item.id === pieceId);
      if (!piece) return;
      const segment = findEdge(piece, edgeName);
      if (!segment) return;
      result.push({ pieceId, d: segmentToPathD(segment), kind });
    };
    if (hover) add(hover.pieceId, hover.edgeName, "hover");
    if (hoverPartner) add(hoverPartner.pieceId, hoverPartner.edgeName, "partner");
    if (selected) add(selected.pieceId, selected.edgeName, "selected");
    if (selectedPartner) add(selectedPartner.pieceId, selectedPartner.edgeName, "partner");
    return result;
  }, [hover, hoverPartner, pieces, selected, selectedPartner]);

  // Рулетка: две точки и расстояние между ними.
  const measure = useMemo(() => {
    if (measurePoints.length < 2) return null;
    const [a, b] = measurePoints;
    const distance = Math.hypot(b.x - a.x, b.y - a.y);
    return {
      a,
      b,
      distance,
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
  }, [measurePoints]);

  const viewWidth = view.width + RULER_MM;
  const viewHeight = view.height + RULER_MM;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <button className={btnGhostCls} onClick={zoomOut} aria-label="Отдалить">
          −
        </button>
        <button className={btnGhostCls} onClick={zoomIn} aria-label="Приблизить">
          +
        </button>
        <button className={btnGhostCls} onClick={fit}>
          Показать целиком
        </button>
        <button
          className={btnGhostCls}
          onClick={() => setTool((current) => (current === "select" ? "measure" : "select"))}
          aria-pressed={tool === "measure"}
        >
          {tool === "measure" ? "Рулетка: включена" : "Рулетка"}
        </button>
        {onModeChange && (
          <span className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              className={btnGhostCls}
              aria-pressed={mode === "pieces"}
              onClick={() => onModeChange("pieces")}
            >
              Детали отдельно
            </button>
            <button
              type="button"
              className={btnGhostCls}
              aria-pressed={mode === "sheets"}
              onClick={() => onModeChange("sheets")}
            >
              Листы: встык, без наложений
            </button>
          </span>
        )}
        {showDimensions && onDimensionLevelChange && (
          <span className="flex flex-wrap items-center gap-1 text-xs text-ink-3">
            <span>Размеры:</span>
            {(["bounds", "edges", "all"] as const).map((level) => (
              <button
                key={level}
                type="button"
                className={btnGhostCls}
                aria-pressed={dimensionLevel === level}
                onClick={() => onDimensionLevelChange(level)}
              >
                {DIMENSION_LEVEL_LABELS[level]}
              </button>
            ))}
          </span>
        )}
        <span className="text-xs text-ink-3">{`Сетка ${gridStep} мм`}</span>
        <span className="text-xs text-ink-3">
          {tool === "measure"
            ? "Клик по двум точкам — расстояние между ними"
            : "Колесо или два пальца — масштаб, тянутая кнопка — сдвиг, клик по шву — его пара"}
        </span>
      </div>

      <div
        ref={containerRef}
        className="relative h-[70vh] overflow-hidden rounded-plate border border-hair bg-paper-hi"
        style={{ cursor: tool === "measure" ? "crosshair" : "grab", touchAction: "none" }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => setHover(null)}
      >
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            transform,
            transformOrigin: "0 0",
          }}
        >
          {mode === "sheets" ? (
            <SheetCanvas
              pieces={pieces as PatternPiece[]}
              showAllowance={showAllowance}
              showDimensions={showDimensions}
              highlightPieces={highlightPieces}
              onSize={handleSheetSize}
              focusPieceId={focusPieceId}
              focusOn={focusOn}
            />
          ) : (
            <svg
              width={viewWidth}
              height={viewHeight}
              viewBox={`0 0 ${viewWidth.toFixed(1)} ${viewHeight.toFixed(1)}`}
              role="img"
              aria-label="Чертёж выкройки"
            >
              <rect x="0" y="0" width={viewWidth} height={viewHeight} fill="var(--paper)" />

              <g id="grid" stroke="var(--hair-2)" strokeWidth={STROKE_PX.grid} fill="none">
                <path d={gridLines} vectorEffect="non-scaling-stroke" />
              </g>

              <g
                id="content"
                transform={`translate(${RULER_MM} ${(RULER_MM + view.height).toFixed(1)}) scale(1 -1)`}
              >
                {view.items.map((item) => {
                  const highlighted = highlightPieces.includes(item.piece.id);
                  return (
                    <g key={item.piece.id} transform={item.transform}>
                      {showAllowance && item.paths.allowance && (
                        <path
                          d={item.paths.allowance}
                          fill="none"
                          stroke="var(--ink-3)"
                          strokeWidth={STROKE_PX.allowance}
                          strokeDasharray="4 3"
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                      {highlighted && (
                        <path
                          d={item.paths.outline}
                          fill="none"
                          stroke="var(--thread)"
                          strokeWidth={STROKE_PX.selected}
                          strokeLinejoin="round"
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                      <path
                        d={item.paths.outline}
                        fill="none"
                        stroke="var(--ink)"
                        strokeWidth={STROKE_PX.outline}
                        vectorEffect="non-scaling-stroke"
                      />
                      <path
                        d={item.paths.notches}
                        fill="none"
                        stroke="var(--ink)"
                        strokeWidth={STROKE_PX.notch}
                        vectorEffect="non-scaling-stroke"
                      />
                      {item.paths.fold && (
                        <path
                          d={item.paths.fold}
                          fill="none"
                          stroke="var(--ink-2)"
                          strokeWidth={STROKE_PX.fold}
                          strokeDasharray="6 2 2 2"
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                      <path
                        d={item.paths.grain}
                        fill="none"
                        stroke="var(--thread)"
                        strokeWidth={STROKE_PX.grain}
                        vectorEffect="non-scaling-stroke"
                      />
                      {handles
                        .filter((handle) => handle.pieceId === item.piece.id)
                        .map((handle, _index) => {
                          const handleGlobalIndex = allHandles.findIndex((h) => h.id === handle.id);
                          const isFocused = focusedHandleIndex === handleGlobalIndex;
                          const isDragging = drag?.id === handle.id;

                          return (
                            <g
                              key={handle.id}
                              style={{ cursor: "grab" }}
                              onPointerDown={(event) => startHandleDrag(event, handle)}
                              onPointerMove={moveHandleDrag}
                              onPointerUp={endHandleDrag}
                              onPointerCancel={endHandleDrag}
                              // Клавиатурный фокус для ручек
                              tabIndex={0}
                              onFocus={() => setFocusedHandleIndex(handleGlobalIndex)}
                              onBlur={() => setFocusedHandleIndex(null)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  setFocusedHandleIndex(null);
                                } else if (e.key === "Escape") {
                                  e.preventDefault();
                                  setFocusedHandleIndex(null);
                                } else if (e.key === "Tab") {
                                  e.preventDefault();
                                  const nextIndex = (handleGlobalIndex + 1) % allHandles.length;
                                  setFocusedHandleIndex(nextIndex);
                                }
                              }}
                            >
                              {/* Невидимая мишень: ручка должна попадать под курсор
                                  так же надёжно, как шов. На touch — 44px (WCAG), на мыши — 5px. */}
                              <circle
                                cx={handle.point.x}
                                cy={handle.point.y}
                                r={handleGrabRadiusMm}
                                fill="transparent"
                              />
                              <circle
                                cx={handle.point.x}
                                cy={handle.point.y}
                                r={handleRadiusMm}
                                fill="var(--thread)"
                                stroke={isFocused ? "var(--accent)" : "var(--paper)"}
                                strokeWidth={
                                  isFocused ? STROKE_PX.highlight * 2 : STROKE_PX.highlight
                                }
                                vectorEffect="non-scaling-stroke"
                              />
                              {/* Индикатор фокуса: кольцо вокруг ручки */}
                              {isFocused && (
                                <circle
                                  cx={handle.point.x}
                                  cy={handle.point.y}
                                  r={handleRadiusMm + 3 / Math.max(zoomView.scale, 0.0001)}
                                  fill="none"
                                  stroke="var(--accent)"
                                  strokeWidth={2 / Math.max(zoomView.scale, 0.0001)}
                                  strokeDasharray="3 2"
                                  vectorEffect="non-scaling-stroke"
                                />
                              )}
                              {isDragging && (
                                <circle
                                  cx={drag.point.x}
                                  cy={drag.point.y}
                                  r={handleRadiusMm}
                                  fill="none"
                                  stroke="var(--thread)"
                                  strokeWidth={STROKE_PX.grain}
                                  strokeDasharray="1.5 1"
                                  vectorEffect="non-scaling-stroke"
                                />
                              )}
                            </g>
                          );
                        })}
                    </g>
                  );
                })}

                {view.dimensions.length > 0 && (
                  <g id="dimensions" color="var(--ink-2)">
                    <path
                      d={view.dimensionPath}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={STROKE_PX.dimension}
                      vectorEffect="non-scaling-stroke"
                    />
                    {view.dimensionArcs && (
                      <path
                        d={view.dimensionArcs}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={STROKE_PX.dimensionArc}
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    {view.dimensions.map((dimension, index) => (
                      <g key={`dim-${index}`} transform={dimensionLabelTransform(dimension)}>
                        <text
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fill="currentColor"
                          fontSize={dimensionFontMm}
                        >
                          {dimension.text}
                        </text>
                      </g>
                    ))}
                  </g>
                )}

                {showTileOverlay && (
                  <g
                    id="tile-overlay"
                    stroke="var(--thread)"
                    strokeWidth={STROKE_PX.tile}
                    fill="none"
                  >
                    <path d={tileOverlay} vectorEffect="non-scaling-stroke" />
                  </g>
                )}

                {highlightPaths.length > 0 && (
                  <g id="edge-highlight" fill="none" strokeLinecap="round">
                    {highlightPaths.map((path, index) => (
                      <path
                        key={`${path.pieceId}-${path.kind}-${index}`}
                        d={path.d}
                        stroke={path.kind === "partner" ? "var(--thread)" : "var(--ink)"}
                        strokeWidth={
                          path.kind === "selected" ? STROKE_PX.selected : STROKE_PX.highlight
                        }
                        strokeDasharray={path.kind === "partner" ? "6 2" : undefined}
                        opacity={path.kind === "hover" ? 0.6 : 1}
                        vectorEffect="non-scaling-stroke"
                      />
                    ))}
                  </g>
                )}
              </g>

              <g
                id="labels"
                fill="var(--ink-2)"
                fontSize={pieceFontMm}
                fontFamily="var(--font-golos), sans-serif"
              >
                {view.items.map((item) => (
                  <text
                    key={`${item.piece.id}-label`}
                    x={item.label.x + RULER_MM}
                    y={viewHeight - item.label.y}
                  >
                    {pieceLabel(item.piece)}
                  </text>
                ))}
              </g>

              {measure && (
                <g id="measure" fill="var(--ink)" stroke="var(--thread)" fontSize={measureFontMm}>
                  <line
                    x1={measure.a.x}
                    y1={measure.a.y}
                    x2={measure.b.x}
                    y2={measure.b.y}
                    strokeWidth={STROKE_PX.measure}
                    strokeDasharray="4 2"
                    vectorEffect="non-scaling-stroke"
                  />
                  <circle
                    cx={measure.a.x}
                    cy={measure.a.y}
                    r={fontSizeMm(5, zoomView.scale)}
                    stroke="none"
                  />
                  <circle
                    cx={measure.b.x}
                    cy={measure.b.y}
                    r={fontSizeMm(5, zoomView.scale)}
                    stroke="none"
                  />
                  <text
                    x={measure.mid.x}
                    y={measure.mid.y - 3}
                    textAnchor="middle"
                    stroke="none"
                    fill="var(--ink)"
                  >
                    {`${measure.distance.toFixed(1)} мм`}
                  </text>
                </g>
              )}

              <g
                id="rulers"
                stroke="var(--ink-3)"
                strokeWidth={STROKE_PX.ruler}
                fill="var(--ink-3)"
              >
                {rulerTicks.map((tick, index) =>
                  tick.vertical ? (
                    <g key={`v-${index}`}>
                      <line
                        x1={tick.x}
                        y1={tick.y}
                        x2={tick.x + (tick.label ? 4 : 2)}
                        y2={tick.y}
                        vectorEffect="non-scaling-stroke"
                      />
                      {tick.label && (
                        <text
                          x={tick.x + 5}
                          y={tick.y + 1.5}
                          fontSize={rulerFontMm}
                          stroke="none"
                          fill="var(--ink-3)"
                        >
                          {tick.label}
                        </text>
                      )}
                    </g>
                  ) : (
                    <g key={`h-${index}`}>
                      <line
                        x1={tick.x}
                        y1={tick.y}
                        x2={tick.x}
                        y2={tick.y + (tick.label ? 4 : 2)}
                        vectorEffect="non-scaling-stroke"
                      />
                      {tick.label && (
                        <text
                          x={tick.x}
                          y={tick.y + 7.5}
                          fontSize={rulerFontMm}
                          stroke="none"
                          fill="var(--ink-3)"
                          textAnchor="middle"
                        >
                          {tick.label}
                        </text>
                      )}
                    </g>
                  )
                )}
              </g>
            </svg>
          )}
        </div>
      </div>

      {selected && (
        <p className="mt-2 text-xs text-ink-3">
          {`Выбран шов «${selected.edgeName || "без имени"}» — ${selected.lengthMm.toFixed(0)} мм.`}
          {selectedPartner
            ? ` Парный шов: деталь «${selectedPartnerPieceName}», ребро «${selectedPartner.edgeName}».`
            : " Парного шва в комплекте нет."}
        </p>
      )}
    </div>
  );
}
