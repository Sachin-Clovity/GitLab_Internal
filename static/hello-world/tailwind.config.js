/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        gitlab: {
          orange: '#FC6D26',
          purple: '#380D75',
        },
        jira: {
          blue:    '#0052CC',
          blueBg:  '#DEEBFF',
        },
      },
    },
  },
  plugins: [],
};
