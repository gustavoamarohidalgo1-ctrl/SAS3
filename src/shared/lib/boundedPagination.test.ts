import { describe, expect, it } from "vitest";
import { boundedPage } from "./boundedPagination";

describe("boundedPage", () => {
  it("recorre una ventana sin repetir ni omitir elementos", () => {
    const values = Array.from({ length: 53 }, (_, index) => index);
    const pages = [0, 1, 2].map(
      (page) => boundedPage(values, page, 20).items,
    );
    expect(pages.flat()).toEqual(values);
  });

  it("acota índices y tamaños inválidos", () => {
    expect(boundedPage([1, 2], 99, 1)).toMatchObject({
      items: [2],
      pageIndex: 1,
      hasNext: false,
    });
    expect(() => boundedPage([], 0, 101)).toThrow(RangeError);
  });
});
