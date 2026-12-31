// Compares pictures of the screen. The browser unpacks them, so no library is needed for that.
import type { Browser, Page } from 'playwright-core';

export interface Seen {
  /** Not even a word could be made of the pixels that have another colour than the rest. */
  empty: boolean;
  /** The picture in 32 by 32 grey squares. */
  small: number[];
}

export class Eye {
  private constructor(private readonly page: Page) {}

  static async open(browser: Browser): Promise<Eye> {
    // A context of its own, so that nothing of a work is near it.
    return new Eye(await browser.newPage());
  }

  look(png: Buffer): Promise<Seen> {
    return this.page.evaluate(async (data) => {
      const blob = await (await fetch(`data:image/png;base64,${data}`)).blob();
      const picture = await createImageBitmap(blob);
      const draw = (width: number, height: number) => {
        const context = new OffscreenCanvas(width, height).getContext('2d')!;
        context.drawImage(picture, 0, 0, width, height);
        return context.getImageData(0, 0, width, height).data;
      };
      const pixels = draw(picture.width, picture.height);
      const colours = new Map<number, number>();
      for (let i = 0; i < pixels.length; i += 4) {
        const colour =
          ((pixels[i]! >> 3) << 10) | ((pixels[i + 1]! >> 3) << 5) | (pixels[i + 2]! >> 3);
        colours.set(colour, (colours.get(colour) ?? 0) + 1);
      }
      const most = Math.max(...colours.values());
      const squares = draw(32, 32);
      const small: number[] = [];
      for (let i = 0; i < squares.length; i += 4)
        small.push(Math.round((squares[i]! + squares[i + 1]! + squares[i + 2]!) / 3));
      return { empty: pixels.length / 4 - most < 64, small };
    }, png.toString('base64'));
  }

  close(): Promise<void> {
    return this.page.context().close();
  }
}

/** Whether two pictures show nearly the same. */
export const alike = (one: Seen, other: Seen) =>
  one.small.every((grey, index) => Math.abs(grey - other.small[index]!) < 3);
