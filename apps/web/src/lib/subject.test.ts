import { describe, expect, it } from "vitest";

import { resolveSubject, SUBJECT_COOKIE } from "./subject";

/**
 * Анонимный субъект (A12, §10.10).
 *
 * Проверяется главное: два разных посетителя не должны оказаться одним
 * человеком, а один и тот же посетитель — разными.
 */
describe("анонимный субъект", () => {
  it("новому посетителю выдаётся идентификатор и cookie", () => {
    const subject = resolveSubject(new Request("http://localhost/api/studio/run"));
    expect(subject.subjectId).toMatch(/^sub_[0-9a-f-]{36}$/);
    expect(subject.source).toBe("web");
    expect(subject.setCookie).toContain(`${SUBJECT_COOKIE}=${subject.subjectId}`);
    // Идентификатор не должен доставаться скриптам на странице.
    expect(subject.setCookie).toContain("HttpOnly");
  });

  it("тот же посетитель узнаётся по cookie", () => {
    const first = resolveSubject(new Request("http://localhost/api/studio/run"));
    const request = new Request("http://localhost/api/studio/run", {
      headers: { cookie: `${SUBJECT_COOKIE}=${first.subjectId}` },
    });
    const second = resolveSubject(request);
    expect(second.subjectId).toBe(first.subjectId);
    expect(second.setCookie).toBeNull();
  });

  it("подделанная cookie не принимается: выдаётся новый субъект", () => {
    const request = new Request("http://localhost/api/studio/run", {
      headers: { cookie: `${SUBJECT_COOKIE}=sub_not-a-uuid` },
    });
    const subject = resolveSubject(request);
    expect(subject.subjectId).not.toBe("sub_not-a-uuid");
    expect(subject.setCookie).not.toBeNull();
  });

  it("два посетителя без cookie получают разных субъектов", () => {
    const first = resolveSubject(new Request("http://localhost/api/studio/run"));
    const second = resolveSubject(new Request("http://localhost/api/studio/run"));
    expect(first.subjectId).not.toBe(second.subjectId);
  });

  it("бот говорит, кто он, и cookie ему не нужна", () => {
    const request = new Request("http://localhost/api/studio/run", {
      headers: { "x-shveyka-user": "tg:12345" },
    });
    const subject = resolveSubject(request);
    expect(subject.subjectId).toBe("tg:12345");
    expect(subject.source).toBe("bot");
    expect(subject.setCookie).toBeNull();
  });
});
