const zinc = {
  50: '#fafafa', 100: '#f4f4f5', 200: '#e4e4e7', 300: '#d4d4d8', 400: '#a1a1aa', 500: '#71717a',
  600: '#52525b', 700: '#3f3f46', 800: '#27272a', 900: '#18181b', 950: '#09090b',
};

const korRamp = Object.fromEntries([50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((k) => [k, `rgb(var(--kor-p-${Math.min(k, 900)}) / <alpha-value>)`]));

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}', './preview/**/*.{html,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // The signed-in app's accent: a ramp built from the active Kor theme's primary
        // colour (see kor/themes.ts), so brand-* follows the theme in light and dark.
        brand: korRamp,
        // The old screens used Tailwind blue and indigo as accents: they follow the theme too.
        blue: korRamp,
        indigo: korRamp,
        // Neutral greys in the coss ui spirit (zinc) instead of blue-tinted slate.
        gray: zinc,
        slate: zinc,
        // Kor Send public site tokens (coss ui style). Values come from CSS variables
        // set by <KorRoot>, so every theme and mode works with alpha modifiers.
        kor: {
          bg:         'rgb(var(--kor-bg) / <alpha-value>)',
          fg:         'rgb(var(--kor-fg) / <alpha-value>)',
          card:       'rgb(var(--kor-card) / <alpha-value>)',
          subtle:     'rgb(var(--kor-subtle) / <alpha-value>)',
          muted:      'rgb(var(--kor-muted) / <alpha-value>)',
          'muted-fg': 'rgb(var(--kor-muted-fg) / <alpha-value>)',
          border:     'rgb(var(--kor-border) / <alpha-value>)',
          primary:    'rgb(var(--kor-primary) / <alpha-value>)',
          'primary-fg':   'rgb(var(--kor-primary-fg) / <alpha-value>)',
          'primary-text': 'rgb(var(--kor-primary-text) / <alpha-value>)',
          accent:     'rgb(var(--kor-accent) / <alpha-value>)',
          'accent-fg':    'rgb(var(--kor-accent-fg) / <alpha-value>)',
          'accent-text':  'rgb(var(--kor-accent-text) / <alpha-value>)',
          ring:       'rgb(var(--kor-ring) / <alpha-value>)',
          b1: 'rgb(var(--kor-brand-1) / <alpha-value>)',
          b2: 'rgb(var(--kor-brand-2) / <alpha-value>)',
          b3: 'rgb(var(--kor-brand-3) / <alpha-value>)',
          b4: 'rgb(var(--kor-brand-4) / <alpha-value>)',
        },
        ai: {
          50:  '#f5f3ff',
          100: '#ede9fe',
          500: '#8b5cf6',
          600: '#7c3aed',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
      backgroundImage: {
        'kor-gradient': 'var(--kor-gradient)',
        'kor-gradient-text': 'var(--kor-gradient-text)',
        'kor-glow': 'var(--kor-glow)',
      },
      borderRadius: {
        kor: '0.5rem',
      },
      boxShadow: {
        card: '0 1px 3px 0 rgb(0 0 0 / 0.06), 0 1px 2px -1px rgb(0 0 0 / 0.06)',
        'card-hover': '0 4px 16px 0 rgb(0 0 0 / 0.12)',
        modal: '0 20px 60px -10px rgb(0 0 0 / 0.35)',
        'kor-xs': '0 1px 2px 0 rgb(0 0 0 / 0.04)',
        'kor-sm': '0 1px 3px 0 rgb(0 0 0 / 0.06), 0 1px 2px -1px rgb(0 0 0 / 0.04)',
      },
      animation: {
        'fade-in':        'fadeIn 0.15s ease-out',
        'slide-up':       'slideUp 0.2s ease-out',
        'slide-in-left':  'slideInLeft 0.2s ease-out',
      },
      keyframes: {
        fadeIn:  { from: { opacity: '0' }, to: { opacity: '1' } },
        slideUp: {
          from: { transform: 'translateY(8px)', opacity: '0' },
          to:   { transform: 'translateY(0)',   opacity: '1' },
        },
        slideInLeft: {
          from: { transform: 'translateX(-100%)', opacity: '0' },
          to:   { transform: 'translateX(0)',     opacity: '1' },
        },
      },
    },
  },
  plugins: [],
};
