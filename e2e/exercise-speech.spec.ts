import { expect, test, type Page } from '@playwright/test';
import {
  closeExerciseSheet,
  collectPageErrors,
  openExerciseSheet,
  resetDatabase,
  seedSampleData,
  silentWavBase64,
  tapNowSheetWorkout,
} from './helpers';

/*
 * Übungsinfo vorlesen in einer Krafteinheit.
 *
 * Hörbar ist Audio hier nicht. Geprüft wird über den Lautsprecher-Knopf der
 * Bühne: `data-exercise-speech` ist `playing`, solange die Ansage dieser Übung
 * klingt (die Kennung setzt `sound.ts` erst, wenn die Quelle wirklich
 * startet), sonst `ready`, `pending` oder `missing`. Google wird abgefangen
 * und antwortet mit einer stummen, dekodierbaren WAV von 30 Sekunden - lang
 * genug, dass eine Ansage während des Tests nicht von selbst endet. Der
 * Schlüssel ist ein Platzhalter.
 */
const KEY = 'PLATZHALTER-E2E-0042';
const GOOGLE = 'https://texttospeech.googleapis.com/**';

async function interceptGoogle(page: Page, sent: string[]) {
  const audioContent = silentWavBase64(30);

  await page.route(GOOGLE, async (route) => {
    const body = JSON.parse(route.request().postData() ?? '{}') as { input?: { text?: string } };

    sent.push(body.input?.text ?? '');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ audioContent }),
    });
  });
}

async function saveKey(page: Page) {
  await page.goto('./#/settings');

  const section = page.getByTestId('speech-settings');

  await section.getByLabel('Google-Schlüssel').fill(KEY);
  await section.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(section).toContainText('••••0042');
}

/** Startet „Einheit A“; ein frischer Start öffnet das Sheet auf der ersten Übung. */
async function startSession(page: Page) {
  await page.goto('./');
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Jetzt trainieren' }).click();
  await tapNowSheetWorkout(page, 'Einheit A');
  await page.waitForURL(/#\/session\//);
  await expect(page.locator('[data-sheet]')).toBeVisible();
}

const speaker = (page: Page) => page.locator('[data-sheet] [data-exercise-speech]');

function hide(page: Page) {
  return page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

test.describe('Übungsinfo vorlesen', () => {
  test.beforeEach(async ({ page }) => {
    await resetDatabase(page);
    await seedSampleData(page);
  });

  test('liest beim Start vor, stoppt beim Wechsel und liest jede Übung nur einmal von selbst', async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    const sent: string[] = [];

    await interceptGoogle(page, sent);
    await saveKey(page);
    await startSession(page);

    // Die erste Übung spricht von selbst, sobald ihr Satz erzeugt ist.
    await expect(speaker(page)).toHaveAttribute('data-exercise-speech', 'playing', { timeout: 15_000 });
    expect(sent[0]).toBe(
      'Front Squat. 3 Sätze, je 5 Wiederholungen, 82 Komma 5 Kilo. RPE 7 bis 8. ' +
        'Ellbogen hoch halten. Sauber tief, keine Grind-Reps.',
    );

    // Wechsel zur nächsten Übung: die alte Ansage endet, die neue beginnt.
    await closeExerciseSheet(page);
    await openExerciseSheet(page, 'Bulgarian Split Squat');
    await expect(speaker(page)).toHaveAttribute('data-exercise-speech', 'playing', { timeout: 15_000 });
    expect(sent).toContain(
      'Bulgarian Split Squat. 2 Sätze, je 8 Wiederholungen je Seite, 22 Komma 5 Kilo. ' +
        'Links mit rechts matchen, keine Extra-Sätze. Saubere Balance, gleicher Satzumfang links und rechts.',
    );

    // Zurück zur ersten: keine Ansage von selbst, der Knopf spielt und stoppt sie.
    await closeExerciseSheet(page);
    await openExerciseSheet(page, 'Front Squat');
    await page.waitForTimeout(1500);
    await expect(speaker(page)).toHaveAttribute('data-exercise-speech', 'ready');

    await speaker(page).click();
    await expect(speaker(page)).toHaveAttribute('data-exercise-speech', 'playing');
    await speaker(page).click();
    await expect(speaker(page)).toHaveAttribute('data-exercise-speech', 'ready');

    // Zurück in die Liste: still.
    await speaker(page).click();
    await expect(speaker(page)).toHaveAttribute('data-exercise-speech', 'playing');
    await closeExerciseSheet(page);
    await openExerciseSheet(page, 'Front Squat');
    await expect(speaker(page)).toHaveAttribute('data-exercise-speech', 'ready');

    // App in den Hintergrund: die Ausgabe stoppt.
    await speaker(page).click();
    await expect(speaker(page)).toHaveAttribute('data-exercise-speech', 'playing');
    await hide(page);
    await expect(speaker(page)).toHaveAttribute('data-exercise-speech', 'ready');

    expect(errors).toEqual([]);
  });

  test('mit „Übungsinfo vorlesen“ aus startet nichts von selbst, der Knopf geht weiter', async ({
    page,
  }) => {
    const sent: string[] = [];

    await interceptGoogle(page, sent);
    await saveKey(page);

    const toggle = page.getByRole('switch', { name: 'Übungsinfo vorlesen' });

    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');

    await startSession(page);
    await page.waitForTimeout(2000);

    // Ohne die Einstellung wird auch nichts im Hintergrund erzeugt.
    expect(sent).toEqual([]);
    await expect(speaker(page)).toHaveAttribute('data-exercise-speech', 'missing');

    // Der Knopf erzeugt den fehlenden Satz und spielt ihn.
    await speaker(page).click();
    await expect(speaker(page)).toHaveAttribute('data-exercise-speech', 'playing', { timeout: 15_000 });
    expect(sent).toHaveLength(1);
  });
});
