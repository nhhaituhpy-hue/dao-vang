import { expect, type Page, type TestInfo } from '@playwright/test';
import { SAVE_KEY, sanitizeSave, type SaveData } from '../../src/core/settings';
import { designPoint, hideDebugLayer, waitOverlay, waitScene } from './helpers';

export const save = (page: Page): Promise<SaveData> => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}'), SAVE_KEY);

export async function seed(page: Page, prepare: (data: SaveData) => void): Promise<void> {
  const data = sanitizeSave(null);
  prepare(data);
  await page.addInitScript(([key, text]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, text);
  }, [SAVE_KEY, JSON.stringify(data)]);
}

export async function click(page: Page, x: number, y: number, touch = false): Promise<void> {
  const point = await designPoint(page, x, y);
  if (touch) await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
}

export async function rotate(page: Page, overlay: string | null = null): Promise<void> {
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 844 });
  await waitOverlay(page, 'rotate');
  await page.keyboard.press('Enter');
  await page.setViewportSize(size);
  await waitOverlay(page, overlay);
}

/** Read the actual Pixi hit areas in screen coordinates, not just the design anchors. */
export async function layout(page: Page, info: TestInfo, name: string, publish = false): Promise<void> {
  await hideDebugLayer(page);
  await page.mouse.move(1, 1);
  await page.waitForTimeout(550);
  const result = await page.evaluate(() => {
    type Node = { visible: boolean; children?: Node[]; hitArea?: DOMRect; text?: string; toGlobal(p: { x: number; y: number }): { x: number; y: number } };
    const errors: string[] = [];
    let controls = 0;
    const visit = (node: Node) => {
      if (!node.visible) return;
      if (node.text && /\{\w+\}/.test(node.text)) errors.push(node.text);
      const area = node.hitArea;
      if (area && area.width > 0 && area.width < 1800) {
        controls++;
        for (const x of [area.x, area.x + area.width]) for (const y of [area.y, area.y + area.height]) {
          const p = node.toGlobal({ x, y });
          if (p.x < -1 || p.x > innerWidth + 1 || p.y < -1 || p.y > innerHeight + 1) errors.push(`${p.x},${p.y}`);
        }
      }
      node.children?.forEach(visit);
    };
    const game = window.__game!.game;
    visit((game.overlay ?? game.scene) as unknown as Node);
    const canvas = document.querySelector('canvas')!;
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    return { errors, controls, lost: gl?.isContextLost() };
  });
  expect(result.lost).toBe(false);
  expect(result.controls).toBeGreaterThan(0);
  expect(result.errors, name).toEqual([]);
  const shots = process.env.CAMPAIGN_SHOTS;
  const path = publish && (shots === '1' || shots?.split(',').includes(name)) ? `docs/media/${name}.jpg` : info.outputPath(`${name}.jpg`);
  await page.screenshot({ path, type: 'jpeg', quality: 88 });
}

export async function openMap(page: Page): Promise<void> {
  await click(page, 960, 880);
  await waitScene(page, 'worlds');
  await click(page, 300, 400);
  await waitScene(page, 'levels');
}

export async function expire(page: Page, overlay = 'result'): Promise<void> {
  await page.evaluate(() => window.__game!.setTime(0.12));
  await waitOverlay(page, overlay);
  await page.waitForTimeout(400);
}
