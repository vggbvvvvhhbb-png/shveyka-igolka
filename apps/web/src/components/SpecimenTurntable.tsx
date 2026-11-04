"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

/**
 * Образец, который медленно поворачивается.
 *
 * Сцена three — отдельный кусок кода: на главной она весит заметно, поэтому
 * подгружается только когда плита подошла к экрану. Пока модель едет, в ячейке
 * лежит плоский постер; когда просим меньше движения, постер и остаётся.
 */

/** Сцена грузится отдельным куском — three не нужен остальным страницам. */
const SpecimenCanvas = dynamic(() => import("@/components/SpecimenCanvas"), { ssr: false });

type SpecimenTurntableProps = {
  /** Плоский постер: он же запасной вариант, если WebGL недоступен. */
  poster: string;
  /** Подпись образца — её читает скринридер, пока нет трёхмерной сцены. */
  alt: string;
  /** Классы обёртки. */
  className?: string;
};

export function SpecimenTurntable({ poster, alt, className }: SpecimenTurntableProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [visible, setVisible] = useState(false);
  const [live, setLive] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(query.matches);

    // Кто просил меньше движения, тот получает плоский образец.
    if (query.matches) return;

    // Подгружать модель заранее — когда плита ещё не дошла до экрана.
    const nearObserver = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setNear(true);
        nearObserver.disconnect();
      },
      { rootMargin: "400px" }
    );
    nearObserver.observe(host);

    // А уехав за край экрана, сцена перестаёт рисовать кадры.
    const viewObserver = new IntersectionObserver(
      (entries) => setVisible(entries.some((entry) => entry.isIntersecting)),
      { rootMargin: "80px" }
    );
    viewObserver.observe(host);

    return () => {
      nearObserver.disconnect();
      viewObserver.disconnect();
    };
  }, []);

  const showCanvas = near && !reduced && !failed;

  return (
    <div ref={hostRef} className={className}>
      {showCanvas && (
        <SpecimenCanvas
          className="specimen-turntable__canvas"
          active={visible}
          onReady={() => setLive(true)}
          onFail={() => setFailed(true)}
        />
      )}
      <img
        src={poster}
        alt={alt}
        className="specimen-turntable__poster"
        data-hidden={live ? "" : undefined}
        loading="lazy"
        decoding="async"
      />
    </div>
  );
}
