/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        panel: '#1C1E22',
        control: '#262930',
        canvas: '#121316',
        ink: '#F3F4F6',
        muted: '#9CA3AF',
      },
      fontFamily: {
        swiss: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Display"',
          '"SF Pro Text"',
          '"Helvetica Neue"',
          'Helvetica',
          'Arial',
          'sans-serif',
        ],
      },
      boxShadow: {
        flat: '0 4px 16px rgba(0, 0, 0, 0.45)',
      },
    },
  },
  plugins: [],
};
