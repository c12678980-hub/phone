/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./client/index.html', './client/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        void: '#03050f',
        abyss: '#060a1a',
        navy: {
          900: '#080d20',
          800: '#0c142c',
          700: '#111c3c',
          600: '#17244c',
          500: '#1e2d5c',
        },
        electric: {
          DEFAULT: '#2f6bff',
          400: '#5c8bff',
          500: '#2f6bff',
          600: '#1f4fe0',
        },
        violet: {
          DEFAULT: '#8b5cf6',
          400: '#a78bfa',
          500: '#8b5cf6',
          600: '#7c3aed',
        },
        cyan: {
          DEFAULT: '#22d3ee',
          400: '#22d3ee',
        },
        mint: '#34d399',
        amber: '#fbbf24',
        rose: '#fb7185',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['"Space Grotesk"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(96,140,255,0.22), 0 18px 60px -20px rgba(47,107,255,0.55)',
        'glow-violet': '0 0 0 1px rgba(167,139,250,0.24), 0 18px 60px -20px rgba(139,92,246,0.5)',
        'inner-glow': 'inset 0 1px 0 0 rgba(255,255,255,0.08)',
      },
      backgroundImage: {
        'grid-fade':
          'radial-gradient(circle at 50% 0%, rgba(47,107,255,0.18), transparent 60%), linear-gradient(rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.045) 1px, transparent 1px)',
        'brand-gradient': 'linear-gradient(120deg, #2f6bff 0%, #6d5cff 45%, #a855f7 100%)',
        'aurora':
          'radial-gradient(45% 45% at 20% 20%, rgba(47,107,255,0.55) 0%, transparent 70%), radial-gradient(40% 40% at 80% 10%, rgba(168,85,247,0.45) 0%, transparent 70%), radial-gradient(50% 50% at 60% 80%, rgba(34,211,238,0.35) 0%, transparent 70%)',
      },
      keyframes: {
        float: {
          '0%,100%': { transform: 'translate3d(0,0,0)' },
          '50%': { transform: 'translate3d(0,-14px,0)' },
        },
        drift: {
          '0%': { transform: 'translate3d(-4%, 0, 0) scale(1)' },
          '50%': { transform: 'translate3d(6%, -6%, 0) scale(1.12)' },
          '100%': { transform: 'translate3d(-4%, 0, 0) scale(1)' },
        },
        'pulse-ring': {
          '0%': { transform: 'scale(0.9)', opacity: '0.7' },
          '70%': { transform: 'scale(1.7)', opacity: '0' },
          '100%': { transform: 'scale(1.7)', opacity: '0' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        scanline: {
          '0%': { transform: 'translateY(-110%)' },
          '100%': { transform: 'translateY(110%)' },
        },
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        spinSlow: {
          '0%': { transform: 'rotate(0deg)' },
          '100%': { transform: 'rotate(360deg)' },
        },
        'bar-wave': {
          '0%,100%': { transform: 'scaleY(0.35)' },
          '50%': { transform: 'scaleY(1)' },
        },
      },
      animation: {
        float: 'float 7s ease-in-out infinite',
        drift: 'drift 22s ease-in-out infinite',
        'pulse-ring': 'pulse-ring 2.6s cubic-bezier(0.2,0.6,0.3,1) infinite',
        shimmer: 'shimmer 2.6s linear infinite',
        scanline: 'scanline 3.4s linear infinite',
        'fade-up': 'fade-up 0.5s ease-out both',
        'spin-slow': 'spinSlow 14s linear infinite',
        'bar-wave': 'bar-wave 1.1s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
