export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', '"Segoe UI"', 'Roboto', '"Helvetica Neue"', 'Arial', 'sans-serif'],
      },
      colors: {
        // Brand palette: Jungle Green (600) is the primary, Tea Green (200) the light accent, Black Olive (900) the ink.
        brand: {
          50: '#EEF7EE', 100: '#DCF0DA', 200: '#C2EDC0', 300: '#9CD79A', 400: '#6FB36D',
          500: '#457F4B', 600: '#1B2E1E', 700: '#15241A', 800: '#0F1A12', 900: '#0B100B',
        },
        // Neutrals are tinted toward the brand green so greys and greens sit together.
        slate: {
          50: '#F6F8F6', 100: '#EDF1ED', 200: '#DDE4DD', 300: '#C3CCC3', 400: '#9AA59B',
          500: '#6F7B70', 600: '#4F5B50', 700: '#374238', 800: '#232C24', 900: '#0B100B', 950: '#060806',
        },
      },
      backgroundImage: {
        // The hero gradient from the brand sheet: Black Olive into Jungle Green into a lighter leaf green.
        'brand-gradient': 'linear-gradient(135deg, #0B100B 0%, #1B2E1E 48%, #4E8A58 100%)',
      },
      keyframes: {
        'toast-in': { from: { opacity: '0', transform: 'translateY(8px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'pop-in': { from: { opacity: '0', transform: 'scale(0.97) translateY(4px)' }, to: { opacity: '1', transform: 'scale(1) translateY(0)' } },
      },
      animation: { 'toast-in': 'toast-in 0.18s ease-out', 'fade-in': 'fade-in 0.15s ease-out', 'pop-in': 'pop-in 0.16s ease-out' },
    },
  },
  plugins: [],
};
