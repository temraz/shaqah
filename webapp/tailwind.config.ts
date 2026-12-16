import type { Config } from 'tailwindcss';

// Shaqah uses Shattab's design tokens (shattab/frontend/docs/DESIGN_TOKENS.md).
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        accent: { DEFAULT: '#2D6F87', hover: '#235A6E', deep: '#1F4E60', soft: '#E2EEF2' },
        tint: { DEFAULT: '#CFE2E8', ink: '#1F4E60' },
        dashed: '#9FC0CC',
        ink: { DEFAULT: '#1A1C1F', 2: '#24262B', 3: '#2E2F33' },
        label: '#3D4146',
        muted: '#50555B',
        hint: '#ADB2B8',
        border: '#D4D4D4',
        line: '#E6E6E6',
        track: '#DCDCDC',
        bg: '#F0F0F0',
        'surface-alt': '#F4F4F4',
        card: '#FFFFFF',
        success: { DEFAULT: '#2F7A3E', bg: '#E3F1E6' },
        warning: { DEFAULT: '#7A3E0A', bg: '#F6E5CC' },
        danger: { DEFAULT: '#B3261E', bg: '#FDECEA' },
        gold: '#B26A00',
      },
      fontFamily: {
        sans: ['Inter', 'IBM Plex Sans Arabic', 'system-ui', 'sans-serif'],
        arabic: ['IBM Plex Sans Arabic', 'Inter', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        h1: ['26px', { lineHeight: '1.2', letterSpacing: '-0.3px', fontWeight: '600' }],
        bar: ['20px', { lineHeight: '1.3', fontWeight: '600' }],
        h2: ['18px', { lineHeight: '1.35', fontWeight: '600' }],
        title: ['17px', { lineHeight: '1.35', fontWeight: '600' }],
        body: ['15px', { lineHeight: '1.45' }],
        input: ['16px', { lineHeight: '1.4' }],
        small: ['13px', { lineHeight: '1.4' }],
        tiny: ['11px', { lineHeight: '1.35' }],
      },
      borderRadius: { card: '16px', tile: '14px', input: '12px', button: '10px', check: '6px' },
      minHeight: { control: '52px', chip: '44px' },
      height: { control: '52px', chip: '44px', pill: '28px', nav: '66px' },
      maxWidth: { page: '1180px', form: '640px' },
    },
  },
  plugins: [],
} satisfies Config;
