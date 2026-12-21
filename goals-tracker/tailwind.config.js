/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      // The full sidebar needs a wide screen *and* a mouse: a landscape tablet (touch) keeps the
      // slim icon rail, so the page gets the width. Used only by the sidebar and its margin.
      screens: { nav: { raw: '(min-width: 1024px) and (pointer: fine)' } },
      colors: {
        // Between slate-400 and slate-500: small secondary text on the dark surfaces needs ≥ 4.5:1
        // (slate-500 is 3.7:1 on slate-900, slate-400 is brighter than the hierarchy wants).
        slate: { 450: '#7b8aa3' },
      },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'page-in': { from: { opacity: '0', transform: 'translateY(8px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        'dialog-in': { from: { opacity: '0', transform: 'translateY(10px) scale(0.97)' }, to: { opacity: '1', transform: 'translateY(0) scale(1)' } },
        'sheet-in': { from: { transform: 'translateY(100%)' }, to: { transform: 'translateY(0)' } },
        'dock-in': { from: { opacity: '0', transform: 'translateY(18px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        'toast-in': { from: { opacity: '0', transform: 'translateY(12px) scale(0.96)' }, to: { opacity: '1', transform: 'translateY(0) scale(1)' } },
        'pop': { '0%': { transform: 'scale(1)' }, '40%': { transform: 'scale(1.18)' }, '100%': { transform: 'scale(1)' } },
      },
      animation: {
        'fade-in': 'fade-in 180ms ease-out both',
        'page-in': 'page-in 260ms cubic-bezier(0.2, 0.8, 0.2, 1) both',
        'dialog-in': 'dialog-in 220ms cubic-bezier(0.2, 0.9, 0.3, 1.1) both',
        'sheet-in': 'sheet-in 280ms cubic-bezier(0.2, 0.9, 0.3, 1) both',
        'dock-in': 'dock-in 260ms cubic-bezier(0.2, 0.9, 0.3, 1) both',
        'toast-in': 'toast-in 240ms cubic-bezier(0.2, 0.9, 0.3, 1.1) both',
        'pop': 'pop 320ms ease-out',
      },
    },
  },
  plugins: [],
}
