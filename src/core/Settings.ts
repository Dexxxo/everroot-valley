export type TextSpeed = "slow" | "normal" | "fast" | "instant";

export interface Settings {
  musicVolume: number;
  sfxVolume: number;
  textSpeed: TextSpeed;
  /** 0 — автоматически, иначе фиксированный целочисленный масштаб пикселей. */
  pixelScale: number;
  touchControls: "auto" | "on" | "off";
}

export const DEFAULT_SETTINGS: Settings = {
  musicVolume: 0.7,
  sfxVolume: 0.8,
  textSpeed: "normal",
  pixelScale: 0,
  touchControls: "auto",
};

/** Символов в секунду для печатающегося текста. */
export const TEXT_SPEED_CPS: Record<TextSpeed, number> = {
  slow: 28,
  normal: 55,
  fast: 110,
  instant: Infinity,
};
