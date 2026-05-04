/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './index.tsx',
    './App.tsx',
    './views/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'sans-serif'],
        display: ['Baloo 2', 'Plus Jakarta Sans', 'sans-serif'],
      },
      colors: {
        primary: {
          DEFAULT: '#FF7A59',
          hover: '#F05A36',
          light: '#FFE3D7',
        },
        accent: {
          DEFAULT: '#FFC857',
          hover: '#F4B731',
        },
        peach: '#FFF8F1',
        surface: '#FFF3E8',
        text: {
          main: '#3F2F2A',
          sub: '#7F685E',
        },
        card: {
          sweet: '#FFE7DF',
          glow: '#FFEFD5',
          cloud: '#EEF8FF',
        },
        festive: {
          red: '#FF6B4A',
          gold: '#F6C95B',
        },
      },
      boxShadow: {
        soft: '0 24px 50px -26px rgba(255, 122, 89, 0.4)',
        bouncy: '0 10px 24px -14px rgba(63, 47, 42, 0.28)',
        'bouncy-active': '0 4px 12px -10px rgba(63, 47, 42, 0.2)',
        glow: '0 0 24px rgba(255, 200, 87, 0.32)',
      },
      animation: {
        'spin-slow': 'spin 60s linear infinite',
        float: 'float 3s ease-in-out infinite',
        'bounce-slow': 'bounce-slow 2s infinite',
        'pop-in': 'popIn 0.5s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards',
        'pulse-soft': 'pulseSoft 2.8s ease-in-out infinite',
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        'bounce-slow': {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-5px)' },
        },
        popIn: {
          '0%': { transform: 'scale(0)', opacity: '0' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
        pulseSoft: {
          '0%, 100%': { transform: 'scale(1)', opacity: '0.8' },
          '50%': { transform: 'scale(1.06)', opacity: '1' },
        },
      },
    },
  },
  plugins: [],
};
