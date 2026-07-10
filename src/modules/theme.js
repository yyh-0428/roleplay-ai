// ===== Theme =====
import { state } from './state.js';
import { saveState } from './persistence.js';

const $ = s => document.querySelector(s);

// Icon shown on the header toggle — represents the *current* theme.
const THEME_ICONS = {
  light: 'fa-sun-o',
  dark: 'fa-moon-o',
  amber: 'fa-diamond',
  crimson: 'fa-fire'
};

export function applyTheme(theme) {
  // Light theme = no data-theme attribute (the :root defaults are light).
  // All other themes set their data-theme.
  document.documentElement.setAttribute('data-theme', theme === 'light' ? '' : theme);
  const icon = THEME_ICONS[theme] || 'fa-moon-o';
  const btn = $('#themeBtn');
  if (btn) btn.innerHTML = `<i class="fa ${icon}"></i>`;
  // Update theme-color meta for mobile browser chrome
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    const colors = { light: '#7c3aed', dark: '#0c0b0a', amber: '#1a1408', crimson: '#120808' };
    meta.setAttribute('content', colors[theme] || colors.light);
  }
  state.settings.theme = theme;
  saveState();
}

export function cycleTheme() {
  const themes = ['light', 'dark', 'amber', 'crimson'];
  const idx = themes.indexOf(state.settings.theme);
  applyTheme(themes[(idx + 1) % themes.length]);
}
