/**
 * Fonts for Morrow UI (spec §4).
 *
 * Inter: next/font/local from @fontsource-variable/inter woff2 (latin + latin-ext).
 * Noto Sans SC: @fontsource-variable/noto-sans-sc CSS (unicode-range shards).
 *   next/font/google "Noto Sans SC" subsets do not include Chinese glyphs, so CJK
 *   uses the self-hosted variable package instead of next/font/google.
 *
 * Applied only on the MorrowUi root — root layout / existing pages unchanged.
 */
import localFont from 'next/font/local';

export const interVariable = localFont({
  src: [
    {
      path: '../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
      weight: '100 900',
      style: 'normal'
    },
    {
      path: '../../node_modules/@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2',
      weight: '100 900',
      style: 'normal'
    }
  ],
  variable: '--mui-font-inter',
  display: 'swap',
  adjustFontFallback: false
});

export const morrowUiFontClassName = interVariable.variable;
