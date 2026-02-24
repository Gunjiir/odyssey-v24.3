/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/ui/**/*.{js,ts,jsx,tsx,mdx}',
    './src/lib/**/*.{js,ts,jsx,tsx,mdx}',
    './src/**/*.{js,ts,jsx,tsx,mdx}'
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-body)', 'ui-sans-serif', 'system-ui'],
        heading: ['var(--font-heading)', 'ui-serif', 'Georgia']
      },
      colors: {
        primary: {
          900: "#0F1C2E",
          800: "#132642",
          700: "#1B355C",
          600: "#234A7D",
          500: "#2F5FA0",
          400: "#4F7FC2"
        },
        accent: {
          500: "#F2C94C",
          400: "#F6D76E",
          300: "#F9E79B"
        },
        neutral: {
          100: "#F8F9FB",
          200: "#EEF1F6",
          300: "#D7DEE9",
          700: "#3C4556",
          900: "#1C2230"
        },
        primaryBlue: '#243B6B',
        accentHoney: '#E6B85C',
        bgWarm: '#FAF8F4',
        bgBeige: '#F2EDE4',
        textMain: '#121826',
        textMuted: '#4B5563',
        ink: '#111111',
        mist: '#f7f5f2',
        sand: '#f1ede5'
      },
      borderRadius: {
        lg: "16px",
        xl: "20px"
      },
      boxShadow: {
        softShadow: '0 10px 30px rgba(0,0,0,0.06)',
        soft: "0 8px 24px rgba(15,28,46,0.08)"
      }
    }
  },
  plugins: []
};
