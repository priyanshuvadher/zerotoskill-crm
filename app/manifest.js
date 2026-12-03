export default function manifest() {
  return {
    name: 'Zero to Skill',
    short_name: 'Zero to Skill',
    description: 'Zero to Skill learning platform',
    start_url: '/',
    display: 'standalone',
    background_color: '#F2F1EE',
    theme_color: '#17181C',
    icons: [
      { src: '/logo.png', sizes: '640x640', type: 'image/png', purpose: 'any' },
      { src: '/icon.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
