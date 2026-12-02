/** @type {import('tailwindcss').Config} */
module.exports = {
    darkMode: ["class"],
    content: [
      './pages/**/*.{js,jsx}',
      './components/**/*.{js,jsx}',
      './app/**/*.{js,jsx}',
      './src/**/*.{js,jsx}',
    ],
    prefix: "",
    theme: {
      container: {
        center: true,
        padding: '2rem',
        screens: {
          '2xl': '1400px'
        }
      },
      extend: {
        colors: {
          orange: { 50:'#FFF6F1',100:'#FFE7DB',200:'#FFD0BA',300:'#FFB08F',400:'#F7825A',500:'#EE5A28',600:'#D94A1A',700:'#B53C14',800:'#8F3112',900:'#5E220E',950:'#3A1507' },
          slate: { 50:'#F7F6F3',100:'#F2F1EE',200:'#E6E4DF',300:'#D3D1CB',400:'#84858C',500:'#5C5D64',600:'#47484E',700:'#3D3E44',800:'#26272C',900:'#1D1E22',950:'#17181C' },
          emerald: { 50:'#F0F8F3',100:'#E6F4EC',200:'#C9E7D5',300:'#9AD3B0',400:'#5DB585',500:'#2E9A68',600:'#1F8A5B',700:'#1F7A50',800:'#1A6442',900:'#154F35',950:'#0C2F20' },
          red: { 50:'#FEF3F2',100:'#FDE8E8',200:'#F9CFCB',300:'#F2A9A2',400:'#E57368',500:'#D64545',600:'#C2362F',700:'#B42318',800:'#912018',900:'#7A1F17',950:'#4A120D' },
          rose: { 50:'#FEF3F2',100:'#FDE8E8',200:'#F9CFCB',300:'#F2A9A2',400:'#E57368',500:'#D64545',600:'#C2362F',700:'#B42318',800:'#912018',900:'#7A1F17',950:'#4A120D' },
          amber: { 50:'#FFFAEB',100:'#FFF3C4',200:'#FCE59A',300:'#F8D36A',400:'#EDBB3A',500:'#D9A21B',600:'#B48310',700:'#7A5A00',800:'#634900',900:'#4D3900',950:'#2E2200' },
          ink: '#17181C', paper: '#F2F1EE', peach: '#FFE7DB', brand: '#EE5A28',
          border: 'hsl(var(--border))',
          input: 'hsl(var(--input))',
          ring: 'hsl(var(--ring))',
          background: 'hsl(var(--background))',
          foreground: 'hsl(var(--foreground))',
          primary: {
            DEFAULT: 'hsl(var(--primary))',
            foreground: 'hsl(var(--primary-foreground))'
          },
          secondary: {
            DEFAULT: 'hsl(var(--secondary))',
            foreground: 'hsl(var(--secondary-foreground))'
          },
          destructive: {
            DEFAULT: 'hsl(var(--destructive))',
            foreground: 'hsl(var(--destructive-foreground))'
          },
          muted: {
            DEFAULT: 'hsl(var(--muted))',
            foreground: 'hsl(var(--muted-foreground))'
          },
          accent: {
            DEFAULT: 'hsl(var(--accent))',
            foreground: 'hsl(var(--accent-foreground))'
          },
          popover: {
            DEFAULT: 'hsl(var(--popover))',
            foreground: 'hsl(var(--popover-foreground))'
          },
          card: {
            DEFAULT: 'hsl(var(--card))',
            foreground: 'hsl(var(--card-foreground))'
          },
          chart: {
            '1': 'hsl(var(--chart-1))',
            '2': 'hsl(var(--chart-2))',
            '3': 'hsl(var(--chart-3))',
            '4': 'hsl(var(--chart-4))',
            '5': 'hsl(var(--chart-5))'
          },
          sidebar: {
            DEFAULT: 'hsl(var(--sidebar-background))',
            foreground: 'hsl(var(--sidebar-foreground))',
            primary: 'hsl(var(--sidebar-primary))',
            'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
            accent: 'hsl(var(--sidebar-accent))',
            'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
            border: 'hsl(var(--sidebar-border))',
            ring: 'hsl(var(--sidebar-ring))'
          }
        },
        fontFamily: { sans: ['"Manrope Variable"', 'Manrope', 'ui-sans-serif', 'system-ui', 'sans-serif'] },
        borderRadius: {
          '3xl': '1.75rem', '2xl': '1.5rem', xl: '1rem',
          lg: 'var(--radius)',
          md: 'calc(var(--radius) - 2px)',
          sm: 'calc(var(--radius) - 4px)'
        },
        keyframes: {
          'accordion-down': {
            from: {
              height: '0'
            },
            to: {
              height: 'var(--radix-accordion-content-height)'
            }
          },
          'accordion-up': {
            from: {
              height: 'var(--radix-accordion-content-height)'
            },
            to: {
              height: '0'
            }
          }
        },
        animation: {
          'accordion-down': 'accordion-down 0.2s ease-out',
          'accordion-up': 'accordion-up 0.2s ease-out'
        }
      }
    },
    plugins: [require("tailwindcss-animate")],
  }