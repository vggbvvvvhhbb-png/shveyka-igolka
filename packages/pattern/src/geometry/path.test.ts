import { describe, expect, it } from "vitest";
import {
  arcSweep,
  arcSegment,
  bezierSegment,
  lineSegment,
  pathArea,
  pathBBox,
  pathIsClosed,
  pathLength,
  pathSignedArea,
  pointInPath,
  segmentLength,
  segmentPointAt,
} from "./path";

describe("длина сегментов", () => {
  it("считает длину прямой", () => {
    expect(segmentLength(lineSegment({ x: 0, y: 0 }, { x: 3, y: 4 }))).toBe(5);
  });

  it("считает длину дуги по радиусу и углу", () => {
    const arc = arcSegment({ x: 0, y: 0 }, 100, 0, Math.PI / 2);
    expect(segmentLength(arc)).toBeCloseTo((100 * Math.PI) / 2, 6);
  });

  it("считает длину кривой Безье по интегралу, а не по хорде", () => {
    // Полукруг кубической Безье: хорда 200 мм, дуга заметно длиннее.
    const curve = bezierSegment(
      { x: 0, y: 0 },
      { x: 0, y: 55.228 },
      { x: 100, y: 144.772 },
      { x: 200, y: 200 }
    );
    const chord = Math.hypot(200, 200);
    expect(segmentLength(curve)).toBeGreaterThan(chord);
    expect(segmentLength(curve)).toBeLessThan(chord * 1.05);
  });

  it("точка на сегменте делит его по длине", () => {
    const line = lineSegment({ x: 0, y: 0 }, { x: 100, y: 0 });
    expect(segmentPointAt(line, 0.25)).toEqual({ x: 25, y: 0 });
    expect(segmentPointAt(line, 1)).toEqual({ x: 100, y: 0 });
  });
});

describe("замкнутость контура", () => {
  it("замкнутый контур считается замкнутым", () => {
    const square = [
      lineSegment({ x: 0, y: 0 }, { x: 10, y: 0 }),
      lineSegment({ x: 10, y: 0 }, { x: 10, y: 10 }),
      lineSegment({ x: 10, y: 10 }, { x: 0, y: 10 }),
      lineSegment({ x: 0, y: 10 }, { x: 0, y: 0 }),
    ];
    expect(pathIsClosed(square)).toBe(true);
    expect(pathArea(square)).toBeCloseTo(100, 6);
  });

  it("разрыв больше допуска не считается замкнутым", () => {
    const broken = [
      lineSegment({ x: 0, y: 0 }, { x: 10, y: 0 }),
      lineSegment({ x: 10, y: 0 }, { x: 10, y: 10 }),
      lineSegment({ x: 10, y: 10 }, { x: 0, y: 10 }),
      lineSegment({ x: 0, y: 10 }, { x: 0.05, y: 0 }),
    ];
    expect(pathIsClosed(broken)).toBe(false);
  });
});

describe("площадь и габариты", () => {
  it("считает площадь со знаком: обход против часовой стрелки даёт плюс", () => {
    const counterClockwise = [
      lineSegment({ x: 0, y: 0 }, { x: 10, y: 0 }),
      lineSegment({ x: 10, y: 0 }, { x: 10, y: 10 }),
      lineSegment({ x: 10, y: 10 }, { x: 0, y: 10 }),
      lineSegment({ x: 0, y: 10 }, { x: 0, y: 0 }),
    ];
    expect(pathSignedArea(counterClockwise)).toBeGreaterThan(0);
    expect(pathSignedArea([...counterClockwise].reverse())).toBeLessThan(0);
  });

  it("габариты дуги считаются по всей дуге, а не по вершинам", () => {
    const arc = arcSegment({ x: 0, y: 0 }, 100, 0, Math.PI);
    const box = pathBBox([arc]);
    expect(box.minX).toBeCloseTo(-100, 6);
    expect(box.maxX).toBeCloseTo(100, 6);
    expect(box.maxY).toBeCloseTo(100, 6);
  });
});

describe("знак развёртки дуги", () => {
  it("дуга по часовой стрелке имеет отрицательную развёртку", () => {
    const arc = arcSegment({ x: 0, y: 0 }, 100, Math.PI / 2, 0);
    expect(arcSweep(arc)).toBeCloseTo(-Math.PI / 2, 9);
  });

  it("полный круг задаётся равными углами", () => {
    const arc = arcSegment({ x: 0, y: 0 }, 100, 0, 0);
    expect(arcSweep(arc)).toBeCloseTo(Math.PI * 2, 9);
  });
});

describe("длина контура", () => {
  it("складывает длины сегментов", () => {
    const square = [
      lineSegment({ x: 0, y: 0 }, { x: 10, y: 0 }),
      lineSegment({ x: 10, y: 0 }, { x: 10, y: 10 }),
      lineSegment({ x: 10, y: 10 }, { x: 0, y: 10 }),
      lineSegment({ x: 0, y: 10 }, { x: 0, y: 0 }),
    ];
    expect(pathLength(square)).toBeCloseTo(40, 6);
  });
});

describe("точка внутри контура", () => {
  const square = [
    lineSegment({ x: 0, y: 0 }, { x: 10, y: 0 }),
    lineSegment({ x: 10, y: 0 }, { x: 10, y: 10 }),
    lineSegment({ x: 10, y: 10 }, { x: 0, y: 10 }),
    lineSegment({ x: 0, y: 10 }, { x: 0, y: 0 }),
  ];

  it("точка внутри квадрата — внутри", () => {
    expect(pointInPath(square, { x: 5, y: 5 })).toBe(true);
  });

  it("точка снаружи — снаружи", () => {
    expect(pointInPath(square, { x: 15, y: 5 })).toBe(false);
    expect(pointInPath(square, { x: 5, y: -1 })).toBe(false);
  });

  it("направление обхода не важно", () => {
    const backwards = [...square].reverse();
    expect(pointInPath(backwards, { x: 5, y: 5 })).toBe(true);
    expect(pointInPath(backwards, { x: 15, y: 5 })).toBe(false);
  });

  it("контур с вырезом: вырез — это дыра, а не часть детали", () => {
    const notched = [
      lineSegment({ x: 0, y: 0 }, { x: 10, y: 0 }),
      lineSegment({ x: 10, y: 0 }, { x: 10, y: 10 }),
      lineSegment({ x: 10, y: 10 }, { x: 6, y: 10 }),
      lineSegment({ x: 6, y: 10 }, { x: 6, y: 4 }),
      lineSegment({ x: 6, y: 4 }, { x: 4, y: 4 }),
      lineSegment({ x: 4, y: 4 }, { x: 4, y: 10 }),
      lineSegment({ x: 4, y: 10 }, { x: 0, y: 10 }),
      lineSegment({ x: 0, y: 10 }, { x: 0, y: 0 }),
    ];
    expect(pointInPath(notched, { x: 5, y: 2 })).toBe(true);
    expect(pointInPath(notched, { x: 5, y: 7 })).toBe(false);
  });
});
