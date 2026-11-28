import { expect, test, type Page } from '@playwright/test';
import {
  clearPlanEntries,
  collectPageErrors,
  importPlan,
  resetDatabase,
  seedSampleData,
  setProgramStart,
} from './helpers';

/*
 * Das Wochen-Sheet: ein Tap auf den Wochenkopf des Plans öffnet die Woche zum
 * Lesen. Die Beispieldaten liefern für den Nordic Curl je Woche eine Regel mit
 * `targetSeconds = 8 + weekNumber * 2` - je Woche ein unterscheidbarer Wert
 * (W2 → 12 s, W5 → 18 s). Daran lässt sich prüfen, dass ‹ › wirklich die Woche
 * wechselt und nicht nur den Titel.
 *
 * Gerechnet wird relativ zu heute: die Tests laufen am echten Datum.
 */

/** Ein lokaler Tag als `YYYY-MM-DD`, `offsetDays` von heute aus, im Browser gerechnet. */
async function localDay(page: Page, offsetDays = 0, mondayOfWeek = false) {
  return page.evaluate(
    ({ offset, monday }) => {
      const now = new Date();

      if (monday) {
        now.setDate(now.getDate() - ((now.getDay() + 6) % 7));
      }

      now.setDate(now.getDate() + offset);

      const month = `${now.getMonth() + 1}`.padStart(2, '0');
      const day = `${now.getDate()}`.padStart(2, '0');

      return `${now.getFullYear()}-${month}-${day}`;
    },
    { offset: offsetDays, monday: mondayOfWeek },
  );
}

/** Öffnet das Wochen-Sheet der laufenden Woche über ihren Kopf im Plan. */
async function openCurrentWeekSheet(page: Page) {
  await page.goto('./');
  await page.waitForTimeout(900);
  await page.locator('[data-timeline-week-head][data-current]').click();
  await expect(page.locator('[data-week-sheet]')).toBeVisible();
}

/** Das Sheet selbst: Titel und Knöpfe stehen in seinem Kopf, der Inhalt im `[data-week-sheet]`. */
function weekSheet(page: Page) {
  return page.locator('[data-sheet]');
}

test.describe('Wochen-Sheet', () => {
  test.beforeEach(async ({ page }) => {
    await resetDatabase(page);
    await seedSampleData(page);
    // Programmwochen ("W2") gibt es nur mit Startdatum: Woche 1 = diese Woche.
    await setProgramStart(page, await localDay(page, 0, true));
    await clearPlanEntries(page);
    await importPlan(page, [
      { date: await localDay(page, 0, true), workout: 'Einheit A' },
      { date: await localDay(page, 3, true), workout: 'Einheit A' },
    ]);
  });

  test('öffnet über den Kopf der laufenden Woche mit Kacheln und Vorgaben', async ({ page }) => {
    const errors = collectPageErrors(page);

    await openCurrentWeekSheet(page);

    const sheet = weekSheet(page);

    await expect(sheet.getByRole('heading', { name: /^W1/ })).toBeVisible();
    await expect(sheet.getByText('diese Woche')).toBeVisible();
    await expect(page.locator('[data-week-tile="strength"]')).toBeVisible();
    await expect(page.locator('[data-week-tile="mobility"]')).toBeVisible();
    await expect(page.locator('[data-week-tile="run"]')).toBeVisible();
    await expect(page.locator('[data-week-tile="stairmaster"]')).toBeVisible();
    await expect(sheet.getByRole('heading', { name: 'Vorgaben W1' })).toBeVisible();
    await expect(sheet.getByRole('heading', { name: 'Einheit A' })).toBeVisible();
    await expect(sheet.getByText('Nur zum Lesen.', { exact: false })).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('zeigt je Woche die Vorgaben, die der Sessionstart schreiben würde', async ({ page }) => {
    const errors = collectPageErrors(page);

    await openCurrentWeekSheet(page);

    const sheet = weekSheet(page);

    // Das Workout steht da, mit der überschriebenen Übung.
    await expect(sheet.getByRole('heading', { name: 'Einheit A' })).toBeVisible();
    await expect(sheet.getByText('Nordic Curl Iso').first()).toBeVisible();

    await sheet.getByRole('button', { name: 'Nächste Woche' }).click();
    await expect(sheet.getByRole('heading', { name: 'Vorgaben W2' })).toBeVisible();
    await expect(sheet.getByText('3 × 12 s', { exact: false }).first()).toBeVisible();

    for (let step = 0; step < 3; step += 1) {
      await sheet.getByRole('button', { name: 'Nächste Woche' }).click();
    }

    await expect(sheet.getByRole('heading', { name: 'Vorgaben W5' })).toBeVisible();
    await expect(sheet.getByText('3 × 18 s', { exact: false }).first()).toBeVisible();
    await expect(sheet.getByText('3 × 12 s', { exact: false })).toHaveCount(0);

    // Die Regel überschreibt die Sekunden - die Zeile trägt das Abzeichen ihrer Woche.
    await expect(sheet.locator('[data-rule-badge]').first()).toHaveText('W5');

    expect(errors).toEqual([]);
  });

  test('kennzeichnet eine Deload-Woche und zeigt weniger Sätze', async ({ page }) => {
    const errors = collectPageErrors(page);

    await page.goto('./#/programs/manage');
    await page.waitForTimeout(1200);

    await page.getByRole('button', { name: 'Woche 2 umbenennen' }).click();
    await page.waitForTimeout(400);
    await page.getByLabel('Art der Woche').selectOption('deload');
    await page.getByRole('button', { name: 'Speichern' }).first().click();
    await page.waitForTimeout(900);

    // Weniger Sätze für genau diese Woche - die Reduktion von Hand, als Regel in W2.
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('gym-book-db');

          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const database = open.result;
            const tx = database.transaction(['programWeeks', 'progressionRules'], 'readwrite');
            const weeks = tx.objectStore('programWeeks').getAll();

            weeks.onsuccess = () => {
              const weekTwo = (weeks.result as { id: string; weekNumber: number }[]).find(
                (week) => week.weekNumber === 2,
              );
              const rules = tx.objectStore('progressionRules').getAll();

              rules.onsuccess = () => {
                for (const rule of rules.result as { programWeekId: string }[]) {
                  if (rule.programWeekId === weekTwo?.id) {
                    tx.objectStore('progressionRules').put({ ...rule, workSetCount: 2 });
                  }
                }
              };
            };
            tx.oncomplete = () => {
              database.close();
              resolve();
            };
            tx.onerror = () => reject(tx.error);
          };
        }),
    );

    await openCurrentWeekSheet(page);

    const sheet = weekSheet(page);

    await sheet.getByRole('button', { name: 'Nächste Woche' }).click();

    // Die Art steht im Titel - beschreibend, sie ändert keine Zielwerte.
    await expect(sheet.getByRole('heading', { name: /^W2 · Deload/ })).toBeVisible();

    const row = sheet.locator('[data-week-row]').filter({ hasText: 'Nordic Curl Iso' });

    await expect(row.getByText('2 × 12 s', { exact: false })).toBeVisible();
    await expect(row.locator('[data-rule-badge]')).toHaveText('W2');

    expect(errors).toEqual([]);
  });

  test('blättern schreibt keinen Override', async ({ page }) => {
    await openCurrentWeekSheet(page);

    const sheet = weekSheet(page);

    await sheet.getByRole('button', { name: 'Nächste Woche' }).click();
    await sheet.getByRole('button', { name: 'Nächste Woche' }).click();
    await sheet.getByRole('button', { name: 'Vorige Woche' }).click();
    await expect(sheet.getByRole('heading', { name: /^W2/ })).toBeVisible();
    await sheet.getByRole('button', { name: 'Woche schließen' }).click();

    await page.goto('./#/settings');
    await page.waitForTimeout(900);

    await expect(page.getByRole('switch', { name: 'Woche von Hand setzen' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    await expect(page.getByText('Override', { exact: true })).toHaveCount(0);
  });

  test('sagt in der laufenden Woche, dass ein Start die von Hand gesetzte Woche trainiert', async ({
    page,
  }) => {
    await page.goto('./#/settings');
    await page.waitForTimeout(900);
    await page.getByRole('switch', { name: 'Woche von Hand setzen' }).click();
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: 'Override-Woche vor' }).click();
    await page.waitForTimeout(600);
    await expect(page.getByText(/^Override/)).toBeVisible();

    await openCurrentWeekSheet(page);

    await expect(page.locator('[data-week-sheet]')).toContainText('Von Hand auf W2 gesetzt');
    await expect(page.locator('[data-week-sheet]')).toContainText('nicht W1');

    // In einer anderen Woche gilt der Hinweis nicht: er betrifft nur, was ein Start jetzt trainiert.
    await weekSheet(page).getByRole('button', { name: 'Nächste Woche' }).click();
    await expect(weekSheet(page).getByRole('heading', { name: /^W2/ })).toBeVisible();
    await expect(page.locator('[data-week-sheet]')).not.toContainText('Von Hand auf');
  });

  test('klappt die Basiswerte eines Workouts auf', async ({ page }) => {
    await openCurrentWeekSheet(page);

    const block = page.locator('[data-week-prescription]').first();
    const toggle = block.getByRole('button', { name: /weitere wie im Workout/ });
    const rowsBefore = await block.locator('[data-week-row]').count();

    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();

    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(await block.locator('[data-week-row]').count()).toBeGreaterThan(rowsBefore);
  });

  test('stellt die vier Kästen in zwei Spalten, Zahlen einer Reihe auf gleicher Höhe', async ({ page }) => {
    await openCurrentWeekSheet(page);

    const tiles = page.locator('[data-week-tile]');

    await expect(tiles).toHaveCount(4);
    expect(await tiles.evaluateAll((items) => items.map((item) => item.getAttribute('data-week-tile')))).toEqual([
      'strength',
      'mobility',
      'run',
      'stairmaster',
    ]);

    const boxes = await tiles.evaluateAll((items) =>
      items.map((item) => {
        const tile = item.getBoundingClientRect();
        const count = item.querySelector('[data-tile-count]')?.getBoundingClientRect();

        return { x: Math.round(tile.x), y: Math.round(tile.y), countY: count ? Math.round(count.y) : null };
      }),
    );

    // Kraft | Mobility oben, Laufen | Stairmaster unten.
    expect(boxes[0].y).toBe(boxes[1].y);
    expect(boxes[2].y).toBe(boxes[3].y);
    expect(boxes[2].y).toBeGreaterThan(boxes[0].y);
    expect(boxes[0].x).toBe(boxes[2].x);
    // Kraft hat eine Detailzeile (Volumen) oder nicht - die Zahl steht trotzdem gleich hoch.
    expect(boxes[0].countY).not.toBeNull();
    expect(boxes[0].countY).toBe(boxes[1].countY);
    expect(boxes[2].countY).toBe(boxes[3].countY);
  });

  test('läuft bei 320px nicht über, auch mit zweistelligen Zahlen', async ({ page }) => {
    // Zwölf Läufe diese Woche („0 / 12“) und zwölf nächste Woche („12 geplant“).
    const runs = [];

    for (let index = 0; index < 12; index += 1) {
      runs.push({ date: await localDay(page, index % 7, true), run: { title: `Beispiel-Lauf ${index + 1}` } });
      runs.push({ date: await localDay(page, 7 + (index % 7), true), run: { title: `Beispiel-Lauf ${index + 1}` } });
    }

    await importPlan(page, runs);
    await page.setViewportSize({ width: 320, height: 700 });
    await openCurrentWeekSheet(page);

    const measure = () =>
      page.evaluate(() => {
        const tile = document.querySelector('[data-week-tile]');
        const grid = tile?.parentElement;
        const root = document.querySelector('[data-week-sheet]');
        const counts = [...document.querySelectorAll<HTMLElement>('[data-tile-count]')];
        const titles = [...document.querySelectorAll<HTMLElement>('[data-week-tile] > p:first-child')];

        return {
          titles: titles.map((title) => {
            const box = title.parentElement as HTMLElement;
            const style = getComputedStyle(box);
            const inner = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);

            return { text: title.textContent, over: title.scrollWidth - inner };
          }),
          grid: grid ? grid.scrollWidth - grid.clientWidth : null,
          root: root ? root.scrollWidth - root.clientWidth : null,
          counts: counts.map((count) => {
            const box = count.parentElement as HTMLElement;
            const style = getComputedStyle(box);
            const inner = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);

            return { text: count.textContent, over: count.scrollWidth - inner, lines: Math.round(count.offsetHeight / parseFloat(getComputedStyle(count).lineHeight)) };
          }),
        };
      });

    let result = await measure();

    expect(result.grid).not.toBeNull();
    expect(result.grid).toBeLessThanOrEqual(0);
    expect(result.root).toBeLessThanOrEqual(0);
    expect(result.counts.map((count) => count.text)).toContain('0 / 12');
    expect(result.titles.map((title) => title.text)).toContain('Stairmaster');
    for (const title of result.titles) {
      expect(title.over, title.text ?? '').toBeLessThanOrEqual(0);
    }
    for (const count of result.counts) {
      expect(count.over, count.text ?? '').toBeLessThanOrEqual(0);
      expect(count.lines, count.text ?? '').toBe(1);
    }

    // Erledigte Läufe lassen sich hier nicht billig anlegen: die breiteste
    // laufende Zählung wird deshalb in den echten Kasten geschrieben und gemessen.
    await page.locator('[data-week-tile="run"] [data-tile-count]').evaluate((count) => {
      count.textContent = '10 / 12';
    });
    result = await measure();
    expect(result.counts.find((count) => count.text === '10 / 12')?.over).toBeLessThanOrEqual(0);

    await weekSheet(page).getByRole('button', { name: 'Nächste Woche' }).click();
    await expect(page.locator('[data-week-tile="run"] [data-tile-count]')).toHaveText('12 geplant');
    result = await measure();
    for (const count of result.counts) {
      expect(count.over, count.text ?? '').toBeLessThanOrEqual(0);
      expect(count.lines, count.text ?? '').toBe(1);
    }
  });
});
