import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** سياق صوت يبدأ معلّقاً كما في المتصفح قبل أول تفاعل، ويعدّ النغمات المجدولة. */
function stubAudioContext() {
  const audio = { tones: 0, resumes: 0 };
  class FakeAudioContext {
    state = 'suspended';
    currentTime = 0;
    sampleRate = 48000;
    destination = {};

    async resume() {
      audio.resumes += 1;
      this.state = 'running';
    }

    createBuffer() {
      return {};
    }

    createBufferSource() {
      return { buffer: null, connect() {}, start() {} };
    }

    createOscillator() {
      return {
        type: '',
        frequency: { value: 0 },
        connect: (node: unknown) => node,
        start: () => {
          audio.tones += 1;
        },
        stop() {},
      };
    }

    createGain() {
      return {
        gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect: (node: unknown) => node,
      };
    }
  }
  vi.stubGlobal('AudioContext', FakeAudioContext);
  return audio;
}

/** الوحدة تحفظ السياق والتفاعل بين الاستدعاءات، فيبدأ كل اختبار بنسخة جديدة منها. */
let sound: typeof import('@/lib/alert-sound');

beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal('window', globalThis);
  sound = await import('@/lib/alert-sound');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('بلا AudioContext', () => {
  it('لا يدعم', () => {
    expect(sound.alertSoundSupported()).toBe(false);
  });

  it('لا يرمي ويُبلغ بغياب الدعم', () => {
    sound.unlockAlertSound();
    sound.resumeAlertSound();
    expect(sound.playAlertSound('critical')).toEqual({ played: false, reason: 'unsupported' });
  });
});

describe('مع AudioContext', () => {
  it('يدعم', () => {
    stubAudioContext();
    expect(sound.alertSoundSupported()).toBe(true);
  });

  it('قبل التفاعل: يجدول النغمة رغم suspended ولا يحاول فتح السياق', () => {
    const audio = stubAudioContext();
    expect(sound.playAlertSound('critical')).toEqual({ played: false, reason: 'locked' });
    expect(audio).toEqual({ tones: 2, resumes: 0 });
  });

  it('بعد التفاعل: يفتح السياق وتعمل النغمة فوراً', () => {
    const audio = stubAudioContext();
    sound.unlockAlertSound();
    expect(audio.resumes).toBe(1);
    expect(sound.playAlertSound('critical')).toEqual({ played: true, reason: 'played' });
    expect(audio.tones).toBe(2);
  });

  it('النغمة المتكررة تعمل كل مرة', () => {
    const audio = stubAudioContext();
    sound.unlockAlertSound();
    sound.playAlertSound('critical');
    expect(sound.playAlertSound('warning').played).toBe(true);
    expect(audio.tones).toBe(4);
  });
});
