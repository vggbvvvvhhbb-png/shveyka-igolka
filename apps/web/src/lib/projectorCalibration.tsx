"use client";

import { useState } from "react";
import { btnCls, btnGhostCls, Card } from "@/components/ui";

/**
 * Компонент калибровки проектора.
 *
 * Показывает калибровочный квадрат 100×100 мм с инструкциями.
 * Пользователь проецирует его на поверхность и измеряет линейкой.
 * Если размер не совпадает, показывает коэффициент масштаба для поправки.
 */
export interface ProjectorCalibrationProps {
  /** Ширина экрана проектора в пикселях (если известна). */
  screenWidthPx?: number;
  /** Высота экрана проектора в пикселях (если известна). */
  screenHeightPx?: number;
  /** Колбэк при закрытии. */
  onClose: () => void;
  /** Колбэк при завершении калибровки с коэффициентом. */
  onCalibrated?: (scaleFactor: number) => void;
}

const CALIBRATION_SIZE_MM = 100; // размер калибровочного квадрата в мм

export function ProjectorCalibration({
  screenWidthPx: _screenWidthPx,
  screenHeightPx: _screenHeightPx,
  onClose,
  onCalibrated,
}: ProjectorCalibrationProps) {
  const [step, setStep] = useState<"intro" | "project" | "measure" | "result">("intro");
  const [measuredMm, setMeasuredMm] = useState<number | null>(null);
  const [scaleFactor, setScaleFactor] = useState<number | null>(null);

  const handleMeasure = (value: number) => {
    setMeasuredMm(value);
    const factor = CALIBRATION_SIZE_MM / value;
    setScaleFactor(factor);
    setStep("result");
  };

  const handleRetry = () => {
    setMeasuredMm(null);
    setScaleFactor(null);
    setStep("measure");
  };

  if (step === "intro") {
    return (
      <Card title="Калибровка проектора" className="max-w-md">
        <div className="space-y-4">
          <div className="rounded-plate border border-gold bg-gold-wash p-3">
            <p className="text-sm font-semibold text-ink">Зачем это нужно</p>
            <p className="text-sm text-ink-2 mt-1">
              Проекторы часто искажают масштаб. Без калибровки выкройка может напечататься
              не в натуральную величину, и детали не сошвутся.
            </p>
          </div>

          <ol className="space-y-2 text-sm text-ink-2">
            <li className="flex gap-2"><span className="flex-shrink-0 w-5 h-5 rounded-full bg-gold text-paper flex items-center justify-center text-xs font-bold">1</span> Включите проектор и направьте его на ровную поверхность (стол, пол, стена).</li>
            <li className="flex gap-2"><span className="flex-shrink-0 w-5 h-5 rounded-full bg-gold text-paper flex items-center justify-center text-xs font-bold">2</span> Убедитесь, что проекция не искажена (кинематографический режим выкл, трапеция 0).</li>
            <li className="flex gap-2"><span className="flex-shrink-0 w-5 h-5 rounded-full bg-gold text-paper flex items-center justify-center text-xs font-bold">3</span> Нажмите «Показать квадрат» — появится квадрат 100×100 мм.</li>
            <li className="flex gap-2"><span className="flex-shrink-0 w-5 h-5 rounded-full bg-gold text-paper flex items-center justify-center text-xs font-bold">4</span> Измерьте его линейкой по горизонтали и вертикали.</li>
            <li className="flex gap-2"><span className="flex-shrink-0 w-5 h-5 rounded-full bg-gold text-paper flex items-center justify-center text-xs font-bold">5</span> Введите измеренные значения — мы вычислим коэффициент масштаба.</li>
          </ol>

          <div className="flex gap-2">
            <button className={btnCls} onClick={() => setStep("project")}>
              Показать калибровочный квадрат
            </button>
            <button className={btnGhostCls} onClick={onClose}>
              Отмена
            </button>
          </div>
        </div>
      </Card>
    );
  }

  if (step === "project") {
    // Рендерим SVG с калибровочным квадратом 100×100 мм в натуральную величину.
    // Размер в пикселях зависит от DPI экрана. Используем CSS mm.
    return (
      <Card title="Калибровочный квадрат" className="max-w-md">
        <div className="space-y-4">
          <p className="text-sm text-ink-2">
            Проецируйте этот квадрат на поверхность. Он должен быть ровно 100×100 мм.
          </p>

          <div className="flex justify-center">
            <svg
              width="100mm"
              height="100mm"
              viewBox="0 0 100 100"
              style={{ border: "2px solid var(--ink)", background: "var(--paper)" }}
            >
              <rect x="0" y="0" width="100" height="100" fill="none" stroke="var(--ink)" strokeWidth="1" />
              <line x1="50" y1="0" x2="50" y2="100" stroke="var(--ink)" strokeWidth="0.5" strokeDasharray="2 2" />
              <line x1="0" y1="50" x2="100" y2="50" stroke="var(--ink)" strokeWidth="0.5" strokeDasharray="2 2" />
              <text x="50" y="45" textAnchor="middle" fontSize="8" fill="var(--ink)" fontFamily="monospace">100 мм</text>
              <text x="50" y="55" textAnchor="middle" fontSize="8" fill="var(--ink)" fontFamily="monospace">100 мм</text>
            </svg>
          </div>

          <p className="text-xs text-ink-3">
            Если квадрат не виден целиком — уменьшите масштаб браузера (Ctrl/Cmd + колесо).
          </p>

          <div className="flex gap-2">
            <button className={btnCls} onClick={() => setStep("measure")}>
              Измерил, перейти к вводу
            </button>
            <button className={btnGhostCls} onClick={() => setStep("intro")}>
              Назад
            </button>
          </div>
        </div>
      </Card>
    );
  }

  if (step === "measure") {
    return (
      <Card title="Ввод измерений" className="max-w-md">
        <div className="space-y-4">
          <p className="text-sm text-ink-2">
            Измерьте калибровочный квадрат линейкой и введите значения в миллиметрах.
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-sm font-medium text-ink-2">Ширина (горизонталь)</span>
              <input
                type="number"
                step="0.1"
                min="50"
                max="150"
                placeholder="Напр. 98.5"
                className="w-full rounded-plate border border-hair-2 bg-paper-hi px-3 py-2 text-ink"
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (!isNaN(val)) setMeasuredMm(val);
                }}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-ink-2">Высота (вертикаль)</span>
              <input
                type="number"
                step="0.1"
                min="50"
                max="150"
                placeholder="Напр. 101.2"
                className="w-full rounded-plate border border-hair-2 bg-paper-hi px-3 py-2 text-ink"
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (!isNaN(val)) setMeasuredMm(val);
                }}
              />
            </label>
          </div>

          <p className="text-xs text-ink-3">
            Введите среднее значение ширины и высоты, или одно из них, если квадрат квадратный.
          </p>

          <div className="flex gap-2">
            <button className={btnCls} onClick={() => handleMeasure(measuredMm!)} disabled={!measuredMm}>
              Вычислить коэффициент
            </button>
            <button className={btnGhostCls} onClick={() => setStep("project")}>
              Назад к квадрату
            </button>
          </div>
        </div>
      </Card>
    );
  }

  // step === "result"
  return (
    <Card title="Результат калибровки" className="max-w-md">
      <div className="space-y-4">
        <div className="rounded-plate border border-gold bg-gold-wash p-3">
          <p className="text-sm font-semibold text-ink">Коэффициент масштаба: <span className="font-mono text-lg">{scaleFactor!.toFixed(4)}</span></p>
          <p className="text-xs text-ink-2 mt-1">
            При печати на проекторе умножайте размеры на этот коэффициент,
            или установите масштаб проекта в {Math.round(scaleFactor! * 100)}%.
          </p>
        </div>

        <div className="grid gap-2 text-sm">
          <div className="flex justify-between">
            <span className="text-ink-3">Эталон:</span>
            <span className="font-mono">{CALIBRATION_SIZE_MM} мм</span>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-3">Измерено:</span>
            <span className="font-mono">{measuredMm!.toFixed(1)} мм</span>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-3">Погрешность:</span>
            <span className="font-mono {Math.abs(1 - scaleFactor!) > 0.02 ? 'text-thread' : 'text-green'}">
              {((1 - scaleFactor!) * 100).toFixed(1)}%
            </span>
          </div>
        </div>

        {Math.abs(1 - scaleFactor!) > 0.05 && (
          <div className="rounded-plate border border-thread bg-thread-wash p-3">
            <p className="text-sm font-semibold text-thread">⚠ Большая погрешность</p>
            <p className="text-sm text-thread mt-1">
              Разница больше 5%. Проверьте, что проектор не искажает геометрию (трапеция, кинескоп).
              Попробуйте переместить проектор или изменить расстояние до экрана.
            </p>
          </div>
        )}

        <div className="flex gap-2">
          <button className={btnCls} onClick={() => {
            onCalibrated?.(scaleFactor!);
            onClose();
          }}>
            Применить и закрыть
          </button>
          <button className={btnGhostCls} onClick={handleRetry}>
            Измерить снова
          </button>
        </div>
      </div>
    </Card>
  );
}