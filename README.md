# Arbol de Bry :)

Árbol 3D interactivo creado con Three.js, shaders GLSL personalizados, iluminación de estudio, bloom selectivo, niebla atmosférica, partículas GPU y un libro de deseos donde cualquiera puede dejar regalos directamente bajo el árbol.

## Características
- **Escena 3D interactiva:** orbita, haz zoom y toca los regalos para leer sus deseos.
- **Pulso mágico y atmósferas:** cambia entre *Amatista Real*, *Aurora Astral* y *Eclipse Dorado* desde **Estudio gráfico**.
- **Regalos y libro de deseos:** los regalos agregados se guardan en el navegador del usuario y aparecen al instante bajo el árbol.
- **Optimizado para móviles:** calidad adaptativa automática (resolución escalada, sombras en caché, shaders y partículas optimizados) para mantener una experiencia fluida en teléfonos y computadoras.

## Desarrollo local
```bash
npm install
npm run dev
```

## Compilar para producción
```bash
npm run build
```

## Herramientas vgpu / WGSL
El proyecto incluye `vgpu` (`wgslVitePlugin` en Vite, shader WGSL portable en `src/shaders/crystalField.wgsl` y scripts de verificación en GPU):
```bash
npm run vgpu:doctor   # Verifica el adaptador WebGPU/Dawn local
npm run vgpu:check    # Valida y refleja src/shaders/crystalField.wgsl
npm run vgpu:verify   # Renderiza y verifica píxeles offscreen con vgpu/node
```

Cada push a la rama `main` compila y publica automáticamente el sitio en GitHub Pages.
