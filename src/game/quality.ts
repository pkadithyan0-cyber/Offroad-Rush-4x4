export type QualityName = 'low' | 'medium' | 'high';
export interface Quality { pixelRatio: number; shadowMap: number; grass: number; grassDistance: number; roadMask: number; particles: number; crowdShadows: boolean;
  /** Full models up to this distance, in metres. */
  trees: number; undergrowth: number;
  /** Fine relief on the ground and larger skies. */
  detail: boolean }

export const QUALITY: Record<QualityName, Quality> = {
  low: { pixelRatio: 1, shadowMap: 512, grass: 2000, grassDistance: 45, roadMask: 1024, particles: 130, crowdShadows: false, trees: 32, undergrowth: 420, detail: false },
  medium: { pixelRatio: 1.4, shadowMap: 1024, grass: 4500, grassDistance: 60, roadMask: 1024, particles: 260, crowdShadows: false, trees: 48, undergrowth: 1000, detail: false },
  high: { pixelRatio: 2, shadowMap: 2048, grass: 16000, grassDistance: 110, roadMask: 2048, particles: 620, crowdShadows: true, trees: 80, undergrowth: 2600, detail: true },
};
export const isMobile = () => matchMedia('(pointer: coarse)').matches;
export const pickQuality = (choice: QualityName | 'auto'): Quality => QUALITY[choice === 'auto' ? (isMobile() ? 'medium' : 'high') : choice];
