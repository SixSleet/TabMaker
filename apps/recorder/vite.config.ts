import { defineConfig } from 'vite';

// Relative paths, because GitHub Pages serves the site from a folder. The scripts live outside this app.
export default defineConfig({ base: './', server: { fs: { allow: ['../..'] } } });
