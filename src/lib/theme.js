const media = window.matchMedia('(prefers-color-scheme: dark)');
export const getTheme = () => localStorage.getItem('gesfi-theme') || 'auto';
export function applyTheme(theme = getTheme()) {
  localStorage.setItem('gesfi-theme', theme);
  const dark = theme === 'dark' || (theme === 'auto' && media.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
media.addEventListener('change', () => applyTheme());
