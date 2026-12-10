/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      colors: {
        // Retro Sunset palette tokens
        retro: {
          terracotta: {
            DEFAULT: '#BE5103',
            50:  '#FDF6F0',
            100: '#FBE8DC',
            200: '#F7D0BA',
            300: '#EEA97D',
            400: '#DC7A3B',
            500: '#BE5103',
            600: '#A84402',
            700: '#8A3602',
            800: '#6E2C04',
            900: '#4C1F05',
          },
          gold: {
            DEFAULT: '#FFCE1B',
            50:  '#FFFDF5',
            100: '#FEF9E3',
            200: '#FDEEAA',
            300: '#FCE16E',
            400: '#FBD438',
            500: '#FFCE1B',
            600: '#D9A700',
            700: '#B08300',
            800: '#876100',
            900: '#614400',
          },
          teal: {
            DEFAULT: '#069494',
            50:  '#EBF8F8',
            100: '#D5F1F1',
            200: '#ACE3E3',
            300: '#7CD1D1',
            400: '#3DBBBB',
            500: '#069494',
            600: '#057A7A',
            700: '#046060',
            800: '#034747',
            900: '#023131',
          },
          rust: {
            DEFAULT: '#B7410E',
            50:  '#FDF4F0',
            100: '#FBE4DA',
            200: '#F7C4B2',
            300: '#EE9D81',
            400: '#DF6941',
            500: '#B7410E',
            600: '#9C3409',
            700: '#7F2705',
            800: '#611F06',
            900: '#451604',
          },
        },
        // Brand aliases mapped to Retro Sunset terracotta/rust for seamless utility usage
        brand: {
          50:  '#FDF6F0',
          100: '#FBE8DC',
          200: '#F7D0BA',
          300: '#EEA97D',
          400: '#DC7A3B',
          500: '#BE5103',
          600: '#A84402',
          700: '#B7410E',
          800: '#8A3602',
          900: '#4C1F05',
        },
      },
      animation: {
        'fade-in':    'fadeIn 0.3s ease-out',
        'slide-up':   'slideUp 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
        'spin-slow':  'spin 3s linear infinite',
        'float':      'float 3s ease-in-out infinite',
      },
      keyframes: {
        fadeIn:  { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
        slideUp: {
          '0%':   { opacity: '0', transform: 'translateY(12px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%':      { transform: 'translateY(-4px)' },
        },
      },
      boxShadow: {
        'card':    '0 1px 3px rgba(190, 81, 3, 0.05), 0 8px 30px rgba(190, 81, 3, 0.07)',
        'card-lg': '0 4px 6px rgba(190, 81, 3, 0.05), 0 20px 48px rgba(183, 65, 14, 0.1)',
        'glow':    '0 0 24px rgba(190, 81, 3, 0.28)',
        'glow-sm': '0 0 12px rgba(255, 206, 27, 0.3)',
      },
    },
  },
  plugins: [],
}
