import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        // Split the heavy, slow-changing libraries and level builders out of
        // the app entry. They are all still loaded before play (no level
        // pops in mid-launch), but each chunk can be cached and downloaded
        // in parallel with the rest of the bundle.
        manualChunks(id) {
          if (!id || id.includes('\0')) return undefined;
          if (id.includes('node_modules/three')) return 'vendor-three';
          if (id.includes('@dimforge/rapier')) return 'vendor-rapier';
          if (id.includes('/src/themepark.js') || id.includes('/src/park.js')
            || id.includes('/src/level.js') || id.includes('/src/city.js')
            || id.includes('/src/site.js') || id.includes('/src/dailyArena.js')) return 'levels';
          if (id.includes('/src/audio.js') || id.includes('/src/music.js')) return 'audio';
          if (id.includes('/src/menu.js') || id.includes('/src/replay.js')
            || id.includes('/src/challenges.js') || id.includes('/src/share.js')) return 'menu';
          if (id.includes('/src/noahModel.js') || id.includes('/src/skinnedHero.js')
            || id.includes('/src/costume.js') || id.includes('/src/characterCatalog.js')
            || id.includes('/src/roster.js') || id.includes('/src/mergeCharacter.js')
            || id.includes('/src/characterShading.js') || id.includes('/src/prototypeCharacters.js')) return 'characters';
          return undefined;
        },
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
});
