import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// root = raíz del repo a propósito: en desarrollo los visores antiguos
// (index.html, renta.html…) y los de React (app/*.html) quedan en el mismo
// servidor, con la misma sesión de Firebase y el mismo localStorage.
export default defineConfig({
  base: './',
  plugins: [react()],
  optimizeDeps: { entries: ['app/*.html'] },
  build: { rollupOptions: { input: ['venta', 'renta', 'multifamily', 'oficinas', 'bodegas', 'parquesindustriales', 'stripcenters', 'suelos', 'barrio'].map(v => `app/${v}.html`) } },
});
