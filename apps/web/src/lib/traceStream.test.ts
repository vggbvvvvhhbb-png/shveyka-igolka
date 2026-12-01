import { describe, expect, it } from "vitest";
import {
  isBrainstormTraceEvent,
  type BrainstormTraceEvent,
} from "@shveyka/core/pattern/brainstormTrace";
import { extractTraceEvents, readTraceStream } from "./traceStream";

/** Поток из готовых кусков: так выглядит ответ с сервера. */
function streamOf(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
}

describe("поток трассы", () => {
  it("достаёт события из буфера", () => {
    const { events, rest } = extractTraceEvents(
      'data: {"t":"plan","agent":"Конструктор","steps":[]}\n\ndata: {"t":"done","pdfUrl":"/x","pages":2}\n\n'
    );
    expect(events).toHaveLength(2);
    expect(events[0].t).toBe("plan");
    expect(events[1].t).toBe("done");
    expect(rest).toBe("");
  });

  it("оставляет недописанное событие в буфере", () => {
    const { events, rest } = extractTraceEvents('data: {"t":"plan"');
    expect(events).toHaveLength(0);
    expect(rest).toBe('data: {"t":"plan"');
  });

  it("пропускает неразобранную строку", () => {
    const { events } = extractTraceEvents('data: не json\n\ndata: {"t":"plan"}\n\n');
    expect(events).toHaveLength(1);
  });

  it("читает события из потока по мере появления", async () => {
    const seen: string[] = [];
    const events = await readTraceStream(
      streamOf(['data: {"t":"plan"}\n\n', 'data: {"t":"done","pdfUrl":"/x","pages":1}\n\n']),
      (event) => seen.push(event.t)
    );
    expect(seen).toEqual(["plan", "done"]);
    expect(events).toHaveLength(2);
  });

  it("собирает событие, разорванное между кусками", async () => {
    const events = await readTraceStream(
      streamOf(['data: {"t":"pl', 'an","agent":"X","steps":[]}\n\n']),
      () => {}
    );
    expect(events).toHaveLength(1);
    expect(events[0].t).toBe("plan");
  });

  it("достаёт последнее событие без пустой строки в конце", async () => {
    const events = await readTraceStream(
      streamOf(['data: {"t":"done","pdfUrl":"/x","pages":3}']),
      () => {}
    );
    expect(events).toHaveLength(1);
    expect(events[0].t).toBe("done");
  });

  it("не падает на пустом ответе", async () => {
    const events = await readTraceStream(new Response(null), () => {});
    expect(events).toHaveLength(0);
  });
});

describe("поток подбора изделия", () => {
  it("читает кадры подбора и отбрасывает посторонние", () => {
    const { events } = extractTraceEvents<BrainstormTraceEvent>(
      'data: {"t":"status","phase":"thinking"}\n\n' +
        'data: {"t":"plan","agent":"Конструктор","steps":[]}\n\n' +
        'data: {"t":"done","wish":"юбка","ideas":[]}\n\n',
      isBrainstormTraceEvent
    );

    expect(events.map((event) => event.t)).toEqual(["status", "done"]);
  });

  it("читает поток подбора по мере появления", async () => {
    const seen: string[] = [];
    const events = await readTraceStream<BrainstormTraceEvent>(
      streamOf([
        'data: {"t":"status","phase":"thinking"}\n\n',
        'data: {"t":"delta","text":"Юбка-солнце"}\n\n',
        'data: {"t":"done","wish":"юбка","ideas":[]}\n\n',
      ]),
      (event) => seen.push(event.t),
      isBrainstormTraceEvent
    );

    expect(seen).toEqual(["status", "delta", "done"]);
    expect(events).toHaveLength(3);
  });

  it("незнакомый тип события не ломает поток", () => {
    const { events } = extractTraceEvents<BrainstormTraceEvent>(
      'data: {"t":"что-то"}\n\ndata: {"t":"done","wish":"юбка","ideas":[]}\n\n',
      isBrainstormTraceEvent
    );

    expect(events).toHaveLength(1);
    expect(events[0].t).toBe("done");
  });
});
