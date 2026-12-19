import { expect, test } from '@playwright/test';
import { createMockSerialInitScript } from './mockSerialHarness.js';

const initMockSerial = createMockSerialInitScript();

const DEVICE_OPTS = {
  authorizedDevices: [
    {
      deviceInfo: {
        version: '0.5.3',
        applicationEngineVersion: 1,
        activeAppId: 'personal-assistant',
      },
      capabilities: {
        supportsProvisioning: true,
        supportsDisplayLanguage: true,
        supportsApplications: true,
        supportsInteractiveExamples: true,
        supportsSttDemo: true,
        supportsVoiceCommandsDemo: true,
        supportsCancelCapture: true,
        applicationEngineVersion: 1,
        maxApplicationBytes: 32768,
        hardwareCapabilities: ['display', 'touch', 'microphone', 'speaker', 'storage'],
      },
    },
  ],
};

test.describe('VoiceKit Studio v0.7.1.5 — Commandes vocales strictes (simulateur série)', () => {
  test('Succès -> Rejets (4 échecs matériels + intermédiaire/composé) -> Succès sans nouvel appairage et zéro exec_local_command navigateur', async ({
    page,
  }) => {
    await page.addInitScript(initMockSerial, DEVICE_OPTS);
    await page.goto('/');
    await expect(page.locator('#header-nav')).toBeVisible();

    await page.click('#nav-applications');
    await page.click('[data-app-action="open-voice-commands"]');
    await expect(page.locator('#btn-cmd-speak')).toBeEnabled();

    // 1. SUCCÈS : QUICK-04A « Affiche un écran rouge »
    await page.click('#btn-cmd-speak');
    await expect(page.locator('#btn-cmd-speak')).toBeDisabled();
    await page.evaluate(() => {
      window.__vkTestHarness.emitEvent('stt_result', {
        accepted: true,
        reason: 'OK',
        mode: 'voice_command',
        transcript: 'Affiche un écran rouge',
      });
      window.__vkTestHarness.emitEvent('voice_command_result', {
        transcript: 'Affiche un écran rouge',
        recognized: true,
        command: 'set_screen_color',
        param: 'red',
        executed: true,
        result: 'Écran rouge affiché.',
        error: '',
      });
    });

    const resultPanel = page.locator('#cmd-demo-result');
    await expect(resultPanel).toContainText('« Affiche un écran rouge »');
    await expect(resultPanel).toContainText('set_screen_color');
    await expect(resultPanel).toContainText('red');
    await expect(resultPanel).toContainText('Écran rouge affiché.');
    await expect(page.locator('#btn-cmd-speak')).toBeEnabled();

    // 2. REJETS : les 4 échecs matériels confirmés + cas intermédiaire valide -> final composé
    const rejections = [
      {
        transcript: 'Il est ouvert.',
        error: 'Commande vocale non reconnue.',
        interim: null,
      },
      {
        transcript: 'Ne mets pas de rouge.',
        error: 'Commande vocale non reconnue.',
        interim: null,
      },
      {
        transcript: 'Le ballon est rond.',
        error: 'Commande vocale non reconnue.',
        interim: null,
      },
      {
        transcript: 'Affiche un cercle bleu.',
        error: 'Une seule commande à la fois.',
        interim: 'Affiche un cercle',
      },
    ];

    for (const rej of rejections) {
      await page.click('#btn-cmd-speak');
      await expect(page.locator('#btn-cmd-speak')).toBeDisabled();

      await page.evaluate(({ transcript, error, interim }) => {
        if (interim) {
          window.__vkTestHarness.emitEvent('stt_transcription', {
            text: interim,
            isFinal: false,
            mode: 'voice_command',
          });
        }
        window.__vkTestHarness.emitEvent('stt_result', {
          accepted: true,
          reason: 'OK',
          mode: 'voice_command',
          transcript,
        });
        window.__vkTestHarness.emitEvent('voice_command_result', {
          transcript,
          recognized: false,
          command: '',
          param: '',
          executed: false,
          result: '',
          error,
        });
      }, rej);

      await expect(resultPanel).toContainText(`« ${rej.transcript} »`);
      await expect(resultPanel).toContainText('Commande non reconnue — aucune action exécutée.');
      await expect(resultPanel).toContainText(rej.error);
      // Disparition complète du résultat précédent
      await expect(resultPanel).not.toContainText('Écran rouge affiché.');
      await expect(resultPanel).not.toContainText('set_screen_color');
      // Bouton immédiatement disponible pour une nouvelle capture
      await expect(page.locator('#btn-cmd-speak')).toBeEnabled();
    }

    // 3. SUCCÈS DE REPRISE : QUICK-04B « Affiche un cercle » sans nouvel appairage
    await page.click('#btn-cmd-speak');
    await page.evaluate(() => {
      window.__vkTestHarness.emitEvent('stt_result', {
        accepted: true,
        reason: 'OK',
        mode: 'voice_command',
        transcript: 'Affiche un cercle',
      });
      window.__vkTestHarness.emitEvent('voice_command_result', {
        transcript: 'Affiche un cercle',
        recognized: true,
        command: 'draw_shape',
        param: 'circle',
        executed: true,
        result: 'Cercle affiché.',
        error: '',
      });
    });

    await expect(resultPanel).toContainText('« Affiche un cercle »');
    await expect(resultPanel).toContainText('draw_shape');
    await expect(resultPanel).toContainText('circle');
    await expect(resultPanel).toContainText('Cercle affiché.');
    await expect(page.locator('#btn-cmd-speak')).toBeEnabled();

    // Vérifier qu'aucun nouvel appairage ni aucune réexécution exec_local_command n'a été envoyée par le navigateur
    const stats = await page.evaluate(() => ({
      requestPortCalls: window.__vkTestHarness.getRequestPortCalls(),
      execLocalCommands: window.__vkTestHarness
        .getCommands()
        .filter((c) => c.cmd === 'exec_local_command').length,
    }));
    expect(stats.requestPortCalls).toBe(0);
    expect(stats.execLocalCommands).toBe(0);
  });

  test('La dictée libre restitue intactes les phrases rejetées en mode commandes vocales', async ({ page }) => {
    await page.addInitScript(initMockSerial, DEVICE_OPTS);
    await page.goto('/');
    await page.click('#nav-applications');
    await page.click('[data-app-action="open-stt-transcribe"]');

    for (const phrase of ['Il est ouvert.', 'Ne mets pas de rouge.', 'Affiche un cercle bleu.']) {
      await page.click('#btn-stt-speak');
      await page.evaluate((text) => {
        window.__vkTestHarness.emitEvent('stt_result', {
          accepted: true,
          reason: 'OK',
          mode: 'stt',
          transcript: text,
        });
      }, phrase);
      await expect(page.locator('#stt-demo-transcript')).toContainText(phrase);
    }
  });
});
