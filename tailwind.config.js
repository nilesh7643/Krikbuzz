/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // night-stadium neutral ramp
        ink: {
          DEFAULT: '#0a0f1a',
          soft: '#111827',
        },
        surface: '#151d2e',
        // primary: electric pitch-green
        accent: {
          DEFAULT: '#22d378',
          dim: '#16a35a',
        },
        success: '#34d399',
        warning: '#fbbf24',
        danger: '#f87171',
      },
      fontFamily: {
        display: ['"Sora"', 'Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        glow: '0 0 24px rgba(34, 211, 120, 0.25)',
      },
      backgroundImage: {
        stadium:
          'radial-gradient(1200px 500px at 50% -10%, rgba(34, 211, 120, 0.08), transparent), #0a0f1a',
      },
    },
  },
  plugins: [],
};
